"""Local evaluations: deterministic scoring, revisions, security and API."""
import pytest
from types import SimpleNamespace
from contextlib import closing
from sqlalchemy.orm import Session
from gitide_server import database
from gitide_server.ai import evaluation as e
from gitide_server.persistence import create_sqlite_engine


@pytest.fixture
def corpus(tmp_path):
    engine=create_sqlite_engine(tmp_path/"eval.db")
    database.initialize_database(engine)
    with Session(engine) as db:
        db.add_all([database.Project(id=i,name=str(i),path=str(tmp_path)) for i in (1,2)])
        db.commit()
    try:yield engine,e.Store(engine)
    finally:engine.dispose()


def rule(kind,expected=None,weight=100,required=True):
    return dict(kind=kind,expected=expected,weight=weight,required=required)


def spec():
    return dict(threshold=80,cases=[
        dict(id="a",name="Formato",input="Responda JSON",rules=[
            rule("json_object",weight=20),rule("json_keys",["answer"],weight=80)]),
        dict(id="b",name="Evidência",input="Texto esperado",rules=[
            rule("contains","sim",weight=90),rule("not_contains","erro",weight=10)])])


def test_scoring_versions_comparison_and_scope(corpus):
    engine,s=corpus
    v=s.save(1,"Teste",spec(),7)
    did=v["dataset_id"]
    a=s.run(1,did,1,"Baseline",{"a":{"text":'{"answer":1}'},"b":{"text":"sim"}},7)
    assert a["passed"] and a["score"]==10000
    b=s.run(1,did,1,"Candidate",{"a":{"text":'{"answer":1}'},"b":{"text":"sim erro"}},7)
    assert not b["passed"] and b["score"]==9500 and b["passed_cases"]==1
    c=s.compare(1,a["id"],b["id"])
    assert c["delta"]==-500 and c["regressions"]==1
    missing=s.run(1,did,1,"Ausente",{},7)
    assert missing["score"]==0 and all(r["missing"] for r in missing["results"])
    assert not s.summary(2)["datasets"]
    with pytest.raises(e.EvalError):s.detail(2,a["id"])
    with pytest.raises(e.EvalError):s.version(2,did)
    with pytest.raises(e.EvalError):s.run(2,did,1,"Outro",{},7)
    with pytest.raises(e.EvalError):s.save(2,"Teste",spec(),7,dataset_id=did,expected_revision=1)
    newer=spec();newer["threshold"]=95
    assert s.save(1,"Teste",newer,7,dataset_id=did,expected_revision=1)["revision"]==2
    assert s.version(1,did,1)["spec"]["threshold"]==80
    assert s.version(1,did)["spec"]["threshold"]==95
    with pytest.raises(e.EvalError) as err:s.save(1,"Teste",spec(),7,dataset_id=did,expected_revision=1)
    assert err.value.code=="eval_conflict"
    d=s.run(1,did,2,"Novo",{},7)
    with pytest.raises(e.EvalError):s.compare(1,a["id"],d["id"])
    with pytest.raises(e.EvalError):s.delete(2,did)
    s.delete(1,did)
    assert s.summary(1)["summary"]["runs"]==0


def test_evaluators_and_privacy(corpus):
    engine,s=corpus
    data=dict(threshold=80,cases=[dict(id="a",name="Test",input="",rules=[
        rule("exact","café"),rule("reference_ids",["r1","r2"]),rule("tool_sequence",["read","write"])])])
    v=s.save(1,"Test",data,1)
    outputs={"a":{"text":"cafe\u0301","references":["r2","r1"],"tools":["read","write"]}}
    assert s.run(1,v["dataset_id"],1,"A",outputs,1)["passed"]
    outputs["a"]["tools"].reverse()
    assert not s.run(1,v["dataset_id"],1,"B",outputs,1)["passed"]
    with pytest.raises(e.EvalError):s.run(1,v["dataset_id"],1,"C",{"unknown":{"text":"x"}},1)
    with pytest.raises(e.EvalError):s.run(1,v["dataset_id"],1,"C",{"a":{"text":"sk-secretabcdefghijklmnop"}},1)
    assert e.json_object('{"a":1,"a":2}') is None
    assert e.json_object('{"a":NaN}') is None
    assert e.json_object('[1]') is None
    run=s.run(1,v["dataset_id"],1,"D",{"a":{"text":"private-test-result"}},1)
    assert "private-test-result" not in str(run)
    with engine.connect() as db:
        assert "private-test-result" not in db.exec_driver_sql("SELECT results FROM ai_eval_runs WHERE id=?",(run["id"],)).scalar()
    data["cases"][0]["input"]="secret123"
    with pytest.raises(e.EvalError):s.save(1,"Secret",data,1,secrets=("secret123",))


