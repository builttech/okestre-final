import asyncio
import json

import pytest

from gitide_server.ai.consumption import ConsumptionBudget, BudgetExceeded, instruction_files
from gitide_server.ai.codex import stream_codex


def test_context_preserves_complete_first_request_and_recent_messages():
    b = ConsumptionBudget()
    history = [{'role': 'user', 'content': 'Nunca altere o banco.'}]
    history += [{'role': 'assistant', 'content': str(i) * 5000} for i in range(8)]
    history += [{'role': 'user', 'content': 'Agora ajuste apenas o CSS.'}]
    text, info = b.context('Corrija o botão.', history)
    assert 'Nunca altere o banco.' in text and 'Agora ajuste apenas o CSS.' in text
    assert info['history_chars'] <= b.history_chars and info['omitted_messages'] > 0
    assert 'Contexto parcial' in text
    assert len(history) == 10
    with pytest.raises(BudgetExceeded):
        b.context('x' * 24001, history)


def test_selective_documents_keep_security_and_load_operational_rules_when_needed():
    assert instruction_files({}, 'Leia o CSS', []) == ['GPT_INSTRUCTIONS.md', 'SECURITY_RULES.md']
    assert len(instruction_files({}, 'Deploy em produção', [])) == 4
    assert 'OPS_INFRA_OPERATOR.md' in instruction_files({'enabled_tools': ['ops_infra_status']}, 'Verifique', [])


def test_completed_answer_is_preserved_at_observed_limit(monkeypatch):
    events, _, _ = run(monkeypatch, [{'method': 'item/agentMessage/delta', 'params': {'delta': 'Pronto.'}}, usage(60001), DONE])
    assert events[-1] == {'type': 'final', 'content': 'Pronto.'}


def test_results_are_bounded_valid_json_and_explicitly_partial():
    b = ConsumptionBudget()
    result = b.result(json.dumps({'content': '\n"' * 10000}))
    assert len(result) <= b.result_chars
    assert json.loads(result)['truncated'] is True
    assert b.returned_chars == len(result)


class FakeProcess:
    def __init__(self, notifications, early_usage=False):
        self.stdout = asyncio.StreamReader()
        self.stdin = self
        self.returncode = None
        self.notifications = notifications
        self.early_usage = early_usage
        self.requests = []

    def emit(self, msg):
        self.stdout.feed_data((json.dumps(msg) + '\n').encode())

    def write(self, raw):
        msg = json.loads(raw)
        self.requests.append(msg)
        method = msg.get('method')
        if 'id' not in msg or not method:
            return
        if method == 'account/read':
            result = {'account': {'type': 'chatgpt'}}
        elif method == 'account/rateLimits/read':
            result = {'rateLimits': {'primary': {'usedPercent': 20, 'resetsAt': 1900000000}}}
        elif method == 'thread/start':
            result = {'thread': {'id': 'thread'}}
        else:
            result = {}
        if method == 'turn/start' and self.early_usage:
            self.emit(usage(100))
        self.emit({'id': msg['id'], 'result': result})
        if method == 'turn/start':
            for item in self.notifications:
                self.emit(item)

    async def drain(self):
        pass

    def terminate(self):
        self.returncode = 0

    def kill(self):
        self.returncode = -1

    async def wait(self):
        return self.returncode


def usage(total):
    return {'method': 'thread/tokenUsage/updated', 'params': {'tokenUsage': {'total': {
        'inputTokens': total - 10, 'cachedInputTokens': 20, 'outputTokens': 10,
        'reasoningOutputTokens': 5, 'totalTokens': total}}}}


def tool(i, filepath='a.txt', name='read_file', **args):
    return {'id': 'call' + str(i), 'method': 'item/tool/call',
            'params': {'tool': name, 'arguments': {'filepath': filepath, **args}}}


DONE = {'method': 'turn/completed', 'params': {'turn': {'status': 'completed'}}}


def run(monkeypatch, notifications, early_usage=False, config=None):
    calls = []
    processes = []

    async def spawn(*args, **kwargs):
        p = FakeProcess(notifications, early_usage)
        processes.append(p)
        return p

    async def dispatch(name, args):
        calls.append((name, args))
        return 'x' * 20000

    monkeypatch.setattr('gitide_server.ai.codex.executable', lambda: 'fake-codex')
    monkeypatch.setattr('gitide_server.ai.codex.asyncio.create_subprocess_exec', spawn)

    async def collect():
        return [json.loads(e[6:]) async for e in stream_codex(
            {'enabled_tools': ['read_file'], **(config or {})}, 'Leia apenas o trecho.', [], 'Regras.', dispatch)]
    return asyncio.run(collect()), calls, processes


def test_protocol_usage_is_not_double_counted_and_early_events_are_kept(monkeypatch):
    events, calls, processes = run(monkeypatch, [tool(1), usage(120), usage(120), DONE], True)
    observations = [e['usage']['totalTokens'] for e in events if e.get('usage')]
    assert observations == [100, 120, 120]
    assert calls[0][1] == {'filepath': 'a.txt', 'start_line': 1, 'end_line': 200}
    output = next(e['result'] for e in events if e['type'] == 'tool_result')
    assert json.loads(output)['truncated']
    assert processes[0].returncode == 0
    assert events[-1]['type'] == 'final'


