/** UI-only placement; no Scene, producer or room state. All coordinates CSS pixels. */
export function fitPopover({anchor,width,height,viewport,gap=8,gutter=8}){
 const leftBound=viewport.left+gutter,topBound=viewport.top+gutter,right=viewport.left+viewport.width-gutter,bottom=viewport.top+viewport.height-gutter;
 const w=Math.max(0,Math.min(width,right-leftBound));
 const anchorTop=Math.max(topBound,Math.min(anchor.top,bottom)),anchorBottom=Math.max(topBound,Math.min(anchor.bottom,bottom));
 const above=Math.max(0,anchorTop-gap-topBound),below=Math.max(0,bottom-anchorBottom-gap);
 const side=height<=above||above>=below?'above':'below',maxHeight=Math.max(0,side==='above'?above:below),h=Math.min(height,maxHeight);
 const left=Math.max(leftBound,Math.min(anchor.right-w,right-w));
 return {left,top:side==='above'?anchorTop-gap-h:anchorBottom+gap,width:w,maxHeight,side};
}
export function clampFloating({left,top,width,height,viewport,gutter=8}){
 return {left:Math.max(viewport.left+gutter,Math.min(left,viewport.left+viewport.width-gutter-width)),top:Math.max(viewport.top+gutter,Math.min(top,viewport.top+viewport.height-gutter-height))};
}
