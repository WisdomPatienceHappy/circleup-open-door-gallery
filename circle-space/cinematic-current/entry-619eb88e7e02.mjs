/** Initial navigation only. Neither camera app loads this module. */
export const compactMedia = '(max-width:699px), (max-height:499px)';
export const targets = Object.freeze({
  e3: '../cinematic-current-r7d86339e728a/',
  cuts: '../phone-map-self-r91d34ece1d68/'
});

export function resolveEntry({search = '', compact = false} = {}) {
  const source = new URLSearchParams(search);
  const requested = source.get('experience');
  const explicit = requested === 'e3' || requested === 'cuts';
  const experience = explicit ? requested : compact ? 'cuts' : 'e3';
  const query = new URLSearchParams();
  for (const name of ['people', 'v']) {
    if (source.has(name)) query.set(name, source.get(name));
  }
  query.set('experience', experience);
  return {experience, explicit, path: targets[experience] + '?' + query.toString()};
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const choice = resolveEntry({
    search: window.location.search,
    compact: window.matchMedia(compactMedia).matches
  });
  window.location.replace(new URL(choice.path, window.location.href).href);
}
