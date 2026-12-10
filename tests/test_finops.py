"""Phase 8 financial controls. No live provider or charges."""
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
import pytest
from sqlalchemy.orm import Session
from gitide_server import database
from gitide_server.ai import finops as f, gateway, observability as obs
from gitide_server.persistence import create_sqlite_engine


@pytest.fixture
def corpus(tmp_path):
    engine=create_sqlite_engine(tmp_path/"finops.db")
    database.initialize_database(engine)
    with Session(engine) as db:
        db.add_all([database.Project(id=i,name=str(i),path=str(tmp_path)) for i in (1,2)])
        db.commit()
    try:yield engine,f.Store(engine)
    finally:engine.dispose()


def test_budget_atomic_and_rate_snapshot(corpus):
    engine,s=corpus
    s.rate(1,"test-model","inference",2_000_000,8_000_000)
    s.rate(1,"embed","embedding",100_000,0)
    s.configure(1,1_000_000,600_000,100_000)
    def reserve(i):
        try:return s.reserve(1,str(i),"agent","inference","test-model")
        except f.FinOpsError as e:return e.code
    with ThreadPoolExecutor(max_workers=2) as pool:
        results=list(pool.map(reserve,[1,2]))
    assert results.count("finops_budget")==1
    entry=next(x for x in results if x!="finops_budget")
    s.rate(1,"test-model","inference",9_000_000,9_000_000)
    s.settle(entry,dict(input_tokens=10000,output_tokens=2000,total_tokens=12000),True)
    s.settle(entry,{},False)
    report=s.summary(1)
    assert report["summary"]["inference"]==36000
    assert report["available"]==964000
    assert report["entries"][0]["input_rate"]==2_000_000
    assert s.summary(2)["summary"]["requests"]==0
    emb=s.reserve(1,"emb","knowledge","embedding","embed")
    s.settle(emb,dict(input_tokens=5000,total_tokens=5000),True)
    assert s.summary(1)["summary"]["embedding"]==500


def test_unknown_and_reconciliation(corpus):
    engine,s=corpus
    entry=s.reserve(1,"unpriced","agent","inference","secret-model")
    s.settle(entry,dict(input_tokens=1,output_tokens=2,total_tokens=3),True)
    assert s.summary(1)["entries"][0]["model"] is None
    assert s.summary(1)["summary"]["unknown"]==1
    s.rate(1,"model","inference",1_000_000,2_000_000)
    s.configure(1,500000,100000,50000)
    with pytest.raises(f.FinOpsError) as e:s.reserve(1,"new","agent","inference","model")
    assert e.value.code=="finops_unknown"
    with pytest.raises(f.FinOpsError):s.reconcile(2,entry,10,7)
    s.reconcile(1,entry,1000,7)
    e=s.reserve(1,"new","agent","inference","model")
    with pytest.raises(f.FinOpsError):s.reconcile(1,e,0,7)
    s.settle(e,{},False)
    assert s.summary(1)["summary"]["held"]==100000
    s.reconcile(1,e,600000,7)
    assert s.summary(1)["over_budget"]
    with pytest.raises(f.FinOpsError) as error:s.reserve(1,"x","agent","inference","model")
    assert error.value.code=="finops_budget"


