/** Only a geometry identity key. No record, DOM, URL, import or playback mutation. */
export function editorRosterFingerprint(state,roomMembers,targetRoomId){
 const ids=[...new Set([state.joinedRoomId,targetRoomId].filter(Boolean))];
 return JSON.stringify({joined:state.joinedRoomId,target:targetRoomId,rooms:ids.map(id=>({id,exists:Boolean(state.rooms[id]),members:state.rooms[id]?roomMembers(state,id).map(person=>person.id):[]}))});
}
