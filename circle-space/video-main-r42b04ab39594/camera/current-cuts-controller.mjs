import {assessHybridFrame,chooseHybridShot,hybridDistance,hiddenSpeakerCutGate} from './shot-geometry.mjs';
import {speakerFrameQuality} from './speaker-frame-quality.mjs';

const finite=Number.isFinite,copy=v=>structuredClone(v);
const knownId=id=>typeof id==='string'&&id.length>0||typeof id==='number'&&Number.isSafeInteger(id);
const sameSet=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
export function createCurrentCutsController(options={}){
 for(const key of['getObserved','getProjection','getBounds','getViewport','getFrame','getSpeakerYaw','applyCutFrame'])if(typeof options[key]!=='function')throw TypeError(`${key} callback required`);
 if(typeof options.getCandidatePitches!=='function'&&!Array.isArray(options.candidatePitches))throw TypeError('Explicit candidate pitch bank required');
 const measureVisibility=options.measureVisibility??options.libraries?.policy?.measureVisibility;
 if(typeof measureVisibility!=='function')throw TypeError('Actual visibility measurement required');
 const cfg={confirmationMs:options.config?.confirmationMs??240,minimumHoldMs:options.config?.minimumHoldMs??1500,reviewMs:options.config?.reviewMs??500};
 if(Object.values(cfg).some(n=>!finite(n)||n<0))throw RangeError('Finite nonnegative cut timing required');
 const initial=options.initialCutState??{};
 let clock=initial.clock??null,lastCanonicalId=initial.lastCanonicalId??null,pendingSubjectId=initial.pendingSubjectId??null,pendingSince=initial.pendingSince??null,appliedSubjectId=initial.appliedSubjectId??null,framedSubjectId=initial.framedSubjectId??null,lastChange=initial.lastChange??null,appliedFrameRevision=initial.appliedFrameRevision??0,qualityGoal=copy(initial.qualityGoal??null),suspended=null,nextReviewAt=0,lastBasis=null,lastObserved=null,lastResult=null;
 for(const n of[clock,pendingSince,lastChange])if(n!==null&&!finite(n))throw TypeError('Past finite cut timestamps required');
 if(!Number.isSafeInteger(appliedFrameRevision)||appliedFrameRevision<0)throw TypeError('Nonnegative frame revision required');
 for(const id of[lastCanonicalId,pendingSubjectId,appliedSubjectId,framedSubjectId])if(id!==null&&!knownId(id))throw TypeError('Known typed cut subject required');
 if((pendingSubjectId===null)!==(pendingSince===null)||[pendingSince,lastChange].some(n=>n!==null&&(clock===null||n>clock)))throw TypeError('Past cut state required');
 const changes=[];const stats={calls:0,cuts:0,refusals:0,cancellations:0};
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
 function cancelPending(){if(pendingSubjectId!==null)stats.cancellations++;pendingSubjectId=null;pendingSince=null;nextReviewAt=0;}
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
  return{projection,bounds,viewport,current,pitches,preferred,basis:JSON.stringify([version,projection.ids,bounds,viewport,current.zoom,pitches,preferred])};
 }
 function result(frame,reason,extra={}){lastResult={frame:copy(frame),target:null,applied:false,paused:false,reason,actualOwnerId:lastObserved?.ownerId??null,pendingSubjectId,appliedSubjectId,framedSubjectId,...extra};return copy(lastResult);}
 function step(now,dt,flags={}){
  if(!finite(now)||clock!==null&&now<clock||!finite(dt)||dt<0)throw RangeError('Finite monotonic clock/nonnegative dt required');
  const observed=readObserved(),current=readFrame(); // Exactly one evidence-cache read.
  if(observed.now!==now)return result(current,'observation-clock-mismatch');
  clock=now;lastObserved=observed;stats.calls++;
  if(observed.rawActiveIds.length){if(lastCanonicalId!==null&&!observed.rawActiveIds.includes(lastCanonicalId))lastCanonicalId=null;if(pendingSubjectId!==null&&!observed.rawActiveIds.includes(pendingSubjectId))cancelPending();}
  if(lastCanonicalId!==null&&!observed.effectiveIds.includes(lastCanonicalId))lastCanonicalId=null;
  if(observed.rawActiveIds.length&&observed.ownerId!==null&&observed.effectiveIds.includes(observed.ownerId))lastCanonicalId=observed.ownerId;
  const eligible=observed.ownerId!==null&&observed.effectiveIds.includes(observed.ownerId)&&observed.rawActiveIds.length?observed.ownerId:!observed.rawActiveIds.length&&observed.effectiveIds.includes(lastCanonicalId)?lastCanonicalId:null;
  if(flags.paused||suspended!==null||flags.mode==='manual'){cancelPending();return result(current,suspended??'external-pause',{paused:true});}
  if(eligible===null){cancelPending();return result(current,observed.effectiveIds.length?'waiting-for-effective-canonical-owner':'quiet-no-effective-owner');}
  let g;try{g=geometry();}catch{return result(current,'unknown-shot-geometry');}
  if([observed.ownerId,...observed.rawActiveIds,...observed.effectiveIds].some(id=>id!==null&&!g.projection.ids.includes(id)))return result(current,'observed-roster-mismatch');
  if(lastBasis!==null&&lastBasis!==g.basis){cancelPending();qualityGoal=null;framedSubjectId=null;}lastBasis=g.basis;
  if(pendingSubjectId!==eligible){pendingSubjectId=eligible;pendingSince=now;nextReviewAt=0;}
  if(!dt)return result(current,'zero-dt');
  if(now-pendingSince<cfg.confirmationMs)return result(current,'owner-confirmation');
  if(lastChange!==null&&now-lastChange<cfg.minimumHoldMs)return result(current,'shot-residence');
  if(now<nextReviewAt)return result(current,'framing-review-wait');nextReviewAt=now+cfg.reviewMs;
  const goal=qualityGoal?.owner===eligible&&qualityGoal.basis===g.basis?qualityGoal.pixels:g.preferred;
  const ctx={owner:eligible,weights:observed.weights,projection:g.projection,bounds:g.bounds,blockers:options.getBlockers??(()=>[]),contentRects:options.getContentRects??(()=>[]),measureVisibility};
  let actual,quality,selection,gate;
  try{
   gate=hiddenSpeakerCutGate({frame:current,owner:eligible,projection:g.projection,viewport:g.viewport,measureVisibility});
   if(gate.reason.startsWith('unknown-'))return result(current,'unknown-speaker-projection-hold',{metrics:{cutGate:gate}});
   actual=assessHybridFrame({...ctx,frame:current});quality=speakerFrameQuality({photo:actual.speaker,fraction:actual.fraction,bounds:g.bounds,targetPixels:goal,retained:appliedSubjectId===eligible});
   if(quality.framed&&actual.contentFits){framedSubjectId=eligible;return result(current,'already-well-framed',{metrics:{actual,quality}});}
   const speakerYaw=options.getSpeakerYaw(eligible);if(!finite(speakerYaw))return result(current,'unknown-speaker-yaw');
   selection=chooseHybridShot({...ctx,current,framing:'speaker',speakerYaw,candidatePitches:g.pitches});
  }catch{return result(current,'unknown-shot-geometry');}
  const best=[...selection.candidates].sort((a,b)=>(b.score+1.5*Math.min(b.speaker.diameter/g.preferred,1))-(a.score+1.5*Math.min(a.speaker.diameter/g.preferred,1)))[0]??null;
  if(!best)return result(current,'no-valid-front-shot-at-user-zoom',{metrics:{actual,quality,evaluated:selection.evaluated}});
  const framingChanged=Math.abs((current.focusAmount??0)-best.frame.focusAmount)>.01||best.frame.focusAmount&&current.focusId!==eligible;
  if(!framingChanged&&best.score-actual.score<.025&&actual.fraction>=.6){
   const limitedGoal=Math.min(g.preferred,best.speaker.diameter),limited=speakerFrameQuality({photo:actual.speaker,fraction:actual.fraction,bounds:g.bounds,targetPixels:limitedGoal,retained:appliedSubjectId===eligible});
   if(limited.framed&&actual.contentFits){qualityGoal={owner:eligible,basis:g.basis,pixels:limitedGoal};framedSubjectId=eligible;return result(current,'limited-useful-composition',{metrics:{actual,quality:limited}});}
  }
  let fresh;try{fresh=geometry();}catch{return result(current,'stale-shot-geometry');}
  if(fresh.basis!==g.basis||JSON.stringify(fresh.current)!==JSON.stringify(current)||!Object.is(best.frame.zoom,current.zoom))return result(current,'stale-shot');
  const proposal={kind:'cut',at:now,owner:eligible,observed:copy(observed),basis:g.basis,from:copy(current),frame:copy(best.frame),distanceDegrees:hybridDistance(current,best.frame,g.projection,eligible,g.viewport)*180/Math.PI,evaluated:selection.evaluated,beforeFraction:actual.fraction,...best};
  if(options.applyCutFrame(copy(best.frame),copy(proposal))===false){stats.refusals++;return result(current,'cut-refused',{target:copy(best.frame),metrics:{shot:proposal}});}
  lastChange=now;appliedSubjectId=framedSubjectId=eligible;appliedFrameRevision++;qualityGoal={owner:eligible,basis:g.basis,pixels:Math.min(g.preferred,best.speaker.diameter)};stats.cuts++;changes.push(copy(proposal));if(changes.length>128)changes.shift();
  return result(best.frame,'speaker-cut',{applied:true,target:copy(best.frame),metrics:{shot:proposal}});
 }
 function suspend(why='manual-browse'){suspended=String(why);cancelPending();}
 function resume(){suspended=null;cancelPending();lastBasis=null;}
 function rebuild(){cancelPending();lastBasis=null;qualityGoal=null;framedSubjectId=null;}
 function reset(){cancelPending();clock=null;lastCanonicalId=null;appliedSubjectId=framedSubjectId=null;lastChange=null;appliedFrameRevision=0;qualityGoal=null;lastBasis=null;lastObserved=null;lastResult=null;changes.length=0;stats.cuts=stats.refusals=stats.calls=stats.cancellations=0;}
 const getCutState=()=>copy({clock,lastCanonicalId,pendingSubjectId,pendingSince,appliedSubjectId,framedSubjectId,lastChange,appliedFrameRevision,qualityGoal});
 const framingStatus=()=>copy({pendingSubjectId,appliedSubjectId,framedSubjectId,appliedFrameRevision,transition:false,targetPixels:qualityGoal?.pixels??null});
 const snapshot=()=>copy({algorithm:'current-cache-close-cuts',...getCutState(),actualOwnerId:lastObserved?.ownerId??null,suspended,reason:lastResult?.reason??'not-stepped',lastObserved,lastResult,configuration:cfg,stats,changes});
 return Object.freeze({step,suspend,resume,reset,rebuild,snapshot,framingStatus,getCutState});
}
export default createCurrentCutsController;