def test_provider_accounting_independent_of_tracing(corpus,monkeypatch):
    engine,s=corpus
    obs.TraceStore(engine).configure(1,False,30)
    s.rate(1,"model","inference",1_000_000,2_000_000)
    monkeypatch.setattr(database,"engine",engine)
    calls=[]
    def create(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="ok"))],
            usage=SimpleNamespace(prompt_tokens=100,completion_tokens=50,total_tokens=150))
    class Client:
        def __init__(self,**kw):self.chat=SimpleNamespace(completions=SimpleNamespace(create=create))
        def __enter__(self):return self
        def __exit__(self,*args):pass
    monkeypatch.setattr("openai.OpenAI",Client)
    s.configure(1,1000,800,100)
    cfg=dict(provider="openai",model="model",api_key="test")
    gateway.complete_chat(cfg,[{"role":"user","content":"test"}],scope=gateway.Scope(1,"completion"))
    assert s.summary(1)["summary"]["inference"]==200
    assert obs.TraceStore(engine).list(1)["runs"]==[]
    s.configure(1,999,800,100)
    with pytest.raises(gateway.GatewayError) as e:gateway.complete_chat(cfg,[],scope=gateway.Scope(1,"completion"))
    assert e.value.code=="finops_budget" and len(calls)==1
    run=gateway.Run(gateway.PROVIDERS["codex-cli"],gateway.Scope(1))
    f.reserve_run(run,None,engine)
    assert run.finops_entry is None


def test_embedding_adapter_reserves_before_call(corpus,monkeypatch):
    from gitide_server.ai.knowledge_vectors import OpenAIEmbeddings,MODEL,DIM
    from gitide_server.ai.knowledge import KnowledgeError
    engine,s=corpus
    calls=[]
    def create(**kwargs):
        calls.append(kwargs)
        return SimpleNamespace(data=[SimpleNamespace(index=0,embedding=[1.0]*DIM)],
            usage=SimpleNamespace(prompt_tokens=100,total_tokens=100))
    class Client:
        def __init__(self,**kw):self.embeddings=SimpleNamespace(create=create)
        def __enter__(self):return self
        def __exit__(self,*args):pass
    monkeypatch.setattr("openai.OpenAI",Client)
    s.configure(1,100,50,50)
    provider=OpenAIEmbeddings({"api_key":"fake"})
    with pytest.raises(KnowledgeError) as exc:provider.embed(["synthetic"],bind=engine,project_id=1)
    assert exc.value.code=="finops_rate_missing" and not calls
    s.rate(1,MODEL,"embedding",1_000_000,0)
    provider.embed(["synthetic"],bind=engine,project_id=1)
    assert s.summary(1)["summary"]["embedding"]==100
    with pytest.raises(KnowledgeError) as exc:provider.embed(["synthetic"],bind=engine,project_id=1)
    assert exc.value.code=="finops_budget" and len(calls)==1


def test_migration_7_to_8(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"legacy.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",7)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
    database.initialize_database(engine);database.initialize_database(engine)
    assert f.Store(engine).summary(1)["policy"]["monthly_limit"]==0
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT MAX(version) FROM okestre_schema_migrations").scalar()==database.SCHEMA_VERSION
        assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()
    engine.dispose()


def test_codex_separate_ledger_and_reconciled_audit(corpus):
    engine,s=corpus
    obs.TraceStore(engine).configure(1,False,30)
    run=gateway.Run(gateway.PROVIDERS["codex-cli"],gateway.Scope(1))
    run.trace.tokens("codex_thread_observed",10,5,15)
    gateway.record_run(run,bind=engine)
    gateway.record_run(run,bind=engine)
    report=s.summary(1)
    assert report["codex"]["runs"]==1 and report["codex"]["observed_runs"]==1
    assert report["codex"]["latest_observation"]["total_tokens"]==15
    assert report["summary"]["requests"]==0
    assert obs.TraceStore(engine).list(1)["runs"]==[]
    s.rate(1,"model","inference",1_000_000,2_000_000)
    entry=s.reserve(1,"run","agent","inference","model")
    s.settle(entry,dict(input_tokens=10,output_tokens=10,total_tokens=20),True)
    s.reconcile(1,entry,42,7)
    row=s.summary(1)["entries"][0]
    assert row["original_estimate"]==30 and row["amount"]==42 and row["reconciled_by"]==7
    assert s.summary(2)["codex"]["runs"]==0


