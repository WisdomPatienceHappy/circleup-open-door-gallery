import {projectPoint} from './geometry/world.mjs';
import {fitSpatialSupports} from './fit-spatial-supports.mjs';
const finitePoint=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const members=(state,id)=>Object.values(state.persons).filter(p=>p.roomId===id).sort((a,b)=>a.seatIndex-b.seatIndex||a.id.localeCompare(b.id));
const unavailable=reason=>({valid:false,reason,people:[]});
/** Metadata never generates positions, radii or visual room glyphs. */
export function spatialMetadata(state,{joinedOnly=false}={}){
 const rooms=Object.values(state.rooms).filter(room=>!['hidden','ended'].includes(room.status)&&(!joinedOnly||room.id===state.joinedRoomId)).map(room=>({...room,count:members(state,room.id).length,current:room.id===state.joinedRoomId}));
 const person=state.persons[state.userId||'you'];return {rooms,breakoutCount:rooms.filter(r=>!r.current).length,self:person&&/^[a-z0-9-]+$/.test(person.portraitKey||'')?{id:person.id,name:person.name,portraitKey:person.portraitKey,sample:Boolean(person.sample)}:null};
}
/** One passive projector + one global fit over captured actual geometry. No world reconstruction. */
export function spatialPhotoModel(frame,state,rect,{scope='all-visible-rooms'}={}){
 if(!rect||![rect.x,rect.y,rect.width,rect.height].every(Number.isFinite)||rect.width<=2||rect.height<=2)return unavailable('preview-content-bounds-unavailable');
 if(!frame||frame.scope!==scope||frame.joinedRoomId!==state.joinedRoomId||typeof frame.geometryRevision!=='string'||!frame.orientation||![frame.orientation.yaw,frame.orientation.pitch].every(Number.isFinite)||!Array.isArray(frame.rooms))return unavailable('current-spatial-capture-unavailable');
 const metadata=spatialMetadata(state,{joinedOnly:scope==='joined-return'}),allowed=metadata.rooms;
 if(frame.rooms.length!==allowed.length||new Set(frame.rooms.map(r=>r.id)).size!==frame.rooms.length)return unavailable('spatial-room-set-mismatch');
 const people=[],extents=[];
 for(const room of frame.rooms){
  const actual=allowed.find(r=>r.id===room.id),roster=actual&&members(state,room.id);
  if(!actual||room.name!==actual.name||room.status!==actual.status||room.capacity!==actual.capacity||room.current!==actual.current||!Array.isArray(room.people)||room.people.length!==roster.length||!Array.isArray(room.fitWorldPoints)||!room.fitWorldPoints.length||!room.fitWorldPoints.every(finitePoint))return unavailable('spatial-room-record-mismatch');
  for(let i=0;i<room.people.length;i++){const person=room.people[i],record=roster[i];if(person.id!==record.id||person.name!==record.name||person.portraitKey!==record.portraitKey||!/^[a-z0-9-]+$/.test(person.portraitKey||'')||!finitePoint(person.world)||!Number.isFinite(person.worldDiameter)||person.worldDiameter<=0)return unavailable('spatial-person-record-mismatch');people.push({...person,roomId:room.id});}
  extents.push(...room.fitWorldPoints.map(world=>({world,roomId:room.id})));
 }
 if(!extents.length&&!people.length)return unavailable('actual-spatial-extent-unavailable');
 // A single temporary overview camera. Its far distance is derived from the complete actual
 // union, never a room/face scale. focal=distance expresses the shared plane in world units.
 const bounds=Array.from({length:3},(_,i)=>({min:Math.min(...extents.map(p=>p.world[i]),...people.map(p=>p.world[i]-p.worldDiameter/2)),max:Math.max(...extents.map(p=>p.world[i]),...people.map(p=>p.world[i]+p.worldDiameter/2))}));
 const center=bounds.map(b=>(b.min+b.max)/2),radius=Math.max(...extents.map(p=>Math.hypot(...p.world.map((v,i)=>v-center[i]))),...people.map(p=>Math.hypot(...p.world.map((v,i)=>v-center[i]))+p.worldDiameter/2)),distance=2*radius+.150001;
 const camera={yaw:frame.orientation.yaw,pitch:frame.orientation.pitch,distance,target:{x:center[0],y:center[1],z:center[2]}},screen={width:2,height:2,focal:distance,padding:0};
 const supports=[];
 for(const person of people){const q=projectPoint(person.world,camera,screen);if(!q.visible||!Number.isFinite(q.scale)||q.scale<=0)return unavailable('actual-spatial-person-unprojectable');const r=person.worldDiameter*q.scale/2;supports.push({...person,kind:'person',x:q.x,y:q.y,depth:q.depth,radius:r,supportRadius:r,projectionScale:q.scale});}
 for(const point of extents){const q=projectPoint(point.world,camera,screen);if(!q.visible)return unavailable('actual-spatial-extent-unprojectable');supports.push({...point,kind:'extent',x:q.x,y:q.y,radius:0,supportRadius:0});}
 // Quiet feather is inside the actual full photo diameter. One output-pixel safety inset
 // covers interpolation; no main-scene halo, ring, label or per-person size floor is painted.
 const fit=fitSpatialSupports(supports,{x:rect.x+1,y:rect.y+1,width:rect.width-2,height:rect.height-2});if(!fit.valid)return unavailable(fit.reason);
 return {valid:true,scope,revision:frame.geometryRevision,rooms:metadata.rooms,breakoutCount:metadata.breakoutCount,camera,screen,transform:fit.transform,sourceSupports:supports,people:fit.supports.filter(p=>p.kind==='person'),extentCount:extents.length};
}
