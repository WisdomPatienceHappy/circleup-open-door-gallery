/** Rehydrate only caller-injected evidence helpers. No Scene/controller/media/clock ownership. */
const names=['createConversationFocus','createExponentialActivity','createRollingActivity','createCurrentActivity','createPauseDisplay','createSpeakerOwner'];
const copy=value=>structuredClone(value),record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&!(value instanceof Map)&&!(value instanceof Set);
function fail(message){throw new TypeError(message);}
function prepare(evidence,memoryMs,memoryPolicy,factories){
 if(!record(evidence)||!record(factories)||names.some(name=>typeof factories[name]!=='function'))fail('Filtered evidence and all six helper factories are required.');
 if(!Number.isFinite(memoryMs)||memoryMs<=0||!['current','rolling','exponential'].includes(memoryPolicy))fail('Positive memoryMs and current/rolling/exponential memoryPolicy required.');
 const {ids,now,activity,pastInputs,durationHistory,canonicalOwnerHistory}=evidence;
 if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string'||!id.length)||new Set(ids).size!==ids.length)fail('Distinct nonempty string IDs required.');
 if(!Number.isFinite(now)||now<0)fail('Finite nonnegative logical now required.');const known=new Set(ids);
 const owner=id=>{if(id!==null&&!known.has(id))fail('Owner evidence must already be filtered to the new roster.');};
 const levels=value=>{if(!record(value))fail('Filtered activity record required.');for(const [id,v]of Object.entries(value))if(!known.has(id)||!record(v)||typeof v.active!=='boolean'||!Number.isFinite(v.level)||v.level<0||v.level>1)fail('Filtered bounded activity and boolean active flags required.');};
 const history=(rows,check)=>{if(!Array.isArray(rows))fail('Filtered history arrays required.');let previous=0;for(let i=0;i<rows.length;i++){const e=rows[i];if(!record(e)||!Number.isFinite(e.at)||e.at<0||e.at>now||i&&e.at<previous)fail('History must be monotonic past/current logical evidence.');previous=e.at;check(e);}};
 levels(activity);if(ids.some(id=>!Object.hasOwn(activity,id)))fail('Current activity must include every roster ID.');
 history(pastInputs,e=>{if(e.kind==='activity')levels(e.levels);else if(e.kind==='owner')owner(e.id);else fail('Only observed activity/owner inputs accepted.');});
 history(canonicalOwnerHistory,e=>owner(e.id));
 history(durationHistory,e=>{if(!Array.isArray(e.rows))fail('Duration rows required.');const seen=new Set();for(const row of e.rows){if(!Array.isArray(row)||row.length!==2||!known.has(row[0])||typeof row[1]!=='boolean'||seen.has(row[0]))fail('Filtered distinct [id,boolean] duration rows required.');seen.add(row[0]);}});
 return copy({ids,now,activity,pastInputs,durationHistory,canonicalOwnerHistory});
}
export function rebuildRosterAttention(evidence,{memoryMs=8000,memoryPolicy='current',factories}={}){
 const e=prepare(evidence,memoryMs,memoryPolicy,factories),roster=()=>({ids:e.ids.slice()});
 const conversationFocus=factories.createConversationFocus();
 const steadyActivity=factories.createExponentialActivity({...roster(),memoryMs:8000});
 const makeExposure=memoryPolicy==='current'?factories.createCurrentActivity:memoryPolicy==='rolling'?factories.createRollingActivity:factories.createExponentialActivity;
 const exposureActivity=makeExposure({...roster(),memoryMs,...(memoryPolicy==='current'?{graceMs:2000}:{})});
 const visualPause=factories.createPauseDisplay({...roster(),graceMs:2000}),inputOwner=factories.createSpeakerOwner();
 for(const [helper,methods]of [[conversationFocus,['observe','update','snapshot']],[steadyActivity,['update','snapshot']],[exposureActivity,['update','snapshot']],[visualPause,['update','sample']],[inputOwner,['update','snapshot']]])if(!helper||methods.some(method=>typeof helper[method]!=='function'))fail('Factory must return the actual helper method contract.');
 for(const sample of e.durationHistory){const observed=()=>({now:sample.at,activity:new Map(sample.rows.map(row=>row.slice()))});steadyActivity.update(observed());exposureActivity.update(observed());}
 const events=[...e.pastInputs.filter(event=>event.kind==='activity'),...e.canonicalOwnerHistory.map(event=>({...event,kind:'owner'}))].sort((a,b)=>a.at-b.at||(a.kind===b.kind?0:a.kind==='activity'?-1:1));
 for(const event of events)if(event.kind==='activity')conversationFocus.update({now:event.at,activity:copy(event.levels)});else conversationFocus.observe(event.id,event.at);
 for(const event of e.pastInputs)if(event.kind==='activity'){visualPause.update({now:event.at,activity:copy(event.levels)});inputOwner.update({now:event.at,activity:copy(event.levels)});}
 // A final actual current observation integrates only the previous observed interval.
 // Exponential D has no advance() API; using update() also makes all helpers agree at now.
 for(const helper of [conversationFocus,steadyActivity,exposureActivity,visualPause,inputOwner])helper.update({now:e.now,activity:copy(e.activity)});
 return {conversationFocus,steadyActivity,exposureActivity,visualPause,inputOwner};
}