def test_api_authorization_and_scope(monkeypatch,tmp_path):
    from contextlib import closing
    from fastapi.testclient import TestClient
    from gitide_server import main
    actor=[SimpleNamespace(id=7,role="member")]
    monkeypatch.setattr(main,"get_current_user_from_request",lambda req:actor[0])
    with Session(database.engine) as db:
        p=database.Project(name="finops-api-test",path=str(tmp_path))
        q=database.Project(name="finops-api-other",path=str(tmp_path))
        db.add_all([p,q]);db.commit();pid,other=p.id,q.id
    store=f.Store(database.engine)
    entry=store.reserve(pid,"synthetic","agent","inference","test-model")
    store.settle(entry,{},False)
    base=f"/api/projects/{pid}/finops"
    headers={"Authorization":f"Bearer {main.API_KEY}"}
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base,headers=headers).status_code==403
            assert client.post(base+"/policy",headers=headers,json={"monthly_limit":0,"inference_hold":0,"embedding_hold":0}).status_code==403
            actor[0].role="root"
            result=client.get(base,headers=headers)
            assert result.status_code==200 and result.headers["cache-control"]=="no-store"
            assert result.json()["summary"]["unknown"]==1
            assert client.get(f"/api/projects/{other}/finops",headers=headers).json()["entries"]==[]
            assert client.post(f"/api/projects/{other}/finops/entries/{entry}/reconcile",headers=headers,json={"amount":1}).status_code==422
            assert client.post(base+"/rates",headers=headers,json={"model":"test-model","kind":"inference","input_rate":1000000,"output_rate":2000000}).status_code==200
            assert client.post(base+"/entries/"+entry+"/reconcile",headers=headers,json={"amount":12}).status_code==200
            assert client.post(base+"/policy",headers=headers,json={"monthly_limit":100,"inference_hold":50,"embedding_hold":10}).status_code==200
            assert client.get(base,headers=headers).json()["available"]==88
            from gitide_server.ai import finops_sync
            calls=[]
            key="sk-admin-synthetic-test-key"
            def mock_sync(bind,pid,period,provider_project,admin_key,actor):
                calls.append((pid,period,provider_project,admin_key,actor))
                return {"amount":42}
            monkeypatch.setattr(finops_sync,"sync_costs",mock_sync)
            payload={"period":"2025-02","provider_project":"proj_test","admin_key":key}
            assert client.post(base+"/sync/costs",headers=headers,json=payload).status_code==403
            assert not calls
            with closing(TestClient(main.app,base_url="http://127.0.0.1",client=("127.0.0.1",12345))) as local:
                actor[0].role="member"
                assert local.post(base+"/sync/costs",headers=headers,json=payload).status_code==403
                actor[0].role="root"
                assert local.post(base+"/sync/costs",headers={**headers,"Origin":"https://other.invalid"},json=payload).status_code==403
                invalid=local.post(base+"/sync/costs",headers=headers,json={**payload,"admin_key":{"value":key}})
                assert invalid.status_code==422 and key not in invalid.text
                assert not calls
                result=local.post(base+"/sync/costs",headers=headers,json=payload)
                assert result.status_code==200 and result.json()=={"amount":42} and key not in result.text
                assert result.headers["cache-control"]=="no-store"
                assert calls==[(pid,"2025-02","proj_test",key,7)]
                assert local.post(base+"/fx",headers=headers,json={"brl_per_usd":5000000}).status_code==200
                assert local.post(base+"/policy",headers=headers,json={"monthly_limit":500,"inference_hold":250,"embedding_hold":50,"fx_rate":5000000}).status_code==200
                result=local.get(base,headers=headers).json()
                assert result["policy"]["monthly_limit"]==100 and result["fx"]["brl_per_usd"]==5000000
                assert local.get(f"/api/projects/{other}/finops",headers=headers).json()["fx"] is None
                assert local.post(base+"/policy",headers=headers,json={"monthly_limit":500,"inference_hold":250,"embedding_hold":50,"fx_rate":6000000}).status_code==422
    finally:
        with Session(database.engine) as db:
            db.delete(db.get(database.Project,pid));db.delete(db.get(database.Project,other));db.commit()


