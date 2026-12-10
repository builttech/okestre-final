"""Safe provider diagnostics: classify structured errors, never expose raw payloads."""
from .gateway import GatewayError

# Curated supported text/function-calling suggestions, not an entitlement list.
# Actual accessible IDs are queried with the configured credential.
DEFAULT_MODEL = "gpt-6.2-sol"
RECOMMENDED = (
    ("gpt-6.2-sol", "GPT-6.2 Sol"),
    ("gpt-6.2-astra", "GPT-6.2 Astra"),
    ("gpt-6-luna", "GPT-6 Luna"),
)

def openai_error(exc):
    if isinstance(exc, GatewayError):
        return exc
    from openai import APIConnectionError, APITimeoutError, APIStatusError
    if isinstance(exc, APITimeoutError):
        return GatewayError("provider_timeout", "OpenAI API: tempo de resposta excedido.")
    if isinstance(exc, APIConnectionError):
        return GatewayError("provider_connection", "OpenAI API: não foi possível conectar. Verifique rede e proxy.")
    if isinstance(exc, APIStatusError):
        status = exc.status_code
        code = exc.code
        if code in ("insufficient_quota", "billing_hard_limit_reached", "organization_usage_limit_exceeded"):
            return GatewayError("insufficient_quota", "OpenAI API: cota ou limite de cobrança atingido. Verifique saldo e limites na plataforma API.")
        if status == 401:
            return GatewayError("invalid_api_key", "OpenAI API: chave inválida, expirada ou revogada. Revise Configurações → IA.")
        if status == 403:
            return GatewayError("provider_permission", "OpenAI API: acesso negado. Verifique permissões da chave, projeto e modelo.")
        if status == 404 or code == "model_not_found":
            return GatewayError("model_not_found", "OpenAI API: modelo inexistente, desativado ou não autorizado para esta chave.")
        if status == 429:
            return GatewayError("rate_limit", "OpenAI API: limite de requisições ou tokens atingido. Tente novamente após a janela de limite.")
        if status == 400:
            return GatewayError("provider_bad_request", "OpenAI API: solicitação rejeitada. Verifique compatibilidade do modelo com a API e ferramentas.")
        if status >= 500:
            return GatewayError("provider_unavailable", "OpenAI API: serviço temporariamente indisponível.")
    return GatewayError("provider_error", "Falha na execução OpenAI. Verifique a configuração, o modelo e a conectividade.")

def codex_error(payload):
    # Only use provider text for classification, never return it.
    import json
    raw = json.dumps(payload, ensure_ascii=False).lower()[:32000]
    if any(s in raw for s in ("usagelimitexceeded", "usage_limit_exceeded", "insufficient_quota", "usage limit", "out of credits", "credit balance", "billing_hard_limit")):
        return GatewayError("codex_usage_limit", "Codex: limite de uso ou créditos atingido. Consulte Consumo Codex e a janela de renovação da conta.")
    if any(s in raw for s in ("ratelimit", "rate_limit", "rate limit", "too many requests", "429")):
        return GatewayError("codex_rate_limit", "Codex: limite temporário de uso/requisições. Consulte Consumo Codex.")
    if any(s in raw for s in ("unauthorized", "authentication", "token expired", "401", "not authenticated", "not logged in")):
        return GatewayError("codex_auth", "Codex: autenticação inválida ou expirada. Reconecte a conta em Configurações → IA.")
    if any(s in raw for s in ("model_not_found", "model not found", "unsupported model", "model is not supported")):
        return GatewayError("codex_model", "Codex: modelo indisponível ou incompatível com a conta ou CLI.")
    if any(s in raw for s in ("connection", "network", "streamdisconnected", "stream_disconnected")):
        return GatewayError("codex_connection", "Codex: falha de conexão com o serviço. Verifique rede e versão do CLI.")
    return GatewayError("codex_provider_error", "Codex: execução rejeitada pelo serviço. Verifique conta, limites e versão do CLI.")

