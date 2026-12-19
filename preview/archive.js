// Keep the five views independent: searching one shelf should not collapse another.
const shelfModes={album:'专辑',artist:'歌手',genre:'流派',decade:'年代',folder:'文件夹'};
const shelves=new Map(Object.keys(shelfModes).map(mode=>[mode,{query:'',limit:60,expanded:new Map()}]));
let shelfMode='album';
const songOrder=new Intl.Collator('zh-CN',{numeric:true,sensitivity:'base'});
const searchIndex=new WeakMap();
function canonicalText(value){return value.normalize('NFKC').toLowerCase().replaceAll('ü','v')}
function musicSearch(input){
 const terms=canonicalText(input.trim()).split(/\s+/).filter(Boolean);
 return song=>{
  if(!terms.length)return true;
  let entry=searchIndex.get(song);
  if(!entry){
   const text=canonicalText([song.title,song.artist,song.album,song.albumArtist,...(song.genres||[]),song.year||''].filter(Boolean).join(' '));
   searchIndex.set(song,entry={text});
  }
  return terms.every(term=>{
   if(entry.text.includes(term))return true;
   if(!/[a-z]/.test(term)||!window.pinyinPro)return false;
   if(!entry.spelling){
    const tokens=pinyinPro.pinyin(entry.text,{toneType:'none',type:'array',v:true});
    entry.spelling=tokens.join('')+' '+tokens.map(token=>token[0]).join('');
   }
   return entry.spelling.includes(term);
  });
 };
}
function songFolder(song){
 if(song.folder)return song.folder;
 if(song.uri)return '导入音频';
 const path=(song.sourceId||song.path).replaceAll('\\','/');
 return path.substring(0,path.lastIndexOf('/'))||'未知文件夹';
}
function libraryGroups(mode='album'){
 const groups=new Map();
 for(const song of diskLibrary.tracks){
  let names,subtitle='';
  switch(mode){
   case 'album':names=[song.album||'未知专辑'];subtitle=song.albumArtist||song.artist||'未知艺术家';break;
   case 'artist':names=[song.artist||'未知艺术家'];break;
   case 'genre':names=song.genres?.length?[...new Set(song.genres)]:['未知流派'];break;
   case 'decade':names=[song.year>0?Math.floor(song.year/10)*10+' 年代':'未知年代'];break;
   case 'folder':{
    const folder=songFolder(song);names=[folder.split('/').at(-1)];subtitle=folder.includes('/')?folder:'';break;
   }
  }
  for(const name of names){
   const key=JSON.stringify([name,subtitle,mode==='album'?song.cueKey:null]);
   if(!groups.has(key))groups.set(key,{key,name,subtitle,tracks:[]});
   groups.get(key).tracks.push(song);
  }
 }
 return [...groups.values()].sort((a,b)=>songOrder.compare(a.name,b.name)||songOrder.compare(a.subtitle,b.subtitle));
}

