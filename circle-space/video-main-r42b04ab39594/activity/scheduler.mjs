/** Host-private finite-utterance scheduler. Only starts due NOW leave this closure. */
const MODES=new Set(['natural','pair','overlap','silence','varied']);
const KINDS=new Set(['statement','reply','interjection']);
const randomFor=seed=>{let a=seed>>>0;return()=>{a=(a+0x6D2B79F5)|0;let t=Math.imul(a^(a>>>15),1|a);t^=t+Math.imul(t^(t>>>7),61|t);return((t^(t>>>14))>>>0)/4294967296;};};
export function createUtteranceScheduler({participants,seed=17}={}){
 if(!Array.isArray(participants)||participants.length<2||participants.length>18)throw RangeError('Use 2–18 participants.');
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw RangeError('Seed must be an unsigned32 integer.');
 const unique=new Set();
 const people=participants.map(p=>{
  if(typeof p?.id!=='string'||!p.id.trim()||unique.has(p.id))throw TypeError('Unique nonempty participant IDs required.');unique.add(p.id);
  if(!Array.isArray(p.clips)||!p.clips.length||p.clips.length>12)throw RangeError('Use1–12 finite clips per participant.');
  const keys=new Set();
  const clips=p.clips.map(c=>{
   if(typeof c?.key!=='string'||!c.key.trim()||keys.has(c.key)||!KINDS.has(c.kind))throw TypeError('Unique clip keys and known kinds required.');keys.add(c.key);
   if(!Number.isFinite(c.durationMs)||c.durationMs<250||c.durationMs>6000)throw RangeError('Each utterance must contain250–6000ms of PCM.');
   return{key:c.key,kind:c.kind,durationMs:c.durationMs};
  });return{id:p.id,clips};
 });
 const ids=people.map(p=>p.id),byId=new Map(people.map(p=>[p.id,p]));
 let rng,mode='natural',pending=[],notBefore=0,last=0,bag=[],cycle=0,primaryOrdinal=0,cycleStarts=0,motifs=[],pairBouts=0,overlapBouts=0,serial=0,variedTurns=0;
 let lastPrimaryId=null,manualSkipCount=0,coverageInterrupted=false;
 const shuffle=values=>{const a=[...values];for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 const between=(a,b)=>a+rng()*(b-a);
 const clip=(id,kind)=>{const all=byId.get(id).clips,matching=all.filter(c=>c.kind===kind),choices=matching.length?matching:all;return choices[Math.floor(rng()*choices.length)];};
 function add(id,kind,at,{primary=true,cycle:observedCycle=null}={}){const c=clip(id,kind);pending.push({id,key:c.key,at,serial:serial++,primary,cycle:observedCycle});return at+c.durationMs;}
 function setup(now){pending=[];notBefore=last=now;bag=[];cycle=primaryOrdinal=cycleStarts=0;motifs=[];pairBouts=overlapBouts=serial=variedTurns=0;coverageInterrupted=false;}
 function observedTime(now){if(!Number.isFinite(now)||now<0)throw RangeError('Finite nonnegative observed audio time required.');}
 function setScenario(next,now=last){if(!MODES.has(next))throw RangeError('Unknown conversation scenario.');observedTime(now);if(now<last)throw RangeError('Observed audio time must be monotonic.');mode=next;setup(now);}
 function reset(now=0){observedTime(now);rng=randomFor(seed);lastPrimaryId=null;manualSkipCount=0;setup(now);}
 // Bouts never cross a bag boundary or begin before all prior jobs/sources drain.
 // Bag selection stays private; audit counters increment only for emitted starts.
 function takePrimary(count){if(!bag.length){bag=shuffle(ids);cycle++;cycleStarts=0;}return bag.splice(0,Math.min(count,bag.length));}
 function makeVariedBout(now,forced=null){
  const [id]=forced?[forced.id]:takePrimary(1),boutCycle=forced?forced.cycle:cycle,draw=rng(),[lo,hi]=draw<.12?[2000,6000]:draw<.32?[8000,18000]:draw<.92?[20000,45000]:[45000,75000],target=between(lo,hi),turnId=++variedTurns,start=forced?now:now+between(120,400),all=byId.get(id).clips;
  let at=start,end=start,lastKey=null,index=0;
  // At least250ms of PCM plus breaths per job: hard finite work/memory bound.
  while(index<256){
   if(index)at=end+between(100,280)+(rng()<.08?between(250,500):0);
   const available=hi-(at-start);let choices=all.filter(c=>c.durationMs<=available);
   if(!choices.length)break;
   const other=choices.filter(c=>c.key!==lastKey);if(other.length)choices=other;
   const wanted=index%2?'reply':'statement',preferred=choices.filter(c=>c.kind===wanted);if(preferred.length)choices=preferred;
   const c=choices[Math.floor(rng()*choices.length)];
   pending.push({id,key:c.key,at,serial:serial++,primary:index===0,cycle:boutCycle,turnId,turnClipIndex:index,continuation:index>0,...(forced?{manualNext:forced.manualNext}:{})});
   end=at+c.durationMs;lastKey=c.key;index++;
   if(end-start>=target)break;
  }
  // Other-person replies/interjections are secondary, not extra primary bag picks.
  const others=ids.filter(x=>x!==id);let tail=end;
  if(index&&rng()<.65){const other=others[Math.floor(rng()*others.length)],overlap=rng()<.6,kind=overlap?'interjection':'reply',c=clip(other,kind),when=overlap?start+between(.3,.75)*(end-start):end+between(180,600);pending.push({id:other,key:c.key,at:when,serial:serial++,primary:false,cycle:boutCycle,turnId,turnClipIndex:null,continuation:false,...(forced?{manualNext:forced.manualNext}:{})});tail=Math.max(tail,when+c.durationMs);}
  notBefore=tail+between(450,1600)+(rng()<.1?between(1000,2400):0);
 }
 function makeBout(now){
  if(mode==='varied'){makeVariedBout(now);return;}
  if(mode==='pair'){
   const a=ids[0],b=ids[1];let end=add(a,'statement',now+150),bAt=end+between(180,450);end=add(b,'reply',bAt);
   if(ids.length>2&&pairBouts%2===0)add(ids[2+Math.floor(pairBouts/2)%(ids.length-2)],'interjection',bAt+450,{primary:false});
   end=add(a,'reply',end+between(180,450));end=add(b,'statement',end+between(180,450));notBefore=end+between(350,850);pairBouts++;return;
  }
  if(mode==='overlap'){
   const chosen=takePrimary(overlapBouts++%2===0?2:3);let end=now;
   chosen.forEach((id,i)=>{end=Math.max(end,add(id,'reply',now+i*260,{cycle}));});notBefore=end+between(350,750);return;
  }
  if(!motifs.length)motifs=shuffle(['dialogue','interruption','triple','quiet','single']);const motif=motifs.shift();
  if(motif==='quiet'){notBefore=now+between(1200,2400);return;}
  const wanted=motif==='triple'?3:motif==='single'?1:2,chosen=takePrimary(wanted),[a,b]=chosen;let end;
  if(motif==='triple'){
   end=now;chosen.forEach((id,i)=>{end=Math.max(end,add(id,'reply',now+i*280,{cycle}));});
  }else if(motif==='dialogue'&&b){
   end=add(a,'statement',now+100,{cycle});end=add(b,'reply',end+between(160,500),{cycle});end=add(a,'reply',end+between(160,500),{primary:false,cycle});
  }else if(motif==='interruption'&&b){
   end=add(a,'statement',now+100,{cycle});const interjectEnd=add(b,'interjection',now+800,{cycle});end=add(b,'reply',Math.max(end,interjectEnd)+250,{primary:false,cycle});
  }else end=add(a,'statement',now+between(100,400),{cycle});
  notBefore=end+between(300,900);
 }
 function skipToNext(now,{excludeId=null}={}){
  observedTime(now);if(now<last)throw RangeError('Observed audio time must be monotonic.');
  if(excludeId!==null&&!unique.has(excludeId))throw RangeError('Excluded ID must be configured or null.');
  if(mode==='silence')return{accepted:false,reason:'silence'};
  const excluded=excludeId??lastPrimaryId;let selected,selectedCycle=null;
  if(mode==='pair')selected=[...pending.filter(j=>j.primary).map(j=>j.id),...ids.slice(0,2)].find(id=>ids.slice(0,2).includes(id)&&id!==excluded);
  else{
   // Reclaim only primary slots selected privately but never emitted. Secondary
   // replies/continuations never owed a bag slot and are discarded explicitly.
   const owed=[...new Set(pending.filter(j=>j.primary&&j.cycle===cycle).map(j=>j.id))];
   bag=[...owed,...bag.filter(id=>!owed.includes(id))];
   if(!bag.length){bag=shuffle(ids);cycle++;cycleStarts=0;}
   const index=bag.findIndex(id=>id!==excluded);
   if(index>=0){selected=bag.splice(index,1)[0];selectedCycle=cycle;}
   else selected=ids.find(id=>id!==excluded); // Owed excluded slot remains intact.
  }
  if(selected===undefined)return{accepted:false,reason:'no-different-primary'};
  pending=[];last=now;notBefore=now;coverageInterrupted=true;const manualNext=++manualSkipCount;
  if(mode==='varied')makeVariedBout(now,{id:selected,cycle:selectedCycle,manualNext});
  else{const c=clip(selected,'statement');pending.push({id:selected,key:c.key,at:now,serial:serial++,primary:true,cycle:selectedCycle,manualNext});notBefore=now+c.durationMs+350;}
  return{accepted:true,reason:'manual-next-queued'};
 }
 function advance(now,busyIds=[]){
  observedTime(now);if(now<last)throw RangeError('Observed audio time must be monotonic.');
  if(!Array.isArray(busyIds)||new Set(busyIds).size!==busyIds.length||busyIds.some(id=>!unique.has(id)))throw TypeError('Busy IDs must be unique configured participants.');
  last=now;if(mode==='silence')return[];const busy=new Set(busyIds);
  if(!pending.length&&!busy.size&&now>=notBefore)makeBout(now);
  const due=[];pending.sort((a,b)=>a.at-b.at||a.serial-b.serial);const keep=[];
  for(const job of pending){
   if(job.at>now||busy.has(job.id)||busy.size>=3){keep.push(job);continue;}
   // Rebase only this private varied bout after a late actual start. Real clip
   // durations and following breath gaps then retain their timing; no catchup burst.
   if(mode==='varied'&&job.turnId!==undefined){const delay=now-job.at;if(delay>0){for(const queued of pending)if(queued!==job)queued.at+=delay;notBefore+=delay;}}
   busy.add(job.id);if(job.primary){primaryOrdinal++;lastPrimaryId=job.id;}
   due.push({id:job.id,clipKey:job.key,primary:job.primary,cycle:job.cycle,cycleIndex:job.primary&&job.cycle!==null?cycleStarts++:null,primaryOrdinal:job.primary?primaryOrdinal:null,...(job.turnId===undefined?{}:{turnId:job.turnId,turnClipIndex:job.turnClipIndex,continuation:job.continuation}),...(job.manualNext===undefined?{}:{manualNext:job.manualNext}),...(coverageInterrupted?{cycleCoverageInterrupted:true}:{})});
  }
  pending=keep;return due;
 }
 reset(0);return Object.freeze({advance,setScenario,reset,skipToNext});
}
