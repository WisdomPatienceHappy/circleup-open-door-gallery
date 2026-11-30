const RAD=Math.PI/180,wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),copy=v=>structuredClone(v);
function readCompositionAnchor(anchor,bounds){if(anchor==null)return null;if(![anchor.x,anchor.y].every(Number.isFinite))throw TypeError('Finite composition anchor required');if(!bounds||![bounds.left,bounds.right,bounds.top,bounds.bottom].every(Number.isFinite)||bounds.left>=bounds.right||bounds.top>=bounds.bottom)throw TypeError('Actual nonempty bounds required');return{x:anchor.x,y:anchor.y};}
export function assessHybridFrame({frame,owner,weights,projection,bounds,blockers=()=>[],contentRects=()=>[],measureVisibility,compositionAnchor=null}){
 const anchor=readCompositionAnchor(compositionAnchor,bounds);
 const people=projection.ids.map((id,order)=>({id,order,...projection.project(id,frame)}));
 const fits=contentRects(frame).every(r=>(r.left??r.x-r.width/2)>=bounds.left&&(r.right??r.x+r.width/2)<=bounds.right&&(r.top??r.y-r.height/2)>=bounds.top&&(r.bottom??r.y+r.height/2)<=bounds.bottom);
 const obs=blockers(frame),fraction=p=>{if(!p?.visible||p.diameter<=0)return {lower:0,upper:0,fullArea:0};const near=q=>q.front||q.depth>p.depth||q.depth===p.depth&&q.order>p.order;const v=measureVisibility({target:p,occluders:[...people.filter(q=>q.id!==p.id&&q.visible&&near(q)),...obs.filter(near)],bounds,rows:32});return v;};
 const measured=people.map(p=>{const v=fraction(p);return {...p,fraction:v.fullArea?v.lower/v.fullArea:0,possibleFraction:v.fullArea?v.upper/v.fullArea:0};}),speaker=measured.find(p=>p.id===owner),others=measured.filter(p=>p.id!==owner),context=others.reduce((s,p)=>s+p.fraction,0)/Math.max(1,others.length);
 const past=weights.filter(w=>w.id!==owner),total=past.reduce((s,w)=>s+w.weight,0),group=total?past.reduce((s,w)=>s+w.weight*(measured.find(p=>p.id===w.id)?.fraction??0),0)/total:context;
 const cx=anchor?anchor.x:(bounds.left+bounds.right)/2,cy=anchor?anchor.y:(bounds.top+bounds.bottom)/2,center=speaker?.visible?1-clamp(Math.hypot((speaker.x-cx)/(bounds.right-bounds.left),(speaker.y-cy)/(bounds.bottom-bounds.top)),0,1):0;
 const score=.62*(speaker?.fraction??0)+.20*group+.10*context+.08*center;
 return {frame,score,fraction:speaker?.fraction??0,possibleFraction:speaker?.possibleFraction??0,group,context,contentFits:fits,visibleOthers:others.filter(p=>p.fraction>.55).map(p=>p.id),observedGroup:weights.filter(w=>w.weight>.05).map(w=>({id:w.id,weight:w.weight,fraction:measured.find(p=>p.id===w.id)?.fraction??0})),frontDepth:projection.frontDepth?.(owner,frame)??NaN,speaker:speaker?{x:speaker.x,y:speaker.y,diameter:speaker.diameter}:null};
}
/** Cut permission uses the actual clipped stage/photo disc, never framing margins or ink blockers. */
export function hiddenSpeakerCutGate({frame,owner,projection,viewport,measureVisibility}){
 try{
  if(!viewport||![viewport.width,viewport.height].every(v=>Number.isFinite(v)&&v>0))return {allowed:false,reason:'unknown-stage'};
  const p=projection.project(owner,frame);
  if(p?.rendererCulled===true)return {allowed:true,reason:'renderer-certified-cull',possibleArea:0};
  if(!p?.visible||![p.x,p.y,p.diameter].every(Number.isFinite)||p.diameter<=0)return {allowed:false,reason:'unknown-photo-projection'};
  const stage={left:-viewport.width/2,right:viewport.width/2,top:-viewport.height/2,bottom:viewport.height/2};
  const v=measureVisibility({target:{x:p.x,y:p.y,diameter:p.diameter},occluders:[],bounds:stage,rows:32});
  if(!Number.isFinite(v.upper)||v.upper<0)return {allowed:false,reason:'unknown-visibility'};
  return {allowed:v.upper===0,reason:v.upper===0?'photo-outside-stage':'photo-possibly-visible',possibleArea:v.upper,stage,photo:{x:p.x,y:p.y,diameter:p.diameter}};
 }catch{return {allowed:false,reason:'unknown-photo-projection'};}
}
export function chooseHybridShot(o){
 if(!Array.isArray(o.candidatePitches)||!o.candidatePitches.length||o.candidatePitches.length>12||!o.candidatePitches.every(Number.isFinite))throw TypeError('Explicit1–12 finite candidate pitches required');
 const anchor=readCompositionAnchor(o.compositionAnchor,o.bounds);
 const {current,owner,framing,speakerYaw}=o,focusAmount=framing==='circle'?0:1;
 const yaws=[current.yaw,speakerYaw,speakerYaw+Math.PI,...Array.from({length:8},(_,i)=>i*Math.PI/4)],pitches=o.candidatePitches;
 const poses=[];for(const yaw of yaws)for(const pitch of pitches)if(!poses.some(f=>Math.abs(wrap(f.yaw-yaw))<1e-8&&Math.abs(f.pitch-pitch)<1e-8))poses.push({yaw:wrap(yaw),pitch,zoom:current.zoom,focusId:owner,focusWorld:focusAmount?o.projection.worldPoint(owner,{yaw:wrap(yaw),pitch,zoom:current.zoom}):null,focusRefs:focusAmount?[{id:owner,weight:1}]:[],focusAmount,...(anchor?{focusAnchor:{...anchor}}:{})});
 const from=assessHybridFrame({...o,frame:current});
 const candidates=poses.map(frame=>assessHybridFrame({...o,frame})).filter(s=>s.contentFits&&s.fraction>=.55&&s.frontDepth>1e-8).sort((a,b)=>{
  const utility=s=>s.score-.012*Math.abs(wrap(s.frame.yaw-current.yaw))/Math.PI-.008*Math.abs(s.frame.pitch-current.pitch)/(40*RAD);
  return utility(b)-utility(a);
 });
 return {from,best:candidates[0]??null,candidates,evaluated:poses.length};
}
export function hybridDistance(current,target,projection,owner,viewport){
 const a=projection.project(owner,current),b=projection.project(owner,target),screenAngle=a.visible&&b.visible?Math.atan2(Math.hypot(a.x-b.x,a.y-b.y),viewport.focal):Math.PI;
 return Math.max(Math.abs(wrap(target.yaw-current.yaw)),Math.abs(target.pitch-current.pitch),screenAngle);
}
