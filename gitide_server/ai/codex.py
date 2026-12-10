"""Codex app-server adapter using the same validated Okestre tool contracts."""
import asyncio
import json
import os
from pathlib import Path
import shutil
import re
import tempfile
from collections import deque
from .tools import build_tools
from .consumption import ConsumptionBudget, BudgetExceeded, token_usage, rate_windows


def executable():
    override = os.getenv('CODEX_BIN')
    if override and Path(override).is_file(): return override
    found = shutil.which('codex.exe' if os.name == 'nt' else 'codex')
    if found: return found
    if os.name == 'nt':
        root = Path(os.getenv('LOCALAPPDATA', str(Path.home()/'AppData/Local'))) / 'OpenAI/Codex/bin'
        candidates = list(root.glob('*/codex.exe'))
        npm = Path(os.getenv('APPDATA', str(Path.home()/'AppData/Roaming'))) / 'npm/node_modules/@openai/codex'
        candidates.extend(npm.glob('vendor/*/codex/codex.exe'))
        candidates.extend(npm.glob('node_modules/@openai/codex-win32-*/vendor/*/codex/codex.exe'))
        if candidates: return str(max(candidates, key=lambda p:p.stat().st_mtime))
    raise ValueError('Codex CLI não encontrado. Abra Configurações → IA → Conectar Codex.')


def codex_environment():
    env = os.environ.copy()
    home = env.get('OKESTRE_CODEX_HOME')
    if home:
        env['CODEX_HOME'] = home
        for key in ('OPENAI_API_KEY', 'CODEX_API_KEY', 'CODEX_ACCESS_TOKEN'):
            env.pop(key, None)
    return env


def codex_args():
    env = codex_environment()
    config_path = Path(env.get('CODEX_HOME', str(Path.home()/'.codex'))) / 'config.toml'
    overrides = []
    if config_path.is_file():
        for name in re.findall(r'^\[mcp_servers\.([\w-]+)\]\s*$', config_path.read_text('utf-8'), re.M):
            overrides.extend(['-c', f'mcp_servers.{name}.enabled=false'])
    return ['app-server', '--stdio', '-c', 'features.apps=false', *overrides]


