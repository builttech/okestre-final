import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { transform } from '@babel/standalone';
import { renderToStaticMarkup } from 'react-dom/server';
import { fireEvent, render, cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { configureStructuredVariable, editStructuredFields, unlinkStructuredVariable, scopeRepeaterVariants, readStructuredSchemas, readStaticData, newStructuredItem, moveStructuredItem, setStructuredInstanceProp, parseStructuredConditional } from './structured-variables';
import { setResponsiveBindingOverride, getResponsiveOverridesAtViewport } from '../components/instance-prop-overrides';
import { createTypedVariableInCode, setComponentPropDefaultInCode } from './variable-ops';
import { parseComponentInfoFromSource } from '../components/component-registry';
import { setPropTypeInCode } from '../components/prop-meta';
import StructuredVariableEditor from '@/editor/controls/StructuredVariableEditor';
import { parseJSXToNodes } from '../parsing/parser';
import { parseProjectFile } from '../parsing/project-parser';
import { InMemoryProjectFS } from '../project/project-fs';
import { resolveVariantProps } from '@/canvas-sandbox/sandbox-code-host';
import { setInstanceProp, parseInstanceProps } from '@/editor/tools/ComponentPropsTool/instance-props';

afterEach(cleanup);
const source = `export default function Card({ title = "Todos", count = 0, visible = true, color = "red" }) {
 return <section data-id="root"><nav data-id="nav"><button data-id="tab" style={{color}}>{title} {count}</button></nav><main data-id="body"><article data-id="panel" hidden={!visible}>{title}</article></main></section>;
}`;
function seed(kind: 'group' | 'repeater') {
  let code = createTypedVariableInCode(source, 'items', 'json', kind === 'group' ? '{}' : '[]');
  code = setPropTypeInCode(code, 'items', kind);
  return code;
}
function component(code: string): any {
  const js = transform(code.replace('export default ', ''), { presets: ['react', 'typescript'], filename: 'Card.tsx' }).code;
  return new Function('React', js.replace(/import\s*\{\s*useState as __okestreRepeatUseState\s*\}\s*from [\"']react[\"'];?/, 'const __okestreRepeatUseState = React.useState;') + ';return Card;')(React);
}
const fields = ['title', 'count', 'visible', 'color'];
describe('structured component variables', () => {
  it('reads only static data and rejects executable defaults', () => {
    expect(readStaticData("[{title:'A', count:-2, visible:false}]")).toEqual([{title:'A',count:-2,visible:false}]);
    expect(() => readStaticData('{a: globalThis.alert(1)}')).toThrow();
    expect(() => readStaticData('{...other}')).toThrow();
  });
  it('round-trips object and array defaults through the registry and mutation', () => {
    for (const kind of ['group', 'repeater'] as const) {
      const data = kind === 'group' ? {title:'A', count:2} : [{title:'A', count:2}];
      const code = setComponentPropDefaultInCode(seed(kind), 'items', JSON.stringify(data), 'json');
      expect(JSON.parse(parseComponentInfoFromSource('components/Card.tsx',code,'test')!.props.find(p => p.name === 'items')!.defaultValue!)).toEqual(data);
    }
  });
  it('groups all bindings while preserving independent instances and existing defaults', () => {
    const code = configureStructuredVariable(seed('group'), 'items', 'group', fields, []);
    const Card = component(code);
    expect(renderToStaticMarkup(<Card />)).toContain('Todos');
    const result = renderToStaticMarkup(<><Card items={{title:'First', count:1, visible:false,color:'blue'}} /><Card /></>);
    expect(result).toContain('First'); expect(result).toContain('Todos'); expect(result).toContain('color:blue');
    expect(readStructuredSchemas(code).items.fields.map(f=>f.name)).toEqual(fields);
  });
  it('repeats linked button and content templates with typed data, stable identity and zero items', () => {
    const code = configureStructuredVariable(seed('repeater'), 'items', 'repeater', fields, ['tab','panel']);
    const schema = readStructuredSchemas(code).items;
    const first = newStructuredItem(schema, {title:'First',count:2,visible:true,color:'red'});
    const second = newStructuredItem(schema, {title:'Second',count:0,visible:false,color:'blue'});
    const Card = component(code);
    const html = renderToStaticMarkup(<Card items={[first,second]} />);
    expect(html.match(/<button/g)).toHaveLength(2); expect(html.match(/<article/g)).toHaveLength(2);
    expect(html).toContain('hidden=""'); expect(html).toContain('Second');
    expect(renderToStaticMarkup(<Card items={[]} />)).not.toContain('<button');
    expect(renderToStaticMarkup(<Card />).match(/<button/g)).toHaveLength(1);
    const duplicate = newStructuredItem(schema, first);
    expect(duplicate.__itemKey).not.toBe(first.__itemKey); expect(duplicate.title).toBe(first.title);
    expect(moveStructuredItem([first, second],0,1)[1]).toBe(first);
  });
  it('rejects overlapping templates and root replacement atomically', () => {
    const code=seed('repeater');
    expect(() => configureStructuredVariable(code,'items','repeater',fields,['nav','tab'])).toThrow();
    expect(() => configureStructuredVariable(code,'items','repeater',fields,['root'])).toThrow();
    expect(() => configureStructuredVariable(code,'items','repeater',fields,['missing'])).toThrow();
  });
  it('preserves shadowed callback identifiers', () => {
    const original=seed('group').replace('{title} {count}', '{["local"].map(title => <b>{title}</b>)} {title} {count}');
    const code=configureStructuredVariable(original,'items','group',fields,[]);
    const Card=component(code);
    const html=renderToStaticMarkup(<Card items={{title:'Outer',count:3,color:'red',visible:true}} />);
    expect(html).toContain('<b>local</b>'); expect(html).toContain('Outer');
  });
  it('writes an array override to exactly the selected instance', () => {
    const page='<><Card data-id="one" /><Card data-id="two" /></>';
    const data=JSON.stringify([{title:'Only one',__itemKey:'a'}]);
    const updated=setInstanceProp(page,'one','Card','items',data,true);
    expect(readStaticData(parseInstanceProps(updated,'one','Card').get('items')!)).toEqual(JSON.parse(data));
    expect(parseInstanceProps(updated,'two','Card').has('items')).toBe(false);
  });
  it('offers add, duplicate, reorder and delete in the instance editor', () => {
    const code=configureStructuredVariable(seed('repeater'),'items','repeater',fields,['tab']);
    const schema=readStructuredSchemas(code).items;
    const onChange=vi.fn();
    const view=render(<StructuredVariableEditor schema={schema} value="[]" onChange={onChange} />);
    fireEvent.click(view.getByText('+ Adicionar item'));
    fireEvent.click(view.getByText('Duplicar'));
    let data=JSON.parse(onChange.mock.lastCall![0]); expect(data).toHaveLength(2);
    const key=data[0].__itemKey;
    fireEvent.click(view.getByLabelText('Mover item 1 para baixo'));
    data=JSON.parse(onChange.mock.lastCall![0]); expect(data[1].__itemKey).toBe(key);
    fireEvent.click(view.getAllByText('Excluir')[0]); fireEvent.click(view.getByText('Excluir'));
    expect(JSON.parse(onChange.mock.lastCall![0])).toEqual([]);
  });
  it('round-trips structured overrides in responsive viewports', () => {
    const items = [{title:'Mobile', __itemKey:'mobile'}];
    const code = setResponsiveBindingOverride('<Card data-id="one" />','one','Card',375,'items',{kind:'literal',value:items});
    expect(JSON.parse(getResponsiveOverridesAtViewport(code,'one','Card',375).get('items')!)).toEqual(items);
    expect(getResponsiveOverridesAtViewport(code,'one','Card',800).has('items')).toBe(false);
  });
  it('preserves base and other parent variant arrays on repeated edits', () => {
    let code = '<Card data-id="one" />';
    code=setStructuredInstanceProp(code,'one','items','[{"title":"Base"}]','default','[]');
    code=setStructuredInstanceProp(code,'one','items','[{"title":"Hover"}]','hover','[]');
    code=setStructuredInstanceProp(code,'one','items','[]','selected','[]');
    code=setStructuredInstanceProp(code,'one','items','[{"title":"Changed"}]','default','[]');
    const value=parseInstanceProps(code,'one','Card').get('items')!;
    const branches=parseStructuredConditional(value)!;
    expect(JSON.parse(branches.default)).toEqual([{title:'Changed'}]);
    expect(JSON.parse(branches.hover)).toEqual([{title:'Hover'}]);
    expect(JSON.parse(branches.selected)).toEqual([]);
  });
  it('renders structured master values in the visual parser and live instances in the canvas', () => {
    const code=configureStructuredVariable(seed('repeater'),'items','repeater',fields,['tab','panel']);
    const nodes=parseJSXToNodes(code,{items:JSON.stringify([{title:'One',count:1,color:'red',visible:true,__itemKey:'one'},{title:'Two',count:2,color:'blue',visible:true,__itemKey:'two'}])});
    expect(nodes.get('tab')?.textContent).toContain('One');
    expect(nodes.get('tab__repeat_two')?.textContent).toContain('Two');
    expect(nodes.get('tab__repeat_two')?.styles.color).toBe('blue');
    expect(parseJSXToNodes(code,{items:'[]'}).has('tab')).toBe(false);
    const fs=new InMemoryProjectFS(new Map());
    fs.writeFile('components/Card.tsx',code);
    fs.writeFile('app/page.tsx','import Card from "@/components/Card"; export default function Page(){return <Card data-id="one" items={[]} />;}');
    const instance=parseProjectFile('app/page.tsx',fs).get('one')!;
    expect(instance.isCodeComponent).toBe(true);
    expect(instance.componentJsonProps?.items).toBe('[]');
  });
  it('resolves parent-variant arrays as data in the live canvas without leaking metadata', () => {
    const props={__structuredProps:['items'],items:[],__variantProps:{items:{default:'[]',hover:'[{"title":"Hover"}]'}}};
    expect(resolveVariantProps(props,'hover').items).toEqual([{title:'Hover'}]);
    expect(resolveVariantProps(props,'default').items).toEqual([]);
    expect(resolveVariantProps(props,'hover')).not.toHaveProperty('__structuredProps');
  });
});


describe('structured lifecycle', () => {
  it('adds and removes group fields without destroying existing payloads', () => {
    const initial=configureStructuredVariable(seed('group'),'items','group',['title'],[]);
    const edited=editStructuredFields(initial,'items',['title','color']);
    const Card=component(edited);
    expect(renderToStaticMarkup(<Card items={{title:'Old'}}/>)).toContain('color:red');
    expect(renderToStaticMarkup(<Card items={{title:'Old',color:'blue'}}/>)).toContain('color:blue');
    const removed=editStructuredFields(edited,'items',['title']);
    expect(readStructuredSchemas(removed).items.fields.map(f=>f.name)).toEqual(['title']);
    expect(renderToStaticMarkup(React.createElement(component(removed),{items:{title:'Old',color:'blue'},color:'green'}))).toContain('color:green');
    const detached=unlinkStructuredVariable(removed,'items');
    expect(readStructuredSchemas(detached)).toEqual({});
    expect(renderToStaticMarkup(React.createElement(component(detached),{title:'Independent'}))).toContain('Independent');
  });
  it('edits an existing repeater without replacing rows or item keys', () => {
    let code=configureStructuredVariable(seed('repeater'),'items','repeater',['title'],['tab','panel']);
    const rows=[{title:'First',__itemKey:'a'},{title:'Second',__itemKey:'b'}];
    code=setComponentPropDefaultInCode(code,'items',JSON.stringify(rows),'json');
    code=editStructuredFields(code,'items',['title','count']);
    expect(readStructuredSchemas(code).items.fields.map(f=>f.name)).toEqual(['title','count']);
    expect(JSON.parse(parseComponentInfoFromSource('components/Card.tsx',code,'test')!.props.find(p=>p.name==='items')!.defaultValue!)).toEqual(rows);
    const Card=component(code);
    expect(renderToStaticMarkup(<Card items={[{...rows[0],count:9},rows[1]]}/>)).toContain('9');
    expect(renderToStaticMarkup(<Card items={[]}/>)).not.toContain('<button');
    code=unlinkStructuredVariable(code,'items');
    expect(readStructuredSchemas(code)).toEqual({});
    expect(renderToStaticMarkup(React.createElement(component(code),{title:'Standalone'})).match(/<button/g)).toHaveLength(1);
    expect(JSON.parse(parseComponentInfoFromSource('components/Card.tsx',code,'test')!.props.find(p=>p.name==='items')!.defaultValue!)).toEqual(rows);
  });
  it('keeps linked models in the same row state, not all rows or other instances', () => {
    const original=seed('repeater').replace('return <section','const [variant,setVariant] = React.useState("default"); return <section')
      .replace('<button data-id="tab"', '<button data-id="tab" aria-pressed={variant==="active"} onClick={()=>setVariant(variant==="active"?"default":"active")}')
      .replace('<article data-id="panel"', '<article data-id="panel" data-active={variant==="active"}');
    const code=configureStructuredVariable(original,'items','repeater',['title'],['tab','panel']);
    const Card=component(code);
    const rows=[{title:'A',__itemKey:'a'},{title:'B',__itemKey:'b'}];
    const v=render(<><Card items={rows}/><Card items={rows}/></>);
    const buttons=v.getAllByRole('button');
    fireEvent.click(buttons[0]);
    expect(buttons.map(b=>b.getAttribute('aria-pressed'))).toEqual(['true','false','false','false']);
    expect(Array.from(v.container.querySelectorAll('article')).map(n=>n.getAttribute('data-active'))).toEqual(['true','false','false','false']);
    v.rerender(<><Card items={[rows[1],rows[0]]}/><Card items={rows}/></>);
    expect(v.getAllByRole('button').map(b=>b.getAttribute('aria-pressed'))).toEqual(['false','true','false','false']);
    expect(scopeRepeaterVariants(code)).toBe(code);
    const detached=unlinkStructuredVariable(code,'items');
    expect(detached).not.toContain('__okestreRepeatUseState');
    expect(renderToStaticMarkup(React.createElement(component(detached)))).toContain('aria-pressed="false"');
  });
});


describe('structured values and per-item authored variants', () => {
  const authored = () => seed('repeater')
    .replace('export default function Card', 'const variantConfig=[{name:"tab",label:"Tab",isPrimary:true},{name:"tab-hover",label:"Hover",interactionType:"hover"},{name:"selected",label:"Selected"}];\nexport default function Card')
    .replace('title = "Todos"', 'initialVariant = "tab", title = "Todos"')
    .replace('return <section', 'const [variant,setVariant] = React.useState(initialVariant); const __okestreGo=(next:any)=>setVariant(next); return <section')
    .replace('<button data-id="tab"', '<button data-id="tab" data-state={variant} onMouseEnter={()=>__okestreGo("tab-hover",null,0)} onMouseLeave={()=>setVariant(initialVariant==="selected"?"selected":"tab")}')
    .replace('<article data-id="panel"', '<article data-id="panel" data-state={variant}');
  it('restores scalar bindings accidentally reintroduced by variant editing', () => {
    const configured=configureStructuredVariable(authored(),'items','repeater',['title','count'],['tab','panel']);
    const drift=configured.replace(/_repeatItem\d*\.title/g,'title');
    expect(drift).not.toBe(configured);
    const repaired=scopeRepeaterVariants(drift);
    const Card=component(repaired);
    const rows=[{title:'Aba 1',count:0,__itemKey:'a'},{title:'Aba 2',count:1,__itemKey:'b'}];
    const html=renderToStaticMarkup(<Card items={rows}/>);
    expect(html).toContain('Aba 1');expect(html).toContain('Aba 2');expect(html).not.toContain('Todos');
    expect(scopeRepeaterVariants(repaired)).toBe(repaired);
  });
  it('shows the authored variant per item and localizes generated edge handlers', () => {
    const configured=configureStructuredVariable(authored(),'items','repeater',['title','count'],['tab','panel']);
    const Card=component(configured);
    const rows=[{title:'Aba 1',count:0,__itemKey:'a'},{title:'Aba 2',count:1,__itemKey:'b',__variant:'selected'}];
    const v=render(<><Card items={rows}/><Card items={rows}/></>);
    const buttons=v.getAllByRole('button');
    const state=()=>buttons.map(b=>b.getAttribute('data-state'));
    expect(state()).toEqual(['tab','selected','tab','selected']);
    expect(buttons[0].textContent).toContain('Aba 1');
    fireEvent.mouseEnter(buttons[0]);
    expect(state()).toEqual(['tab-hover','selected','tab','selected']);
    expect(Array.from(v.container.querySelectorAll('article')).map(b=>b.getAttribute('data-state'))).toEqual(state());
    fireEvent.mouseLeave(buttons[0]);
    expect(state()).toEqual(['tab','selected','tab','selected']);
    const schema=readStructuredSchemas(configured).items;
    expect(schema.variants?.map(v=>v.name)).toEqual(['tab','tab-hover','selected']);
    const onChange=vi.fn();
    const editor=render(<StructuredVariableEditor schema={schema} value={JSON.stringify(rows)} onChange={onChange}/>);
    fireEvent.change(editor.getByLabelText('Variante inicial do item 1'),{target:{value:'selected'}});
    const updated=JSON.parse(onChange.mock.lastCall![0]);
    expect(updated[0]).toEqual({...rows[0],__variant:'selected'});
    expect(updated[1]).toEqual(rows[1]);
  });
  it('supports per-item initialVariant even before ordinary connections exist', () => {
    const original=seed('repeater').replace('title = "Todos"', 'initialVariant = "tab", title = "Todos"')
      .replace('<button data-id="tab"', '<button data-id="tab" data-state={initialVariant}');
    const code=configureStructuredVariable(original,'items','repeater',['title'],['tab']);
    const Card=component(code);
    const v=render(<Card items={[{title:'One',__itemKey:'1',__variant:'selected'},{title:'Two',__itemKey:'2'}]}/>);
    expect(v.getAllByRole('button').map(b=>b.getAttribute('data-state'))).toEqual(['selected','tab']);
  });
});


it('repairs group fields in variant content and removes duplicate scalar inspector controls',async()=>{
  const {structuredHiddenScalarProps}=await import('./structured-variables');
  const source=seed('group').replace('{title} {count}', '{title} {count}');
  const code=configureStructuredVariable(source,'items','group',['title'],[]);
  const drift=code.replaceAll('items.title','title');
  const repaired=scopeRepeaterVariants(drift);
  expect(renderToStaticMarkup(React.createElement(component(repaired),{items:{title:'Aba 1'}}))).toContain('Aba 1');
  expect(structuredHiddenScalarProps(drift).has('title')).toBe(true);
  const repeater=configureStructuredVariable(seed('repeater'),'items','repeater',['title'],['tab']);
  expect(structuredHiddenScalarProps(repeater).has('title')).toBe(false); // still used by the separate article
});

it('isolates real generated hover connections added after configuring a repeater',async()=>{
  const {generateConnectionCode}=await import('../variants/connection-config');
  const {syncImports}=await import('../mutation/mutation-queue');
  const ts=(await import('typescript')).default;
  const source=`import React from 'react';
import {motion} from 'motion/react';
const variantConfig=[{name:'tab',label:'Tab',x:0,y:0,isPrimary:true},{name:'tab-hover',label:'Hover',x:0,y:100,interactionType:'hover',parentVariant:'tab'}];
export default function Card({title='Item',initialVariant='tab',items=[]}:any){
 return <motion.div data-id="root" variants={{default:{}}} animate={initialVariant}><motion.div data-id="tab" data-state={initialVariant} variants={{default:{},tab:{},'tab-hover':{}}} animate={initialVariant}>{title}</motion.div></motion.div>;
}`;
  const configured=configureStructuredVariable(source,'items','repeater',['title'],['tab']);
  const generated=generateConnectionCode(configured,[
    {from:'tab',to:'tab-hover',trigger:'mouseEnter',sourceNode:'tab'},
    {from:'tab-hover',to:'tab',trigger:'mouseLeave',sourceNode:'tab'},
  ]);
  const normalized=syncImports(generated);
  const MotionDiv=({variants,animate,initial,onHoverStart,onHoverEnd,...props}:any)=><div {...props} onMouseEnter={onHoverStart} onMouseLeave={onHoverEnd}/>;
  const output=ts.transpileModule(normalized,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
  const exports:any={};
  new Function('require','exports',output)((id:string)=>{
    if(id==='react')return React;
    if(id==='motion/react'||id==='framer-motion')return {motion:{div:MotionDiv}};
    throw Error('Unexpected module: '+id);
  },exports);
  const Card=exports.default;
  const rows=[{title:'Aba 1',__itemKey:'a'},{title:'Aba 2',__itemKey:'b'}];
  const view=render(<Card items={rows}/>);
  const tabs=Array.from(view.container.querySelectorAll('[data-id="tab"]'));
  expect(tabs.map(el=>el.textContent)).toEqual(['Aba 1','Aba 2']);
  fireEvent.mouseEnter(tabs[0]);
  expect(tabs.map(el=>el.getAttribute('data-state'))).toEqual(['tab-hover','tab']);
  fireEvent.mouseLeave(tabs[0]);
  expect(tabs.map(el=>el.getAttribute('data-state'))).toEqual(['tab','tab']);
});
