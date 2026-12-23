// The persistent queue contains library IDs, never transient blob URLs or array positions.
const sessionKey='bt-playback-v1';
const playback={ids:[],current:'',staged:false,loading:false,revision:0,error:'',ready:false};
let songsById=new Map(),queueTab='queue',phoneAttached=false;
const temporarySongs=new Map(),cloudSongs=new Map();
window.registerCloudTracks=function(tracks){
 for(const song of tracks||[]){if(song?.path){cloudSongs.set(song.path,song);songsById.set(song.path,song)}}
};
function savedList(key){
 try{const values=JSON.parse(localStorage.getItem(key));if(Array.isArray(values))return [...new Set(values.filter(id=>typeof id==='string'))]}catch{}
 return [];
}
const favoriteIds=new Set(savedList('bt-favorites')),recentIds=savedList('bt-recent');
function rememberPlay(id){
 if(!id)return;
 const index=recentIds.indexOf(id);if(index>=0)recentIds.splice(index,1);
 recentIds.unshift(id);recentIds.length=Math.min(100,recentIds.length);
 try{localStorage.setItem('bt-recent',JSON.stringify(recentIds))}catch{playback.error='无法保存最近播放，请检查本地存储空间'}
}
function favoriteSong(id){favoriteBatch([id],!favoriteIds.has(id))}
function favoriteBatch(ids,add){
 for(const id of ids)if(add)favoriteIds.add(id);else favoriteIds.delete(id);
 try{localStorage.setItem('bt-favorites',JSON.stringify([...favoriteIds]))}catch{playback.error='无法保存收藏，请检查本地存储空间'}
 render();
}
function saveSession(){
 if(!playback.ready||playback.loading)return;
 const ids=playback.ids.filter(id=>!temporarySongs.has(id)&&!id.startsWith('cloud:'));
 if(!ids.length){localStorage.removeItem(sessionKey);return}
 const current=ids.includes(playback.current)?playback.current:ids[0];
 const sameTrack=current===playback.current;
 try{
  localStorage.setItem(sessionKey,JSON.stringify({ids,current,seconds:sameTrack?seconds:0,duration:sameTrack?playbackDuration:0,repeat,shuffle,nativeMode,nativeSettings}));
 }catch{playback.error='无法保存队列，请检查本地存储空间'}
}
function applyRelink(oldId,result){
 const id=result.ids[0];
 if(id!==oldId){
  if(favoriteIds.delete(oldId))favoriteIds.add(id);
  const replace=ids=>[...new Set(ids.map(value=>value===oldId?id:value))];
  recentIds.splice(0,recentIds.length,...replace(recentIds));
  localStorage.setItem('bt-favorites',JSON.stringify([...favoriteIds]));
  localStorage.setItem('bt-recent',JSON.stringify(recentIds));
  playback.ids=replace(playback.ids);
  if(archive.selection?.delete(oldId))archive.selection.add(id);
  if(savedPlaylists.some(list=>list.ids.includes(oldId)))storePlaylists(savedPlaylists.map(list=>({...list,ids:replace(list.ids)})));
  if(playback.current===oldId)playback.current=id;
  if(libraryEdits.tags[oldId]){
   libraryEdits.tags[id]={...libraryEdits.tags[oldId],...libraryEdits.tags[id]};delete libraryEdits.tags[oldId];
  }
  libraryEdits.hidden=replace(libraryEdits.hidden);saveLibraryEdits();
 }
 installLibrary(result.library);
 if(playback.current===id&&playback.staged)stageCurrent(seconds,playbackDuration);
 saveSession();
}
function installLibrary(data,reconcile=true){
 const current=playback.current||diskLibrary.tracks[diskIndex]?.path;
 diskLibrary=data.cues?.length?expandCues(data):data;removedTracks.clear();diskIndex=diskLibrary.tracks.findIndex(t=>t.path===current);
 overlaySource=null;overlayLibrary();
 if(reconcile)reconcileQueue();else rebuildSongIndex();
}
function reconcileQueue(){
 rebuildSongIndex();
 if(!playback.ready)return;
 const ids=playback.ids.filter(id=>songsById.has(id));
 if(playback.current&&!isPlayable(playback.current)){
  const current=playback.current,position=seconds;
  const fallback=availableTrack(ids,current);
  stopQueue();playback.ids=ids;playback.current=fallback||(ids.includes(current)?current:ids[0]||'');stageCurrent(playback.current===current?position:0);
 }else if(playback.current){
  if(ids.length!==playback.ids.length)editQueue(ids);
  localName=songsById.get(playback.current).title;
 }
 saveSession();
}
function rebuildSongIndex(){
 songsById=new Map(diskLibrary.tracks.map(song=>[song.path,song]));
 for(const song of [...(diskLibrary.missing||[]),...(diskLibrary.missingClips||[])])if(!libraryEdits.hidden.includes(song.path))songsById.set(song.path,{...song,missing:true});
 for(const [id,song] of temporarySongs)songsById.set(id,song);
 for(const [id,song] of cloudSongs)songsById.set(id,song);
}
function isPlayable(id){const song=songsById.get(id);return !!song&&!song.missing}
function availableTrack(ids,current){
 const index=Math.max(0,ids.indexOf(current));
 for(let i=0;i<ids.length;i++){
  const id=ids[(index+i)%ids.length];if(isPlayable(id))return id;
 }
}
function stopQueue(){
 playback.revision++;webLoad++;playback.loading=false;
 if(window.AndroidMedia&&phoneAttached)AndroidMedia.control('clear',0);
 if(nativeMode&&nativePath){nativeRevision++;nativePending=false;window.nativeAudio.control('stop').catch(()=>{})}
 audio.pause();playing=false;phoneAttached=false;nativePath=null;nativeState=null;activeClip=null;
 if(objectUrl?.startsWith('blob:'))URL.revokeObjectURL(objectUrl);
 objectUrl=null;audio.removeAttribute('src');audio.load();
 localName='';diskIndex=-1;playback.current='';playback.ids=[];playback.staged=false;
 syncTransport(0,0);localStorage.removeItem(sessionKey);
}
function stageCurrent(position,duration){
 const song=songsById.get(playback.current);if(!song)return;
 if(objectUrl?.startsWith('blob:'))URL.revokeObjectURL(objectUrl);
 audio.pause();objectUrl=null;nativePath=null;activeClip=null;playing=false;playback.staged=true;
 localName=song.title;diskIndex=diskLibrary.tracks.indexOf(song);
 const total=song.duration||duration||0;
 syncTransport(position>=0&&(!total||position<total)?position:0,total);
}
async function restoreSession(){
 try{
  let saved;
  try{saved=JSON.parse(localStorage.getItem(sessionKey)||'null')}catch{localStorage.removeItem(sessionKey)}
  if(window.musicLibrary)installLibrary(await window.musicLibrary.load(saved?.current));
  if(!Array.isArray(saved?.ids)||playback.current||objectUrl)return;
  playback.ids=[...new Set(saved.ids.filter(id=>songsById.has(id)))];
  if(!playback.ids.length)return;
  // When an entire volume (or every part of one CUE) is offline, retain the
  // selected track and its offset until the user reconnects or relinks it.
  playback.current=availableTrack(playback.ids,saved.current)||(playback.ids.includes(saved.current)?saved.current:playback.ids[0]);
  if(playback.current!==saved.current||!isPlayable(playback.current))playback.error='上次的文件已失效，可在「全部曲目 → 扫描管理」重新关联。';
  repeat=saved.repeat===true;shuffle=saved.shuffle===true;audio.loop=repeat;
  if(window.nativeAudio&&saved.nativeMode){
   nativeMode=true;
   if(typeof saved.nativeSettings?.device==='string')nativeSettings={device:saved.nativeSettings.device,exclusive:!!saved.nativeSettings.exclusive};
  }
  const sameTrack=playback.current===saved.current;
  stageCurrent(sameTrack&&Number.isFinite(saved.seconds)?saved.seconds:0,sameTrack?saved.duration:0);
 }catch(error){playback.error='恢复播放失败：'+error.message}
 finally{
  playback.ready=true;
  if(!playback.current&&!objectUrl&&!nativePath){playing=false;syncTransport(0,0)}
  if(window.AndroidMedia)window.syncPhonePlayer?.();
  render();
 }
}
function phoneResultOrThrow(raw){const info=JSON.parse(raw);if(info.error)throw new Error(info.error);return info}
function syncPhoneSession(state){
 if(!playback.ready)return false;
 if(!state.mediaId){
  if(phoneAttached&&playback.current){
   phoneAttached=false;stageCurrent(seconds,playbackDuration);saveSession();render();
  }
  return false;
 }
 if(state.error){
  if(songsById.has(state.mediaId))playback.current=state.mediaId;
  phoneAttached=false;AndroidMedia.control('clear',0);stageCurrent(state.position,state.duration);
  playback.error='原生播放失败，请检查音乐文件或重新授权。'+state.error;saveSession();render();return false;
 }
 if(!phoneAttached){
  const {ids}=phoneResultOrThrow(AndroidMedia.queueIds());
  playback.ids=ids.filter(isPlayable);phoneAttached=true;playback.staged=false;playback.error='';
 }
 if(playback.current!==state.mediaId||(!playing&&state.playing)){
  playback.current=state.mediaId;if(state.playing)rememberPlay(playback.current);
 }
 return true;
}
function editQueue(ids){
 const unique=[...new Set(ids.filter(id=>songsById.has(id)))];
 if(window.AndroidMedia&&phoneAttached){
  try{phoneResultOrThrow(AndroidMedia.editQueue(JSON.stringify(unique.map(id=>songsById.get(id)))))}
  catch(error){playback.error=error.message;render();return false}
 }
 playback.ids=unique;
 if(!isPlayable(playback.current)&&unique.length){playback.current=availableTrack(unique,playback.current)||unique[0];stageCurrent(0)}
 saveSession();return true;
}
function enqueue(id,first=false){
 if(id===playback.current)return;
 const ids=playback.ids.filter(item=>item!==id);
 ids.splice(first?ids.indexOf(playback.current)+1:ids.length,0,id);
 if(editQueue(ids)){queueTab='queue';render()}
}
function removeQueued(id){
 const ids=playback.ids.filter(item=>item!==id);
 if(temporarySongs.delete(id))songsById.delete(id);
 if(id!==playback.current){editQueue(ids);render();return}
 const index=playback.ids.indexOf(id),resume=playing;
 const adjacent=ids[Math.min(index,ids.length-1)]||'';
 stopQueue();playback.ids=ids;playback.current=availableTrack(ids,adjacent)||adjacent;
 if(isPlayable(playback.current)&&resume)return startQueued(playback.current);
 stageCurrent(0);saveSession();render();
}
function finishQueue(){
 playing=false;albumFinished=currentAlbumTracks().at(-1)?.path===playback.current;
 const end=playbackDuration;
 stageCurrent(0,end);syncTransport(end,end);saveSession();
}
function markMissing(song){
 const sourceId=song.sourceId||song.path;
 diskLibrary.tracks=diskLibrary.tracks.filter(item=>{
  if((item.sourceId||item.path)!==sourceId)return true;
  if(item.cueKey)(diskLibrary.missingClips??=[]).push(item);else (diskLibrary.missing??=[]).push(item);
  songsById.set(item.path,{...item,missing:true});return false;
 });
 diskIndex=diskLibrary.tracks.findIndex(item=>item.path===playback.current);
}
async function startQueued(id,position=0,{direction=1,automatic=false}={}){
 let song=songsById.get(id);if(!song)return;
 if(song.missing){playback.error='曲目文件缺失，请在扫描管理中重新关联。';page='scan';render();return}
 const revision=++playback.revision;
 playback.loading=true;playback.error='';
 try{
  while(!song.file&&!song.cloud&&window.musicLibrary?.checkTrack){
   const checked=await window.musicLibrary.checkTrack(song.sourceId||id);
   if(revision!==playback.revision)return;
   if(checked.library)installLibrary(checked.library,false);
   if(!playback.ids.includes(id)||!songsById.has(id))return;
   song=songsById.get(id);
   if(!checked.missing&&!song.missing)break;
   // A scan owns the on-disk index while it runs; reflect the missing track locally meanwhile.
   if(!song.missing)markMissing(song);
   playback.error=`已跳过缺失文件「${song.title}」，可在扫描管理中重新关联。`;
   const order=playback.ids,index=order.indexOf(id);
   const wrap=!automatic||shuffle;
   const candidates=direction<0?order.slice(0,index).reverse().concat(order.slice(index+1).reverse()):
    order.slice(index+1).concat(wrap?order.slice(0,index):[]);
   const nextId=candidates.find(isPlayable);
   if(!nextId){
    if(automatic&&isPlayable(playback.current)){finishQueue();return}
    stopQueue();playback.ids=order;playback.current=id;stageCurrent(0);page='scan';saveSession();render();return;
   }
   id=nextId;position=0;song=songsById.get(id);
  }
  playback.current=id;playback.staged=false;activeClip=song.cueKey?song:null;
  if(activeClip&&position>=activeClip.duration)position=0;
  diskIndex=diskLibrary.tracks.indexOf(song);localName=song.title;albumFinished=false;
  if(window.AndroidMedia){
   phoneResultOrThrow(AndroidMedia.control('volume',outputVolume()));
   phoneResultOrThrow(AndroidMedia.control('repeat',repeat?1:0));phoneResultOrThrow(AndroidMedia.control('shuffle',shuffle?1:0));
   phoneAttached=true;
   loadPhoneQueue(playback.ids.map(key=>songsById.get(key)),playback.ids.indexOf(id),position);
  }else if(nativeMode&&!song.file)await loadNative(song.sourceId||id,song.title,position);
  else await playWebSong(song,position);
  if(revision!==playback.revision)return;
  if(!window.AndroidMedia&&!nativeMode&&playing&&!song.file)rememberPlay(id);
 }catch(error){
   if(revision!==playback.revision)return;
   if(nativePath)await window.nativeAudio.control('stop').catch(()=>{});
   if(revision!==playback.revision)return;
   phoneAttached=false;playback.current=id;
  stageCurrent(position);playback.error='无法播放「'+song.title+'」，可按下一曲跳过。'+error.message;
 }finally{
  if(revision===playback.revision){playback.loading=false;if(activeClip&&!nativeMode)scheduleClipEnd();saveSession();render()}
 }
}
async function playDisk(song,album=false){
 if(!songsById.has(song.path))reconcileQueue();
 if(!isPlayable(song.path))return;
 diskIndex=diskLibrary.tracks.findIndex(item=>item.path===song.path);
 if(album||!playback.ids.includes(song.path))playback.ids=currentAlbumTracks().map(item=>item.path);
 page='player';queueTab='queue';return startQueued(song.path);
}
async function acceptImport(ids){
 reconcileQueue();const incoming=[...new Set(ids.filter(isPlayable))];
 if(!incoming.length){playback.error='选中的音乐已被移出曲库，请在音乐工作台中恢复。';render();return}
 if(isPlayable(playback.current)){editQueue([...playback.ids,...incoming]);render();return}
 playback.ids=incoming;page='player';return startQueued(incoming[0]);
}
queueInput.onchange=async event=>{
 const files=[...event.target.files];event.target.value='';if(!files.length)return;
 try{
  await sessionReady;
  if(!window.musicLibrary?.importFiles||!window.nativeAudio.filePath(files[0])){
   if(nativeMode)throw new Error('临时音频需使用 Web Audio，请先在 OUT 关闭原生引擎。');
   const ids=files.map(file=>{
    const id='temporary:'+crypto.randomUUID();temporarySongs.set(id,{path:id,file,title:file.name.replace(/\.[^.]+$/,''),artist:'临时音频',album:'仅本次会话'});return id;
   });
   return await acceptImport(ids);
  }
  const result=await window.musicLibrary.importFiles(files);installLibrary(result.library);
  await acceptImport(result.ids);
  if(result.skipped)playback.error=`已跳过 ${result.skipped} 个不可用文件`;
 }catch(error){playback.error=error.message}
 render();
};
document.getElementById('audio-file').onchange=queueInput.onchange;
const engineToggle=toggle,engineSeek=seek;
next=function(direction,automatic=false){
 const {ids,current}=playback;
 if(!current){page='tracks';render();return}
 if(window.AndroidMedia&&phoneAttached)return window.stepPhoneQueue(direction);
 const order=ids.filter(isPlayable),index=order.indexOf(current);
 if(!order.length){page='scan';render();return}
 if(automatic&&repeat&&index!==-1)return startQueued(current);
 if(automatic&&!shuffle&&index===order.length-1){
  finishQueue();render();return;
 }
 const offset=shuffle&&order.length>1?1+Math.floor(Math.random()*(order.length-1)):direction;
 return startQueued(order[(index+offset+order.length)%order.length],0,{direction,automatic});
};
audio.onended=()=>{
 if(window.AndroidMedia||nativeMode||!playback.current||playback.staged||!audio.ended)return;
 if(!playback.loading&&(!repeat||activeClip))return next(1,true);
};
toggle=function(){
 if(playback.staged)return startQueued(playback.current,playbackDuration&&seconds>=playbackDuration?0:seconds);
 if(!playback.current&&!objectUrl&&!nativePath&&!localName){page='tracks';render();return}
 const result=engineToggle();saveSession();return result;
};
seek=async function(value){
 if(!Number.isFinite(value))return;
 value=Math.max(0,playbackDuration?Math.min(value,playbackDuration):value);
 if(playback.staged)syncTransport(value,playbackDuration);
 else await engineSeek(value);
 saveSession();
};
function checkpoint(){saveReceiverSettings();saveSession()}
window.addEventListener('pagehide',checkpoint);
window.addEventListener('beforeunload',checkpoint);
document.addEventListener('visibilitychange',()=>{if(document.hidden)checkpoint()});
document.addEventListener('click',event=>{if(event.target.closest('.preset .key'))queueMicrotask(saveSession)});
setInterval(()=>{if(playing)saveSession()},5000);
const renderReceiver=render;
const browsePositions=new Map();
let lastPage='';
function renderWithBrowsePosition(paint){
 const key=page==='playlist'?`playlist:${queueTab}`:page==='tracks'?`tracks:${archive.filter}`:page==='albums'?`albums:${shelfMode}`:page;
 const editing=lastPage===key&&document.activeElement===screen.querySelector('.search')?document.activeElement:null;
 const caret=editing?.selectionStart,end=editing?.selectionEnd;
 if(lastPage.startsWith('albums:'))coverObserver.disconnect();
 if(lastPage.startsWith('albums:')||lastPage.startsWith('tracks:')||lastPage.startsWith('playlist:')){
  const position={scroll:screen.parentElement.scrollTop};
  if(lastPage==='playlist:saved'){
   position.open=new Set([...screen.querySelectorAll('details.disk-album[open]')].map(el=>el.querySelector('summary').textContent));
  }
  browsePositions.set(lastPage,position);
 }
 paint();renderPlayback();
 const saved=browsePositions.get(key);
 if(saved){
  const search=screen.querySelector('.search');
  if(editing&&search){search.focus({preventScroll:true});search.setSelectionRange(caret,end)}
  if(saved.open?.size)for(const el of screen.querySelectorAll('details.disk-album'))if(saved.open.has(el.querySelector('summary').textContent)){el.open=true;el.dispatchEvent(new Event('toggle'))}
  screen.parentElement.scrollTop=saved.scroll;
 }else if(key!==lastPage)screen.parentElement.scrollTop=0;
 lastPage=key;
}
render=function(){renderWithBrowsePosition(renderReceiver)};
const sessionReady=restoreSession();
