import {fitPopover,clampFloating} from './product-ui-fit.mjs';
// Imported before the legacy app Escape delegate: Demo owns its dismissal only.
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&e.target.closest('.floating-demo')&&!document.querySelector('#demo-panel')?.hidden){e.preventDefault();e.stopImmediatePropagation();document.querySelector('#demo-trigger').click();document.querySelector('#demo-trigger').focus({preventScroll:true});}},true);
/** UI owner only: retains actual controls and their existing action handlers. */
export function mountProductRoomChrome({qa=false,getRole,closePanel,onHostControls,onNextSpeaker,onAmbience}){
 const $=s=>document.querySelector(s),more=$('#more'),panel=$('#action-panel'),disclosure=$('.demo-disclosure');
 const inset=document.createElement('div');inset.className='product-safe-insets';inset.setAttribute('aria-hidden','true');document.body.append(inset);
 const viewport=()=>{const v=window.visualViewport,c=getComputedStyle(inset),l=parseFloat(c.paddingLeft)||0,r=parseFloat(c.paddingRight)||0,t=parseFloat(c.paddingTop)||0,b=parseFloat(c.paddingBottom)||0;return {left:(v?.offsetLeft??0)+l,top:(v?.offsetTop??0)+t,width:(v?.width??innerWidth)-l-r,height:(v?.height??innerHeight)-t-b};};
 document.body.dataset.productRoom='true';document.body.setAttribute('data-product-qa',String(qa));more.setAttribute('aria-controls','action-panel');more.setAttribute('aria-haspopup','dialog');
 let demoStatus=null;
 function status(result){if(!demoStatus)return;demoStatus.textContent=result?.accepted?(result.status==='queued-paused'?'Next speaker queued — press Play.':'Next simulated speaker requested.'):'Next speaker unavailable: '+(result?.reason||'Press Play to prepare the sample.');}
 let currentPanel=null,position={left:16,top:88},drag=null,suppressClickUntil=0;
 function placeFloating(){if(qa)return;const v=viewport(),content=$('#demo-panel'),open=!content.hidden;content.style.maxHeight=Math.max(44,v.height-16)+'px';const box=(open?content:$('#demo-trigger')).getBoundingClientRect();position=clampFloating({...position,width:box.width,height:box.height,viewport:v});disclosure.style.left=position.left+'px';disclosure.style.top=position.top+'px';}
 if(!qa){
  const oldHeaderSlot=disclosure.parentElement;document.body.append(disclosure);if(oldHeaderSlot?.classList.contains('header-actions')&&!oldHeaderSlot.children.length)oldHeaderSlot.remove();disclosure.classList.add('floating-demo');disclosure.setAttribute('aria-label','Review simulation tools');
  const content=$('#demo-panel'),play=$('#play-conversation'),count=$('#group-size'),host=$('.demo-host-toggle');
  const heading=document.createElement('div');heading.className='demo-float-heading';heading.innerHTML='<button type="button" id="demo-drag" aria-label="Move Demo palette. Use arrow keys to move." title="Drag to move Demo">⠿ <span>Demo</span></button><button type="button" id="demo-minimize" aria-label="Minimize Demo">−</button>';
  const first=document.createElement('div');first.className='demo-primary-actions';const next=document.createElement('button');next.type='button';next.id='demo-next-speaker';next.textContent='Next speaker';next.disabled=typeof onNextSpeaker!=='function';next.title=next.disabled?'Next-speaker producer control is not available in this source.':'';next.addEventListener('click',()=>{try{const result=onNextSpeaker?.();if(result?.then)result.then(status).catch(error=>status({reason:error.message}));else status(result);}catch(error){status({reason:error.message});}});first.append(play,next);
  demoStatus=document.createElement('p');demoStatus.id='demo-next-status';demoStatus.setAttribute('role','status');demoStatus.textContent='Sample portraits and generated voices.';
  const priorCountLabel=count.closest('label');
  const people=document.createElement('label');people.className='demo-people';people.append(document.createTextNode('People count'),count);count.setAttribute('aria-label','People in sample main circle');if(priorCountLabel&&!priorCountLabel.querySelector('input,select,textarea'))priorCountLabel.remove();
  const extra=document.createElement('details');extra.id='demo-more-options';extra.innerHTML='<summary>More options</summary>';
  for(const node of [...content.childNodes])extra.append(node);
  // Host entry belongs to product More. QA retains the original role/toggle control.
  const spacing=$('#circle-spacing').closest('label');spacing.classList.add('demo-circle-spacing');
  host.hidden=true;content.replaceChildren(heading,demoStatus,first,people,spacing,extra);
  $('#demo-minimize').onclick=()=>{$('#demo-trigger').click();$('#demo-trigger').focus({preventScroll:true});};
  new MutationObserver(placeFloating).observe(content,{attributes:true,attributeFilter:['hidden']});new ResizeObserver(placeFloating).observe(content);
  const move=(left,top)=>{position={left,top};placeFloating();};
  const dragStart=e=>{if(e.button!==0||!e.target.closest('#demo-trigger,#demo-drag'))return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,...position,moved:false};};
  disclosure.addEventListener('pointerdown',dragStart);
  disclosure.addEventListener('pointermove',e=>{if(!drag||e.pointerId!==drag.id)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.moved&&Math.hypot(dx,dy)>6){drag.moved=true;disclosure.setPointerCapture?.(e.pointerId);}if(drag.moved){e.preventDefault();move(drag.left+dx,drag.top+dy);}});
  disclosure.addEventListener('pointerup',e=>{if(!drag||e.pointerId!==drag.id)return;suppressClickUntil=drag.moved?performance.now()+350:0;drag=null;});
  disclosure.addEventListener('pointercancel',()=>{drag=null;suppressClickUntil=0;});
  $('#demo-drag').addEventListener('keydown',e=>{const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta)return;e.preventDefault();e.stopPropagation();const step=e.shiftKey?30:10;move(position.left+delta[0]*step,position.top+delta[1]*step);});
  disclosure.addEventListener('click',e=>{if(suppressClickUntil&&performance.now()<suppressClickUntil&&e.target.closest('#demo-trigger,#demo-drag')){suppressClickUntil=0;e.preventDefault();e.stopImmediatePropagation();}},true);
  $('#demo-drag').addEventListener('keydown',e=>{const deltas={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]};if(!deltas[e.key])return;e.preventDefault();e.stopPropagation();const [x,y]=deltas[e.key],step=e.shiftKey?32:8;move(position.left+x*step,position.top+y*step);});
  new MutationObserver(placeFloating).observe(content,{attributes:true,attributeFilter:['hidden']});
  new ResizeObserver(placeFloating).observe(content);
 }
 function placeFloating(){if(qa)return;const v=viewport(),open=!$('#demo-panel').hidden;disclosure.style.setProperty('--demo-width',Math.min(340,v.width-16)+'px');const rect=(open?$('#demo-panel'):$('#demo-trigger')).getBoundingClientRect();position=clampFloating({...position,width:rect.width,height:Math.min(rect.height,v.height-16),viewport:v});disclosure.style.left=position.left+'px';disclosure.style.top=position.top+'px';}
 function placeMore(){if(currentPanel!=='more'||panel.hidden)return;const v=viewport(),a=more.getBoundingClientRect();panel.style.width=Math.min(300,v.width-16)+'px';const result=fitPopover({anchor:a,width:panel.getBoundingClientRect().width,height:panel.scrollHeight,viewport:v});panel.style.left=result.left+'px';panel.style.top=result.top+'px';panel.style.width=result.width+'px';panel.style.maxHeight=result.maxHeight+'px';panel.dataset.placement=result.side;}
 function sync(name){currentPanel=name;panel.dataset.productPopover=String(name==='more');more.setAttribute('aria-expanded',String(name==='more'));if(name==='more'){panel.setAttribute('role','dialog');panel.setAttribute('aria-label','Your circle options');placeMore();}else{panel.removeAttribute('role');panel.removeAttribute('aria-label');for(const prop of ['left','top','width','max-height'])panel.style.removeProperty(prop);}placeFloating();}
 document.addEventListener('pointerdown',e=>{if(currentPanel==='more'&&!panel.contains(e.target)&&!more.contains(e.target)){const owned=panel.contains(document.activeElement);closePanel({restoreFocus:owned});}},true);
 document.addEventListener('click',e=>{if(e.target.closest('#open-ambience-controls'))onAmbience?.({opener:more});else if(e.target.closest('#open-host-controls'))onHostControls();});
 const resize=()=>{placeMore();placeFloating();};addEventListener('resize',resize);window.visualViewport?.addEventListener('resize',resize);window.visualViewport?.addEventListener('scroll',resize);new ResizeObserver(placeMore).observe(more);new ResizeObserver(()=>{if(currentPanel==='more')placeMore();}).observe(panel);document.fonts?.ready.then(resize);
 more.addEventListener('click',()=>{if(currentPanel==='more')panel.querySelector('button')?.focus({preventScroll:true});});
 if(!qa){$('#demo-panel').hidden=true;$('#demo-trigger').setAttribute('aria-expanded','false');}
 placeFloating();return Object.freeze({sync,place:resize,status});
}
