"""Stage 5: typed output, visibility and a shared delivery policy."""
from pathlib import Path
import json,shutil,sys

repo=Path(__file__).resolve().parents[1]
work=Path(sys.argv[1]).resolve()
if not work.is_relative_to(repo/'outputs') or work==repo/'outputs':
    raise ValueError('Invalid stage')
src=work/'src'
templates=repo/'builder/stage5'
project=src/'code/project'
for file in templates.glob('*.ts'):
    shutil.copyfile(file,project/file.name)
pkg=json.loads((templates/'runtime-lock.json').read_text())['packages']['']
(project/'delivery-versions.ts').write_text('export const versions='+json.dumps({**pkg['dependencies'],**pkg['devDependencies']})+';\n',encoding='utf8')

def patch(path,old,new):
    code=path.read_text(encoding='utf8')
    if code.count(old)!=1:raise ValueError(f'{path}: {old[:60]}')
    path.write_text(code.replace(old,new),encoding='utf8')

def section(path,start,end,new):
    code=path.read_text(encoding='utf8')
    a=code.index(start)
    b=code.index(end,a)
    path.write_text(code[:a]+new+code[b:],encoding='utf8')

interactive=project/'interactive-source.ts'
patch(interactive,'import {projectForms}',"import {visibilityProjection,visibilityRuntime} from './visibility';\nimport {projectForms}")
patch(interactive,'return projectLogicKeyboard(input);','return projectLogicKeyboard(visibilityRuntime(input));')
patch(interactive,"  let code=path.startsWith", "  input=visibilityProjection(input);\n  let code=path.startsWith")
legacy=project/'legacy-source-types.ts'
patch(legacy,'  const icon =',"""  const isTrigger=(p:any)=>p.findParent((a:any)=>a.isVariableDeclarator()&&t.isIdentifier(a.node.id,{name:'cleanupNativeTrigger'}));
  const icon =""")
patch(legacy,"      if (name === '__applyInstanceSize') {","""      if (isTrigger(p)) {
        const signature:Record<string,string[]>={
          contains:['Element | null','EventTarget | null'],inTrigger:['EventTarget | null'],
          inSurface:['EventTarget | null'],inside:['EventTarget | null'],
          onClick:['MouseEvent'],onOver:['MouseEvent'],onOut:['MouseEvent'],onKey:['KeyboardEvent']
        };
        if(Object.prototype.hasOwnProperty.call(signature,name))signature[name].forEach((typ,i)=>annotate(n.params[i],typ));
      }
      if (name === '__applyInstanceSize') {""")
patch(legacy,"      if (p.node.id.name === 'headers'", """      if(p.node.id.name==='timer'&&isTrigger(p))annotate(p.node.id,'ReturnType<typeof setTimeout> | undefined');
      if (p.node.id.name === 'headers'""")
export=project/'source-export.ts'
section(export,'  // Builder-generated code is runtime-correct','  // TypeScript errors must fail','')
header=src/'editor/header'
download=header/'export-project.ts'
patch(download,'import { buildSourceExport }',"import {approveDelivery} from '@/code/project/delivery';\nimport { buildSourceExport }")
patch(download,'  const built = await buildSourceExport(Object.fromEntries(main), { name, runtimeRange: runtimeRange() });','  const built = await approveDelivery(await buildSourceExport(Object.fromEntries(main), { name, runtimeRange: runtimeRange() }));')
section(download,'  if (built.failed.length > 0)',"  trace.action('export-project:local-success'",'')
patch(download,"      toast.error('Export failed — check console');","      toast.error(err instanceof Error?err.message:'Falha na exportação.');")
publish=header/'GitHubPublishModal.tsx'
patch(publish,'import { buildSourceExport }',"import {approveDelivery} from '@/code/project/delivery';\nimport { buildSourceExport }")
section(publish,'    // Automatic fallback',"    if(mode==='ai'", """    let validation:{ok:boolean;total:number;issues:PublishTypeIssue[];validationUnavailable?:boolean}=await request('quality',{files:makeFiles(sourceFiles)});
    if(validation.validationUnavailable)throw Error('Verificação TypeScript indisponível.');
""")
section(publish,"    if(!validation.ok&&mode!=='ignore')","    stage='preparando a revisão", """    if(!validation.ok||validation.validationUnavailable)throw Error('Corrija as pendências TypeScript antes de publicar.');
    sourceFiles=(await approveDelivery({...exported,files:sourceFiles})).files;
""")
section(publish,'      typescriptPreflight:effectiveSkip',"    setPlan(await request('prepare'", """      typescriptPreflight:'enabled'},null,2);
""")
section(publish,"      ignoreTypeErrors:mode===","    }));","""      ignoreTypeErrors:false,typeValidation:'check',acknowledgeSkippedTypecheck:false,
""")
code=publish.read_text(encoding='utf8')
code='\n'.join(line for line in code.split('\n') if not any(token in line for token in [
    "prepare('ignore')",'checked={validateTypeScript}', 'As três opções continuam','{(ignoreErrors||skippedValidation)&&<div']))
publish.write_text(code,encoding='utf8')

