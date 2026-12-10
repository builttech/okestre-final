"""Private child-process protocol for the project-bound Builder.

Only BuilderManager's owned pipes carry this protocol. No HTTP route and no
browser-supplied project identity or credential are accepted.
"""
from time import monotonic
from gitide_server.ai import gateway, policy, execution_policy, observability as obs


class BuilderGateway:
    def __init__(self, project_id, load_config=None, *, chat=None, bind=None, knowledge_allowed=False):
        self.scope = gateway.Scope(project_id, "builder")
        if load_config is None:
            from gitide_server.agent import load_agent_config
            load_config = load_agent_config
        self.load_config = load_config
        self.chat = chat or self._chat
        self.bind = bind
        self.knowledge_allowed = knowledge_allowed is True
        self.run = None
        self.slot = None
        self.model = self.key = None
        self.turns = 0
        self.secrets = ()
        self.knowledge = None
        self.limits = None
        self.guard = None
        self.pending_tool = None
        self.trace_tool = None
        self.quality = self.quality_binding = None

    def _chat(self, messages, tools, timeout):
        from openai import OpenAI
        from gitide_server.ai.finops import charge_turn, usage_values
        with charge_turn(self.run,self.model,self.bind) as meter:
            with OpenAI(api_key=self.key, max_retries=0, timeout=timeout) as client:
                result = client.chat.completions.create(
                    model=self.model, messages=messages, tools=tools,
                    parallel_tool_calls=False,
                )
                usage=getattr(result,"usage",None)
                meter["usage"]=usage_values(usage,chat=True)
                meter["complete"]=usage is not None
                if self.run:
                    values=tuple(getattr(usage,k,None) for k in ("prompt_tokens","completion_tokens","total_tokens"))
                    if any(type(v) is not int or v<0 for v in values) or values[0]+values[1]!=values[2]:
                        self.run.finops_usage_complete=False
                    else:
                        self.run.trace.tokens("api_reported",*values,accumulate=True,cached_input_tokens=getattr(getattr(usage,"prompt_tokens_details",None),"cached_tokens",None))
                return result.choices[0].message.model_dump(exclude_none=True)

    def close(self, outcome="interrupted"):
        run, slot = self.run, self.slot
        self.run = self.slot = None
        self.model = self.key = None
        self.secrets = ()
        self.knowledge = None
        self.limits = self.guard = self.pending_tool = None
        if run is not None:
            if self.trace_tool is not None:
                row, started = self.trace_tool
                run.trace.end(row,started,'interrupted')
            self.trace_tool = None
            run.outcome = outcome
            slot.__exit__(None, None, None)
            gateway.record_run(run, bind=self.bind)

    def handle(self, data):
        try:
            return self._handle(data)
        except policy.PolicyError as exc:
            if self.run:
                policy.audit_denial(self.run, exc.code, bind=self.bind)
            raise gateway.GatewayError(exc.code, str(exc)) from None

    def _handle(self, data):
        if not isinstance(data, dict):
            raise gateway.GatewayError("invalid_request", "Solicitação inválida.")
        action = data.get("action")
        if action == "begin":
            if self.run is not None:
                raise gateway.GatewayError("busy", "Já existe uma execução do Builder.")
            if set(data) - {"action", "provider", "model"}:
                raise gateway.GatewayError("invalid_request", "Solicitação inválida.")
            provider = gateway.select_provider(data.get("provider"))
            config = self.load_config()
            from gitide_server.ai.evaluation_runtime import Store as RuntimeQuality
            from gitide_server.database import engine
            try:
                self.quality = RuntimeQuality(self.bind if self.bind is not None else engine)
                self.quality_binding = self.quality.snapshot(self.scope.project_id,'builder')
            except Exception:
                raise gateway.GatewayError('quality_unavailable','Quality Gate indisponível. Revise o vínculo no Evaluation Studio.') from None
            limits = execution_policy.resolve('builder', config)
            if provider.id == "openai":
                model, key = gateway.openai_credentials({
                    "model": data.get("model") or config.get("model"),
                    "api_key": config.get("api_key"),
                })
            else:
                model = key = None
            from gitide_server.ai.prompt_registry import resolve_for_run
            template = resolve_for_run(self.scope.project_id, "builder.visual", policy.credential_values(config), bind=self.bind)
            run = gateway.Run(provider, self.scope)
            run.prompt_ref = template.metadata()
            slot = gateway.ADMISSION.acquire(run)
            slot.__enter__()
            try:
                from gitide_server.ai.finops import reserve_run
                reserve_run(run, model, self.bind)
            except BaseException:
                slot.__exit__(None,None,None)
                raise
            self.run, self.slot = run, slot
            self.model, self.key = model, key
            self.turns = 0
            self.limits = limits
            self.guard = execution_policy.RepeatGuard()
            self.pending_tool = None
            self.secrets = policy.credential_values(config)
            if self.knowledge_allowed and "search_knowledge" in config.get("enabled_tools", []):
                from gitide_server.ai.knowledge_context import KnowledgeSession
                from gitide_server.database import engine
                self.knowledge = KnowledgeSession(self.bind if self.bind is not None else engine,
                                                  self.scope.project_id, config)
            return {"run_id": run.id, "timeout_seconds": limits.hard_seconds, "idle_seconds": limits.idle_seconds,
                    "max_tools": limits.max_tools, "max_discoveries": limits.max_discoveries, "max_turns": limits.max_turns,
                    "observed_tokens": limits.observed_tokens,
                    "prompt_guidance": template.body, "prompt_ref": template.metadata(),
                    "knowledge_enabled": self.knowledge is not None}

        run = self.run
        if run is None or data.get("run_id") != run.id:
            raise gateway.GatewayError("invalid_run", "Execução do Builder indisponível.")
        if action == "finish":
            outcome = data.get("outcome")
            code = data.get("failure_code")
            if code in ("timeout", "tool_limit", "cancelled", "editor_disconnected", "editor_timeout",
                        "codex_disconnected", "codex_timeout", "codex_usage_limit", "codex_rate_limit",
                        "codex_auth", "codex_connection", "codex_interrupted", "codex_provider_error",
                        "response_limit", "execution_error", "save_error", "gateway_error",
                        "knowledge_limit", "max_turns", "provider_error", "provider_timeout",
                        "idle_timeout", "discovery_limit", "repeated_tool", "consumption_limit",
                        "provider_connection", "invalid_model", "invalid_api_key", "model_not_found",
                        "provider_permission", "insufficient_quota", "rate_limit"):
                run.failure_code = code
            decision=None
            if outcome=="completed":
                try:
                    with obs.span(run.trace,"policy"):
                        decision=self.quality.check(self.scope.project_id,"builder",self.quality_binding,run.id,data.get("final_text"),secrets=self.secrets)
                except Exception:
                    run.failure_code="quality_unavailable"
                    self.close("error")
                    raise gateway.GatewayError("quality_unavailable","Quality Gate indisponível ou alterado. Conclusão não aprovada; confira alterações já salvas.") from None
                if decision and decision["outcome"]!="approved":
                    run.failure_code="quality_review" if decision["outcome"]=="review" else "quality_blocked"
                    outcome="error"
            self.close(outcome if outcome in ("completed", "error", "cancelled", "timeout") else "error")
            return {"quality":{k:decision[k] for k in ("id","outcome","gate_revision")} if decision else None}
        remaining = self.limits.hard_seconds - (monotonic() - run.started)
        if remaining <= 0:
            raise gateway.GatewayError("timeout", "Tempo máximo da execução atingido.")
        if action == "tool":
            # Discovery never reduces the editor operation budget. Legacy owned
            # callers without kind still count as an operation.
            if set(data) - {"action", "run_id", "kind", "name", "args"}:
                raise gateway.GatewayError("invalid_request", "Solicitação inválida.")
            kind = data.get("kind", "operation")
            if kind == "discovery":
                if run.discovery_calls >= self.limits.max_discoveries:
                    raise policy.PolicyError("discovery_limit", "Limite de descoberta de ferramentas atingido.")
                run.discovery_calls += 1
                with obs.span(run.trace,'discovery'):
                    pass
                return {}
            if kind != "operation":
                raise gateway.GatewayError("invalid_request", "Tipo de ferramenta inválido.")
            if run.tool_calls >= self.limits.max_tools:
                raise policy.PolicyError("tool_limit", "Limite de ferramentas atingido.")
            if "name" in data:
                policy.context_limit(data.get("args"))
                try:
                    self.pending_tool = self.guard.before(data["name"], data.get("args"))
                except gateway.GatewayError as exc:
                    raise policy.PolicyError(exc.code, str(exc)) from None
            else:
                self.pending_tool = None
            run.tool_calls += 1
            if self.trace_tool is not None:
                previous, started = self.trace_tool
                run.trace.end(previous,started,"interrupted")
            self.trace_tool = (run.trace.begin("tool"),monotonic())
            return {}
        if action == "tool_result":
            if set(data) != {"action", "run_id", "result"} or self.pending_tool is None:
                raise gateway.GatewayError("invalid_request", "Resultado de ferramenta inválido.")
            policy.context_limit(data["result"])
            self.guard.after(self.pending_tool, policy.redact(data["result"], self.secrets))
            self.pending_tool = None
            if self.trace_tool is not None:
                row, started = self.trace_tool
                result=data["result"]
                run.trace.end(row,started,"error" if isinstance(result,dict) and (result.get("error") or result.get("status")=="error") else "completed")
                self.trace_tool = None
            return {}
        if action == "knowledge_validate":
            if self.knowledge is None or set(data) != {"action", "run_id", "answer"} or not isinstance(data["answer"], str):
                raise policy.PolicyError("knowledge_access", "Validação de referências indisponível.")
            policy.context_limit(data["answer"])
            return {"answer": self.knowledge.validate_answer(policy.redact(data["answer"], self.secrets))}
        if action == "knowledge":
            if self.knowledge is None or set(data) != {"action", "run_id", "query"}:
                raise policy.PolicyError("knowledge_access", "Consulta de conhecimento não autorizada.")
            # The bridge already charges the normal tool budget. KnowledgeSession
            # independently limits two searches and their cumulative payload.
            with obs.span(run.trace,"tool","search_knowledge"):
                return {"result": self.knowledge.query(data["query"])}
        if action == "sanitize":
            if set(data) != {"action", "run_id", "value"}:
                raise gateway.GatewayError("invalid_request", "Solicitação inválida.")
            policy.context_limit(data["value"])
            return {"value": policy.redact(data["value"], self.secrets)}
        if action == "chat":
            if run.provider.id != "openai" or set(data) != {"action", "run_id", "messages", "tools"}:
                raise gateway.GatewayError("invalid_request", "Solicitação inválida para o provedor.")
            messages, tools = data["messages"], data["tools"]
            if not isinstance(messages, list) or not isinstance(tools, list) or len(messages) > 1500:
                raise gateway.GatewayError("invalid_request", "Contexto inválido.")
            # The only functions exposed by this adapter are the two existing
            # visual-discovery/dispatch wrappers. The editor owns its manifest.
            if len(tools) != 2 or {t.get("function", {}).get("name") for t in tools if isinstance(t, dict)} != {"discover_tools", "call_editor"}:
                raise gateway.GatewayError("invalid_tools", "Ferramentas inválidas.")
            if self.turns >= self.limits.max_turns:
                raise gateway.GatewayError("max_turns", "Limite de turnos atingido.")
            policy.context_limit([messages, tools])
            messages = policy.redact(messages, self.secrets)
            self.turns += 1
            try:
                with obs.span(run.trace,"provider"):
                    return {"message": policy.redact(self.chat(messages, tools, min(self.limits.idle_seconds, remaining)), self.secrets)}
            except Exception as exc:
                from gitide_server.ai.provider_diagnostics import openai_error
                raise openai_error(exc) from None
        raise gateway.GatewayError("invalid_request", "Operação inválida.")
