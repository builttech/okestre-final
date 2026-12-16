"""Optional overlay evolution, applied after the frozen phase 6 adapters."""
import json,sys
from pathlib import Path
repo=Path(__file__).resolve().parents[1]
stage=Path(sys.argv[1]).resolve()
if stage==repo/'outputs' or not stage.is_relative_to(repo/'outputs'):
    raise ValueError('Invalid staging directory')
src=stage/'src'
base=repo/'builder/typing-overlay'
def read(p):
    return p.read_text(encoding='utf-8-sig')
def patch(path,old,new):
    p=src/path
    s=read(p)
    if s.count(old)!=1:raise ValueError((path,old))
    p.write_text(s.replace(old,new),encoding='utf8')
for name,dest in [('projection.ts','code/project/typing-projection.ts'),('controls.tsx','editor/tools/TypingControls.tsx'),('typing.test.ts','code/project/typing.test.ts')]:
    (src/dest).write_text(read(base/name),encoding='utf8')
(src/'code/project/typing-source.ts').write_text('export const typingSource='+json.dumps(read(base/'runtime.ts'))+';\n',encoding='utf8')
patch('shared/types.ts',"trigger: 'click' | 'hover' | 'event';","trigger: 'click' | 'hover' | 'event' | 'typing';\n  typing?: string;")
patch('code/project/interactive-source.ts','import {visibilityProjection',"import {projectTyping} from './typing-projection';\nimport {visibilityProjection")
patch('code/project/interactive-source.ts','input=visibilityProjection(input);','input=projectTyping(visibilityProjection(input));')
patch('code/generation/overlay-gen.ts',"  // EVENT trigger:","  if(triggerConfig.trigger==='typing')return '';\n  // EVENT trigger:")
ui='editor/tools/OverlayTool.tsx'
patch(ui,'const TRIGGER_OPTIONS = [',"""import {TypingControls,defaultTyping} from './TypingControls';
const TRIGGER_OPTIONS = [
  { value: 'typing', label: 'Ao digitar' },""")
patch(ui,"const label = triggerInfo.config.trigger === 'hover' ? 'Hover' : 'Click';","const label = triggerInfo.config.trigger === 'typing' ? 'Ao digitar' : triggerInfo.config.trigger === 'hover' ? 'Hover' : triggerInfo.config.trigger==='event'?'Event':'Click';")
patch(ui,"trigger: v as 'click' | 'hover', eventName: undefined","trigger: v as 'click' | 'hover' | 'typing', typing:v==='typing'?(triggerInfo.config.typing||defaultTyping):triggerInfo.config.typing,eventName: undefined")
patch(ui,'  return (\n    <div className="flex items-center justify-between w-full">\n      <ControlLabel label="Interaction"', '  return (<>\n    <div className="flex items-center justify-between w-full">\n      <ControlLabel label="Interaction"')
patch(ui,'<ToolSelect value={value} onChange={updateInteraction} options={options} />\n      </div>\n    </div>',"""<ToolSelect value={value} onChange={updateInteraction} options={options} />
      </div>
    </div>
    {triggerInfo&&value==='typing'&&<TypingControls key={overlayId} value={triggerInfo.config.typing} save={typing=>{
      expediteStableAtomSync();
      queueMutation({type:'updateOverlayTrigger',triggerId:overlayConfig.triggerId,config:{...triggerInfo.config,typing}});
      flushNow();
    }}/>}
    </>""")

patch('editor/PropertiesPanel.tsx', '''        {/* Also hidden on form controls — an input/select isn't an overlay
            trigger surface (the Input tool owns that panel real estate). */}
        {!isOverlayNode && !isCodeComponentInstance && !isViewportFrame && !isInputElement && <OverlayTool />}''',
'''        {!isOverlayNode && !isViewportFrame && !isMultiSelect && <OverlayTool />}''')
patch('code/oracle/checks/overlay-dialect.ts','if (!tr.tagHasSetter(setVar))', "if (tr.cfg.trigger !== 'typing' && !tr.tagHasSetter(setVar))")
patch(ui,'<ToolSelect value={value} onChange={updateInteraction}', '<ToolSelect ariaLabel="Interação do overlay" value={value} onChange={updateInteraction}')
patch(ui,'  const handleCreate = useCallback((type:', r'''  const textField=useNodesComputed(nodes=>{
    const node=nodes.get(nodeId);
    return node?.type==='textarea'||node?.type==='input'||/\/(InputText|PromptInput|PhoneInput|Textarea|TextArea)\.tsx$/.test(node?.componentFile||'');
  },[nodeId]);
  const handleCreate = useCallback((type:''')
patch(ui,"      trigger: 'click',","      trigger: textField ? 'typing' : 'click',\n      ...(textField ? {typing:defaultTyping} : {}),")
patch(ui,'[nodeId, isCanvasRooted, skipChooser, onCreated]','[nodeId, isCanvasRooted, skipChooser, onCreated, textField]')

patch('editor/PropertiesPanel.tsx', '''  // file is NOT a design component (no `variantConfig`/`@name`). Code components are
  // arbitrary user React: they don't reliably forward `data-overlay-trigger`/`{...rest}`
  // onto a DOM root, so an overlay attached here won't resolve. Hide the Overlay tool
  // for them (design-component instances keep it — they forward props to the root).''',
  '''  // file is NOT a design component (no `variantConfig`/`@name`).''')
