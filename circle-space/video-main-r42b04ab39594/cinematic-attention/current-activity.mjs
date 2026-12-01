/** Current measured activity plus an explicit all-silent calculation grace. */
const finite=Number.isFinite;
const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
function rawActive(v){if(typeof v==='boolean')return v;if(typeof v==='number'&&finite(v))return v>0;if(plain(v)){const a=v.active;if(typeof a==='boolean')return a;if(a===undefined){const n=v.level;if(typeof n==='number'&&finite(n))return n>0;}}throw TypeError('Activity entries require boolean, finite level, or active/level record.');}
export function createCurrentActivity(options={}){
 if(Object.hasOwn(options,'onsetMs')||Object.hasOwn(options,'releaseMs'))throw TypeError('Use explicit all-silent graceMs, not onset/release credit.');
 const{ids,memoryMs=8000,graceMs=2000}=options;
 if(!Array.isArray(ids))throw TypeError('Distinct typed roster required');const roster=[...ids];
 if(roster.some(id=>!(typeof id==='string'&&id.length||typeof id==='number'&&Number.isSafeInteger(id)))||new Set(roster).size!==roster.length)throw TypeError('Distinct string/safeinteger IDs required');
 if(!finite(memoryMs)||memoryMs<=0||!finite(graceMs)||graceMs<0)throw RangeError('Positive compatibility memoryMs and nonnegative graceMs required');
 const configuration=Object.freeze({ids:Object.freeze([...roster]),memoryMs,memoryPolicy:'current',graceMs,activityPolicy:'current-silence-grace-v1'}),known=new Set(roster);
 let raw=[],effective=[],starts=new Map(),clock=null,lastObservationAt=null,rawQuietSince=null,effectiveQuietSince=null,version=0;
 function time(now){if(!finite(now)||clock!==null&&now<clock)throw RangeError('Finite monotonic observation clock required');}
 function commit(now,nextRaw,observed){
  const nextRawQuiet=nextRaw.length?null:rawQuietSince??(observed?now:null);
  const held=!nextRaw.length&&effective.length&&nextRawQuiet!==null&&now-nextRawQuiet<graceMs;
  const nextEffective=nextRaw.length?[...nextRaw]:held?[...effective]:[];
  const priorExpired=!raw.length&&rawQuietSince!==null&&now-rawQuietSince>=graceMs;
  const nextStarts=new Map(nextEffective.map(id=>[id,!priorExpired&&starts.has(id)?starts.get(id):now]));
  const nextEffectiveQuiet=nextEffective.length?null:effectiveQuietSince??(effective.length&&nextRawQuiet!==null?nextRawQuiet+graceMs:observed?now:null);
  if([...nextStarts.values()].some(at=>!finite(now-at))||nextEffectiveQuiet!==null&&!finite(nextEffectiveQuiet))throw RangeError('Derived bout clock overflows');
  const same=(a,b)=>a.length===b.length&&a.every((id,i)=>Object.is(id,b[i]));
  if(!same(raw,nextRaw)||!same(effective,nextEffective)||nextEffective.length&&clock!==now)version++;
  raw=[...nextRaw];effective=nextEffective;starts=nextStarts;rawQuietSince=nextRawQuiet;effectiveQuietSince=nextEffectiveQuiet;clock=now;if(observed)lastObservationAt=now;return snapshot();
 }
 function snapshot(){const bouts=effective.map(id=>({id,boutStartedAt:starts.get(id),boutAgeMs:clock-starts.get(id)})),graceHeldIds=raw.length?[]:[...effective];return{roster:[...roster],rawActiveIds:[...raw],rawQuietSince,effectiveIds:[...effective],effectiveQuietSince,graceHeldIds,graceRemainingMs:graceHeldIds.length?Math.max(0,graceMs-(clock-rawQuietSince)):0,bouts,boutAgeMs:bouts.length===1?bouts[0].boutAgeMs:0,boutStartedAt:bouts.length===1?bouts[0].boutStartedAt:null,weights:bouts.map(b=>({id:b.id,weight:1/bouts.length,speakingMs:0,boutAgeMs:b.boutAgeMs})),version,now:clock,lastObservationAt};}
 function update({now,activity}={}){
  time(now);let entries;if(activity instanceof Map)entries=[...Map.prototype.entries.call(activity)];else if(plain(activity)){const keys=Reflect.ownKeys(activity);for(const id of keys)if(!known.has(id))throw RangeError('Activity outside fixed roster');entries=keys.map(id=>[id,activity[id]]);}else throw TypeError('Complete Map/plain activity required');
  for(const[id]of entries)if(!known.has(id))throw RangeError('Activity outside fixed roster');const values=new Map(entries.map(([id,v])=>[id,rawActive(v)]));
  return commit(now,roster.filter(id=>values.get(id)??false),true);
 }
 function advance(now){time(now);return commit(now,raw,false);}
 return Object.freeze({update,advance,snapshot,configuration});
}
export const createSteadyActivity=createCurrentActivity;
