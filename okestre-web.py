"""Run the complete Okestre desktop workspace in the local browser."""
import argparse
import os
from pathlib import Path
import webbrowser

from okestre_local.config import Config


def main():
    parser = argparse.ArgumentParser(description='Okestre Web Local')
    parser.add_argument('--home', type=Path)
    parser.add_argument('--agent-home', type=Path)
    parser.add_argument('--port', type=int, default=8765)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('Porta inválida.')
    home = (args.home or Path(os.environ.get('LOCALAPPDATA', Path.home())) / 'OkestreDesktop').resolve()
    runtime = None
    lock = Config(home / 'instance').single_instance()
    try:
        lock.__enter__()
    except OSError:
        parser.exit(1, 'Perfil em uso. Feche o Okestre Desktop ou o servidor Web antes de iniciar.\n')
    try:
        from okestre_desktop.runtime import Runtime
        runtime = Runtime(home, args.agent_home, port=args.port, integrated_agent=True)

        def choose_agent():
            import tkinter as tk
            from tkinter import filedialog
            root = tk.Tk()
            try:
                root.withdraw()
                root.attributes('-topmost', True)
                filename = filedialog.askopenfilename(parent=root, title='Selecionar OkestreLocal.exe',
                    filetypes=[('Aplicativo Windows', '*.exe')])
                return [filename] if filename else []
            finally:
                root.destroy()

        runtime.native._choose_file = choose_agent
        launch_url = runtime.start()
        print(f'Okestre Web Local: {runtime.origin}/', flush=True)
        print(f'Perfil local: {home}. Ctrl+C encerra o servidor.', flush=True)
        if args.no_browser:
            print('Acesso inicial de uso único: ' + launch_url, flush=True)
        else:
            # Never print the bootstrap credential unless explicitly requested.
            if not webbrowser.open(launch_url):
                print('Não foi possível abrir o navegador. Reinicie com --no-browser.', flush=True)
        while runtime.thread.is_alive():
            runtime.thread.join(0.5)
    except KeyboardInterrupt:
        print('Encerrando Okestre Web Local...', flush=True)
    finally:
        try:
            if runtime:
                runtime.close()
        finally:
            lock.__exit__(None, None, None)


if __name__ == '__main__':
    main()
