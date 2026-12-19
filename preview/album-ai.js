let albumFinished=false,albumProgressKey='',eqPreamp=0,preampNode=null,preampContext=null;
let aiConfig={baseUrl:'https://api.openai.com/v1',model:'',hasKey:false},aiError='';
function albumProgress(){
 const tracks=currentAlbumTracks();if(!tracks.length)return 0;
 const current=diskLibrary.tracks[diskIndex];const index=tracks.findIndex(song=>song.path===current?.path);if(index<0)return 0;
 const key=tracks.map(song=>song.path).join('|');if(key!==albumProgressKey){albumFinished=false;albumProgressKey=key}
 const total=tracks.reduce((sum,song)=>sum+Math.max(0,song.duration||0),0);
 if(!total||tracks.some(song=>!(song.duration>0)))return albumFinished?1:0;
 const before=tracks.slice(0,index).reduce((sum,song)=>sum+song.duration,0);
 return albumFinished?1:Math.min(.999,(before+Math.min(seconds,tracks[index].duration))/total);
}
function syncAlbumProgress(){
 const strip=document.querySelector('.bus .segments');if(!strip)return;
 const percent=Math.floor(albumProgress()*100);
 if(strip.dataset.percent===String(percent))return;
 strip.dataset.percent=String(percent);
 const cells=strip.querySelectorAll('i');
 cells.forEach((cell,index)=>{const lit=index<Math.floor(percent*cells.length/100);cell.classList.toggle('active',lit);cell.style.background=lit?'var(--cyan)':''});
 strip.title=`专辑总进度 ${percent}%`;strip.setAttribute('aria-label',strip.title);
}
audio.addEventListener('play',()=>{albumFinished=false});
const beforeAlbumPoll=pollNative;
pollNative=async function(){await beforeAlbumPoll();const tracks=currentAlbumTracks();if(nativeState?.ended&&!repeat&&tracks.at(-1)?.path===diskLibrary.tracks[diskIndex]?.path)albumFinished=true;syncAlbumProgress()};
function ensurePreamp(){
    if(!audioContext||preampContext===audioContext)return;
 preampNode=audioContext.createGain();preampNode.gain.value=eqEnabled?Math.pow(10,eqPreamp/20):1;preampContext=audioContext;
 const last=noiseGate&&dspContext===audioContext?noiseGate:eqFilters.at(-1);
 if(last){last.disconnect();last.connect(preampNode);preampNode.connect(audioContext.destination)}
}
const beforePreampAttach=attachNoiseGate;
attachNoiseGate=async function(){await beforePreampAttach();ensurePreamp()};
function syncPreamp(){if(preampNode&&preampContext===audioContext)preampNode.gain.setTargetAtTime(eqEnabled?Math.pow(10,eqPreamp/20):1,audioContext.currentTime,.025)}
const beforePreampEq=applyEq;
applyEq=function(){beforePreampEq();syncPreamp()};
function setPreamp(value){eqPreamp=Number(value);syncPreamp();const output=document.getElementById('preamp-value');if(output)output.textContent=eqPreamp.toFixed(1)+' dB';try{localStorage.setItem('bt-preamp',String(eqPreamp))}catch{}}
try{const saved=localStorage.getItem('bt-preamp');if(saved!==null&&Number.isFinite(Number(saved))&&Number(saved)>=-24&&Number(saved)<=0)eqPreamp=Number(saved)}catch{}
function aiContext(){const tracks=currentAlbumTracks(),song=diskLibrary.tracks[diskIndex];return {
 currentSong:song?{title:song.title,artist:song.artist,album:song.album,year:song.year,duration:song.duration}:localName?{title:localName}:null,
 album:tracks.map(track=>({title:track.title,artist:track.artist,duration:track.duration,disc:track.disc,track:track.track})),
 eq:{frequencies,gains:[...eqGains],preamp:eqPreamp,enabled:eqEnabled},nativeMode,
};}
async function openAI(){page='ai';if(window.musicAI)try{aiConfig=await window.musicAI.config()}catch(error){aiError=error.message}render()}
const beforeAIRender=render;
render=function(){
 if(page==='ai'){renderAI();document.getElementById('channel-name').textContent='AI / 音乐助手';updateBottomNavigation();syncAllButtons();return}
 beforeAIRender();const side=document.querySelector('.preset');if(side){const key=makeKey('',openAI);key.innerHTML='<span class="cap-primary">AI</span><span class="cap-legend">ANALYZE</span>';side.append(key)}
 if(page==='eq'){
  document.querySelectorAll('.eq-band input').forEach((input,index)=>{input.step='.1';input.title=frequencies[index]+' Hz / 0.1 dB 步进';const output=input.closest('label').querySelector('output');output.textContent=Number(eqGains[index]).toFixed(1)});
  const row=document.createElement('label');row.className='preamp-row';row.innerHTML='<span>PREAMP / 前级</span><output id="preamp-value"></output>';const slider=document.createElement('input');slider.type='range';slider.min=-24;slider.max=0;slider.step=.1;slider.value=eqPreamp;slider.oninput=()=>setPreamp(slider.value);row.append(slider);document.querySelector('.eq-bank').after(row);setPreamp(eqPreamp);
 }
 syncAlbumProgress();syncAllButtons();
};
setInterval(()=>{if(!window.AndroidMedia&&!nativeMode)syncAlbumProgress()},500);
render();
