"""Shared local AI admission, provider selection and run identity.

This module is independent of HTTP, UI and storage. Adapters must not switch
providers, retry side effects, or derive permissions from model output.
"""
from contextlib import contextmanager
from dataclasses import dataclass, field
from threading import Lock
from time import monotonic
from types import MappingProxyType
from uuid import uuid4
import math
import os
import re
from . import observability as obs


@dataclass(frozen=True)
class Provider:
    id: str
    accounting: str
    timeout: float
    max_turns: int
    max_tools: int


PROVIDERS = MappingProxyType({
    "openai": Provider("openai", "api", 300, 50, 50),
    "codex-cli": Provider("codex-cli", "codex_account", 180, 50, 12),
})


class GatewayError(ValueError):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def select_provider(value):
    if not isinstance(value, str) or value not in PROVIDERS:
        raise GatewayError("unsupported_provider", "Use Codex CLI ou OpenAI API.")
    return PROVIDERS[value]


def openai_credentials(config):
    key = config.get("api_key") or os.getenv("OPENAI_API_KEY")
    model = config.get("model")
    if not isinstance(model, str) or not model.strip() or len(model) > 120:
        raise GatewayError("invalid_model", "Selecione um modelo OpenAI válido.")
    if "/" in model or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,119}", model):
        raise GatewayError("invalid_model", "Selecione um ID de modelo da OpenAI API, sem prefixos de outros provedores (por exemplo, gpt-6.2-sol).")
    if not isinstance(key, str) or not key.strip():
        raise GatewayError("missing_credentials", "Chave OpenAI ausente na configuração e no ambiente.")
    return model, key


def configured(provider, model, api_key):
    """Check local configuration only; account availability is verified on use."""
    try:
        selected = select_provider(provider)
        if selected.id == "openai":
            openai_credentials({"model": model, "api_key": api_key})
        return True
    except GatewayError:
        return False


@dataclass(frozen=True)
class Scope:
    # Set only by server-side entrypoints, never by tool arguments.
    project_id: int | None = None
    operation: str = "agent"

    def __post_init__(self):
        if self.project_id is not None and (type(self.project_id) is not int or self.project_id <= 0):
            raise ValueError("Invalid project scope.")
        if self.operation not in {"agent", "page", "workflow", "completion", "builder", "evaluation"}:
            raise ValueError("Invalid AI operation.")


def _limit(value, maximum, integer=False):
    if type(value) not in (int, float) or not math.isfinite(value) or value <= 0:
        raise GatewayError("invalid_limits", "Limites de execução inválidos.")
    if integer and type(value) is not int:
        raise GatewayError("invalid_limits", "Limites de execução inválidos.")
    return min(value, maximum)


def prepare_config(config, scope=None):
    from .execution_policy import resolve
    provider = select_provider(config.get("provider", "openai"))
    limits = resolve((scope or Scope()).operation, config)
    # Legacy explicit limits remain reductions; defaults are per context.
    normalized = dict(config)
    normalized["provider"] = provider.id
    normalized["timeout_seconds"] = _limit(config.get("timeout_seconds", limits.hard_seconds), limits.hard_seconds)
    normalized["idle_seconds"] = min(limits.idle_seconds, normalized["timeout_seconds"])
    normalized["max_turns"] = _limit(config.get("max_turns", limits.max_turns), limits.max_turns, True)
    normalized["max_tool_calls"] = _limit(config.get("max_tool_calls", limits.max_tools), limits.max_tools, True)
    normalized["observed_tokens"] = limits.observed_tokens
    from .tools import CONTRACTS
    enabled = config.get("enabled_tools", [])
    if not isinstance(enabled, (list, tuple)) or any(not isinstance(name, str) or name not in CONTRACTS for name in enabled):
        raise GatewayError("invalid_tools", "Configuração contém ferramentas inválidas.")
    normalized["enabled_tools"] = list(dict.fromkeys(enabled))
    return provider, normalized


