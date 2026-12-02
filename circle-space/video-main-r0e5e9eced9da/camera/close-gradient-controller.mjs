import {assessHybridFrame,chooseHybridShot,hybridDistance,hiddenSpeakerCutGate} from './shot-geometry.mjs';
import {speakerFrameQuality} from './speaker-frame-quality.mjs';

const finite=Number.isFinite,copy=v=>structuredClone(v);
const knownId=id=>typeof id==='string'&&id.length>0||typeof id==='number'&&Number.isSafeInteger(id);
const sameSet=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
const midpoint=b=>({x:(b.left+b.right)/2,y:(b.top+b.bottom)/2}),effectiveAnchor=(f,b)=>f.focusAmount>0?(f.focusAnchor??midpoint(b)):midpoint(b),sameAnchor=(a,b)=>Math.abs(a.x-b.x)<=1e-6&&Math.abs(a.y-b.y)<=1e-6;
export function createCloseGradientController(options={}){
 for(const key of['getObserved','getProjection','getBounds','getViewport','getFrame','getSpeakerYaw'])if(typeof options[key]!=='function')throw TypeError(`${key} callback required`);
 if(typeof options.getCandidatePitches!=='function'&&!Array.isArray(options.candidatePitches))throw TypeError('Explicit candidate pitch bank required');
 const measureVisibility=options.measureVisibility??options.libraries?.policy?.measureVisibility;
 if(typeof measureVisibility!=='function')throw TypeError('Actual visibility measurement required');
 const cfg={confirmationMs:options.config?.confirmationMs??240,minimumHoldMs:options.config?.minimumHoldMs??1500,reviewMs:options.config?.reviewMs??500};
 if(Object.values(cfg).some(n=>!finite(n)||n<0))throw RangeError('Finite nonnegative cut timing required');
 const initial=options.initialState??{};
 let clock=initial.clock??null,lastCanonicalId=initial.lastCanonicalId??null,pendingSubjectId=initial.pendingSubjectId??null,pendingSince=initial.pendingSince??null,appliedSubjectId=initial.appliedSubjectId??null,framedSubjectId=initial.framedSubjectId??null,lastChange=initial.lastChange??null,appliedFrameRevision=initial.appliedFrameRevision??0,qualityGoal=copy(initial.qualityGoal??null),suspended=null,nextReviewAt=0,lastBasis=null,lastObserved=null,lastResult=null;
 for(const n of[clock,pendingSince,lastChange])if(n!==null&&!finite(n))throw TypeError('Past finite cut timestamps required');
 if(!Number.isSafeInteger(appliedFrameRevision)||appliedFrameRevision<0)throw TypeError('Nonnegative frame revision required');
 for(const id of[lastCanonicalId,pendingSubjectId,appliedSubjectId,framedSubjectId])if(id!==null&&!knownId(id))throw TypeError('Known typed cut subject required');
 if((pendingSubjectId===null)!==(pendingSince===null)||[pendingSince,lastChange].some(n=>n!==null&&(clock===null||n>clock)))throw TypeError('Past cut state required');
 let activeProposal=null,lastRevocation=null,proposalSequence=0,generation=0,advanceAllowed=false;
 const changes=[];const stats={calls:0,cuts:0,glides:0,arrivals:0,proposals:0,rejections:0,cancellations:0};
 const readFrame=()=>{const f=copy(options.getFrame());if(!f||![f.yaw,f.pitch,f.zoom].every(finite)||f.zoom<=0)throw TypeError('Finite actual frame/positive zoom required');return f;};
 function readObserved(){
  const v=options.getObserved();if(!v||!finite(v.now)||v.now<0)throw TypeError('Observed logical time required');
  const raw=[...v.rawActiveIds??[]],effective=[...v.effectiveIds??[]];
  if(!Array.isArray(v.rawActiveIds)||!Array.isArray(v.effectiveIds)||[raw,effective].some(a=>new Set(a).size!==a.length||a.some(id=>!knownId(id))))throw TypeError('Distinct actual raw/effective IDs required');
  if(v.ownerId!==null&&!knownId(v.ownerId))throw TypeError('Canonical owner or null required');
  if(raw.length&&!sameSet(raw,effective))throw TypeError('Nonempty raw set must replace grace IDs');
  if(!Array.isArray(v.weights)||v.weights.some(w=>!w||!effective.includes(w.id)||!finite(w.weight)||w.weight<0)||new Set(v.weights.map(w=>w.id)).size!==v.weights.length||!sameSet(v.weights.map(w=>w.id),effective))throw TypeError('Complete current effective weights required');
  const total=v.weights.reduce((a,w)=>a+w.weight,0);if(effective.length&&Math.abs(total-1)>1e-8)throw RangeError('Normalized effective weights required');
  return{now:v.now,ownerId:v.ownerId,rawActiveIds:raw,effectiveIds:effective,weights:v.weights.map(w=>({id:w.id,weight:w.weight}))};
 }
 function revoke(reason){if(activeProposal){lastRevocation={id:activeProposal.id,kind:activeProposal.kind,reason,at:clock};activeProposal=null;stats.cancellations++;}}
 function cancelPending(reason='pending-cancelled'){revoke(reason);pendingSubjectId=null;pendingSince=null;nextReviewAt=0;}
 function geometry(){
  const captured=options.getProjection(),bounds=copy(options.getBounds()),viewport=copy(options.getViewport()),current=readFrame(),pitches=copy(options.getCandidatePitches?.()??options.candidatePitches),preferred=options.getPreferredPixels?.()??165,version=options.getGeometryVersion?.()??0;
  if(!Array.isArray(captured?.ids)||new Set(captured.ids).size!==captured.ids.length||!captured.ids.every(knownId)||['project','worldPoint','frontDepth'].some(k=>typeof captured[k]!=='function'))throw TypeError('Captured semantic projection required');
  const projection={...captured,ids:[...captured.ids],project(id,frame){
   const p=captured.project(id,frame);
   if(p?.visible===false)return p;
   if(p?.visible!==true||![p.x,p.y,p.diameter,p.depth].every(finite)||p.diameter<=0||p.paintPadding!==undefined&&(!finite(p.paintPadding)||p.paintPadding<0))throw TypeError('Known finite visible photo required');
   return p;
  },worldPoint(id,frame){const p=captured.worldPoint(id,frame);if(!Array.isArray(p)||p.length!==3||!p.every(finite))throw TypeError('Finite candidate world point required');return [...p];},frontDepth(id,frame){const d=captured.frontDepth(id,frame);if(!finite(d))throw TypeError('Finite candidate front depth required');return d;}};
  if(!bounds||![bounds.left,bounds.right,bounds.top,bounds.bottom].every(finite)||bounds.left>=bounds.right||bounds.top>=bounds.bottom)throw TypeError('Actual nonempty usable bounds required');
  if(!viewport||![viewport.width,viewport.height,viewport.focal].every(n=>finite(n)&&n>0))throw TypeError('Actual stage/focal required');
  if(!Array.isArray(pitches)||!pitches.length||pitches.length>12||!pitches.every(finite)||!finite(preferred)||preferred<=0)throw TypeError('Explicit finite pitch bank/preference required');
  if(!['string','number','boolean'].includes(typeof version)||typeof version==='number'&&!finite(version))throw TypeError('Scalar geometry version required');
  const anchor=copy(options.getCompositionAnchor?.({bounds:copy(bounds),viewport:copy(viewport)})??midpoint(bounds));if(!anchor||![anchor.x,anchor.y].every(finite))throw TypeError('Finite actual close composition anchor required');
  return{projection,bounds,viewport,current,pitches,preferred,anchor,anchorMatches:sameAnchor(effectiveAnchor(current,bounds),anchor),basis:JSON.stringify([version,projection.ids,bounds,viewport,current.zoom,pitches,preferred,anchor])};
 }
 function result(frame,reason,extra={}){lastResult={frame:copy(frame),target:copy(activeProposal?.target??null),proposal:copy(activeProposal),applied:false,paused:false,reason,actualOwnerId:lastObserved?.ownerId??null,pendingSubjectId,appliedSubjectId,framedSubjectId,revokedProposalId:lastRevocation?.id??null,revocation:copy(lastRevocation),...extra};return copy(lastResult);}
 function eligibleOwner(observed){return observed.ownerId!==null&&observed.effectiveIds.includes(observed.ownerId)&&observed.rawActiveIds.length?observed.ownerId:!observed.rawActiveIds.length&&observed.effectiveIds.includes(lastCanonicalId)?lastCanonicalId:null;}
 function step(now,dt,flags={}){
  if(!finite(now)||clock!==null&&now<clock||!finite(dt)||dt<0)throw RangeError('Finite monotonic clock/nonnegative dt required');
  const observed=readObserved(),current=readFrame(); // Exactly one evidence-cache read; never advance E3/source here.
  if(observed.now!==now){advanceAllowed=false;cancelPending('observation-clock-mismatch');return result(current,'observation-clock-mismatch');}
  clock=now;lastObserved=observed;stats.calls++;advanceAllowed=false;
  if(observed.rawActiveIds.length){if(lastCanonicalId!==null&&!observed.rawActiveIds.includes(lastCanonicalId))lastCanonicalId=null;if(pendingSubjectId!==null&&!observed.rawActiveIds.includes(pendingSubjectId))cancelPending('new-raw-speaker');}
  if(lastCanonicalId!==null&&!observed.effectiveIds.includes(lastCanonicalId))lastCanonicalId=null;
  if(observed.rawActiveIds.length&&observed.ownerId!==null&&observed.effectiveIds.includes(observed.ownerId))lastCanonicalId=observed.ownerId;
  const eligible=eligibleOwner(observed);
  if(flags.paused||suspended!==null||flags.mode==='manual'){cancelPending(suspended??'external-pause');return result(current,suspended??'external-pause',{paused:true});}
  if(eligible===null){cancelPending('no-effective-canonical-owner');return result(current,observed.effectiveIds.length?'waiting-for-effective-canonical-owner':'quiet-no-effective-owner');}
  if(activeProposal&&activeProposal.owner!==eligible)cancelPending('canonical-owner-changed');
  let g;try{g=geometry();}catch{revoke('unknown-shot-geometry');return result(current,'unknown-shot-geometry');}
  if([observed.ownerId,...observed.rawActiveIds,...observed.effectiveIds].some(id=>id!==null&&!g.projection.ids.includes(id))){cancelPending('observed-roster-mismatch');return result(current,'observed-roster-mismatch');}
  if(lastBasis!==null&&lastBasis!==g.basis){cancelPending('geometry-basis-changed');qualityGoal=null;framedSubjectId=null;}lastBasis=g.basis;
  if(pendingSubjectId!==eligible){pendingSubjectId=eligible;pendingSince=now;nextReviewAt=0;}
  if(!dt)return result(current,'zero-dt');advanceAllowed=true;
  if(activeProposal){
   let gate;try{gate=hiddenSpeakerCutGate({frame:current,owner:eligible,projection:g.projection,viewport:g.viewport,measureVisibility});}catch{gate={reason:'unknown-photo-projection'};}
   if(gate.reason.startsWith('unknown-')||gate.reason==='renderer-certified-cull'){revoke('unknown-current-projection');return result(current,'unknown-speaker-projection-hold',{metrics:{cutGate:gate}});}
   if(activeProposal.kind==='cut'){
    if(gate.reason!=='photo-outside-stage'||gate.possibleArea!==0){revoke('cut-permission-lost');nextReviewAt=now;return result(current,'cut-permission-lost',{metrics:{cutGate:gate}});}
    activeProposal.permissionAt=now;activeProposal.cutGate=copy(gate);
   }
   return result(current,activeProposal.kind==='glide'?'glide-pending-arrival':'cut-pending-commit');
  }
  if(now-pendingSince<cfg.confirmationMs)return result(current,'owner-confirmation');
  if(lastChange!==null&&now-lastChange<cfg.minimumHoldMs)return result(current,'shot-residence');
  if(now<nextReviewAt)return result(current,'framing-review-wait');nextReviewAt=now+cfg.reviewMs;
  const goal=qualityGoal?.owner===eligible&&qualityGoal.basis===g.basis?qualityGoal.pixels:g.preferred;
  const ctx={owner:eligible,weights:observed.weights,projection:g.projection,bounds:g.bounds,compositionAnchor:g.anchor,blockers:options.getBlockers??(()=>[]),contentRects:options.getContentRects??(()=>[]),measureVisibility};
  let actual,quality,selection,gate;
  try{
   gate=hiddenSpeakerCutGate({frame:current,owner:eligible,projection:g.projection,viewport:g.viewport,measureVisibility});
   if(gate.reason.startsWith('unknown-')||gate.reason==='renderer-certified-cull')return result(current,'unknown-speaker-projection-hold',{metrics:{cutGate:gate}});
   actual=assessHybridFrame({...ctx,frame:current});quality=speakerFrameQuality({photo:actual.speaker,fraction:actual.fraction,bounds:g.bounds,anchor:g.anchor,targetPixels:goal,retained:appliedSubjectId===eligible});
   if(g.anchorMatches&&quality.framed&&actual.contentFits){framedSubjectId=eligible;return result(current,'already-well-framed',{metrics:{actual,quality,cutGate:gate}});}
   const speakerYaw=options.getSpeakerYaw(eligible);if(!finite(speakerYaw))return result(current,'unknown-speaker-yaw');
   selection=chooseHybridShot({...ctx,current,framing:'speaker',speakerYaw,candidatePitches:g.pitches});
  }catch{return result(current,'unknown-shot-geometry');}
  const best=[...selection.candidates].sort((a,b)=>(b.score+1.5*Math.min(b.speaker.diameter/g.preferred,1))-(a.score+1.5*Math.min(a.speaker.diameter/g.preferred,1)))[0]??null;
  if(!best)return result(current,'no-valid-front-shot-at-user-zoom',{metrics:{actual,quality,cutGate:gate,evaluated:selection.evaluated}});
  const framingChanged=!g.anchorMatches||Math.abs((current.focusAmount??0)-best.frame.focusAmount)>.01||best.frame.focusAmount&&current.focusId!==eligible;
  if(!framingChanged&&best.score-actual.score<.025&&actual.fraction>=.6){
   const limitedGoal=Math.min(g.preferred,best.speaker.diameter),limited=speakerFrameQuality({photo:actual.speaker,fraction:actual.fraction,bounds:g.bounds,anchor:g.anchor,targetPixels:limitedGoal,retained:appliedSubjectId===eligible});
   if(limited.framed&&actual.contentFits){qualityGoal={owner:eligible,basis:g.basis,pixels:limitedGoal};framedSubjectId=eligible;return result(current,'limited-useful-composition',{metrics:{actual,quality:limited}});}
  }
  let fresh;try{fresh=geometry();}catch{return result(current,'stale-shot-geometry');}
  if(fresh.basis!==g.basis||JSON.stringify(fresh.current)!==JSON.stringify(current)||!Object.is(best.frame.zoom,current.zoom))return result(current,'stale-shot');
  const kind=gate.reason==='photo-outside-stage'&&gate.possibleArea===0?'cut':'glide';
  activeProposal={...copy(best),compositionAnchor:copy(g.anchor),id:`${generation}:${++proposalSequence}`,kind,at:now,permissionAt:kind==='cut'?now:null,owner:eligible,observed:copy(observed),basis:g.basis,from:copy(current),target:copy(best.frame),heldZoom:current.zoom,cutGate:copy(gate),distanceDegrees:hybridDistance(current,best.frame,g.projection,eligible,g.viewport)*180/Math.PI,evaluated:selection.evaluated,beforeFraction:actual.fraction};stats.proposals++;
  return result(current,kind==='cut'?'offscreen-cut-proposed':'visible-speaker-glide-proposed',{metrics:{actual,quality}});
 }
 function targetReached(actual,target,bounds){
  const angle=a=>Math.atan2(Math.sin(a),Math.cos(a)),refs=f=>f.focusRefs??[],a=refs(actual),b=refs(target);
  return sameAnchor(effectiveAnchor(actual,bounds),effectiveAnchor(target,bounds))&&Math.abs(angle(actual.yaw-target.yaw))<=1e-5&&Math.abs(actual.pitch-target.pitch)<=1e-5&&Math.abs((actual.focusAmount??0)-(target.focusAmount??0))<=1e-6&&a.length===b.length&&a.every(r=>b.some(t=>t.id===r.id&&finite(r.weight)&&Math.abs(r.weight-t.weight)<=1e-6));
 }
 function acknowledge({proposalId,now,kind}={}){
  if(typeof proposalId!=='string'||!finite(now)||!['cut','glide-arrival'].includes(kind))throw TypeError('Proposal token, finite current clock and actual commit kind required');
  const p=activeProposal,current=readFrame();
  if(!p||p.id!==proposalId)return result(current,'stale-proposal-ack');
  if(!advanceAllowed||suspended!==null||now!==clock||lastObserved?.now!==now)return result(current,'ack-clock-or-guard-hold');
  if(kind!==(p.kind==='cut'?'cut':'glide-arrival'))return result(current,'ack-kind-mismatch');
  if(p.kind==='cut'&&p.permissionAt!==now)return result(current,'cut-permission-clock-hold');
  if(eligibleOwner(lastObserved)!==p.owner){cancelPending('ack-owner-changed');return result(current,'ack-owner-changed');}
  let g;try{g=geometry();}catch{revoke('ack-unknown-geometry');return result(current,'ack-unknown-geometry');}
  if(g.basis!==p.basis||!Object.is(current.zoom,p.heldZoom)){revoke('ack-stale-basis-or-zoom');return result(current,'ack-stale-basis-or-zoom');}
  if(!targetReached(current,p.target,g.bounds))return result(current,'not-at-proposed-target');
  let actual;try{actual=assessHybridFrame({frame:current,owner:p.owner,weights:lastObserved.weights,projection:g.projection,bounds:g.bounds,compositionAnchor:g.anchor,blockers:options.getBlockers??(()=>[]),contentRects:options.getContentRects??(()=>[]),measureVisibility});}catch{revoke('arrival-unknown-geometry');return result(current,'arrival-unknown-geometry');}
  if(!actual.contentFits||actual.fraction<.55||actual.frontDepth<=1e-8){revoke('arrival-guard-refused');return result(current,'arrival-guard-refused',{metrics:{actual}});}
  lastChange=now;appliedSubjectId=framedSubjectId=p.owner;appliedFrameRevision++;qualityGoal={owner:p.owner,basis:p.basis,pixels:Math.min(g.preferred,actual.speaker.diameter)};stats.arrivals++;stats[p.kind==='cut'?'cuts':'glides']++;changes.push({...copy(p),arrivedAt:now,actual:copy(actual)});if(changes.length>128)changes.shift();activeProposal=null;
  return result(current,p.kind==='cut'?'cut-acknowledged':'glide-arrival-acknowledged',{applied:true,committedProposalId:p.id,committedKind:p.kind,metrics:{actual}});
 }
 function reject({proposalId,reason='host-guard-refused'}={}){if(typeof proposalId!=='string'||typeof reason!=='string')throw TypeError('Proposal token and refusal reason required');if(activeProposal?.id!==proposalId)return false;revoke(reason);stats.rejections++;nextReviewAt=(clock??0)+cfg.reviewMs;return true;}
 function suspend(why='manual-browse'){suspended=String(why);advanceAllowed=false;cancelPending(suspended);}
 function resume(){suspended=null;advanceAllowed=false;cancelPending('resume');lastBasis=null;}
 function rebuild(){advanceAllowed=false;cancelPending('rebuild');lastBasis=null;qualityGoal=null;framedSubjectId=null;}
 function reset(){cancelPending('reset');generation++;clock=null;lastCanonicalId=null;appliedSubjectId=framedSubjectId=null;lastChange=null;appliedFrameRevision=0;qualityGoal=null;lastBasis=null;lastObserved=null;lastResult=null;advanceAllowed=false;changes.length=0;for(const k of Object.keys(stats))stats[k]=0;}
 const getState=()=>copy({clock,lastCanonicalId,pendingSubjectId,pendingSince,appliedSubjectId,framedSubjectId,lastChange,appliedFrameRevision,qualityGoal});
 const framingStatus=()=>copy({pendingSubjectId,appliedSubjectId,framedSubjectId,appliedFrameRevision,transition:activeProposal?.kind==='glide',proposalId:activeProposal?.id??null,proposalKind:activeProposal?.kind??null,targetPixels:qualityGoal?.pixels??null});
 const snapshot=()=>copy({algorithm:'current-cache-close-gradient',...getState(),actualOwnerId:lastObserved?.ownerId??null,suspended,reason:lastResult?.reason??'not-stepped',activeProposal,lastRevocation,lastObserved,lastResult,configuration:{...cfg,arrivalAngleTolerance:1e-5,arrivalFocusTolerance:1e-6},stats,changes});
 return Object.freeze({step,acknowledge,reject,suspend,resume,reset,rebuild,snapshot,framingStatus,getState});
}
export default createCloseGradientController;
