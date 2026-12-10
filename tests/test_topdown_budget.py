import sqlite3
from decimal import Decimal
import pytest
from fastapi import HTTPException
from gitide_server.topdown_budget import Budgets,calculate,allocate

def estimate():
    return dict(title='Projeto',scope='Entregar portal',basis='Projeto semelhante levou 100 horas.',hours=100,hourly_rate=150,reserve_percent=10,
                phases=[dict(id='discovery',name='Descoberta',percent=20),dict(id='build',name='Construção',percent=80)])

def test_topdown_totals_and_cent_distribution():
    e=calculate(estimate())
    assert e['budget_cents']==1650000 and e['total_hours']==110
    assert sum(p['budget_cents'] for p in e['phases'])==e['budget_cents']
    parts=allocate(10,[Decimal(5)]*20)
    assert sum(parts)==10 and min(parts)>=0
    for invalid in [dict(hours='NaN'),dict(hourly_rate=-1),dict(hours=0)]:
        with pytest.raises(HTTPException):calculate(dict(estimate(),**invalid))
    bad=estimate();bad['phases'][0]['percent']=19
    with pytest.raises(HTTPException):calculate(bad)

def test_finalization_is_immutable_and_survives_restart(tmp_path):
    path=tmp_path/'budget.sqlite';s=Budgets(path)
    r=s.save(1,estimate(),0)
    with pytest.raises(HTTPException) as err:s.save(1,estimate(),0)
    assert err.value.status_code==409
    final=s.save(1,None,r['revision'],True,7)
    assert final['status']=='finalized' and final['finalized_by']==7
    for action in [lambda:s.save(1,estimate(),2),lambda:s.save(1,None,2,True,7)]:
        with pytest.raises(HTTPException) as err:action()
        assert err.value.status_code==409
    for sql in ["UPDATE budgets SET payload='{}' WHERE project_id=1",'DELETE FROM budgets WHERE project_id=1',"INSERT OR REPLACE INTO budgets(project_id,revision,payload) VALUES(1,99,'{}')"]:
        with s.connect() as db:
            with pytest.raises(sqlite3.IntegrityError):db.execute(sql)
    assert Budgets(path).get(1)['sha256']==final['sha256']
    assert s.get(2)['status']=='empty'

def test_actuals_do_not_change_baseline_and_are_idempotent(tmp_path):
    s=Budgets(tmp_path/'budget.sqlite');s.save(1,estimate(),0)
    entry=dict(id='one',phase_id='build',day='2026-01-01',hours=12,cost=1800,note='Entrega concluída, evidência TASK-1')
    with pytest.raises(HTTPException):s.add_actual(1,entry,7)
    original=s.save(1,None,1,True,7)
    result=s.add_actual(1,entry,7);again=s.add_actual(1,entry,7)
    assert len(again['actuals'])==1
    assert result['estimate']==original['estimate'] and result['sha256']==original['sha256']
    assert result['comparison']['actual_cents']==180000
    assert result['comparison']['actual_hours']==12
    with pytest.raises(HTTPException):s.add_actual(1,dict(entry,cost=1),7)
    with pytest.raises(HTTPException):s.add_actual(1,dict(entry,id='two',phase_id='unknown'),7)
    with s.connect() as db:
        with pytest.raises(sqlite3.IntegrityError):db.execute("DELETE FROM actuals")
