"""Private stdio host for the Electron desktop shell."""
import argparse
import json
import sys
import threading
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

    home = Path(args.home).resolve()
    home.mkdir(parents=True, exist_ok=True)
    with Config(home / 'instance').single_instance():
        from okestre_desktop.runtime import Runtime
        runtime = Runtime(home, args.agent_home)
        runtime.native._choose_file = choose_file
        try:
            send({'type': 'ready', 'url': runtime.start()})
            for line in sys.stdin:
                message = json.loads(line)
                if message.get('type') == 'shutdown':
                    break
                if message.get('type') == 'dialog-result' and 'dialog' in pending:
                    pending['dialog'][1] = message.get('paths', [])
                    pending['dialog'][0].set()
        finally:
            if 'dialog' in pending:
                pending['dialog'][0].set()
            runtime.close()


if __name__ == '__main__':
    main()
