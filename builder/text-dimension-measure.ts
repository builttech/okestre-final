/** The Dimensions panel reports the same border box selected by the canvas.
 * Computed CSS width/height exclude padding and borders for content-box nodes.
 * Offset sizes are already logical border-box pixels (independent of zoom).
 */
export function logicalBorderBoxSize(css:Record<string,string>):{width:number;height:number}{
 const number=(name:string)=>Number.parseFloat(css[name])||0;
 const dimension=(axis:'width'|'height')=>{
  const raw=css[axis];const value=Number.parseFloat(raw);
  if(!Number.isFinite(value))return number(axis==='width'?'__offsetWidth':'__offsetHeight');
  if(css.boxSizing!=='content-box')return value;
  const sides=axis==='width'?['Left','Right']:['Top','Bottom'];
  return value+sides.reduce((sum,side)=>sum+number('padding'+side)+number('border'+side+'Width'),0);
 };
 return {width:dimension('width'),height:dimension('height')};
}
