/** Pure inverse of the captured perspective camera onto an explicit horizontal room plane. */
const finite=(v,name)=>{if(!Number.isFinite(v))throw TypeError(`${name} must be finite`);return v;};
const positive=(v,name)=>{finite(v,name);if(v<=0)throw RangeError(`${name} must be positive`);return v;};
const xy=(v,name)=>({x:finite(v?.x,`${name}.x`),y:finite(v?.y,`${name}.y`)});
const xyz=(v,name)=>({...xy(v,name),z:finite(v?.z,`${name}.z`)});
const dimensions=(v,name)=>({width:positive(v?.width,`${name}.width`),height:positive(v?.height,`${name}.height`)});
const fail=(reason,diagnostic={})=>({valid:false,reason,world:null,offset:null,...diagnostic});

/** Explicit local-preview CSS mapping; no DOM or guessed contain/cover transformation. */
export function mapPreviewPointToStage({point,rect,transform}={}){
 const p=xy(point,'point'),r={left:finite(rect?.left,'rect.left'),top:finite(rect?.top,'rect.top'),...dimensions(rect,'rect')};
 const scale=positive(transform?.scale,'transform.scale'),ox=finite(transform?.offsetX,'transform.offsetX'),oy=finite(transform?.offsetY,'transform.offsetY'),viewport=dimensions(transform?.viewport,'transform.viewport'),canvas=dimensions(transform?.canvas,'transform.canvas');
 const clipToCanvas=transform.clipToCanvas??false,clipToViewport=transform.clipToViewport??false;
 if(typeof clipToCanvas!=='boolean'||typeof clipToViewport!=='boolean')throw TypeError('Explicit boolean clipping flags required');
 const local={x:(p.x-r.left)*canvas.width/r.width,y:(p.y-r.top)*canvas.height/r.height},stage={x:(local.x-ox)/scale,y:(local.y-oy)/scale};
 if(![local.x,local.y,stage.x,stage.y].every(Number.isFinite))return{valid:false,reason:'nonfinite-preview-mapping',point:null,localPoint:null};
 if(clipToCanvas&&(local.x<0||local.x>canvas.width||local.y<0||local.y>canvas.height))return{valid:false,reason:'outside-preview-canvas',point:null,localPoint:local,candidatePoint:stage};
 if(clipToViewport&&(stage.x< -viewport.width/2||stage.x>viewport.width/2||stage.y< -viewport.height/2||stage.y>viewport.height/2))return{valid:false,reason:'outside-stage-viewport',point:null,localPoint:local,candidatePoint:stage};
 return{valid:true,reason:'mapped',point:stage,localPoint:local};
}

/** projectPoint must be world.mjs's RAW projector, without host screen/presentation offsets. */
export function unprojectRoomPlane({point,camera,viewport,anchor,planeY=anchor?.y,presentationOffset={x:0,y:0},offsetRange={x:{min:-3,max:3},z:{min:-3,max:3}},projectPoint}={}){
 const p=xy(point,'point'),origin=xyz(anchor,'effective anchor'),present=xy(presentationOffset,'presentationOffset'),target=xyz(camera?.target,'camera.target');
 const yaw=finite(camera?.yaw,'camera.yaw'),pitch=finite(camera?.pitch,'camera.pitch'),distance=positive(camera?.distance,'camera.distance'),offset=camera?.screenOffset===undefined?{x:0,y:0}:xy(camera.screenOffset,'camera.screenOffset'),screen=dimensions(viewport,'viewport');
 finite(planeY,'planeY');if(viewport.focal!==undefined)positive(viewport.focal,'viewport.focal');
 if(viewport.focal===undefined&&camera.fov!==undefined){finite(camera.fov,'camera.fov');if(camera.fov<.001||camera.fov>Math.PI-.001)throw RangeError('camera.fov outside source projector domain');}
 if(typeof projectPoint!=='function')throw TypeError('Actual raw perspective projector required');
 const limits={};for(const axis of['x','z']){limits[axis]={min:finite(offsetRange?.[axis]?.min,`offsetRange.${axis}.min`),max:finite(offsetRange?.[axis]?.max,`offsetRange.${axis}.max`)};if(limits[axis].min>limits[axis].max)throw RangeError('Ordered offset range required');}
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),right=[cy,0,-sy],up=[-sy*sp,cp,-cy*sp],toward=[sy*cp,sp,cy*cp],eye=[target.x+distance*toward[0],target.y+distance*toward[1],target.z+distance*toward[2]];
 const rawCamera={...camera,target,screenOffset:{x:0,y:0}},probe=[target.x-toward[0],target.y-toward[1],target.z-toward[2]];
 let q;try{q=projectPoint(probe,rawCamera,viewport);}catch{return fail('projector-unavailable');}
 if(q?.visible!==true||!Number.isFinite(q.scale)||q.scale<=0)return fail('focal-unavailable');
 // Source contract: scale=focal/cameraDepth. Probe is one unit behind target.
 const focal=q.scale*(distance+1),rawPoint={x:p.x-offset.x-present.x,y:p.y-offset.y-present.y};
 if(!Number.isFinite(focal)||focal<=0||![...eye,rawPoint.x,rawPoint.y].every(Number.isFinite))return fail('nonfinite-camera-ray');
 const sx=rawPoint.x/focal,syScreen=rawPoint.y/focal,ray=right.map((v,i)=>sx*v-syScreen*up[i]-toward[i]);
 if(!ray.every(Number.isFinite))return fail('nonfinite-camera-ray');
 if(Math.abs(ray[1])<=1e-12)return fail('ray-parallel-to-room-plane');
 const cameraDepth=(planeY-eye[1])/ray[1];
 if(!Number.isFinite(cameraDepth))return fail('nonfinite-plane-intersection');
 if(cameraDepth<=.15+1e-12)return fail('intersection-behind-near-plane',{cameraDepth});
 const world={x:eye[0]+cameraDepth*ray[0],y:planeY,z:eye[2]+cameraDepth*ray[2]},relative={x:world.x-origin.x,y:world.y-origin.y,z:world.z-origin.z};
 if(![...Object.values(world),...Object.values(relative)].every(Number.isFinite))return fail('nonfinite-plane-intersection');
 let projected;try{projected=projectPoint([world.x,world.y,world.z],rawCamera,viewport);}catch{return fail('projector-unavailable');}
 if(projected?.visible!==true)return fail('intersection-unprojectable',{cameraDepth});
 if(![projected.x,projected.y,projected.scale,projected.cameraDepth].every(Number.isFinite)||projected.scale<=0)return fail('invalid-forward-projection');
 const errorPx=Math.hypot(projected.x+offset.x+present.x-p.x,projected.y+offset.y+present.y-p.y);
 const tolerancePx=Math.max(1e-7,1e-10*Math.max(screen.width,screen.height,Math.abs(p.x),Math.abs(p.y)));
 if(errorPx>tolerancePx)return fail('projection-contract-mismatch',{cameraDepth,errorPx});
 const outside=['x','z'].filter(axis=>relative[axis]<limits[axis].min||relative[axis]>limits[axis].max);
 if(outside.length)return fail('offset-out-of-range',{candidateWorld:world,candidateOffset:relative,outsideAxes:outside,cameraDepth,errorPx});
 return{valid:true,reason:'intersected-room-plane',world,offset:relative,cameraDepth,rawPoint,errorPx};
}
