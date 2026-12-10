import fs from 'node:fs';
import path from 'node:path';
const workspace=fs.realpathSync(path.join(import.meta.dirname,'..'));
const root=fs.realpathSync(process.argv[2]);
if(!root.startsWith(path.join(workspace,'outputs','builder-source-')))throw Error('Invalid staging directory');
function edit(rel, transform){
  const file=path.join(root,rel);
  const source=fs.readFileSync(file,'utf8');
  const updated=transform(source);
  fs.writeFileSync(file,updated);
}
function replace(source, needle, value){
  if(source.split(needle).length!==2)throw Error('Segment cut contract changed: '+needle.slice(0,100));
  return source.replace(needle,()=>value);
}
const base='src/svg-editor/core/';
edit(base+'PathModel.ts',s=>replace(s,'  // ── Anchor mutation',`  /** Exact drawable edges of a single contour, including an implicit closing line. */
  private cutEdges(): { start: Point; command: SVGCommand }[] {
    const [first, ...rest] = this.commands;
    if (!first || first.type !== SVGPathData.MOVE_TO) return [];
    const edges: { start: Point; command: SVGCommand }[] = [];
    let start = { x: first.x, y: first.y };
    for (const cmd of rest) {
      if (cmd.type === SVGPathData.CLOSE_PATH) {
        if (Math.hypot(start.x-first.x,start.y-first.y)>1e-8) {
          edges.push({start,command:{type:SVGPathData.LINE_TO,relative:false,x:first.x,y:first.y}});
        }
        if (cmd !== rest[rest.length-1]) return [];
      } else {
        if (![SVGPathData.LINE_TO,SVGPathData.CURVE_TO,SVGPathData.QUAD_TO].includes(cmd.type)) return [];
        edges.push({start,command:cmd});
        start = {x:cmd.x,y:cmd.y};
      }
    }
    return edges;
  }

  /** Only closed contours and open end segments can be cut without creating subpaths. */
  removableSegments(): { index: number; d: string }[] {
    const edges = this.cutEdges();
    if (edges.length < 2) return [];
    return edges.flatMap(({start,command},index) =>
      this.closed || index===0 || index===edges.length-1
        ? [{index,d:encodeSVGPath([{type:SVGPathData.MOVE_TO,relative:false,...start},command])}]
        : []);
  }

  /** Open a closed contour at one edge, or trim an open endpoint; keep every other command unchanged. */
  removeSegment(index: number): boolean {
    if (!this.removableSegments().some(edge=>edge.index===index)) return false;
    const edges = this.cutEdges();
    const remaining = this.closed
      ? [...edges.slice(index+1), ...edges.slice(0,index)]
      : edges.filter((_,i)=>i!==index);
    this.handleModes = [];
    this.parse(encodeSVGPath([
      {type:SVGPathData.MOVE_TO,relative:false,...remaining[0].start},
      ...remaining.map(edge=>edge.command),
    ]));
    return true;
  }

  // ── Anchor mutation`));
edit(base+'SvgPathEditor.ts',s=>{
  s=replace(s,'  private hoveredSegment:','  private selectedCut: { shapeIndex: number; index: number; d: string } | null = null;\n  private hoveredSegment:');
  s=replace(s,'  reload(): void {','  reload(): void {\n    this.selectedCut = null;\n    this.hoveredSegment = null;');
  s=replace(s,'  setTool(tool: EditorTool): void {','  setTool(tool: EditorTool): void {\n    this.selectedCut = null;');
  s=replace(s,'  private _handlePointerDown(e: PointerEvent): void {',`  /** Ctrl/Cmd-click selects a stroke segment, without adding or deleting anchors. */
  private selectCutSegment(e: PointerEvent): void {
    this.selectedCut = null;
    this.hoveredSegment = null;
    this._segmentHoverView = null;
    this._emitSegmentHover();
    const matrix = this.adapter.getScreenCTM?.();
    const rect = this.adapter.getSvgRect(), vb = this.adapter.getViewBox();
    const project = (p: Point): Point => matrix
      ? {x:matrix.a*p.x+matrix.c*p.y+matrix.e,y:matrix.b*p.x+matrix.d*p.y+matrix.f}
      : {x:rect.left+(p.x-vb.x)*rect.width/vb.width,y:rect.top+(p.y-vb.y)*rect.height/vb.height};
    const scale = matrix ? Math.max(Math.hypot(matrix.a,matrix.b),Math.hypot(matrix.c,matrix.d))
      : Math.max(rect.width/vb.width,rect.height/vb.height);
    let best = 9;
    const cursor = {x:e.clientX,y:e.clientY};
    for (const [shapeIndex, shape] of this.doc.shapes.entries()) {
      if (!shape.visible) continue;
      for (const edge of shape.path.removableSegments()) {
        const probe = document.createElementNS('http://www.w3.org/2000/svg','path');
        probe.setAttribute('d',edge.d);
        const length = probe.getTotalLength();
        if (!(length>0)) continue;
        const count = Math.max(8,Math.min(1024,Math.ceil(length*scale/3)));
        let prev = project(probe.getPointAtLength(0));
        for (let i=1;i<=count;i++) {
          const next = project(probe.getPointAtLength(length*i/count));
          const dx=next.x-prev.x,dy=next.y-prev.y;
          const t=Math.max(0,Math.min(1,((cursor.x-prev.x)*dx+(cursor.y-prev.y)*dy)/(dx*dx+dy*dy||1)));
          const distance=Math.hypot(cursor.x-prev.x-t*dx,cursor.y-prev.y-t*dy);
          if (distance<best) {best=distance;this.selectedCut={shapeIndex,...edge};}
          prev=next;
        }
      }
    }
    this.selection=emptySelection();
    this._emitSelection();
    this.render();
  }

  private _handlePointerDown(e: PointerEvent): void {
    if (this._tool==='select' && (e.ctrlKey||e.metaKey) && !e.altKey && e.button===0) {
      this.selectCutSegment(e);
      e.preventDefault();
      return;
    }
    this.selectedCut = null;`);
  s=replace(s,"    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection.anchorRefs.length > 0) {",`    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selectedCut) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const selected=this.selectedCut;
      this.selectedCut=null;
      this.hoveredSegment=null;
      if(this.doc.getShape(selected.shapeIndex)?.path.removeSegment(selected.index)) {
        this.selection=emptySelection();
        this._onModelChange();
        this._emitSelection();
      } else this.render();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection.anchorRefs.length > 0) {`);
  s=replace(s,"    if (this.hoveredSegment && this._tool === 'select' && !this.config.hostRendersHandles) {",`    if (this.selectedCut && this._tool === 'select') {
      html += \`<path data-okestre-selected-segment="true" d="\${this.selectedCut.d}" fill="none" stroke="#2680EB" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linecap="round" pointer-events="none"><title>Delete / Backspace</title></path>\`;
    }
    if (!this.selectedCut && this.hoveredSegment && this._tool === 'select' && !this.config.hostRendersHandles) {`);
  s=replace(s,'    this.overlayEl.innerHTML = html;',`    this.overlayEl.innerHTML = html;
    this.overlayEl.setAttribute('aria-label','Ctrl/Cmd + clique no traço para selecionar; Delete para remover o segmento');`);
  return s;
});
console.log('Okestre: segment cut prepared');
