"""Top-down budgets and append-only execution evidence, separate from legacy estimates."""
import hashlib
import json
import sqlite3
from datetime import datetime, timezone, date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from pathlib import Path
from uuid import uuid4
from fastapi import HTTPException


def now(): return datetime.now(timezone.utc).isoformat()
def number(value, name, low=0, high=100000000):
    try: v=Decimal(str(value))
    except (InvalidOperation,ValueError): raise HTTPException(422,f'{name}: valor inválido.')
    if not v.is_finite() or v<low or v>high: raise HTTPException(422,f'{name}: valor fora do limite.')
    return v.quantize(Decimal('.01'),rounding=ROUND_HALF_UP)
def text(value, name, maximum=4000):
    if not isinstance(value,str) or not value.strip() or len(value)>maximum: raise HTTPException(422,f'Preencha {name} (até {maximum} caracteres).')
    return value.strip()
def units(v): return int((v*100).quantize(Decimal('1'),rounding=ROUND_HALF_UP))
def allocate(total, weights):
    exact=[Decimal(total)*w/100 for w in weights]
    parts=[int(v) for v in exact]
    order=sorted(range(len(parts)),key=lambda i:exact[i]-parts[i],reverse=True)
    for i in order[:total-sum(parts)]:parts[i]+=1
    return parts


def calculate(data):
    hours=number(data.get('hours'), 'Esforço global', Decimal('.01'),1000000)
    rate=number(data.get('hourly_rate'),'Valor/hora',Decimal('.01'),1000000)
    reserve=number(data.get('reserve_percent',0),'Reserva',0,100)
    phases=data.get('phases')
    if not isinstance(phases,list) or not 1<=len(phases)<=30: raise HTTPException(422,'Defina de 1 a 30 etapas macro.')
    clean=[]
    for p in phases:
        if not isinstance(p,dict):raise HTTPException(422,'Etapa inválida.')
        clean.append({'id':text(p.get('id'),'identificador da etapa',80),'name':text(p.get('name'),'nome da etapa',160),'percent':float(number(p.get('percent'),'Percentual',Decimal('.01'),100))})
    if len({p['id'] for p in clean})!=len(clean):raise HTTPException(422,'Identificadores de etapa duplicados.')
    weights=[Decimal(str(p['percent'])) for p in clean]
    if sum(weights)!=100:raise HTTPException(422,'A distribuição entre etapas deve somar exatamente 100%.')
    base=units(hours*rate);total=units(hours*rate*(1+reserve/100));total_hours=units(hours*(1+reserve/100))
    if total<1:raise HTTPException(422,'O orçamento deve ser de pelo menos R$ 0,01.')
    costs=allocate(total,weights);effort=allocate(total_hours,weights)
    for i,p in enumerate(clean):p.update(budget_cents=costs[i],hours=effort[i]/100)
    return {'method':'top-down','currency':'BRL','title':text(data.get('title'),'título',160),'scope':text(data.get('scope'),'escopo'),
            'basis':text(data.get('basis'),'base da estimativa / premissas'),'hours':float(hours),'hourly_rate':float(rate),
            'reserve_percent':float(reserve),'base_cents':base,'reserve_cents':total-base,'budget_cents':total,'total_hours':total_hours/100,'phases':clean}


