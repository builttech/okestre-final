import asyncio
import json
import pytest
from gitide_server import agentflow as af, workflow_execution as wf
from test_workflow_execution import graph

CONFIG={'provider':'codex-cli','enabled_tools':['read_file','write_file']}

def test_agentflow_condition_approval_resume_preserves_outputs(tmp_path):
    store=wf.Store(tmp_path,1,7,'secret');g=graph();calls=[]
    async def run(config,context):
        calls.append(json.loads(context.split('\n',1)[1]))
        yield 'data: '+json.dumps({'type':'final','content':'Análise concluída'})+'\n\n'
    row=af.begin(store,g,'sim',CONFIG)
    asyncio.run(af.execute(store,g,row,CONFIG,run))
    assert row['status']=='waiting_approval' and len(calls)==1
    assert row['decisions']['n_decision']=='Sim'
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'sim',CONFIG,row['id'],'resume')
    row=af.begin(store,g,'sim',CONFIG,row['id'],'approve')
    asyncio.run(af.execute(store,g,row,CONFIG,run))
    assert row['status']=='completed' and len(calls)==2
    assert calls[-1]['previous']['n_yes']=='Análise concluída'
    assert row['states']['n_no']=='skipped'
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'sim',CONFIG,row['id'],'resume')

def test_write_gate_and_changed_permissions(tmp_path):
    store=wf.Store(tmp_path,1,7,'secret');g=graph()
    g['nodes'][2]['fields']['tools']='write_file'
    row=af.begin(store,g,'sim',CONFIG)
    async def run(*args):
        pytest.fail('Não pode executar escrita antes de aprovar')
        yield
    asyncio.run(af.execute(store,g,row,CONFIG,run))
    assert row['status']=='waiting_approval' and row['current']=='n_yes'
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'mudou',CONFIG,row['id'],'approve')
    with pytest.raises(wf.wf.WorkflowError):af.begin(wf.Store(tmp_path,1,8,'secret'),g,'sim',CONFIG,row['id'],'approve')
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'sim',dict(CONFIG,enabled_tools=['read_file']),row['id'],'approve')

def test_tools_and_deploy_fail_before_any_run(tmp_path):
    store=wf.Store(tmp_path,1,7,'secret');g=graph()
    g['nodes'][2]['fields']['tools']='execute_command'
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'sim',CONFIG)
    g['nodes'][2]['fields']['tools']='read_file';g['nodes'][2]['type']='deploy'
    with pytest.raises(wf.wf.WorkflowError):af.begin(store,g,'sim',CONFIG)
    assert af.records(store)==[]

def test_cancel_and_provider_error(tmp_path):
    store=wf.Store(tmp_path,1,7,'secret');g=graph()
    async def failing(*args):yield 'data: {"type":"error","content":"secret"}\n\n'
    row=af.begin(store,g,'sim',CONFIG);asyncio.run(af.execute(store,g,row,CONFIG,failing))
    assert row['status']=='interrupted' and 'secret' not in row['error']
    async def cancel():
        async def waiting(*args):
            await asyncio.sleep(100)
            yield
        row=af.begin(store,g,'não',CONFIG)
        task=asyncio.create_task(af.execute(store,g,row,CONFIG,waiting));af.TASKS[row['id']]=task
        await asyncio.sleep(.01);task.cancel()
        with pytest.raises(asyncio.CancelledError):await task
        assert store.load(row['id'])['status']=='cancelled'
        assert row['id'] not in af.TASKS
    asyncio.run(cancel())

def test_pre_and_postconditions_block_progress(tmp_path):
    store=wf.Store(tmp_path,1,7,'secret');g=graph();calls=[]
    g['nodes'][2]['fields']['precondition']='arquivo existe: .documents/missing.md'
    async def run(*args):
        calls.append(1)
        yield 'data: {"type":"final","content":"Resultado"}\n\n'
    row=af.begin(store,g,'sim',CONFIG);asyncio.run(af.execute(store,g,row,CONFIG,run))
    assert row['status']=='interrupted' and not calls and 'Pré-condição' in row['error']
    g['nodes'][2]['fields'].pop('precondition')
    g['nodes'][2]['fields']['postcondition']='arquivo existe: .documents/missing.md'
    row=af.begin(store,g,'sim',CONFIG);asyncio.run(af.execute(store,g,row,CONFIG,run))
    assert row['status']=='interrupted' and len(calls)==1 and 'Pós-condição' in row['error']
