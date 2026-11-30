/** Passive previews of one existing world/source; never create a media stream or clock. */
import {joinedCircleOverview} from './corner-map-model.mjs';
import {spatialPhotoModel,spatialMetadata} from './spatial-photo-model.mjs';
import {ink} from './ink.mjs';
const NS='http://www.w3.org/2000/svg',portrait=key=>'../baseline/portraits/'+key+'.webp';
const expandIcon='<svg class="corner-expand" viewBox="0 0 20 20" aria-hidden="true"><path d="M11 3h6v6M17 3l-8 8M8 4H3v13h13v-5"/></svg>';
const svg=(name,attrs={})=>{const node=document.createElementNS(NS,name);for(const[k,v]of Object.entries(attrs))node.setAttribute(k,String(v));return node;};
export function mountCornerPreviews({getState,captureSpatialPreview,getCall=()=>({camera:true}),mapAction}){
 const stage=document.querySelector('#scene-stage'),controls=document.querySelector('.view-controls');
 const wrapper=document.createElement('aside');wrapper.id='corner-previews';wrapper.setAttribute('aria-label','Corner previews');
 const map=document.createElement('button');map.type='button';map.id='corner-map';map.className='corner-preview corner-map';map.setAttribute('aria-describedby','corner-map-summary');map.innerHTML='<svg class="corner-room-diagram" viewBox="0 0 100 76" aria-hidden="true"></svg><span class="corner-map-caption"><span>Map</span>'+expandIcon+'</span><span id="corner-map-summary" class="corner-sr-only"></span>';
 const diagram=map.querySelector('.corner-room-diagram'),summary=map.querySelector('#corner-map-summary'),caption=map.querySelector('.corner-map-caption>span');
 const self=document.createElement('button');self.type='button';self.id='corner-self';self.className='corner-preview corner-self';self.setAttribute('aria-label','Open your preview');self.setAttribute('aria-haspopup','dialog');self.setAttribute('aria-expanded','false');self.innerHTML='<span class="corner-self-media"><img class="corner-self-photo" alt=""><canvas class="corner-self-canvas" width="320" height="320" hidden></canvas></span><span class="corner-self-label"></span>';
 const back=document.createElement('button');back.type='button';back.id='corner-map-back';back.className='corner-map-back';back.hidden=true;back.textContent='← Back';back.setAttribute('aria-label','Back to circle');controls.prepend(back);
 const dialog=document.createElement('dialog');dialog.id='corner-self-dialog';dialog.setAttribute('aria-labelledby','corner-self-title');dialog.setAttribute('aria-describedby','corner-self-description');dialog.innerHTML='<button type="button" class="corner-dialog-close" aria-label="Close your preview">×</button><h2 id="corner-self-title">Your preview</h2><div class="corner-closeup-media"><img alt=""><canvas width="640" height="640" hidden></canvas></div><p id="corner-self-description"></p>';
 document.body.append(dialog);const slots={};for(const [key,preview,label]of [['map',map,'Map'],['self',self,'You']]){const slot=document.createElement('div');slot.id='corner-'+key+'-slot';slot.className='corner-preview-slot';slot.dataset.collapsed='false';const minimize=document.createElement('button');minimize.type='button';minimize.className='corner-minimize';minimize.id='corner-minimize-'+key;minimize.textContent='−';minimize.setAttribute('aria-label','Minimize '+label+' preview');minimize.setAttribute('aria-controls',preview.id);const restore=document.createElement('button');restore.type='button';restore.className='corner-restore';restore.id='corner-restore-'+key;restore.textContent=label+' +';restore.setAttribute('aria-label','Restore '+label+' preview');restore.hidden=true;slot.append(preview,minimize,restore);slots[key]={slot,preview,minimize,restore};wrapper.append(slot);minimize.onclick=()=>setCollapsed(key,true);restore.onclick=()=>setCollapsed(key,false);}stage.append(wrapper);document.body.dataset.cornerComparison='true';
 const phone=matchMedia('(max-width:699px)');let latestView=null,latestComparison=null,latestRunning=false,diagramKey='',latestSelf=null;const portraitNodes=new Map();
 map.onclick=()=>{const wasMap=latestView?.kind==='map';mapAction();if(wasMap)requestAnimationFrame(()=>{if(!wrapper.hidden)map.focus({preventScroll:true});});};
 back.onclick=()=>map.click();
 self.onclick=()=>{if(!latestSelf)return;updateSelf(latestSelf);dialog.showModal();self.setAttribute('aria-expanded','true');dialog.querySelector('.corner-dialog-close').focus();};
 const closeSelf=()=>{if(dialog.open)dialog.close();};dialog.querySelector('.corner-dialog-close').onclick=closeSelf;
 dialog.addEventListener('cancel',event=>{event.preventDefault();closeSelf();});
 dialog.addEventListener('close',()=>{self.setAttribute('aria-expanded','false');if(!self.hidden&&!wrapper.hidden)self.focus({preventScroll:true});});
 dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeSelf();});
 // Window capture prevents the app's existing document Escape handler from changing a panel behind the modal.
 window.addEventListener('keydown',event=>{if(dialog.open&&event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeSelf();}},true);
 wrapper.addEventListener('pointerdown',event=>event.stopPropagation());wrapper.addEventListener('wheel',event=>event.stopPropagation());
 for(const id of ['arrangement','room-spacing','room-scale','world-rotation','circle-spacing'])for(const type of ['input','change'])document.getElementById(id)?.addEventListener(type,()=>{sync();});
 phone.addEventListener('change',()=>{placePreviews();sync();});
 function setCollapsed(key,value){const entry=slots[key];entry.slot.dataset.collapsed=String(value);entry.preview.hidden=value;entry.minimize.hidden=value;entry.restore.hidden=!value;wrapper.dataset.allCollapsed=String(Object.values(slots).every(item=>item.slot.dataset.collapsed==='true'));if(value)entry.restore.focus({preventScroll:true});else entry.minimize.focus({preventScroll:true});}
 function placePreviews(){const dock=document.querySelector('.call-dock');if(phone.matches){document.querySelector('#app').insertBefore(wrapper,document.body.dataset.previewPlacement==='top'?document.querySelector('#main-layout'):dock);}else stage.append(wrapper);}
 for(const type of ['input','change'])document.querySelector('#demo-preview-placement')?.addEventListener(type,placePreviews);
 placePreviews();
 function paintSpatial(state,isMap){
  const scope=isMap?'joined-return':'all-visible-rooms',metadata=spatialMetadata(state),joined=joinedCircleOverview(state,{comparison:latestComparison,running:latestRunning}),room=state.rooms[state.joinedRoomId];
  caption.textContent=isMap?'Your circle':'Map';map.setAttribute('aria-label',isMap?'Return to your circle, '+room.name:'Expand map from '+room.name);map.title=isMap?'Return to your circle':'Expand map';map.dataset.breakoutCount=String(metadata.breakoutCount);
  summary.textContent=isMap?room.name+'. '+joined.people.length+' people. '+joined.people.filter(p=>p.active).map(p=>p.name+' speaking').join(', ')+'. Return to your circle.':(metadata.breakoutCount?metadata.breakoutCount+' breakout circles. ':'No breakout circles. ')+metadata.rooms.map(r=>r.name+': '+r.count+(r.status==='locked'?', locked':r.count>=r.capacity?', full':r.count?'':', empty, open')).join('. ')+'. Expand map for details.';
  map.dataset.room=joined.roomId;map.dataset.logicalTime=String(joined.logicalTime);map.dataset.source=joined.source||'';map.dataset.owner=joined.owner||'';map.dataset.running=String(joined.running);
  let model;const bounds=diagram.getBoundingClientRect();try{model=spatialPhotoModel(captureSpatialPreview?.({scope}),state,{x:0,y:0,width:bounds.width,height:bounds.height},{scope});}catch{model={valid:false,reason:'current-spatial-capture-unavailable'};}
  map.dataset.geometryReady=String(Boolean(model.valid));map.dataset.geometryReason=model.valid?'':model.reason;
  if(!model.valid){diagram.replaceChildren();portraitNodes.clear();diagramKey='';summary.textContent+=' Spatial preview temporarily unavailable.';return;}
  const key=model.revision+'|'+bounds.width+'|'+bounds.height;
  if(key!==diagramKey){
   diagram.setAttribute('viewBox','0 0 '+bounds.width+' '+bounds.height);diagram.replaceChildren();portraitNodes.clear();
   for(const person of [...model.people].sort((a,b)=>a.depth-b.depth)){
    const group=svg('g',{class:'corner-world-person','data-person':person.id,'data-room':person.roomId,'data-world':JSON.stringify(person.world),'data-world-diameter':person.worldDiameter,'data-projection-scale':person.projectionScale,'data-depth':person.depth,'data-diameter':person.radius*2});
    const photo=svg('foreignObject',{x:person.x-person.radius,y:person.y-person.radius,width:person.radius*2,height:person.radius*2}),image=document.createElementNS('http://www.w3.org/1999/xhtml','img');image.setAttribute('class','corner-world-photo');image.setAttribute('src',portrait(person.portraitKey));image.setAttribute('alt','');image.setAttribute('draggable','false');photo.append(image);group.append(photo);diagram.append(group);portraitNodes.set(person.id,group);
   }
   map.dataset.personCount=String(model.people.length);map.dataset.roomCount=String(model.rooms.length);map.dataset.extentCount=String(model.extentCount);map.dataset.globalScale=String(model.transform.scale);map.dataset.overviewYaw=String(model.camera.yaw);map.dataset.overviewPitch=String(model.camera.pitch);diagramKey=key;
  }
  for(const [id,node]of portraitNodes){const level=latestComparison?.levels?.[id],active=Boolean(latestRunning&&level?.active);node.dataset.active=String(active);node.dataset.level=String(latestRunning&&Number.isFinite(level?.level)?Math.max(0,Math.min(1,level.level)):0);}
 }
 function updateSelf(person){
  slots.self.slot.hidden=!person;self.hidden=!person||slots.self.slot.dataset.collapsed==='true';if(!person)return;latestSelf=person;
  const cameraOn=getCall().camera!==false,video=document.querySelector('#participants .seat[data-person="'+person.id+'"] video'),hasFrame=Boolean(cameraOn&&video&&!video.hidden&&video.readyState>=2&&video.videoWidth);
  const sourceKind=hasFrame?'existing-video':'portrait';self.dataset.mediaSource=sourceKind;dialog.dataset.mediaSource=sourceKind;
  for(const container of [self,dialog]){const image=container.querySelector('img'),canvas=container.querySelector('canvas'),src=portrait(person.portraitKey);if(image.getAttribute('src')!==src)image.src=src;image.alt=person.name+(person.sample?', sample portrait':'');image.hidden=hasFrame;canvas.hidden=!hasFrame;if(hasFrame)canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);}
  self.querySelector('.corner-self-label').textContent=person.name+(person.sample?' · sample':'')+' ↗';dialog.querySelector('p').textContent=person.name+(person.sample?(hasFrame?' · sample video':' · sample portrait'):(hasFrame?' · camera preview':' · portrait'))+(cameraOn?'':' · camera off');
 }
 function sync(frame={}){
  if(frame.view)latestView=frame.view;if(frame.comparison)latestComparison=frame.comparison;if(frame.running!==undefined)latestRunning=frame.running;
  const state=getState(),isMap=latestView?.kind==='map';wrapper.hidden=false;back.hidden=!isMap;map.dataset.mode=isMap?'return':'map';map.setAttribute('aria-expanded',String(isMap));paintSpatial(state,isMap);updateSelf(spatialMetadata(state).self);
 }
 new ResizeObserver(()=>sync()).observe(diagram);

 sync();ink(map);ink(self);ink(back);for(const entry of Object.values(slots)){ink(entry.restore);}return Object.freeze({sync});
}
