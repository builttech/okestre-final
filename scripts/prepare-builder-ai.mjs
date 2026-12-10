import fs from 'node:fs';
import path from 'node:path';
import {adaptGateway} from './builder-gateway-adapter.mjs';
import {addProjectContext} from './builder-project-context.mjs';
const [stage,destination]=process.argv.slice(2);
const source=fs.readFileSync(path.join(stage,'scripts/codex-bridge.mjs'),'utf8');
const start=source.indexOf("import http from 'node:http';");
const helpers=source.indexOf('/** Report preflight recursion');
const server=source.indexOf('export function createBridgeServer()');
const routes=source.indexOf("      if (req.method === 'GET' && url.pathname === '/api/github/capabilities')");
const engines=source.indexOf("      if (req.method === 'GET' && url.pathname === '/api/agent/engines')");
if([start,helpers,server,routes,engines].some(n=>n<0))throw Error('Builder AI adapter requires review');
let adapted="import {runOpenAI} from './openai-agent.mjs';\n"+source.slice(start,helpers)+source.slice(server,routes)+source.slice(engines);
const ollamaStart=adapted.indexOf("    if (body.provider === 'ollama') {");
const codexStart=adapted.indexOf('    client = new CodexClient(',ollamaStart);
if(ollamaStart<0||codexStart<0)throw Error('Provider adapter requires review');
adapted=adapted.slice(0,ollamaStart)+adapted.slice(codexStart);
adapted=adapted.replace("['codex-cli', 'ollama', 'local-openai']","['codex-cli', 'openai']").replace("body.provider==='local-openai'","body.provider==='openai'").replace('await runLocalOpenAI(', 'await runOpenAI(').replace("const engines=['ollama','local-openai']", "const engines=['openai']");
adapted=adapted.replace('let cachedCodex;','const clients = new Set();\nexport function closeBridgeClients(){for(const client of clients)client.close();}\nlet cachedCodex;');
adapted=adapted.replace('this.pending = new Map(); this.next', 'clients.add(this); this.pending = new Map(); this.next');
adapted=adapted.replace('close() { this.fail(', 'close() { clients.delete(this); this.fail(');
// Match the native agent's isolated account and never fall back to an ambient API key.
const spawnAnchor="{ cwd: workdir, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }";
if(!adapted.includes(spawnAnchor))throw Error('Codex environment contract changed');
adapted=adapted.replace(spawnAnchor,"{ cwd: workdir, windowsHide: true, env: codexEnvironment(), stdio: ['pipe', 'pipe', 'pipe'] }");
adapted=adapted.replace('export class CodexClient {',`function codexEnvironment(){
 const env={...process.env};
 if(env.OKESTRE_CODEX_HOME){env.CODEX_HOME=env.OKESTRE_CODEX_HOME;for(const name of ['OPENAI_API_KEY','CODEX_API_KEY','CODEX_ACCESS_TOKEN'])delete env[name];}
 return env;
}
export class CodexClient {`);
const authAnchor="if (!auth.account) throw new Error('Codex is not signed in. Run codex login, then retry.');";
if(!adapted.includes(authAnchor))throw Error('Codex account contract changed');
adapted=adapted.replace(authAnchor,"if (!auth.account || (process.env.OKESTRE_CODEX_HOME && auth.account.type !== 'chatgpt')) throw new Error('Conecte sua conta ChatGPT em Configurações → IA → Conectar Codex no Okestre.');");
adapted=adaptGateway(addProjectContext(adapted));
for(const base of [path.join(stage,'scripts'),destination]) {
  fs.copyFileSync(path.resolve(import.meta.dirname,'../builder/project-reader.mjs'),path.join(base,'project-reader.mjs'));
  fs.writeFileSync(path.join(base,'okestre-codex-bridge.mjs'),adapted);
}
const official=path.resolve(import.meta.dirname,'../builder/openai-agent.mjs');
for(const base of [path.join(stage,'scripts'),destination]){
 fs.copyFileSync(official,path.join(base,'openai-agent.mjs'));
 fs.copyFileSync(path.resolve(import.meta.dirname,'../builder/gateway-client.mjs'),path.join(base,'gateway-client.mjs'));
}
