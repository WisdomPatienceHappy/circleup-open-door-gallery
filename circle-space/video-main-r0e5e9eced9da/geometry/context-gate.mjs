/** A camera-free, source-free decision gate. The host supplies neutral joined geometry. */
const finite=Number.isFinite;
const modeOK=x=>x==='orbit'||x==='cuts';
const epochOK=x=>typeof x==='string'||Number.isSafeInteger(x);

export function measureJoinedContext({ids,photos,bounds}){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||!Array.isArray(photos)||photos.length!==ids.length)throw TypeError('Complete distinct joined roster/photo sample required');
  const width=bounds?.right-bounds?.left,height=bounds?.bottom-bounds?.top;
  if(![bounds?.left,bounds?.right,bounds?.top,bounds?.bottom,width,height].every(finite)||width<=0||height<=0)throw RangeError('Finite positive usable bounds required');
  const byId=new Map();
  for(const p of photos){
    if(!p||!ids.includes(p.id)||byId.has(p.id)||typeof p.visible!=='boolean')throw TypeError('Known distinct actual photo projections required');
    if(p.visible&&(![p.x,p.y,p.diameter].every(finite)||p.diameter<=0))throw RangeError('Visible raw photos require finite positive geometry');
    byId.set(p.id,p);
  }
  const available=ids.map(id=>byId.get(id)).filter(p=>p.visible),unprojectedIds=ids.filter(id=>!byId.get(id).visible);
  const envelope=available.length?{left:Math.min(...available.map(p=>p.x-p.diameter/2)),right:Math.max(...available.map(p=>p.x+p.diameter/2)),top:Math.min(...available.map(p=>p.y-p.diameter/2)),bottom:Math.max(...available.map(p=>p.y+p.diameter/2))}:null;
  const largestDiameter=available.length?Math.max(...available.map(p=>p.diameter)):null,limitingAxis=Math.min(width,height);
  return {ratio:largestDiameter===null?null:largestDiameter/limitingAxis,largestDiameter,limitingAxis,width,height,availablePhotos:available.length,unprojectedIds,envelope,
    envelopeRatio:envelope?Math.max((envelope.right-envelope.left)/width,(envelope.bottom-envelope.top)/height):null,
    wholeCircleFits:unprojectedIds.length===0&&envelope.left>=bounds.left&&envelope.right<=bounds.right&&envelope.top>=bounds.top&&envelope.bottom<=bounds.bottom};
}

/** Thresholds are explicit trial inputs, never inferred from a literal zoom percentage. */
export function createContextGate({enterRatio,exitRatio,settleMs=150,initial='orbit'}={}){
  if(![enterRatio,exitRatio,settleMs].every(finite)||exitRatio<0||enterRatio<=exitRatio||settleMs<0||!modeOK(initial))throw RangeError('Ordered finite thresholds and known initial treatment required');
  let mode=initial,ratio=null,epoch=null,clock=null,lastMeasuredAt=null,pending=null,since=null,interacting=false,eligible=true,version=0,reason='no-measurement';
  const time=now=>{if(!finite(now)||clock!==null&&now<clock)throw RangeError('Monotonic context clock required');};
  const snapshot=()=>({mode,ratio,epoch,clock,lastMeasuredAt,pending,pendingSince:since,interacting,eligible,version,reason});
  function update(input,measured){
    const now=input?.now;time(now);
    const nextRatio=measured?input.ratio:ratio,nextEpoch=measured?(input.epoch??0):epoch,nextInteracting=input.interacting??interacting,nextEligible=input.eligible??eligible;
    if(nextRatio!==null&&(!finite(nextRatio)||nextRatio<0)||measured&&!epochOK(nextEpoch)||typeof nextInteracting!=='boolean'||typeof nextEligible!=='boolean')throw TypeError('Finite nonnegative ratio or unknown, primitive epoch and boolean fences required');
    if(measured){if(nextEpoch!==epoch){pending=null;since=null;}ratio=nextRatio;epoch=nextEpoch;lastMeasuredAt=now;}
    clock=now;interacting=nextInteracting;eligible=nextEligible;
    const desired=ratio===null?mode:ratio>=enterRatio?'cuts':ratio<=exitRatio?'orbit':mode,fenced=interacting||!eligible;
    if(ratio===null){pending=null;since=null;reason='unknown-context';return snapshot();}
    if(desired===mode){pending=null;since=null;reason='hysteresis-hold';return snapshot();}
    if(pending!==desired){pending=desired;since=null;}
    if(fenced){since=null;reason=interacting?'gesture-deferred':'view-fenced';return snapshot();}
    if(since===null)since=now;
    if(now-since>=settleMs){mode=pending;pending=null;since=null;version++;reason='context-committed';}
    else reason='settling';
    return snapshot();
  }
  return Object.freeze({observe:input=>update(input,true),advance:input=>update(input,false),snapshot,
    adopt({now,mode:next}){time(now);if(!modeOK(next))throw TypeError('Known explicit treatment required');if(next!==mode)version++;mode=next;clock=now;pending=null;since=null;reason='explicit-adoption';return snapshot();},
    configuration:Object.freeze({enterRatio,exitRatio,settleMs,initial})});
}
