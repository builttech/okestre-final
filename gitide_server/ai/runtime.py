"""SDK-owned turns and native function calls, adapted to the existing SSE contract."""
import asyncio
import json
import os
import re

from agents import Agent, ModelSettings, OpenAIResponsesModel, RunConfig, Runner
from agents.exceptions import MaxTurnsExceeded
from openai import AsyncOpenAI

from .tools import build_tools
from . import gateway, policy, observability as obs
from .execution_policy import RepeatGuard, InactivityDeadline
from contextlib import aclosing


class MeteredResponsesModel(OpenAIResponsesModel):
    """Keep the SDK's model implementation; intercept each provider request."""
    finance_run = None
    finance_model = None
    finance_bind = None

    async def get_response(self,*args,**kwargs):
        from .finops import charge_turn, usage_values
        with charge_turn(self.finance_run,self.finance_model,self.finance_bind) as meter:
            result=await super().get_response(*args,**kwargs)
            # SDK ModelResponse normalizes missing usage to zero; prefer raw.
            raw=getattr(result,"raw_usage",None)
            if isinstance(raw,dict):
                meter["usage"]={k:raw.get(k) for k in ("input_tokens","output_tokens","total_tokens")}
                detail=raw.get("input_tokens_details")
                meter["usage"]["cached_input_tokens"]=detail.get("cached_tokens") if isinstance(detail,dict) else None
                meter["complete"]=True
            return result

    async def stream_response(self,*args,**kwargs):
        from .finops import charge_turn, usage_values
        with charge_turn(self.finance_run,self.finance_model,self.finance_bind) as meter:
            async with aclosing(super().stream_response(*args,**kwargs)) as stream:
                async for chunk in stream:
                    if getattr(chunk,"type",None) in ("response.completed","response.incomplete"):
                        usage=getattr(getattr(chunk,"response",None),"usage",None)
                        meter["usage"]=usage_values(usage)
                        meter["complete"]=usage is not None
                    yield chunk


def model_client(config):
    if gateway.select_provider(config.get("provider") or "openai").id != "openai":
        raise gateway.GatewayError("unsupported_provider", "Use o adaptador Codex para esta conta.")
    model, key = gateway.openai_credentials(config)
    client = AsyncOpenAI(api_key=key, max_retries=0, timeout=config.get('idle_seconds', 90))
    return MeteredResponsesModel(model=model, openai_client=client), client


def public_value(value, secrets=()):
    return policy.redact(value, secrets)


