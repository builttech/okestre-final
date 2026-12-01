// Apply the intrinsic-size contract to the isolated Builder staging tree.
import fs from 'node:fs';
import path from 'node:path';
const root=process.argv[2];
if(!root)throw new Error('Builder staging path required');
function patch(file, transform){
 const full=path.join(root,'src',file);
 const original=fs.readFileSync(full,'utf8');
 const result=transform(original.replace(/\r\n/g,'\n'));
 if(result===original)throw new Error('No change: '+file);
 fs.writeFileSync(full,result,'utf8');
}
function replace(text,needle,value){
 if(text.split(needle).length!==2)throw new Error('Builder contract changed: '+needle.slice(0,120));
 return text.replace(needle,()=>value);
}
patch('editor/tools/SizeTool.tsx',s=>{
 const start=s.indexOf('  const isCodeComponentInstance =');
 const end=s.indexOf('  const widthUnitOptions',start);
 if(start<0||end<0)throw new Error('Dimensions options contract changed');
 s=s.slice(0,start)+s.slice(end);
 s=s.replaceAll('disableAutoForCode(UNIT_OPTIONS.map(o => o.value === \'px\' || o.value === \'auto\' ? o : { ...o, disabled: true }))','UNIT_OPTIONS.map(o => o.value === \'px\' || o.value === \'auto\' ? o : { ...o, disabled: true })');
 s=s.replaceAll('disableAutoForCode(UNIT_OPTIONS)','UNIT_OPTIONS');
 s=s.replaceAll("disableAutoForCode([...UNIT_OPTIONS, { value: 'fill', label: 'fill' }])","[...UNIT_OPTIONS, { value: 'fill', label: 'fill' }]");
 s=s.replaceAll(', disableAutoForCode','');
 if(s.includes('disableAutoForCode'))throw new Error('Unresolved Dimensions gate');
 for(const [axis,letter] of [['width','W'],['height','H']]){
  const start=s.indexOf(axis==='width'?'      // CODE COMPONENT instance: auto is not a legal state':'      // CODE COMPONENT instance: fixed-only');
  const end=s.indexOf('      // VECTOR SET:',start);
  if(start<0||end<0)throw new Error('Missing '+axis+' guard');
  s=s.slice(0,start)+`      // Code components use an explicit intrinsic CSS dimension, not a
      // design-master hug mutation (which bakes the master default size).
      if (selfNode?.isCodeComponent && !isVectorSetComponentFile(selfNode.componentFile)) {
        const unfill = exitFillFlexPatch(${axis}IsMainAxis, flexVal);
        onUpdateMultiple({ ${axis}: 'fit-content', aspectRatio: '', ...unfill });
        trace.action('size:code-component-auto', { nodeId, axis: '${axis}' });
        return;
      }
`+s.slice(end);
 }
 return s;
});
patch('canvas-sandbox/sandbox-code-host.ts',s=>{
 s=replace(s,"function hasUserDim(style: any, axis: 'width' | 'height'): boolean {","export function hasUserDim(style: any, axis: 'width' | 'height'): boolean {");
 s=replace(s,"  return v != null && v !== '';","  return v != null && v !== '' && !isIntrinsicCodeDimension(v);");
 const marker='// ─── In-iframe CDN component cache';
 const offset=s.indexOf(marker);
 if(offset<0)throw new Error('Sandbox dimensions contract changed');
 s=s.slice(0,offset)+`export function isIntrinsicCodeDimension(value: unknown): boolean {
  return typeof value === 'string' && ['auto','fit-content','min-content','max-content'].includes(value.trim());
}

// Keep each viewport's own intrinsic sizing mode; do not let a fixed base
// dimension be baked into a replica whose author selected Fit (or vice versa).
export function reconcileCodeDimensions(props: Record<string, any>, style: CSSStyleDeclaration): Record<string, any> {
  const next = { ...(props.style || {}) };
  let changed = false;
  for (const axis of ['width','height'] as const) {
    const actual = style[axis];
    if (actual && (isIntrinsicCodeDimension(actual) || isIntrinsicCodeDimension(next[axis])) && next[axis] !== actual) {
      next[axis] = actual;
      changed = true;
    }
  }
  return changed ? { ...props, style: next } : props;
}

`+s.slice(offset);
 s=replace(s,"const cProps = resolveVariantProps(props, vpEl?.getAttribute('data-viewport') ?? null, containerVpWidth);","const cProps = reconcileCodeDimensions(resolveVariantProps(props, vpEl?.getAttribute('data-viewport') ?? null, containerVpWidth), container.style);");
 s=replace(s,"const cProps = resolveVariantProps(props, variant, entry.vpWidth);","const cProps = reconcileCodeDimensions(resolveVariantProps(props, variant, entry.vpWidth), entry.container.style);");
 s=replace(s,"    entry.propsHash = propsHash;\n\n    entry.root.render","    entry.propsHash = propsHash;\n    entry.hasUserDims = { width: hasUserDim(coercedProps.style, 'width'), height: hasUserDim(coercedProps.style, 'height') };\n\n    entry.root.render");
 s=replace(s,"  if (entry.hasUserDims.width) liveStyle.width = \`\${w}px\`;".replaceAll('\\',''),"  if (entry.hasUserDims.width && !isIntrinsicCodeDimension(entry.container.style.width)) liveStyle.width = \`\${w}px\`;".replaceAll('\\',''));
 s=replace(s,"  if (entry.hasUserDims.height) liveStyle.height = \`\${h}px\`;".replaceAll('\\',''),"  if (entry.hasUserDims.height && !isIntrinsicCodeDimension(entry.container.style.height)) liveStyle.height = \`\${h}px\`;".replaceAll('\\',''));
 return s;
});
patch('canvas-sandbox/sandbox-code-host.test.ts',s=>s+`
describe('intrinsic code component dimensions', () => {
  it('does not freeze intrinsic axes to observed pixels', async () => {
    const { hasUserDim, reconcileCodeDimensions } = await import('./sandbox-code-host');
    for (const value of ['auto','fit-content','min-content','max-content','']) {
      expect(hasUserDim({width:value},'width')).toBe(false);
      expect(hasUserDim({height:value},'height')).toBe(false);
    }
    expect(hasUserDim({width:'207px'},'width')).toBe(true);
    expect(hasUserDim({height:'50%'},'height')).toBe(true);
    const el=document.createElement('div');
    el.style.width='fit-content'; el.style.height='36px';
    expect(reconcileCodeDimensions({style:{width:'207px',height:'fit-content'}},el.style).style)
      .toEqual({width:'fit-content',height:'36px'});
  });
  it('keeps fit dimensions on a mounted component after live prop updates', async () => {
    const { updateCodeComponentProps } = await import('./sandbox-code-host');
    const parent=document.createElement('div'); document.body.appendChild(parent);
    const el=makeContainer(parent,'fit-test');
    el.style.width='fit-content'; el.style.height='fit-content';
    mountCodeComponent(parent,'fit-test',CODE_COMPONENT_CODE,{kind:'a',style:{width:'fit-content',height:'fit-content'}},1440);
    await new Promise(r=>setTimeout(r,40));
    const inner=el.firstElementChild as HTMLElement;
    expect(inner.style.width).toBe('fit-content');
    expect(inner.style.height).toBe('fit-content');
    updateCodeComponentProps('fit-test',{kind:'b',style:{width:'fit-content',height:'fit-content'}},1440);
    await new Promise(r=>setTimeout(r,40));
    expect(inner.textContent).toBe('code-component-b');
    expect(inner.style.width).toBe('fit-content');
    expect(inner.style.height).toBe('fit-content');
    unmountCodeComponent('fit-test');parent.remove();
  });
});
`);
console.log('Intrinsic code component width/height enabled.');