@dataclass
class Run:
    provider: Provider
    scope: Scope
    id: str = field(default_factory=lambda: uuid4().hex)
    started: float = field(default_factory=monotonic)
    outcome: str = "interrupted"
    tool_calls: int = 0
    discovery_calls: int = 0
    prompt_ref: dict | None = None
    failure_code: str | None = None
    trace: obs.Trace = field(init=False, repr=False)
    finops_entry: str | None = field(default=None, repr=False)
    finops_usage_complete: bool = field(default=True, repr=False)
    finops_accounting_failed: bool = field(default=False, repr=False)

    def __post_init__(self):
        self.trace = obs.Trace(self.scope.project_id, self.scope.operation, self.provider.id, self.id)

    def metadata(self):
        # Allowlisted operational metadata; no inputs, results, keys or model text.
        return {
            "run_id": self.id,
            "provider": self.provider.id,
            "accounting": self.provider.accounting,
            "operation": self.scope.operation,
            "project_id": self.scope.project_id,
            "duration_ms": max(0, int((monotonic() - self.started) * 1000)),
            "outcome": self.outcome,
            "tool_calls": self.tool_calls,
            "discovery_calls": self.discovery_calls,
            **({"failure_code": self.failure_code} if self.failure_code else {}),
            **({"prompt": dict(self.prompt_ref)} if self.prompt_ref is not None else {}),
        }


class Admission:
    """Process-local concurrency cap; no queue or distributed-lock claims."""
    def __init__(self, maximum=8, per_project=4):
        self.maximum = maximum
        self.per_project = per_project
        self.lock = Lock()
        self.active = {}
        self.active_runs = {}

    @contextmanager
    def acquire(self, run):
        with self.lock:
            project = run.scope.project_id
            count = sum(v == project for v in self.active.values())
            if len(self.active) >= self.maximum or count >= self.per_project:
                raise GatewayError("busy", "Limite de execuções de IA simultâneas atingido.")
            self.active[run.id] = project
            self.active_runs[run.id] = run
        try:
            yield run
        finally:
            with self.lock:
                self.active.pop(run.id, None)
                self.active_runs.pop(run.id, None)

    def project_runs(self, project_id):
        with self.lock:
            return tuple(run for run in self.active_runs.values() if run.scope.project_id==project_id)


ADMISSION = Admission()


def record_run(run, *, bind=None):
    """Persist scoped metadata with the existing activity store, fail safely.

    This is operational telemetry, not a durable budget reservation or audit
    authorization. Unscoped adapter tests and system calls do not write a log.
    """
    if run.scope.project_id is None:
        return
    try:
        import json
        from sqlalchemy.orm import Session
        from gitide_server.database import ActivityLog, engine
        from .finops import settle_run
        try:
            settle_run(run, bind if bind is not None else engine)
        except Exception:
            import logging
            logging.getLogger(__name__).warning("Não foi possível liquidar a reserva financeira.")
        obs.record_run(run, bind if bind is not None else engine)
        with Session(bind=bind if bind is not None else engine) as db:
            db.add(ActivityLog(project_id=run.scope.project_id, action_type="AI_RUN",
                               details=json.dumps(run.metadata(), ensure_ascii=False)))
            db.commit()
    except Exception:
        import logging
        logging.getLogger(__name__).warning("Não foi possível registrar metadados do gateway de IA.")


def terminal_outcome(item):
    kind = item.get("type")
    if kind == "final":
        return "completed"
    if kind == "error":
        code = item.get("code")
        if isinstance(code, str) and re.fullmatch(r"[a-zA-Z0-9_]{1,64}", code):
            return code
        return "error"
    return None


def complete_text(provider, model, api_key, messages, instructions, *, response_schema=None, scope=None, execution_policies=None):
    """Synchronous completion adapter used by existing project assistants."""
    scope = scope or Scope(operation="completion")
    selected = select_provider(provider)
    if selected.id == "codex-cli":
        # The stream gateway owns admission; do not acquire a second slot.
        import asyncio
        import json
        from contextlib import aclosing
        from concurrent.futures import ThreadPoolExecutor
        from .runtime import stream_agent

        from . import policy
        from .prompt_registry import resolve_for_run
        template = (resolve_for_run(scope.project_id, "completion.guidance", policy.credential_values({"api_key": api_key}))
                    if scope.project_id is not None else None)

        async def complete():
            async def unused(*args):
                raise ValueError("Ferramentas não disponíveis nesta chamada.")
            prompt = str(messages[-1].get("content", "")) if messages else ""
            system = instructions
            if template and template.body:
                system += "\n\nOrientações de apresentação (preserve o contrato de saída):\n" + template.body
            if response_schema:
                system += "\nResponda somente JSON válido conforme este schema: " + json.dumps(response_schema)
            result = None
            async with aclosing(stream_agent(
                {"provider": "codex-cli", "enabled_tools": [], "execution_policies": execution_policies},
                prompt, messages[:-1], system, unused, scope=scope, prompt_snapshot=template
            )) as stream:
                async for chunk in stream:
                    item = json.loads(chunk.removeprefix("data: "))
                    if item["type"] == "error":
                        raise GatewayError(item.get("code", "error"), item["content"])
                    if item["type"] == "final":
                        result = item["content"]
            if result is None:
                raise GatewayError("incomplete", "A IA não concluiu a execução.")
            return result
        with ThreadPoolExecutor(max_workers=1) as pool:
            return pool.submit(lambda: asyncio.run(complete())).result()

    answer = complete_chat(
        {"provider": provider, "model": model, "api_key": api_key, "execution_policies": execution_policies},
        [{"role": "system", "content": instructions}] + [
            {"role": "assistant" if m["role"] == "assistant" else "user", "content": m["content"]}
            for m in messages
        ],
        scope=scope, json_mode=True,
    )
    return answer.choices[0].message.content


