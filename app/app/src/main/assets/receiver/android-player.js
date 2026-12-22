if(window.AndroidMedia){
 let phoneBusy=false,phoneEnded=false;
 function bridgeResult(raw){const result=JSON.parse(raw);if(result.error)throw new Error(result.error);return result}
 function phoneCommand(action,value=0){try{return bridgeResult(AndroidMedia.control(action,value))}catch(error){aiError=error.message;return null}}
 window.loadPhoneQueue=function(tracks,index,position=0){
  bridgeResult(AndroidMedia.loadQueue(JSON.stringify(tracks),index,position));
  phoneEnded=false;syncTransport(position,tracks[index].duration);pollPhone();
 };
 window.receiveAndroidImports=async function(items){
  try{
   await sessionReady;
   const library=await window.musicLibrary.load();
   const known=new Set(library.tracks.map(track=>track.path));
   for(const item of items)if(!known.has(item.path)){
    item.addedAt=Date.now();library.tracks.push(item);known.add(item.path);
   }
   localStorage.setItem('android-library',JSON.stringify(library));installLibrary(library);
   await acceptImport(items.map(item=>item.path));
  }catch(error){playback.error='导入失败：'+error.message;render()}
 };
 toggle=function(){phoneCommand(playing?'pause':'play');pollPhone()};
 seek=function(value){if(phoneCommand('seek',value))syncTransport(value,playbackDuration)};
 const browserVolume=setVolume;
  setVolume=function(value){browserVolume(value);phoneCommand('volume',outputVolume())};
 window.stepPhoneQueue=function(direction){phoneCommand(direction>0?'next':'previous');pollPhone()};
 const browserRender=render;
 render=function(){
  browserRender();
  document.querySelectorAll('.library-actions .key').forEach(button=>{if(button.textContent.includes('导入'))button.onclick=()=>AndroidMedia.importAudio()});
  const queueAdd=[...document.querySelectorAll('button')].find(button=>button.textContent==='添加音乐');if(queueAdd)queueAdd.onclick=()=>AndroidMedia.importAudio();
  const side=document.querySelectorAll('.preset .key');side.forEach(button=>{
   const label=button.querySelector('.cap-primary')?.textContent||button.textContent;
   if(label==='RPT')button.onclick=()=>{repeat=!repeat;phoneCommand('repeat',repeat?1:0);render()};
   if(label==='RDM')button.onclick=()=>{shuffle=!shuffle;phoneCommand('shuffle',shuffle?1:0);render()};
   if(label==='OUT')button.onclick=()=>{page='output';render()};
  });
  if(page==='output'){
   screen.innerHTML='<section class="eq-panel"><div class="eq-head">ANDROID / MEDIA3 输出</div><p class="eq-status">播放由原生 Media3 服务运行，支持后台播放、音频焦点、耳机拔出暂停、通知栏与媒体按键。当前使用系统 PCM 输出；尚无 USB 独占、SRC 绕过或 DSD。</p></section>';
  }
  if(page==='dsp'){
   const notice=document.createElement('p');notice.className='eq-status';notice.textContent='Android 升频 / 降噪尚未接入，当前不可用；EQ 已使用原生 PCM 处理。';screen.prepend(notice);
   screen.querySelectorAll('input,button').forEach(control=>{control.disabled=true});
  }
  const source=document.querySelector('.source-row');if(source)source.firstElementChild.textContent='ANDROID MEDIA3 / POST EQ';
  updateBottomNavigation();syncAllButtons();
 };
 async function pollPhone(){
  if(phoneBusy)return;phoneBusy=true;
  try{
   const state=JSON.parse(AndroidMedia.status());
   if(state.audioSpec&&Object.keys(state.audioSpec).length)window.phoneAudioSpec=state.audioSpec;
   else if(!state.mediaId)window.phoneAudioSpec=null;
   if(typeof updateHiResPill==='function')updateHiResPill();
   if(typeof syncReceiverSleep==='function')syncReceiverSleep(state);
   if(state.error&&!state.mediaId)throw new Error(state.error);
   if(typeof syncPhoneSession==='function'&&!syncPhoneSession(state))return;
   const oldId=diskLibrary.tracks[diskIndex]?.path,wasPlaying=playing;
   playing=state.playing;repeat=state.repeat;shuffle=state.shuffle;
   syncTransport(state.position,state.duration);
   const index=diskLibrary.tracks.findIndex(track=>track.path===state.mediaId);
   const currentSong=index>=0?diskLibrary.tracks[index]:songsById.get(state.mediaId);
   if(index>=0)diskIndex=index;
   if(currentSong)localName=currentSong.title;
   if(state.ended&&!phoneEnded){phoneEnded=true;albumFinished=currentAlbumTracks().at(-1)?.path===state.mediaId}
   if(!state.ended)phoneEnded=false;
   if(oldId!==state.mediaId||wasPlaying!==playing){
    if(typeof saveSession==='function')saveSession();
    if(['player','playlist','tracks','albums','scan','cloud'].includes(page))render();
   }
    const title=document.querySelector('.track-name');if(title&&localName&&title.textContent!==localName)title.textContent=localName;
   const artist=document.querySelector('.track-artist');const current=diskLibrary.tracks[diskIndex]||songsById.get(state.mediaId);if(artist&&current)artist.textContent=current.artist+' / '+current.album;
   syncAlbumProgress();
  }catch(error){aiError=error.message}finally{phoneBusy=false}
 }
 document.querySelector('.note').textContent='Android / 原生 Media3 播放';
 window.syncPhonePlayer=pollPhone;
 setInterval(pollPhone,500);render();
}
