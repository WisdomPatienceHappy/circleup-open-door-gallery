import {mountSelectedCardStack} from './view-card-stack.mjs';
import {fitViewFan,revealViewCard} from './view-fan-fit.mjs';
const instances=new WeakMap(),live=new Set();let sequence=0;
// Window capture runs before legacy editor/app document Escape delegates, even on late mount.
window.addEventListener('keydown',event=>{if(event.key!=='Escape')return;const active=[...live].reverse().find(api=>api.isOpen());if(!active)return;event.preventDefault();event.stopImmediatePropagation();active.close(true);},true);
function namespaceFor(select){const owner=select.closest('form[id],fieldset[id],section[id],aside[id]')?.id||'app';const field=select.id||select.name||['property','scope','frame','asset'].filter(k=>select.hasAttribute('data-'+k)).map(k=>k+':'+select.getAttribute('data-'+k)).join(':');return 'select-fan-'+encodeURIComponent(select.dataset.fanNamespace||[owner,field||'unkeyed-'+(++sequence)].join(':'));}
/** Native owner visibility, including closed details content with retained layout boxes. */
function ownerVisible(select,wrapper,win){
 if(!select.isConnected||select.hidden||!wrapper.isConnected||wrapper.closest('[hidden],[inert]'))return false;
 const native=win.getComputedStyle(select);if(native.display==='none'||native.visibility==='hidden'||native.visibility==='collapse')return false;
 for(let owner=wrapper;owner;owner=owner.parentElement){
  const style=win.getComputedStyle(owner);if(style.display==='none'||style.visibility==='hidden'||style.visibility==='collapse'||style.contentVisibility==='hidden')return false;
  if(owner.tagName==='DETAILS'&&!owner.open){const summary=owner.querySelector(':scope > summary');if(!summary?.contains(wrapper))return false;}
 }
 return true;
}
function labelFor(select){if(select.getAttribute('aria-label'))return select.getAttribute('aria-label');const label=select.labels?.[0];if(label){const copy=label.cloneNode(true);copy.querySelectorAll('select,.cu-select-fan,.ui-ink').forEach(n=>n.remove());return copy.textContent.trim()||'Choose';}return select.name||'Choose';}
export function createSelectFan(select,{namespace=null,label=null,onStatus=()=>{}}={}){
 if(instances.has(select))return instances.get(select);
 if(select.multiple||select.dataset.customPicker!==undefined)return null;
 if(new Set([...select.options].map(o=>o.value)).size!==select.options.length){select.dataset.fanUnsupported='duplicate-option-values';return null;}
 const doc=select.ownerDocument,win=doc.defaultView,semanticLabel=label||labelFor(select),prefix=namespace||namespaceFor(select);
 const saved={ariaHidden:select.getAttribute('aria-hidden'),tabindex:select.getAttribute('tabindex')};
 const nativeRect=select.getBoundingClientRect(),shell=select.parentElement?.classList.contains('field-wrap')?select.parentElement:null;
 if(shell){shell.classList.add('cu-fan-field-shell');shell.querySelector(':scope > .ui-ink')?.remove();}
 const wrapper=doc.createElement('span');wrapper.className='cu-select-fan';wrapper.dataset.actionCount='0';wrapper.style.setProperty('--select-fan-width',Math.max(140,nativeRect.width||220)+'px');
 const viewport=doc.createElement('div');viewport.className='cu-select-fan-portal';viewport.dataset.namespace=prefix;
 const root=doc.createElement('div');root.id=prefix;root.className='selected-stack';root.tabIndex=-1;
 const hint=doc.createElement('span');hint.id=prefix+'-help';hint.className='view-stack-sr-only';root.setAttribute('aria-describedby',hint.id);
 select.before(wrapper);wrapper.append(select,hint);viewport.append(root);doc.body.append(viewport);
 select.classList.add('cu-fan-native');select.dataset.customPicker='fan';select.setAttribute('aria-hidden','true');select.tabIndex=-1;
 let controller=null,records=[],valuesKey='',fullHeight=55,destroyed=false,wasVisible=false;
 const buttons=()=>[...root.querySelectorAll(':scope > .choice-card')];
 const options=()=>[...select.options].map(option=>({id:option.value,label:option.label,disabled:option.disabled||Boolean(option.parentElement?.tagName==='OPTGROUP'&&option.parentElement.disabled)}));
 const expanded=()=>{const state=controller?.snapshot();return Boolean(state&&(state.intent||state.phase!=='closed'));};
 const closedLabel=(id,text)=>`${semanticLabel}: ${text}. Current choice. Open choices.`;
 function topLayer(open){if(typeof viewport.showPopover!=='function')return;try{if(open){if(!viewport.hasAttribute('popover'))viewport.setAttribute('popover','manual');if(!viewport.matches(':popover-open'))viewport.showPopover();}else if(viewport.hasAttribute('popover')){if(viewport.matches(':popover-open'))viewport.hidePopover();viewport.removeAttribute('popover');}}catch{viewport.removeAttribute('popover');}}
 function layout(open=expanded()){
  if(destroyed)return;const anchor=wrapper.getBoundingClientRect(),visible=anchor.width>0&&anchor.height>0&&ownerVisible(select,wrapper,win);if(viewport.hidden===visible)viewport.hidden=!visible;
  if(!visible){wasVisible=false;topLayer(false);if(controller&&controller.snapshot().phase!=='closed')controller.close({instant:true});return;}
  if(!wasVisible){wasVisible=true;if(controller&&records.some(r=>r.id===select.value))controller.syncSelected(select.value,{notify:false,instant:true});}
  const v=win.visualViewport,left=v?.offsetLeft||0,top=v?.offsetTop||0;
  const fit=fitViewFan({anchor:{left:anchor.left-left,top:anchor.top-top,width:anchor.width},width:v?.width||win.innerWidth,height:v?.height||win.innerHeight,fullHeight,expanded:open});
  viewport.style.left=fit.left+left+'px';viewport.style.top=fit.top+top+'px';viewport.style.width=fit.outerWidth+'px';
  root.style.maxHeight=open?fit.maxHeight+'px':'none';root.style.overflowY=fit.scrollable?'auto':'visible';root.style.overflowX=fit.scrollable?'hidden':'visible';root.dataset.scrollable=String(fit.scrollable);viewport.dataset.overlay=String(fit.overlay);viewport.dataset.disabled=String(select.disabled);
  hint.textContent=fit.scrollable?`${semanticLabel} choices scroll. Arrow keys reveal choices; Enter chooses; Escape closes.`:`Choose ${semanticLabel.toLowerCase()}. Arrow keys and Enter choose; Escape closes.`;
  const layerOwner=select.closest('#room-customizer,#your-ambience,.floating-demo,#action-panel,#tuning-panel,.consumer-header');
  const ownerZ=layerOwner?parseInt(win.getComputedStyle(layerOwner).zIndex,10)||0:0,layer=String(open?7000000:Math.max(1,ownerZ+1));if(viewport.style.zIndex!==layer)viewport.style.zIndex=layer;
  topLayer(open);if(!open)root.scrollTop=0;
 }
 function ensureVisible({card,fullHeight:height}){fullHeight=height;layout(true);if(card){const a=root.getBoundingClientRect(),b=card.getBoundingClientRect();root.scrollTop=revealViewCard({viewportTop:a.top,viewportBottom:a.bottom,cardTop:b.top,cardBottom:b.bottom,scrollTop:root.scrollTop});}}
 function rebuild(next){controller?.destroy();controller=null;root.replaceChildren();records=next;valuesKey=JSON.stringify(next.map(r=>r.id));
  if(!records.length){root.setAttribute('role','group');root.setAttribute('aria-label',semanticLabel);const empty=doc.createElement('button');empty.type='button';empty.disabled=true;empty.textContent='No choices available';root.append(empty);layout(false);return;}
  controller=mountSelectedCardStack({root,records,initialSelected:select.value,semanticLabel,maxClosedLayers:3,allowSelectedDisabled:true,closedLabel,ensureVisible,onStatus,onSelect:id=>{const source=[...select.options].find(option=>option.value===id);if(!source||source.disabled||(source.parentElement?.tagName==='OPTGROUP'&&source.parentElement.disabled)||select.disabled||select.value===id)return;select.value=id;wrapper.dataset.actionCount=String(Number(wrapper.dataset.actionCount)+1);select.dispatchEvent(new win.Event('change',{bubbles:true}));sync();}});
  for(const button of buttons()){button.id=prefix+'-option-'+encodeURIComponent(button.dataset.choiceId);button.dataset.instance=prefix+':'+button.dataset.choiceId;button.querySelector(':scope > .ui-ink')?.remove();}
 }
 function sync(){if(destroyed)return;if(wrapper.hidden!==select.hidden)wrapper.hidden=select.hidden;const next=options(),unique=new Set(next.map(r=>r.id));if(unique.size!==next.length){api.destroy();select.dataset.fanUnsupported='duplicate-option-values';return;}delete wrapper.dataset.unsupported;
  if(JSON.stringify(next.map(r=>r.id))!==valuesKey)rebuild(next);else for(let i=0;i<next.length;i++){Object.assign(records[i],next[i]);const button=buttons().find(b=>b.dataset.choiceId===next[i].id);if(button){if(button.querySelector('.choice-label').textContent!==next[i].label)button.querySelector('.choice-label').textContent=next[i].label;button.title=next[i].label;button.toggleAttribute('aria-disabled',next[i].disabled);if(next[i].disabled)button.setAttribute('aria-disabled','true');}}
  wrapper.dataset.value=select.value;viewport.dataset.disabled=String(select.disabled);root.setAttribute('aria-disabled',String(select.disabled));for(const button of buttons())button.disabled=select.disabled;
  if(select.disabled&&expanded())controller.close({instant:true});const state=controller?.snapshot();if(state&&records.some(r=>r.id===select.value)&&state.selected!==select.value)controller.syncSelected(select.value,{notify:false,instant:true});
  if(controller&&!expanded()){const front=root.querySelector('[data-front=true]');if(front)front.setAttribute('aria-label',closedLabel(select.value,records.find(r=>r.id===select.value)?.label||front.textContent));}
  layout();
 }
 function focus(){root.querySelector('[data-front=true]')?.focus({preventScroll:true});}
 function close(restoreFocus=false){controller?.close({instant:true,restoreFocus});layout(false);}
 const forwardFocus=()=>focus(),change=()=>sync(),resize=()=>layout();select.addEventListener('focus',forwardFocus);select.addEventListener('change',change);
 const labelNode=select.labels?.[0],labelClick=event=>{if(event.target.closest('button,input,a,textarea,.cu-select-fan'))return;event.preventDefault();focus();};labelNode?.addEventListener('click',labelClick);
 const phaseObserver=new MutationObserver(()=>layout());phaseObserver.observe(root,{attributes:true,attributeFilter:['data-phase']});
 const optionObserver=new MutationObserver(()=>sync());optionObserver.observe(select,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['disabled','label','selected','value','hidden','style','class']});
 const sizeObserver=new ResizeObserver(resize);sizeObserver.observe(wrapper);doc.fonts?.ready.then(resize);win.addEventListener('resize',resize);win.visualViewport?.addEventListener('resize',resize);win.visualViewport?.addEventListener('scroll',resize);doc.addEventListener('scroll',resize,true);
 const api={sync,focus,close,isOpen:expanded,snapshot:()=>({value:select.value,actions:Number(wrapper.dataset.actionCount),...controller?.snapshot()}),destroy(){if(destroyed)return;destroyed=true;controller?.destroy();phaseObserver.disconnect();optionObserver.disconnect();sizeObserver.disconnect();select.removeEventListener('focus',forwardFocus);select.removeEventListener('change',change);labelNode?.removeEventListener('click',labelClick);win.removeEventListener('resize',resize);win.visualViewport?.removeEventListener('resize',resize);win.visualViewport?.removeEventListener('scroll',resize);doc.removeEventListener('scroll',resize,true);topLayer(false);viewport.remove();if(select.isConnected)wrapper.before(select);wrapper.remove();select.classList.remove('cu-fan-native');shell?.classList.remove('cu-fan-field-shell');delete select.dataset.customPicker;for(const [name,value]of [['aria-hidden',saved.ariaHidden],['tabindex',saved.tabindex]])if(value===null)select.removeAttribute(name);else select.setAttribute(name,value);instances.delete(select);live.delete(api);}};
 instances.set(select,api);live.add(api);sync();return Object.freeze(api);
}
export function mountSelectFans(container=document.body){
 const owned=new Map(),visibilityOwners=new WeakSet();
 const add=node=>{if(node.nodeType!==1)return;for(const select of [node.matches('select')?node:null,...node.querySelectorAll('select')].filter(Boolean)){
  if(select.multiple)continue;let api=instances.get(select);if(select.dataset.customPicker!==undefined&&!api)continue;if(!api)api=createSelectFan(select);if(!api)continue;owned.set(select,api);
  for(let owner=select;owner;owner=owner.parentElement){visibilityOwners.add(owner);if(owner===container)break;}
 }};
 add(container);
 const observer=new MutationObserver(changes=>{
  for(const change of changes){
   for(const node of change.addedNodes)add(node);
   if(change.type!=='attributes')continue;const owner=change.target;
   if(owner.matches('.cu-select-fan,.cu-select-fan-portal')||owner.closest('.cu-select-fan-portal')||!visibilityOwners.has(owner))continue;
   for(const [select,api]of owned)if(owner===select||owner.contains(select))api.sync();
  }
  if(changes.some(c=>c.removedNodes.length))for(const [select,api]of owned)if(!select.isConnected){api.destroy();owned.delete(select);}
 });
 observer.observe(container,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','inert','style','class']});
 return Object.freeze({sync(){for(const api of owned.values())api.sync();},get:select=>owned.get(select)||instances.get(select),destroy(){observer.disconnect();for(const api of owned.values())api.destroy();owned.clear();}});
}
