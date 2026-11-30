/** Exact95e center layout law with explicit inputs; measurement/cache/lifecycle stay caller-owned. */
const finite=(n,label)=>{if(!Number.isFinite(n))throw TypeError(label+' must be finite.');return n;};
const positive=(n,label)=>{finite(n,label);if(n<=0)throw RangeError(label+' must be positive.');return n;};
function validateBounds(value){if(!value||!['left','right','top','bottom'].every(k=>Number.isFinite(value[k]))||value.left>=value.right||value.top>=value.bottom)throw RangeError('Finite nonempty usable bounds required.');return value;}
function validateNatural(n){positive(n.width,'naturalText.width');positive(n.height,'naturalText.height');}
/** Inputs describe one actual/private room and one candidate/current frame only. */
export function computeCenterLayout(input,helpers){
 if(!input||typeof input!=='object'||!helpers||typeof helpers!=='object')throw TypeError('Explicit center layout inputs and helper dependencies required.');
 const {room,anchor:a,projectedAnchor:raw,naturalText,naturalImage,composition,peopleCount,joined,faceWorldDiameter,elementPresent,imagePresent,role,tuning,flags,getBounds,fallbackBounds,getProjectedPortraits}=input;
 const {centerSizing,resolveCenterMedia,projectCenterMedia,resolveCenterImageMaterial,capSmallCirclePromptScale,fitPromptInterior,placeJoinedCenterText,placeSeatCaption,centerMediaCollision}=helpers;
 if(!room?.center||!a||!raw||!tuning||!flags)throw TypeError('Room/anchor/raw projection/tuning/flags required.');
 for(const k of['x','y','z','radius'])finite(a[k],'anchor.'+k);if(a.radius<0)throw RangeError('Anchor radius must be nonnegative.');
 for(const k of['x','y','scale','depth'])finite(raw[k],'projectedAnchor.'+k);if(typeof raw.visible!=='boolean'||raw.scale<0)throw TypeError('Explicit raw visibility and nonnegative scale required.');
 if(!Number.isInteger(peopleCount)||peopleCount<0)throw RangeError('peopleCount must be a nonnegative integer.');
 for(const v of[joined,elementPresent,imagePresent,flags.steady,flags.exposure,flags.captionMode,flags.editing,flags.paintsText])if(typeof v!=='boolean')throw TypeError('Explicit boolean layout flags required.');
 const usableCache=input.usableBounds==null?null:validateBounds(input.usableBounds),editing=flags.editing,view={kind:flags.viewKind},people={length:peopleCount};
 const isSteady=()=>flags.steady,isExposure=()=>flags.exposure,captionMode=()=>flags.captionMode,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const usableBounds=()=>validateBounds(typeof getBounds==='function'?getBounds():fallbackBounds??usableCache);
 const project=input.project;
 const readPortraits=()=>{if(typeof getProjectedPortraits!=='function')throw TypeError('Free interior requires a snapshot-bound getProjectedPortraits callback.');const value=getProjectedPortraits();if(!Array.isArray(value))throw TypeError('Projected portraits must be an array.');return value;};

  const q=joined&&isSteady()&&usableCache?{...raw,x:(usableCache.left+usableCache.right)/2,y:(usableCache.top+usableCache.bottom)/2}:raw;
  if(!elementPresent||!q.visible&&!(joined&&view.kind==='seat'))return null;
  const natural=naturalText;if(!natural)return null;validateNatural(natural);const scale=centerSizing({mode:tuning.centerMode,projectedScale:q.visible?q.scale:1,faceWorldDiameter:faceWorldDiameter,sizeRatio:tuning.centerSize}).cssScale;
  const image=imagePresent,imageNatural=naturalImage,media=projectCenterMedia(resolveCenterMedia({room,composition:composition,anchor:a}),{project,nativeSupport:image&&imageNatural?imageNatural:null,scaleAt:p=>centerSizing({mode:tuning.centerMode,projectedScale:p.scale,faceWorldDiameter:faceWorldDiameter,sizeRatio:tuning.centerSize}).cssScale,presentationAnchor:joined&&isSteady()?{x:q.x,y:q.y}:null}),imageRect=media.visible?{...media.support}:null,imageMaterial=image?resolveCenterImageMaterial(composition?.centerMedia??{},{imageBox:imageNatural?.imageBox}):null;
  let text={x:q.x,y:q.y,width:natural.width*scale,height:natural.height*scale};
  if(joined){
   let textScale=editing||room.center.mode==='empty'&&role==='host'||view.kind==='seat'?1:scale;if(captionMode()&&!editing&&room.center.mode!=='empty'&&usableCache)textScale=Math.min(textScale,(usableCache.right-usableCache.left-20)/natural.width,(usableCache.bottom-usableCache.top)*.32/natural.height);
   const readableConsumer=(isExposure()||view.kind==='free')&&!editing&&natural.consumerText&&['text','both'].includes(room.center.mode)&&Boolean(room.center.text.trim()),minimumTextScale=readableConsumer?16/natural.fontSizePx:0;if(readableConsumer&&(!Number.isFinite(minimumTextScale)||minimumTextScale<=0))throw TypeError('Measured consumer prompt font must be positive');
   // Preserve the readable floor even when the box is infeasible: the real support
   // then fails the fitter instead of silently shrinking the rendered text.
   textScale=Math.max(.01,textScale,minimumTextScale);textScale=capSmallCirclePromptScale({scale:textScale,fontSizePx:natural.fontSizePx,centerSize:tuning.centerSize,count:people.length,normalConsumer:Boolean(readableConsumer),editing,viewKind:view.kind,cameraStrategy:tuning.cameraStrategy,centerMode:room.center.mode}).scale;let selectedNatural=natural,interior=null;if(view.kind==='free'&&readableConsumer&&room.center.mode==='text'&&natural.wrapLayouts?.length){const anchor={x:q.x,y:q.y+tuning.textVerticalPosition*a.radius*(q.visible?q.scale:1)},portraits=readPortraits(),evaluateLayouts=gapPx=>natural.wrapLayouts.map(layout=>({layout,fit:fitPromptInterior({anchor,naturalSize:layout,preferredScale:Math.max(minimumTextScale,Math.min(1,textScale)),minScale:minimumTextScale,portraits,gapPx})})),best=layouts=>layouts.filter(v=>v.fit.fits).sort((a,b)=>b.fit.scale-a.fit.scale||b.layout.width-a.layout.width)[0];let gapPx=8,layouts=evaluateLayouts(gapPx),chosen=best(layouts);if(!chosen){gapPx=0;layouts=evaluateLayouts(gapPx);chosen=best(layouts);}if(!chosen){const penetration=v=>Math.max(0,...portraits.filter(p=>p.visible).map(p=>p.diameter/2-Math.hypot(Math.max(Math.abs(p.x-anchor.x)-v.fit.width/2,0),Math.max(Math.abs(p.y-anchor.y)-v.fit.height/2,0))));chosen=layouts.sort((a,b)=>penetration(a)-penetration(b))[0];}selectedNatural=chosen.layout;interior={...chosen.fit,gapPx};textScale=chosen.fit.scale;}text=placeJoinedCenterText({anchor:q,naturalSize:selectedNatural,cssScale:textScale,verticalOffset:tuning.textVerticalPosition*a.radius*(q.visible?q.scale:1)});if(interior){text.wrapCssWidth=selectedNatural.cssWidth;text.wrapLineHeight=selectedNatural.lineHeight;text.interior={fits:interior.fits,infeasible:interior.infeasible,reason:interior.reason,gapPx:interior.gapPx,preferredMarginFits:interior.fits&&interior.gapPx===8,blockingPortraitIndices:interior.blockingPortraitIndices};}if(readableConsumer){text.minimumFontPx=16;text.renderedFontPx=natural.fontSizePx*textScale;text.minimumBoxFits=!usableCache||(text.width<=usableCache.right-usableCache.left&&text.height<=usableCache.bottom-usableCache.top);} 
   // Stable joined prompt presentation: no intersection-triggered relocation.
   // The same anchored support is used for paper paint, blockers and framing.
   text.inCirclePaper=readableConsumer&&room.center.mode==='text'&&(isExposure()||view.kind==='free');
   text.viewportFits=!usableCache||(text.left>=usableCache.left&&text.right<=usableCache.right&&text.top>=usableCache.top&&text.bottom<=usableCache.bottom);
   text.front=editing; /* Normal prompt/paper uses room depth: nearer portraits cover it, farther portraits sit behind. */text.caption=captionMode()&&!editing&&room.center.mode!=='empty';
   if(view.kind==='seat'){text=placeSeatCaption({bounds:usableCache??usableBounds(),naturalSize:natural,verticalPosition:tuning.textVerticalPosition,editing});text.offset={x:text.x-q.x,y:text.y-q.y};}
   if(editing){const b=usableBounds(),x=clamp(text.x,b.left+text.width/2+2,Math.max(b.left+text.width/2+2,b.right-text.width/2-2)),top=clamp(text.top,b.top+2,Math.max(b.top+2,b.bottom-text.height-2));text={...text,x,y:top+text.height/2,left:x-text.width/2,right:x+text.width/2,top,bottom:top+text.height,offset:{x:x-q.x,y:top+text.height/2-q.y}};}
  }
  return{...q,scale,text,image:imageRect,media:{...media,material:imageMaterial,collision:centerMediaCollision(flags.paintsText?text:null,media)}};
 
}
