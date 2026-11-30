import {mapPreviewPointToStage,unprojectRoomPlane} from './room-plane.mjs';

const clone=value=>structuredClone(value);
const finite=(value,name)=>{if(!Number.isFinite(value))throw TypeError(name+' must be finite');return value;};
const positive=(value,name)=>{finite(value,name);if(value<=0)throw RangeError(name+' must be positive');return value;};
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}
const rect=value=>value&&['left','right','top','bottom'].every(key=>Number.isFinite(value[key]))&&value.right>value.left&&value.bottom>value.top;
function centerRecord(room,id){if(!room||room.id!==id||!room.center||!['text','image','both','empty'].includes(room.center.mode)||typeof room.center.text!=='string'||room.center.imageUrl!=null&&typeof room.center.imageUrl!=='string')throw TypeError('Matching private room and valid center record required');return clone(room.center);}
function metrics(value,name){
 if(!value||typeof value!=='object')throw TypeError(name+' metrics required');positive(value.width,name+'.width');positive(value.height,name+'.height');
 if(name==='text'){
  positive(value.fontSizePx,name+'.fontSizePx');if(typeof value.consumerText!=='boolean')throw TypeError('Measured consumerText flag must be boolean');
  for(const key of['wrapLayouts','captionLayouts'])if(value[key]!==undefined){if(!Array.isArray(value[key]))throw TypeError('Measured text layouts must be an array');for(const layout of value[key]){positive(layout.width,'layout.width');positive(layout.height,'layout.height');positive(layout.cssWidth,'layout.cssWidth');if(layout.lineHeight!==undefined&&layout.lineHeight!==''){const n=typeof layout.lineHeight==='number'?layout.lineHeight:Number.parseFloat(layout.lineHeight);positive(n,'layout.lineHeight');}}}
  if(value.baseSupport){positive(value.baseSupport.width,'baseSupport.width');positive(value.baseSupport.height,'baseSupport.height');}
 }
 return clone(value);
}

