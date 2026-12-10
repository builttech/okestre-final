/** Keep the complete overlay chooser inside the viewport, including on short windows. */
export function overlayMenuLayout(anchor:{left:number;right:number;top:number;bottom:number},viewport:{width:number;height:number},contentHeight:number){
 const margin=8,gap=4;
 const width=Math.max(0,Math.min(280,viewport.width-2*margin));
 const maxHeight=Math.max(0,viewport.height-2*margin);
 const height=Math.min(Math.max(0,contentHeight),maxHeight);
 const below=anchor.bottom+gap,above=anchor.top-gap-height;
 const preferred=below+height<=viewport.height-margin?below:above>=margin?above:Math.min(below,viewport.height-margin-height);
 return {left:Math.max(margin,Math.min(anchor.right-width,viewport.width-margin-width)),top:Math.max(margin,Math.min(preferred,viewport.height-margin-height)),width,maxHeight:height};
}
export function fixedOverlayAvailable(canvasRooted:boolean,componentFile:boolean,templateFile:boolean){
 return !canvasRooted;
}
