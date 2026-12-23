const archive={filter:'all',query:'',limit:100,selection:null};
const listLimits={queue:100,album:100};
function receiverKey(text,action,description,pressed){
 const key=makeKey(text,action);key.type='button';key.title=key.ariaLabel=description||text;
 if(pressed===undefined)momentary(key);
 else{key.dataset.latchState=String(pressed);latch(key,pressed)}
 return key;
}
function trackRow(song,index,mode='tracks',groupIds){
 const id=song.path,active=id===playback.current,inQueue=mode==='queue',position=inQueue?index:playback.ids.indexOf(id);
 const row=textNode('div','','record-row');
 const select=mode==='tracks'&&archive.selection,selected=select?.has?.(id);
 function activate(){
  if(select){if(selected)select.delete(id);else select.add(id);render();return}
  if(inQueue)return startQueued(id);
  if(groupIds)return playListFrom({ids:groupIds},id);
  return playDisk(song,mode==='album');
 }
 const songKey=receiverKey('',activate,(select?'选择 ':song.missing?'定位缺失文件 ':'播放 ')+song.title,select?selected:active);
 songKey.classList.add('record-title');
 const label=textNode('span','');
 label.append(textNode('b',song.title),textNode('small',song.missing?'文件缺失 · 点此检查':[song.cueKey?'CUE':'',song.artist,song.album,song.duration?time(song.duration):''].filter(Boolean).join('  /  ')));
 if(song.missing)row.classList.add('missing');
 songKey.append(textNode('em',select?(selected?'✓':'□'):active?(playing?'▶':'Ⅱ'):String(index+1).padStart(2,'0')),label);
 row.append(songKey);
 if(select)return row;
 if(inQueue){
  for(const direction of [-1,1]){
   const move=receiverKey(direction===1?'↓':'↑',()=>{
    const ids=[...playback.ids];ids.splice(position,1);ids.splice(position+direction,0,id);
    editQueue(ids);render();
   },(direction===1?'下移 ':'上移 ')+song.title);
   move.disabled=!playback.ids[position+direction];row.append(move);
  }
  row.append(receiverKey('×',()=>removeQueued(id),'移出队列 '+song.title));
 }else{
  const star=receiverKey(favoriteIds.has(id)?'★':'☆',()=>favoriteSong(id),'收藏 '+song.title,favoriteIds.has(id));
  star.classList.add('favorite');
  const insert=receiverKey('插播',()=>enqueue(id,true),'下一首播放 '+song.title);
  insert.disabled=active||position>=0&&position===playback.ids.indexOf(playback.current)+1;
  const append=receiverKey(position>=0?'已排':'＋',()=>enqueue(id),'加入队尾 '+song.title);
  append.disabled=position>=0;
  row.append(star,insert,append);
 }
 return row;
}
function openQueue(){page='playlist';queueTab='queue';render()}
function libraryActions(){
 const actions=textNode('div','','library-actions');
 actions.append(receiverKey('导入音乐',()=>window.AndroidMedia?AndroidMedia.importAudio():queueInput.click()));
 if(!window.AndroidMedia)actions.append(receiverKey('添加文件夹',()=>startScan('folder')));
 else actions.append(receiverKey('增量扫描',()=>startScan('incremental')));
 actions.append(receiverKey(scanBusy?'查看扫描':'扫描管理',()=>{page='scan';render()}));
 return actions;
}
function selectionControls(tracks){
 const bar=textNode('div','','selection-controls'),controls=textNode('div','','record-tabs');
 const selected=archive.selection,ids=[...selected].filter(isPlayable);
 const all=tracks.length>0&&tracks.every(song=>selected.has(song.path));
 const pick=receiverKey(all?'取消全选':'全选结果',()=>{
  for(const song of tracks)if(all)selected.delete(song.path);else selected.add(song.path);render();
 },'选中当前筛选的全部曲目',all);pick.disabled=!tracks.length;
 const star=receiverKey('收藏',()=>favoriteBatch(ids,true));
 const unstar=receiverKey('取消收藏',()=>favoriteBatch(ids,false));
 const append=receiverKey('加入队尾',()=>{if(editQueue([...playback.ids,...ids])){archive.selection=null;openQueue()}});
 const save=receiverKey('存为歌单',()=>playlistDialog({ids}));
 star.disabled=ids.every(id=>favoriteIds.has(id));unstar.disabled=!ids.some(id=>favoriteIds.has(id));
 append.disabled=save.disabled=!ids.length;
 controls.append(pick,star,unstar,append,save);
 bar.append(textNode('small',`已选 ${ids.length} 首 · 当前筛选 ${tracks.length} 首`),controls);return bar;
}
function trackArchive(){
 const heading=textNode('div','','title orange');
 const select=receiverKey(archive.selection?'完成':'多选',()=>{archive.selection=archive.selection?null:new Set();render()},'多选曲目',!!archive.selection);
 heading.append(textNode('span','TRACK / 曲目'),receiverKey('LIST · '+playback.ids.length,openQueue,'查看播放队列'));
 const tabs=textNode('div','','record-tabs');
 for(const [key,title] of [['all','全部'],['favorites','收藏'],['recent','最近播放'],['added','最近添加']]){
  tabs.append(receiverKey(title,()=>{archive.filter=key;archive.limit=100;render()},title,archive.filter===key));
 }
 tabs.append(select);
 const search=document.createElement('input');search.type='search';search.className='search';search.placeholder=search.ariaLabel='曲名 / 歌手 / 专辑 / 拼音或首字母';search.value=archive.query;
 const list=textNode('div','','record-list');screen.append(heading,libraryActions(),tabs,search,list);
 function populate(){
  const query=archive.query.trim().toLowerCase();let tracks=diskLibrary.tracks;
  if(archive.filter==='favorites')tracks=tracks.filter(song=>favoriteIds.has(song.path));
  if(archive.filter==='recent')tracks=recentIds.filter(isPlayable).map(id=>songsById.get(id));
  if(archive.filter==='added')tracks=[...tracks].reverse().sort((a,b)=>(b.addedAt||0)-(a.addedAt||0));
  if(query)tracks=tracks.filter(musicSearch(query));
  list.replaceChildren();
  if(archive.selection)list.append(selectionControls(tracks));
  if(!tracks.length)list.append(textNode('p',query?'没有匹配的曲目。':archive.filter==='favorites'?'点击曲目旁的 ☆ 收藏歌曲。':archive.filter==='recent'?'播放过的曲目会显示在这里。':'导入音乐或扫描文件夹，建立你的曲库。','eq-status'));
  tracks.slice(0,archive.limit).forEach((song,i)=>list.append(trackRow(song,i)));
  if(tracks.length>archive.limit)list.append(receiverKey(`加载更多 · 还剩 ${tracks.length-archive.limit} 首`,()=>{archive.limit+=100;populate()}));
  syncAllButtons();
 }
 search.oninput=()=>{archive.limit=100;archive.query=search.value;populate()};populate();
}
function queueView(){
 const current=playback.ids.indexOf(playback.current),isQueue=queueTab==='queue';
 const heading=textNode('div','','title orange');heading.append(textNode('span','LIST / 播放顺序'),textNode('small',`${current+1} / ${playback.ids.length}`,'cyan'));
 const tabs=textNode('div','','record-tabs');
 for(const [key,title] of [['queue','播放队列'],['album','当前专辑'],['saved','我的歌单']])tabs.append(receiverKey(title,()=>{queueTab=key;playlistNotice='';render()},title,queueTab===key));
 const add=receiverKey('选歌',()=>{page='tracks';render()});tabs.append(add);
 const bar=textNode('div','','queue-bank');
 bar.append(tabs);
 const status=textNode('div','','queue-status');
 screen.append(heading,bar,status);
 if(queueTab==='saved'){
  status.textContent=playlistNotice||`已保存 ${savedPlaylists.length} 个歌单`;
  savedListsView(bar);return
 }
 if(isQueue){
  const line=textNode('div','','queue-strip');
  const clear=receiverKey('清除待播',()=>{editQueue(playback.ids.slice(0,current+1));render()});
  clear.disabled=current===playback.ids.length-1;
  status.textContent=`待播 ${playback.ids.length-current-1} 首 · ${repeat?'单曲循环':shuffle?'随机播放':'顺序播放'}`;
  line.append(clear);bar.append(line);
 }
 const songs=isQueue?playback.ids.map(id=>songsById.get(id)).filter(Boolean):currentAlbumTracks();
 if(!isQueue)status.textContent=[songs[0]?.album||'当前专辑',songs.length+' 首'].join(' · ');
 const rows=textNode('div','','record-list');screen.append(rows);
 if(!songs.length)rows.append(textNode('p',isQueue?'队列为空，点「选歌」添加曲目。':'选择曲目后可查看整张专辑的曲序。','eq-status'));
 function appendPage(offset){
  const last=Math.min(songs.length,listLimits[queueTab]);
  for(let i=offset;i<last;i++)rows.append(trackRow(songs[i],i,queueTab));
  if(last<songs.length){const more=receiverKey(`加载更多 · 还剩 ${songs.length-last} 首`,()=>{more.remove();listLimits[queueTab]+=100;appendPage(last)});rows.append(more)}
 }
 appendPage(0);
}
function miniReceiver(song){
 const mini=textNode('section','','queue-mini');
 const label=receiverKey('',()=>{page='player';render()},'回到车机播放');label.classList.add('mini-title');
 label.append(textNode('b',song.title),textNode('small',song.artist));
 const play=receiverKey(playing?'Ⅱ':'▶',()=>toggle(),playing?'暂停':'播放',playing);play.classList.add('mini-play');
 mini.append(label,receiverKey('◀',()=>next(-1),'上一曲'),play,receiverKey('▶|',()=>next(1),'下一曲'),receiverKey('LIST',openQueue,'播放队列',page==='playlist'));
 return mini;
}
function renderPlayback(){
 const song=songsById.get(playback.current);
 const [source,state,rpt]=document.querySelectorAll('.bus .line span');
 source.textContent=song?.missing?'MISS':song||objectUrl||nativePath?'LOCAL':'IDLE';
 state.textContent=playing?'PLAY':'PAUSE';state.className=playing?'running':'idle';rpt.textContent=repeat?'RPT':'—';
 document.querySelector('.queue-mini')?.remove();
 const browse=['tracks','albums','playlist','scan','cloud'].includes(page);
 document.querySelector('.body').classList.toggle('with-mini',!!song&&browse);
 if(song&&browse)bottomNavigation.before(miniReceiver(song));
 const note=document.querySelector('.note');
 note.hidden=page!=='player';
 if(page==='player'&&!song&&!objectUrl&&!nativePath){
  document.querySelector('.track-name').textContent='等待选曲';
  document.querySelector('.track-artist').textContent='前往「全部曲目」导入音乐';
  document.querySelector('.small-digits').textContent='TRACK — / —';
  document.querySelector('.glass>.caption span').textContent='NO DISC';
  document.querySelector('.source-row span').textContent='等待音频';
  document.querySelector('.slider').disabled=true;
  note.textContent='按播放键选择曲目 · LIST 查看播放队列';
 }
 if(browse)document.getElementById('channel-name').textContent=({tracks:'TRACK / 全部曲目',albums:'ALBUM / 专辑资料馆',playlist:'LIST / 播放顺序',scan:'INDEX / 扫描管理'})[page];
 if(page==='player'&&song){
  const title=document.querySelector('.track-name');title.textContent=title.title=song.title;
  document.querySelector('.track-artist').textContent=song.artist+' / '+song.album;
  document.querySelector('.small-digits').textContent=`TRACK ${String(playback.ids.indexOf(song.path)+1).padStart(2,'0')} / ${playback.ids.length}`;
  document.querySelector('.glass>.caption span').textContent=playback.staged?'RESUME':nativeMode?'WASAPI':window.AndroidMedia?'MEDIA3':'LOCAL';
  if(playback.staged)document.querySelector('.source-row span').textContent='按播放继续';
  note.textContent=song.missing?'文件缺失 · 按播放进入扫描管理':song.file?'临时音频 · 仅本次会话可用':playback.staged?'已定位曲目 · 按播放继续':'LIST / 播放队列与当前专辑';
 }
 if(page==='player'&&!song&&objectUrl)note.textContent='本地临时音频';
 if(playback.error&&page!=='ai')screen.prepend(textNode('p',playback.error,'queue-warning'));
}