def list_models(config):
    import os
    from openai import OpenAI
    key = config.get("api_key") or os.getenv("OPENAI_API_KEY")
    if not isinstance(key, str) or not key.strip():
        raise GatewayError("missing_credentials", "Cadastre e salve a chave OpenAI antes de consultar os modelos.")
    import datetime
    import re
    try:
        with OpenAI(api_key=key, max_retries=0, timeout=15, base_url="https://api.openai.com/v1") as client:
            rows = client.models.list()
            result = []
            today = datetime.date.today().isoformat()
            for row in rows:
                mid = row.id
                # Keep text GPT models; exclude specialized modalities and snapshots.
                if not isinstance(mid,str) or not re.fullmatch(r"gpt-[0-9][a-zA-Z0-9.\-]{0,100}",mid):
                    continue
                if re.search(r"(?:audio|realtime|transcribe|tts|image|search|moderation|chat-latest|deep-research)",mid) or re.search(r"-\d{4}-\d{2}-\d{2}$",mid):
                    continue
                extra = getattr(row, "model_extra", None) or {}
                shutdown = extra.get("shutdown_date")
                if isinstance(shutdown,str) and shutdown <= today:
                    continue
                result.append(mid)
            names = dict(RECOMMENDED)
            return [{"id":mid,"label":names.get(mid,mid),"recommended":mid in names} for mid in sorted(set(result),key=lambda x:(x not in names,list(names).index(x) if x in names else 0,x))]
    except Exception as exc:
        raise openai_error(exc) from None


def _catalog_identity(config):
    import os
    from hashlib import sha256
    key = config.get("api_key") or os.getenv("OPENAI_API_KEY")
    return sha256(key.encode("utf-8")).hexdigest() if isinstance(key, str) and key.strip() else None


def _catalog_path(config_path):
    from pathlib import Path
    return Path(config_path).with_name("openai-model-catalog.json")


def _catalog_rows(rows):
    import re
    names = dict(RECOMMENDED)
    ids = []
    if not isinstance(rows, list) or len(rows) > 2048:
        raise ValueError("Invalid catalog")
    for row in rows:
        mid = row.get("id") if isinstance(row, dict) else None
        if not isinstance(mid, str) or not re.fullmatch(r"gpt-[0-9][a-zA-Z0-9.-]{0,100}", mid):
            raise ValueError("Invalid model")
        if mid not in ids:
            ids.append(mid)
    return [{"id": mid, "label": names.get(mid, mid), "recommended": mid in names} for mid in ids]


def cached_models(config, config_path):
    """Read the last explicit settings refresh. Never contact the provider."""
    import json
    from .credentials import unprotect
    path = _catalog_path(config_path)
    identity = _catalog_identity(config)
    if identity:
        try:
            if path.stat().st_size > 512000:
                raise ValueError("Catalog too large")
            data = json.loads(path.read_text(encoding="utf-8"))
            if unprotect(data.get("identity"), path.parent) == identity:
                return {"models": _catalog_rows(data["models"]), "source": "cached"}
        except (OSError, ValueError, TypeError, KeyError, AttributeError):
            pass
    return {"models": _catalog_rows([{"id": mid} for mid, _ in RECOMMENDED]), "source": "suggestions"}


def refresh_models(config, config_path):
    """Persist only catalog metadata, scoped to the effective API credential."""
    import json
    import os
    import tempfile
    rows = _catalog_rows(list_models(config))
    path = _catalog_path(config_path)
    identity = _catalog_identity(config)
    if identity is None:
        raise GatewayError("missing_credentials", "Cadastre e salve a chave OpenAI antes de consultar os modelos.")
    from .credentials import protect
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        protected_identity = protect(identity, path.parent)
        fd, name = tempfile.mkstemp(prefix=".openai-catalog-", suffix=".tmp", dir=path.parent)
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                json.dump({"identity": protected_identity, "models": rows}, stream, ensure_ascii=False)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(name, path)
        finally:
            if os.path.exists(name):
                os.unlink(name)
    except (OSError, ValueError):
        raise GatewayError("catalog_storage", "Não foi possível salvar o catálogo local. Revise as permissões do perfil.") from None
    return rows
