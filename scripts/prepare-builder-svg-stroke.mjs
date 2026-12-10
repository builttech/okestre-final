import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
function edit(rel,transform){
 const file=path.join(root,rel);const source=fs.readFileSync(file,'utf8').replaceAll('\r\n','\n');
 fs.writeFileSync(file,transform(source));
}
function replace(s,a,b){if(s.split(a).length!==2)throw Error('SVG stroke contract changed: '+a.slice(0,120));return s.replace(a,()=>b);}
edit('src/editor/tools/SvgShapeTool.tsx',s=>{
 s=replace(s,'// ─── Helpers ───────────────────────────────────────────────────────────────',`// ─── Helpers ───────────────────────────────────────────────────────────────
const STROKE_WIDTH_MAX=100;
const STROKE_WIDTH_STEP=0.1;
function normalizeStrokeWidth(raw: string|number): string|null {
  const value=String(raw).trim().replace(',','.').replace(/px$/i,'');
  if (!/^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/.test(value)) return null;
  const n=Number(value);
  if(!Number.isFinite(n))return null;
  return String(Math.round(Math.min(STROKE_WIDTH_MAX,Math.max(0,n))*1000)/1000);
}`);
 s=replace(s,'  }, [nodeId, childIndex]);','  }, [nodeId, childIndex, vpId, isInShapeEdit]);');
 s=replace(s,'...tileOverrides, ...pendingOverrides };','...tileOverrides, ...(isInShapeEdit ? pendingOverrides : {}) };');
 s=replace(s,"  const strokeWidth = attrs['stroke-width'] ?? attrs.strokeWidth ??\n    (stroke && stroke !== 'none' ? '1' : '0');",`  const strokeWidth = String(attrs['stroke-width'] ?? attrs.strokeWidth ??
    (stroke && stroke !== 'none' ? '1' : '0'));
  const widthNumber = Number.parseFloat(strokeWidth) || 0;
  const setWidth = (value:string|number,live=false) => {
    const normalized=normalizeStrokeWidth(value);
    if(normalized===null)return;
    if(live)updateAttrLive('stroke-width',normalized);
    else updateAttr('stroke-width',normalized);
  };`);
 s=replace(s,'in user-space units, so we parse/format as a plain int.','in user-space units; support fractional strokes and consistent bounds.');
 s=replace(s,`                  value={strokeWidth}
                  onChange={v => updateAttr('stroke-width', v)}
                  onChangeLive={v => updateAttrLive('stroke-width', v)}
                  onCommit={v => updateAttr('stroke-width', v)}
                  step={1}
                />
                <ToolPlusMinus
                  value={Number.parseFloat(strokeWidth) || 0}
                  onChange={(v) => updateAttr('stroke-width', String(Math.max(0, v)))}
                  min={0}
                  max={100}`,`                  value={strokeWidth}
                  ariaLabel="Stroke width"
                  onChange={v => setWidth(v)}
                  onChangeLive={v => setWidth(v,true)}
                  onCommit={v => setWidth(v)}
                  min={0}
                  max={STROKE_WIDTH_MAX}
                  step={STROKE_WIDTH_STEP}
                />
                <ToolPlusMinus
                  value={widthNumber}
                  onChange={v => setWidth(v)}
                  min={0}
                  max={STROKE_WIDTH_MAX}
                  step={STROKE_WIDTH_STEP}`);
 return s;
});
// The iframe used to discard paint-only edits because activeEditDirty was
// set only by geometric edits. Compare the actual SVG on commit, even when
// no anchor was moved.
edit('src/canvas-sandbox/shape-edit-host.ts',s=>replace(s,'  if (!activeEditDirty) {','  if (!activeEditDirty && svgElementToMarkup(activeSvg) === initialMarkupRef) {'));
console.log('Okestre: precise SVG stroke width prepared');
