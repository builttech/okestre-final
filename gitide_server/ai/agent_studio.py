"""Versioned project-local reusable agent definitions, compiled to AgentFlow stages."""
import json
from copy import deepcopy
from uuid import uuid4
from .evaluation import invalid, EvalError, integer, safe_text, encoded, now, shape
from gitide_server import agentflow

KINDS=("identity","instructions","model","tools","output")
FIELDS={"identity":("role",),"instructions":("instructions",),"model":("provider","model"),"tools":("tools",),"output":("format",)}
OPTIONAL=("memory","knowledge","condition","subagents")
ORDER=KINDS[:-1]+OPTIONAL+KINDS[-1:]
FIELDS.update(memory=("mode",),knowledge=("mode",),condition=("before","after"),subagents=("first","second","when"))
LIMIT=50

def reference(value):
    import re
    if not isinstance(value,str) or not re.fullmatch(r"[a-f0-9]{32}:(?:[1-9]|[12][0-9]|30)",value):
        raise invalid("Selecione uma versão de agente válida.")
    key,rev=value.split(":")
    return key,int(rev)

def toolset(by):
    selected={v.strip() for v in by["tools"]["tools"].split(",") if v.strip()}
    if "knowledge" in by:
        if by["knowledge"]["mode"]=="project":selected.add("search_knowledge")
        else:selected.discard("search_knowledge")
    return selected

def conditions(by):
    from gitide_server.workflow_execution import parse_condition
    values=[*by.get("condition",{}).values(),by.get("subagents",{}).get("when","")]
    for value in values:
        if value.strip():
            try:parse_condition(value)
            except ValueError:raise invalid("Condição inválida. Use pedido contém/não contém ou arquivo existe/ausente: .documents/...") from None
            except Exception:raise invalid("Condição não suportada.") from None

def install(db):
    db.exec_driver_sql("""CREATE TABLE ai_studio_agents (
        id TEXT PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        UNIQUE(project_id,id))""")
    db.exec_driver_sql("""CREATE TABLE ai_studio_agent_versions (
        project_id INTEGER NOT NULL, agent_id TEXT NOT NULL, revision INTEGER NOT NULL,
        name TEXT NOT NULL, definition TEXT NOT NULL, actor INTEGER NOT NULL, created_at TEXT NOT NULL,
        PRIMARY KEY(project_id,agent_id,revision),
        FOREIGN KEY(project_id,agent_id) REFERENCES ai_studio_agents(project_id,id) ON DELETE CASCADE)""")

def validate(definition,secrets=()):
    encoded(definition)
    shape(definition,("nodes","edges"))
    nodes,edges=definition["nodes"],definition["edges"]
    if not isinstance(nodes,list) or not len(KINDS)<=len(nodes)<=len(ORDER) or not isinstance(edges,list) or len(edges)!=len(nodes)-1:
        raise invalid("Use os cinco blocos obrigatórios e conecte todos os blocos presentes.")
    by={}
    for n in nodes:
        shape(n,("id","x","y","fields"))
        kind=n["id"]
        if not isinstance(kind,str) or kind not in ORDER or kind in by:raise invalid("Bloco inválido ou duplicado.")
        for axis in ("x","y"):
            if type(n[axis]) not in (int,float) or not -100000<=n[axis]<=100000:raise invalid("Posição inválida.")
        shape(n["fields"],FIELDS[kind])
        for key,val in n["fields"].items():safe_text(val,secrets,4000,empty=key in ("provider","model","tools","format","before","after","second","when"))
        by[kind]=n["fields"]
    if not set(KINDS)<=set(by):raise invalid("Blocos obrigatórios ausentes.")
    order=[k for k in ORDER if k in by]
    expected=set(zip(order,order[1:]));actual=set()
    for edge in edges:
        shape(edge,("source","target"))
        if not isinstance(edge["source"],str) or not isinstance(edge["target"],str):raise invalid("Conexão inválida.")
        actual.add((edge["source"],edge["target"]))
    if actual!=expected:raise invalid("Conecte os blocos na ordem da configuração, sem ciclos ou desvios.")
    if by["model"]["provider"] not in ("","openai","codex-cli"):raise invalid("Provedor inválido.")
    tools={v.strip() for v in by["tools"]["tools"].split(",") if v.strip()}
    if tools-(agentflow.READ|agentflow.WRITE):raise invalid("Ferramenta não suportada pelo Workflow.")
    if "memory" in by and by["memory"]["mode"] not in ("none","last","run","persistent","semantic"):raise invalid("Modo de memória inválido.")
    if "knowledge" in by and by["knowledge"]["mode"] not in ("off","project"):raise invalid("Modo de conhecimento inválido.")
    if "subagents" in by:
        refs=[by["subagents"][k] for k in ("first","second") if by["subagents"][k]]
        for ref in refs:reference(ref)
        if len(set(refs))!=len(refs):raise invalid("Subagentes duplicados.")
    conditions(by)
    return by