def complete_chat(config, messages, *, scope, json_mode=False, bind=None, return_run=False):
    """Explicit OpenAI chat adapter; also supports document/image conversion."""
    from . import policy
    from .execution_policy import resolve
    selected = select_provider(config.get("provider"))
    limits = resolve("completion" if scope.operation=="evaluation" else scope.operation, config)
    if selected.id != "openai":
        raise GatewayError("unsupported_provider", "Esta operação requer OpenAI API selecionada explicitamente.")
    run = Run(selected, scope)
    try:
        with ADMISSION.acquire(run):
            model, key = openai_credentials(config)
            secrets = policy.credential_values(config)
            if scope.project_id is not None and scope.operation!="evaluation":
                from .prompt_registry import resolve_for_run
                template = resolve_for_run(scope.project_id, "completion.guidance", secrets)
                run.prompt_ref = template.metadata()
                if template.body:
                    messages = [{"role": "system", "content": "Orientações de apresentação do projeto (preserve o contrato de saída):\n" + template.body}, *messages]
            policy.context_limit(messages)
            messages = policy.redact(messages, secrets)
            from openai import OpenAI
            options = {"response_format": {"type": "json_object"}} if json_mode else {}
            timeout=min(limits.idle_seconds, limits.hard_seconds)
            if scope.operation=="evaluation":
                options["max_completion_tokens"]=2048
                timeout=min(timeout,60)
            from .finops import reserve_run
            reserve_run(run, model, bind)
            with OpenAI(api_key=key, max_retries=0, timeout=timeout) as client:
                with obs.span(run.trace,"provider"):
                    answer = client.chat.completions.create(model=model, messages=messages, **options)
                usage = getattr(answer, "usage", None)
                if usage is not None:
                    run.trace.tokens("api_reported",getattr(usage,"prompt_tokens",None),getattr(usage,"completion_tokens",None),getattr(usage,"total_tokens",None),cached_input_tokens=getattr(getattr(usage,"prompt_tokens_details",None),"cached_tokens",None))
                content = answer.choices[0].message.content
                if not isinstance(content, str) or not content.strip():
                    raise GatewayError("empty_response", "O modelo não retornou conteúdo.")
            answer.choices[0].message.content = policy.redact(content, secrets)
            run.outcome = "completed"
            return (answer,run.id) if return_run else answer
    except policy.PolicyError as exc:
        run.outcome = exc.code
        policy.audit_denial(run, exc.code)
        raise GatewayError(exc.code, str(exc)) from None
    except GatewayError as exc:
        run.outcome = exc.code
        raise
    except Exception:
        run.outcome = "provider_error"
        raise GatewayError("provider_error", "Falha na chamada OpenAI. Verifique modelo, acesso e configuração.") from None
    finally:
        record_run(run,bind=bind)


def discovery_client(config, project_id):
    """Minimal client protocol used by MarkItDown, without implicit API billing."""
    from types import SimpleNamespace
    if config.get("provider") != "openai":
        return None
    model, key = openai_credentials(config)
    pinned = {"provider": "openai", "model": model, "api_key": key,
              "execution_policies": config.get("execution_policies")}
    scope = Scope(project_id, "completion")

    def create(*, model, messages):
        if model != pinned["model"]:
            raise GatewayError("invalid_model", "O conversor não pode trocar o modelo selecionado.")
        return complete_chat(pinned, messages, scope=scope)

    return SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
