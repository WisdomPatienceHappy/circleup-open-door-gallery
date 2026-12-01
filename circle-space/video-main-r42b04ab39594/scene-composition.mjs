/** Serializable page-session composition. Imported media bytes stay in the local media store. */
const copy = value => structuredClone(value);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const withDefaults = (defaults, value) => ({ ...defaults,
  ...Object.fromEntries(Object.entries(value ?? {}).filter(([, entry]) => entry !== undefined)) });
const range = (value, fallback, min, max, name) => {
  const next = value === undefined ? fallback : value;
  if (!Number.isFinite(next) || next < min || next > max) throw new Error(`${name} must be between ${min} and ${max}.`);
  return next;
};
const text = (value, name, max, fallback = '') => {
  const next = value === undefined ? fallback : value;
  if (typeof next !== 'string' || next.length > max) throw new Error(`${name} must be text within ${max} characters.`);
  return next;
};
const fit = value => {
  if (value === undefined) return 'cover';
  if (!['cover', 'contain'].includes(value)) throw new Error('Choose Cover or Contain for media.');
  return value;
};

/** Backing material only; opacity and roundness never alter glyph/source alpha. */
export function normalizeBacking(value, defaults = {}) {
  if (value !== undefined && !record(value)) throw new Error('Choose a supported backing material.');
  if (!record(defaults)) throw new Error('Choose supported backing defaults.');
  const next = withDefaults(withDefaults({ kind: 'paper', tint: 'cream', opacity: 1, roundness: .3 }, defaults), value);
  if (!['none', 'paper'].includes(next.kind)) throw new Error('Choose None or Paper backing.');
  if (!['cream', 'sage', 'gold'].includes(next.tint)) throw new Error('Choose a supported paper tint.');
  return {
    kind: next.kind, tint: next.tint,
    opacity: range(next.opacity, 1, 0, 1, 'Backing opacity'),
    roundness: range(next.roundness, .3, 0, 1, 'Backing roundness'),
  };
}

function normalizeTextStyle(value) {
  if (value !== undefined && !record(value)) throw new Error('Choose a supported text style.');
  const next = withDefaults({ fontSize: 32 / 480, align: 'left', italic: true }, value);
  if (!['left', 'center', 'right'].includes(next.align)) throw new Error('Choose Left, Center or Right text alignment.');
  if (typeof next.italic !== 'boolean') throw new Error('Choose whether text is italic.');
  return { fontSize: range(next.fontSize, 32 / 480, 1 / 480, 1, 'Text size'), align: next.align, italic: next.italic };
}

export function normalizeAsset(value, { allowVideo = false } = {}) {
  if (!record(value)) throw new Error('Choose an image or GIF first.');
  const url = text(value.url, 'Media URL', 16384);
  if (!url || /^\s*(?:javascript|vbscript):/i.test(url)) throw new Error('Choose a supported media URL.');
  const type = text(value.type, 'Media type', 64);
  if (type && !['image/gif', 'image/png', 'image/jpeg', 'image/webp', ...(allowVideo ? ['video/mp4'] : [])].includes(type)) throw new Error(allowVideo ? 'Use a supported image or MP4 background.' : 'Use a GIF, PNG, JPEG or WebP image.');
  return {
    id: text(value.id, 'Media identifier', 16384, url), url,
    name: text(value.name, 'Media name', 240, 'Room image'), type,
    width: range(value.width, 0, 0, 65536, 'Image width'),
    height: range(value.height, 0, 0, 65536, 'Image height'),
  };
}

/** Same source URL retains its imported metadata and world placement. */
export function centerMediaFromSource(imageUrl, previous = null, visible = true) {
  if (!imageUrl) return null;
  if (previous?.asset.url === imageUrl) return { ...copy(previous), visible, edgeFeather: range(previous.edgeFeather, .04, 0, .12, 'Image edge feather') };
  return { asset: normalizeAsset({ id: imageUrl, url: imageUrl }), visible, scale: 1, offsetX: 0, offsetZ: 0, edgeFeather: .04 };
}

