/** Presentation from observed browser state, not a claim that a person heard sound. */
const percent=value=>Math.round(Math.min(1,Math.max(0,Number.isFinite(value)?value:.25))*100);
const catalog=[
 {id:'ambient-day',url:'assets/ambient-day.mp4',name:'Day background',hasAudio:true,codec:'AAC-LC',sampleRate:48000,channels:2,duration:15,sha256:'67879e0ba4a4ec1493aef6333ecdf4ff0ec7cbb5c57b31f2102b5732fd94e800'},
 {id:'ambient-night',url:'assets/ambient-night.mp4',name:'Night background',hasAudio:true,codec:'AAC-LC',sampleRate:48000,channels:2,duration:15,sha256:'728edcb28c053268c33885a8b4f7dd98233224d763bf1dd8ed38c1e113ff600f'},
];
/** Facts apply only to the exact bundled URL/identifier, never a similarly named upload. */
export function ambientTrackFacts(asset,baseURI='http://localhost/'){
 if(!asset)return{verified:false,hasAudio:null,name:'No video background'};
 const record=catalog.find(item=>item.id===asset.id);
 try{if(record&&new URL(asset.url,baseURI).href===new URL(record.url,baseURI).href)return{...record,verified:true};}catch{}
 return{verified:false,hasAudio:null,name:asset.name||'Video background'};
}
export function deriveAmbienceStatus(snapshot,{facts=ambientTrackFacts(snapshot.asset)}={}){
 const s=snapshot,p=s.personal??{},media=s.media??{},graph=s.graph??{},context=graph.contextState??s.contextState,volume=percent(p.volume),hostDefault=percent(p.defaultVolume),muted=p.muted===true;
 const out={state:'off',title:'Sound off',detail:'Enable sound to listen in this room.',action:'enable',actionLabel:'Enable sound',actionDisabled:false,canAdjustVolume:true,canUseDefault:true,volumePercent:volume,hostDefaultPercent:hostDefault,muted,sourceName:facts.name,trackVerified:!!facts.verified};
 const stop=(state,title,detail)=>Object.assign(out,{state,title,detail,action:'none',actionLabel:'Enable sound',actionDisabled:true,canAdjustVolume:false,canUseDefault:false});
 if(s.disposed)return stop('unavailable','Ambience unavailable','This preview has closed.');
 if(!s.hasVideo)return stop('no-video','No ambience in this room','The current background has no audio.');
 if(facts.verified&&facts.hasAudio===false)return stop('no-track','This video has no audio track','Enabling sound cannot add audio to this video.');
 if(muted)return Object.assign(out,{state:'muted',title:'Muted',detail:s.failure?'Your sound is muted. Unmute to retry the background.':'Your volume is saved. Unmute when you want to listen.',action:'unmute',actionLabel:s.failure?'Unmute and retry':'Unmute'});
 if(s.failure||s.error){const gesture=s.failure?.kind==='gesture-required';return Object.assign(out,{state:gesture?'gesture-required':'playback-error',title:gesture?'Tap to resume sound':'Background audio unavailable',detail:gesture?'Your browser needs a click before it can play audio.':s.failure?.kind==='network'?'The background could not load. Your volume is saved.':'The background could not start. Your volume is saved.',action:'retry',actionLabel:gesture?'Resume sound':'Retry sound'});}
 if(s.phase==='pending'&&s.requestedAudio)return Object.assign(out,{state:'starting',title:'Starting sound…',detail:'Waiting for this background to start.',action:'none',actionLabel:'Starting…',actionDisabled:true});
 if(volume===0)return Object.assign(out,{state:'zero-volume',title:'Volume is 0%',detail:s.audioEnabled?'Raise Your volume to listen.':'Raise Your volume, then enable sound.',action:s.audioEnabled?'mute':'enable',actionLabel:s.audioEnabled?'Mute':'Enable sound'});
 if(!s.audioEnabled)return s.phase==='pending'?Object.assign(out,{state:'loading',title:'Loading background…',detail:'Sound stays off until you enable it.'}):out;
 if(s.phase==='paused-hidden')return Object.assign(out,{state:'paused',title:'Sound paused',detail:'This tab is inactive. Return here to resume.',action:'resume',actionLabel:'Resume sound'});
 if(context!=='running')return Object.assign(out,{state:'context-paused',title:'Tap to resume sound',detail:'Your browser has paused background audio.',action:'resume',actionLabel:'Resume sound'});
 if(media.paused===true||s.phase!=='playing')return Object.assign(out,{state:'paused',title:'Sound paused',detail:'Resume this room’s background when you want to listen.',action:'resume',actionLabel:'Resume sound'});
 if(media.waiting===true||(Number.isFinite(media.readyState)&&media.readyState<2))return Object.assign(out,{state:'buffering',title:'Loading background…',detail:'Sound will resume when the background is ready.',action:'mute',actionLabel:'Mute'});
 if(media.muted===true||graph.requestedGain===0||graph.observedGainValue===0||graph.sourceCount!==1||graph.sourceConnected!==true||graph.gainConnected!==true)return Object.assign(out,{state:'output-off',title:'Sound off in this tab',detail:'Tap Resume sound to try this background again.',action:'resume',actionLabel:'Resume sound'});
 return Object.assign(out,{state:facts.verified?'playing':'audio-unconfirmed',title:'Playing · '+volume+'%',detail:facts.verified?'Background audio is playing in this tab.':'Playback has started; this video’s audio track is unconfirmed.',action:'mute',actionLabel:'Mute'});
}
