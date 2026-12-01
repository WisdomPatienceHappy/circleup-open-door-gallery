import {assertInvariants, roomMembers} from '../model/rooms.mjs';

/** Fixture membership only. Existing rooms, people elsewhere and local settings retain identity. */
export function resizeMainRoster(state, {count, templates}) {
  assertInvariants(state);
  if (!Number.isInteger(count) || count < 3 || count > 18) throw RangeError('Choose 3 to 18 people.');
  const mainRoomId = state.mainRoomId ?? 'main';
  const before = roomMembers(state, mainRoomId);
  if (before.length === count) return {state, changed: false, addedIds: [], removedIds: [], joinedRosterChanged: false};
  if (count > state.rooms[mainRoomId].capacity) throw RangeError('The main circle does not have enough seats.');
  const pool = templates.filter(person => person.id !== 'you' && person.portraitKey && person.name);
  if (!pool.length) throw TypeError('Canonical sample participant templates are required.');
  const persons = {...state.persons}, addedIds = [], removedIds = [];
  if (before.length > count) {
    const removable = before.filter(person => person.id !== 'you').reverse();
    const removing = before.length - count;
    if (removable.length < removing) throw RangeError('Keep your participant in the circle.');
    for (const person of removable.slice(0, removing)) {
      delete persons[person.id];
      removedIds.push(person.id);
    }
  } else {
    let seat = before.reduce((next, person) => Math.max(next, person.seatIndex + 1), 0);
    while (before.length + addedIds.length < count) {
      // Reuse canonical identities only when absent everywhere; never pull a member from another room.
      let template = pool.find(person => !Object.hasOwn(persons, person.id));
      let id = template?.id;
      if (!template) {
        const usedPortraits = new Set(Object.values(persons).filter(person => person.roomId === mainRoomId).map(person => person.portraitKey));
        template = pool.find(person => !usedPortraits.has(person.portraitKey)) ?? pool[addedIds.length % pool.length];
        let suffix = 1;
        do { id = `sample-main-${template.id}-${suffix++}`; } while (Object.hasOwn(persons, id));
      }
      persons[id] = {...template, id, roomId: mainRoomId, seatIndex: seat++, sample: true};
      addedIds.push(id);
    }
  }
  const removed = new Set(removedIds);
  const selection = removedIds.some(id => state.selection.personIds.includes(id))
    ? {...state.selection, personIds: state.selection.personIds.filter(id => !removed.has(id))}
    : state.selection;
  const next = {...state, persons, selection};
  assertInvariants(next);
  const joinedBefore = roomMembers(state, state.joinedRoomId).map(person => person.id);
  const joinedAfter = roomMembers(next, next.joinedRoomId).map(person => person.id);
  return {state: next, changed: true, addedIds, removedIds,
    joinedRosterChanged: JSON.stringify(joinedBefore) !== JSON.stringify(joinedAfter)};
}