async def stream_agent(config, prompt, history, instructions, dispatch, *, model_override=None, scope=None, bind=None, prompt_snapshot=None):
    """Compatibility entrypoint; every native stream passes the gateway."""
    scope = scope or gateway.Scope()
    run = None
    adapter_span = None
    adapter_started = None
    try:
        provider, config = gateway.prepare_config(config, scope)
        run = gateway.Run(provider, scope)
        if prompt_snapshot is not None:
            run.prompt_ref = prompt_snapshot.metadata()
        secrets = policy.credential_values(config)
        policy.validate_history(history)
        policy.context_limit([prompt, history, instructions, config.get('input_images', [])])
        prompt, history, instructions = (policy.redact(v, secrets) for v in (prompt, history, instructions))
        allowed = frozenset(config["enabled_tools"])
        blocked = None
        guard = RepeatGuard()

        async def authorized_dispatch(name, args):
            nonlocal blocked
            if blocked is not None:
                raise blocked
            if name not in allowed:
                blocked = gateway.GatewayError("disabled_tool", "Ferramenta desabilitada.")
                policy.audit_denial(run, blocked.code, bind=bind)
                raise blocked
            if run.tool_calls >= config["max_tool_calls"]:
                blocked = gateway.GatewayError("tool_limit", "Limite de ferramentas atingido.")
                policy.audit_denial(run, blocked.code, bind=bind)
                raise blocked
            try:
                policy.context_limit(args)
                try:
                    key = guard.before(name, args)
                except gateway.GatewayError as exc:
                    blocked = exc
                    policy.audit_denial(run, exc.code, bind=bind)
                    raise
                run.tool_calls += 1
                with obs.span(run.trace,"tool",name) as telemetry:
                    result = await dispatch(name, args)
                    if isinstance(result,str):
                        try:
                            data=json.loads(result)
                            if isinstance(data,dict):
                                if data.get("status")=="pending_approval":telemetry["outcome"]="approval_required"
                                elif data.get("status")=="error" or data.get("error"):telemetry["outcome"]=data.get("code","error")
                        except ValueError:
                            pass
                guard.after(key, policy.redact(result, secrets))
                if isinstance(result, str):
                    try:
                        parsed = json.loads(result)
                        if isinstance(parsed, dict) and parsed.get("status") == "pending_approval":
                            policy.audit_denial(run, "approval_required", bind=bind)
                    except ValueError:
                        pass
                return policy.redact(result, secrets)
            except policy.PolicyError as exc:
                policy.audit_denial(run, exc.code, bind=bind)
                return json.dumps({'status': 'error', 'code': exc.code, 'message': str(exc)}, ensure_ascii=False)

        with gateway.ADMISSION.acquire(run):
            if provider.id == 'openai':
                from .finops import reserve_run
                if model_override is None:
                    gateway.openai_credentials(config)
                reserve_run(run, config.get('model'), bind)
            adapter_started = obs.monotonic()
            adapter_span = run.trace.begin('adapter')
            if provider.id == "codex-cli" and model_override is None:
                from .codex import stream_codex
                adapter = stream_codex(config, prompt, history, instructions, authorized_dispatch)
            else:
                adapter = _stream_openai(config, prompt, history, instructions, authorized_dispatch, model_override=model_override, finance_run=run, finance_bind=bind)
            async with aclosing(adapter):
                async for chunk in adapter:
                    item = json.loads(chunk.removeprefix("data: "))
                    # The SDK may wrap dispatch exceptions; keep the gateway policy
                    # error stable, and never report success after a policy block.
                    if blocked is not None and item.get("type") in ("error", "final"):
                        item = {"type": "error", "code": blocked.code, "content": str(blocked)}
                    if item.get("type")=="consumption" and isinstance(item.get("usage"),dict):
                        usage=item["usage"]
                        if provider.id=="codex-cli":
                            run.trace.tokens("codex_thread_observed",usage.get("inputTokens"),usage.get("outputTokens"),usage.get("totalTokens"))
                    if provider.id=="openai" and item.get("type")=="final":
                        usage=item.pop("_local_usage",None)
                        if isinstance(usage,dict):
                            run.trace.tokens("api_reported",usage.get("input"),usage.get("output"),usage.get("total"),cached_input_tokens=usage.get("cached"))
                    outcome = gateway.terminal_outcome(item)
                    if outcome:
                        run.outcome = outcome
                    item["run_id"] = run.id
                    item["provider"] = provider.id
                    if run.prompt_ref is not None:
                        item["prompt_ref"] = dict(run.prompt_ref)
                    yield "data: " + json.dumps(policy.redact(item, secrets), ensure_ascii=False) + "\n\n"
    except (gateway.GatewayError, policy.PolicyError) as exc:
        if run:
            run.outcome = exc.code
            if isinstance(exc, policy.PolicyError):
                policy.audit_denial(run, exc.code, bind=bind)
        yield "data: " + json.dumps({"type": "error", "code": exc.code, "content": str(exc), **({"run_id": run.id, "provider": run.provider.id} if run else {})}, ensure_ascii=False) + "\n\n"
    except asyncio.CancelledError:
        if run:
            run.outcome = "cancelled"
        raise
    finally:
        if run:
            if adapter_span is not None:
                run.trace.end(adapter_span, adapter_started, run.outcome)
            gateway.record_run(run, bind=bind)


