/** Presentation-only release tails. Never feeds the source, recorder or camera. */
export function createPauseDisplay({ids=[],graceMs=2000}={}){
 if(!Array.isArray(ids)||new Set(ids).size!==ids.length||ids.some(id=>!(typeof id==='string'&&id.length||typeof id==='number'&&Number.isSafeInteger(id))))throw TypeError('Distinct typed participant IDs required');
 if(!Number.isFinite(graceMs)||graceMs<0)throw RangeError('Finite nonnegative visual grace required');
 const roster=[...ids],known=new Set(roster),state=new Map(roster.map(id=>[id,{active:false,level:0,lastLevel:0,inactiveSince:null,tailWeight:1}]));let clock=null;
 const time=now=>{if(!Number.isFinite(now)||clock!==null&&now<clock)throw RangeError('Monotonic visual observation clock required');};
 function update({now,activity}={}){
  time(now);const entries=activity instanceof Map?[...activity]:activity&&typeof activity==='object'&&!Array.isArray(activity)?Object.entries(activity):null;
  if(!entries)throw TypeError('Complete measured participant activity required');
  const rows=new Map();for(const[id,v]of entries){if(!known.has(id))throw RangeError('Unknown visual participant');if(!v||typeof v.active!=='boolean'||!Number.isFinite(v.level)||v.level<0||v.level>1)throw TypeError('Actual active flag and bounded level required');rows.set(id,{active:v.active,level:v.level});}
  const anyRaw=roster.some(id=>rows.get(id)?.active);
  for(const id of roster){const old=state.get(id),raw=rows.get(id)??{active:false,level:0};state.set(id,{...raw,lastLevel:raw.active?raw.level:old.lastLevel,inactiveSince:raw.active?null:old.active?now:old.inactiveSince,tailWeight:raw.active?1:Math.min(old.active?1:old.tailWeight,anyRaw?.5:1)});}
  clock=now;return sample(now);
 }
 function sample(now){
  time(now);clock=now;const activity=new Map(),rawActiveIds=[],graceHeldIds=[];
  for(const id of roster){const s=state.get(id),age=s.inactiveSince===null?Infinity:Math.max(0,now-s.inactiveSince),held=!s.active&&age<graceMs,fade=held?(age<=graceMs/2?1:Math.max(0,(graceMs-age)/(graceMs/2))):0;
   const displayWeight=s.active?1:fade*s.tailWeight,displayActive=s.active||held;
   if(s.active)rawActiveIds.push(id);if(held)graceHeldIds.push(id);
   activity.set(id,{active:s.active,level:s.level,displayActive,displayLevel:s.active?s.level:held?s.lastLevel:0,displayWeight,graceHeld:held});
  }
  return{now,rawActiveIds,graceHeldIds,activity};
 }
 return Object.freeze({update,sample,configuration:Object.freeze({ids:Object.freeze(roster),graceMs})});
}
