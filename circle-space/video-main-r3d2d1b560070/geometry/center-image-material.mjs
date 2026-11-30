/** Rectangular alpha-mask descriptor only. No source, DOM, frame or lifetime ownership. */
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const fraction=value=>{
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>.12)throw RangeError('edgeFeather must be a finite fraction within0..0.12.');
 return value===0?0:value;
};
/** Canonical direct field, with guarded experimental nested fallback. */
export function normalizeCenterImageMaterial(centerMedia){
 if(centerMedia===undefined)centerMedia={};
 if(!isRecord(centerMedia))throw TypeError('Center media must be a record.');
 if(centerMedia.material!==undefined&&!isRecord(centerMedia.material))throw TypeError('Experimental material must be a record.');
 const direct=centerMedia.edgeFeather===undefined?undefined:fraction(centerMedia.edgeFeather),legacy=centerMedia.material?.edgeFeather===undefined?undefined:fraction(centerMedia.material.edgeFeather);
 if(direct!==undefined&&legacy!==undefined&&direct!==legacy)throw RangeError('Conflicting direct and experimental nested edgeFeather.');
 return{edgeFeather:direct??legacy??.04};
}
const positionStyle={maskPosition:'center',maskRepeat:'no-repeat',webkitMaskPosition:'center',webkitMaskRepeat:'no-repeat'};
function unknownBox(reason){return{known:false,reason,content:null,fractions:null,style:{...positionStyle,maskSize:'100% 100%',webkitMaskSize:'100% 100%',maskImage:'none',webkitMaskImage:'none'}};}
/** Actual cached img box/intrinsic dimensions only. No asset pixel/alpha scan. */
export function resolvePaintedImageMaskBox(metrics){
 if(metrics===undefined||metrics===null)return unknownBox('awaiting-image-metrics');
 if(!isRecord(metrics))throw TypeError('Image metrics must be a record.');
 const keys=['boxWidth','boxHeight','intrinsicWidth','intrinsicHeight'];
 if(keys.some(key=>metrics[key]===undefined))return unknownBox('incomplete-image-metrics');
 for(const key of keys)if(typeof metrics[key]!=='number'||!Number.isFinite(metrics[key])||metrics[key]<0)throw RangeError(key+' must be finite and nonnegative.');
 if(keys.some(key=>metrics[key]===0))return unknownBox('unloaded-or-zero-sized-image');
 const {boxWidth,boxHeight,intrinsicWidth,intrinsicHeight,objectFit}=metrics;
 if(!['contain','cover'].includes(objectFit))return unknownBox('unsupported-object-fit');
 const position=typeof metrics.objectPosition==='string'?metrics.objectPosition.trim().replace(/\s+/g,' '):'';
 if(!['center','center center','50% 50%','50%50%'].includes(position))return unknownBox('unsupported-object-position');
 const fitScale=Math.min(boxWidth/intrinsicWidth,boxHeight/intrinsicHeight),width=objectFit==='cover'?boxWidth:Math.min(boxWidth,intrinsicWidth*fitScale),height=objectFit==='cover'?boxHeight:Math.min(boxHeight,intrinsicHeight*fitScale);
 if(![width,height].every(n=>Number.isFinite(n)&&n>0))throw RangeError('Painted image dimensions overflow.');
 const fractions={width:width/boxWidth,height:height/boxHeight};
 if(!Object.values(fractions).every(n=>Number.isFinite(n)&&n>0&&n<=1))throw RangeError('Painted image fractions overflow.');
 const maskSize=String(fractions.width*100)+'% '+String(fractions.height*100)+'%';
 return{known:true,reason:objectFit==='contain'?'centered-contained-content':'cover-visible-frame',content:{x:(boxWidth-width)/2,y:(boxHeight-height)/2,width,height},fractions,style:{...positionStyle,maskSize,webkitMaskSize:maskSize}};
}
/** Read only material + actual cached metrics; all asset fields remain untouched. */
export function resolveCenterImageMaterial(centerMedia,{imageBox}={}){
 if(!isRecord(centerMedia))throw TypeError('Explicit center-media record required.');
 const material=normalizeCenterImageMaterial(centerMedia),edgeFeather=material.edgeFeather,paintedBox=resolvePaintedImageMaskBox(imageBox);
 const feather=paintedBox.known?(()=>{
  const {width,height}=paintedBox.content,edgePx=edgeFeather*Math.min(width,height),xStopPercent=100*edgePx/width,yStopPercent=100*edgePx/height;
  if(![edgePx,xStopPercent,yStopPercent].every(Number.isFinite))throw RangeError('Feather geometry overflows.');
  return{known:true,edgePx,xStopPercent,yStopPercent};
 })():{known:false,edgePx:null,xStopPercent:null,yStopPercent:null};
 const requestedMaskImage=edgeFeather===0?'none':!feather.known?null:[
  `linear-gradient(to right,transparent 0%,#000 ${feather.xStopPercent}%,#000 ${100-feather.xStopPercent}%,transparent 100%)`,
  `linear-gradient(to bottom,transparent 0%,#000 ${feather.yStopPercent}%,#000 ${100-feather.yStopPercent}%,transparent 100%)`,
 ].join(',');
 const maskApplied=edgeFeather>0&&paintedBox.known,mask=maskApplied?requestedMaskImage:'none';
 return{edgeFeather,material,target:'actual-painted-image-bounds',paintedBox,feather,requestedMaskImage,maskApplied,reason:edgeFeather===0?'native-alpha-unmasked':!paintedBox.known?'waiting-for-known-painted-box':'rectangular-edge-feather',style:{
  ...paintedBox.style,maskImage:mask,maskMode:'alpha',maskComposite:maskApplied?'intersect':'add',webkitMaskImage:mask,webkitMaskComposite:maskApplied?'source-in':'source-over',
 },boundsPolicy:{extent:'unchanged',support:'full-wrapper',hitBounds:'full-wrapper',occlusion:'conservative-full-wrapper-upper-bound',exactAlpha:false}};
}