def test_stream_and_builder_preflight(corpus,monkeypatch):
    import asyncio,json
    from gitide_server.ai import runtime
    from okestre_desktop.builder_gateway import BuilderGateway
    engine,s=corpus
    s.rate(1,"model","inference",1_000_000,2_000_000)
    s.configure(1,100,80,20)
    entry=s.reserve(1,"active","agent","inference","model")
    async def unavailable(*args,**kw):
        pytest.fail("Provider called after financial denial")
        yield ""
    monkeypatch.setattr(runtime,"_stream_openai",unavailable)
    async def collect():
        async def dispatch(*args):pytest.fail("Unexpected tool")
        return [json.loads(c[6:]) async for c in runtime.stream_agent(
            {"provider":"openai","model":"model","api_key":"fake"},"test",[],"",dispatch,
            scope=gateway.Scope(1),bind=engine)]
    events=asyncio.run(collect())
    assert events[-1]["code"]=="finops_budget"
    channel=BuilderGateway(1,lambda:{"model":"model","api_key":"fake"},bind=engine)
    with pytest.raises(gateway.GatewayError) as exc:channel.handle({"action":"begin","provider":"openai"})
    assert exc.value.code=="finops_budget" and channel.run is None
    assert not gateway.ADMISSION.active
    s.settle(entry,dict(input_tokens=0,output_tokens=0,total_tokens=0),True)

def test_cached_rate_snapshot_and_missing_details(corpus):
    engine,s=corpus
    s.rate(1,"model","inference",2_000_000,8_000_000,cached_rate=500_000)
    entry=s.reserve(1,"run","agent","inference","model")
    s.rate(1,"model","inference",3_000_000,9_000_000,cached_rate=1_000_000)
    s.settle(entry,dict(input_tokens=1000,output_tokens=100,total_tokens=1100,cached_input_tokens=800),True)
    row=s.summary(1)["entries"][0]
    assert row["amount"]==1600 and row["cached_rate"]==500000 and row["cached_input_tokens"]==800
    missing=s.reserve(1,"run2","agent","inference","model")
    s.settle(missing,dict(input_tokens=1000,output_tokens=100,total_tokens=1100),True)
    report=s.summary(1)
    assert report["summary"]["inference"]==5500
    assert next(x for x in report["entries"] if x["id"]==missing)["cached_input_tokens"] is None
    with pytest.raises(f.FinOpsError):s.rate(1,"model","inference",1,2,cached_rate=3)
    with pytest.raises(f.FinOpsError):s.rate(1,"emb","embedding",1,0,cached_rate=0)


def test_each_native_provider_turn_is_reserved(corpus,monkeypatch):
    import asyncio
    from gitide_server.ai.runtime import MeteredResponsesModel,OpenAIResponsesModel
    engine,s=corpus
    s.rate(1,"model","inference",1_000_000,2_000_000,cached_rate=500_000)
    s.configure(1,100,80,20)
    run=gateway.Run(gateway.PROVIDERS["openai"],gateway.Scope(1))
    f.reserve_run(run,"model",engine)
    calls=[]
    async def provider(*args,**kwargs):
        calls.append(1)
        usage=SimpleNamespace(input_tokens=80,output_tokens=10,total_tokens=90,
              input_tokens_details=SimpleNamespace(cached_tokens=20))
        yield SimpleNamespace(type="response.completed",response=SimpleNamespace(usage=usage))
    monkeypatch.setattr(OpenAIResponsesModel,"stream_response",provider)
    model=MeteredResponsesModel(model="model",openai_client=object())
    model.finance_run=run;model.finance_model="model";model.finance_bind=engine
    async def execute():
        assert len([chunk async for chunk in model.stream_response()])==1
        with pytest.raises(gateway.GatewayError) as e:
            [chunk async for chunk in model.stream_response()]
        assert e.value.code=="finops_budget"
    asyncio.run(execute())
    assert len(calls)==1
    run.outcome="finops_budget"
    gateway.record_run(run,bind=engine)
    report=s.summary(1)
    assert report["summary"]["requests"]==1 and report["summary"]["inference"]==90
    assert report["summary"]["held"]==0


