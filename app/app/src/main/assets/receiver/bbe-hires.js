// Real BBE Sonic Maximizer audio processing (Desktop Web Audio + Android Media3 PCM)
// and real Hi-Res decoded format readout (never fabricated).
(()=>{
const BBE_FREQS=[80,4500,10000];
const BBE_CURVES=[
  [0,0,0,0],
  [1.2,1.0,1.2,-1.2],
  [2.2,2.0,2.4,-2.4],
  [3.2,3.0,3.5,-3.5],
];
let bbeLevel=Math.max(0,Math.min(3,Number(localStorage.getItem('bt-bbe-level')||0)||0));
let bbeNodes=null,bbeContext=null;
window.phoneAudioSpec=null;

function attachDesktopBbe(){
  if(window.AndroidMedia||!audioContext||!eqFilters.length)return;
  if(bbeContext===audioContext&&bbeNodes)return;
  const filters=BBE_FREQS.map((freq,i)=>{
    const f=audioContext.createBiquadFilter();
    f.type='peaking';f.frequency.value=freq;f.Q.value=i===0?.75:.9;
    return f;
  });
  const trim=audioContext.createGain();
  const lastEq=eqFilters[eqFilters.length-1];
  const downstream=(typeof noiseGate!=='undefined'&&noiseGate&&typeof dspContext!=='undefined'&&dspContext===audioContext)?noiseGate:audioContext.destination;
  try{lastEq.disconnect()}catch{}
  lastEq.connect(filters[0]);
  filters[0].connect(filters[1]);
  filters[1].connect(filters[2]);
  filters[2].connect(trim);
  trim.connect(downstream);
  bbeNodes={filters,trim};
  bbeContext=audioContext;
  syncDesktopBbe();
}
function syncDesktopBbe(){
  if(!bbeNodes||!audioContext)return;
  const curve=BBE_CURVES[bbeLevel]||BBE_CURVES[0];
  const now=audioContext.currentTime;
  bbeNodes.filters.forEach((f,i)=>f.gain.setTargetAtTime(curve[i],now,.025));
  bbeNodes.trim.gain.setTargetAtTime(Math.pow(10,curve[3]/20),now,.025);
}
window.applyBbeAudio=function(level){
  bbeLevel=Math.max(0,Math.min(3,Math.round(Number(level)||0)));
  try{localStorage.setItem('bt-bbe-level',String(bbeLevel))}catch{}
  if(window.AndroidMedia?.setBbe){
    try{
      const res=JSON.parse(AndroidMedia.setBbe(bbeLevel));
      if(res.error&&typeof receiverNotice==='function')receiverNotice(res.error);
    }catch{}
  }else{
    attachDesktopBbe();
    syncDesktopBbe();
  }
  updateHiResPill();
};
window.getBbeLevel=()=>bbeLevel;

const beforeBbeConnect=connectEqualizer;
connectEqualizer=function(){
  beforeBbeConnect();
  attachDesktopBbe();
  syncDesktopBbe();
};
if(typeof attachNoiseGate==='function'){
  const beforeNoise=attachNoiseGate;
  attachNoiseGate=async function(){
    await beforeNoise();
    bbeContext=null;bbeNodes=null;
    attachDesktopBbe();
    syncDesktopBbe();
  };
}

function formatSpecPill(){
  const song=songsById.get(playback?.current)||diskLibrary?.tracks?.[diskIndex];
  if(!song&&!objectUrl&&!nativePath)return '';
  const parts=[];
  const spec=window.phoneAudioSpec;
  const codec=spec?.codec||song?.format||(song?.ext?song.ext.replace(/^\./,'').toUpperCase():'');
  if(codec)parts.push(codec.replace(/^X-/,'').replace(/^MPEG$/,'MP3'));
  const bits=spec?.bitsPerSample||song?.bitsPerSample||0;
  const rate=spec?.sampleRate||song?.sampleRate||0;
  if(bits&&rate)parts.push(`${bits}-bit / ${(rate/1000).toFixed(rate%1000?1:0)} kHz`);
  else if(rate)parts.push(`${(rate/1000).toFixed(rate%1000?1:0)} kHz`);
  else if(bits)parts.push(`${bits}-bit`);
  const kbps=spec?.bitrate?Math.round(spec.bitrate/1000):song?.bitrate?Math.round(song.bitrate/1000):0;
  if(kbps>0&&parts.length<3)parts.push(`${kbps} kbps`);
  if(!parts.length&&song?.size>0)parts.push((song.size/1048576).toFixed(1)+' MB');
  return parts.join(' · ');
}
function updateHiResPill(){
  const rail=document.querySelector('#receiver-deck .bt-rail');if(!rail)return;
  let pill=rail.querySelector('.bt-hires-pill');
  if(!pill){
    pill=document.createElement('span');pill.className='bt-hires-pill';
    const right=rail.querySelector(':scope>span');
    right?rail.insertBefore(pill,right):rail.append(pill);
  }
  const text=formatSpecPill();
  pill.textContent=text;
  pill.hidden=!text;
  const rate=window.phoneAudioSpec?.sampleRate||(songsById.get(playback?.current)?.sampleRate)||0;
  const bits=window.phoneAudioSpec?.bitsPerSample||(songsById.get(playback?.current)?.bitsPerSample)||0;
  pill.classList.toggle('hires',rate>=88200||bits>=24||/DSF|DFF|DSD|FLAC|WAV|ALAC/i.test(text));
}
window.updateHiResPill=updateHiResPill;
setInterval(updateHiResPill,700);
if(window.AndroidMedia?.setBbe&&bbeLevel>0){
  try{AndroidMedia.setBbe(bbeLevel)}catch{}
}
})();
