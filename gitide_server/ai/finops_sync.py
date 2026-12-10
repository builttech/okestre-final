"""Explicit, read-only organization cost synchronization. Never persist credentials."""
from datetime import datetime, timezone
from threading import Lock
from time import monotonic
import re
import httpx
from .finops import FinOpsError
from .finops_import import MAX_IMPORT, PROJECT_ID, month_bounds, parse, import_costs

URL = "https://api.openai.com/v1/organization/costs"
_LOCK = Lock()


def sync_costs(bind, pid, period, provider_project, admin_key, actor, *, transport=None):
    if not isinstance(provider_project,str) or not PROJECT_ID.fullmatch(provider_project):
        raise FinOpsError("finops_invalid","Informe o ID exato do projeto OpenAI.")
    if type(actor) is not int or actor<1:
        raise FinOpsError("finops_invalid","Administrador inválido.")
    if not isinstance(admin_key,str) or not re.fullmatch(r"sk-admin-[A-Za-z0-9_-]{8,512}",admin_key):
        raise FinOpsError("finops_invalid","Informe uma chave administrativa da organização OpenAI.")
    start,end=month_bounds(period)
    today=int(datetime.now(timezone.utc).timestamp())//86400*86400
    end=min(end,today)
    if end<=start:
        raise FinOpsError("finops_invalid","Ainda não há dias UTC encerrados nesta competência.")
    if not _LOCK.acquire(blocking=False):
        raise FinOpsError("finops_busy","Outra consulta financeira está em andamento.")
    try:
        params={"start_time":start,"end_time":end,"bucket_width":"1d","limit":31,
                "project_ids":[provider_project],"group_by":["project_id"]}
        deadline=monotonic()+25
        try:
            with httpx.Client(transport=transport,timeout=httpx.Timeout(10,connect=5),
                              follow_redirects=False,trust_env=False) as client:
                with client.stream("GET",URL,params=params,headers={"Authorization":"Bearer "+admin_key,
                                    "Accept":"application/json"}) as response:
                    if response.status_code in (401,403):
                        raise FinOpsError("finops_permission","Chave administrativa inválida ou sem acesso aos custos.")
                    if response.status_code==429:
                        raise FinOpsError("finops_busy","Limite de consultas do provedor atingido.")
                    if response.status_code!=200:
                        raise FinOpsError("finops_unavailable","Consulta de custos indisponível no provedor.")
                    chunks=bytearray()
                    for part in response.iter_bytes(chunk_size=16384):
                        if monotonic()>deadline or len(chunks)+len(part)>MAX_IMPORT:
                            raise FinOpsError("finops_invalid","Resposta financeira excede os limites.")
                        chunks.extend(part)
            raw=chunks.decode("utf-8")
        except (httpx.HTTPError,UnicodeError):
            raise FinOpsError("finops_unavailable","Não foi possível consultar os custos da OpenAI.") from None
        data=parse(raw)
        # A month fits within one page. Reject incomplete or unexpected coverage;
        # do not replace previously imported data with a partial response.
        if not isinstance(data,dict) or data.get("object")!="page" or data.get("has_more") is not False or data.get("next_page") is not None:
            raise FinOpsError("finops_invalid","Resposta incompleta do provedor. Nenhum custo foi atualizado.")
        buckets=data.get("data")
        if not isinstance(buckets,list) or len(buckets)!=(end-start)//86400:
            raise FinOpsError("finops_invalid","Cobertura diária incompleta. Nenhum custo foi atualizado.")
        actual=[]
        for bucket in buckets:
            if not isinstance(bucket,dict) or type(bucket.get("start_time")) is not int or type(bucket.get("end_time")) is not int:
                raise FinOpsError("finops_invalid","Intervalo financeiro inválido.")
            actual.append((bucket["start_time"],bucket["end_time"]))
        if sorted(actual)!=[(i,i+86400) for i in range(start,end,86400)]:
            raise FinOpsError("finops_invalid","Cobertura do provedor não corresponde ao período consultado.")
        return import_costs(bind,pid,period,provider_project,raw,actor,source="provider_api")
    finally:
        _LOCK.release()
