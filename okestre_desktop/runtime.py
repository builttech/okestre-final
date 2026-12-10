"""Run the existing Okestre application on an authenticated loopback listener."""
import json
import os
import secrets
import socket
import threading
import time
from pathlib import Path

import uvicorn
from starlette.responses import HTMLResponse, JSONResponse, RedirectResponse
from starlette.concurrency import run_in_threadpool
from okestre_local.config import Config
from okestre_local.terminal import Terminal


class Runtime:
    def __init__(self, home, agent_home=None, *, port=0, integrated_agent=False):
        self.home=Path(home).resolve()
        self.home.mkdir(parents=True,exist_ok=True)
        self.sock=socket.socket()
        self.sock.bind(('127.0.0.1',port))
        self.port=self.sock.getsockname()[1]
        self.origin=f'http://127.0.0.1:{self.port}'
        self.secret=secrets.token_urlsafe(32)
        self.launched=False
        self.terminal=Terminal()
        self.lock=threading.RLock()
        os.environ['GITIDE_DATA_DIR']=str(self.home/'server')
        os.environ['GITIDE_PUBLIC_URL']=self.origin
        # Keep Codex login separate from the user's other CLI installations.
        os.environ['OKESTRE_CODEX_HOME']=str(self.home/'codex')
        (self.home/'codex').mkdir(parents=True,exist_ok=True)
        # Import only after the isolated data directory has been configured.
        from gitide_server import main as existing
        self.existing=existing
        self.app=existing.app
        from .api import DesktopAPI
        self.native=DesktopAPI(self.home,agent_home)
        from gitide_server.ai.codex_account import CodexAccount
        self.codex_account=CodexAccount()
        from .builder import BuilderManager
        self.builder=BuilderManager(self.home,self.origin)
        self._import_projects()
        self.local_engine = None
        if integrated_agent:
            from .local_engine import LocalEngine
            self.local_engine = LocalEngine(self.native._agent, self._workspace_catalog, desktop_home=self.home)
            from .shard_relay import execute_ops
            self.local_engine.ops_handler = lambda root_id, path, tool, arguments: execute_ops(
                self.existing, self.native._agent, root_id, path, tool, arguments,
                getattr(self.native, "_confirm_ops_infra", None))
        from .qa_bridge import QABridge
        self.qa_bridge=QABridge(self)
        root=Path(__file__).resolve().parent
        self.assets=json.loads((root/'ui'/'asset-map.json').read_text(encoding='utf-8'))

        @self.app.middleware('http')
        async def desktop(request, call_next):
            host=request.headers.get('host','')
            if host!=f'127.0.0.1:{self.port}':
                return JSONResponse({'detail':'desktop_origin_denied'},403)
            if request.url.path.startswith('/desktop/qa/'):
                return await self.qa_bridge.handle(request,call_next)
            if request.headers.get('origin',self.origin)!=self.origin:
                return JSONResponse({'detail':'desktop_origin_denied'},403)
            path=request.url.path
            if path=='/desktop-launch/'+self.secret and request.method=='GET' and not self.launched:
                self.launched=True
                with existing.SessionLocal() as db:
                    user=db.query(existing.User).filter_by(role='root',is_active=True).first()
                    cookie=existing.sign_session(user.id)
                response=RedirectResponse('/',303)
                response.set_cookie('gitide_session',cookie,httponly=True,samesite='strict')
                return response
            if not existing.get_current_user_from_request(request):
                if path in ('/desktop/action','/desktop/chatgpt-work'):
                    return JSONResponse({'detail':'desktop_session_required'},401)
                return await call_next(request)
            if path in ('/','/design-canvas') and request.method=='GET':
                name='index.html' if path=='/' else 'konva-designer.html'
                html=(Path(existing.STATIC_DIR)/name).read_text(encoding='utf-8')
                for url,local in self.assets.items(): html=html.replace(url,local)
                html=html.replace('</body>',f'<script>window.OKESTRE_DESKTOP_KEY={json.dumps(self.secret)};window.OKESTRE_INTEGRATED_ENGINE={json.dumps(self.local_engine is not None)};</script><link rel="stylesheet" href="/desktop/assets/connections.css"><script defer src="/desktop/assets/connections.js"></script><script src="/desktop/assets/full.js"></script><link rel="stylesheet" href="/desktop/assets/ai-account.css"><script defer src="/desktop/assets/ai-account.js"></script></body>')
                return HTMLResponse(html,headers={'Cache-Control':'no-store'})
            # Work subscriptions live on the paired Connect, not on loopback.
            if path=='/chatgpt-work' and request.method=='GET':
                from okestre_local.config import server_url
                try:
                    config=self.native._agent.load()
                    if not config.get('token') or not config.get('server'):
                        raise ValueError('Pareie o Okestre Local com o Connect antes de abrir o ChatGPT Work.')
                    target=server_url(config['server'])
                    if target==self.origin:
                        raise ValueError('Configure o endereço do Connect, não o servidor local do workspace.')
                    return RedirectResponse(target+'/connect-device?view=requests', status_code=303,
                                            headers={'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer'})
                except Exception:
                    return HTMLResponse('<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>ChatGPT Work — Okestre</title><body><h1>Connect indisponível</h1><p>Confira o pareamento e o endereço do servidor Connect no Okestre Local.</p><a href="/local-devices">Configurar conexão</a></body></html>', status_code=409,
                                        headers={'Cache-Control':'no-store'})
            if path=='/local-devices' and self.local_engine:
                return RedirectResponse('/?settings=connections',303,headers={'Cache-Control':'no-store'})
            if path=='/local-devices':
                html=(root/'ui'/'connection.html').read_text(encoding='utf-8').replace('__DESKTOP_KEY__',self.secret)
                return HTMLResponse(html,headers={'Cache-Control':'no-store'})
            if path=='/desktop/chatgpt-work' and request.method=='POST':
                if request.headers.get('x-desktop-key')!=self.secret:
                    return JSONResponse({'detail':'desktop_key_required'},403)
                try:
                    body=await request.body()
                    if len(body)>64000:raise ValueError('Solicitação muito grande.')
                    data=json.loads(body)
                    with existing.SessionLocal() as db:
                        project=db.get(existing.Project,int(data['project_id']))
                        if project is None or project.storage_kind=='device':
                            raise ValueError('Projeto indisponível.')
                        project_path, project_name=project.path, project.name
                    from .chatgpt_work import request_work, WorkConnectionError, authorize_project
                    try:
                        if data.get("action") == "authorize":
                            if set(data) != {"action", "project_id"}:
                                raise ValueError("Autorização inválida.")
                            if self.local_engine:
                                raise WorkConnectionError('settings_permission_required','Autorize o projeto em Configurações → Conexões e permissões. A autorização é persistente.')
                            output=await run_in_threadpool(authorize_project,self.native._agent,project_path,project_name,
                                                          getattr(self.native,"_confirm_work_share",None))
                        else:
                            if self.local_engine and data.get('action')=='status':
                                await run_in_threadpool(self.local_engine.reconcile)
                            output=await run_in_threadpool(request_work,self.native._agent.load(),project_path,data)
                    except WorkConnectionError as exc:
                        return JSONResponse({'detail':str(exc),'code':exc.code,'local_project_name':project_name},422,
                                            headers={'Cache-Control':'no-store'})
                    return JSONResponse(output,headers={'Cache-Control':'no-store'})
                except (ValueError,KeyError,TypeError,OSError) as exc:
                    return JSONResponse({'detail':str(exc)[:500]},422,headers={'Cache-Control':'no-store'})
            if path=='/desktop/action' and request.method=='POST':
                if request.headers.get('x-desktop-key')!=self.secret:
                    return JSONResponse({'detail':'desktop_key_required'},403)
                body=await request.body()
                if len(body)>10000:return JSONResponse({'detail':'request_too_large'},413)
                try:
                    data=json.loads(body)
                    name=data['action']
                    if name=='builder_start':
                        with existing.SessionLocal() as db:
                            project=db.get(existing.Project,int(data['project_id']))
                            if project is None or project.storage_kind=='device':raise ValueError('Projeto indisponível.')
                        actor = existing.get_current_user_from_request(request)
                        return JSONResponse(await run_in_threadpool(self.builder.start,project.id,project.name,project.path,
                                                                  knowledge_allowed=bool(actor and actor.role=='root')))
                    account_actions={'codex_status':'status','codex_limits':'limits','codex_connect':'connect','codex_cancel':'cancel','codex_reopen':'reopen','codex_disconnect':'disconnect'}
                    if name in account_actions:
                        return JSONResponse({'ok':True,'data':await run_in_threadpool(getattr(self.codex_account,account_actions[name]))})
                    if name=='qa_pair':return JSONResponse(self.qa_bridge.issue())
                    if name=='qa_revoke':return JSONResponse(self.qa_bridge.revoke())
                    if name.startswith('engine_'):
                        engine = self.local_engine
                        if engine is None: raise ValueError('Serviço integrado disponível no Desktop instalado.')
                        if name=='engine_state': output=await run_in_threadpool(engine.snapshot)
                        elif name=='engine_policy': output=await run_in_threadpool(engine.policy,data.get('mode'))
                        elif name=='engine_permission': output=await run_in_threadpool(engine.permission,int(data['project_id']),data.get('mode'))
                        elif name=='engine_pause': output=await run_in_threadpool(engine.pause,data.get('paused'))
                        elif name=='engine_pair': output=await run_in_threadpool(engine.pair,data['server'],data['code'])
                        elif name in ('engine_enroll_begin','engine_enroll_poll','engine_enroll_cancel','engine_enroll_reconnect'):
                            output=await run_in_threadpool(engine.enrollment_action,name.rsplit('_',1)[1],data.get('server'))
                        else: raise ValueError('unsupported_action')
                        return JSONResponse({'ok':True,'data':output})
                    if name in ('state','connection','choose_agent','open_agent','open_vm'):
                        return JSONResponse(await run_in_threadpool(getattr(self.native,name)))
                    if name in ('execute','poll','stop'):
                        return JSONResponse({'ok':True,'data':await run_in_threadpool(self._terminal,data)})
                    raise ValueError('unsupported_action')
                except Exception as exc:
                    return JSONResponse({'ok':False,'error':str(exc)},400)
            return await call_next(request)
        from fastapi.staticfiles import StaticFiles
        self.app.mount('/desktop/assets',StaticFiles(directory=root/'ui'),name='desktop-assets')
        self.server=uvicorn.Server(uvicorn.Config(self.app,host='127.0.0.1',port=self.port,log_config=None,access_log=False,ws_max_size=8388608))
        self.thread=threading.Thread(target=lambda:self.server.run(sockets=[self.sock]),daemon=True)

    def _import_projects(self):
        # Reuse known folders, not the relay's device-only records.
        existing=self.existing
        with existing.SessionLocal() as db:
            for item in self.native._projects():
                if not Path(item['path']).is_dir():continue
                if db.query(existing.Project).filter(existing.Project._path==item['path']).first():continue
                name=item['name'];index=2
                while db.query(existing.Project).filter_by(name=name).first():
                    name=f"{item['name']} ({index})";index+=1
                db.add(existing.Project(name=name,path=item['path'],storage_kind='server'))
            db.commit()

    def _workspace_catalog(self):
        with self.existing.SessionLocal() as db:
            return [{"id": p.id, "name": p.name, "path": p.path} for p in db.query(self.existing.Project).filter_by(storage_kind="server").all()]

    def _terminal(self,data):
        with self.lock:
            with self.existing.SessionLocal() as db:
                project=db.get(self.existing.Project,int(data['project_id']))
                if project is None or project.storage_kind=='device':raise ValueError('invalid_project')
                root=str(project.id)
                if data['action']=='stop':return self.terminal.stop(root,int(data['command_id']))
                command=data.get('command','')
                if not isinstance(command,str) or len(command)>8000:raise ValueError('invalid_command')
                return self.terminal.execute(root,project.path,command,data.get('command_id'))

    def start(self):
        self.thread.start()
        if self.local_engine: self.local_engine.start()
        for _ in range(200):
            if self.server.started:return self.origin+'/desktop-launch/'+self.secret
            if not self.thread.is_alive():break
            time.sleep(.05)
        raise RuntimeError('O servidor local não iniciou. Consulte startup-error.txt.')

    def close(self):
        if self.local_engine: self.local_engine.close()
        self.codex_account.close()
        self.builder.close()
        with self.lock:self.terminal.close()
        self.native._close()
        self.server.should_exit=True
        self.thread.join(5)
        self.sock.close()
