// Adapt only known bridge contracts; fail the build if upstream changes them.
export function addProjectContext(source) {
  const replace=(before,after)=>{if(!source.includes(before))throw Error('Builder project context contract changed: '+before.slice(0,70));source=source.replace(before,after);};
  source="import {createProjectReader,projectInstructions,projectToolRouter} from './project-reader.mjs';\nlet projectReader;let projectConfigured=false;\nexport function configureProjectReader(root,name){if(projectConfigured)throw Error('Project already bound');projectConfigured=true;projectReader=createProjectReader(root,name);}\n"+source;
  replace('export async function runTurn(body, res) {','export async function runTurn(body, res, createClient=(...args)=>new CodexClient(...args)) {');
  replace('client = new CodexClient(', 'client = createClient(');
  replace("const { tools } = await editorCall(editor, 'agent.manifest');",`const editorManifest = await editorCall(editor, 'agent.manifest');
    const {tools,callTool} = projectToolRouter(projectReader,editorManifest.tools,
      (name,input,runId)=>editorCall(editor,'agent.tool',{name,input,runId}));`);
  replace("callTool:(name,input,runId)=>editorCall(editor,'agent.tool',{name,input,runId})",'callTool');
  replace("const result = await editorCall(editor, 'agent.tool', { name: args.name, input, runId });",'const result = await callTool(args.name,input,runId);');
  const old=/baseInstructions: 'You are Vibe,[^\n]+',/;
  if(!old.test(source))throw Error('Builder instructions contract changed');
  source=source.replace(old,'baseInstructions: projectInstructions,');
  return source;
}
