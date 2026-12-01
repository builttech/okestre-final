"""SDK-owned turns and native function calls, adapted to the existing SSE contract."""
import asyncio
import json
import os
import re

from agents import Agent, ModelSettings, OpenAIChatCompletionsModel, OpenAIResponsesModel, RunConfig, Runner
from agents.exceptions import MaxTurnsExceeded
from openai import AsyncOpenAI

from .tools import build_tools


def model_client(config):
    provider = config.get("provider") or "openai"
    model = config.get("model")
    if not model:
        raise ValueError("Selecione um modelo nas configurações do agente.")
    key = config.get("api_key") or (os.getenv("OPENAI_API_KEY") if provider == "openai" else None)
    if provider == "openai":
        if not key:
            raise ValueError("Chave OpenAI ausente na configuração e no ambiente.")
        client = AsyncOpenAI(api_key=key, max_retries=0, timeout=90)
        return OpenAIResponsesModel(model=model, openai_client=client), client
    if provider not in {'openai','codex-cli'}:
        raise ValueError('Use Codex CLI ou OpenAI API.')
    if provider == "gemini":
        if not key:
            raise ValueError("Chave Gemini não configurada.")
        url = "https://generativelanguage.googleapis.com/v1beta/openai/"
    elif provider == "ollama":
        url = (config.get("ollama_base_url") or "http://127.0.0.1:11434").rstrip("/") + "/v1"
        key = key or "ollama"
    else:
        raise ValueError("Provedor não suportado pelo runtime SDK.")
    client = AsyncOpenAI(api_key=key, base_url=url, max_retries=0, timeout=90)
    return OpenAIChatCompletionsModel(model=model, openai_client=client), client


def public_value(value, secrets=()):
    """Redact credential fields and known credentials before SSE/model output."""
    if isinstance(value, dict):
        is_secret = value.get("secret") is True
        return {k: "[redigido]" if k.lower() in {"api_key", "password", "token", "connection_string", "authorization", "private_key"} or (is_secret and k == "value") else public_value(v, secrets) for k, v in value.items()}
    if isinstance(value, list):
        return [public_value(v, secrets) for v in value]
    if isinstance(value, str):
        try:
            parsed = json.loads(value)
        except (ValueError, TypeError):
            parsed = None
        if isinstance(parsed, (dict, list)):
            return json.dumps(public_value(parsed, secrets), ensure_ascii=False)
        for secret in secrets:
            if secret:
                value = value.replace(secret, "[redigido]")
        return re.sub(r"sk-[A-Za-z0-9_-]{16,}", "[redigido]", value)
    return value


async def stream_agent(config, prompt, history, instructions, dispatch, *, model_override=None):
    if config.get('provider') == 'codex-cli' and model_override is None:
        from .codex import stream_codex
        async for item in stream_codex(config,prompt,history,instructions,dispatch):
            yield item
        return
    secrets = tuple(v for v in (config.get("api_key"), os.getenv("OPENAI_API_KEY")) if v)

    def event(kind, **payload):
        return "data: " + json.dumps(public_value(dict(type=kind, **payload), secrets), ensure_ascii=False) + "\n\n"

    client = None
    result = None
    try:
        model, client = (model_override, None) if model_override is not None else model_client(config)
        # A lock also serializes dispatch if a provider ignores parallel_tool_calls=False.
        lock = asyncio.Lock()

        async def safe_dispatch(name, args):
            async with lock:
                output = await dispatch(name, args)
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
        async with asyncio.timeout(float(config.get("timeout_seconds", 300))):
            async for update in result.stream_events():
                if update.type != "run_item_stream_event":
                    continue
                item = update.item
                if item.type == "tool_call_item":
                    raw = item.raw_item
                    calls[raw.call_id] = raw.name
                    yield event("tool_call", tool=raw.name, args=json.loads(raw.arguments))
                elif item.type == "tool_call_output_item":
                    yield event("tool_result", tool=calls.get(item.raw_item.get("call_id"), "ferramenta"), result=item.output)
        yield event("final", content=str(result.final_output or ""))
    except MaxTurnsExceeded:
        yield event("error", content="Limite de turnos atingido. A execução foi interrompida.", code="max_turns")
    except TimeoutError:
        yield event("error", content="Tempo máximo da execução atingido. Uma operação externa já iniciada pode continuar; confira seu resultado antes de repetir.", code="timeout")
    except asyncio.CancelledError:
        raise
    except ValueError as exc:
        yield event("error", content=str(exc), code="invalid_configuration_or_arguments")
    except Exception as exc:
        # SDK/provider exceptions may include request bodies or credential-bearing URLs.
        yield event("error", content="Falha na execução SDK. Verifique modelo, acesso e compatibilidade de ferramentas.", code=type(exc).__name__)
    finally:
        if result is not None and not result.is_complete:
            result.cancel()
        if client is not None:
            await client.close()
