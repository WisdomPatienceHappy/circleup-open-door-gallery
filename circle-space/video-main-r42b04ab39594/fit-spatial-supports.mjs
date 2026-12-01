/** Pure one-fit utility. Inputs must be actual authorized points/supports from the shared projector.
 * Does not create geometry, assign rooms, clamp individual faces, or paint diagram symbols.
 */
export function fitSpatialSupports(supports,rect){
 if(!rect||![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.width<=0||rect.height<=0)return {valid:false,reason:'preview-content-bounds-unavailable'};
 if(!Array.isArray(supports)||!supports.length)return {valid:false,reason:'actual-spatial-supports-unavailable'};
 for(const point of supports)if(!point||![point.x,point.y,point.radius,point.supportRadius].every(Number.isFinite)||point.radius<0||point.supportRadius<point.radius)return {valid:false,reason:'invalid-actual-spatial-support'};
 const minX=Math.min(...supports.map(p=>p.x-p.supportRadius)),maxX=Math.max(...supports.map(p=>p.x+p.supportRadius)),minY=Math.min(...supports.map(p=>p.y-p.supportRadius)),maxY=Math.max(...supports.map(p=>p.y+p.supportRadius));
 const width=maxX-minX,height=maxY-minY;if(!(width>0&&height>0))return {valid:false,reason:'actual-spatial-extent-unavailable'};
 const scale=Math.min(rect.width/width,rect.height/height),translateX=rect.x+rect.width/2-(minX+maxX)/2*scale,translateY=rect.y+rect.height/2-(minY+maxY)/2*scale;
 return {valid:true,transform:{scale,translateX,translateY},sourceBounds:{minX,maxX,minY,maxY},supports:supports.map(point=>({...point,x:point.x*scale+translateX,y:point.y*scale+translateY,radius:point.radius*scale,supportRadius:point.supportRadius*scale}))};
}
