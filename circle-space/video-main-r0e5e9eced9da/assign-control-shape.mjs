/** Pure stable mapping; no DOM scan, observer, event listener or automatic assignment. */
export const SHAPE_COUNT = 10;
const encoder = new TextEncoder();
function semanticKey(key) {
  if (typeof key !== 'string' || !key.trim()) throw new TypeError('A stable semantic control or record key is required.');
  return key.trim();
}
export function shapeIndex(key) {
  let hash = 0x811c9dc5;
  for (const byte of encoder.encode(semanticKey(key))) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash % SHAPE_COUNT;
}
/** Call at creation/binding, never hover/render/timer. Same native button keeps its binding. */
export function assignControlShape(button, key, {preserve = false} = {}) {
  if (button?.tagName !== 'BUTTON' || typeof button.getAttribute !== 'function') throw new TypeError('Expected the existing native button.');
  if (preserve || button.matches('#zoom-in,#zoom-out,[data-cu-shape-fixed]')) return null;
  const stableKey = semanticKey(key);
  const existing = button.getAttribute('data-cu-shape');
  const boundKey = button.getAttribute('data-cu-shape-key');
  if (boundKey !== null && boundKey !== stableKey) throw new Error('This button is already bound to a different semantic key.');
  if (existing !== null) {
    if (!/^[0-9]$/.test(existing)) throw new RangeError('Existing shape must be 0 through9.');
    if (boundKey === null) button.setAttribute('data-cu-shape-key', stableKey);
    return Number(existing);
  }
  if (boundKey !== null) throw new Error('Incomplete shape binding; the sole owner must reconcile it explicitly.');
  const index = shapeIndex(stableKey);
  button.setAttribute('data-cu-shape-key', stableKey);
  button.setAttribute('data-cu-shape', String(index));
  return index;
}
