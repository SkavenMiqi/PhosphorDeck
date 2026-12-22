let dimDisplay=localStorage.getItem('bt-dim-display')==='true';
let segmentA=null,segmentB=null,segmentTrack='',segmentBusy=false;
function currentTrackIdentity(){return diskLibrary.tracks[diskIndex]?.path||nativePath||localName||''}
function segmentStatus(){return segmentB!==null?'A '+time(segmentA)+' — B '+time(segmentB):segmentA!==null?'A '+time(segmentA)+' / 等待 B 点':'未设置区间'}
async function clearSegment(){
 if(window.AndroidMedia?.setSegmentLoop){const response=JSON.parse(AndroidMedia.setSegmentLoop(-1,-1));if(response.error)throw new Error(response.error)}
 segmentA=null;segmentB=null;segmentTrack='';
}
async function cycleSegment(){
 try{
  const identity=currentTrackIdentity();
  if(!identity||(!objectUrl&&!nativePath&&!window.AndroidMedia))throw new Error('请先播放本地音乐');
  if(segmentB!==null){await clearSegment();render();return}
  if(segmentA===null){segmentA=seconds;segmentTrack=identity;render();return}
  if(seconds-segmentA<.5)throw new Error('B 点需晚于 A 点至少半秒');
  if(window.AndroidMedia?.setSegmentLoop){const response=JSON.parse(AndroidMedia.setSegmentLoop(segmentA,seconds));if(response.error)throw new Error(response.error)}
  segmentB=seconds;render();
 }catch(error){talkDialog('A/B 区间循环',dialog=>dialog.append(textNode('p',error.message)))}
}
function signalInfo(){
 const song=songsById.get(playback?.current)||diskLibrary.tracks[diskIndex];
 const spec=window.phoneAudioSpec;
 const rate=spec?.sampleRate||song?.sampleRate||0;
 const bits=spec?.bitsPerSample||song?.bitsPerSample||0;
 const bitrate=spec?.bitrate||song?.bitrate||0;
 const codec=spec?.codec||song?.format||'';
 const bbe=typeof getBbeLevel==='function'?getBbeLevel():0;
 const values=[
  ['当前曲目',song?.title||localName||'未选择'],
  ['艺术家',song?.artist||'未知'],
  ['专辑 / 目录',song?.album||song?.folder||'未知'],
  ['编码格式',codec||'未知'],
  ['源采样率 / 位深',rate||bits?[bits?bits+'-bit':'',rate?(rate/1000).toFixed(rate%1000?1:0)+' kHz':''].filter(Boolean).join(' / '):'未读取'],
  ['源码率',bitrate?Math.round(bitrate/1000)+' kbps':'未读取'],
  ['播放路径',window.AndroidMedia?(song?.cloud?'网盘代理 → Android Media3':'Android Media3 / 系统 PCM'):nativeMode?'mpv / WASAPI':(song?.cloud?'网盘代理 → Web Audio':'Web Audio / 系统输出')],
  ['EQ / BBE',(eqEnabled?'开启 / 前级 '+eqPreamp.toFixed(1)+' dB':'旁路')+' · BBE '+(bbe?'第 '+bbe+' 档':'关')],
  ['区间循环',segmentStatus()]
 ];
 if(!window.AndroidMedia){values.push(['软件输出',nativeMode?nativeSummary():(audioContext?.sampleRate||'未建立')+' Hz']);}
 return values;
}
const beforeToolsRender=render;
render=function(){
 beforeToolsRender();
 document.documentElement.classList.toggle('display-dim',dimDisplay);
 if(page==='info'){
  screen.replaceChildren();const panel=document.createElement('section');panel.className='eq-panel';panel.append(textNode('div','INFO / 信号信息','eq-head'));
  const list=document.createElement('dl');list.className='signal-list';signalInfo().forEach(([label,value])=>list.append(textNode('dt',label),textNode('dd',String(value))));panel.append(list);
  if(window.AndroidMedia){const status=document.createElement('p');status.className='eq-status';try{const data=JSON.parse(AndroidMedia.spectrum());status.textContent=`原生 PCM：${data.srcInput||data.sampleRate||'—'} Hz → ${data.processingRate||data.sampleRate||'—'} Hz 内部处理 → ${data.srcOutput||data.sampleRate||'—'} Hz 软件输出。不是 DAC 采样率读回。`}catch{status.textContent='未读取原生音频参数'}panel.append(status)}
  panel.append(textNode('p','没有提供的参数显示未知，不根据装饰标识猜测位深或直通状态。','eq-status'));screen.append(panel);
  document.getElementById('channel-name').textContent='INFO / 信号信息';
 }
 const side=document.querySelector('.preset');
 if(side){
  function tool(primary,legend,callback){const key=makeKey('',callback);key.append(textNode('span',primary,'cap-primary'),textNode('span',legend,'cap-legend'));return key}
  const ab=tool('A/B','LOOP',cycleSegment);ab.title=segmentStatus();ab.dataset.latchState=String(segmentA!==null);
  const info=tool('INFO','SIGNAL',()=>{page='info';render()});
  const dim=tool('DIM','DISPLAY',()=>{dimDisplay=!dimDisplay;localStorage.setItem('bt-dim-display',String(dimDisplay));render()});dim.dataset.latchState=String(dimDisplay);
  const children=[...side.children];side.replaceChildren(...children.slice(0,4),ab,...children.slice(4,6),info,...children.slice(6),dim);
  side.classList.add('full-function-bank');
  const source=document.querySelector('.source-row');if(source&&segmentA!==null){source.lastElementChild.textContent=segmentStatus()}
  const duration=activeClip?.duration||(window.AndroidMedia||(!objectUrl&&localName&&!nativePath)?playbackDuration:nativeMode?nativeState?.duration:objectUrl?audio.duration:0);
  syncTransport(seconds,duration);
 }
 updateBottomNavigation();syncAllButtons();
};
setInterval(async()=>{
 if(segmentA===null||segmentBusy)return;
 if(segmentTrack!==currentTrackIdentity()){try{await clearSegment()}catch{}if(page==='player')render();return}
 if(window.AndroidMedia||segmentB===null||!playing)return;
 const position=nativeMode?seconds:trackTime(audio.currentTime);
 if(position>=segmentB){segmentBusy=true;try{await seek(segmentA)}finally{segmentBusy=false}}
},40);
render();
