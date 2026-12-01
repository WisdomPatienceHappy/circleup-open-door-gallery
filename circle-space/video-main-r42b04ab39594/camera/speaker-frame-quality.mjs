export function speakerFrameQuality({photo,fraction,bounds,targetPixels=165,retained=false,anchor=null}){
 if(anchor!=null&&![anchor.x,anchor.y].every(Number.isFinite))throw TypeError('Finite composition anchor required');
 if(!photo||!bounds||![photo.x,photo.y,photo.diameter,fraction,targetPixels,...Object.values(bounds)].every(Number.isFinite)||photo.diameter<=0||targetPixels<=0)return {valid:false,framed:false,reason:'unknown-frame'};
 const width=bounds.right-bounds.left,height=bounds.bottom-bounds.top;
 if(width<=0||height<=0)return {valid:false,framed:false,reason:'unknown-frame'};
 const centerError=Math.hypot((photo.x-(anchor?anchor.x:(bounds.left+bounds.right)/2))/width,(photo.y-(anchor?anchor.y:(bounds.top+bounds.bottom)/2))/height);
 const centerLimit=retained?.18:.12,sizeRatio=retained?.75:.9,minFraction=retained?.5:.6;
 return {valid:true,framed:centerError<=centerLimit&&photo.diameter>=targetPixels*sizeRatio&&fraction>=minFraction,centerError,diameter:photo.diameter,fraction,targetPixels,centerLimit,sizeRatio,minFraction};
}
