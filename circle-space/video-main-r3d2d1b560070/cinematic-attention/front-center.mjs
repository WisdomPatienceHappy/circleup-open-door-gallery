/** Geometry-only front/center measurement from actual captured portraits. */
const finite=Number.isFinite;
export function measureFrontCenter({id,portraits,bounds}){
 const visible=portraits.filter(p=>p.visible!==false),p=visible.find(p=>Object.is(p.id,id));
 if(!p)return{id,projected:false,score:0,nearFraction:0,nearRank:null,centerFraction:0,centerOffsetPx:null};
 const mid=(bounds.left+bounds.right)/2,half=(bounds.right-bounds.left)/2;
 if(!finite(half)||half<=0||visible.some(p=>![p.x,p.depth].every(finite)))throw TypeError('Actual finite projection and bounds required');
 const depthResolved=visible.length===1||Math.max(...visible.map(q=>q.depth))-Math.min(...visible.map(q=>q.depth))>1e-10;
 const nearRank=visible.filter(q=>q.depth>p.depth+1e-10).length,nearFraction=!depthResolved?.5:visible.length>1?1-nearRank/(visible.length-1):1,centerOffsetPx=p.x-mid,centerFraction=Math.max(0,1-Math.abs(centerOffsetPx)/half);
 return{id,projected:true,score:.5*nearFraction+.5*centerFraction,nearFraction,nearRank,centerFraction,centerOffsetPx,projectedCount:visible.length,depthResolved};
}
/** Bounded actual-projection x-root search; retains near AND far roots for ranking. */
export function frontCenterCandidates({id,pitches,zoom,project,bounds}){
 if(typeof project!=='function'||!Array.isArray(pitches)||!pitches.length||pitches.length>8||!pitches.every(finite)||!finite(zoom)||zoom<=0||![bounds?.left,bounds?.right].every(finite)||bounds.left>=bounds.right)throw TypeError('Bounded finite actual projection inputs required');
 if(typeof project!=='function'||!Array.isArray(pitches)||!pitches.length||pitches.length>8||pitches.some(p=>!finite(p))||!finite(zoom)||zoom<=0||![bounds?.left,bounds?.right].every(finite)||bounds.right<=bounds.left)throw TypeError('Bounded actual projection search inputs required');
 const frames=[],mid=(bounds.left+bounds.right)/2;
 const at=(yaw,pitch)=>{const f={yaw:Math.atan2(Math.sin(yaw),Math.cos(yaw)),pitch,zoom},p=project(id,f);if(p?.visible===false)return null;if(!p||![p.x,p.depth].every(finite))throw TypeError('Finite actual target projection required');return{frame:f,x:p.x-mid};};
 for(const pitch of pitches){const row=Array.from({length:13},(_,i)=>at(i*Math.PI/6,pitch));
  const valid=row.filter(Boolean);if(valid.length)frames.push(valid.reduce((a,b)=>Math.abs(a.x)<Math.abs(b.x)?a:b).frame);
  for(let i=0;i<12;i++){let a=row[i],b=row[i+1];if(!a||!b||a.x*b.x>0)continue;let lo=i*Math.PI/6,hi=(i+1)*Math.PI/6,best=Math.abs(a.x)<Math.abs(b.x)?a:b;
   for(let j=0;j<14;j++){const mid=(lo+hi)/2,c=at(mid,pitch);if(!c)break;if(Math.abs(c.x)<Math.abs(best.x))best=c;if(a.x*c.x<=0){hi=mid;b=c;}else{lo=mid;a=c;}}
   frames.push(best.frame);
  }
 }
 return frames.filter((f,i)=>frames.findIndex(q=>Math.abs(q.yaw-f.yaw)<1e-8&&q.pitch===f.pitch)===i);
}
