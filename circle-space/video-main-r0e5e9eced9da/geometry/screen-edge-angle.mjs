const RAD=Math.PI/180;
/** Lowest witnessed passing elevation at held zoom and yaw. No visibility score,
 * speech weights, portrait occlusion, camera writes or zoom authority. */
export function lowestScreenEdgeAngle({yaw,zoom,minPitch=5*RAD,maxPitch=45*RAD,measure,step=RAD,refinements=8}={}){
 if(![yaw,zoom,minPitch,maxPitch,step].every(Number.isFinite)||zoom<=0||minPitch<0||maxPitch<minPitch||step<=0||!Number.isInteger(refinements)||refinements<0||refinements>16||typeof measure!=='function')throw RangeError('Finite ordered screen-angle search required');
 const samples=[];
 function at(pitch){const m=measure({yaw,pitch,zoom});if(!m||!Number.isInteger(m.unprojected)||m.unprojected<0||!Number.isFinite(m.overflowPx)||m.overflowPx<0)throw TypeError('Actual finite screen support measurement required');const row={pitch,...m,fits:m.unprojected===0&&m.overflowPx<=1e-7};samples.push(row);return row;}
 let last=at(minPitch);if(last.fits)return{...last,reason:'minimum-fits',samples:samples.length,search:'ascending witnessed samples; no global monotonicity claim'};
 const count=Math.ceil((maxPitch-minPitch)/step);
 for(let i=1;i<=count;i++){
  const next=at(Math.min(maxPitch,minPitch+i*step));
  if(next.fits){let fail=last.pitch,pass=next;for(let j=0;j<refinements;j++){const mid=at((fail+pass.pitch)/2);if(mid.fits)pass=mid;else fail=mid.pitch;}return{...pass,reason:'lowest-witnessed-screen-fit',samples:samples.length,bracket:{fail,pass:pass.pitch},search:'first sampled passing interval refined; narrow unsampled windows not excluded'};}
  last=next;
 }
 const best=[...samples].sort((a,b)=>a.unprojected-b.unprojected||a.overflowPx-b.overflowPx||a.pitch-b.pitch)[0];return{...best,reason:'no-fitting-angle-in-sampled-bank',samples:samples.length,search:'finite ascending bank; no universal infeasibility claim'};
}

/** Prefer the user's open rest. If it cannot fit at held scale, choose the
 * highest witnessed fitting pitch below rest; only then test higher pitches.
 * This is finite endpoint evidence, not a proof of route/global feasibility. */
export function preferredScreenEdgeAngle({yaw,zoom,preferredPitch=30*RAD,minPitch=5*RAD,maxPitch=45*RAD,measure,step=RAD}={}){
 if(![yaw,zoom,preferredPitch,minPitch,maxPitch,step].every(Number.isFinite)||zoom<=0||minPitch<0||minPitch>maxPitch||step<=0||typeof measure!=='function')throw RangeError('Finite preferred screen angle required');
 const rest=Math.max(minPitch,Math.min(maxPitch,preferredPitch)),samples=[];
 const at=pitch=>{const m=measure({yaw,zoom,pitch});if(!m||!Number.isInteger(m.unprojected)||m.unprojected<0||!Number.isFinite(m.overflowPx)||m.overflowPx<0)throw TypeError('Actual finite screen support required');const row={pitch,...m,fits:m.unprojected===0&&m.overflowPx<=1e-7};samples.push(row);return row;};
 const result=(m,reason)=>({...m,reason,samples:samples.length,search:'preferred rest, descending bank, then ascending recovery; sampled endpoints only'});
 let row=at(rest);if(row.fits)return result(row,'preferred-rest-fits');
 for(let p=rest-step;p>minPitch;p-=step){row=at(p);if(row.fits)return result(row,'highest-witnessed-fit-below-rest');}
 if(rest>minPitch){row=at(minPitch);if(row.fits)return result(row,'minimum-only-fit');}
 for(let p=rest+step;p<maxPitch;p+=step){row=at(p);if(row.fits)return result(row,'higher-pitch-required-for-screen-fit');}
 if(rest<maxPitch){row=at(maxPitch);if(row.fits)return result(row,'maximum-only-fit');}
 const best=samples.sort((a,b)=>a.unprojected-b.unprojected||a.overflowPx-b.overflowPx||Math.abs(a.pitch-rest)-Math.abs(b.pitch-rest))[0];return result(best,'no-fitting-angle-in-sampled-bank');
}
