// The faceplate is persistent. Re-rendering a library or DSP page never creates another player.
(()=>{
const view=document.getElementById('deck-view');
const root=document.getElementById('receiver-deck');
const find=s=>root.querySelector(s);
const unit=find('.bt-unit');
// The changer, chassis, key strip and transport remain mounted on every page.
// Keep the existing page renderer outside #receiver-deck's button styles.
const station=document.querySelector('main'),faceplate=find('.bt-body'),bank=find('.bt-bank');
view.append(station);
const viewport=document.createElement('div');
viewport.className='station-window';
screen.before(viewport);
viewport.append(screen);
const modes=document.createElement('div');
modes.className='station-modes';
for(const [id,caption,title] of [['eq','EQ','均衡器'],['dsp','DSP','音频处理'],['scan','SCAN','扫描管理']]){
  const button=document.createElement('button');
  button.dataset.page=id;button.textContent=caption;button.title=title;
  button.onclick=()=>go(id);
  modes.append(button);
}
viewport.after(modes);
const signature=document.createElement('div');
signature.className='station-signature';
signature.textContent='Black Titanium';
modes.after(signature);
const all=s=>[...root.querySelectorAll(s)];
const two=n=>String(n).padStart(2,'0');
const svgNS='http://www.w3.org/2000/svg';
const trays=find('#bt-albums');
const choices=find('.bt-list');
// The squared, extended lettering is drawn to the shape of the changer door.
const doorType={
  I:[4,'M2 2V20'],n:[17,'M1 20V7H13Q16 7 16 10V20'],
  '-':[11,'M1 13H10'],D:[20,'M1 2H14Q19 2 19 7V15Q19 20 14 20H1ZM1 3V19'],
  a:[17,'M2 7H13Q16 7 16 10V20H4Q1 20 1 17V16Q1 13 4 13H15'],
  s:[17,'M15 7H4Q1 7 1 10Q1 13.4 4 13.4H13Q16 13.4 16 16.6Q16 20 13 20H1'],
  h:[17,'M1 2V20M1 7H13Q16 7 16 10V20'],
  C:[19,'M18 2H6Q1 2 1 7V15Q1 20 6 20H18'],
  g:[17,'M16 7H4Q1 7 1 10V15Q1 18 4 18H16M16 7V21Q16 24 13 24H3'],
  e:[17,'M15 20H4Q1 20 1 17V10Q1 7 4 7H13Q16 7 16 10V13.5H1'],
  r:[11,'M1 20V10Q1 7 4 7H10'],' ':[6,'']
};
let pen=2;
const word=find('.bt-word');
for(const ch of word.getAttribute('aria-label')){
  const [width,d]=doorType[ch];
  if(d){
    const glyph=document.createElementNS(svgNS,'path');
    glyph.setAttribute('d',d);
    glyph.setAttribute('transform','translate('+pen+' 0)');
    word.append(glyph);
  }
  pen+=width+4.4;
}
word.setAttribute('viewBox','0 -1 '+Math.ceil(pen-2)+' 28');
const legends=[
  ['M.I.X.','随机播放'],['RPT','单曲循环'],['RPT ALL','专辑循环'],['SCAN','逐首试听'],
  ['A–B','区间循环'],['FAV','收藏'],['MTL','磁带模拟'],['B.C NR','降噪'],
  ['B.SKIP','跳过静音'],['SLEEP','睡眠定时'],['AI','AI 调音'],['A.MEMO','专辑记忆']
];
for(let n=1;n<=12;n++){
  const btn=document.createElement('button');
  btn.className=n<=6?'bt-aqua':'bt-metalkey';
  btn.dataset.a='track';
  btn.dataset.number=n;
  const print=document.createElement('span');
  print.textContent=legends[n-1][0];
  print.className='bt-legend';
  const num=document.createElement('b');
  num.textContent=n;
  btn.append(print,num);
  btn.setAttribute('aria-label','第 '+n+' 曲');
  find(n<=6?'#bt-one':'#bt-two').append(btn);
}
root.querySelectorAll('button').forEach(b=>{
  b.type='button';
  b.classList.add('cursor-interaction');
});
// Fourteen separate phosphor cells. The centre bar has two halves.
const paths=[
  'M3 1H27L23 5.6H7Z','M28.6 2L29 22L26.7 25L24.3 22V7Z',
  'M26.7 27L29 30L28.6 50L24.3 45V30Z','M3 51L7 46.4H23L27 51Z',
  'M1.4 50L1 30L3.3 27L5.7 30V45Z','M1.4 2L5.7 7V22L3.3 25L1 22Z',
  'M4.4 26L7.6 23.7H11.5L14.2 26L11.5 28.3H7.6Z',
  'M25.6 26L22.4 23.7H18.5L15.8 26L18.5 28.3H22.4Z',
  'M7 7.7L10 10.3L12.4 21.8L9.4 19Z','M15 6.5L17 9L16.4 21.8L15 24L13.6 21.8L13 9Z',
  'M23 7.7L20 10.3L17.6 21.8L20.6 19Z','M7 44.3L10 41.7L12.4 30.2L9.4 33Z',
  'M15 45.5L17 43L16.4 30.2L15 28L13.6 30.2L13 43Z','M23 44.3L20 41.7L17.6 30.2L20.6 33Z'
];
const codes=[63,6,91,79,102,109,125,7,127,111];
function renderDigits(node,text){
  if(node.dataset.value===text)return;
  node.dataset.value=text;
  if(!node.closest('[aria-hidden=true]'))node.setAttribute('aria-label',text.replaceAll('_',''));
  node.innerHTML=Array.from(text,d=>{
    if(d===':')return '<svg data-colon viewBox="0 0 6 52" aria-hidden="true"><path fill="#c6f9ff" d="M1 13H5V19H1ZM1 33H5V39H1Z"/></svg>';
    const segments=paths.map((path,i)=>{
      const lit=d==='-'?(i===6||i===7):i<8&&(codes[Number(d)]&(1<<Math.min(i,6)));
      return '<path class="bt-seg'+(lit?' on':'')+'" d="'+path+'"/>';
    });
    return '<svg viewBox="0 0 30 52" preserveAspectRatio="none" aria-hidden="true">'+segments.join('')+'</svg>';
  }).join('');
}
// Each fan segment joins corresponding points on two different curves.
function edge(t,outer){
  const pts=outer?[[5,92],[61,31],[176,6],[396,6]]:[[81,102],[61,71],[204,29],[358,26]];
  const u=1-t;
  return [0,1].map(i=>(u*u*u*pts[0][i]+3*u*u*t*pts[1][i]+3*u*t*t*pts[2][i]+t*t*t*pts[3][i]).toFixed(2)).join(' ');
}
for(let i=0;i<40;i++){
  const t=(i+.04)/40,end=(i+.96)/40;
  const cell=document.createElementNS(svgNS,'path');
  cell.setAttribute('d','M'+edge(t,true)+'L'+edge(end,true)+'L'+edge(end,false)+'L'+edge(t,false)+'Z');
  find('#bt-ribs').append(cell);
}
const ribs=all('#bt-ribs path');
for(let i=0;i<15;i++){
  const col=document.createElement('div');
  col.className='bt-col';
  col.append(document.createElement('i'));
  find('.bt-bands').append(col);
}
const columns=all('.bt-col');
const trackKeys=all('[data-a=track]');
const bus=find('.bt-bus'),range=find('.bt-range'),busClock=find('.bt-bus time');
const lamps=all('.bt-rails i'),cells=all('.bt-cells i');
const outputs=[['精简','#33ccff'],['适度','#20e06b'],['标准','#ff7925'],['详细','#c78cff']];
const prefKey='bt-alpine-output-mode';
let storedMode=2;
try{
  const value=localStorage.getItem(prefKey);
  if(value!==null&&outputs[Number(value)])storedMode=Number(value);
}catch{}

const key=name=>view.querySelector('[data-a="'+name+'"]');
const label=find('.bt-message'), text=document.createElement('span');
label.replaceChildren(text);
const progress=view.querySelector('.deck-progress');
const volumeArc=find('.bt-level');
const current=()=>songsById.get(playback.current);
let albumSource,albumCount,albums=[],albumIndex=-1,tracks=[],trackIndex=-1,offset=0;
let traySource=localStorage.getItem('bt-tray-source')==='cloud'?'cloud':'local',cloudPage=0,cloudSearchOpen=false;
let lastTrack,func=false,clock=false,displayMode=0,bbe=0,trayPage=0;
let messageTimer,previousTick='',dragging=false;

function fit(){
  const scale=Math.min(innerWidth/view.offsetWidth,innerHeight/view.offsetHeight);
  if(!view.hidden&&scale>0)view.style.setProperty('--deck-scale',scale);
  const top=unit.offsetTop+faceplate.offsetTop;
  station.style.top=top+'px';
  station.style.left=(unit.offsetLeft+faceplate.offsetLeft)+'px';
  station.style.width=faceplate.offsetWidth+'px';
  station.style.height=(bank.offsetTop+bank.offsetHeight-faceplate.offsetTop)+'px';
  station.style.setProperty('--bank-height',bank.offsetHeight+'px');
}
window.addEventListener('resize',fit);
new ResizeObserver(fit).observe(view);

function showTitle(message){
  clearTimeout(messageTimer);
  const song=current();
  const error=playback.error||nativeError;
  const title=song?[song.title,song.artist].filter(Boolean).join('  /  '):localName||'按碟仓选择专辑 · 导入音乐';
  text.textContent=message||error||(playback.loading?'正在读取…':title);
  label.title=text.textContent;
  label.classList.toggle('error',!message&&!!error);
  const excess=text.scrollWidth-label.clientWidth;
  label.classList.toggle('scrolling-title',excess>2);
  label.style.setProperty('--title-overflow',-excess+'px');
  label.style.setProperty('--title-duration',Math.max(8,excess/22+5)+'s');
  if(message)messageTimer=setTimeout(()=>showTitle(),1700);
}
function refreshAlbum(){
  const song=current();
  if(albumSource!==diskLibrary.tracks||albumCount!==diskLibrary.tracks.length){
    albumSource=diskLibrary.tracks;
    albumCount=albumSource.length;
    albums=libraryGroups();
    albumIndex=-1;
    lastTrack=null;
  }
  if(lastTrack!==playback.current){
    lastTrack=playback.current;
    albumIndex=song&&!song.file?albums.findIndex(a=>a.tracks.some(t=>t.path===song.path)):-1;
    tracks=song?.file||song?.cloud?playback.ids.map(id=>songsById.get(id)).filter(Boolean):song?currentAlbumTracks():[];
    trackIndex=tracks.findIndex(t=>t.path===playback.current);
    offset=Math.floor(Math.max(0,trackIndex)/12)*12;
  }else if(song?.file){
    tracks=playback.ids.map(id=>songsById.get(id)).filter(Boolean);
    trackIndex=tracks.findIndex(t=>t.path===playback.current);
    if(offset>=tracks.length)offset=0;
  }
  const disc=albumIndex<0?'--':two(albumIndex+1);
  const number=trackIndex<0?'--':two(trackIndex+1);
  renderDigits(find('.bt-disc-code'),disc);
  renderDigits(find('.bt-track-code'),number.padStart(3,'_'));
  renderDigits(find('.bt-ghost'),'_');
  find('.bt-disc b').textContent=disc;
  renderDigits(find('.bt-counter'),albumIndex<0?'_':String(albumIndex+1));
}
function syncTrayModeButtons(){
  const isCloud=traySource==='cloud';
  latch(key('tray-local'),!isCloud);
  latch(key('tray-cloud'),isCloud);
  key('folder').hidden=isCloud;
  key('scan').hidden=isCloud;
  key('cloud-up').hidden=!isCloud;
  key('cloud-star').hidden=!isCloud;
  key('cloud-search-toggle').hidden=!isCloud;
  key('cloud-play-folder').hidden=!isCloud;
  key('cloud-settings').hidden=!isCloud;
  const bar=find('.bt-cloudbar');
  if(bar&&!isCloud)bar.hidden=true;
}
function listCloudTray(){
  syncTrayModeButtons();
  choices.replaceChildren();
  const api=window.cloudTray;
  const st=api?.state;
  const readout=find('.bt-trayhead small');
  const bar=find('.bt-cloudbar');
  const bmHost=find('.bt-cloud-bookmarks');
  const searchForm=find('.bt-cloud-search-form');
  if(!window.musicCloud||!api||!st){
    readout.textContent='CLOUD UNAVAILABLE';
    if(bar)bar.hidden=true;
    key('back').disabled=key('more').disabled=key('cloud-up').disabled=key('cloud-star').disabled=key('cloud-search-toggle').disabled=key('cloud-play-folder').disabled=true;
    choices.append(textNode('div','当前预览环境未接入网盘服务。','deck-empty'));
    return;
  }
  if(!st.loadedConfig){
    readout.textContent='CONNECTING...';
    if(bar)bar.hidden=true;
    key('back').disabled=key('more').disabled=key('cloud-up').disabled=key('cloud-star').disabled=key('cloud-search-toggle').disabled=key('cloud-play-folder').disabled=true;
    choices.append(textNode('div','正在读取网盘配置…','deck-empty'));
    api.ensureConfig().then(()=>{
      if(!trays.hidden&&traySource==='cloud'){
        if(st.connected&&!st.folders.length&&!st.tracks.length&&!st.loading)api.loadDir(st.dir);
        else listCloudTray();
      }
    }).catch(()=>listCloudTray());
    return;
  }
  if(!st.connected){
    readout.textContent='未连接网盘';
    if(bar)bar.hidden=true;
    key('back').disabled=key('more').disabled=key('cloud-up').disabled=key('cloud-star').disabled=key('cloud-search-toggle').disabled=key('cloud-play-folder').disabled=true;
    const box=textNode('div','','deck-empty bt-cloud-setup-empty');
    box.append(textNode('div','尚未连接百度网盘 / WebDAV'));
    const goBtn=document.createElement('button');
    goBtn.type='button';goBtn.dataset.a='cloud-settings';goBtn.textContent='前往连接设置';
    box.append(goBtn);
    choices.append(box);
    return;
  }
  const dir=st.dir||'/';
  const parts=dir.split('/').filter(Boolean);
  const isSearch=st.searchResults!==null;
  const activeTracks=isSearch?st.searchResults:st.tracks;
  const starred=api.isBookmarked(dir);
  key('cloud-up').disabled=(!parts.length&&!isSearch)||st.loading;
  key('cloud-star').disabled=st.loading||isSearch;
  latch(key('cloud-star'),starred&&!isSearch);
  key('cloud-star').textContent=starred?'★ 已藏':'☆ 书签';
  key('cloud-search-toggle').disabled=st.loading;
  latch(key('cloud-search-toggle'),cloudSearchOpen||isSearch);
  key('cloud-play-folder').disabled=!activeTracks.length||st.loading;

  // Render inline bookmarks + optional search bar inside the VFD glass
  if(bar&&bmHost&&searchForm){
    bmHost.replaceChildren();
    for(const bm of st.bookmarks||[]){
      const pill=document.createElement('button');
      pill.type='button';pill.className='bt-bm-chip';
      pill.dataset.a='cloud-dir';pill.dataset.path=bm.path;
      pill.textContent='★ '+bm.name;pill.title=bm.path;
      latch(pill,bm.path===dir&&!isSearch);
      bmHost.append(pill);
    }
    searchForm.hidden=!cloudSearchOpen&&!isSearch;
    bmHost.hidden=!(st.bookmarks?.length)||!searchForm.hidden;
    bar.hidden=searchForm.hidden&&bmHost.hidden;
  }

  if(st.loading){
    readout.textContent=(isSearch||cloudSearchOpen?'搜索中…':dir+' · 读取中…');
    key('back').disabled=key('more').disabled=true;
    choices.append(textNode('div',isSearch||cloudSearchOpen?'正在全网盘检索音频…':'正在读取网盘目录…','deck-empty'));
    return;
  }
  if(st.error){
    readout.textContent='ERROR';
    key('back').disabled=key('more').disabled=true;
    choices.append(textNode('div',st.error,'deck-empty'));
    return;
  }
  const entries=isSearch
    ?activeTracks.map((t,i)=>({kind:'track',index:i,song:t}))
    :[
      ...st.folders.map(f=>({kind:'dir',name:f.name,path:f.path})),
      ...activeTracks.map((t,i)=>({kind:'track',index:i,song:t})),
    ];
  const pages=Math.max(1,Math.ceil(entries.length/6));
  if(cloudPage>=pages)cloudPage=pages-1;
  if(cloudPage<0)cloudPage=0;
  const first=cloudPage*6;
  const label=isSearch?`搜「${st.searchQuery}」`:(dir.length>20?'…'+dir.slice(-19):dir);
  readout.textContent=`${label}  ·  ${cloudPage+1}/${pages}`;
  readout.title=isSearch?'点击退出搜索回到根目录':`当前路径：${dir}（点击回到根目录）`;
  key('back').disabled=!cloudPage;
  key('more').disabled=first+6>=entries.length;
  if(!entries.length){
    choices.append(textNode('div',isSearch?'网盘中未找到匹配的音频文件。':'该目录暂无子文件夹或音频文件。','deck-empty'));
    return;
  }
  entries.slice(first,first+6).forEach(item=>{
    const button=document.createElement('button');
    button.type='button';
    if(item.kind==='dir'){
      button.className='bt-cloud-dir';
      button.dataset.a='cloud-dir';
      button.dataset.path=item.path;
      const name=textNode('span',item.name);
      name.append(textNode('small','文件夹 · 点击进入 ▸'));
      button.append(textNode('b','DIR'),name);
      button.title=item.path;
      momentary(button);
    }else{
      const song=item.song;
      button.className='bt-cloud-track';
      button.dataset.a='cloud-track';
      button.dataset.id=song.path;
      if(song.coverUrl){
        button.classList.add('has-cover');
        button.style.setProperty('--slot-cover',`url("${song.coverUrl.replace(/"/g,'\\"')}")`);
      }
      const name=textNode('span',song.title);
      const sub=[song.format,song.duration?time(song.duration):(song.size?api.fmtBytes(song.size):''),song.cached?'已缓存':''].filter(Boolean).join(' · ');
      name.append(textNode('small',sub||song.artist));
      button.append(textNode('b',two(item.index+1)),name);
      button.title=song.filename||song.title;
      latch(button,song.path===playback.current);
    }
    choices.append(button);
  });
}
function listAlbums(){
  if(traySource==='cloud'){listCloudTray();return}
  syncTrayModeButtons();
  choices.replaceChildren();
  const first=trayPage*6;
  const readout=find('.bt-trayhead small');
  readout.textContent=albums.length+' DISC  ·  '+(trayPage+1)+' / '+Math.max(1,Math.ceil(albums.length/6));
  readout.title='';
  key('back').disabled=!trayPage;
  key('more').disabled=first+6>=albums.length;
  if(!albums.length)choices.append(textNode('div','碟仓为空，导入音乐、扫描文件夹，或点上方「百度网盘」听云端歌库。','deck-empty'));
  albums.slice(first,first+6).forEach((album,i)=>{
    const button=document.createElement('button'),name=textNode('span',album.name);
    name.append(textNode('small',album.subtitle+' · '+album.tracks.length+' 首'));
    button.append(textNode('b',two(first+i+1)),name);
    button.title=album.name+' / '+album.subtitle;
    button.dataset.a='album';
    button.dataset.index=String(first+i);
    latch(button,first+i===albumIndex);
    choices.append(button);
  });
}
function setTraySource(source){
  traySource=source==='cloud'?'cloud':'local';
  try{localStorage.setItem('bt-tray-source',traySource)}catch{}
  if(traySource==='cloud'){
    cloudPage=0;
    const api=window.cloudTray;
    if(api?.state?.connected&&!api.state.folders.length&&!api.state.tracks.length&&!api.state.loading){
      api.loadDir(api.state.dir);
    }
  }
  listAlbums();
}
function tray(open){
  if(open&&page!=='player')go('player');
  trays.hidden=!open;
  unit.classList.toggle('bt-open',open);
  find('.bt-select-label').textContent=open?'收起碟仓':'选择专辑';
  find('.bt-pair [data-a=open] span').textContent=open?'CLOSE':'OPEN';
  all('[data-a=open]').forEach(button=>{
    button.setAttribute('aria-expanded',String(open));
    latch(button,open);
  });
  if(open){
    if(albums.length===0&&window.cloudTray?.state?.connected&&!localStorage.getItem('bt-tray-source')){
      traySource='cloud';
    }else if(albums.length>0&&!window.cloudTray?.state?.connected){
      traySource='local';
    }
    trayPage=Math.floor(Math.max(0,albumIndex)/6);
    if(traySource==='cloud'&&window.cloudTray?.state?.connected&&!window.cloudTray.state.folders.length&&!window.cloudTray.state.tracks.length&&!window.cloudTray.state.loading){
      window.cloudTray.loadDir(window.cloudTray.state.dir);
    }
    listAlbums();
    (choices.querySelector('.active')||choices.firstElementChild?.closest('button')||key('tray-local')).focus({preventScroll:true});
  }else find('.bt-door').focus({preventScroll:true});
}
window.onCloudTrayUpdate=function(){
  if(!trays.hidden&&traySource==='cloud')listCloudTray();
};
function updateBus(){
  const [name,color]=outputs[range.valueAsNumber];
  bus.style.setProperty('--ink',color);
  range.setAttribute('aria-valuetext',name);
  find('.bt-mode-name').textContent=name;
  cells.forEach((cell,i)=>cell.classList.toggle('on',i<=range.valueAsNumber));
  lamps[0].classList.toggle('off',!navigator.onLine);
  lamps[1].classList.toggle('off',!window.musicAI);
  lamps[2].classList.toggle('off',!playing);
}
range.value=storedMode;
range.oninput=updateBus;
range.onchange=()=>localStorage.setItem(prefKey,range.value);
key('scan').textContent=window.AndroidMedia?'扫描音乐':'添加文件夹';
function quickKeys(){
  unit.classList.toggle('bt-func',func);
  latch(key('func'),func);
  key('range').hidden=func||tracks.length<=12;
  key('range').textContent=(offset+1)+'–'+Math.min(offset+12,tracks.length);
  key('range').title='切换下组曲目，共 '+tracks.length+' 首';
  const active={1:shuffle,2:repeat,5:segmentA!==null,6:favoriteIds.has(playback.current),8:window.AndroidMedia?undefined:noiseEnabled&&!nativeMode,10:receiverSleepUntil>0,11:!!window.receiverPanel?.isOpen()};
  trackKeys.forEach((button,i)=>{
    const index=offset+i,song=tracks[index],n=i+1;
    button.querySelector('b').textContent=func?n:index+1;
    button.disabled=func?n===6&&!current():!song||song.missing;
    button.title=button.ariaLabel=func?legends[i][1]+([3,4,7,9,12].includes(n)?' · 灯效预览':''):song?'播放第 '+(index+1)+' 首 · '+song.title:'空曲目位';
    if(!func)latch(button,!!song&&index===trackIndex);
    else if(active[n]===undefined)momentary(button);
    else latch(button,active[n]);
  });
}
function showLamps(){
  const loaded=!!(current()||objectUrl||nativePath);
  const processing=!nativeMode&&(!!window.AndroidMedia||!!objectUrl);
  const eqOn=eqEnabled&&!nativeMode;
  const preset={flat:'FLAT',vocal:'VOCAL',rock:'ROCK',jazz:'JAZZ'}[selectedEqPreset];
  const tags=all('.bt-tags b');
  tags[0].classList.toggle('on',eqOn);
  tags[1].classList.remove('on');
  tags[2].classList.toggle('on',bbe>0);
  all('.bt-tags span').forEach(tag=>tag.classList.toggle('on',(eqOn&&tag.textContent===preset)||Number(tag.textContent)===bbe));
  find('.bt-loop').classList.toggle('on',repeat);
  find('[data-lamp="1"]').classList.toggle('lit',shuffle);
  find('[data-lamp="8"]').classList.toggle('lit',noiseEnabled&&processing);
  find('.bt-nr').classList.toggle('bt-dap-active',processing&&(eqOn||noiseEnabled));
  find('.bt-playlight').classList.toggle('on',loaded);
  unit.classList.toggle('bt-running',playing);
  find('.bt-playlight').textContent=playing?'▶ PLAY':'Ⅱ PAUSE';
  find('.bt-seek strong').classList.toggle('lit',(current()?.sampleRate||0)>48000);
  unit.classList.toggle('bt-dim',dimDisplay);
  latch(key('repeat'),repeat);
  latch(key('play'),playing);
  key('play').ariaLabel=playing?'暂停播放':'开始播放';
  latch(key('time'),clock);
  latch(key('dim'),dimDisplay);
  latch(key('bbe'),bbe>0);
  key('bbe').ariaLabel='BBE 灯效预览 '+(bbe||'关闭');
  updateBus();
}
function drawVolume(){
  ribs.forEach((rib,i)=>rib.classList.toggle('on',!muted&&i<volume));
  volumeArc.setAttribute('aria-label','音量 '+volume+' / 40');
  key('mute').textContent=muted?'MUTE':'VOL '+two(volume);
  latch(key('mute'),muted);
}
function drawTime(){
  const date=new Date();
  const stamp=date.toTimeString().slice(0,8);
  if(busClock.textContent!==stamp)busClock.textContent=stamp;
  if(!dragging){
    progress.disabled=!playbackDuration;
    progress.max=playbackDuration||1;
    progress.value=seconds;
  }
  const position=dragging?Number(progress.value):seconds;
  progress.style.setProperty('--played',(playbackDuration?Math.min(100,position/playbackDuration*100):0)+'%');
  view.querySelector('.deck-position').textContent=time(position);
  view.querySelector('.deck-duration').textContent=playbackDuration?time(playbackDuration):'--:--';
  if(page!=='player')return;
  const reading=receiverTime();
  renderDigits(find('.bt-digits'),clock?stamp.slice(0,5):dragging?time(position):reading.text);
  find('.bt-read span').textContent=clock?'CLOCK':!current()&&!objectUrl&&!nativePath?'DEMO':({elapsed:'TIME',remaining:'LEFT',total:'TOTAL',album:'DISC'})[receiverTimeMode];
}

const idle=[3,5,6,12,11,7,4,4,8,6,3,5,10,7,4];
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const tails=columns.map(()=>({level:0,until:0}));
function drawBands(now){
  const standby=!playback.current&&!localName&&!objectUrl&&!nativePath;
  const signal=playing&&!nativeMode&&!muted&&volume>0;
  const t=reduced.matches?0:now/1000;
  columns.forEach((col,i)=>{
    let level=0;
    if(standby)level=Math.round(idle[i]*(.86+.24*Math.cos(t*2.3)+.24*Math.sin(t*3+i*1.45)));
    else if(signal)level=Math.round(levels[Math.round(i*23/14)]*23/26);
    level=Math.max(0,Math.min(23,level));
    const tail=tails[i];
    if(!standby&&!signal)tail.level=0;
    else if(level>=tail.level){tail.level=level;tail.until=now+210}
    else if(now>tail.until){tail.level--;tail.until=now+72}
    col.style.setProperty('--level',(displayMode===1?0:level*100/24)+'%');
    col.style.setProperty('--peak',((tail.level&&displayMode!==2?Math.min(23,tail.level+1):-2)*100/24)+'%');
  });
}
let lastBands=0;
function animateDeck(now){
  if(!view.hidden&&!document.hidden){
    if(page==='player'&&trays.hidden&&now-lastBands>(reduced.matches?300:60)){lastBands=now;drawBands(now)}
    const tick=[Math.floor(now/500),Math.floor(seconds*5),playbackDuration,playing,volume,muted,repeat,shuffle,receiverSleepUntil,segmentA,receiverTimeMode].join('|');
    if(tick!==previousTick){
      previousTick=tick;drawTime();
      if(page==='player'&&key('play').ariaPressed!==String(playing))showLamps();
      else if(page!=='player')updateBus();
      if(key('mute').ariaPressed!==String(muted)||(!muted&&key('mute').textContent!=='VOL '+two(volume)))drawVolume();
      if(func&&(trackKeys[9].ariaPressed!==String(receiverSleepUntil>0)||trackKeys[4].ariaPressed!==String(segmentA!==null)))quickKeys();
    }
  }
  requestAnimationFrame(animateDeck);
}
function syncDeck(){
  const visible=page==='player';
  view.hidden=false;
  station.hidden=visible;
  faceplate.inert=bank.inert=!visible;
  document.body.classList.toggle('deck-playing',visible);
  for(const button of [...modes.children,...view.querySelectorAll('.deck-dock [data-a]')]){
    const target=button.dataset.page||button.dataset.a;
    if(['range','mute','ai'].includes(target))continue;
    const selected=page===target||(target==='albums'&&page==='album')||(target==='queue'&&page==='playlist');
    latch(button,selected);
    if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
  }
  if(!visible){
    clearLamp();
    func=false;clock=false;
    if(!trays.hidden)tray(false);
    unit.querySelectorAll('.bt-body button[aria-pressed=true],.bt-bank button[aria-pressed=true]').forEach(button=>latch(button,false));
    key('range').hidden=true;
    fit();updateBus();drawVolume();drawTime();
    return;
  }
  fit();refreshAlbum();quickKeys();showLamps();drawVolume();drawTime();showTitle();
  if(!trays.hidden)listAlbums();
}
window.syncReceiverDeck=syncDeck;
function go(destination){page=destination;render()}
function presetAction(name){
  const button=[...document.querySelectorAll('.preset .key')].find(btn=>btn.querySelector('.cap-primary')?.textContent===name);
  button?.click();
}
let lampTimer;
function clearLamp(){
  clearTimeout(lampTimer);
  all('.bt-test').forEach(el=>el.classList.remove('bt-test'));
}
function pressSlot(button){
  const n=Number(button.dataset.number);
  if(!func){
    const song=tracks[offset+n-1];
    if(!song)return;
    if(!trays.hidden)tray(false);
    return playback.ids.includes(song.path)?startQueued(song.path):playDisk(song);
  }
  switch(n){
    case 1:return presetAction('RDM');
    case 2:return presetAction('RPT');
    case 5:return cycleSegment();
    case 6:return favoriteSong(playback.current);
    case 8:
      if(window.AndroidMedia||nativeMode||!objectUrl)return go('dsp');
      return toggleNoise();
    case 10:return openReceiverSleep();
    case 11:return window.receiverPanel.toggle();
    default:
      button.classList.add('bt-test');
      find('[data-lamp="'+n+'"]')?.classList.add('bt-test');
      lampTimer=setTimeout(clearLamp,1300);
      showTitle(legends[n-1][1]+' · 仅灯效预览');
  }
}
function adjust(amount){
  setVolume(Math.round(volume+amount));
  drawVolume();
}
function selectTime(){
  clock=false;latch(key('time'),false);cycleReceiverTime();drawTime();
}
const deckControls=window.deckControls=Object.freeze({
  getBbe:()=>bbe,getClock:()=>clock,getSpectrum:()=>displayMode,
  setBbe(level){
    if(!Number.isInteger(level)||level<0||level>3)throw new Error('BBE 档位无效');
    bbe=level;
    window.applyBbeAudio?.(bbe);
    if(page==='player')showLamps();
    showTitle('BBE · '+(bbe?'第 '+bbe+' 档 · 真实音频处理':'关闭（直通）'));
  },
  setClock(enabled){clock=!!enabled;latch(key('time'),page==='player'&&clock);drawTime()},
  setSpectrum(mode){
    if(![0,1,2].includes(mode))throw new Error('频谱模式无效');
    displayMode=mode;showTitle(['SPECTRUM','PEAK','BARS'][displayMode]);
  }
});
const actions={
  mode(){deckControls.setSpectrum((displayMode+1)%3)},
  advice(){window.receiverPanel.toggle()},
  open(){tray(trays.hidden)},close(){tray(false)},
  async eject(){if(playing||playback.loading)await pauseReceiver();tray(true)},
  back(){if(traySource==='cloud'){cloudPage--;listCloudTray()}else{trayPage--;listAlbums()}},
  more(){if(traySource==='cloud'){cloudPage++;listCloudTray()}else{trayPage++;listAlbums()}},
  'tray-local'(){setTraySource('local')},
  'tray-cloud'(){setTraySource('cloud')},
  'cloud-dir'(button){cloudPage=0;cloudSearchOpen=false;return window.cloudTray?.loadDir(button.dataset.path)},
  'cloud-track'(button){
    const api=window.cloudTray;if(!api)return;
    const list=api.state.searchResults!==null?api.state.searchResults:api.state.tracks;
    const song=list.find(t=>t.path===button.dataset.id);if(!song)return;
    tray(false);
    return api.playTrack(song,list);
  },
  'cloud-up'(){
    const st=window.cloudTray?.state;if(!st)return;
    if(st.searchResults!==null){cloudSearchOpen=false;cloudPage=0;window.cloudTray.clearSearch();return}
    const parts=(st.dir||'/').split('/').filter(Boolean);
    cloudPage=0;
    return window.cloudTray.loadDir('/'+parts.slice(0,-1).join('/')||'/');
  },
  'cloud-star'(){const st=window.cloudTray?.state;if(st)window.cloudTray.toggleBookmark(st.dir)},
  'cloud-search-toggle'(){
    cloudSearchOpen=!cloudSearchOpen;
    if(!cloudSearchOpen&&window.cloudTray?.state?.searchResults!==null)window.cloudTray.clearSearch();
    else listCloudTray();
    if(cloudSearchOpen)setTimeout(()=>find('.bt-cloud-search-input')?.focus(),30);
  },
  'cloud-search-clear'(){
    cloudSearchOpen=false;
    const inp=find('.bt-cloud-search-input');if(inp)inp.value='';
    window.cloudTray?.clearSearch();
  },
  'cloud-play-folder'(){
    const api=window.cloudTray;
    const list=api?.state?.searchResults!==null?api?.state?.searchResults:api?.state?.tracks;
    if(!list?.length)return;
    tray(false);
    return api.playFolder(list);
  },
  'cloud-settings'(){tray(false);window.cloudTray?.openSettings()},
  album(button){
    const album=albums[Number(button.dataset.index)];
    tray(false);
    if(!album)return;
    const sorted=[...album.tracks].sort((a,b)=>a.disc-b.disc||a.track-b.track||songOrder.compare(a.title,b.title));
    playListFrom({ids:sorted.map(song=>song.path)});
  },
  folder(){tray(false);if(window.AndroidMedia)AndroidMedia.importAudio();else queueInput.click()},
  scan(){tray(false);return startScan(window.AndroidMedia?'incremental':'folder')},
  louder(){adjust(1)},softer(){adjust(-1)},
  mute(){toggleReceiverMute();drawVolume()},
  time(){deckControls.setClock(!clock)},
  play(){if(!trays.hidden)tray(false);return toggle()},
  prev(){return next(-1)},next(){return next(1)},
  repeat(){presetAction('RPT')},dim(){presetAction('DIM')},
  eq(){go('eq')},sur(){go('dsp')},
  bbe(){deckControls.setBbe((bbe+1)%4)},
  func(){func=!func;quickKeys();showTitle(func?'FUNC · 功能键':'TRACK · 曲目键')},
  track:pressSlot,
  range(){offset=offset+12>=tracks.length?0:offset+12;quickKeys()},
  albums(){go('albums')},tracks(){go('tracks')},queue:openQueue,
  cloud(){
    if(page!=='player'&&window.openCloud)return window.openCloud();
    if(window.cloudTray?.state?.connected){
      traySource='cloud';try{localStorage.setItem('bt-tray-source','cloud')}catch{}
      tray(true);
    }else if(typeof openCloud==='function')openCloud();
    else go('cloud');
  },
  output(){go('output')},info(){go('info')},ai(){window.receiverPanel.toggle()}
};
view.addEventListener('click',async event=>{
  if(station.contains(event.target))return;
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  const name=button.dataset.a;
  clearLamp();
  try{await actions[name]?.(button)}catch(error){receiverNotice(error.message)}
});
view.addEventListener('keydown',event=>{
  if(station.contains(event.target))return;
  if(event.key==='Escape'){
    if(!trays.hidden)tray(false);
    else if(func){actions.func();key('func').focus()}
    event.preventDefault();
  }
  if(event.target.closest('.bt-read')&&['Enter',' '].includes(event.key)){event.preventDefault();selectTime()}
});
find('.bt-read').onclick=selectTime;
find('.bt-trayhead small').onclick=()=>{
  const st=window.cloudTray?.state;
  if(traySource==='cloud'&&st?.connected){
    cloudPage=0;cloudSearchOpen=false;
    const home=st.config?.mode==='webdav'?(st.config.webdavRoot||'/'):(st.config?.baiduRoot||'/Music');
    window.cloudTray.loadDir(home);
  }
};
const traySearchForm=find('.bt-cloud-search-form');
if(traySearchForm){
  traySearchForm.onsubmit=event=>{
    event.preventDefault();
    const q=find('.bt-cloud-search-input')?.value||'';
    cloudPage=0;
    window.cloudTray?.search(q);
  };
}
if(typeof getBbeLevel==='function'){bbe=getBbeLevel()}
for(const target of [volumeArc,key('mute'),key('louder'),key('softer')]){
  target.addEventListener('wheel',event=>{event.preventDefault();adjust(-Math.sign(event.deltaY))},{passive:false});
}
function arcVolume(event){
  const rect=volumeArc.getBoundingClientRect();
  const target=Math.round(40*Math.max(0,Math.min(1,(event.clientX-rect.left)/rect.width)));
  if(target!==volume)adjust(target-volume);
}
volumeArc.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  volumeArc.setPointerCapture(event.pointerId);arcVolume(event);
});
volumeArc.addEventListener('pointermove',event=>{if(volumeArc.hasPointerCapture(event.pointerId))arcVolume(event)});
progress.oninput=()=>{dragging=true;drawTime()};
progress.onchange=()=>{dragging=false;seek(Number(progress.value))};
progress.onpointercancel=()=>{dragging=false;drawTime()};
progress.onblur=()=>{dragging=false};
all('.bt-tags .bt-fine')[0].textContent='VOCAL';
all('.bt-tags .bt-fine')[1].textContent='JAZZ';
all('[data-a=eq],[data-a=sur]').forEach(momentary);
view.querySelectorAll('button').forEach(button=>{
  if(button.hasAttribute('aria-pressed'))latch(button,button.ariaPressed==='true');
  else momentary(button);
});
const renderPageWithControls=render;
render=function(){
  document.body.classList.toggle('deck-playing',page==='player');
  renderPageWithControls();
  syncDeck();
};
syncDeck();
requestAnimationFrame(animateDeck);
})();
