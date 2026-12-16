"""Local manual acceptance. Use synthetic records only, never a production account."""
import os
import sys
import webbrowser
from contextlib import ExitStack, contextmanager
from urllib.request import urlopen
from pathlib import Path
from tempfile import TemporaryDirectory

from okestre_desktop.builder import BuilderManager
import test_builder_stage3_browser as harness
import test_builder_stage4_browser as data
from builder_stage6_export import BUNDLE, WORK


@contextmanager
def serve(name):
    root = WORK / name
    if not (root / '.next/BUILD_ID').is_file():
        raise FileNotFoundError(root)
    harness.PROOF = data.PROOF = root
    harness.BUNDLE = data.BUNDLE = BUNDLE
    if name == 'data-application':
        for urls, api in data.live_sites.__wrapped__(None):
            api.items = [data.row]
            api.detail = data.row
            api.invalid = False
            api.calls = []
            api.changes = []
            yield urls['export']
    else:
        for urls in harness.sites.__wrapped__(None):
            yield urls['export'] + ('/agents' if name == 'administrative-interface' else '')


def main():
    with ExitStack() as stack:
        urls = [stack.enter_context(serve(name)) for name in
                ('institutional-site','component-library','administrative-interface','data-application')]
        tmp = stack.enter_context(TemporaryDirectory(ignore_cleanup_errors=True))
        manager = BuilderManager(Path(tmp),'http://127.0.0.1:45678')
        manager.bundle = BUNDLE
        stack.callback(manager.close)
        ready = manager.start(1,'Homologação local')
        for url in urls:
            with urlopen(url,timeout=10) as response:
                assert response.status == 200
        if '--check' in sys.argv:
            print('OK - four sites and isolated Builder')
            return
        for url in [*urls, ready['url']]:
            webbrowser.open_new_tab(url)
        input('Use somente dados fictícios. O projeto de teste é temporário. Pressione Enter para encerrar. ')


if __name__ == '__main__':
    main()