def test_repeated_tools_stop_before_third_side_effect(monkeypatch):
    events, calls, _ = run(monkeypatch, [tool(i) for i in range(4)] + [DONE])
    assert len(calls) == 2
    assert events[-1]['code'] == 'consumption_limit'
    assert not any(e['type'] == 'final' for e in events)


def test_observed_token_limit_stops_next_tool(monkeypatch):
    events, calls, _ = run(monkeypatch, [usage(60001), tool(1), DONE])
    assert not calls
    assert events[-1]['code'] == 'consumption_limit'


def test_configured_observed_tokens(monkeypatch):
    events,calls,_=run(monkeypatch,[usage(60001),tool(1),usage(60001),tool(2,filepath='b.txt'),usage(150000),tool(3),DONE],config={'observed_tokens':150000})
    assert len(calls)==2
    assert events[-1]['code']=='consumption_limit'
    assert '150.000' in events[-1]['content']
    assert all(e['budget']['observed_token_limit']==150000 for e in events if 'budget' in e)

def test_invalid_calls_also_count_towards_execution_limit(monkeypatch):
    events, calls, _ = run(monkeypatch, [tool(i, filepath=str(i), extra=True) for i in range(15)] + [DONE])
    assert not calls
    assert events[-1]['code'] == 'consumption_limit'
    assert [e['budget']['tool_calls'] for e in events if 'budget' in e][-1] == 12


def test_timeout_terminates_provider(monkeypatch):
    events, calls, processes = run(monkeypatch, [], config={'timeout_seconds': .02})
    assert events[-1]['code'] == 'timeout'
    assert processes[0].returncode == 0


def test_total_result_budget_stops_additional_dispatch(monkeypatch):
    events, calls, _ = run(monkeypatch, [tool(i, filepath=str(i)) for i in range(15)] + [DONE])
    assert len(calls) < 12
    assert events[-1]['code'] == 'consumption_limit'
    assert [e['budget']['result_chars'] for e in events if 'budget' in e][-1] <= 48000


def test_usage_persists_without_prompt_or_tool_data(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from gitide_server import main
    from gitide_server.ai import runtime
    from gitide_server.database import Project, SessionLocal

    async def stream(*args, **kwargs):
        yield 'data: ' + json.dumps({'type': 'consumption', 'usage': {'totalTokens': 321}}) + '\n\n'
        yield 'data: ' + json.dumps({'type': 'final', 'content': 'private-answer'}) + '\n\n'
    monkeypatch.setattr(runtime, 'stream_agent', stream)
    monkeypatch.setattr(main.agent, 'load_agent_config', lambda: {'provider': 'codex-cli', 'enabled_tools': []})
    with SessionLocal() as db:
        import uuid
        suffix = uuid.uuid4().hex
        project = Project(name='usage-test-' + suffix, path=str(tmp_path))
        other = Project(name='usage-other-' + suffix, path=str(tmp_path / 'other'))
        db.add_all([project, other]); db.commit()
        project_id, other_id = project.id, other.id
    client = TestClient(main.app)
    headers = {'Authorization': f'Bearer {main.API_KEY}'}
    response = client.post(f'/api/projects/{project_id}/agent/run', headers=headers, json={'prompt': 'private-prompt'})
    assert response.status_code == 200
    result = client.get(f'/api/projects/{project_id}/agent/consumption', headers=headers).json()
    assert result['consumption']['usage']['totalTokens'] == 321
    assert result['consumption']['outcome'] == 'final'
    assert 'private-' not in json.dumps(result)
    assert client.get(f'/api/projects/{other_id}/agent/consumption', headers=headers).json()['consumption'] is None


def test_closing_stream_terminates_codex(monkeypatch):
    processes = []
    async def spawn(*args, **kwargs):
        process = FakeProcess([])
        processes.append(process)
        return process
    async def dispatch(*args):
        pytest.fail('No tool expected')
    monkeypatch.setattr('gitide_server.ai.codex.executable', lambda: 'fake-codex')
    monkeypatch.setattr('gitide_server.ai.codex.asyncio.create_subprocess_exec', spawn)
    async def close():
        stream = stream_codex({'enabled_tools': []}, 'Olá', [], '', dispatch)
        async for event in stream:
            if json.loads(event[6:])['type'] == 'start':
                await stream.aclose()
                break
    asyncio.run(close())
    assert processes[0].returncode == 0

def test_provider_quota_notification_is_diagnostic(monkeypatch):
    events,_,_=run(monkeypatch,[{"method":"error","params":{"error":{"codexErrorInfo":"usageLimitExceeded","message":"PRIVATE_SECRET"},"willRetry":False}}])
    assert events[-1]["code"]=="codex_usage_limit"
    assert "PRIVATE_SECRET" not in events[-1]["content"]

def test_failed_turn_and_cancelled_turn_are_not_success(monkeypatch):
    for status,code in [("failed","codex_usage_limit"),("interrupted","cancelled")]:
        events,_,_=run(monkeypatch,[{"method":"turn/completed","params":{"turn":{"status":status,"error":{"codexErrorInfo":"usageLimitExceeded"}}}}])
        assert events[-1]["code"]==code
        assert not any(e["type"]=="final" for e in events)