// Decode only covers about to scroll into view. Keep the artwork out of the catalog and AI context.
const coverCache=new Map(),coverJobs=[];
let activeCovers=0;
async function fetchCover(song){
 const id=song.sourceId||song.path,key=JSON.stringify([id,song.mtime,song.size]);
 if(!coverCache.has(key)){
  const image=window.musicLibrary.cover(id).catch(()=>null);
  coverCache.set(key,image);
  if(coverCache.size>96)coverCache.delete(coverCache.keys().next().value);
 }
 return coverCache.get(key);
}
async function loadCoverImage(node){
 for(const song of node.songs){
  if(!node.isConnected)return;
  const src=await fetchCover(song);
  if(src){node.src=src;return}
 }
}
function pumpCovers(){
 while(activeCovers<2&&coverJobs.length){
  const node=coverJobs.shift();if(!node.isConnected)continue;
  activeCovers++;
  loadCoverImage(node).finally(()=>{activeCovers--;pumpCovers()});
 }
}
const coverObserver=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries)if(isIntersecting){coverObserver.unobserve(target);coverJobs.push(target)}
 pumpCovers();
},{rootMargin:'120px'});
function recordCover(tracks){
 const frame=textNode('div','','record-cover');frame.ariaHidden='true';
 const image=new Image();image.alt='';image.decoding='async';image.onload=()=>frame.classList.add('has-art');
 if(window.musicLibrary?.cover){image.songs=tracks.slice(0,3);coverObserver.observe(image)}
 else if(window.AndroidMedia){
  const song=tracks.find(item=>/^mediastore:\d+$/.test(item.path));
  if(song){image.loading='lazy';image.src='/cover/'+song.path.slice(11)+'?v='+song.mtime}
 }
 frame.append(image);return frame;
}
function groupPanel(group,shelf){
 const {key,name,subtitle,tracks}=group;
 const panel=textNode('details','','disk-album frame shelf-group');
 const summary=textNode('summary',''),label=textNode('div','','shelf-label');
 const duration=tracks.every(song=>song.duration>0)?time(tracks.reduce((sum,song)=>sum+song.duration,0)):'';
 const cue=shelfMode==='album'&&tracks[0].cueKey;
 label.append(textNode('b',name),textNode('small',[cue?'CUE':'',subtitle,tracks.length+' 首',duration].filter(Boolean).join(' · ')));
 if(subtitle)label.title=subtitle;
 summary.append(recordCover(tracks),label);panel.append(summary);
 if(tracks.some(song=>song.path===playback.current))panel.classList.add('shelf-current');
 function expand(){
  if(!panel.open){shelf.expanded.delete(key);return}
  if(panel.dataset.loaded){shelf.expanded.set(key,panel.querySelectorAll('.record-row').length);return}
  panel.dataset.loaded='true';
  tracks.sort((a,b)=>songOrder.compare(a.album,b.album)||a.disc-b.disc||a.track-b.track||songOrder.compare(a.title,b.title));
  const ids=tracks.map(song=>song.path),controls=textNode('div','','record-tabs');
  controls.append(receiverKey('整组播放',()=>playListFrom({ids})),receiverKey('加入队尾',()=>{if(editQueue([...playback.ids,...ids]))openQueue()}),
   receiverKey('存为歌单',()=>playlistDialog({ids,name})));
  panel.append(controls);
  function appendRows(start,limit){
   const end=Math.min(limit,tracks.length);shelf.expanded.set(key,end);
   for(let i=start;i<end;i++)panel.append(trackRow(tracks[i],i,'group',ids));
   if(end<tracks.length){const more=receiverKey(`更多曲目 · 还剩 ${tracks.length-end} 首`,()=>{more.remove();appendRows(end,end+100)});panel.append(more)}
  }
  appendRows(0,shelf.expanded.get(key)||100);
 }
 panel.ontoggle=expand;
 if(shelf.expanded.has(key)){panel.open=true;expand()}
 return panel;
}
function renderDiskLibrary(){
 const shelf=shelves.get(shelfMode),groups=libraryGroups(shelfMode);
 const heading=textNode('div','','title orange'),count=textNode('small','','cyan');
 heading.append(textNode('span','MUSIC ARCHIVE / 资料馆'),count);
 const tabs=textNode('div','','record-tabs shelf-tabs');
 for(const [mode,label] of Object.entries(shelfModes))tabs.append(receiverKey(label,()=>{shelfMode=mode;render()},'按'+label+'浏览',shelfMode===mode));
 const search=document.createElement('input');search.type='search';search.className='search';search.value=shelf.query;
 search.placeholder=search.ariaLabel=`搜索${shelfModes[shelfMode]} / 曲名 / 拼音或首字母`;
 const list=textNode('div','','disk-albums');screen.append(heading,libraryActions(),tabs,search,list);
 function populate(){
  coverObserver.disconnect();list.replaceChildren();
  const query=canonicalText(shelf.query.trim()),matches=musicSearch(query);
  const visible=query?groups.filter(group=>canonicalText(group.name+' '+group.subtitle).includes(query)||group.tracks.some(matches)):groups;
  count.textContent=`${visible.length} 组 / ${diskLibrary.tracks.length} 首`;
  if(!visible.length)list.append(textNode('p',query?'没有匹配的分组。':'导入音乐或扫描文件夹后，即可在这里浏览。','eq-status'));
  function appendGroups(offset){
   for(const group of visible.slice(offset,shelf.limit))list.append(groupPanel(group,shelf));
   if(visible.length>shelf.limit){
    const more=receiverKey(`加载更多 · 还剩 ${visible.length-shelf.limit} 组`,()=>{more.remove();const start=shelf.limit;shelf.limit+=60;appendGroups(start)});list.append(more);
   }
  }
  appendGroups(0);
 }
 search.oninput=()=>{shelf.query=search.value;shelf.limit=60;populate()};populate();
}
