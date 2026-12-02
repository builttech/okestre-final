"""Automatic project resolution must preserve the existing trust boundary."""
from unittest.mock import Mock

import pytest
from okestre_desktop.chatgpt_work import request_work, WorkConnectionError


def fixture(tmp_path):
    folder = tmp_path / "project"
    folder.mkdir()
    config = {"server": "https://example.invalid", "token": "test", "roots": {
        "stale": {"path": str(tmp_path / "removed")},
        "root": {"path": str(folder), "name": "Project", "writable": False},
    }}
    return folder, config


def test_resolves_exact_folder_and_uses_existing_binding(tmp_path):
    folder, config = fixture(tmp_path)
    transport = Mock()
    transport.return_value.status_code = 200
    transport.return_value.json.return_value = {
        "project_id": 51, "project_name": "Remote name", "online": True, "subscribed": True,
    }
    result = request_work(config, folder / ".", {"action": "status"}, transport=transport)
    assert result["project_id"] == 51
    transport.assert_called_once()
    args, kwargs = transport.call_args
    assert args[0].endswith("/device-resolve")
    assert kwargs["json"] == {"root_id": "root", "action": "status"}
    assert kwargs["allow_redirects"] is False


def test_old_connect_reuses_existing_binding(tmp_path):
    folder, config = fixture(tmp_path)
    old, ok = Mock(status_code=404), Mock(status_code=200)
    ok.json.return_value = {"project_id": 21, "project_name": "Project", "online": True, "subscribed": True}
    transport = Mock(side_effect=[old, ok])
    assert request_work(config, folder, {"action": "status"}, transport=transport)["project_id"] == 21
    assert [call.args[0].rsplit("/", 1)[1] for call in transport.call_args_list] == ["device-resolve", "device-request"]


def test_never_substitutes_parent_or_same_name(tmp_path):
    folder, config = fixture(tmp_path)
    other = tmp_path / "other" / folder.name
    other.mkdir(parents=True)
    transport = Mock()
    for candidate in (tmp_path, other):
        with pytest.raises(WorkConnectionError) as failure:
            request_work(config, candidate, {"action": "status"}, transport=transport)
        assert failure.value.code == "project_not_shared"
    transport.assert_not_called()


def test_duplicate_or_paused_share_never_dispatches(tmp_path):
    folder, config = fixture(tmp_path)
    transport = Mock()
    config["roots"]["root"]["paused"] = True
    with pytest.raises(WorkConnectionError) as failure:
        request_work(config, folder, {"action": "status"}, transport=transport)
    assert failure.value.code == "root_paused"
    config["roots"]["another"] = dict(config["roots"]["root"])
    with pytest.raises(WorkConnectionError) as failure:
        request_work(config, folder, {"action": "status"}, transport=transport)
    assert failure.value.code == "ambiguous_root"
    transport.assert_not_called()


def test_denial_does_not_fallback_to_legacy_endpoint(tmp_path):
    folder, config = fixture(tmp_path)
    transport = Mock()
    transport.return_value.status_code = 403
    with pytest.raises(WorkConnectionError) as failure:
        request_work(config, folder, {"action": "status"}, transport=transport)
    assert failure.value.code == "root_unauthorized"
    transport.assert_called_once()


def test_native_authorization_once_without_upgrading_existing_root(tmp_path):
    from okestre_desktop.chatgpt_work import authorize_project
    from okestre_local.config import Config
    agent = Config(tmp_path / "agent")
    agent.save({"server": "https://example.invalid", "token": "test", "device_id": "test", "roots": {}})
    folder = tmp_path / "project"
    folder.mkdir()
    transport = Mock()
    transport.return_value.status_code = 200
    transport.return_value.json.return_value = {"resolution_version": 1}
    cancel = Mock(return_value="cancel")
    assert authorize_project(agent, folder, "Project", cancel, transport=transport) == {"authorized": False}
    assert not agent.load()["roots"]
    consent = Mock(return_value="read")
    assert authorize_project(agent, folder, "Project", consent, transport=transport) == {"authorized": True, "existing": False}
    consent.assert_called_once_with(str(folder.resolve()), "Project")
    roots = agent.load()["roots"]
    assert len(roots) == 1 and not next(iter(roots.values()))["writable"]
    upgrade = Mock(return_value="write")
    assert authorize_project(agent, folder, "Project", upgrade, transport=transport) == {"authorized": True, "existing": True}
    upgrade.assert_not_called()
    assert agent.load()["roots"] == roots


def test_old_connect_or_missing_native_consent_never_shares(tmp_path):
    from okestre_desktop.chatgpt_work import authorize_project
    from okestre_local.config import Config
    agent = Config(tmp_path / "agent")
    agent.save({"server": "https://example.invalid", "token": "test", "roots": {}})
    folder = tmp_path / "project"
    folder.mkdir()
    transport = Mock()
    transport.return_value.status_code = 404
    consent = Mock(return_value="write")
    with pytest.raises(WorkConnectionError, match="Atualize o Connect"):
        authorize_project(agent, folder, "Project", consent, transport=transport)
    consent.assert_not_called()
    with pytest.raises(WorkConnectionError, match="Autorize esta pasta"):
        authorize_project(agent, folder, "Project", None, transport=transport)
    assert not agent.load()["roots"]


def test_changed_pairing_during_consent_never_shares(tmp_path):
    from okestre_desktop.chatgpt_work import authorize_project
    from okestre_local.config import Config
    agent = Config(tmp_path / "agent")
    agent.save({"server":"https://example.invalid", "token":"before", "roots":{}})
    folder = tmp_path / "project"
    folder.mkdir()
    transport = Mock()
    transport.return_value.status_code = 200
    transport.return_value.json.return_value = {"resolution_version": 1}
    def confirm(*_):
        agent.save({"server":"https://example.invalid", "token":"after", "roots":{}})
        return "write"
    with pytest.raises(WorkConnectionError, match="conexão mudou"):
        authorize_project(agent, folder, "Project", confirm, transport=transport)
    assert not agent.load()["roots"]
