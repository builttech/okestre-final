import asyncio
import pytest
from gitide_server.ai import gateway
from gitide_server.ai.execution_policy import resolve, public_profiles, RepeatGuard, InactivityDeadline, validate_overrides
from test_builder_gateway import channels, begin

@pytest.mark.parametrize("value",[
    {"unknown":{}},{"builder":{"idle_seconds":True}},{"builder":{"max_tools":301}},
    {"builder":{"idle_seconds":300,"hard_seconds":60}},{"page":{"max_discoveries":10}},
    {"builder":{"x":12}},{"builder":{"max_tools":"100"}},
    {"agent":{"observed_tokens":9999}},{"page":{"observed_tokens":2000001}},{"workflow":{"observed_tokens":True}},{"completion":{"observed_tokens":10000.5}},
])
def test_invalid_profiles(value):
    with pytest.raises(gateway.GatewayError):
        validate_overrides(value)

def test_scope_specific_overrides_and_legacy_lower_limits():
    config={"provider":"codex-cli","execution_policies":{"builder":{"max_tools":120},"agent":{"max_tools":80}}}
    assert resolve("builder",config).max_tools==120
    assert resolve("page",config).max_tools==20
    assert gateway.prepare_config(config, gateway.Scope(1,"agent"))[1]["max_tool_calls"]==80
    assert gateway.prepare_config(dict(config,max_tool_calls=5),gateway.Scope(1,"workflow"))[1]["max_tool_calls"]==5
    assert public_profiles(config)["builder"]["hard_seconds"]==1800
    defaults=public_profiles({})
    assert [defaults[k]["observed_tokens"] for k in ("builder","agent","page","workflow","completion")]==[500000,500000,200000,500000,60000]
    config["execution_policies"]["agent"]["observed_tokens"]=900000
    assert gateway.prepare_config(config,gateway.Scope(1,"agent"))[1]["observed_tokens"]==900000
    assert gateway.prepare_config(config,gateway.Scope(1,"page"))[1]["observed_tokens"]==200000

def test_repeat_guard_recovers_when_result_changes():
    guard=RepeatGuard()
    for i in range(20):
        key=guard.before("inspect",{"id":"a"})
        guard.after(key,{"revision":i})
    for _ in range(4):
        key=guard.before("inspect",{"id":"a"})
        guard.after(key,{"revision":20})
    with pytest.raises(gateway.GatewayError) as exc:
        guard.before("inspect",{"id":"a"})
    assert exc.value.code=="repeated_tool"
    guard.after(guard.before("other",{}), {})
    guard.before("inspect",{"id":"a"})

def test_builder_more_than_12_operations_and_separate_discovery(channels):
    a,_,_,_,_=channels
    rid=begin(a)
    for i in range(30):
        a.handle({"action":"tool","run_id":rid,"kind":"discovery"})
        a.handle({"action":"tool","run_id":rid,"kind":"operation","name":"inspect","args":{"id":i}})
        a.handle({"action":"tool_result","run_id":rid,"result":{"id":i}})
    assert a.run.tool_calls==30 and a.run.discovery_calls==30
    for i in range(4):
        a.handle({"action":"tool","run_id":rid,"kind":"operation","name":"inspect","args":{"id":"same"}})
        a.handle({"action":"tool_result","run_id":rid,"result":"same"})
    with pytest.raises(gateway.GatewayError) as exc:
        a.handle({"action":"tool","run_id":rid,"kind":"operation","name":"inspect","args":{"id":"same"}})
    assert exc.value.code=="repeated_tool"
    a.handle({"action":"finish","run_id":rid,"outcome":"error","failure_code":"repeated_tool"})

def test_inactivity_and_absolute_deadline():
    async def run():
        idle=InactivityDeadline(1,.04)
        with pytest.raises(TimeoutError):
            async with idle:
                await asyncio.sleep(.15)
        assert idle.code()=="idle_timeout"
        # A fixed ceiling remains binding even when progress renews the idle timer.
        active=InactivityDeadline(.2,1)
        with pytest.raises(TimeoutError):
            async with active:
                while True:
                    await asyncio.sleep(.025)
                    active.touch()
                    assert active.timeout.when()==active.hard_at
        assert active.code()=="timeout"
    asyncio.run(run())

def test_policy_persistence_and_legacy_config_save(tmp_path):
    from gitide_server.ai.credentials import save_config,read_config
    p=tmp_path/"agent_config.json"
    data={"provider":"codex-cli","model":"","enabled_tools":[]}
    save_config(p,{**data,"execution_policies":{"builder":{"max_tools":120,"observed_tokens":1200000}}})
    assert resolve("builder",read_config(p)).max_tools==120
    save_config(p,data)
    assert resolve("builder",read_config(p)).max_tools==120
    assert resolve("builder",read_config(p)).observed_tokens==1200000
