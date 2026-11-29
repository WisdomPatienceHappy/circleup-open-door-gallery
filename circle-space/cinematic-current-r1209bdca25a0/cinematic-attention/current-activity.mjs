/** Equal weights over ONLY the latest complete measured activity observation. */
const finite=Number.isFinite;
const plain=value=>value!==null&&typeof value==='object'&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
function rawActive(value){
 if(typeof value==='boolean')return value;
 if(typeof value==='number'&&finite(value))return value>0;
 if(plain(value)){
  const active=value.active;
  if(typeof active==='boolean')return active; // Do not inspect amplitude/future metadata.
  if(active===undefined){const level=value.level;if(typeof level==='number'&&finite(level))return level>0;}
 }
 throw TypeError('Activity entries require a boolean, finite level, or active/level record.');
}
export function createCurrentActivity(options={}){
 if(Object.hasOwn(options,'onsetMs')||Object.hasOwn(options,'releaseMs'))throw TypeError('Current activity has no onset or release-grace credit.');
 const {ids,memoryMs=8000}=options;
 if(!Array.isArray(ids))throw TypeError('A distinct typed roster is required.');
 const roster=[...ids];
 if(roster.some(id=>!(typeof id==='string'&&id.length||typeof id==='number'&&Number.isSafeInteger(id)))||new Set(roster).size!==roster.length)throw TypeError('A distinct typed roster of nonempty strings or safe integers is required.');
 // Compatibility metadata only. No historical window or decay is retained.
 if(!finite(memoryMs)||memoryMs<=0)throw RangeError('memoryMs must be finite and positive.');
 const known=new Set(roster),configuration=Object.freeze({ids:Object.freeze([...roster]),memoryMs,memoryPolicy:'current'});
 let active=roster.map(()=>false),clock=null,version=0,rawQuietSince=null;
 function snapshot(){
  const rawActiveIds=roster.filter((id,i)=>active[i]),weight=rawActiveIds.length?1/rawActiveIds.length:0;
  return{roster:[...roster],rawActiveIds,rawQuietSince,effectiveIds:[...rawActiveIds],weights:rawActiveIds.map(id=>({id,weight,speakingMs:0})),version,now:clock};
 }
 function validateTime(now){if(!finite(now)||clock!==null&&now<clock)throw RangeError('A finite monotonic observation clock is required.');}
 function update({now,activity}={}){
  validateTime(now);let entries;
  if(activity instanceof Map)entries=[...Map.prototype.entries.call(activity)];
  else if(plain(activity)){
   const keys=Reflect.ownKeys(activity);for(const id of keys)if(!known.has(id))throw RangeError('Activity ID is outside the fixed roster.');
   entries=keys.map(id=>[id,activity[id]]);
  }else throw TypeError('Activity must be a complete Map or plain participant record.');
  for(const[id]of entries)if(!known.has(id))throw RangeError('Activity ID is outside the fixed roster.');
  const observed=new Map(entries.map(([id,value])=>[id,rawActive(value)])),next=roster.map(id=>observed.get(id)??false);
  // Validation completes before any state changes. Missing IDs are now inactive.
  if(next.some((v,i)=>v!==active[i]))version++;
  rawQuietSince=next.some(Boolean)?null:rawQuietSince??now;
  active=next;clock=now;return snapshot();
 }
 /** Causal zero-order hold; time passage is not a fabricated inactive sample. */
 function advance(now){validateTime(now);clock=now;return snapshot();}
 return Object.freeze({update,advance,snapshot,configuration});
}
export const createSteadyActivity=createCurrentActivity;