export function normalizeComposition(value) {
  if (!record(value) || typeof value.text !== 'string' || value.text.length > 240 ||
      typeof value.visible !== 'boolean' || typeof value.logo !== 'boolean' ||
      !['paper', 'forest'].includes(value.preset)) {
    throw new Error('Choose a supported scene and keep the prompt within 240 characters.');
  }
  if (value.background != null && !record(value.background)) throw new Error('Choose a supported background.');
  if (value.centerMedia != null && !record(value.centerMedia)) throw new Error('Choose supported center media.');
  const backgroundKind = value.background?.kind === undefined ? 'image' : value.background.kind;
  if (value.background != null && !['image', 'video'].includes(backgroundKind)) throw new Error('Choose an image or video background.');
  const background = value.background == null ? null : {
    kind: backgroundKind,
    asset: normalizeAsset(value.background.asset, { allowVideo: backgroundKind === 'video' }), fit: fit(value.background.fit),
    cropX: range(value.background.cropX, .5, 0, 1, 'Horizontal crop'),
    cropY: range(value.background.cropY, .5, 0, 1, 'Vertical crop'),
    soften: range(value.background.soften, 0, 0, 1, 'Background softening'),
  };
  if (background?.kind === 'video' && background.asset.type !== 'video/mp4') throw new Error('Choose an MP4 video for this background.');
  if (value.ambience !== undefined && !record(value.ambience)) throw new Error('Choose supported room ambience settings.');
  const ambience = { defaultVolume: range(value.ambience?.defaultVolume, .25, 0, 1, 'Default ambience volume') };
  const centerMedia = value.centerMedia == null ? null : {
    asset: normalizeAsset(value.centerMedia.asset),
    visible: value.centerMedia.visible === undefined ? true : value.centerMedia.visible,
    scale: range(value.centerMedia.scale, 1, .25, 3, 'Center media scale'),
    offsetX: range(value.centerMedia.offsetX, 0, -3, 3, 'Center horizontal offset'),
    offsetZ: range(value.centerMedia.offsetZ, 0, -3, 3, 'Center depth offset'),
    edgeFeather: range(value.centerMedia.edgeFeather, .04, 0, .12, 'Image edge feather'),
  };
  if (centerMedia && typeof centerMedia.visible !== 'boolean') throw new Error('Choose whether to show center media.');
  const input = value.elements === undefined ? [] : value.elements;
  if (!Array.isArray(input) || input.length > 24) throw new Error('This local canvas supports up to 24 elements.');
  const ids = new Set();
  const elements = input.map(element => {
    if (!record(element) || !['logo', 'text', 'image'].includes(element.type)) throw new Error('Choose a supported canvas element.');
    const id = text(element.id, 'Element identifier', 240);
    if (!id || ids.has(id)) throw new Error('Canvas elements need distinct identifiers.');
    ids.add(id);
    const frame = element.frame === undefined ? {} : element.frame;
    if (!record(frame)) throw new Error('Choose a supported element frame.');
    const next = {
      id, type: element.type,
      frame: {
        x: range(frame.x, .1, 0, 1, 'Element horizontal position'),
        y: range(frame.y, .1, 0, 1, 'Element vertical position'),
        w: range(frame.w, .25, .02, 1, 'Element width'),
        h: range(frame.h, .12, .02, 1, 'Element height'),
      },
      fit: fit(element.fit),
      cropX: range(element.cropX, .5, 0, 1, 'Element horizontal crop'),
      cropY: range(element.cropY, .5, 0, 1, 'Element vertical crop'),
      backing: normalizeBacking(element.backing, { kind: element.type === 'image' ? 'none' : 'paper' }),
    };
    if (element.type === 'text') {
      next.text = text(element.text, 'Canvas text', 1000);
      next.textStyle = normalizeTextStyle(element.textStyle);
    }
    if (element.type === 'image') {
      next.asset = normalizeAsset(element.asset);
      next.edgeFeather = range(element.edgeFeather, .04, 0, .12, 'Image edge feather');
    }
    return next;
  });
  return { text: value.text, visible: value.visible, preset: value.preset, logo: value.logo, background, centerMedia, elements,
    centerPromptBacking: normalizeBacking(value.centerPromptBacking, { opacity: .9 }), ambience };
}

