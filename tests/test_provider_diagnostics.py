import httpx
import pytest
from types import SimpleNamespace
from openai import APIStatusError
from gitide_server.ai import gateway, provider_diagnostics as diagnostics

@pytest.mark.parametrize("status,code,expected",[
    (401,"invalid_api_key","invalid_api_key"),(403,"permission_denied","provider_permission"),
    (404,"model_not_found","model_not_found"),(429,"insufficient_quota","insufficient_quota"),
    (429,"rate_limit_exceeded","rate_limit"),(400,"invalid_request_error","provider_bad_request"),
    (503,"server_error","provider_unavailable"),
])
def test_openai_errors(status,code,expected):
    response=httpx.Response(status,request=httpx.Request("POST","https://api.openai.com/v1/responses"))
    exc=APIStatusError("PRIVATE_API_KEY",response=response,body={"code":code})
    result=diagnostics.openai_error(exc)
    assert result.code==expected and "PRIVATE_API_KEY" not in str(result)

def test_other_provider_id_is_rejected():
    with pytest.raises(gateway.GatewayError) as exc:
        gateway.openai_credentials({"api_key":"dummy","model":"anthropic/claude-sonnet"})
    assert exc.value.code=="invalid_model"

def test_model_catalog_uses_saved_key_and_filters(monkeypatch):
    class Client:
        def __init__(self,**kwargs):
            assert kwargs["api_key"]=="dummy"
            assert kwargs["base_url"]=="https://api.openai.com/v1"
            self.models=SimpleNamespace(list=lambda: [SimpleNamespace(id=id,model_extra=extra) for id,extra in [
                ("gpt-6.2-sol",{}),("gpt-6.2-astra",{}),("gpt-6-luna",{}),("gpt-4o",{"shutdown_date":"2020-01-01"}),
                ("gpt-6-realtime",{}),("gpt-image-2",{}),("gpt-6.2-sol-2026-11-01",{}),("anthropic/claude",{})]])
        def __enter__(self):return self
        def __exit__(self,*args):pass
    monkeypatch.setattr("openai.OpenAI",Client)
    assert [m["id"] for m in diagnostics.list_models({"api_key":"dummy"})]==["gpt-6.2-sol","gpt-6.2-astra","gpt-6-luna"]

@pytest.mark.parametrize("payload,code",[
    ({"codexErrorInfo":"usageLimitExceeded","message":"PRIVATE_SECRET"},"codex_usage_limit"),
    ({"message":"rate limit exceeded PRIVATE_SECRET"},"codex_rate_limit"),
    ({"message":"authentication expired PRIVATE_SECRET"},"codex_auth"),
    ({"message":"other PRIVATE_SECRET"},"codex_provider_error"),
])
def test_codex_error_is_safe(payload,code):
    result=diagnostics.codex_error(payload)
    assert result.code==code and "PRIVATE_SECRET" not in str(result)


def test_cached_catalog_is_local_and_scoped_to_credential(tmp_path, monkeypatch):
    config_path = tmp_path / "agent_config.json"
    config = {"api_key":"test-credential"}
    calls=[]
    def discover(c):
        calls.append(c)
        return [{"id":"gpt-6.2-astra","label":"GPT-6.2 Astra"},{"id":"gpt-99-test","label":"gpt-99-test"}]
    monkeypatch.setattr(diagnostics,"list_models",discover)
    assert diagnostics.cached_models(config,config_path)["source"]=="suggestions"
    assert not calls
    rows=diagnostics.refresh_models(config,config_path)
    assert len(calls)==1
    assert diagnostics.cached_models(config,config_path)=={"models":rows,"source":"cached"}
    assert diagnostics.cached_models({"api_key":"different-credential"},config_path)["source"]=="suggestions"
    monkeypatch.delenv("OPENAI_API_KEY",raising=False)
    assert diagnostics.cached_models({"api_key":""},config_path)["source"]=="suggestions"
    assert len(calls)==1
    path=tmp_path/"openai-model-catalog.json"
    assert "test-credential" not in path.read_text()
    path.write_text("corrupt")
    assert diagnostics.cached_models(config,config_path)["source"]=="suggestions"
    assert len(calls)==1

def test_empty_catalog_is_not_replaced_by_suggestions(tmp_path,monkeypatch):
    config_path=tmp_path/"agent_config.json"
    config={"api_key":"test-credential"}
    monkeypatch.setattr(diagnostics,"list_models",lambda c:[])
    assert diagnostics.refresh_models(config,config_path)==[]
    assert diagnostics.cached_models(config,config_path)=={"models":[],"source":"cached"}
