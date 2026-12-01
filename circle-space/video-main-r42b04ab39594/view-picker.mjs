/** One app View interaction owner. Original select change remains the sole camera adapter. */
import {mountSelectedCardStack} from './view-card-stack.mjs';
import {fitViewFan,revealViewCard} from './view-fan-fit.mjs';
export function createViewPicker(select){
 const doc=select.ownerDocument,win=doc.defaultView;
 const sources=[...select.options].filter(option=>option.value!=='map').sort((a,b)=>['circle','seat','free'].indexOf(a.value)-['circle','seat','free'].indexOf(b.value));
 const records=sources.map(option=>({id:option.value,label:option.textContent,disabled:option.disabled}));
 const wrapper=doc.createElement('div');wrapper.className='view-picker actual-view-picker';wrapper.dataset.actionCount='0';
 const viewport=doc.createElement('div');viewport.className='app-view-viewport';const root=doc.createElement('div');root.id='view-card-stack';root.className='selected-stack';root.tabIndex=-1;
 const hint=doc.createElement('span');hint.id='view-card-stack-help';hint.className='view-stack-sr-only';hint.textContent='Choose a view. Use arrow keys and Enter. Escape closes choices.';root.setAttribute('aria-describedby',hint.id);
 select.before(wrapper);wrapper.append(select,viewport,hint);viewport.append(root);select.dataset.customPicker='';select.classList.add('view-picker-native');select.setAttribute('aria-hidden','true');select.removeAttribute('aria-label');select.tabIndex=-1;
 let fullHeight=55,controller;
 const closedLabel=(id,label)=>select.value==='map'?`View style: ${label}. Map is open. Choose this view to return.`:`View style: ${label}. Current view. Open choices.`;
 function layout(expanded){
  const anchor=wrapper.getBoundingClientRect(),fit=fitViewFan({anchor,width:win.innerWidth,height:win.innerHeight,fullHeight,expanded});
  viewport.style.left=fit.left+'px';viewport.style.top=fit.top+'px';viewport.style.width=fit.outerWidth+'px';root.style.maxHeight=expanded?fit.maxHeight+'px':'none';root.style.overflowY=fit.scrollable?'auto':'visible';root.style.overflowX=fit.scrollable?'hidden':'visible';root.dataset.scrollable=String(fit.scrollable);viewport.dataset.overlay=String(fit.overlay);
  hint.textContent=fit.scrollable?'View choices are scrollable. Use arrow keys to reveal a choice, Enter to choose, Escape to close.':'Choose a view. Use arrow keys and Enter. Escape closes choices.';
  if(!expanded)root.scrollTop=0;
 }
 function ensureVisible({card,fullHeight:height}){
  fullHeight=height;layout(true);if(card){const r=root.getBoundingClientRect(),c=card.getBoundingClientRect();root.scrollTop=revealViewCard({viewportTop:r.top,viewportBottom:r.bottom,cardTop:c.top,cardBottom:c.bottom,scrollTop:root.scrollTop});}
 }
 controller=mountSelectedCardStack({root,records,initialSelected:select.value,ensureVisible,closedLabel,semanticLabel:'View style',isCurrent:id=>select.value===id,onSelect:id=>{
  const source=sources.find(option=>option.value===id);if(!source||source.disabled||select.disabled||select.value===id)return;
  select.value=id;wrapper.dataset.actionCount=String(Number(wrapper.dataset.actionCount)+1);select.dispatchEvent(new Event('change',{bubbles:true}));sync();
 }});
 for(const button of root.children){
  button.id='view-option-'+button.dataset.choiceId;
  // View-only caption: keep choice-label unchanged for shared controller typeahead.
  const label=button.querySelector('.choice-label'),copy=doc.createElement('span'),caption=doc.createElement('span');
  copy.className='view-choice-copy';caption.className='view-choice-context';caption.textContent='View style';caption.setAttribute('aria-hidden','true');
  label.replaceWith(copy);copy.append(caption,label);
 }
 function sync(){
  wrapper.inert=select.disabled;wrapper.dataset.actualView=select.value;
  sources.forEach((source,index)=>{records[index].disabled=source.disabled;const button=root.querySelector('[data-choice-id="'+source.value+'"]');if(source.disabled)button.setAttribute('aria-disabled','true');else button.removeAttribute('aria-disabled');});
  const state=controller.snapshot();if(records.some(record=>record.id===select.value)&&state.selected!==select.value)controller.syncSelected(select.value,{notify:false,instant:true});
  const now=controller.snapshot();if(['closed','opening','closing'].includes(now.phase)){const button=root.querySelector('[data-front=true]');if(button)button.setAttribute('aria-label',closedLabel(now.selected,records.find(record=>record.id===now.selected).label));}
 }
 function close(returnFocus=false){controller.close({instant:true,restoreFocus:Boolean(returnFocus)});}
 // Register before the app's document-capture Escape handler, preserving background panels.
 doc.addEventListener('keydown',event=>{const state=controller.snapshot();if(event.key==='Escape'&&(state.intent||['shuffling','closing'].includes(state.phase))){event.preventDefault();event.stopImmediatePropagation();close(true);}},true);
 const phaseObserver=new MutationObserver(()=>layout(root.dataset.phase!=='closed'));phaseObserver.observe(root,{attributes:true,attributeFilter:['data-phase']});
 win.addEventListener('resize',()=>layout(root.dataset.phase!=='closed'));new ResizeObserver(()=>layout(root.dataset.phase!=='closed')).observe(wrapper);
 select.addEventListener('change',sync);sync();layout(false);
 return Object.freeze({sync,close,snapshot:()=>controller.snapshot()});
}