/** A frozen projection/geometry capability. It never changes the live room or camera. */
export function createEditorPreviewFrame({id,room,camera,viewport,canvas,usableBounds,anchor,portraits,rings,referenceRect,naturalText,naturalImage,composition,context,computeLayout,projectPoint,isCurrent=()=>true}={}){
 if(typeof id!=='string'||!id||typeof computeLayout!=='function'||typeof projectPoint!=='function'||typeof isCurrent!=='function')throw TypeError('Captured frame identity and pure layout/projector callbacks required');
 const actualRoom=clone(room),actualCamera=clone(camera),screen=clone(viewport),a=clone(anchor),people=freeze(clone(portraits)),loops=freeze(clone(rings)),capturedContext=freeze(clone(context));
 centerRecord(actualRoom,actualRoom.id);positive(screen.width,'viewport.width');positive(screen.height,'viewport.height');positive(screen.focal,'viewport.focal');
 const output={width:positive(canvas?.width,'canvas.width'),height:positive(canvas?.height,'canvas.height')},padding=finite(canvas?.padding??12,'canvas.padding');
 if(padding<0||padding*2>=Math.min(output.width,output.height)||!rect(referenceRect))throw RangeError('Nonempty reference and padded preview canvas required');
 const reference=freeze(clone(referenceRect)),scale=Math.min((output.width-2*padding)/(reference.right-reference.left),(output.height-2*padding)/(reference.bottom-reference.top));
 const transform=freeze({kind:'uniform-captured-screen',scale,offsetX:output.width/2-(reference.left+reference.right)/2*scale,offsetY:output.height/2-(reference.top+reference.bottom)/2*scale,viewport:{width:screen.width,height:screen.height},canvas:output,clipToCanvas:false,clipToViewport:false});
 const descriptor=freeze({id,roomId:actualRoom.id,context:capturedContext,viewport:screen,canvas:output,usableBounds:clone(usableBounds),anchor:a,camera:actualCamera,referenceRect:reference,transform,coordinateSystem:'world-axis-XZ-from-effective-room-anchor',presentation:'captured-current-scene; not a prediction of joining',static:true});
 const issued=new WeakSet();
 function projectDraft({privateRoomSnapshot=actualRoom,centerDraft,centerMedia=composition?.centerMedia,textMetrics,imageMetrics}={}){
  const draftRoom={...clone(actualRoom),center:centerRecord(centerDraft?{id:actualRoom.id,center:centerDraft}:privateRoomSnapshot,actualRoom.id)},c=draftRoom.center,old=actualRoom.center,needsMetrics=[];
  const sameText=c.mode===old.mode&&c.text===old.text,sameImage=c.mode===old.mode&&c.imageUrl===old.imageUrl;
  let text=textMetrics,image=imageMetrics;
  for(const [name,value]of[['text',text],['image',image]])if(value!==undefined){if(value.contextId!==id||value.mode!==c.mode||name==='text'&&value.text!==c.text||name==='image'&&value.assetUrl!==c.imageUrl)throw TypeError('Draft '+name+' measurement identity does not match captured context and center');}
  const expectedConsumerText=Boolean(capturedContext.consumerPresentation&&c.mode!=='empty');
  if(text!==undefined&&text.consumerText!==expectedConsumerText)throw TypeError('Draft text measurement presentation differs from captured consumer context');
  if(text===undefined){if(sameText&&naturalText)text=clone(naturalText);else needsMetrics.push('text');}
  const imagePresent=['image','both'].includes(c.mode)&&Boolean(c.imageUrl),imageNeedsSupport=imagePresent&&centerMedia!==null&&centerMedia?.visible!==false;
  if(image===undefined){if(sameImage&&naturalImage)image=clone(naturalImage);else if(imageNeedsSupport)needsMetrics.push('image');}
  const base={frameId:id,roomId:actualRoom.id,stale:!isCurrent(),descriptor,transform,portraits:people,rings:loops,centerRecord:clone(c),metricsPolicy:'actual measured wrapper/glyph/content support; conservative alpha bounds'};
  if(needsMetrics.length)return freeze({...base,valid:false,reason:'draft-metrics-required',needsMetrics,center:null});
  text=metrics(text,'text');if(imagePresent&&image)image=metrics(image,'image');
  const geometry=computeLayout({room:draftRoom,composition:centerMedia===undefined?undefined:{centerMedia:clone(centerMedia)},naturalText:text,naturalImage:imagePresent?image:null,imagePresent});
  const paintsText=capturedContext.joined&&(c.mode==='empty'||!capturedContext.suppressNonemptyText)&&(capturedContext.role==='host'||['text','both'].includes(c.mode)&&Boolean(c.text.trim()));
  const layout=freeze({...base,valid:Boolean(geometry),reason:geometry?'projected':'room-center-unprojectable',needsMetrics:[],center:clone(geometry),paintsText,supportPolicy:'Full measured image/text rectangle. Feather/native alpha are not measured opaque pixels.'});
  issued.add(layout);return layout;
 }
 function inversePoint({layout,point,previewRect}={}){
  if(!layout||!issued.has(layout))throw TypeError('Layout must be issued by this exact captured editor frame');
  if(!isCurrent())return{valid:false,reason:'editor-frame-stale',world:null,offset:null};
  if(!layout.valid||!layout.center?.media?.visible)return{valid:false,reason:'no-visible-center-media',world:null,offset:null};
  const mapped=mapPreviewPointToStage({point,rect:previewRect,transform});
  if(!mapped.valid)return{...mapped,world:null,offset:null};
  return unprojectRoomPlane({point:mapped.point,camera:actualCamera,viewport:screen,anchor:a,planeY:a.y,presentationOffset:layout.center.media.presentationOffset,projectPoint});
 }
 return Object.freeze({descriptor,projectDraft,inversePoint,isCurrent:()=>Boolean(isCurrent())});
}
