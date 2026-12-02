/** One host-owned, held-zoom glide. Evidence and shot permission remain outside. */
const copy=v=>structuredClone(v),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function read(f){if(!f||![f.yaw,f.pitch,f.zoom].every(Number.isFinite)||f.zoom<=0)throw TypeError('Actual finite positive-zoom frame required');return copy(f);}
export function createRoundedCloseGlide({motion,interpolate,responseSeconds=.30,rounding=1}={}){
 if(typeof motion?.create!=='function'||typeof interpolate!=='function')throw TypeError('Actual Round library and semantic interpolator required');
 const make=()=>motion.create({stepFrame:(a,b)=>({...b,zoom:a.zoom}),responseSeconds,rounding}),angular=make(),framing=make();
 let active=null,progress=0,clock=null;const stats={starts:0,retargets:0,steps:0,refusals:0,arrivals:0};
 function begin({proposal,current,defaultAnchor=null}){const from=read(current),target=read(proposal?.target);if(from.focusAnchor||target.focusAnchor){for(const f of[from,target]){const a=f.focusAnchor??defaultAnchor;if(!a||![a.x,a.y].every(Number.isFinite))throw TypeError('Explicit actual default anchor required to interpolate optional anchors');f.focusAnchor={x:a.x,y:a.y};}}if(proposal.kind!=='glide'||typeof proposal.id!=='string'||!Object.is(from.zoom,target.zoom)||!Object.is(from.zoom,proposal.heldZoom))throw TypeError('Known held-zoom glide proposal required');if(active?.id===proposal.id)return;stats[active?'retargets':'starts']++;active={id:proposal.id,owner:proposal.owner,from,target,heldZoom:from.zoom};progress=0;}
 function cancel(){active=null;progress=0;angular.reset();framing.reset();}
 function step({current,now,seconds,paused=false,reducedMotion=false,profile={yawRate:.30,pitchRate:.12},fit}={}){
  const actual=read(current);if(!Number.isFinite(now)||clock!==null&&now<clock||!Number.isFinite(seconds)||seconds<0||typeof paused!=='boolean'||typeof reducedMotion!=='boolean'||typeof fit!=='function')throw TypeError('Monotonic actual clock, elapsed time, fences and guard required');clock=now;
  if(!active)return{frame:actual,applied:false,arrived:false,reason:'no-active-glide'};
  if(!Object.is(active.heldZoom,actual.zoom)){cancel();return{frame:actual,applied:false,arrived:false,revoked:true,reason:'user-zoom-changed'};}
  if(paused||!seconds)return{frame:actual,applied:false,arrived:false,reason:paused?'external-pause':'zero-dt'};
  if(![profile.yawRate,profile.pitchRate].every(v=>Number.isFinite(v)&&v>0))throw RangeError('Positive actual angular rate limits required');
  const dt=Math.min(seconds,.05),target=active.target,rates={...profile,zoomInLogRate:1,zoomOutLogRate:1};
  const angularFrame=angular.step(actual,target,dt,rates,reducedMotion,{minZoom:actual.zoom,maxZoom:actual.zoom});
  const nextProgress=reducedMotion?1:clamp(framing.step({yaw:0,pitch:progress,zoom:1},{yaw:0,pitch:1,zoom:1},dt,{yawRate:1,pitchRate:1/.6,zoomInLogRate:1,zoomOutLogRate:1},false,{minZoom:1,maxZoom:1}).pitch,progress,Math.min(1,progress+dt/.6));
  let next={...interpolate(active.from,target,nextProgress),...(active.from.focusAnchor?{focusAnchor:{x:active.from.focusAnchor.x+(target.focusAnchor.x-active.from.focusAnchor.x)*nextProgress,y:active.from.focusAnchor.y+(target.focusAnchor.y-active.from.focusAnchor.y)*nextProgress}}:{}),yaw:reducedMotion?target.yaw:wrap(actual.yaw+clamp(wrap(angularFrame.yaw-actual.yaw),-profile.yawRate*dt,profile.yawRate*dt)),pitch:reducedMotion?target.pitch:actual.pitch+clamp(angularFrame.pitch-actual.pitch,-profile.pitchRate*dt,profile.pitchRate*dt),zoom:actual.zoom};
  let allowed;try{allowed=fit(next,actual)===true;}catch(error){stats.refusals++;cancel();throw error;}
  if(!allowed){stats.refusals++;cancel();return{frame:actual,applied:false,arrived:false,blocked:true,reason:'actual-glide-guard-refused'};}
  progress=nextProgress;stats.steps++;
  const refs=f=>(f.focusRefs??[]),ids=new Set([...refs(next),...refs(target)].map(r=>r.id));
  let arrived=Math.abs(wrap(next.yaw-target.yaw))<=1e-5&&Math.abs(next.pitch-target.pitch)<=1e-5&&Math.abs((next.focusAmount??0)-(target.focusAmount??0))<=1e-5&&[...ids].every(id=>Math.abs((refs(next).find(r=>r.id===id)?.weight??0)-(refs(target).find(r=>r.id===id)?.weight??0))<=1e-5)&&(!target.focusAnchor||next.focusAnchor&&Math.abs(next.focusAnchor.x-target.focusAnchor.x)<=1e-5&&Math.abs(next.focusAnchor.y-target.focusAnchor.y)<=1e-5);
  if(arrived){const endpoint={...copy(target),zoom:actual.zoom},withinStep=reducedMotion||Math.abs(wrap(endpoint.yaw-actual.yaw))<=profile.yawRate*dt&&Math.abs(endpoint.pitch-actual.pitch)<=profile.pitchRate*dt;let endpointFits=false;if(withinStep){try{endpointFits=fit(endpoint,actual)===true;}catch(error){stats.refusals++;cancel();throw error;}}if(endpointFits)next=endpoint;else arrived=false;}
  if(arrived)stats.arrivals++;
  return{frame:next,applied:true,arrived,proposalId:active.id,owner:active.owner,reason:arrived?'glide-arrived':'visible-speaker-glide'};
 }
 return Object.freeze({begin,step,cancel,snapshot:()=>({active:copy(active),progress,clock,stats:{...stats},angular:angular.snapshot(),framing:framing.snapshot()})});
}
