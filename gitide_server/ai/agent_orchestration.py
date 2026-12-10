"""Finite project-scoped planning and routing; explicit plan confirmation, no recursive dispatch."""
import re
import unicodedata
import hashlib
from . import agent_studio as studio, evaluation as ev

def words(text):
    text=unicodedata.normalize("NFKD",text.casefold())
    text="".join(c for c in text if not unicodedata.combining(c))
    return set(re.findall(r"[^\W_]{3,}",text)) - {"para","com","uma","das","dos","que","por","este","esta","projeto","sobre","faca","realize","analise"}

def plan(bind,pid,prompt,secrets=()):
    prompt=ev.safe_text(prompt,secrets,4000).strip()
    store=studio.Store(bind)
    agents=[]
    for row in store.list(pid)["agents"]:
        saved=store.get(pid,row["agent_id"],row["revision"])
        by=studio.validate(saved["definition"],secrets)
        role=words(row["name"]+" "+by["identity"]["role"])
        detail=words(by["instructions"]["instructions"]+" "+by["output"]["format"])
        agents.append((row,role,detail))
    if not agents:raise ev.invalid("Cadastre pelo menos um agente no Agent Studio.")
    tasks=[t.strip() for t in re.split(r"[;\n]+|(?<=\.)\s+|\s+e\s+(?=(?:analise|avalie|revise|verifique|compare|valide|documente|teste|identifique|proponha|planeje|investigue)\b)",prompt,flags=re.I) if t.strip()]
    if not tasks:raise ev.invalid("Informe um objetivo para o plano.")
    tasks=tasks[:2]+["; ".join(tasks[2:])] if len(tasks)>3 else tasks
    nodes=[]; used=set()
    def best(task,exclude,supervisor=False):
        q=words(task)
        ranked=[]
        for row,role,detail in agents:
            if row["agent_id"] in exclude:continue
            name_words=words(row["name"])
            score=4*len(q&name_words)+2*len(q&role)+len(q&detail)
            if name_words and name_words<=q:score+=8
            if supervisor:score=3*len(role&{"supervisor","coordenador","critic","critico","revisor","orquestrador"})
            if score:ranked.append((score,row))
        ranked.sort(key=lambda x:(-x[0],x[1]["agent_id"]))
        return ranked[0] if ranked else None
    def append(row,task,score,deps,kind,run_if="always"):
        used.add(row["agent_id"])
        nodes.append({"id":str(len(nodes)+1),"agent_ref":row["agent_id"]+":"+str(row["revision"]),
            "name":row["name"],"task":task,"depends_on":deps,"kind":kind,"score":score,"run_if":run_if})
    for task in tasks:
        match=best(task,used)
        if match:append(match[1],task,match[0],[],"specialist")
        elif nodes:
            # Unmatched objectives remain explicit, rather than inventing a specialist.
            nodes[-1]["task"]+="; "+task
        else:
            if len(agents)!=1:raise ev.invalid("Não há correspondência segura para o objetivo. Escolha os agentes manualmente.")
            append(agents[0][0],task,0,[],"specialist")
    if len(nodes)<3:
        reviewer=best(prompt,used,True)
        if reviewer:append(reviewer[1],prompt,reviewer[0],[n["id"] for n in nodes],"supervisor")
        elif len(nodes)==1:
            match=best(prompt,used)
            if match:append(match[1],prompt,match[0],[nodes[0]["id"]],"fallback","dependency_failed")
    stages=0
    for node in nodes:
        aid,rev=studio.reference(node["agent_ref"])
        row=store.get(pid,aid,rev);by=studio.validate(row["definition"],secrets)
        children=store.children(pid,by,aid,secrets)
        node["stages"]=1+len(children)
        node["provider"]=by["model"]["provider"] or "padrão"
        node["model"]=by["model"]["model"] or "padrão"
        stages+=node["stages"]
    if stages>6:raise ev.invalid("O plano excede seis etapas, incluindo subagentes. Escolha uma equipe menor.")
    return {"version":1,"objective_digest":hashlib.sha256(prompt.encode()).hexdigest(),"nodes":nodes,"max_stages":6,"write":False}

def validate_confirmation(bind,pid,prompt,confirmed,secrets=()):
    current=plan(bind,pid,prompt,secrets)
    if confirmed!=current:raise ev.invalid("Plano alterado ou não confirmado. Revise a equipe novamente.")
    return current
