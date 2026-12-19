// Saved playlists are snapshots. Reordering the live queue never silently changes a saved list.
const playlistStoreKey='bt-playlists-v1';
let savedPlaylists=[],playlistNotice='';
try{
 const lists=JSON.parse(localStorage.getItem(playlistStoreKey));
 if(Array.isArray(lists))savedPlaylists=lists.filter(list=>typeof list?.name==='string'&&Array.isArray(list.ids)&&list.ids.every(id=>typeof id==='string'));
}catch{}

function storePlaylists(lists){
 localStorage.setItem(playlistStoreKey,JSON.stringify(lists));savedPlaylists=lists;
}
function playlistDialog({ids=playback.ids,name='',list=null,skipped=0}={}){
 const tracks=ids.filter(id=>!temporarySongs.has(id));
 talkDialog(list?'重命名歌单':'保存为歌单',dialog=>{
  const input=document.createElement('input');input.placeholder=input.ariaLabel='歌单名称';input.maxLength=64;input.value=name.slice(0,64);
  const count=skipped+ids.length-tracks.length;
  const info=textNode('p',`${tracks.length} 首 · 按当前顺序保存`+(count?`，跳过 ${count} 个临时或未入库的条目。`:''));
  const save=()=>{
   const title=input.value.trim();
   if(!title){info.textContent='请输入歌单名称。';return}
   if(savedPlaylists.some(item=>item!==list&&item.name.toLowerCase()===title.toLowerCase())){info.textContent='已有同名歌单，请换个名称。';return}
   try{
    const entry={name:title,ids:[...new Set(tracks)]};
    storePlaylists(list?savedPlaylists.map(item=>item===list?entry:item):[entry,...savedPlaylists]);
    closeTalkModal();page='playlist';queueTab='saved';playlistNotice=`已保存「${title}」`;render();
   }catch{info.textContent='本地存储空间不足，未保存歌单。'}
  };
  input.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)save()};
  dialog.append(input,info,receiverKey('保存',save));input.select();
 });
}
async function importPlaylist(){
 try{
  const data=await window.musicLibrary.openPlaylist();if(!data)return;
  const ids=data.ids.filter(isPlayable);
  if(ids.length){playlistDialog({...data,ids,skipped:data.skipped+data.ids.length-ids.length});return}
  playlistNotice='未找到对应的本地曲目，请先添加音乐所在的文件夹。';
 }catch(error){playlistNotice=error.message}
 render();
}
async function exportPlaylist(list){
 try{
  const result=await window.musicLibrary.savePlaylist(list.name,list.ids.filter(isPlayable));if(!result)return;
  playlistNotice=`已导出 ${result.count} 首 · 跳过 ${list.ids.length-result.count} 首`;
 }catch(error){playlistNotice=error.message}
 render();
}
function playListFrom(list,id){
 const ids=list.ids.filter(isPlayable);if(!ids.length)return;
 playback.ids=ids;queueTab='queue';return startQueued(ids.includes(id)?id:ids[0]);
}
function savedListsView(){
 const actions=textNode('div','','record-tabs');
 const save=receiverKey('保存当前队列',()=>playlistDialog());save.disabled=!playback.ids.some(id=>!temporarySongs.has(id));actions.append(save);
 if(window.musicLibrary?.openPlaylist)actions.append(receiverKey('导入 M3U',importPlaylist));
 screen.append(actions);
 if(playlistNotice)screen.append(textNode('p',playlistNotice,'eq-status'));
 if(!savedPlaylists.length)screen.append(textNode('p','在播放队列中排好顺序，就能把它存为歌单。'+(window.musicLibrary?.openPlaylist?'导入 M3U 时只匹配已入库的本地文件。':''),'eq-status'));
 for(const list of savedPlaylists){
  const ids=list.ids.filter(isPlayable);
  const details=textNode('details','','disk-album frame saved-list');
  const summary=textNode('summary','');
  summary.append(textNode('span',list.name),textNode('small',`${ids.length} 首可播放`+(ids.length<list.ids.length?` · ${list.ids.length-ids.length} 首不可用`:'')));
  const controls=textNode('div','','record-tabs');
  const play=receiverKey('播放',()=>playListFrom(list));play.disabled=!ids.length;
  const append=receiverKey('加入队尾',()=>{if(editQueue([...playback.ids,...ids])){queueTab='queue';render()}});append.disabled=!ids.length;
  controls.append(play,append,receiverKey('改名',()=>playlistDialog({...list,list})));
  if(window.musicLibrary?.savePlaylist){
   const cue=ids.some(id=>songsById.get(id).cueKey);
   const out=receiverKey('导出',()=>exportPlaylist(list),cue?'M3U8 不保存分轨起止位置':'导出 M3U8');
   out.disabled=!ids.length||cue;controls.append(out);
   if(cue)details.append(textNode('p','含 CUE 分轨，仅保存在本机。','eq-status'));
  }
  controls.append(receiverKey('删除',()=>{
   if(!confirm(`删除歌单「${list.name}」？音乐和当前队列会保留。`))return;
   try{storePlaylists(savedPlaylists.filter(item=>item!==list));playlistNotice=''}catch{playlistNotice='无法保存更改。'}render();
  }));
  details.append(summary,controls);
  details.ontoggle=()=>{
   if(!details.open||details.dataset.loaded)return;details.dataset.loaded='true';
   function appendPage(start){
    for(const id of ids.slice(start,start+100)){
     const song=songsById.get(id),key=receiverKey(`${song.title}  /  ${song.artist}`,()=>playListFrom(list,id),'从 '+song.title+' 开始播放歌单',playback.current===id);
     key.classList.add('disk-song');details.append(key);
    }
    if(start+100<ids.length){const more=receiverKey('加载更多',()=>{more.remove();appendPage(start+100)});details.append(more)}
   }
   appendPage(0);
  };
  screen.append(details);
 }
}