def compile_fields(row,by,context=""):
    fields={"agent_name":row["name"],"agent_ref":row["agent_id"]+":"+str(row["revision"]),
        "instructions":"Papel: "+by["identity"]["role"]+"\nInstruções: "+by["instructions"]["instructions"]+"\nSaída esperada: "+by["output"]["format"]+"\nContexto desta etapa: "+context,
        "provider":by["model"]["provider"],"model":by["model"]["model"],"tools":by["tools"]["tools"]}
    if "knowledge" in by:fields["tools"]=",".join(sorted(toolset(by)))
    if "memory" in by:fields["memory_mode"]=by["memory"]["mode"]
    if "condition" in by:fields.update(agent_before=by["condition"]["before"],agent_after=by["condition"]["after"])
    return fields

class Store:
    def __init__(self,bind):self.bind=bind

    def save(self,pid,name,definition,actor,*,agent_id=None,expected_revision=0,secrets=()):
        name=safe_text(name,secrets,120);by=validate(definition,secrets);integer(expected_revision,0,30)
        self.children(pid,by,agent_id,secrets)
        with self.bind.begin() as db:
            db.exec_driver_sql("BEGIN IMMEDIATE")
            if agent_id is None:
                if expected_revision!=0:raise invalid()
                if db.exec_driver_sql("SELECT COUNT(*) FROM ai_studio_agents WHERE project_id=?",(pid,)).scalar()>=LIMIT:raise invalid("Limite de agentes atingido.")
                agent_id=uuid4().hex
                db.exec_driver_sql("INSERT INTO ai_studio_agents VALUES(?,?)",(agent_id,pid))
            else:
                current=db.exec_driver_sql("SELECT MAX(revision) FROM ai_studio_agent_versions WHERE project_id=? AND agent_id=?",(pid,agent_id)).scalar()
                if current is None:raise EvalError("eval_missing","Agente não encontrado.")
                if current!=expected_revision:raise EvalError("eval_conflict","Agente alterado. Reabra a versão atual.")
                if current>=30:raise invalid("Limite de versões atingido.")
            rev=expected_revision+1
            db.exec_driver_sql("INSERT INTO ai_studio_agent_versions VALUES(?,?,?,?,?,?,?)",(pid,agent_id,rev,name,encoded(definition),actor,now()))
        return self.get(pid,agent_id,rev)

    def get(self,pid,agent_id,revision=None):
        with self.bind.connect() as db:
            row=db.exec_driver_sql("""SELECT * FROM ai_studio_agent_versions WHERE project_id=? AND agent_id=?
                AND (? IS NULL OR revision=?) ORDER BY revision DESC LIMIT 1""",(pid,agent_id,revision,revision)).mappings().first()
        if not row:raise EvalError("eval_missing","Versão de agente não encontrada neste projeto.")
        out=dict(row);out["definition"]=json.loads(out["definition"]);return out

    def list(self,pid,actor=None):
        with self.bind.connect() as db:
            rows=[dict(r) for r in db.exec_driver_sql("""SELECT agent_id,revision,name,created_at,actor FROM ai_studio_agent_versions
                WHERE project_id=? ORDER BY name,agent_id,revision DESC""",(pid,)).mappings()]
        latest={}
        for row in rows:
            if row["agent_id"] not in latest or row["revision"]>latest[row["agent_id"]]["revision"]:latest[row["agent_id"]]=row
        creators={row["agent_id"]:row["actor"] for row in rows if row["revision"]==1}
        for row in latest.values():
            row["created_by_me"]=actor is not None and creators.get(row["agent_id"])==actor
        return {"agents":list(latest.values()),"versions":rows,"tools":sorted(agentflow.READ|agentflow.WRITE)}

    def children(self,pid,by,parent_id,secrets):
        children=[]
        if "subagents" not in by:return children
        for key in ("first","second"):
            value=by["subagents"][key]
            if not value:continue
            aid,rev=reference(value)
            if aid==parent_id:raise invalid("Um agente não pode delegar a si mesmo.")
            child=self.get(pid,aid,rev);config=validate(child["definition"],secrets)
            if "subagents" in config:raise invalid("Delegação aninhada não é suportada.")
            selected=toolset(config)
            if selected-agentflow.READ or selected-toolset(by):
                raise invalid("Subagentes devem usar apenas ferramentas de leitura autorizadas pelo agente principal.")
            children.append(compile_fields(child,config))
        return children

    def resolve(self,pid,graph,secrets=()):
        result=deepcopy(graph)
        for n in result["nodes"]:
            if n["type"]!="agent":continue
            f=n["fields"]
            aid,rev=reference(f.get("agent_ref",""))
            row=self.get(pid,aid,rev);by=validate(row["definition"],secrets)
            n["fields"]=dict(compile_fields(row,by,f.get("instructions","")),
                precondition=f.get("precondition",""),postcondition=f.get("postcondition",""))
            children=self.children(pid,by,aid,secrets)
            if children:
                n["fields"]["subagent_plan"]=json.dumps(children,ensure_ascii=False)
                n["fields"]["subagent_when"]=by["subagents"]["when"]
        return result
