/** Real demo actions. These never create a source, observe a fake speaker or move a camera. */
export function createSimulationDemoActions({scene,getSource,onStatus=()=>{}}={}){
 if(typeof scene?.inputSnapshot!=='function'||typeof getSource!=='function'||typeof onStatus!=='function')throw TypeError('Actual Scene/source callbacks required');
 const report=result=>{if(typeof result?.accepted!=='boolean'||!['scheduled-running','queued-paused','unsupported'].includes(result.status)||typeof result.reason!=='string')throw TypeError('Actual Next speaker acknowledgment required');const copy=Object.freeze({accepted:result.accepted,status:result.status,reason:result.reason});onStatus(copy);return copy;};
 function nextSpeaker(){
  const input=scene.inputSnapshot();
  if(input.replaying)return report({accepted:false,status:'unsupported',reason:'recorded-replay'});
  if(input.source!=='audio')return report({accepted:false,status:'unsupported',reason:'not-measured-audio-mode'});
  const source=getSource();
  if(typeof source?.nextSpeaker!=='function')return report({accepted:false,status:'unsupported',reason:'not-ready'});
  // The audio producer knows the primary it actually started. The camera's
  // measured/canonical owner can still lag behind a previous Next click.
  return report(source.nextSpeaker());
 }
 return Object.freeze({nextSpeaker});
}