def test_migration_and_api_authorization(tmp_path,monkeypatch):
    from fastapi.testclient import TestClient
    from gitide_server import main
    engine=create_sqlite_engine(tmp_path/"legacy12.db")
    with monkeypatch.context() as m:
        m.setattr(database,"SCHEMA_VERSION",12)
        database.initialize_database(engine)
        with Session(engine) as db:
            db.add(database.Project(id=1,name="legacy",path=str(tmp_path)));db.commit()
        with engine.begin() as db:db.exec_driver_sql("INSERT INTO ai_finops_fx VALUES(1,5000000,'2025-01-01',7)")
    database.initialize_database(engine);database.initialize_database(engine)
    assert e.Store(engine).summary(1)["datasets"]==[]
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT brl_per_usd FROM ai_finops_fx").scalar()==5000000
        assert db.exec_driver_sql("SELECT MAX(version) FROM okestre_schema_migrations").scalar()==database.SCHEMA_VERSION
        assert not db.exec_driver_sql("PRAGMA foreign_key_check").all()
    engine.dispose()
    actor=SimpleNamespace(id=7,role="member")
    monkeypatch.setattr(main,"get_current_user_from_request",lambda req:actor)
    monkeypatch.setattr(main,"_knowledge_secrets",lambda:())
    with Session(database.engine) as db:
        p=database.Project(name="eval-api",path=str(tmp_path));q=database.Project(name="eval-other",path=str(tmp_path))
        db.add_all([p,q]);db.commit();pid,other=p.id,q.id
    base=f"/api/projects/{pid}/evals";headers={"Authorization":f"Bearer {main.API_KEY}"}
    try:
        with closing(TestClient(main.app)) as client:
            assert client.get(base,headers=headers).status_code==403
            actor.role="root"
            assert client.get(base,headers=headers).status_code==200
            response=client.post(base+"/datasets",headers=headers,json={"title":"Demo","spec":spec()})
            assert response.status_code==200,response.text
            assert response.headers["cache-control"]=="no-store"
            did=response.json()["dataset_id"]
            assert client.get(f"/api/projects/{other}/evals/datasets/{did}",headers=headers).status_code==404
            response=client.post(base+"/runs",headers=headers,json={"dataset_id":did,"revision":1,"label":"R1","outputs":{}})
            assert response.status_code==200,response.text
            rid=response.json()["id"]
            assert client.get(base+"/runs/"+rid,headers=headers).json()["score"]==0
            assert client.get(f"/api/projects/{other}/evals/runs/{rid}",headers=headers).status_code==404
            assert client.post(base+"/datasets",headers=headers,json={"title":"Bad","spec":{"threshold":0,"cases":[]}}).status_code==422
            assert client.delete(base+"/datasets/"+did,headers=headers).status_code==200
    finally:
        with Session(database.engine) as db:
            db.delete(db.get(database.Project,pid));db.delete(db.get(database.Project,other));db.commit()

