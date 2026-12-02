/** Startup only. The unified room handles responsive camera selection without navigation. */
export function resolveEntry(search='') {
  const input=new URLSearchParams(search),query=new URLSearchParams();
  for(const key of ['people','v'])if(input.has(key))query.set(key,input.get(key));
  const explicit=input.get('experience');
  const old={e3:'../cinematic-current-r7d86339e728a/',cuts:'../phone-map-self-r91d34ece1d68/'};
  const legacy=explicit==='e3'||explicit==='cuts';
  const target=legacy?old[explicit]:'../video-main-r0e5e9eced9da/';
  if(legacy)query.set('experience',explicit);
  return target+(query.size?'?'+query.toString():'');
}
if(typeof window!=='undefined'&&typeof document!=='undefined')window.location.replace(new URL(resolveEntry(window.location.search),window.location.href).href);