def test_builder_turn_budget_with_cached_tokens(corpus,monkeypatch):
    from okestre_desktop.builder_gateway import BuilderGateway
    engine,s=corpus
    s.rate(1,"model","inference",1_000_000,2_000_000,cached_rate=500_000)
    s.configure(1,100,80,20)
    calls=[]
    def create(**kw):
        calls.append(1)
        message=SimpleNamespace(model_dump=lambda **kw:{"role":"assistant","content":"ok"})
        return SimpleNamespace(choices=[SimpleNamespace(message=message)],usage=SimpleNamespace(
            prompt_tokens=80,completion_tokens=10,total_tokens=90,prompt_tokens_details=SimpleNamespace(cached_tokens=20)))
    class Client:
        def __init__(self,**kw):self.chat=SimpleNamespace(completions=SimpleNamespace(create=create))
        def __enter__(self):return self
        def __exit__(self,*args):pass
    monkeypatch.setattr("openai.OpenAI",Client)
    channel=BuilderGateway(1,lambda:{"model":"model","api_key":"fake"},bind=engine)
    run_id=channel.handle({"action":"begin","provider":"openai"})["run_id"]
    request={"action":"chat","run_id":run_id,"messages":[],"tools":[{"function":{"name":name}} for name in ("discover_tools","call_editor")]}
    assert channel.handle(request)["message"]["content"]=="ok"
    with pytest.raises(gateway.GatewayError) as e:channel.handle(request)
    assert e.value.code=="finops_budget"
    channel.close("error")
    assert len(calls)==1 and s.summary(1)["summary"]["inference"]==90


def test_migration_8_to_9_preserves_existing_finops(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"legacy8.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",8)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
        with engine.begin() as db:
            db.exec_driver_sql("INSERT INTO ai_finops_rates VALUES (1,'model','inference',1000000,2000000,'2025-01-01')")
    database.initialize_database(engine)
    report=f.Store(engine).summary(1)
    assert report["rates"][0]["input_rate"]==1000000
    assert report["rates"][0]["cached_rate"] is None
    engine.dispose()

def test_import_rates_atomic_and_isolated(corpus):
    import json
    from gitide_server.ai.finops_import import import_rates
    engine,s=corpus
    rows=[dict(model="model",kind="inference",input=2.5,output=10,cached_input=0.25),
          dict(model="embed",kind="embedding",input=0.02,output=0)]
    assert import_rates(engine,1,json.dumps(dict(version=1,rates=rows)))=={"imported":2}
    rates={r["model"]:r for r in s.summary(1)["rates"]}
    assert rates["model"]["cached_rate"]==250000
    assert rates["embed"]["input_rate"]==20000
    assert not s.summary(2)["rates"]
    entry=s.reserve(1,"prior","agent","inference","model")
    rows[0]["input"]=3
    rows[1]["output"]=1
    with pytest.raises(f.FinOpsError):import_rates(engine,1,json.dumps(dict(version=1,rates=rows)))
    assert next(r for r in s.summary(1)["rates"] if r["model"]=="model")["input_rate"]==2500000
    rows[1]["output"]=0
    import_rates(engine,1,json.dumps(dict(version=1,rates=rows)))
    s.settle(entry,dict(input_tokens=1000,output_tokens=0,total_tokens=1000),True)
    assert s.summary(1)["entries"][0]["amount"]==2500
    with pytest.raises(f.FinOpsError):import_rates(engine,1,'{"version":1,"version":1,"rates":[]}')