async def stream_codex(config, prompt, history, instructions, dispatch):
    from .runtime import public_value
    from .execution_policy import InactivityDeadline
    process = None
    budget = ConsumptionBudget()
    budget.observed_tokens = config.get('observed_tokens', budget.observed_tokens)
    budget.max_calls = config.get('max_tool_calls', budget.max_calls)
    budget.timeout_seconds = float(config.get('timeout_seconds', budget.timeout_seconds))
    # Keep independent context and observed-token safeguards; permit more
    # small successful operations with the context-specific execution policy.
    if 'idle_seconds' in config:
        budget.total_result_chars = 192000
        budget.detect_repeats = False  # Gateway checks identical calls AND results.
    deadline = InactivityDeadline(budget.timeout_seconds, config.get('idle_seconds'))
    usage = None
    limits = {}
    pending = deque()
    def event(kind, **values):
        return 'data: '+json.dumps(public_value({'type':kind, **values}),ensure_ascii=False)+'\n\n'
    try:
        transcript, context = budget.context(prompt, history)
        context['instruction_chars'] = len(instructions)
        async def bounded_dispatch(name, args):
            return await dispatch(name, budget.tool_arguments(name, args))
        tools = {tool.name:tool for tool in build_tools(config.get('enabled_tools',[]),bounded_dispatch)}
        yield event('consumption', context=context, budget=budget.snapshot(), usage=None)
        process = await asyncio.create_subprocess_exec(executable(), *codex_args(),
            env=codex_environment(), stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
            cwd=tempfile.gettempdir(), **({'creationflags':0x08000000} if os.name=='nt' else {}))
        seq = 0
        async def send(data):
            process.stdin.write((json.dumps(data)+'\n').encode()); await process.stdin.drain()
        async def read_wire():
            while True:
                line = await process.stdout.readline()
                if not line: raise ValueError('O processo Codex encerrou.')
                try: return json.loads(line)
                except ValueError: continue
        async def request(method, params):
            nonlocal seq
            seq += 1
            await send({'id':seq,'method':method,'params':params})
            while True:
                msg = await read_wire()
                if msg.get('id')==seq and 'method' not in msg:
                    if "error" in msg:
                        from .provider_diagnostics import codex_error
                        raise codex_error(msg["error"])
                    deadline.touch()
                    return msg.get('result',{})
                if 'id' in msg and 'method' in msg:
                    await send({'id':msg['id'],'error':{'code':-32601,'message':'Only configured Okestre tools are allowed'}})
                elif 'method' in msg:
                    pending.append(msg)
        async with deadline:
            await request('initialize',{'clientInfo':{'name':'okestre','version':'1.0.0'},'capabilities':{'experimentalApi':True}})
            await send({'method':'initialized','params':{}})
            auth = await request('account/read',{'refreshToken':False})
            if not auth.get('account'): raise ValueError('Codex não conectado. Abra Configurações → IA → Conectar Codex.')
            if os.getenv('OKESTRE_CODEX_HOME') and auth['account'].get('type') != 'chatgpt':
                raise ValueError('Conecte uma conta ChatGPT nas configurações. Para cobrança por chave, selecione OpenAI API.')
            try:
                limits = rate_windows(await request('account/rateLimits/read', {}))
                yield event('consumption', rate_limits=limits, budget=budget.snapshot())
            except ValueError:
                pass  # Older CLI/account types may not expose subscription windows.
            started = await request('thread/start',{'ephemeral':True,'cwd':tempfile.gettempdir(),'sandbox':'read-only','approvalPolicy':'never',
                'baseInstructions':instructions+' Use exclusivamente as ferramentas Okestre fornecidas; não use shell nem conectores externos. '
                    'Economize contexto: localize os arquivos relevantes antes de ler; solicite faixas de até 200 linhas. '
                    'Leia somente trechos necessários. Resultados podem estar truncados e nunca representam um arquivo completo. '
                    f'Faça alterações pontuais e testes focados. Não repita chamadas idênticas. Há no máximo {budget.max_calls} chamadas de ferramentas por execução.',
                'dynamicTools':[{'name':t.name,'description':t.description,'inputSchema':t.params_json_schema} for t in tools.values()]})
            await request('turn/start',{'threadId':started['thread']['id'],'input':[{'type':'text','text':transcript}]+[{'type':'image','url':image} for image in config.get('input_images',[])]})
            yield event('start',engine='codex-cli')
            output=''
            while True:
                msg=pending.popleft() if pending else await read_wire(); method=msg.get('method'); params=msg.get('params',{})
                if method=='item/tool/call' and 'id' in msg:
                    if usage and usage.get('totalTokens',0) >= budget.observed_tokens:
                        raise BudgetExceeded(f'Limite de tokens observados atingido ({budget.observed_tokens:,}). Ajuste em Configurações → IA → Limites de execução.'.replace(',', '.'))
                    name=params.get('tool'); args=params.get('arguments',{})
                    yield event('tool_call',tool=name,args=args)
                    try:
                        deadline.touch()
                        budget.before_tool(name, args)
                        yield event('consumption', budget=budget.snapshot())
                        if name not in tools: raise ValueError('Ferramenta desabilitada.')
                        result=await tools[name].on_invoke_tool(None,json.dumps(args))
                        deadline.touch()
                        result=budget.result(public_value(result))
                        await send({'id':msg['id'],'result':{'success':True,'contentItems':[{'type':'inputText','text':str(result)}]}})
                        yield event('tool_result',tool=name,result=result)
                        yield event('consumption', budget=budget.snapshot())
                    except BudgetExceeded:
                        raise
                    except Exception as error:
                        result=budget.result(public_value(str(error)))
                        await send({'id':msg['id'],'result':{'success':False,'contentItems':[{'type':'inputText','text':result}]}})
                        yield event('tool_result',tool=name,result={'error':result})
                        yield event('consumption', budget=budget.snapshot())
                elif 'id' in msg and method:
                    await send({'id':msg['id'],'error':{'code':-32601,'message':'Use only configured Okestre tools'}})
                elif method=='item/agentMessage/delta':
                    if params.get('delta'):
                        deadline.touch()
                        output+=params['delta']
                elif method in ('item/reasoning/textDelta','item/reasoning/summaryTextDelta'):
                    if params.get('delta'): deadline.touch()
                elif method=='thread/tokenUsage/updated':
                    usage = token_usage(params)
                    yield event('consumption', usage=usage, budget=budget.snapshot())
                    if usage and usage.get('totalTokens',0) >= budget.observed_tokens and not output:
                        raise BudgetExceeded(f'Limite de tokens observados atingido ({budget.observed_tokens:,}). Ajuste em Configurações → IA → Limites de execução.'.replace(',', '.'))
                elif method=='account/rateLimits/updated':
                    limits.update(rate_windows(params))
                    yield event('consumption', rate_limits=limits)
                elif method=='turn/completed':
                    turn = params.get("turn", {})
                    if turn.get("status") != "completed":
                        from .provider_diagnostics import codex_error
                        if turn.get("status") in ("interrupted", "cancelled"):
                            from .gateway import GatewayError
                            raise GatewayError("cancelled", "Execução Codex interrompida.")
                        raise codex_error(turn.get("error") or turn)
                    yield event('final',content=output); break
                elif method=='error' and not params.get('willRetry'):
                    from .provider_diagnostics import codex_error
                    raise codex_error(params.get("error") or params)
    except asyncio.CancelledError: raise
    except BudgetExceeded as error:
        yield event('consumption', budget=budget.snapshot())
        yield event('error',content=str(error)+' As alterações já realizadas foram mantidas. Revise o resultado e envie uma nova mensagem para continuar.',code='consumption_limit')
    except TimeoutError:
        yield event('error',content=('Execução interrompida por inatividade.' if deadline.code()=='idle_timeout' else 'Teto de segurança da execução atingido.')+' Uma ferramenta já iniciada pode ainda terminar. Confira o resultado antes de continuar.',code=deadline.code())
    except Exception as error:
        from .gateway import GatewayError
        if isinstance(error, GatewayError):
            yield event("error", content=str(error), code=error.code)
        elif isinstance(error, ValueError):
            yield event("error", content=str(error), code="codex_configuration")
        else:
            yield event("error", content="Não foi possível iniciar ou executar o Codex CLI. Verifique a instalação e a conexão.", code="codex_runtime")
    finally:
        if process and process.returncode is None:
            process.terminate()
            try: await asyncio.wait_for(process.wait(),5)
            except asyncio.TimeoutError: process.kill(); await process.wait()