class Budgets:
    def __init__(self,path):
        self.path=Path(path);self.path.parent.mkdir(parents=True,exist_ok=True)
        with self.connect() as db:
            db.executescript('''
            CREATE TABLE IF NOT EXISTS budgets(project_id INTEGER PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL,
              finalized_at TEXT, finalized_by INTEGER, digest TEXT);
            CREATE TABLE IF NOT EXISTS actuals(id TEXT PRIMARY KEY,project_id INTEGER NOT NULL,phase_id TEXT NOT NULL,
              day TEXT NOT NULL,hours REAL NOT NULL,cost_cents INTEGER NOT NULL,note TEXT NOT NULL,created_at TEXT NOT NULL,actor INTEGER NOT NULL);
            CREATE TRIGGER IF NOT EXISTS frozen_budget_insert BEFORE INSERT ON budgets WHEN EXISTS(SELECT 1 FROM budgets WHERE project_id=NEW.project_id AND finalized_at IS NOT NULL)
              BEGIN SELECT RAISE(ABORT,'finalized_budget_immutable'); END;
            CREATE TRIGGER IF NOT EXISTS frozen_budget_update BEFORE UPDATE ON budgets WHEN OLD.finalized_at IS NOT NULL
              BEGIN SELECT RAISE(ABORT,'finalized_budget_immutable'); END;
            CREATE TRIGGER IF NOT EXISTS frozen_budget_delete BEFORE DELETE ON budgets WHEN OLD.finalized_at IS NOT NULL
              BEGIN SELECT RAISE(ABORT,'finalized_budget_immutable'); END;
            CREATE TRIGGER IF NOT EXISTS actual_update BEFORE UPDATE ON actuals BEGIN SELECT RAISE(ABORT,'actual_immutable'); END;
            CREATE TRIGGER IF NOT EXISTS actual_delete BEFORE DELETE ON actuals BEGIN SELECT RAISE(ABORT,'actual_immutable'); END;
            ''')
    def connect(self):
        db=sqlite3.connect(self.path,timeout=15);db.row_factory=sqlite3.Row;return db
    def get(self,project):
        with self.connect() as db:
            r=db.execute('SELECT * FROM budgets WHERE project_id=?',(project,)).fetchone()
            entries=[dict(x) for x in db.execute('SELECT * FROM actuals WHERE project_id=? ORDER BY created_at DESC',(project,))]
        if not r:return {'revision':0,'status':'empty','estimate':None,'actuals':[]}
        estimate=json.loads(r['payload']);actual_cost=sum(e['cost_cents'] for e in entries);actual_hours=float(sum(Decimal(str(e['hours'])) for e in entries))
        phases=[]
        for p in estimate['phases']:
            rows=[e for e in entries if e['phase_id']==p['id']];cost=sum(e['cost_cents'] for e in rows);h=float(sum(Decimal(str(e['hours'])) for e in rows))
            phases.append({**p,'actual_cents':cost,'actual_hours':h,'variance_cents':cost-p['budget_cents'],'variance_hours':round(h-p['hours'],2)})
        return {'revision':r['revision'],'status':'finalized' if r['finalized_at'] else 'draft','finalized_at':r['finalized_at'],
                'finalized_by':r['finalized_by'],'sha256':r['digest'],'estimate':estimate,'actuals':entries,
                'comparison':{'actual_cents':actual_cost,'actual_hours':actual_hours,'variance_cents':actual_cost-estimate['budget_cents'],
                  'variance_hours':round(actual_hours-estimate['total_hours'],2),'consumed_percent':round(actual_cost/estimate['budget_cents']*100,2),
                  'phases':phases}}
    def save(self,project,data,revision,finalize=False,actor=None):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT * FROM budgets WHERE project_id=?',(project,)).fetchone()
            if row and row['finalized_at']:raise HTTPException(409,'Orçamento efetivado: alteração, substituição e exclusão são proibidas.')
            if revision!=(row['revision'] if row else 0):raise HTTPException(409,'A estimativa mudou em outra sessão. Recarregue antes de continuar.')
            if finalize:
                if not row:raise HTTPException(422,'Salve e revise a estimativa antes de efetivar.')
                payload=row['payload']
                db.execute('UPDATE budgets SET finalized_at=?, finalized_by=?, digest=?, revision=revision+1 WHERE project_id=?',
                           (now(),actor,hashlib.sha256(payload.encode()).hexdigest(),project))
            else:
                payload=json.dumps(calculate(data),ensure_ascii=False,sort_keys=True,separators=(',',':'))
                db.execute('INSERT INTO budgets(project_id,revision,payload) VALUES(?,?,?) ON CONFLICT(project_id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision',
                           (project,revision+1,payload))
        return self.get(project)
    def add_actual(self,project,data,actor):
        with self.connect() as db:
            db.execute('BEGIN IMMEDIATE')
            row=db.execute('SELECT * FROM budgets WHERE project_id=?',(project,)).fetchone()
            if not row or not row['finalized_at']:raise HTTPException(409,'Efetive o orçamento antes de registrar a execução real.')
            estimate=json.loads(row['payload'])
            if data.get('phase_id') not in {p['id'] for p in estimate['phases']}:raise HTTPException(422,'Etapa não pertence ao orçamento efetivado.')
            try:day=date.fromisoformat(data.get('day','')).isoformat()
            except (ValueError,TypeError):raise HTTPException(422,'Informe uma data válida.')
            if day>date.today().isoformat():raise HTTPException(422,'A execução real não pode ter data futura.')
            hours=number(data.get('hours'),'Horas realizadas',0,10000);cost=number(data.get('cost'),'Custo realizado',0,100000000)
            if hours==0 and cost==0:raise HTTPException(422,'Informe horas ou custo realizado.')
            entry_id=text(data.get('id'),'identificador do apontamento',80)
            note=text(data.get('note'),'atividade realizada / evidência')
            previous=db.execute('SELECT * FROM actuals WHERE id=?',(entry_id,)).fetchone()
            values=(project,data['phase_id'],day,float(hours),units(cost),note)
            if previous:
                if tuple(previous[k] for k in ('project_id','phase_id','day','hours','cost_cents','note'))!=values:raise HTTPException(409,'Identificador de apontamento já utilizado.')
            else:
                db.execute('INSERT INTO actuals VALUES(?,?,?,?,?,?,?,?,?)',(entry_id,*values,now(),actor))
        return self.get(project)
