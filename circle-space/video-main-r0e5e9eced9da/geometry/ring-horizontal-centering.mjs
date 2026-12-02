/** Horizontal ring reference; preserve the caller's vertical framing and all physical camera fields. */
export function stabilizeCircleHorizontal({base,ringPoints,viewport,usableBounds,projectPoint}={}){
 if(typeof projectPoint!=='function')throw TypeError('Actual raw perspective projector required');
 if(!base||typeof base.valid!=='boolean'||!base.camera||![base.offset?.x,base.offset?.y].every(Number.isFinite))throw TypeError('Captured base centering required');
 if(base.valid&&(!base.envelope||![base.envelope.left,base.envelope.right,base.envelope.top,base.envelope.bottom].every(Number.isFinite)||base.envelope.left>base.envelope.right||base.envelope.top>base.envelope.bottom))throw TypeError('Finite unshifted base envelope required');
 const b=usableBounds;if(!b||![b.left,b.right,b.top,b.bottom].every(Number.isFinite)||b.left>=b.right||b.top>=b.bottom)throw TypeError('Nonempty usable bounds required');
 if(!viewport||![viewport.width,viewport.height].every(n=>Number.isFinite(n)&&n>0)||viewport.focal!==undefined&&(!Number.isFinite(viewport.focal)||viewport.focal<=0))throw TypeError('Actual viewport required');
 if(!Array.isArray(ringPoints)||!ringPoints.length||ringPoints.some(p=>!Array.isArray(p)||p.length!==3||!p.every(Number.isFinite)))throw TypeError('Actual finite flattened nominal ring points required');
 const unavailable=reason=>({...base,horizontalCentering:{applied:false,reason}});
 if(!base.valid)return unavailable('base-envelope-unavailable');
 // Project without the previously applied translation, including for wrappers which add screenOffset.
 const rawCamera={...base.camera,screenOffset:{x:0,y:0}},ring=ringPoints.map(p=>projectPoint(p,rawCamera,viewport));
 if(ring.some(q=>q?.visible!==true))return unavailable('partial-near-plane-ring');
 if(ring.some(q=>![q.x,q.y].every(Number.isFinite)))throw TypeError('Finite visible nominal ring projection required');
 const ringEnvelope={left:Math.min(...ring.map(q=>q.x)),right:Math.max(...ring.map(q=>q.x)),top:Math.min(...ring.map(q=>q.y)),bottom:Math.max(...ring.map(q=>q.y))};
 const desiredX=(b.left+b.right)/2,rawCenterX=(ringEnvelope.left+ringEnvelope.right)/2,desiredOffsetX=desiredX-rawCenterX;
 const envelopeWidth=base.envelope.right-base.envelope.left,containable=envelopeWidth<=b.right-b.left,allowedOffsetX=containable?{min:b.left-base.envelope.left,max:b.right-base.envelope.right}:null;
 const offset={x:containable?Math.max(allowedOffsetX.min,Math.min(allowedOffsetX.max,desiredOffsetX)):desiredOffsetX,y:base.offset.y},clampedX=offset.x!==desiredOffsetX;
 const correctedEnvelope={left:base.envelope.left+offset.x,right:base.envelope.right+offset.x,top:base.envelope.top+offset.y,bottom:base.envelope.bottom+offset.y};
 return{...base,reason:clampedX?'ring-reference-constrained-by-full-envelope':'ring-horizontal-photo-vertical-centered',camera:{...base.camera,screenOffset:offset},offset,correctedEnvelope,horizontalCentering:{applied:true,reason:clampedX?'full-envelope-containment':'nominal-ring-envelope-centered',desiredX,rawCenterX,desiredOffsetX,clampedX,ringResidualX:rawCenterX+offset.x-desiredX,allowedOffsetX,cropRequired:!containable,ringEnvelopeRaw:ringEnvelope}};
}
export default stabilizeCircleHorizontal;
