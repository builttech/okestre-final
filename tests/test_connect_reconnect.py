from copy import deepcopy
from types import SimpleNamespace

import pytest

from okestre_desktop.enrollment import DesktopEnrollment
from okestre_local.client import connection_failure


class Config:
    def __init__(self):
        self.data = {'server': 'https://connect.example.com', 'token': 'old-secret',
                     'device_id': 'old', 'roots': {'existing': {'path': 'private'}},
                     'desktop_auto_share': 'write'}
    def load(self):
        return deepcopy(self.data)
    def save(self, value):
        self.data = deepcopy(value)


def enrollment(monkeypatch, status=401):
    config = Config()
    monkeypatch.setattr('okestre_desktop.enrollment.requests.get',
                        lambda *a, **kw: SimpleNamespace(status_code=status))
    def post(url, **kw):
        data = ({'ticket': 't'*43, 'proof': 'p'*64, 'expires_in': 600}
                if url.endswith('/begin') else
                {'state': 'connected', 'device_id': 'a'*32, 'token': 'n'*64})
        return SimpleNamespace(status_code=200, json=lambda: data)
    return config, DesktopEnrollment(config, transport=post)


def test_reconnect_preserves_config_until_consent_and_does_not_transfer_shares(monkeypatch):
    config, flow = enrollment(monkeypatch)
    before = config.load()
    public = flow.begin(config.data['server'], reconnect=True)
    assert config.load() == before
    assert 'previous_token' not in public and 'proof' not in public
    assert flow.poll() == {'state': 'connected'}
    assert config.data['token'] == 'n'*64
    assert config.data['roots'] == {}  # A different account must authorize its own folders.
    assert config.data['desktop_auto_share'] == 'off'


@pytest.mark.parametrize('status', [200, 403, 404, 500])
def test_reconnect_requires_confirmed_rejection(monkeypatch, status):
    config, flow = enrollment(monkeypatch, status)
    before = config.load()
    with pytest.raises(ValueError):
        flow.begin(config.data['server'], reconnect=True)
    assert config.load() == before


def test_cancel_keeps_original_identity_and_permissions(monkeypatch):
    config, flow = enrollment(monkeypatch)
    before = config.load()
    flow.begin(config.data['server'], reconnect=True)
    flow.cancel()
    assert config.load() == before


def test_concurrent_identity_change_is_not_overwritten(monkeypatch):
    config, flow = enrollment(monkeypatch)
    flow.begin(config.data['server'], reconnect=True)
    config.data['token'] = 'another-identity'
    flow.poll()
    assert config.data['token'] == 'another-identity'


def test_connection_diagnostics_never_expose_error_content():
    error = Exception('Bearer private-secret')
    error.response = SimpleNamespace(status_code=403)
    assert 'recusada' in connection_failure(error)
    assert 'private-secret' not in connection_failure(error)
    assert 'tempo' in connection_failure(TimeoutError('secret'))
