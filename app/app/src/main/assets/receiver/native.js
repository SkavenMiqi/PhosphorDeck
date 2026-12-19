let nativeMode=false,nativeState=null,nativeDevices=[],nativeSettings={device:'auto',exclusive:false},nativeError='',nativePath=null,nativePolling=false;
let nativeEndedHandled=false,nativeRevision=0,nativePending=false;
const beforeNativeRender=render,beforeNativeToggle=toggle,beforeNativeSeek=seek,beforeNativeVolume=setVolume;
async function loadNative(file,title,position=0){
 const revision=++nativeRevision;nativePending=true;
 audio.pause();playing=false;nativePath=file;nativeState=null;nativeEndedHandled=false;localName=title;objectUrl=null;syncTransport(position,diskLibrary.tracks[diskIndex]?.duration);
 try{
  await window.nativeAudio.configure(nativeSettings);
  if(revision!==nativeRevision)return;
  await window.nativeAudio.control('volume',outputVolume()*100);
  if(revision!==nativeRevision)return;
  await window.nativeAudio.load(file,sourceTime(position),activeClip?.end);
  if(revision!==nativeRevision)return;
  nativePending=false;nativeError='';await pollNative();
 }catch(error){
  if(revision!==nativeRevision)return;
  nativePending=false;nativeError=error.message;
  await window.nativeAudio.control('stop').catch(()=>{});throw error;
 }
}
toggle=function(){if(!nativeMode||!nativePath)return beforeNativeToggle();return window.nativeAudio.control('pause',playing).then(pollNative).catch(error=>{nativeError=error.message})};
seek=async function(value){
 if(!nativeMode)return beforeNativeSeek(value);
 if(!nativePath||!Number.isFinite(value))return;
 const revision=++nativeRevision;nativePending=true;
  syncTransport(value,activeClip?.duration||nativeState?.duration);
  try{await window.nativeAudio.control('seek',sourceTime(seconds))}
 catch(error){nativeError=error.message}
 finally{if(revision===nativeRevision)nativePending=false}
};
setVolume=function(value){beforeNativeVolume(value);if(nativeMode)window.nativeAudio.control('volume',outputVolume()*100).catch(error=>nativeError=error.message)};
async function pollNative(){
 if(!nativeMode||nativePolling||nativePending)return;nativePolling=true;
 const revision=nativeRevision;
 try{
  const state=await window.nativeAudio.status();
  if(!nativeMode||revision!==nativeRevision)return;
  if(state.idle&&state.error&&nativePath){
   nativeError=state.error;playback.error='原生播放失败，可按下一曲跳过。'+nativeError;
   stageCurrent(seconds,playbackDuration);saveSession();render();return;
  }
  // mpv acknowledges loadfile before the decoder has read the first frame.
  if(state.idle||state.path&&state.path!==nativePath||state.ready===false)return;
  const wasPlaying=playing;
  nativeState=state;playing=!state.paused&&!state.idle&&!state.ended;
  syncTransport(trackTime(state.position),activeClip?.duration||state.duration);
  if(nativeState.ended&&!nativeEndedHandled&&nativePath){nativeEndedHandled=true;next(1,true);return}
  if(wasPlaying!==playing&&typeof saveSession==='function'){
   if(playing&&nativePath===(activeClip?.sourceId||playback.current))rememberPlay(playback.current);
   saveSession();
  }
  if(wasPlaying!==playing&&['player','playlist','tracks','albums','scan'].includes(page))render();
  const path=document.getElementById('native-path');if(path)path.textContent=nativeSummary();
  const source=document.querySelector('.source-row');if(source)source.firstElementChild.textContent='NATIVE PCM / '+(nativeState.driver||'等待输出');
 }catch(error){nativeError=error.message}finally{nativePolling=false}
}
function nativeSummary(){
 if(!nativeState)return '未开始播放';
 const output=nativeState.output;
 return `${nativeState.driver||'未打开设备'} / ${nativeSettings.exclusive?'独占请求 ON':'共享'} / ${output?output.samplerate+' Hz / '+output.format+' / '+output.channels:'尚未建立输出流'}${nativeState.error?' / '+nativeState.error:''}`;
}
async function openOutput(){try{nativeDevices=await window.nativeAudio.devices();nativeError=''}catch(error){nativeError=error.message}page='output';render()}
async function changeOutput(){
 const device=document.getElementById('output-device').value;const exclusive=document.getElementById('output-exclusive').checked;
 try{const settings={device,exclusive};nativeState=await window.nativeAudio.configure(settings);nativeSettings=settings;nativeError='';saveSession();render()}catch(error){nativeError=error.message;render()}
}
async function switchNativeMode(){
 if(!nativeMode&&playback.ids.some(id=>temporarySongs.has(id))){nativeError='临时音频只能在 Web Audio 中播放，请先将它们移出队列。';render();return}
 const position=objectUrl?trackTime(audio.currentTime):seconds,duration=playbackDuration;
 const revision=++nativeRevision;nativePending=true;webLoad++;playback.revision++;playback.loading=false;
 audio.pause();playing=false;
 try{
  if(nativeMode&&nativePath)await window.nativeAudio.control('stop');
  if(revision!==nativeRevision)return;
  nativeMode=!nativeMode;nativePath=null;nativeState=null;nativeError='';
  stageCurrent(position,duration);saveSession();
 }catch(error){nativeError=error.message}
 finally{if(revision===nativeRevision){nativePending=false;render()}}
}
render=function(){
 if(page==='output'){
  screen.replaceChildren();const panel=document.createElement('section');panel.className='eq-panel';
  const header=document.createElement('div');header.className='eq-head';header.textContent='AUDIO OUTPUT / 原生 PCM';panel.append(header);
  const mode=makeKey(nativeMode?'原生引擎 ON':'原生引擎 OFF',switchNativeMode);mode.setAttribute('aria-pressed',String(nativeMode));panel.append(mode);
  const label=document.createElement('label');label.className='output-label';label.textContent='WASAPI 输出设备';
  const select=document.createElement('select');select.id='output-device';select.className='output-select';nativeDevices.forEach(device=>{const option=document.createElement('option');option.value=device.id;option.textContent=device.name;option.selected=device.id===nativeSettings.device;select.append(option)});label.append(select);panel.append(label);
  const exclusive=document.createElement('label');exclusive.className='output-label';const check=document.createElement('input');check.id='output-exclusive';check.type='checkbox';check.checked=nativeSettings.exclusive;exclusive.append(check,' WASAPI 独占模式（设备不支持时报告失败，不回退空输出）');panel.append(exclusive);
  panel.append(makeKey('应用输出设置',changeOutput),makeKey('刷新设备',openOutput));
  const state=document.createElement('p');state.className='eq-status';state.id='native-path';state.textContent=nativeSummary();panel.append(state);
  const note=document.createElement('p');note.className='eq-status';note.textContent=nativeError||'原生引擎启用后，库内音乐及文件导入由 mpv 解码并通过 WASAPI 输出。当前原生模式旁路浏览器 EQ、升频、降噪和频谱分析；频谱不显示为真实测量。ASIO 与 DSD 尚未接入。';panel.append(note);screen.append(panel);return;
 }
 beforeNativeRender();const side=document.querySelector('.preset');if(side){const key=makeKey('OUT',openOutput);key.innerHTML='<span class="cap-primary">OUT</span><span class="cap-legend">WASAPI</span>';side.append(key)}
 if(nativeMode&&(page==='eq'||page==='dsp')){
  const note=document.createElement('p');note.className='eq-status';note.textContent='当前为原生 WASAPI 播放：此页浏览器 DSP 不作用于原生输出。需要使用此页效果请在 OUT 关闭原生引擎。';screen.prepend(note);
  screen.querySelectorAll('input,button').forEach(control=>{control.disabled=true});
 }
 if(nativeMode){
  document.querySelector('.glass>.track-name')?.replaceChildren(document.createTextNode(localName||'原生引擎就绪'));
  const source=document.querySelector('.source-row');if(source)source.firstElementChild.textContent='NATIVE PCM / 频谱未接入';
  levels.fill(0);peaks.fill(0);
 }
};
setInterval(()=>{if(nativeMode&&nativePath)return pollNative()},400);
render();