export function mediaTypeFromSignature(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const ascii = (from, to) => String.fromCharCode(...b.slice(from, to));
  if (b.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (b.length >= 8 && [137,80,78,71,13,10,26,10].every((v, i) => b[i] === v)) return 'image/png';
  if (b.length >= 3 && b[0] === 255 && b[1] === 216 && b[2] === 255) return 'image/jpeg';
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  throw new Error('Use a GIF, PNG, JPEG or WebP image.');
}

function decodeImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) reject(new Error('This image has no readable dimensions.'));
      else resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => reject(new Error('This image could not be opened. Choose another image or GIF.'));
    image.src = url;
  });
}

/**
 * Original bytes and object URLs are retained until dispose(), never on draft Reset/replace.
 * The bounded page-session budget includes discarded drafts, keeping pending/live URLs valid.
 * decode/urlAPI injection supports pure tests; normal use always uses the browser image decoder.
 */
export function createLocalMediaStore({
  urlAPI = URL, decode = decodeImage,
  maxFileBytes = 32 * 1024 * 1024, maxTotalBytes = 128 * 1024 * 1024,
} = {}) {
  const records = new Map();
  let bytes = 0;
  let reserved = 0;
  let sequence = 0;
  let generation = 0;
  async function importFile(file) {
    if (!file || typeof file.slice !== 'function' || !Number.isSafeInteger(file.size) || file.size < 1) throw new Error('Choose a non-empty image or GIF.');
    if (file.size > maxFileBytes) throw new Error(`This local preview supports files up to ${maxFileBytes / 1024 / 1024} MiB.`);
    if (bytes + reserved + file.size > maxTotalBytes) throw new Error('This page-session media budget is full. Reload the preview to start a new session.');
    const startGeneration = generation;
    reserved += file.size;
    let url;
    try {
      const type = mediaTypeFromSignature(await file.slice(0, 16).arrayBuffer());
      const blob = file.slice(0, file.size, type);
      url = urlAPI.createObjectURL(blob);
      const dimensions = await decode(url);
      if (generation !== startGeneration) throw new Error('This media session has ended.');
      const asset = normalizeAsset({ id: `local-media-${++sequence}`, url, name: String(file.name || 'Room image').slice(0, 240), type, ...dimensions });
      records.set(asset.id, { asset, blob });
      bytes += file.size;
      url = null;
      return copy(asset);
    } finally {
      if (url) urlAPI.revokeObjectURL(url);
      if (generation === startGeneration) reserved -= file.size;
    }
  }
  function dispose() {
    generation++;
    for (const { asset } of records.values()) urlAPI.revokeObjectURL(asset.url);
    records.clear();
    bytes = 0;
    reserved = 0;
  }
  return Object.freeze({
    importFile,
    get: id => records.has(id) ? copy(records.get(id).asset) : null,
    stats: () => ({ count: records.size, bytes, reserved, maxFileBytes, maxTotalBytes }),
    dispose,
  });
}

/**
 * Captures one import operation's room and lifetime. Call cancel() at Reset,
 * fixture reset and every role transition; current role alone cannot reveal past transitions.
 * complete() only settles its own active token, so stale finally blocks cannot clear a new import.
 */
export function createMediaImportLifetime({ getRole }) {
  if (typeof getRole !== 'function') throw new Error('Media imports require a current role reader.');
  let generation = 0;
  let operation = 0;
  let active = null;
  function begin(roomId) {
    if (getRole() !== 'host') throw new Error('Only the sample host can import room media.');
    if (typeof roomId !== 'string' || !roomId) throw new Error('Choose a room for this import.');
    active = Object.freeze({ roomId, generation, operation: ++operation });
    return active;
  }
  function cancel() {
    generation++;
    active = null;
  }
  function matches(token) {
    return Boolean(token && token === active && token.generation === generation && token.operation === operation);
  }
  function isCurrent(token) {
    return matches(token) && getRole() === 'host';
  }
  function complete(token) {
    if (!matches(token)) return false;
    active = null;
    return true;
  }
  return Object.freeze({ begin, cancel, isCurrent, complete, pending: () => active });
}
