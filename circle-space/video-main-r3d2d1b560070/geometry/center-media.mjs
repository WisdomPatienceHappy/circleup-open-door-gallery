/** Pure center-image placement. No DOM, camera ownership, text layout or asset lifetime. */
const MODES=new Set(['text','image','both','empty']);
const finite=(v,name)=>{if(!Number.isFinite(v))throw TypeError(name+' must be finite.');return v;};
const positive=(v,name)=>{finite(v,name);if(v<=0)throw RangeError(name+' must be positive.');return v;};
const range=(v,fallback,min,max,name)=>{const n=v===undefined?fallback:v;finite(n,name);if(n<min||n>max)throw RangeError(name+' must be within '+min+'..'+max+'.');return n;};
const identityText=(v,name)=>{if(typeof v!=='string'||!v.trim()||v.length>16384)throw TypeError(name+' must be nonempty text.');return v;};
function url(v,name){identityText(v,name);if(/^\s*(?:javascript|vbscript):/i.test(v))throw TypeError('Unsupported media URL.');return v;}
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const emptyProjection=(resolved,reason)=>({roomId:resolved.roomId,visible:false,reason,identity:structuredClone(resolved.identity),worldPosition:resolved.worldPosition?{...resolved.worldPosition}:null,offset:{...resolved.offset},scale:resolved.scale,support:null,projection:null,rawProjection:null,presentationOffset:{x:0,y:0},cssScale:null});

/**
 * Resolve an already model-owned composition against the authoritative room URL.
 * anchor must be Scene's effective world anchor when layout has transformed it.
 * Missing composition/centerMedia keeps legacy URL-backed placement; explicit null removes it.
 */
export function resolveCenterMedia({room,composition,anchor=room?.anchor}={}){
 if(!record(room))throw TypeError('Room record required.');const roomId=identityText(room.id,'room.id');
 if(!record(room.center)||!MODES.has(room.center.mode)||typeof room.center.text!=='string')throw TypeError('Room center mode and text record required.');
 if(!record(anchor))throw TypeError('Effective world anchor required.');
 const origin={x:finite(anchor.x,'anchor.x'),y:finite(anchor.y??0,'anchor.y'),z:finite(anchor.z,'anchor.z')};
 const centerRecord=structuredClone(room.center),sourceUrl=room.center.imageUrl??null;
 if(sourceUrl!==null)url(sourceUrl,'center.imageUrl');
 if(composition!==undefined&&composition!==null&&!record(composition))throw TypeError('Composition must be an object or null.');
 const provided=composition?.centerMedia;
 let media;
 if(provided===undefined)media=sourceUrl?{asset:{id:sourceUrl,url:sourceUrl},visible:true,scale:1,offsetX:0,offsetZ:0}:null;
 else if(provided===null)media=null;
 else{
  if(!record(provided)||!record(provided.asset))throw TypeError('Center media asset record required.');
  const asset=structuredClone(provided.asset);url(asset.url,'centerMedia.asset.url');asset.id=identityText(asset.id??asset.url,'centerMedia.asset.id');
  const visible=provided.visible===undefined?true:provided.visible;if(typeof visible!=='boolean')throw TypeError('Media visibility must be boolean.');
  media={asset,visible,scale:range(provided.scale,1,.25,3,'media.scale'),offsetX:range(provided.offsetX,0,-3,3,'media.offsetX'),offsetZ:range(provided.offsetZ,0,-3,3,'media.offsetZ')};
 }
 const offset={x:media?.offsetX??0,y:0,z:media?.offsetZ??0},worldPosition=media?{x:finite(origin.x+offset.x,'media.worldX'),y:origin.y,z:finite(origin.z+offset.z,'media.worldZ')}:null;
 const matchesSource=Boolean(media&&sourceUrl!==null&&media.asset.url===sourceUrl),roomVisible=['image','both'].includes(centerRecord.mode),visible=Boolean(media&&matchesSource&&roomVisible&&media.visible);
 const reason=!media?'no-media':!matchesSource?'source-url-mismatch':!roomVisible?'room-image-hidden':!media.visible?'composition-media-hidden':'visible';
 const identity={roomId,sourceUrl,assetId:media?.asset.id??null,assetUrl:media?.asset.url??null};
 return{roomId,centerRecord,media,origin,offset,worldPosition,scale:media?.scale??1,visible,reason,matchesSource,identity,textPolicy:{move:false,automaticStacking:false},coordinateSystem:'world-axis-XZ-from-effective-room-anchor'};
}

/**
 * Same function for candidate and render. Caller supplies its actual projector
 * (including camera screenOffset/focus) and existing centerSizing law at IMAGE q.
 * nativeSupport is measured untransformed wrapper CSS support, not asset pixels.
 */
