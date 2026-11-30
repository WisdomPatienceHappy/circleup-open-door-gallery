export function parseCount(text){const value=String(text).trim();if(!/^\d+$/.test(value))return null;const number=Number(value);return Number.isSafeInteger(number)?number:null;}
/** Native option values/disabled state are the only allowed-count authority. */
export function countState(options,value,{disabled=false}={}){
 const records=options.map(option=>({...option,number:parseCount(option.value)})).filter(option=>option.number!==null),numbers=records.map(r=>r.number),ambiguous=new Set(numbers).size!==numbers.length;
 const enabled=ambiguous?[]:records.filter(r=>!r.disabled).sort((a,b)=>a.number-b.number),current=records.find(r=>r.value===value)||null;
 return {records,enabled,current,value,disabled:Boolean(disabled),available:!disabled&&!ambiguous&&enabled.length>0,min:enabled[0]?.number??null,max:enabled.at(-1)?.number??null,reason:ambiguous?'ambiguous-count-options':!enabled.length?'no-enabled-counts':disabled?'count-disabled':null};
}
export function countCommit(state,draft){
 if(!state.available)return {kind:'blocked'};const number=parseCount(draft);if(number===null)return {kind:'invalid'};
 const target=state.enabled.find(r=>r.number===number);if(state.current?.number===number)return {kind:'same',value:state.value,number};
 if(!target)return {kind:'invalid'};return {kind:'commit',value:target.value,number:target.number};
}
export function countStep(state,draft,direction){
 if(!state.available||![1,-1].includes(direction))return {kind:'blocked'};
 const candidate=countCommit(state,draft),base=(candidate.kind==='commit'||candidate.kind==='same')?candidate.number:state.current?.number;if(!Number.isFinite(base))return {kind:'blocked'};
 const target=direction>0?state.enabled.find(r=>r.number>base):[...state.enabled].reverse().find(r=>r.number<base);if(!target)return {kind:'blocked'};
 return target.value===state.value?{kind:'same',value:target.value,number:target.number}:{kind:'commit',value:target.value,number:target.number};
}
