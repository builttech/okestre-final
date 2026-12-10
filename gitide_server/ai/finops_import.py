"""Validated offline imports. No provider credential or network access in the app."""
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
import json
import re
from hashlib import sha256
from .finops import FinOpsError, MAX_AMOUNT, MAX_RATE, number, validate_model, now, to_usd

MAX_IMPORT=512*1024
PROJECT_ID=re.compile(r"proj_[A-Za-z0-9_-]{1,100}\Z")


def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_finops_provider_costs (
        project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        period TEXT NOT NULL, provider_project TEXT NOT NULL, amount INTEGER NOT NULL,
        covered_start INTEGER NOT NULL, covered_end INTEGER NOT NULL, imported_at TEXT NOT NULL,
        imported_by INTEGER NOT NULL, source_digest TEXT NOT NULL, bucket_count INTEGER NOT NULL,
        PRIMARY KEY(project_id,period))""")


def bad(message="Documento financeiro inválido."):
    return FinOpsError("finops_invalid",message)


def parse(raw):
    if not isinstance(raw,str) or len(raw.encode("utf-8"))>MAX_IMPORT:
        raise bad("Importação limitada a 512 KiB.")
    try:
        def pairs(items):
            result={}
            for k,v in items:
                if k in result:raise ValueError()
                result[k]=v
            return result
        return json.loads(raw,parse_float=Decimal,object_pairs_hook=pairs,
                          parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
    except (ValueError,RecursionError,InvalidOperation):
        raise bad() from None


def rate_number(value, maximum=MAX_RATE):
    if type(value) not in (int,Decimal):
        raise bad("Use tarifas numéricas em USD por milhão de tokens.")
    d=Decimal(value)
    if not d.is_finite() or not 0<=d<=Decimal(maximum)/1000000 or d.as_tuple().exponent < -6:
        raise bad("Tarifa inválida (até seis casas decimais).")
    return int(d*1000000)


def import_rates(bind,pid,raw,fx_rate=None):
    data=parse(raw)
    if not isinstance(data,dict) or not {"version","rates"}<=set(data) or set(data)-{"version","rates","currency"} or type(data["version"]) is not int or data["version"]!=1:
        raise bad("Use o formato de tarifas version 1.")
    currency=data.get("currency","USD")
    if currency not in ("BRL","USD") or (currency=="BRL" and fx_rate is None):
        raise bad("Informe a moeda do arquivo e a referência cambial para tarifas em reais.")
    maximum=MAX_RATE*100 if currency=="BRL" else MAX_RATE
    rows=data["rates"]
    if not isinstance(rows,list) or not 1<=len(rows)<=64:raise bad("Importe entre 1 e 64 tarifas.")
    prepared={}
    for row in rows:
        if not isinstance(row,dict) or not {"model","kind","input","output"}<=set(row) or set(row)-{"model","kind","input","output","cached_input"}:
            raise bad()
        model=validate_model(row["model"]);kind=row["kind"]
        if kind not in ("inference","embedding"):raise bad()
        i,o=rate_number(row["input"],maximum),rate_number(row["output"],maximum)
        cached=rate_number(row["cached_input"],maximum) if row.get("cached_input") is not None else None
        if (kind=="embedding" and (o!=0 or cached is not None)) or (cached is not None and cached>i) or (model,kind) in prepared:
            raise bad("Tarifa duplicada ou incompatível com a categoria.")
        prepared[(model,kind)]=(i,o,cached)
    with bind.begin() as db:
        db.exec_driver_sql("BEGIN IMMEDIATE")
        existing=set(tuple(r) for r in db.exec_driver_sql("SELECT model,kind FROM ai_finops_rates WHERE project_id=?",(pid,)))
        if len(existing|set(prepared))>64:raise bad("Limite de tarifas atingido.")
        stamp=now()
        for (model,kind),(i,o,cached) in prepared.items():
            if currency=="BRL":
                i=to_usd(db,pid,i,fx_rate,MAX_RATE)
                o=to_usd(db,pid,o,fx_rate,MAX_RATE)
                cached=to_usd(db,pid,cached,fx_rate,MAX_RATE) if cached is not None else None
            db.exec_driver_sql("""INSERT INTO ai_finops_rates(project_id,model,kind,input_rate,output_rate,updated_at,cached_rate) VALUES(?,?,?,?,?,?,?)
                ON CONFLICT(project_id,model,kind) DO UPDATE SET input_rate=excluded.input_rate,
                output_rate=excluded.output_rate,updated_at=excluded.updated_at,cached_rate=excluded.cached_rate""",
                (pid,model,kind,i,o,stamp,cached))
    return {"imported":len(prepared)}


def month_bounds(period):
    if not isinstance(period,str) or not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])",period):
        raise bad("Período inválido.")
    try:
        y,m=map(int,period.split("-"))
        start=int(datetime(y,m,1,tzinfo=timezone.utc).timestamp())
        end=int(datetime(y+int(m==12),m%12+1,1,tzinfo=timezone.utc).timestamp())
        return start,end
    except (ValueError,OverflowError,OSError):
        raise bad("Período inválido.") from None


def import_costs(bind,pid,period,provider_project,raw,actor,*,source="json_import"):
    if source not in ("json_import","provider_api"):
        raise bad()
    if not isinstance(provider_project,str) or not PROJECT_ID.fullmatch(provider_project):
        raise bad("Informe o ID exato do projeto OpenAI.")
    if type(actor) is not int or actor<1:raise bad("Administrador inválido.")
    start,end=month_bounds(period)
    data=parse(raw)
    if not isinstance(data,dict) or data.get("object")!="page" or data.get("has_more") is not False or data.get("next_page") is not None:
        raise bad("Importe a resposta completa da Costs API, sem páginas pendentes.")
    buckets=data.get("data")
    if not isinstance(buckets,list) or not 1<=len(buckets)<=31:raise bad("Importe os buckets diários da competência UTC.")
    seen=set();total=Decimal(0);intervals=[];rows=0
    for bucket in buckets:
        if not isinstance(bucket,dict) or bucket.get("object")!="bucket":raise bad()
        a,b=bucket.get("start_time"),bucket.get("end_time")
        if type(a) is not int or type(b) is not int or not start<=a<b<=end or a%86400 or b-a>86400 or a in seen:
            raise bad("Buckets duplicados ou fora da competência.")
        seen.add(a);intervals.append((a,b))
        results=bucket.get("results")
        if not isinstance(results,list) or len(results)>4096:raise bad()
        rows+=len(results)
        if rows>20000:raise bad()
        for row in results:
            if not isinstance(row,dict) or row.get("project_id")!=provider_project:
                raise bad("A resposta deve ser agrupada e filtrada pelo projeto OpenAI informado.")
            amount=row.get("amount")
            if not isinstance(amount,dict) or amount.get("currency")!="usd" or type(amount.get("value")) not in (int,Decimal):
                raise bad("Somente valores em USD são aceitos.")
            value=Decimal(amount["value"])
            if not value.is_finite() or abs(value)>Decimal(MAX_AMOUNT)/1000000 or value.as_tuple().exponent < -18:
                raise bad("Valor do provedor inválido.")
            total+=value
    intervals.sort()
    if any(left[1]!=right[0] for left,right in zip(intervals,intervals[1:])):
        raise bad("Os buckets importados devem ser contínuos.")
    if abs(total)>Decimal(MAX_AMOUNT)/1000000:raise bad("Total fora dos limites.")
    amount=int((total*1000000).quantize(Decimal(1),rounding=ROUND_HALF_UP))
    with bind.begin() as db:
        db.exec_driver_sql("BEGIN IMMEDIATE")
        db.exec_driver_sql("""INSERT INTO ai_finops_provider_costs(project_id,period,provider_project,amount,covered_start,covered_end,imported_at,imported_by,source_digest,bucket_count,source)
            VALUES(?,?,?,?,?,?,?,?,?,?,?)
            ON CONFLICT(project_id,period) DO UPDATE SET provider_project=excluded.provider_project,
            amount=excluded.amount,covered_start=excluded.covered_start,covered_end=excluded.covered_end,
            imported_at=excluded.imported_at,imported_by=excluded.imported_by,source_digest=excluded.source_digest,
            bucket_count=excluded.bucket_count,source=excluded.source""",(pid,period,provider_project,amount,intervals[0][0],intervals[-1][1],
                now(),actor,sha256(raw.encode("utf-8")).hexdigest(),len(buckets),source))
    return {"imported":len(buckets),"amount":amount}
