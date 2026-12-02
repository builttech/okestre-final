"""Private stdio host for the Electron desktop shell."""
import argparse
import json
import sys
import threading
import uuid
from pathlib import Path

from okestre_local.config import Config


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--home', required=True)
    parser.add_argument('--agent-home')
    args = parser.parse_args()
    # Reserve stdout for the parent protocol, including during backend imports.
    protocol = sys.stdout
    sys.stdout = sys.stderr
    lock = threading.Lock()
    pending = {}

    def send(message):
        with lock:
            protocol.write(json.dumps(message) + '\n')
            protocol.flush()

    def choose_file():
        event = threading.Event()
        pending['dialog'] = [event, []]
        send({'type': 'choose-agent'})
        try:
            if not event.wait(300):
                raise TimeoutError('Seleção de aplicativo expirou.')
            return pending['dialog'][1]
        finally:
            pending.pop('dialog', None)

    def confirm_work_share(path, name):
        with lock:
            if "work-consent" in pending:
                return "cancel"
            event = threading.Event()
            identifier = uuid.uuid4().hex
            pending["work-consent"] = [event, "cancel", identifier]
        try:
            send({"type": "work-consent", "id": identifier, "path": path, "name": name})
            if not event.wait(180):
                return "cancel"
            return pending["work-consent"][1]
        finally:
            with lock:
                pending.pop("work-consent", None)

    def confirm_ops_infra(project, tool, preview):
        with lock:
            if "ops-consent" in pending:
                return False
            event = threading.Event()
            identifier = uuid.uuid4().hex
            pending["ops-consent"] = [event, False, identifier]
        try:
            send({"type": "ops-consent", "id": identifier, "project": project,
                  "tool": tool, "preview": preview})
            if not event.wait(90):
                return False
            return pending["ops-consent"][1] is True
        finally:
            with lock:
                pending.pop("ops-consent", None)

    home = Path(args.home).resolve()
    home.mkdir(parents=True, exist_ok=True)
    with Config(home / 'instance').single_instance():
        from okestre_desktop.runtime import Runtime
        runtime = Runtime(home, args.agent_home, integrated_agent=True)
        runtime.native._choose_file = choose_file
        runtime.native._confirm_work_share = confirm_work_share
        runtime.native._confirm_ops_infra = confirm_ops_infra
        try:
            send({'type': 'ready', 'url': runtime.start()})
            for line in sys.stdin:
                message = json.loads(line)
                if message.get('type') == 'shutdown':
                    break
                if message.get('type') == 'dialog-result' and 'dialog' in pending:
                    pending['dialog'][1] = message.get('paths', [])
                    pending['dialog'][0].set()
                if message.get("type") == "ops-consent-result":
                    with lock:
                        item = pending.get("ops-consent")
                        if item and message.get("id") == item[2]:
                            item[1] = message.get("approved") is True
                            item[0].set()
                if message.get("type") == "work-consent-result":
                    with lock:
                        item = pending.get("work-consent")
                        if item and message.get("id") == item[2]:
                            item[1] = message.get("choice", "cancel")
                            item[0].set()
        finally:
            with lock:
                item = pending.get("work-consent")
                if item:
                    item[0].set()
                ops_item = pending.get("ops-consent")
                if ops_item:
                    ops_item[1] = False
                    ops_item[0].set()
            if 'dialog' in pending:
                pending['dialog'][0].set()
            runtime.close()


if __name__ == '__main__':
    main()