def test_import_provider_costs_is_comparison_only(corpus):
    import json
    from gitide_server.ai.finops_import import import_costs,month_bounds
    engine,s=corpus
    period=f.now()[:7];start,end=month_bounds(period)
    remote="proj_test"
    row=lambda value:dict(object="organization.costs.result",amount=dict(value=value,currency="usd"),project_id=remote)
    data=dict(object="page",has_more=False,next_page=None,data=[
        dict(object="bucket",start_time=start,end_time=start+86400,results=[row(1.25),row(-0.05)]),
        dict(object="bucket",start_time=start+86400,end_time=start+172800,results=[row(0.1)])])
    s.rate(1,"model","inference",1000000,2000000)
    entry=s.reserve(1,"local","agent","inference","model")
    s.settle(entry,dict(input_tokens=1000,output_tokens=0,total_tokens=1000),True)
    result=import_costs(engine,1,period,remote,json.dumps(data),7)
    assert result["amount"]==1300000
    report=s.summary(1,period)
    assert report["provider_costs"]["amount"]==1300000
    assert report["provider_costs"]["imported_by"]==7
    assert report["provider_costs"]["covered_end"]==start+172800
    assert report["summary"]["inference"]==1000
    assert s.summary(2,period)["provider_costs"] is None
    data["has_more"]=True
    with pytest.raises(f.FinOpsError):import_costs(engine,1,period,remote,json.dumps(data),7)
    data["has_more"]=False
    data["data"][0]["results"][0]["project_id"]="proj_foreign"
    with pytest.raises(f.FinOpsError):import_costs(engine,1,period,remote,json.dumps(data),7)
    assert s.summary(1,period)["provider_costs"]["amount"]==1300000

def test_direct_cost_sync_readonly_and_safe(corpus):
    import httpx
    from gitide_server.ai.finops_sync import sync_costs
    from gitide_server.ai.finops_import import month_bounds
    engine,s=corpus
    period="2025-02";start,end=month_bounds(period)
    key="sk-admin-synthetic-test-key"
    remote="proj_synthetic"
    data={"object":"page","has_more":False,"next_page":None,"data":[
        {"object":"bucket","start_time":t,"end_time":t+86400,"results":[
            {"project_id":remote,"amount":{"currency":"usd","value":0.125}}]}
        for t in range(start,end,86400)]}
    calls=[]
    def response(req):
        calls.append(req)
        assert req.method=="GET" and req.url.host=="api.openai.com"
        assert req.url.path=="/v1/organization/costs"
        assert req.headers["authorization"]=="Bearer "+key
        assert req.url.params.get_list("project_ids")==[remote]
        assert req.url.params.get_list("group_by")==["project_id"]
        return httpx.Response(200,json=data)
    transport=httpx.MockTransport(response)
    result=sync_costs(engine,1,period,remote,key,7,transport=transport)
    assert result["amount"]==3500000
    saved=s.summary(1,period)["provider_costs"]
    assert saved["source"]=="provider_api" and saved["bucket_count"]==28
    assert key not in str(saved) and s.summary(2,period)["provider_costs"] is None
    assert s.summary(1,period)["summary"]["requests"]==0
    data["has_more"]=True
    with pytest.raises(f.FinOpsError):sync_costs(engine,1,period,remote,key,7,transport=transport)
    data["has_more"]=False
    data["data"][0]["results"][0]["project_id"]="proj_other"
    with pytest.raises(f.FinOpsError):sync_costs(engine,1,period,remote,key,7,transport=transport)
    with pytest.raises(f.FinOpsError) as err:
        sync_costs(engine,1,period,remote,key,7,transport=httpx.MockTransport(lambda r:httpx.Response(401,text=key)))
    assert key not in str(err.value)
    assert s.summary(1,period)["provider_costs"]==saved


