import {assignControlShape} from './assign-control-shape.mjs';
/** Opt-in presentation only: keep native button identity, handlers, names and state owners. */
const controls=[
 '.floating-demo button:not(#demo-drag):not(#demo-minimize)','.consumer-header button','.call-dock button','#zoom-rail button','#tuning-panel button','#action-panel button',
 '#inspect-card button','#help button','#corner-self-dialog button','#topic-nav button','.corner-map-back','.corner-restore'
].join(',');
const utilityControls='#action-panel [data-close],#tuning-panel [data-close],#inspect-card .card-close,#corner-self-dialog .corner-dialog-close,.corner-minimize,.corner-restore,#demo-drag,#demo-minimize';
const observedControls=controls+','+utilityControls;
function bindShape(button){if(button.matches('#zoom-in,#zoom-out,#request-turn,[data-cu-shape-fixed]')||button.hasAttribute('data-cu-shape-key'))return;let key=button.id?'control:'+button.id:null;for(const name of ['open','close','help-close','camera-strategy','demo-camera-strategy','input-mode','audio-scenario','inspect','person-select','remove-topic','end','recall','lock'])if(!key&&button.hasAttribute('data-'+name))key='action:'+name+':'+button.getAttribute('data-'+name);if(!key&&button.type==='submit'&&button.form?.id)key='form:'+button.form.id+':submit';if(key)assignControlShape(button,key);}
function adoptUtility(button){
 bindShape(button);
 button.classList.remove('cu-button','cu-button--icon');button.classList.add('cu-utility');
 button.classList.toggle('cu-utility--label',button.matches('.corner-restore,#demo-drag'));
 let face=button.querySelector(':scope > .cu-utility-face,:scope > .face');
 if(!face){face=document.createElement('span');for(const child of [...button.childNodes])if(!(child.nodeType===1&&child.classList.contains('ui-ink')))face.append(child);button.prepend(face);}
 face.classList.add('cu-utility-face');
}
const iconButton=button=>button.matches('#zoom-in,#zoom-out,[data-close],.card-close,.corner-dialog-close,[aria-label^="Close "]');
export function adoptRaisedControl(button){
 if(!(button instanceof HTMLButtonElement)||button.closest('#room-customizer,#your-ambience'))return;if(button.matches(utilityControls)){adoptUtility(button);return;}
 if(!button.matches(controls)||button.classList.contains('cu-utility')||button.closest('.view-picker')||button.classList.contains('choice-card')||button.closest('.cu-select-fan-portal'))return;
 bindShape(button);button.classList.add('cu-button');if(iconButton(button))button.classList.add('cu-button--icon');
 if(button.matches('#request-turn,.primary'))button.dataset.tone='orange';
 let face=button.querySelector(':scope > .face');
 if(!face){face=document.createElement('span');face.className='face';for(const child of [...button.childNodes])if(!(child.nodeType===1&&child.classList.contains('ui-ink')))face.append(child);button.prepend(face);}
 if(button.id==='demo-trigger')for(const cue of face.querySelectorAll('[aria-hidden=true]'))cue.remove();
}
export function mountNeutralControls(){
 document.body.dataset.neutralControls='true';
 const apply=root=>{if(root.nodeType!==1)return;if(root.matches(observedControls))adoptRaisedControl(root);for(const button of root.querySelectorAll(observedControls))adoptRaisedControl(button);};
 for(const surface of document.querySelectorAll('#action-panel,#corner-map,#corner-self,#corner-self-dialog,#demo-panel'))surface.classList.add('cu-paper-surface');for(const card of document.querySelectorAll('#corner-map,#corner-self'))card.classList.add('cu-preview-card');
 apply(document.body);
 // Existing owners sometimes replace button.textContent or build a new room popup.
 // Re-wrap that content after the mutation without replacing the button itself.
 const observer=new MutationObserver(records=>{
  const candidates=new Set();for(const record of records){const parent=record.target.nodeType===1?record.target:record.target.parentElement;const button=parent?.closest('button');if(button?.matches(observedControls))candidates.add(button);for(const node of record.addedNodes)if(node.nodeType===1)apply(node);}
  for(const button of candidates)adoptRaisedControl(button);
 });
 observer.observe(document.body,{subtree:true,childList:true,characterData:true});
 return Object.freeze({disconnect:()=>observer.disconnect()});
}
