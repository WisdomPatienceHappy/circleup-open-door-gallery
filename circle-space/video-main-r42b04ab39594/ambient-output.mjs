import { createAmbientListenerState } from './ambient-listener.mjs';

/** One owned Live video/audio path; private previews never enter this module. */
export function createAmbientOutput({
  document: doc = globalThis.document,
  AudioContext: Context = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  autoplayVisual = true,
} = {}) {
  if (!doc?.createElement) throw new Error('Ambient output requires a document.');
  const video = doc.createElement('video');
  video.className = 'ambient-live-video';
  video.loop = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.muted = true;
  video.hidden = true;
  video.tabIndex = -1;
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  const listener = createAmbientListenerState();
  const subscribers = new Set();
  let context = null, source = null, gain = null;
  let sourceConnected = false, gainConnected = false;
  let roomId = null, asset = null, generation = 0, intent = null;
  let disposed = false, enabled = false, visualRequested = false;
  let phase = 'inactive', error = '';
  let failure = null, waiting = false, requestedGain = 0;
  const nativeNumber = value => Number.isFinite(value) ? value : null;
  const failureError = (kind, message) => Object.assign(new Error(message), { ambientKind: kind });
  function describeFailure(value, stage, errorCode = null) {
    const name = String(value?.name || (stage === 'media' ? 'MediaError' : 'Error')).slice(0, 100);
    const tagged = ['unsupported', 'context'].includes(value?.ambientKind) ? value.ambientKind : null;
    const kind = name === 'NotAllowedError' ? 'gesture-required'
      : tagged || (name === 'NotSupportedError' || errorCode === 4 ? 'unsupported'
        : name === 'NetworkError' || errorCode === 2 ? 'network'
          : name === 'AbortError' || errorCode === 1 || errorCode === 3 || stage === 'media' ? 'load'
            : stage === 'graph' || stage === 'resume' ? 'context' : stage === 'sync' ? 'configuration' : 'playback');
    return { kind, stage, name, errorCode,
      message: String(value?.message || value || 'Ambient playback could not start.').slice(0, 500) };
  }

  function snapshot() {
    return {
      roomId, hasVideo: Boolean(asset), phase, error,
      audioEnabled: Boolean(asset && enabled),
      requestedAudio: Boolean(intent?.audible),
      personal: roomId ? listener.snapshot(roomId) : null,
      output: listener.output(), contextState: context?.state ?? 'uncreated',
      asset: asset ? { ...asset } : null,
      media: { paused: Boolean(video.paused), muted: Boolean(video.muted),
        readyState: nativeNumber(video.readyState), networkState: nativeNumber(video.networkState),
        currentTime: nativeNumber(video.currentTime), waiting, errorCode: nativeNumber(video.error?.code) },
      graph: { contextState: context?.state ?? 'uncreated', sourceCount: source ? 1 : 0,
        sourceConnected, gainConnected, requestedGain, observedGainValue: nativeNumber(gain?.gain?.value) },
      failure: failure ? { ...failure } : null,
      disposed,
    };
  }
  function notify() {
    video.setAttribute('data-ambient-context',context?.state??'uncreated');
    video.setAttribute('data-ambient-gain',String(gain?.gain?.value??0));
    video.setAttribute('data-ambient-source-count',String(source?1:0));
    video.setAttribute('data-ambient-room',roomId??'');
    video.setAttribute('data-ambient-phase',phase);
    for (const callback of subscribers) {
      try { callback(snapshot()); } catch { /* A UI observer cannot change output ownership. */ }
    }
  }
  function writeGain(value) {
    requestedGain = value;
    video.setAttribute('data-ambient-requested-gain',String(value));
    if (!gain) return;
    if (typeof gain.gain.setValueAtTime === 'function') gain.gain.setValueAtTime(value, context.currentTime);
    else gain.gain.value = value;
  }
  function silenceAndPause() {
    video.muted = true;
    try { writeGain(0); } catch { /* Native mute remains the immediate silence fence. */ }
    video.pause();
  }
  function retireIntent() {
    silenceAndPause();
    intent = null;
    listener.deactivate();
    if (roomId && asset) listener.activate(roomId, asset);
  }
  function retireSource() {
    silenceAndPause();
    generation++;
    intent = null;
    listener.deactivate();
  }
  function applyPersonal() {
    const allowed = !disposed && asset && enabled && phase === 'playing' && intent?.audible && !doc.hidden && context?.state === 'running';
    const value = allowed ? listener.snapshot(roomId).effectiveVolume : 0;
    video.muted = !allowed || value === 0;
    writeGain(value);
  }
  function ensureGraph() {
    if (!Context) throw failureError('unsupported', 'Ambient sound is unavailable in this browser.');
    if (!context) {
      context = new Context();
      context.addEventListener?.('statechange', contextChanged);
    }
    if (context.state === 'closed') throw failureError('context', 'Ambient sound has closed. Reload this local preview to start again.');
    if (!gain) { gain = context.createGain(); writeGain(0); }
    if (!gainConnected) { gain.connect(context.destination); gainConnected = true; }
    if (!source) source = context.createMediaElementSource(video);
    if (!sourceConnected) { source.connect(gain); sourceConnected = true; }
  }
  const ownsSource = capture => !disposed && asset && capture.generation === generation && capture.roomId === roomId && capture.assetId === asset.id && capture.url === asset.url;
  const isCurrent = capture => ownsSource(capture) && intent === capture && !doc.hidden && listener.isCurrent(capture.token);
  function ignoreStale(capture) {
    // A late completion must never pause a newer room, asset or play intent.
    if (ownsSource(capture) && (!intent || intent === capture)) {
      silenceAndPause();
      if (intent === capture) {
        retireIntent();
        phase = doc.hidden ? 'paused-hidden' : 'idle';
        notify();
      }
    }
    return false;
  }
  async function start(audible) {
    if (disposed || !asset || doc.hidden) return false;
    // Immediately fence any previous play attempt before its replacement begins.
    silenceAndPause();
    const capture = { token: listener.beginPlay(), generation, roomId, assetId: asset.id, url: asset.url, audible };
    intent = capture;
    phase = 'pending'; error = ''; failure = null;
    visualRequested = true;
    notify();
    let failureStage = 'play';
    try {
      if (!isCurrent(capture)) return ignoreStale(capture);
      if (audible) {
        failureStage = 'graph';
        ensureGraph();
        failureStage = 'resume';
        if (context.state !== 'running') await context.resume();
        if (!isCurrent(capture)) return ignoreStale(capture);
        if (context.state !== 'running') throw new Error('Ambient sound could not resume. Try enabling sound again.');
      }
      if (!isCurrent(capture)) return ignoreStale(capture);
      // Stay muted/gain-zero until the play promise succeeds for this exact source.
      failureStage = 'play';
      await video.play();
      if (!isCurrent(capture)) return ignoreStale(capture);
      listener.completePlay(capture.token, { ok: true });
      phase = 'playing'; error = ''; failure = null; enabled = audible;
      applyPersonal(); notify();
      return true;
    } catch (cause) {
      if (!isCurrent(capture)) return ignoreStale(capture);
      silenceAndPause();
      failure = describeFailure(cause, failureStage);
      error = failure.message;
      listener.completePlay(capture.token, { ok: false, error });
      phase = 'blocked'; enabled = false;
      notify();
      return false;
    }
  }
  function sync(joinedRoomId, appliedScene) {
    if (disposed) return snapshot();
    let nextAsset = null;
    try {
      if (joinedRoomId !== null && (typeof joinedRoomId !== 'string' || !joinedRoomId)) throw new Error('Pass the actual joined room for ambience.');
      if (joinedRoomId) listener.syncRoom(joinedRoomId, appliedScene?.ambience ?? { defaultVolume: .25 });
      if (appliedScene?.background?.kind === 'video') {
        const value = appliedScene.background.asset;
        if (!joinedRoomId || !value || value.type !== 'video/mp4' || typeof value.id !== 'string' || !value.id ||
            typeof value.url !== 'string' || !value.url || /^\s*(?:javascript|vbscript):/i.test(value.url)) throw new Error('Choose an MP4 background for the joined room.');
        if (value.name !== undefined && typeof value.name !== 'string') throw new Error('Ambient video name must be text.');
        nextAsset = { id: value.id, url: value.url, type: value.type, name: (value.name ?? 'Ambient video').slice(0, 240) };
      }
    } catch (cause) {
      retireSource(); asset = null; roomId = typeof joinedRoomId === 'string' && joinedRoomId ? joinedRoomId : null;
      video.hidden = true; video.removeAttribute('src'); video.load();
      phase = 'blocked'; failure = describeFailure(cause, 'sync'); error = failure.message; waiting = false;
      notify(); return snapshot();
    }
    const changed = roomId !== joinedRoomId || asset?.id !== nextAsset?.id || asset?.url !== nextAsset?.url;
    if (changed) {
      retireSource();
      roomId = joinedRoomId; asset = nextAsset;
      waiting = false;
      video.hidden = !asset;
      if (asset) {
        listener.activate(roomId, asset);
        video.src = asset.url;
      } else video.removeAttribute('src');
      // Explicit load aborts old resource/play requests before configuring this source.
      video.load();
      phase = asset ? 'idle' : 'inactive'; error = ''; failure = null;
      if (asset && !doc.hidden && (enabled || autoplayVisual)) void start(enabled);
      else if (asset && doc.hidden) phase = 'paused-hidden';
      if (!roomId) enabled = false;
    } else { asset = nextAsset; applyPersonal(); }
    notify(); return snapshot();
  }
  function enableFromGesture() {
    if (disposed || !asset) return Promise.resolve(false);
    return start(true);
  }
  function playMuted() {
    if (disposed || !asset) return Promise.resolve(false);
    enabled = false;
    return start(false);
  }
  function changePreference(change) {
    if (disposed || !roomId) return snapshot();
    change(); applyPersonal(); notify();
    return snapshot();
  }
  function visibilityChanged() {
    if (disposed || !asset) return;
    if (doc.hidden) {
      retireIntent(); phase = 'paused-hidden'; notify();
    } else if (visualRequested || autoplayVisual || enabled) void start(enabled);
  }
  function matchesNativeSource() {
    if (disposed || !asset || video.getAttribute('src') !== asset.url) return false;
    if (!video.currentSrc) return true;
    let expected = asset.url;
    try { expected = new URL(asset.url, doc.baseURI).href; } catch { /* Preserve direct opaque/absolute comparison. */ }
    return video.currentSrc === expected;
  }
  function mediaObserved(event) {
    if (!matchesNativeSource()) return;
    if (event.type === 'waiting' || event.type === 'stalled') waiting = true;
    else if (event.type === 'pause' || event.type === 'emptied') waiting = false;
    else if ((event.type === 'canplay' || event.type === 'playing') && video.readyState >= 3) waiting = false;
    notify();
  }
  function contextChanged() { if (!disposed) notify(); }
  function mediaFailed() {
    if (!video.error || !matchesNativeSource()) return;
    const message = String(video.error.message || 'This ambient video could not be played. Try enabling it again.').slice(0, 500);
    retireIntent();
    const failed = listener.beginPlay();
    listener.completePlay(failed, { ok: false, error: message });
    failure = describeFailure({ name: 'MediaError', message }, 'media', nativeNumber(video.error.code));
    phase = 'blocked'; error = message; enabled = false; waiting = false;
    notify();
  }
  doc.addEventListener?.('visibilitychange', visibilityChanged);
  video.addEventListener?.('error', mediaFailed);
  const mediaEvents = ['loadedmetadata', 'canplay', 'playing', 'pause', 'waiting', 'stalled', 'emptied', 'volumechange'];
  for (const type of mediaEvents) video.addEventListener?.(type, mediaObserved);
  async function dispose() {
    if (disposed) return;
    retireSource(); disposed = true; enabled = false; asset = null;
    phase = 'disposed'; error = ''; failure = null; waiting = false;
    video.hidden = true; video.removeAttribute('src'); video.load();
    doc.removeEventListener?.('visibilitychange', visibilityChanged);
    video.removeEventListener?.('error', mediaFailed);
    for (const type of mediaEvents) video.removeEventListener?.(type, mediaObserved);
    context?.removeEventListener?.('statechange', contextChanged);
    try { source?.disconnect(); sourceConnected = false; } catch { /* Already disconnected. */ }
    try { gain?.disconnect(); gainConnected = false; } catch { /* Already disconnected. */ }
    notify(); subscribers.clear();
    try { await context?.close(); } catch { /* Disconnected, muted output remains retired. */ }
  }
  return Object.freeze({ video, sync, enableFromGesture, playMuted,
    setVolume: volume => changePreference(() => listener.setVolume(roomId, volume)),
    setMuted: muted => changePreference(() => listener.setMuted(roomId, muted)),
    resetToDefault: () => changePreference(() => listener.resetToDefault(roomId)),
    useHostDefault: () => changePreference(() => {
      const wasMuted = listener.snapshot(roomId).muted;
      listener.resetToDefault(roomId);
      if (wasMuted) listener.setMuted(roomId, true);
    }),
    snapshot,
    subscribe(callback) { if (typeof callback !== 'function') throw new Error('Subscribe with a function.'); subscribers.add(callback); callback(snapshot()); return () => subscribers.delete(callback); },
    dispose,
  });
}
