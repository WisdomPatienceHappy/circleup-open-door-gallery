import {ambientTrackFacts,deriveAmbienceStatus} from './ambience-status.mjs';
import {fitPopover} from './product-ui-fit.mjs';
import {editorRosterFingerprint} from './editor-roster-rebase.mjs';
import {createSelectFan} from './select-fan.mjs';
import {assignControlShape} from './assign-control-shape.mjs';
import {ink} from './ink.mjs';
import {createRoomSceneController} from './room-scene-controller.mjs';
import {createLocalMediaStore,createMediaImportLifetime} from './scene-composition.mjs';
import {mountCompositionView} from './room-composition-view.mjs';
import {mountEditorWorldPreview} from './editor-world-preview.mjs';
import {createAmbientOutput} from './ambient-output.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function presentEditorControls(root){for(const node of root.querySelectorAll('button.cu-button,button.cu-utility')){const key=node.id||node.dataset.customView&&'view-'+node.dataset.customView||node.dataset.preset&&'preset-'+node.dataset.preset||node.dataset.align&&'align-'+node.dataset.align||node.dataset.import&&'import-'+node.dataset.import||node.hasAttribute('data-ambience-open')&&'ambience-open';if(!key)throw Error('Editor control needs a semantic shape key');assignControlShape(node,'editor:'+key);}}
const button=(label,attrs='')=>`<button type="button" class="cu-button" ${attrs}><span class="face">${label}</span></button>`;
export function mountRoomCustomizer({getState,roomMembers,commitCenter,onApplied,onHostAction,getScene,onEditingChange=()=>{}}){
 const controller=createRoomSceneController({readRoom:id=>getState().rooms[id],getRole:()=>getState().role,commitCenter});
 const drawer=document.createElement('aside');drawer.id='room-customizer';drawer.hidden=true;drawer.setAttribute('role','dialog');drawer.setAttribute('aria-modal','false');drawer.setAttribute('aria-labelledby','custom-title');
 drawer.innerHTML=`<header class="custom-heading"><h2 id="custom-title">Edit room scene</h2><label class="custom-room-label">Room<span class="field-wrap cu-quiet-field"><select id="custom-target"></select></span></label>${button('Your preview','id="custom-self-preview"')}${button('Back to room','id="custom-close"')}</header>
 <section class="custom-workspace"><div class="custom-canvas-panel"><div class="custom-toolbar"><div class="custom-tabs" role="group" aria-label="Scene view">${button('Edit','data-custom-view="edit"')}${button('Guest preview','data-custom-view="preview"')}${button('Show Live','data-custom-view="live"')}</div><span id="custom-preview-label" class="custom-badge">Private draft</span></div><div id="custom-preview" class="custom-preview"></div><p id="custom-audience" class="custom-caption"></p><p id="custom-projection-status" class="custom-caption" role="status"></p></div>
 <div class="custom-inspector"><h3>Layers</h3><div id="custom-layers" class="custom-layers"></div><div class="custom-add-row" aria-label="Add a layer">${button('+ Text','id="custom-add-text"')}${button('+ Image / GIF','id="custom-add-image"')}${button('+ Logo','id="custom-add-logo"')}</div><section id="custom-selection" aria-label="Selected layer"></section><p class="custom-storage-note">Local files stay in this page. Reloading clears edits and files.</p></div></section>
 <div id="custom-feedback" class="custom-feedback" role="status" hidden></div><div id="custom-reconcile" hidden>${button('Check Live scene','id="custom-check-live"')}${button('Keep my draft','id="custom-keep" hidden')}</div>
 <footer class="custom-footer">${button('Reset draft','id="custom-reset"')}<p id="custom-apply-scope"></p>${button('Apply','id="custom-apply"')}</footer><input id="custom-file" type="file" accept="image/gif,image/png,image/jpeg,image/webp" hidden>`;
 drawer.classList.add('cu-paper-surface');for(const node of drawer.querySelectorAll('.custom-canvas-panel,.custom-inspector'))node.classList.add('cu-paper-surface');for(const node of drawer.querySelectorAll('#custom-add-text,#custom-add-image,#custom-add-logo')){node.classList.remove('cu-button');node.classList.add('cu-utility','cu-utility--label','editor-add-tool');node.firstElementChild.classList.remove('face');node.firstElementChild.classList.add('cu-utility-face');}presentEditorControls(drawer);document.body.append(drawer);const $=id=>drawer.querySelector('#'+id);
 const ambient=createAmbientOutput();const liveRoot=document.createElement('div');liveRoot.id='local-composition';document.querySelector('#scene-stage').append(liveRoot);const liveComposition=mountCompositionView(liveRoot,{externalVideo:ambient.video});
 let opened=false,target=getState().joinedRoomId,view='edit',selection='prompt',previousRole=getState().role,sequence=0,importing=false,localError='',opener=null,cropping=false,destination='canvas';
 const mediaStore=createLocalMediaStore(),importedURLs=new Set(),centers=new Map(),importLifetime=createMediaImportLifetime({getRole:()=>getState().role});
 const available=()=>Object.values(getState().rooms).filter(r=>!['hidden','ended'].includes(r.status));
 let lastRosterFingerprint=null;
 const label=id=>id==='main'?'Main circle':getState().rooms[id]?.name||'Circle';
 const canvas=mountCompositionView($('custom-preview'),{editable:true,onSelect:id=>{selection=id;render();},onChange:edit});
 const world=mountEditorWorldPreview($('custom-preview'),{getScene,getState,onSelect:id=>{selection=id;render();},onPromptChange:text=>edit({text}),onMediaChange:change=>{if(opened&&view==='edit')updateSelected(change,'center');},onStatus:message=>{$('custom-projection-status').textContent=message;}});
 const cacheCenter=id=>{const m=controller.snapshot(id).live.centerMedia;centers.set(id,m?Object.freeze({...m,asset:Object.freeze({...m.asset})}):null);};
 function fit(){if(!opened)return;const header=document.querySelector('.consumer-header').getBoundingClientRect(),dock=document.querySelector('.call-dock').getBoundingClientRect();drawer.style.top=header.bottom+8+'px';drawer.style.bottom=Math.max(0,innerHeight-dock.top)+12+'px';}
 function cancelImport(){importLifetime.cancel();$('custom-file').value='';importing=false;localError='';}
 function close(returnFocus=true){opened=false;drawer.hidden=true;canvas.cancel();canvas.suspend();world.cancel();document.body.dataset.roomEditorOpen='false';onEditingChange(false);if(returnFocus)(opener?.isConnected?opener:document.querySelector('#more'))?.focus({preventScroll:true});}
 function open(roomId=getState().joinedRoomId){if(getState().role!=='host'||!available().some(r=>r.id===roomId))return;target=roomId;controller.snapshot(target);opener=document.activeElement;opened=true;view='edit';selection='prompt';cropping=false;drawer.hidden=false;document.body.dataset.roomEditorOpen='true';onEditingChange(true);world.recapture();fit();render();$('custom-target').focus({preventScroll:true});}
 function appliedAppearance(){for(const room of available())cacheCenter(room.id);const scene=controller.snapshot(getState().joinedRoomId).live;document.body.dataset.localRoomPreset=scene.preset;ambient.sync(getState().joinedRoomId,scene);liveComposition.render(scene,{roomId:getState().joinedRoomId});renderPersonal();}
 function edit(change){try{localError='';controller.edit(target,change);render();}catch(error){localError=error.message;renderStatus();}}
 function item(scene,id=selection){if(id==='background')return scene.background;if(id==='center')return scene.centerMedia;if(id==='prompt')return{type:'prompt',text:scene.text,visible:scene.visible};return scene.elements.find(e=>e.id===id)||(id==='legacy-logo'&&scene.logo?{id,type:'logo',frame:{x:.03,y:.82,w:.22,h:.12},backing:{kind:'none',tint:'cream',opacity:1,roundness:.3}}:null);}
 function updateSelected(change,id=selection){const draft=controller.snapshot(target).draft,current=item(draft,id);if(!current)return;if(id==='prompt')edit(change);else if(id==='background')edit({background:{...current,...change}});else if(id==='center')edit({centerMedia:{...current,...change}});else edit({logo:current.type==='logo'?false:draft.logo,elements:draft.elements.some(e=>e.id===current.id)?draft.elements.map(e=>e.id===current.id?{...current,...change}:e):[...draft.elements,{...current,...change}]});}
 function control(label,html){const field=/<textarea|<select|type="number"/.test(html)?'<span class="field-wrap cu-quiet-field">'+html+'</span>':html;return `<label class="custom-field">${label}${field}</label>`;}
 function range(label,property,min,max,step='1',scope=''){return control(label,`<span class="custom-range"><input type="range" data-property="${property}" data-scope="${scope}" min="${min}" max="${max}" step="${step}"><output data-output="${property}"></output></span>`);}
 function paintInspector(scene,readOnly){const panel=$('custom-selection'),value=item(scene);const key=JSON.stringify([selection,value?.type,!!value,value?.asset?.id,readOnly,view,cropping]);if(panel.dataset.key!==key){panel.dataset.key=key;let html='';
  if(selection==='prompt'){html='<h3>Center prompt</h3>'+control('Prompt',`<textarea id="custom-text" maxlength="240" rows="3"></textarea>`)+`<label class="custom-check"><input id="custom-visible" type="checkbox">Show center prompt</label><p class="custom-hint">This is the room’s prompt. Add a Text layer for freely placed text.</p>`;}
  else if(selection==='background'){html='<h3>Background</h3><div class="custom-presets">'+button('Paper','data-preset="paper"')+button('Forest','data-preset="forest"')+button('Day video','data-preset="ambient-day"')+button('Night video','data-preset="ambient-night"')+'</div><p class="custom-hint">Day and Night · 15-second demo clips</p>'+button('Upload image or GIF','data-import="background"');if(value)html+='<p class="custom-asset-name">'+esc(value.asset.name)+'</p>';}
  else if(selection==='center'){html='<h3>Circle center image</h3><p class="custom-hint">Image or GIF in the room’s perspective. Drag it on the canvas to move.</p>';if(!value)html+=button('Upload image or GIF','data-import="center"');}
  else html='<h3>'+esc(value?.type==='text'?'Text':value?.type==='logo'?'Logo':'Image')+'</h3>';
  if(value?.type==='logo')html+=button('Upload your logo','data-import="new-logo"')+'<p class="custom-hint">PNG, GIF, JPEG or WebP. Transparency is preserved.</p>';
 if(value&&selection!=='prompt'){
   if(value.type==='text')html+=control('Text','<textarea id="custom-element-text" maxlength="1000" rows="3"></textarea>')+range('Text size','fontSize',12,80,1,'textStyle')+`<div class="custom-add-row" aria-label="Text alignment">${button('Left','data-align="left"')}${button('Center','data-align="center"')}${button('Right','data-align="right"')}</div><label class="custom-check"><input id="custom-italic" type="checkbox">Italic</label>`;
   if(value.asset&&selection!=='background')html+='<p class="custom-asset-name">'+esc(value.asset.name)+'</p><div class="custom-add-row">'+button('Replace',`data-import="${esc(selection)}"`)+button('Remove','id="custom-remove"')+'</div>';
   if(selection==='background')html+='<div class="custom-add-row">'+button('Replace','data-import="background"')+button('Remove','id="custom-remove"')+'</div>';
   if(selection==='background'||value.type==='image')html+=control('Framing','<select data-property="fit"><option value="cover">Fill frame</option><option value="contain">Fit whole image</option></select>')+(value.type==='image'?button(cropping?'Crop active · drag image':'Crop image','id="custom-crop"'):'')+range('Crop left / right','cropX',0,100)+range('Crop up / down','cropY',0,100);
   if(selection==='background'){html+=range('Soften paper overlay','soften',0,85)+`<p class="custom-hint">0% keeps the source’s full color.</p>`;if(value.kind==='video')html+=range('Host default volume','defaultVolume',0,100,1,'ambience')+'<p class="custom-hint">Starting level for this room. Personal volume stays personal.</p>'+button('Your ambiance controls','data-ambience-open');}
   if(selection==='center')html+=range('Size','scale',25,300,5)+range('Soft edges','edgeFeather',0,12,.5)+'<label class="custom-check"><input id="custom-media-visible" type="checkbox">Show center image</label>';
   if(value.type==='image')html+=range('Soft edges','edgeFeather',0,12,.5);
   if(value.frame){html+='<p class="custom-hint">Drag to move · corner handles resize · arrow keys nudge</p><details><summary>Position and size</summary><div class="custom-frame-fields">';for(const[k,l]of[['x','Left'],['y','Top'],['w','Width'],['h','Height']])html+=control(l,`<input type="number" data-frame="${k}" min="${k==='w'||k==='h'?4:0}" max="100" step="1">`);html+='</div></details><details open><summary>Paper backing</summary><label class="custom-check"><input id="custom-backing" type="checkbox">Show paper backing</label>'+control('Paper color','<select data-property="tint" data-scope="backing"><option value="cream">Cream</option><option value="sage">Sage</option><option value="gold">Warm gold</option></select>')+range('Roundness','roundness',0,100,1,'backing')+range('Paper opacity','opacity',0,100,1,'backing')+'</details>';if(!value.asset)html+=button('Remove layer','id="custom-remove"');}
  }
  panel.innerHTML=html;presentEditorControls(panel);ink(panel);
 }
 for(const el of panel.querySelectorAll('button,input,select,textarea'))el.disabled=readOnly;
 const set=(id,val,checked=false)=>{const el=$(id);if(el){if(checked)el.checked=!!val;else if(el.value!==String(val))el.value=val;}};
 set('custom-text',scene.text);set('custom-visible',scene.visible,true);set('custom-element-text',value?.text??'');set('custom-media-visible',value?.visible,true);set('custom-italic',value?.textStyle?.italic??true,true);set('custom-backing',value?.backing?.kind==='paper',true);
 for(const el of panel.querySelectorAll('[data-property]')){const k=el.dataset.property,scope=el.dataset.scope;let v=scope==='ambience'?scene.ambience[k]:scope?value?.[scope]?.[k]:value?.[k];if(v===undefined)v=k==='fit'?'contain':0;const numeric=el.type==='range';el.value=numeric?(k==='fontSize'?v*480:v*100):v;const out=el.closest('label')?.querySelector('output');if(out)out.textContent=Math.round(Number(el.value))+(k==='fontSize'?' px':'%');}
 for(const el of panel.querySelectorAll('[data-frame]'))el.value=Math.round(value.frame[el.dataset.frame]*100);
 for(const b of panel.querySelectorAll('[data-align]'))b.setAttribute('aria-pressed',String((value?.textStyle?.align||'left')===b.dataset.align));
 for(const b of panel.querySelectorAll('[data-preset]'))b.setAttribute('aria-pressed',String(b.dataset.preset===scene.preset&&scene.background?.kind!=='video'||b.dataset.preset===scene.background?.asset.id));
 }
 function renderStatus(){const snap=controller.snapshot(target),message=localError||(importing?'Opening local image…':snap.message);$('custom-feedback').hidden=!message;$('custom-feedback').textContent=message||'';$('custom-feedback').dataset.phase=localError?'rejected':snap.phase;$('custom-reconcile').hidden=!['conflict','review'].includes(snap.phase);$('custom-check-live').hidden=snap.phase!=='conflict';$('custom-keep').hidden=snap.phase!=='review';$('custom-reset').disabled=!!snap.pending||!importing&&!snap.dirty&&!['conflict','review'].includes(snap.phase);$('custom-apply').disabled=importing||snap.busy||!snap.dirty||view==='live'||['conflict','review'].includes(snap.phase);$('custom-apply').querySelector('.face').textContent=snap.pending?'Applying…':(snap.phase==='rejected'?'Retry Apply (':'Apply (')+label(target)+')';$('custom-apply').setAttribute('aria-label',(snap.phase==='rejected'?'Retry Apply to ':'Apply to ')+label(target));}
 function render(){if(!opened)return;const snap=controller.snapshot(target),scene=view==='live'?snap.live:snap.draft,readOnly=view!=='edit'||!!snap.pending||importing;
 const choices=available(),key=JSON.stringify(choices.map(r=>[r.id,r.name]));if($('custom-target').dataset.key!==key){$('custom-target').replaceChildren(...choices.map(r=>new Option(label(r.id),r.id)));$('custom-target').dataset.key=key;}$('custom-target').value=target;
 for(const b of drawer.querySelectorAll('[data-custom-view]'))b.setAttribute('aria-pressed',String(view===b.dataset.customView));$('custom-preview-label').textContent=view==='live'?'Live · local':view==='preview'?'Private · silent':'Private draft';$('custom-audience').textContent=(view==='live'?'Applied locally':'Only you see these changes')+' · '+roomMembers(getState(),target).length+' people in '+label(target);$('custom-apply-scope').textContent='Updates '+label(target)+' only · Page-session local';
 const entries=[['prompt','T','Center prompt'],...scene.elements.map(e=>[e.id,e.type==='text'?'T':e.type==='logo'?'◉':'▧',e.type==='text'?e.text:e.type==='logo'?'CircleUp logo':e.asset.name]),...(scene.logo&&!scene.elements.some(e=>e.type==='logo')?[['legacy-logo','◉','CircleUp logo']]:[]),['center','◇',scene.centerMedia?.asset.name||'Circle center image'],['background','▧','Background']];
 const layers=$('custom-layers'),layersKey=JSON.stringify([entries,selection]);if(layers.dataset.key!==layersKey){layers.dataset.key=layersKey;layers.replaceChildren(...entries.map(([id,icon,name])=>{const b=document.createElement('button');b.type='button';b.className='custom-layer';b.dataset.selectLayer=id;b.setAttribute('aria-pressed',String(selection===id));const i=document.createElement('span');i.className='layer-symbol';i.textContent=icon;const t=document.createElement('span');t.textContent=name;const grip=document.createElement('span');grip.className='layer-grip';grip.textContent='⠿';grip.setAttribute('aria-hidden','true');b.append(i,t,grip);return b;}));const locked=document.createElement('p');locked.className='custom-layer custom-locked';locked.textContent='♧ Participant seats · locked';layers.append(locked);}
 paintInspector(scene,readOnly);canvas.render(scene,{roomId:target,selection,editing:!readOnly,crop:cropping});world.render(scene,{roomId:target,selection,editing:!readOnly});for(const b of drawer.querySelectorAll('#custom-add-text,#custom-add-image,#custom-add-logo'))b.disabled=readOnly;renderStatus();fit();createSelectFan($('custom-target'),{namespace:'editor-room',label:'Room'})?.sync();
 }
 function prepareState(){for(const room of available())cacheCenter(room.id);}
 function sync(){demo.querySelector('select').disabled=getState().role!=='host';const nextRoster=editorRosterFingerprint(getState(),roomMembers,target);if(lastRosterFingerprint!==null&&lastRosterFingerprint!==nextRoster){canvas.cancel();world.cancel();world.recapture();}lastRosterFingerprint=nextRoster;if(previousRole!==getState().role){cancelImport();controller.retire();previousRole=getState().role;if(opened)close();}if(opened&&!available().some(r=>r.id===target))close();appliedAppearance();if(opened)render();}
 $('custom-target').addEventListener('change',e=>{canvas.cancel();world.cancel();target=e.target.value;view='edit';selection='prompt';localError='';cropping=false;world.recapture();render();});
 $('custom-selection').addEventListener('input',e=>{const el=e.target;if(el.id==='custom-text'){edit({text:el.value});return;}if(el.id==='custom-element-text'){updateSelected({text:el.value});return;}if(el.dataset.frame&&el.value!==''&&Number.isFinite(Number(el.value))){const value=item(controller.snapshot(target).draft),f={...value.frame,[el.dataset.frame]:Math.max(Number(el.min),Math.min(Number(el.max),Number(el.value)))/100};f.w=Math.min(f.w,1-f.x);f.h=Math.min(f.h,1-f.y);updateSelected({frame:f});return;}if(el.dataset.property){const k=el.dataset.property,scope=el.dataset.scope;let v=el.type==='range'?Number(el.value)/(k==='fontSize'?480:100):el.value;const draft=controller.snapshot(target).draft,value=item(draft);if(scope==='ambience')edit({ambience:{...draft.ambience,[k]:v}});else if(scope)updateSelected({[scope]:{...value[scope],[k]:v}});else updateSelected({[k]:v});}});
 $('custom-selection').addEventListener('change',e=>{if(e.target.id==='custom-visible')edit({visible:e.target.checked});if(e.target.id==='custom-media-visible')updateSelected({visible:e.target.checked});if(e.target.id==='custom-backing'){const b=item(controller.snapshot(target).draft).backing;updateSelected({backing:{...b,kind:e.target.checked?'paper':'none'}});}if(e.target.id==='custom-italic'){const s=item(controller.snapshot(target).draft).textStyle;updateSelected({textStyle:{...s,italic:e.target.checked}});}});
 $('custom-file').addEventListener('change',async e=>{const file=e.target.files?.[0];if(!file)return;const roomId=target,where=destination,token=importLifetime.begin(roomId);importing=true;localError='';render();try{const asset=await mediaStore.importFile(file);importedURLs.add(asset.url);if(!importLifetime.isCurrent(token))return;const draft=controller.snapshot(roomId).draft;
 if(where==='new-logo'){const id='logo-image-'+(++sequence),ratio=(asset.height||1)/(asset.width||1),w=.28,h=Math.min(.4,w*$('custom-preview').clientWidth/$('custom-preview').clientHeight*ratio);controller.edit(roomId,{elements:[...draft.elements,{id,type:'image',asset:{...asset,name:'Logo · '+asset.name},frame:{x:.05,y:Math.min(.75,1-Math.max(.04,h)),w,h:Math.max(.04,h)},fit:'contain',edgeFeather:.04,backing:{kind:'none',tint:'cream',opacity:1,roundness:.3}}]});if(roomId===target)selection=id;}else if(where==='background')controller.edit(roomId,{background:{kind:'image',asset,fit:'cover',cropX:.5,cropY:.5,soften:0}});else if(where==='center')controller.edit(roomId,{centerMedia:{asset,visible:true,scale:draft.centerMedia?.scale??1,offsetX:draft.centerMedia?.offsetX??0,offsetZ:draft.centerMedia?.offsetZ??0,edgeFeather:draft.centerMedia?.edgeFeather??.04}});else{const old=draft.elements.find(el=>el.id===where),id=old?.id||'image-'+(++sequence);const replacement={...old,id,type:'image',asset,frame:old?.frame||{x:.1,y:.15,w:.35,h:.35},fit:old?.fit||'contain',cropX:.5,cropY:.5,edgeFeather:old?.edgeFeather??.04};controller.edit(roomId,{elements:old?draft.elements.map(el=>el.id===id?replacement:el):[...draft.elements,replacement]});if(roomId===target)selection=id;}if(roomId===target&&['center','background'].includes(where))selection=where;
 }catch(error){if(importLifetime.isCurrent(token)&&roomId===target)localError=error.message;}finally{if(importLifetime.complete(token)){importing=false;e.target.value='';if(opened)render();}}});
 drawer.addEventListener('click',async e=>{if(e.target.closest('#custom-self-preview')){document.querySelector('#corner-self')?.click();return;}if(e.target.closest('#custom-close'))return close();const layer=e.target.closest('[data-select-layer]');if(layer){selection=layer.dataset.selectLayer;cropping=false;render();return;}const tab=e.target.closest('[data-custom-view]');if(tab){view=tab.dataset.customView;cropping=false;canvas.cancel();world.cancel();render();return;}const upload=e.target.closest('[data-import],#custom-add-image');if(upload){destination=upload.dataset.import||'canvas';$('custom-file').value='';$('custom-file').click();return;}
 const preset=e.target.closest('[data-preset]');if(preset){const id=preset.dataset.preset;edit(id==='paper'?{preset:'paper',background:null}:id==='forest'?{preset:'forest',background:{kind:'image',asset:{id:'builtin-forest',url:'assets/forest-night.png',name:'Forest at dusk',type:'image/png',width:1586,height:992},fit:'cover',cropX:.5,cropY:.5,soften:0}}:{background:{kind:'video',asset:{id,url:'assets/'+id+'.mp4',name:(id==='ambient-day'?'Day':'Night')+' · 15-second demo',type:'video/mp4',width:1280,height:720},fit:'cover',cropX:.5,cropY:.5,soften:0}});return;}
 const align=e.target.closest('[data-align]');if(align){const value=item(controller.snapshot(target).draft);updateSelected({textStyle:{...value.textStyle,align:align.dataset.align}});return;}
 if(e.target.closest('#custom-add-text')){const id='text-'+(++sequence);selection=id;edit({elements:[...controller.snapshot(target).draft.elements,{id,type:'text',text:'Your text',frame:{x:.08,y:.08,w:.44,h:.16},textStyle:{fontSize:32/480,align:'left',italic:true},backing:{kind:'paper',tint:'cream',opacity:.95,roundness:.3}}]});return;}
 if(e.target.closest('#custom-add-logo')){const draft=controller.snapshot(target).draft,existing=draft.elements.find(el=>el.type==='logo');selection=existing?.id||'logo-'+(++sequence);if(existing)return render();edit({logo:false,elements:[...draft.elements,{id:selection,type:'logo',frame:{x:.04,y:.82,w:.27,h:.12},backing:{kind:'none',tint:'cream',opacity:1,roundness:.3}}]});return;}
 if(e.target.closest('#custom-crop')){cropping=!cropping;render();return;}
 if(e.target.closest('#custom-remove')){const draft=controller.snapshot(target).draft;if(selection==='background')edit({background:null,preset:'paper'});else if(selection==='center')edit({centerMedia:null});else edit({logo:selection==='legacy-logo'?false:draft.logo,elements:draft.elements.filter(el=>el.id!==selection)});selection='background';render();return;}
 if(e.target.closest('#custom-reset')){canvas.cancel();world.cancel();cancelImport();controller.reset(target);view='edit';render();return;}
 if(e.target.closest('#custom-check-live')){controller.checkLive(target);view='live';render();return;}
 if(e.target.closest('#custom-keep')){controller.keepDraft(target);view='edit';render();return;}
 if(e.target.closest('#custom-apply')){const roomId=target,pending=controller.apply(roomId);render();const result=await pending;if(result.status==='applied'){cacheCenter(roomId);onApplied(roomId);}appliedAppearance();if(opened&&roomId===target){if(result.status==='applied')view='live';world.recapture();render();}}
 });
 const personal=document.createElement('section');
 personal.id='your-ambience';personal.hidden=true;
 personal.setAttribute('role','dialog');personal.setAttribute('aria-modal','false');personal.setAttribute('aria-labelledby','personal-ambient-title');
 personal.className='cu-paper-surface ambience-panel';
 personal.innerHTML=`<header><h3 id="personal-ambient-title">Ambience</h3>${button('×','id="personal-close" aria-label="Close Ambience"')}</header>
 <p id="personal-ambient-context" class="ambience-context"></p>
 <div class="ambience-state" role="status" aria-live="polite" aria-atomic="true"><h4 id="personal-ambient-status"></h4><p id="personal-ambient-detail"></p></div>
 ${button('Enable sound','id="personal-enable"')}
 <label class="custom-field ambience-volume" for="personal-volume"><span>Your volume <output id="personal-volume-value" for="personal-volume">25%</output></span><input id="personal-volume" type="range" min="0" max="100" step="1"></label>
 <div class="ambience-default"><span id="personal-host-default">Host default: 25%</span>${button('Use host default','id="personal-reset"')}</div>
 ${button('Edit room background','id="personal-edit-background" hidden')}
 <p class="ambience-scope">Only what you hear changes.</p>`;
 const closeUtility=personal.querySelector('#personal-close');closeUtility.classList.remove('cu-button');closeUtility.classList.add('cu-utility');closeUtility.firstElementChild.classList.remove('face');closeUtility.firstElementChild.classList.add('cu-utility-face');
 presentEditorControls(personal);document.body.append(personal);
 const p=id=>personal.querySelector('#'+id);
 let ambienceOpener=null;
 const setText=(node,value)=>{if(node.textContent!==value)node.textContent=value;};
 function ambiencePresentation(){
  const snap=ambient.snapshot(),facts=ambientTrackFacts(snap.asset,document.baseURI),presentation=deriveAmbienceStatus(snap,{facts});
  const id=snap.roomId||getState().joinedRoomId,room=getState().rooms[id],live=controller.snapshot(id).live;
  const sourceName=snap.hasVideo?presentation.sourceName:live.background?.asset.name||(live.preset==='forest'?'Forest background':'Paper background');
  return {...presentation,roomId:id,roomName:room?.name||label(id),sourceName,snapshot:snap};
 }
 function placeAmbience(){
  if(personal.hidden)return;
  const visual=window.visualViewport,viewport={left:visual?.offsetLeft??0,top:visual?.offsetTop??0,width:visual?.width??innerWidth,height:visual?.height??innerHeight};
  const anchor=document.querySelector('#more').getBoundingClientRect(),width=Math.min(340,viewport.width-16);
  personal.style.width=width+'px';
  const fit=fitPopover({anchor,width,height:personal.scrollHeight,viewport,gap:8,gutter:8});
  const values={left:fit.left+'px',top:fit.top+'px',bottom:'auto',maxHeight:fit.maxHeight+'px'};
  for(const [name,value]of Object.entries(values))if(personal.style[name]!==value)personal.style[name]=value;
  personal.dataset.placement=fit.side;
 }
 function renderPersonal(){
  const state=ambiencePresentation();
  if(personal.dataset.state!==state.state)personal.dataset.state=state.state;
  setText(p('personal-ambient-context'),state.roomName+' · '+state.sourceName);
  setText(p('personal-ambient-status'),state.title);setText(p('personal-ambient-detail'),state.detail);
  const action=p('personal-enable');action.disabled=state.actionDisabled;setText(action.querySelector('.face'),state.actionLabel);
  p('personal-volume').disabled=!state.canAdjustVolume;
  const value=String(state.volumePercent);if(p('personal-volume').value!==value)p('personal-volume').value=value;
  p('personal-volume').style.setProperty('--ambience-level',value+'%');
  setText(p('personal-volume-value'),value+'%');setText(p('personal-host-default'),'Host default: '+state.hostDefaultPercent+'%');
  p('personal-reset').disabled=!state.canUseDefault;
  p('personal-edit-background').hidden=state.state!=='no-video'||getState().role!=='host';
  placeAmbience();
 }
 function closeAmbience(restoreFocus=true){
  personal.hidden=true;
  if(restoreFocus)(ambienceOpener?.isConnected?ambienceOpener:document.querySelector('#more'))?.focus({preventScroll:true});
 }
 function openAmbience({opener=document.querySelector('#more')}={}){
  ambienceOpener=opener;personal.hidden=false;renderPersonal();
  (p('personal-enable').disabled?p('personal-close'):p('personal-enable')).focus({preventScroll:true});
 }
 function ambienceSummary(){const state=ambiencePresentation();return{state:state.state,title:state.title,roomId:state.roomId,volumePercent:state.volumePercent,muted:state.muted};}
 ambient.subscribe(renderPersonal);
 document.addEventListener('click',event=>{const trigger=event.target.closest('[data-ambience-open]');if(trigger)openAmbience({opener:trigger});});
 document.addEventListener('pointerdown',event=>{if(!personal.hidden&&!personal.contains(event.target)&&!event.target.closest('[data-ambience-open],#more'))closeAmbience(false);},true);
 p('personal-close').onclick=()=>closeAmbience();
 p('personal-enable').onclick=()=>{
  const action=ambiencePresentation().action;
  if(action==='mute'){ambient.setMuted(true);return;}
  if(action==='unmute'){
   ambient.setMuted(false);
   const snap=ambient.snapshot();
   if(snap.audioEnabled&&snap.phase==='playing'&&snap.graph.contextState==='running'&&!snap.media.paused)return;
  }else if(!['enable','resume','retry'].includes(action))return;
  void ambient.enableFromGesture();
 };
 p('personal-volume').oninput=event=>ambient.setVolume(Number(event.target.value)/100);
 p('personal-reset').onclick=()=>ambient.useHostDefault();
 p('personal-edit-background').onclick=()=>{if(getState().role!=='host')return;closeAmbience(false);open(getState().joinedRoomId);selection='background';render();};
 window.addEventListener('resize',placeAmbience);window.visualViewport?.addEventListener('resize',placeAmbience);window.visualViewport?.addEventListener('scroll',placeAmbience);
 const demo=document.createElement('label');demo.className='custom-demo';demo.innerHTML='Local editor Apply example<select id="custom-demo-outcome"><option value="normal">Normal local commit</option><option value="reject">Reject next Apply</option><option value="conflict">Advance revision before Apply</option></select>';document.querySelector('#demo-panel').append(demo);demo.querySelector('select').onchange=e=>controller.demoNext(e.target.value);
 document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(e.target.isContentEditable){e.preventDefault();e.stopImmediatePropagation();e.target.blur();return;}if(!personal.hidden){e.preventDefault();e.stopImmediatePropagation();closeAmbience();return;}if(opened&&!document.querySelector('#corner-self-dialog')?.open){e.preventDefault();e.stopImmediatePropagation();close();}},true);
 const observer=new ResizeObserver(()=>{if(opened){fit();world.recapture();render();}});observer.observe($('custom-preview'));window.addEventListener('resize',fit);
 addEventListener('pagehide',()=>{window.removeEventListener('resize',placeAmbience);window.visualViewport?.removeEventListener('resize',placeAmbience);window.visualViewport?.removeEventListener('scroll',placeAmbience);mediaStore.dispose();ambient.dispose();canvas.dispose();world.dispose();liveComposition.dispose();observer.disconnect();});
 sync();return Object.freeze({open,close,openAmbience,ambienceSummary,sync,prepareState,reset(){cancelImport();controller.retire({reset:true});if(opened)close();sync();},snapshot:id=>controller.snapshot(id),getCenterComposition:id=>centers.get(id)??null,ownsMediaURL:url=>importedURLs.has(url)||controller.referencesMediaURL(url),ambientSnapshot:()=>ambient.snapshot()});
}
