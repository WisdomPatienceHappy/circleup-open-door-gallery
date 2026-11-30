/** Page-session scene drafts. The caller owns room authority and the atomic center/deck commit. */
import { normalizeComposition, centerMediaFromSource } from './scene-composition.mjs';
const copy = (value) => structuredClone(value);
const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
const validate = normalizeComposition;
const mediaURLs = scene => [scene?.background?.asset?.url, scene?.centerMedia?.asset?.url,
  ...(scene?.elements ?? []).map(element => element.asset?.url)].filter(url => typeof url === 'string' && url);

export function createRoomSceneController({ readRoom, getRole, commitCenter, beforeCommit = () => {} }) {
  const records = new Map();
  let generation = 0;
  let operation = 0;
  let nextOutcome = 'normal';
  let busy = false;

  function source(roomId) {
    const room = readRoom(roomId);
    if (!room || ['hidden', 'ended'].includes(room.status)) throw new Error('This circle is no longer available.');
    return { text: room.center.text, visible: ['text', 'both'].includes(room.center.mode), mode: room.center.mode, imageUrl: room.center.imageUrl };
  }

  function record(roomId) {
    const center = source(roomId);
    let value = records.get(roomId);
    if (!value) {
      const scene = validate({ text: center.text, visible: center.visible, preset: 'paper', logo: false, centerMedia: centerMediaFromSource(center.imageUrl, null, ['image', 'both'].includes(center.mode)) });
      value = { live: scene, observed: center, revision: 1, baseRevision: 1, draft: copy(scene), edits: 0, phase: 'ready', message: '', reconciliation: null, pending: null };
      records.set(roomId, value);
    } else if (!equal(center, value.observed)) {
      const pristine = equal(value.draft, value.live) && value.phase === 'ready';
      value.observed = center;
      value.live = { ...value.live, text: center.text, visible: center.visible, centerMedia: centerMediaFromSource(center.imageUrl, value.live.centerMedia, ['image', 'both'].includes(center.mode)) };
      value.revision++;
      if (pristine) {
        value.draft = copy(value.live);
        value.baseRevision = value.revision;
      }
    }
    return value;
  }

  function host() {
    if (getRole() !== 'host') throw new Error('Only the sample host can customize this circle.');
  }

  function snapshot(roomId) {
    const value = record(roomId);
    return copy({ ...value, busy, dirty: !equal(value.draft, value.live) });
  }

  function edit(roomId, changes) {
    host();
    const value = record(roomId);
    value.draft = validate({ ...value.draft, ...changes });
    value.edits++;
    if (value.phase === 'ready' || value.phase === 'rejected') {
      value.phase = 'ready';
      value.message = '';
    }
    return snapshot(roomId);
  }

  function reset(roomId) {
    host();
    const value = record(roomId);
    if (value.pending) throw new Error('Wait for this local Apply to finish.');
    value.draft = copy(value.live);
    value.baseRevision = value.revision;
    value.reconciliation = null;
    value.phase = 'ready';
    value.message = 'Draft reset to the current local scene.';
    value.edits++;
    return snapshot(roomId);
  }

  async function apply(roomId) {
    host();
    const value = record(roomId);
    if (busy) return { status: 'busy' };
    if (['conflict', 'review'].includes(value.phase)) return { status: 'conflict' };
    if (equal(value.draft, value.live)) return { status: 'unchanged' };
    const submitted = validate(value.draft);
    if (submitted.visible && !submitted.text.trim()) {
      value.phase = 'rejected';
      value.message = 'Add a prompt or turn off Show center prompt.';
      return { status: 'rejected' };
    }
    const pending = { operation: ++operation, generation, expectedRevision: value.baseRevision, edits: value.edits,
      mediaURLs: [...new Set(mediaURLs(submitted))] };
    const outcome = nextOutcome;
    nextOutcome = 'normal';
    value.pending = pending;
    value.phase = 'applying';
    value.message = '';
    busy = true;
    try {
      // Normally synchronous local work. Tests may hold this seam to check late completion.
      await beforeCommit({ roomId, operation: pending.operation });
      if (generation !== pending.generation || getRole() !== 'host' || records.get(roomId) !== value) {
        return { status: 'retired' };
      }
      record(roomId);
      if (outcome === 'conflict') value.revision++;
      if (value.revision !== pending.expectedRevision) {
        value.phase = 'conflict';
        value.message = 'The local scene changed. Check Live before applying this draft.';
        return { status: 'conflict' };
      }
      if (outcome === 'reject') {
        value.phase = 'rejected';
        value.message = 'Local Apply was rejected. Your draft is still here.';
        return { status: 'rejected' };
      }
      if (!submitted.visible) submitted.text = source(roomId).text;
      else submitted.text = submitted.text.trim();
      // This synchronous callback must validate and commit the center and active topic together.
      commitCenter(roomId, copy(submitted));
      value.observed = source(roomId);
      value.live = { ...submitted, text: value.observed.text, visible: value.observed.visible };
      value.revision++;
      value.baseRevision = value.revision;
      if (value.edits === pending.edits) value.draft = copy(value.live);
      value.phase = 'ready';
      value.message = 'Scene changed locally for this circle.';
      return { status: 'applied', roomId, revision: value.revision };
    } catch (error) {
      if (generation !== pending.generation || records.get(roomId) !== value) return { status: 'retired' };
      value.phase = 'rejected';
      value.message = error.message;
      return { status: 'rejected' };
    } finally {
      if (value.pending === pending) value.pending = null;
      if (generation === pending.generation) busy = false;
    }
  }

  function checkLive(roomId) {
    host();
    const value = record(roomId);
    if (value.pending) throw new Error('Wait for the local Apply to finish.');
    value.reconciliation = { revision: value.revision, scene: copy(value.live) };
    value.phase = 'review';
    value.message = 'Review Live, then keep your edits or reset the draft.';
    return snapshot(roomId);
  }

  function keepDraft(roomId) {
    host();
    const value = record(roomId);
    if (!value.reconciliation || value.phase !== 'review') throw new Error('Check Live first.');
    if (value.reconciliation.revision !== value.revision) return checkLive(roomId);
    value.baseRevision = value.revision;
    value.reconciliation = null;
    value.phase = 'ready';
    value.message = 'Draft kept against the reviewed local scene. Apply when ready.';
    return snapshot(roomId);
  }

  function retire({ reset = false } = {}) {
    generation++;
    if (reset) records.clear();
    for (const value of records.values()) {
      value.draft = copy(value.live);
      value.baseRevision = value.revision;
      value.pending = null;
      value.phase = 'ready';
      value.message = '';
      value.reconciliation = null;
    }
    nextOutcome = 'normal';
    busy = false;
  }

  function demoNext(outcome) {
    host();
    if (!['normal', 'reject', 'conflict'].includes(outcome)) throw new Error('Unsupported local demo outcome.');
    nextOutcome = outcome;
  }

  /** Legacy center controls must not revoke a blob retained by any editor lifetime. */
  function referencesMediaURL(url) {
    if (typeof url !== 'string' || !url) return false;
    for (const value of records.values()) {
      if (value.pending?.mediaURLs.includes(url)) return true;
      if ([value.live, value.draft, value.reconciliation?.scene].some(scene => mediaURLs(scene).includes(url))) return true;
    }
    return false;
  }

  return Object.freeze({ snapshot, edit, reset, apply, checkLive, keepDraft, retire, demoNext, referencesMediaURL });
}
