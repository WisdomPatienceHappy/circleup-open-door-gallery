/** Explicit trial composition; actual usable bounds remain unchanged. No camera/zoom authority. */
export function resolveCloseComposition({viewport,usableBounds,anchorBiasY=.08,initialContextRatio=.64}={}){
 if(!viewport||![viewport.width,viewport.height].every(n=>Number.isFinite(n)&&n>0))throw TypeError('Actual positive viewport required');
 const b=usableBounds;if(!b||![b.left,b.right,b.top,b.bottom].every(Number.isFinite)||b.left>=b.right||b.top>=b.bottom)throw TypeError('Actual nonempty usable bounds required');
 if(!Number.isFinite(anchorBiasY)||anchorBiasY<-.5||anchorBiasY>.5)throw RangeError('Finite anchor bias within−.5.. .5 required');
 if(!Number.isFinite(initialContextRatio)||initialContextRatio<=0||initialContextRatio>1)throw RangeError('Initial context ratio within0..1 required');
 const phone=viewport.width<=699&&viewport.height>viewport.width,bias=phone?anchorBiasY:0,ratio=phone?initialContextRatio:.60,focusAnchor={x:(b.left+b.right)/2,y:(b.top+b.bottom)/2+bias*(b.bottom-b.top)};
 return{profile:phone?'narrow-portrait-trial':'default',focusAnchor,anchorBiasY:bias,initialContextRatio:ratio,geometryKey:JSON.stringify(['close-composition-v1',phone,viewport.width,viewport.height,b.left,b.right,b.top,b.bottom,bias,ratio])};
}
