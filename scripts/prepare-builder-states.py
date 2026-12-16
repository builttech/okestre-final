"""Extend the staged editor and both React projections without changing upstream."""
from pathlib import Path
import sys,json
src=Path(sys.argv[1])/'src'
assets=Path(__file__).resolve().parents[1]/'builder/states'
def read(path):
    return path.read_text(encoding='utf-8-sig')
def patch(path,changes,prefix=''):
    file=src/path
    code=read(file)
    for old,new in changes:
        if old not in code:
            raise ValueError(f'{path} missing {old}')
        code=code.replace(old,new)
    file.write_text(prefix+code,encoding='utf8')
for name,path in [('options','variants/state-options'),('projection','project/state-projection'),('states.test','project/states.test')]:
    (src/'code'/f'{path}.ts').write_text(read(assets/f'{name}.ts'),encoding='utf8')
(src/'code/project/state-source.ts').write_text('export const runtime='+json.dumps(read(assets/'runtime.ts'))+';',encoding='utf8')
union=("'hover' | 'pressed' | 'active' | 'focus' | 'disabled'","import('@/code/variants/state-options').InteractionType")
patch('code/variants/variant-config.ts',[union])
patch('code/components/component-spec/types.ts',[union])
ui='canvas/ui/AddVariantUI.tsx'
menu=next(line for line in read(src/ui).splitlines() if 'const availableStates=' in line)
patch(ui,[union,(menu,'  const availableStates=stateOptions(variantConfigs,effectiveSourceVariant);'),
 ('window.innerWidth-160','window.innerWidth-235'),
 ('window.innerHeight-availableStates.length*32-16','window.innerHeight-Math.min(460,availableStates.length*32)-16'),
 ('minWidth: 140,',"minWidth: 210, overflowY:'auto', maxHeight:'min(460px, calc(100vh - 16px))',"),
 ("whiteSpace: 'nowrap',","whiteSpace: 'nowrap', flexShrink:0,")],"import {stateOptions} from '@/code/variants/state-options';\n")
patch('code/variants/variant-ops.ts',[union,('type.charAt(0).toUpperCase()+type.slice(1)','formatState(type)'),
 ("if(type==='focus'||type==='active'||type==='disabled'){","""if(!['hover','pressed','active','focus','disabled'].includes(type)){
      modifyProjectFile(filePath,code=>applyInteractionSemantics(code,['focus-visible','focus-within','selected','checked','expanded'].includes(type)));
      return parseVariantConfig(projectFS.readFile(filePath)||'');
    }
    if(type==='focus'||type==='active'||type==='disabled'){""")],"import {stateLabel as formatState} from './state-options';\n")
patch('code/project/interactive-source.ts',[('export function projectInteractiveSource(path:string, input:string):string {',"""export function projectInteractiveSource(path:string,input:string):string {
  const code=projectLegacyInteractions(path,input);
  return path.startsWith('components/')?projectVisualStates(code):code;
}
function projectLegacyInteractions(path:string, input:string):string {""")],"import {projectVisualStates} from './state-projection';\n")
