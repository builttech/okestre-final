"""RAG evaluation against real local indexes and simulated vector retrieval."""
import pytest
from test_knowledge_vectors import corpus, add, Fake
from gitide_server.ai import evaluation as e, evaluation_rag as r
from gitide_server.ai import knowledge_vectors as v


def spec(ids,*,citation=False):
    rules=[dict(kind=kind,weight=100,required=True,expected=dict(k=2,sources=ids,minimum=50))
        for kind in ("rag_precision","rag_recall","rag_mrr")]
    if citation:rules.append(dict(kind="rag_citations",weight=100,required=True,expected={"k":2}))
    return dict(threshold=80,cases=[dict(id="a",name="Retrieval",input="automóvel",rules=rules)])


def test_real_lexical_metrics_and_citations(corpus):
    engine,root,k,vector=corpus
    row,path=add(corpus,1,"cars.md","automóvel manutenção")
    add(corpus,1,"fruit.md","banana")
    foreign,_=add(corpus,2,"private.md","automóvel secreto")
    s=e.Store(engine)
    with pytest.raises(e.EvalError):s.save(1,"Foreign",spec([foreign["source_id"]]),7)
    ds=s.save(1,"RAG",spec([row["source_id"]],citation=True),7)
    hits=k.search(1,"automóvel",limit=2)
    cid=r.citation(1,hits[0])
    result=s.run(1,ds["dataset_id"],1,"Baseline",{"a":{"text":"Afirmação "+cid}},7)
    assert result["passed"] and result["rag_mode"]=="lexical"
    assert {m["kind"]:m["mean"] for m in result["rag_metrics"]}=={"rag_precision":5000,"rag_recall":10000,"rag_mrr":10000,"rag_citations":10000}
    case=result["results"][0]
    assert [x["metric"] for x in case["rules"]]==[5000,10000,10000,10000]
    assert case["retrieval"]["hits"][0]["citation"]==cid
    assert "automóvel manutenção" not in str(result)
    fake=s.run(1,ds["dataset_id"],1,"Fake",{"a":{"text":"K-"+"f"*24}},7)
    assert not fake["passed"]
    assert fake["results"][0]["rules"][-1]["verified"]==0
    assert s.compare(1,result["id"],fake["id"])["regressions"]==1
    path.write_text("banana",encoding="utf-8")
    stale=s.run(1,ds["dataset_id"],1,"Stale",{"a":{"text":cid}},7)
    assert not stale["passed"] and not stale["results"][0]["retrieval"]["hits"]
    k.index(1,row["source_id"],row["revision"],7)
    after=s.run(1,ds["dataset_id"],1,"New index",{"a":{"text":cid}},7)
    assert s.compare(1,result["id"],after["id"])["index_changed"]
    assert not s.summary(2)["runs"]


def test_vector_opt_in_and_fallback(corpus,monkeypatch):
    engine,root,k,vector=corpus
    row,_=add(corpus,1,"cars.md","automóvel manutenção")
    s=e.Store(engine);ds=s.save(1,"RAG",spec([row["source_id"]]),7)["dataset_id"]
    vector.configure(1,"semantic",7)
    fake=Fake()
    monkeypatch.setattr(r,"OpenAIEmbeddings",lambda config:fake)
    assert s.run(1,ds,1,"Local",{},7)["passed"]
    assert not fake.calls
    with pytest.raises(e.EvalError):s.run(1,ds,1,"No opt in",{},7,rag_mode="semantic")
    fallback=s.run(1,ds,1,"Fallback",{},7,rag_mode="semantic",rag_config={})
    assert not fallback["passed"] and fallback["results"][0]["retrieval"]["fallback"]=="vector_index_unavailable"
    assert all(m["mean"] is None and m["fallbacks"]==1 for m in fallback["rag_metrics"])
    assert not fake.calls
    vector.index(1,row["source_id"],row["revision"],7,fake)
    result=s.run(1,ds,1,"Vector",{},7,rag_mode="semantic",rag_config={})
    assert result["passed"] and result["results"][0]["retrieval"]["provider_called"]
    assert result["results"][0]["missing"] is False
    assert s.compare(1,fallback["id"],result["id"])["improvements"]==1
    with pytest.raises(e.EvalError):s.run(1,ds,1,"Wrong mode",{},7,rag_mode="hybrid",rag_config={})


def test_duplicate_chunks_do_not_inflate_precision():
    retrieval={"hits":[{"source_id":"a"},{"source_id":"a"},{"source_id":"b"}],"mode":"lexical","requested_mode":"lexical","fallback":None}
    rule={"kind":"rag_precision","expected":{"k":3,"sources":["a"],"minimum":50}}
    passed,extra=r.assess(rule,None,retrieval)
    assert not passed and extra["metric"]==3333
    rule["kind"]="rag_recall"
    assert r.assess(rule,None,retrieval)[1]["metric"]==10000


def test_snapshot_change_aborts(corpus,monkeypatch):
    engine,root,k,vector=corpus
    row,_=add(corpus,1,"cars.md","automóvel")
    s=e.Store(engine);ds=s.save(1,"RAG",spec([row["source_id"]]),7)["dataset_id"]
    orig=r.retrieve
    def changing(*args):
        result=orig(*args)
        k.enable(1,row["source_id"],row["revision"],False,7)
        return result
    monkeypatch.setattr(r,"retrieve",changing)
    with pytest.raises(e.EvalError) as exc:s.run(1,ds,1,"Race",{},7)
    assert exc.value.code=="eval_conflict"
    assert s.summary(1)["summary"]["runs"]==0