def test_schema_10_costs_migrate_without_loss(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"prior.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",10)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
        with engine.begin() as db:
            db.exec_driver_sql("INSERT INTO ai_finops_provider_costs VALUES (1,'2025-02','proj_test',100,1738368000,1738454400,'2025-03-01',7,'digest',1)")
    database.initialize_database(engine);database.initialize_database(engine)
    row=f.Store(engine).summary(1,"2025-02")["provider_costs"]
    assert row["source"]=="json_import" and row["amount"]==100 and row["source_digest"]=="digest"
    with engine.connect() as db:assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()
    engine.dispose()

def test_brl_reference_and_financial_operations(corpus):
    import json
    from gitide_server.ai.finops_import import import_rates
    engine,s=corpus
    assert s.summary(1)["fx"] is None
    with pytest.raises(f.FinOpsError):s.configure(1,50_000_000,5_000_000,250_000,fx_rate=5_000_000)
    s.configure_fx(1,5_000_000,7)
    s.configure(1,50_000_000,5_000_000,250_000,fx_rate=5_000_000)
    assert s.summary(1)["policy"]==dict(monthly_limit=10_000_000,inference_hold=1_000_000,embedding_hold=50_000)
    s.rate(1,"model","inference",12_500_000,50_000_000,cached_rate=2_500_000,fx_rate=5_000_000)
    rate=s.summary(1)["rates"][0]
    assert (rate["input_rate"],rate["output_rate"],rate["cached_rate"])==(2500000,10000000,500000)
    entry=s.reserve(1,"run","agent","inference","model")
    s.settle(entry,dict(input_tokens=1000,output_tokens=100,total_tokens=1100,cached_input_tokens=500),True)
    report=s.summary(1)
    assert report["summary"]["inference"]==2500
    assert report["daily"][0]["inference"]==2500 and report["operations"][0]["total_tokens"]==1100
    assert s.summary(1,kind="embedding")["filtered_count"]==0
    assert s.summary(1,status="estimated")["filtered_count"]==1
    s.configure_fx(1,6_000_000,7)
    assert s.summary(1)["policy"]["monthly_limit"]==10_000_000
    assert s.summary(1)["summary"]["inference"]==2500
    with pytest.raises(f.FinOpsError):s.reconcile(1,entry,6000,7,fx_rate=5_000_000)
    s.reconcile(1,entry,6000,7,fx_rate=6_000_000)
    assert s.summary(1)["entries"][0]["amount"]==1000
    catalog=dict(version=1,currency="BRL",rates=[dict(model="brl-model",kind="inference",input=12,output=24)])
    with pytest.raises(f.FinOpsError):import_rates(engine,1,json.dumps(catalog),5_000_000)
    import_rates(engine,1,json.dumps(catalog),6_000_000)
    assert next(r for r in s.summary(1)["rates"] if r["model"]=="brl-model")["input_rate"]==2000000
    assert s.summary(2)["fx"] is None and s.summary(2)["summary"]["requests"]==0
    with pytest.raises(f.FinOpsError):s.configure_fx(2,0,7)
    with pytest.raises(f.FinOpsError):s.summary(1,status="invalid")


def test_schema_11_to_12_keeps_financial_records(tmp_path,monkeypatch):
    engine=create_sqlite_engine(tmp_path/"legacy11.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",11)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
        with engine.begin() as db:
            db.exec_driver_sql("INSERT INTO ai_finops_policy VALUES (1,10000000,1000000,50000)")
    database.initialize_database(engine);database.initialize_database(engine)
    store=f.Store(engine)
    assert store.summary(1)["fx"] is None
    assert store.summary(1)["policy"]["monthly_limit"]==10_000_000
    store.configure_fx(1,5_000_000,7)
    assert store.summary(1)["policy"]["monthly_limit"]==10_000_000
    with engine.connect() as db:assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()
    engine.dispose()




