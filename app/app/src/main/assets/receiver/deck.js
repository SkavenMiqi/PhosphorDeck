// The faceplate is persistent. Re-rendering a library or DSP page never creates another player.
(()=>{
const view=document.getElementById('deck-view');
const root=document.getElementById('receiver-deck');
const find=s=>root.querySelector(s);
const unit=find('.bt-unit');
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
const bus=find('.bt-bus'),face=find('.bt-bus-face'),range=find('.bt-range');
const advice=find('#bt-advice'),busClock=find('.bt-bus time');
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
let lastTrack,func=false,clock=false,displayMode=0,bbe=0,trayPage=0;
let messageTimer,previousTick='',dragging=false;

function fit(){
  const scale=Math.min(innerWidth/view.offsetWidth,innerHeight/view.offsetHeight);
  if(!view.hidden&&scale>0)view.style.setProperty('--deck-scale',scale);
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
    tracks=song?.file?playback.ids.map(id=>songsById.get(id)).filter(Boolean):song?currentAlbumTracks():[];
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
function listAlbums(){
  choices.replaceChildren();
  const first=trayPage*6;
  find('.bt-trayhead small').textContent=albums.length+' DISC  ·  '+(trayPage+1)+' / '+Math.max(1,Math.ceil(albums.length/6));
  key('back').disabled=!trayPage;
  key('more').disabled=first+6>=albums.length;
  if(!albums.length)choices.append(textNode('div','碟仓为空，导入音乐或扫描文件夹后即可选碟。','deck-empty'));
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
function tray(open){
  trays.hidden=!open;
  unit.classList.toggle('bt-open',open);
  find('.bt-select-label').textContent=open?'收起专辑':'选择专辑';
  find('.bt-pair [data-a=open] span').textContent=open?'CLOSE':'OPEN';
  all('[data-a=open]').forEach(button=>{
    button.setAttribute('aria-expanded',String(open));
    latch(button,open);
  });
  if(open){
    trayPage=Math.floor(Math.max(0,albumIndex)/6);
    listAlbums();
    (choices.querySelector('.active')||choices.firstElementChild?.closest('button')||key('folder')).focus({preventScroll:true});
  }else find('.bt-door').focus({preventScroll:true});
}
function updateBus(){
  const [name,color]=outputs[range.valueAsNumber];
  bus.style.setProperty('--ink',color);
  range.setAttribute('aria-valuetext',name);
  find('.bt-mode-name').textContent=name;
  cells.forEach((cell,i)=>cell.classList.toggle('on',i<=range.valueAsNumber));
  lamps[0].classList.toggle('off',!navigator.onLine);
  lamps[1].classList.toggle('off',!window.musicAI);
  lamps[2].classList.toggle('off',!playing);
  if(!advice.hidden){
    const song=current();
    const hints=[
      song?('当前曲目为《'+song.title+'》。'):'按银色碟仓选择专辑或导入音乐。',
      song?('专辑为《'+song.album+'》，'+tracks.length+' 首。'):'已有 '+albums.length+' 张专辑。',
      '按左侧箭头调音量，长按右侧切歌键可以快进或快退。',
      '点击时间可切换读数。按底部 AI 打开音乐助手，FUNC 可切换数字键用途。'
    ];
    find('#bt-advice span').textContent='本地提示 · '+name;
    find('#bt-advice p').textContent=hints.slice(0,range.valueAsNumber+1).join('');
  }
}
function hint(open){
  advice.hidden=!open;
  latch(face,open);
  face.setAttribute('aria-expanded',String(open));
  updateBus();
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
  const active={1:shuffle,2:repeat,5:segmentA!==null,6:favoriteIds.has(playback.current),8:window.AndroidMedia?undefined:noiseEnabled&&!nativeMode,10:receiverSleepUntil>0};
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
    if(trays.hidden&&now-lastBands>(reduced.matches?300:60)){lastBands=now;drawBands(now)}
    const tick=[Math.floor(now/500),Math.floor(seconds*5),playbackDuration,playing,volume,muted,repeat,shuffle,receiverSleepUntil,segmentA,receiverTimeMode].join('|');
    if(tick!==previousTick){
      previousTick=tick;drawTime();
      if(key('play').ariaPressed!==String(playing))showLamps();
      if(key('mute').ariaPressed!==String(muted)||(!muted&&key('mute').textContent!=='VOL '+two(volume)))drawVolume();
      if(func&&(trackKeys[9].ariaPressed!==String(receiverSleepUntil>0)||trackKeys[4].ariaPressed!==String(segmentA!==null)))quickKeys();
    }
  }
  requestAnimationFrame(animateDeck);
}
function syncDeck(){
  const visible=page==='player';
  view.hidden=!visible;
  document.body.classList.toggle('deck-playing',visible);
  if(!visible){
    clearLamp();
    func=false;clock=false;
    if(!trays.hidden)tray(false);
    hint(false);
    view.querySelectorAll('button[aria-pressed=true]').forEach(button=>latch(button,false));
    return;
  }
  fit();refreshAlbum();quickKeys();showLamps();drawVolume();drawTime();showTitle();
  if(!trays.hidden)listAlbums();
}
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
    case 11:return openAI();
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
const actions={
  mode(){displayMode=(displayMode+1)%3;showTitle(['SPECTRUM','PEAK','BARS'][displayMode])},
  advice(){hint(advice.hidden)},
  'close-tip'(){hint(false);face.focus()},
  open(){tray(trays.hidden)},close(){tray(false)},
  async eject(){if(playing||playback.loading)await pauseReceiver();tray(true)},
  back(){trayPage--;listAlbums()},more(){trayPage++;listAlbums()},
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
  time(){clock=!clock;latch(key('time'),clock);drawTime()},
  play(){if(!trays.hidden)tray(false);return toggle()},
  prev(){return next(-1)},next(){return next(1)},
  repeat(){presetAction('RPT')},dim(){presetAction('DIM')},
  eq(){go('eq')},sur(){go('dsp')},
  bbe(){bbe=(bbe+1)%4;showLamps();showTitle('BBE · '+(bbe?'第 '+bbe+' 档':'关闭')+' · 灯效预览')},
  func(){func=!func;quickKeys();showTitle(func?'FUNC · 功能键':'TRACK · 曲目键')},
  track:pressSlot,
  range(){offset=offset+12>=tracks.length?0:offset+12;quickKeys()},
  albums(){go('albums')},tracks(){go('tracks')},queue:openQueue,
  output(){go('output')},info(){go('info')},ai:openAI
};
view.addEventListener('click',async event=>{
  const button=event.target.closest('button');
  if(!button||button.disabled)return;
  const name=button.dataset.a;
  if(name!=='advice'&&!advice.hidden)hint(false);
  clearLamp();
  try{await actions[name]?.(button)}catch(error){receiverNotice(error.message)}
});
document.addEventListener('pointerdown',event=>{
  if(!advice.hidden&&!bus.contains(event.target)&&!advice.contains(event.target))hint(false);
});
view.addEventListener('keydown',event=>{
  if(event.key==='Escape'){
    if(!advice.hidden){hint(false);face.focus()}
    else if(!trays.hidden)tray(false);
    else if(func){actions.func();key('func').focus()}
    event.preventDefault();
  }
  if(event.target.closest('.bt-read')&&['Enter',' '].includes(event.key)){event.preventDefault();selectTime()}
});
find('.bt-read').onclick=selectTime;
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
