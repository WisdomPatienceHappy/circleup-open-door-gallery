/** Count-only evidence reconciliation. No clock advance, actor, media or Scene ownership. */
const copy=value=>structuredClone(value);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&!(value instanceof Map)&&!(value instanceof Set);
const fail=message=>{throw new TypeError(message);};
const id=value=>{if(typeof value!=='string'||!value.length)fail('Participant IDs must be nonempty strings.');return value;};
const optionalId=value=>value===null?null:id(value);
const list=(value,name)=>{if(!Array.isArray(value))fail(name+' must be an array.');return value;};
const instant=(value,now,name)=>{if(!Number.isFinite(value)||value<0||value>now)fail(name+' must be finite, nonnegative and no later than now.');return value;};
function levels(value,name){
 if(!record(value))fail(name+' must be an activity record.');
 for(const [key,v]of Object.entries(value)){id(key);if(!record(v)||typeof v.active!=='boolean'||!Number.isFinite(v.level)||v.level<0||v.level>1)fail(name+' requires bounded levels and boolean active flags.');}
 return value;
}
function history(value,name,now,check){
 let previous=0;
 return list(value,name).map((event,index)=>{if(!record(event))fail(name+' entries must be records.');const at=instant(event.at,now,name+'.at');if(index&&at<previous)fail(name+' must be ordered by observed time.');previous=at;check(event);return event;});
}
/**
 * Input uses the actual Scene evidence tuple; each history retains its absolute logical at.
 * Current activity is completed, but historical levels/rows are ONLY filtered, never filled.
 * Callers detect unchanged ordered roster before invoking this helper; it creates no epoch.
 */
export function filterRosterEvidence(input){
 if(!record(input))fail('A roster evidence tuple is required.');
 const {ids,now,activity={},pastInputs=[],durationHistory=[],canonicalOwnerHistory=[],heardIds=[],speaker=null,holder=null,focusRefs=[],focusId=null,focusAmount=0,focusAnchor=null}=input;
 const ordered=list(ids,'ids').map(id),known=new Set(ordered);if(known.size!==ordered.length)fail('Participant IDs must be distinct.');
 instant(now,now,'now');levels(activity,'activity');optionalId(speaker);optionalId(holder);optionalId(focusId);
 if(!Number.isFinite(focusAmount)||focusAmount<0||focusAmount>1)fail('focusAmount must be within0..1.');
 if(focusAnchor!==null&&(!record(focusAnchor)||![focusAnchor.x,focusAnchor.y].every(Number.isFinite)))fail('focusAnchor must be null or a finite x/y record.');
 const filteredLevels=sample=>Object.fromEntries(Object.entries(sample).filter(([key])=>known.has(key)).map(([key,v])=>[key,copy(v)]));
 const past=history(pastInputs,'pastInputs',now,event=>{
  if(event.kind==='activity')levels(event.levels,'pastInputs.levels');
  else if(event.kind==='owner')optionalId(event.id);
  else fail('pastInputs requires activity or owner events.');
 }).filter(event=>event.kind==='activity'||event.id===null||known.has(event.id)).map(event=>event.kind==='activity'?{...copy(event),levels:filteredLevels(event.levels)}:copy(event));
 const durations=history(durationHistory,'durationHistory',now,event=>{
  const seen=new Set();for(const row of list(event.rows,'durationHistory.rows')){if(!Array.isArray(row)||row.length!==2||typeof row[1]!=='boolean')fail('Duration rows require [id,boolean].');id(row[0]);if(seen.has(row[0]))fail('Duration row IDs must be distinct.');seen.add(row[0]);}
 }).map(event=>{const rows=event.rows.filter(([key])=>known.has(key)).map(row=>row.slice());return{...copy(event),rows,key:JSON.stringify(rows)};});
 const owners=history(canonicalOwnerHistory,'canonicalOwnerHistory',now,event=>optionalId(event.id)).filter(event=>event.id===null||known.has(event.id)).map(copy);
 const heard=list(heardIds,'heardIds').map(id);if(new Set(heard).size!==heard.length)fail('heardIds must be distinct.');
 const weightById=new Map();for(const ref of list(focusRefs,'focusRefs')){if(!record(ref)||!Number.isFinite(ref.weight)||ref.weight<0)fail('Focus refs require nonnegative finite weights.');id(ref.id);if(known.has(ref.id)){const weight=(weightById.get(ref.id)??0)+ref.weight;if(!Number.isFinite(weight))fail('Focus weight sum must remain finite.');weightById.set(ref.id,weight);}}
 const positive=ordered.filter(key=>(weightById.get(key)??0)>0),total=positive.reduce((sum,key)=>sum+weightById.get(key),0);if(!Number.isFinite(total))fail('Focus weight sum must remain finite.');
 const refs=positive.map(key=>({id:key,weight:weightById.get(key)/total})),hasFocus=refs.length>0;
 return {
  ids:ordered.slice(),now,
  activity:Object.fromEntries(ordered.map(key=>[key,Object.hasOwn(activity,key)?copy(activity[key]):{level:0,active:false}])),
  pastInputs:past,durationHistory:durations,canonicalOwnerHistory:owners,heardIds:heard.filter(key=>known.has(key)),
  speaker:speaker!==null&&known.has(speaker)?speaker:null,holder:holder!==null&&known.has(holder)?holder:null,
  focusRefs:refs,focusId:hasFocus&&focusId!==null&&known.has(focusId)?focusId:null,focusAmount:hasFocus?focusAmount:0,focusAnchor:hasFocus?copy(focusAnchor):null
 };
}