def test_llm_judge_finops_and_trace(corpus,monkeypatch):
    from gitide_server.ai import evaluation_judge as j
    from gitide_server.ai.finops import Store as Finance
    import json
    engine,s=corpus
    cfg={"provider":"openai","model":"judge-test","api_key":"fake-test-key"}
    data=dict(threshold=80,cases=[dict(id="a",name="Semantic",input="Explain a concept",rules=[
        rule("llm_judge","Check whether the explanation meets the requirements",weight=80),
        rule("contains","answer",weight=20)])])
    v=s.save(1,"Judge",data,7)
    did=v["dataset_id"];outputs={"a":{"text":"answer test artifact"}}
    f=Finance(engine);f.rate(1,"judge-test","inference",1000000,2000000)
    f.configure(1,1000000,10000,100)
    calls=[];reply={"verdicts":[{"id":"a:0","passed":True,"reason":"satisfied"}]}
    class Client:
        def __init__(self,**kwargs):
            assert kwargs["max_retries"]==0 and kwargs["timeout"]<=60
            self.chat=SimpleNamespace(completions=SimpleNamespace(create=self.create))
        def __enter__(self):return self
        def __exit__(self,*args):pass
        def create(self,**kw):
            calls.append(kw)
            assert kw["model"]=="judge-test" and kw["max_completion_tokens"]==2048
            assert "tools" not in kw and len(kw["messages"])==2
            assert kw["messages"][0]["content"]==j.SYSTEM
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(reply)))],
              usage=SimpleNamespace(prompt_tokens=100,completion_tokens=20,total_tokens=120))
    monkeypatch.setattr("openai.OpenAI",Client)
    with pytest.raises(e.EvalError):s.run(1,did,1,"No authorization",outputs,7)
    with pytest.raises(e.EvalError):s.run(1,did,1,"Wrong model",outputs,7,judge_config=cfg,judge_model="wrong")
    assert not calls
    result=s.run(1,did,1,"Judge",outputs,7,judge_config=cfg,judge_model="judge-test")
    assert result["passed"] and result["judge_model"]=="judge-test"
    assert result["results"][0]["rules"][0]["reason"]=="satisfied"
    assert "answer test artifact" not in str(result)
    finance=f.summary(1)
    assert finance["summary"]["inference"]==140
    assert finance["entries"][0]["operation"]=="evaluation"
    assert finance["entries"][0]["run_id"]==result["judge_run_id"]
    with engine.connect() as db:
        assert db.exec_driver_sql("SELECT operation FROM ai_traces WHERE run_id=?",(result["judge_run_id"],)).scalar()=="evaluation"
    reply["verdicts"][0].update(passed=False,reason="missing_requirement")
    candidate=s.run(1,did,1,"Candidate",outputs,7,judge_config=cfg,judge_model="judge-test")
    assert not candidate["passed"] and s.compare(1,result["id"],candidate["id"])["regressions"]==1
    reply["verdicts"][0]["passed"]=True
    with pytest.raises(e.EvalError) as err:s.run(1,did,1,"Malformed",outputs,7,judge_config=cfg,judge_model="judge-test")
    assert err.value.code=="judge_invalid"
    assert s.summary(1)["summary"]["runs"]==2
    assert f.summary(1)["summary"]["requests"]==3
    f.configure(1,450,100,10)
    with pytest.raises(e.EvalError) as err:s.run(1,did,1,"Blocked",outputs,7,judge_config=cfg,judge_model="judge-test")
    assert err.value.code=="finops_budget" and len(calls)==3
    assert not s.summary(2)["runs"]


@pytest.mark.parametrize("reply",[
    '{"verdicts":[]}', '{"verdicts":[{"id":"a:0","passed":1,"reason":"satisfied"}]}',
    '{"verdicts":[{"id":"a:0","passed":true,"reason":"satisfied","extra":1}]}',
    '{"verdicts":[{"id":"b:0","passed":true,"reason":"satisfied"}]}',
    '{"verdicts":[{"id":"a:0","passed":true,"reason":"other"}]}',
    '{"verdicts":[{"id":"a:0","passed":true,"reason":"satisfied"},{"id":"a:0","passed":true,"reason":"satisfied"}]}',
])
def test_judge_contract_rejects_invalid_verdicts(reply):
    from gitide_server.ai.evaluation_judge import parse_verdicts
    with pytest.raises(e.EvalError):parse_verdicts(reply,{"a:0"})


def test_judge_limits_and_missing_results(corpus):
    from gitide_server.ai.evaluation_judge import plan
    engine,s=corpus
    data=dict(threshold=80,cases=[dict(id=str(i),name="Case",input="",rules=[rule("llm_judge","Rubric")]) for i in range(6)])
    with pytest.raises(e.EvalError):plan(data,{str(i):{"text":"result"} for i in range(6)})
    v=s.save(1,"Test",data,7)
    result=s.run(1,v["dataset_id"],1,"Missing",{},7,judge_config={"provider":"openai","model":"judge-test","api_key":"fake"},judge_model="judge-test")
    assert not result["passed"] and result["judge_run_id"] is None
    assert result["results"][0]["rules"][0]["reason"]=="missing_output"
