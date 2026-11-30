/** Pure per-listener ambience state. No room mutation, media element or audio graph. */
const clone = value => structuredClone(value);
function roomIdentity(roomId) {
  if (typeof roomId !== 'string' || !roomId) throw new Error('Choose a room for ambience.');
  return roomId;
}
function level(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error('Ambience volume must be between 0 and 1.');
  return value;
}
function assetIdentity(asset) {
  if (!asset || typeof asset !== 'object' || Array.isArray(asset) || typeof asset.url !== 'string' || !asset.url ||
      /^\s*(?:javascript|vbscript):/i.test(asset.url)) throw new Error('Choose a supported ambient video asset.');
  const id = asset.id === undefined ? asset.url : asset.id;
  if (typeof id !== 'string' || !id) throw new Error('Ambient video needs an asset identity.');
  if (asset.type !== undefined && asset.type !== 'video/mp4') throw new Error('Ambient video must be MP4.');
  return { id, url: asset.url };
}

/**
 * A default seeds the room once. Later host defaults update only the reset target;
 * existing personal listening levels stay stable, even without an explicit override.
 * The caller must silence/pause native output immediately when retiring its identity.
 * Tokens fence async play state; this helper cannot stop a browser/audio resource.
 */
export function createAmbientListenerState() {
  const rooms = new Map();
  let active = null;
  let generation = 0;
  let operation = 0;
  let pending = null;

  function syncRoom(roomId, { defaultVolume = .25 } = {}) {
    roomIdentity(roomId); level(defaultVolume);
    const value = rooms.get(roomId);
    if (value) value.defaultVolume = defaultVolume;
    else rooms.set(roomId, { defaultVolume, volume: defaultVolume, muted: false, overridden: false });
    return snapshot(roomId);
  }
  function record(roomId) {
    roomIdentity(roomId);
    if (!rooms.has(roomId)) syncRoom(roomId);
    return rooms.get(roomId);
  }
  function output() {
    return active ? clone({ ...active, generation, pending: Boolean(pending) }) : null;
  }
  function snapshot(roomId) {
    const value = record(roomId);
    return clone({ roomId, ...value, effectiveVolume: value.muted ? 0 : value.volume,
      active: active?.roomId === roomId, output: active?.roomId === roomId ? output() : null });
  }
  function setVolume(roomId, volume) {
    level(volume);
    const value = record(roomId);
    value.volume = volume; value.overridden = true;
    return snapshot(roomId);
  }
  function setMuted(roomId, muted) {
    if (typeof muted !== 'boolean') throw new Error('Choose whether ambience is muted.');
    const value = record(roomId);
    value.muted = muted; value.overridden = true;
    return snapshot(roomId);
  }
  function resetToDefault(roomId) {
    const value = record(roomId);
    value.volume = value.defaultVolume; value.muted = false; value.overridden = false;
    return snapshot(roomId);
  }
  function activate(roomId, asset) {
    roomIdentity(roomId);
    const identity = assetIdentity(asset);
    record(roomId);
    if (!active || active.roomId !== roomId || active.asset.id !== identity.id || active.asset.url !== identity.url) {
      generation++;
      pending = null;
      active = { roomId, asset: identity, phase: 'idle', error: '' };
    }
    return output();
  }
  function deactivate() {
    generation++;
    pending = null;
    active = null;
  }
  function beginPlay() {
    if (!active) throw new Error('Join a room with an ambient video before playing.');
    pending = Object.freeze({ roomId: active.roomId, assetId: active.asset.id, assetURL: active.asset.url, generation, operation: ++operation });
    active.phase = 'pending'; active.error = '';
    return pending;
  }
  function isCurrent(token) {
    return Boolean(active && pending && token === pending && token.generation === generation &&
      token.operation === operation && token.roomId === active.roomId && token.assetId === active.asset.id && token.assetURL === active.asset.url);
  }
  function completePlay(token, result) {
    if (!isCurrent(token)) return false;
    if (!result || typeof result.ok !== 'boolean') throw new Error('Report whether ambient playback started.');
    active.phase = result.ok ? 'playing' : 'failed';
    active.error = result.ok ? '' : String(result.error || 'Ambient playback could not start.').slice(0, 500);
    pending = null;
    return true;
  }
  return Object.freeze({ syncRoom, snapshot, setVolume, setMuted, resetToDefault,
    activate, deactivate, beginPlay, isCurrent, completePlay, output });
}
