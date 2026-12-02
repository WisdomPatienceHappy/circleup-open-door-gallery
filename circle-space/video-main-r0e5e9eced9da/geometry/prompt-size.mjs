/** Narrow screen-type ceiling. No wrapping, DOM, camera or room-record ownership. */
const positive=(v,name)=>{if(!Number.isFinite(v)||v<=0)throw RangeError(name+' must be finite and positive.');return v;};
export function capSmallCirclePromptScale({scale,fontSizePx,centerSize=1,count,normalConsumer=false,editing=false,viewKind='circle',cameraStrategy='exposure3',centerMode='text'}={}){
 positive(scale,'scale');positive(centerSize,'centerSize');
 if(!Number.isInteger(count)||count<1||count>18)throw RangeError('Joined count must be1..18.');
 if(typeof normalConsumer!=='boolean'||typeof editing!=='boolean')throw TypeError('Explicit consumer/editing booleans required.');
 const eligible=normalConsumer&&!editing&&viewKind==='circle'&&cameraStrategy==='exposure3'&&centerMode==='text'&&count<=7;
 if(!eligible)return{scale,eligible:false,limited:false,reason:'outside-small-circle-consumer-scope',minimumFontPx:null,ceilingFontPx:null,effectiveCeilingFontPx:null,renderedFontPx:Number.isFinite(scale*fontSizePx)&&fontSizePx>0?scale*fontSizePx:null};
 positive(fontSizePx,'measured fontSizePx');
 const minimumFontPx=16,minimumScale=minimumFontPx/fontSizePx,userGrowth=Math.max(1,centerSize),ceilingFontPx=positive(fontSizePx*userGrowth,'ceilingFontPx'),ceilingScale=Math.max(minimumScale,userGrowth),next=Math.max(minimumScale,Math.min(scale,ceilingScale)),renderedFontPx=positive(next*fontSizePx,'renderedFontPx');
 return{scale:next,eligible:true,limited:next<scale,reason:next<scale?'natural-type-ceiling':next>scale?'readable-floor':'within-type-range',minimumFontPx,minimumScale,ceilingFontPx,effectiveCeilingFontPx:Math.max(minimumFontPx,ceilingFontPx),ceilingScale,userGrowth,renderedFontPx};
}