async def _stream_openai(config, prompt, history, instructions, dispatch, *, model_override=None, finance_run=None, finance_bind=None):
    secrets = tuple(v for v in (config.get("api_key"), os.getenv("OPENAI_API_KEY")) if v)

    def event(kind, **payload):
        return "data: " + json.dumps(public_value(dict(type=kind, **payload), secrets), ensure_ascii=False) + "\n\n"

    client = None
    result = None
    deadline = InactivityDeadline(float(config.get('timeout_seconds', 300)), config.get('idle_seconds'))
    try:
        model, client = (model_override, None) if model_override is not None else model_client(config)
        if isinstance(model,MeteredResponsesModel):
            model.finance_run=finance_run
            model.finance_model=config.get('model')
            model.finance_bind=finance_bind
        # A lock also serializes dispatch if a provider ignores parallel_tool_calls=False.
        lock = asyncio.Lock()

        async def safe_dispatch(name, args):
            async with lock:
                deadline.touch()
                output = await dispatch(name, args)
                deadline.touch()
                return public_value(output, secrets)

        agent = Agent(
            name="Okestre", instructions=instructions, model=model,
            tools=build_tools(config.get("enabled_tools", []), safe_dispatch),
            model_settings=ModelSettings(parallel_tool_calls=False),
        )
        messages = [{"role": x["role"], "content": str(x["content"])} for x in (history or [])[-24:]
                    if isinstance(x, dict) and x.get("role") in {"user", "assistant"} and x.get("content")]
        content=([{'type':'input_text','text':prompt}]+[{'type':'input_image','image_url':image} for image in config.get('input_images',[])]) if config.get('input_images') else prompt
        messages.append({"role": "user", "content": content})
        yield event("start", prompt=prompt, engine="openai-agents")
        yield event("status", content="Executando pelo OpenAI Agents SDK...")
        result = Runner.run_streamed(agent, input=messages, max_turns=int(config.get("max_turns", 50)),
                                     run_config=RunConfig(tracing_disabled=True, trace_include_sensitive_data=False))
        calls = {}
        async with deadline:
            async for update in result.stream_events():
                if update.type == "raw_response_event" and getattr(update.data, "type", "") in {"response.output_text.delta", "response.reasoning_text.delta", "response.reasoning_summary_text.delta", "response.function_call_arguments.delta"}:
                    if getattr(update.data, "delta", None):
                        deadline.touch()
                if update.type != "run_item_stream_event":
                    continue
                deadline.touch()
                item = update.item
                if item.type == "tool_call_item":
                    raw = item.raw_item
                    calls[raw.call_id] = raw.name
                    yield event("tool_call", tool=raw.name, args=json.loads(raw.arguments))
                elif item.type == "tool_call_output_item":
                    yield event("tool_result", tool=calls.get(item.raw_item.get("call_id"), "ferramenta"), result=item.output)
        usage=getattr(getattr(result,"context_wrapper",None),"usage",None)
        counters={key:getattr(usage,attr,None) for key,attr in (("input","input_tokens"),("output","output_tokens"),("total","total_tokens"))} if usage is not None else None
        if counters is not None:
            counters["cached"]=getattr(getattr(usage,"input_tokens_details",None),"cached_tokens",None)
        yield event("final", content=str(result.final_output or ""), _local_usage=counters)
    except gateway.GatewayError as exc:
        yield event("error", content=str(exc), code=exc.code)
    except MaxTurnsExceeded:
        yield event("error", content="Limite de turnos atingido. A execução foi interrompida.", code="max_turns")
    except TimeoutError:
        yield event("error", content=("Execução interrompida por inatividade." if deadline.code()=="idle_timeout" else "Teto de segurança da execução atingido.") + " Uma operação externa já iniciada pode continuar; confira seu resultado antes de repetir.", code=deadline.code())
    except asyncio.CancelledError:
        raise
    except ValueError as exc:
        yield event("error", content=str(exc), code="invalid_configuration_or_arguments")
    except Exception as exc:
        from .provider_diagnostics import openai_error
        failure = openai_error(exc)
        yield event("error", content=str(failure), code=failure.code)
    finally:
        if result is not None and not result.is_complete:
            result.cancel()
        if client is not None:
            await client.close()