export function projectCenterMedia(resolved,{project,nativeSupport,scaleAt,presentationAnchor=null}={}){
 if(!record(resolved)||typeof resolved.visible!=='boolean'||!record(resolved.identity))throw TypeError('Resolved center media required.');
 if(!resolved.visible)return emptyProjection(resolved,resolved.reason);
 if(typeof project!=='function'||typeof scaleAt!=='function')throw TypeError('Actual project and scaleAt callbacks required.');
 if(nativeSupport===undefined||nativeSupport===null)return emptyProjection(resolved,'native-support-unavailable');
 if(!record(nativeSupport))throw TypeError('Native wrapper support required.');
 const w=positive(nativeSupport.width,'nativeSupport.width'),h=positive(nativeSupport.height,'nativeSupport.height');
 const p=resolved.worldPosition;if(!p)throw TypeError('Visible media requires a world position.');
 const q=project([finite(p.x,'world.x'),finite(p.y,'world.y'),finite(p.z,'world.z')]);
 if(!record(q)||typeof q.visible!=='boolean')throw TypeError('Projector must explicitly report visibility.');
 if(!q.visible)return emptyProjection(resolved,'unprojectable');
 let x=finite(q.x,'projected.x'),y=finite(q.y,'projected.y');const depth=finite(q.depth,'projected.depth'),presentationOffset={x:0,y:0};positive(q.scale,'projected.scale');
 if(presentationAnchor!==null){
  if(!record(presentationAnchor))throw TypeError('Presentation anchor must be an explicit point or null.');
  const px=finite(presentationAnchor.x,'presentationAnchor.x'),py=finite(presentationAnchor.y,'presentationAnchor.y'),o=resolved.origin;
  const rawAnchor=project([finite(o.x,'origin.x'),finite(o.y,'origin.y'),finite(o.z,'origin.z')]);
  if(!record(rawAnchor)||typeof rawAnchor.visible!=='boolean')throw TypeError('Projector must explicitly report anchor visibility.');
  if(!rawAnchor.visible)return emptyProjection(resolved,'presentation-anchor-unprojectable');
  presentationOffset.x=finite(px-finite(rawAnchor.x,'rawAnchor.x'),'presentationOffset.x');presentationOffset.y=finite(py-finite(rawAnchor.y,'rawAnchor.y'),'presentationOffset.y');x=finite(x+presentationOffset.x,'presented.x');y=finite(y+presentationOffset.y,'presented.y');
 }
 const baseCssScale=positive(scaleAt(structuredClone(q)),'baseCssScale'),cssScale=positive(baseCssScale*resolved.scale,'cssScale'),width=positive(w*cssScale,'support.width'),height=positive(h*cssScale,'support.height');
 const support={x,y,width,height,left:finite(x-width/2,'support.left'),right:finite(x+width/2,'support.right'),top:finite(y-height/2,'support.top'),bottom:finite(y+height/2,'support.bottom'),depth,cssScale};
 return{roomId:resolved.roomId,visible:true,reason:'visible',identity:structuredClone(resolved.identity),worldPosition:{...p},offset:{...resolved.offset},scale:resolved.scale,projection:{...structuredClone(q),x,y},rawProjection:structuredClone(q),presentationOffset,baseCssScale,cssScale,support};
}

/** Screen-support intersection only. Never relocates or rescales either element. */
export function centerMediaCollision(textSupport,mediaProjection){
 const base={strategy:'report-only',automaticStacking:false};
 if(!textSupport)return{...base,overlaps:false,reason:'no-text-support',intersection:null,area:0};
 if(!mediaProjection?.visible||!mediaProjection.support)return{...base,overlaps:false,reason:'no-visible-media-support',intersection:null,area:0};
 const rect=(value,label)=>{if(!record(value))throw TypeError(label+' support required.');const x=finite(value.x,label+'.x'),y=finite(value.y,label+'.y'),w=positive(value.width,label+'.width'),h=positive(value.height,label+'.height');return{left:finite(x-w/2,label+'.left'),right:finite(x+w/2,label+'.right'),top:finite(y-h/2,label+'.top'),bottom:finite(y+h/2,label+'.bottom')};};
 const text=rect(textSupport,'text'),media=rect(mediaProjection.support,'media'),left=Math.max(text.left,media.left),right=Math.min(text.right,media.right),top=Math.max(text.top,media.top),bottom=Math.min(text.bottom,media.bottom),overlaps=right>left&&bottom>top;
 const area=overlaps?finite((right-left)*(bottom-top),'intersection.area'):0;
 return{...base,overlaps,reason:overlaps?'support-overlap':'supports-disjoint-or-touching',intersection:overlaps?{left,right,top,bottom,width:right-left,height:bottom-top}:null,area};
}
