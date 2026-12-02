from unittest.mock import Mock

import pytest

from okestre_desktop.chatgpt_work import request_work


def test_request_work_rejects_paused_config_before_transport(tmp_path):
    transport = Mock()
    config = {
        "token": "fake-token",
        "server": "https://example.invalid",
        "paused": True,
        "roots": {"test-root": {"path": str(tmp_path)}},
    }

    with pytest.raises(ValueError, match="Pareie e conecte"):
        request_work(config, tmp_path, {"action": "status"}, transport=transport)

    transport.assert_not_called()
