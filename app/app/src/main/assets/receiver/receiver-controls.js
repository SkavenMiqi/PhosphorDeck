const receiverTimeModes=[['elapsed','已播时间','ELAPSED'],['remaining','剩余时间','REMAIN'],['total','总时长','TOTAL'],['album','专辑剩余','DISC REMAIN']];
let receiverTimeMode=localStorage.getItem('bt-time-mode')||'elapsed',receiverSleepUntil=0,receiverSleepBusy=false;
if(!receiverTimeModes.some(([key])=>key===receiverTimeMode))receiverTimeMode='elapsed';
function receiverTime(){
 const [,label,code]=receiverTimeModes.find(([key])=>key===receiverTimeMode);
 let value=seconds;
 if(receiverTimeMode==='remaining'||receiverTimeMode==='total')value=playbackDuration>0?(receiverTimeMode==='remaining'?Math.max(0,playbackDuration-seconds):playbackDuration):null;
 if(receiverTimeMode==='album'){
  const songs=currentAlbumTracks(),index=songs.findIndex(song=>song.path===diskLibrary.tracks[diskIndex]?.path);
  const tail=songs.slice(index);
  value=index>=0&&tail.every(song=>Number.isFinite(song.duration)&&song.duration>0)?Math.max(0,tail.reduce((sum,song)=>sum+song.duration,0)-seconds):null;
 }
 return {value,label,code,text:value===null?'--:--':time(value)};
}
function cycleReceiverTime(){
 receiverTimeMode=receiverTimeModes[(receiverTimeModes.findIndex(([key])=>key===receiverTimeMode)+1)%receiverTimeModes.length][0];
 localStorage.setItem('bt-time-mode',receiverTimeMode);drawSegmentTime();receiverNotice(receiverTime().label);
}
let receiverNoticeTimer;
function receiverNotice(message){
 let notice=document.querySelector('.receiver-notice');
 if(!notice){notice=textNode('div','','receiver-notice');notice.setAttribute('role','status');document.body.append(notice)}
 notice.textContent=message;notice.hidden=false;clearTimeout(receiverNoticeTimer);
 receiverNoticeTimer=setTimeout(()=>{notice.hidden=true},1800);
}
function syncReceiverMute(){
 const key=document.querySelector('.knob');
 if(key){key.dataset.latchState=String(muted);latch(key,muted);key.title=key.ariaLabel=muted?'已静音，按下恢复音量 '+volume+' / 40':'音量 '+volume+' / 40，按下静音，拖动或滚轮调整';}
 const label=document.querySelector('.vol-label');if(label)label.classList.toggle('is-muted',muted);
 document.querySelectorAll('.receiver-mute').forEach(key=>{key.dataset.latchState=String(muted);latch(key,muted)});
}
function toggleReceiverMute(){
 muted=!muted;setVolume(volume);saveReceiverSettings();syncReceiverMute();receiverNotice(muted?'已静音':'音量已恢复 · '+volume+' / 40');
}
async function pauseReceiver(){
 if(playback.loading){
  playback.revision++;webLoad++;nativeRevision++;playback.loading=false;nativePending=false;
 }
 if(window.AndroidMedia)phoneResultOrThrow(AndroidMedia.control('pause',0));
 else if(nativeMode&&nativePath)await window.nativeAudio.control('pause',true);
 audio.pause();playing=false;saveSession();render();
}
function syncReceiverSleep(state){
 if(!Number.isFinite(state?.sleepUntil))return;
 const before=receiverSleepUntil;receiverSleepUntil=Math.max(0,state.sleepUntil);
 if(!!before!==!!receiverSleepUntil)syncReceiverSleepDisplay();
}
function syncReceiverSleepDisplay(){
 const remaining=Math.max(0,Math.ceil((receiverSleepUntil-Date.now())/1000));
 document.querySelectorAll('.receiver-sleep').forEach(key=>{
  key.dataset.latchState=String(receiverSleepUntil>0);latch(key,receiverSleepUntil>0);
  key.querySelector('.cap-legend').textContent=receiverSleepUntil?time(remaining):'定时';
  key.title=key.ariaLabel=receiverSleepUntil?'睡眠定时剩余 '+time(remaining)+'，按下修改或取消':'设置睡眠定时';
 });
 const status=document.getElementById('receiver-sleep-status');if(status)status.textContent=receiverSleepUntil?'剩余 '+time(remaining)+'，到时暂停并保留播放位置。':'尚未设置睡眠定时。';
}
async function setReceiverSleep(minutes){
 if(!Number.isFinite(minutes)||minutes<0||minutes>240)throw new Error('请输入 1 至 240 分钟，或取消定时');
 const milliseconds=Math.round(minutes*60000);
 if(window.AndroidMedia?.setSleep)syncReceiverSleep(phoneResultOrThrow(AndroidMedia.setSleep(milliseconds)));
 else if(window.musicReceiver?.setSleep)syncReceiverSleep(await window.musicReceiver.setSleep(milliseconds));
 else receiverSleepUntil=milliseconds?Date.now()+milliseconds:0;
 syncReceiverSleepDisplay();
}
function openReceiverSleep(){
 talkDialog('睡眠定时',dialog=>{
  const status=textNode('p','','eq-status');status.id='receiver-sleep-status';dialog.append(status);
  const actions=textNode('div','','record-tabs');
  async function apply(minutes){
   try{await setReceiverSleep(minutes);closeTalkModal();receiverNotice(minutes?'将在 '+minutes+' 分钟后暂停':'已取消睡眠定时')}
   catch(error){status.textContent=error.message}
  }
  for(const minutes of [15,30,60,90])actions.append(receiverKey(minutes+' 分钟',()=>apply(minutes)));
  dialog.append(actions);
  const label=textNode('label','自定分钟数','receiver-sleep-input'),input=document.createElement('input');
  input.type='number';input.min='1';input.max='240';input.step='1';input.value='45';input.ariaLabel='睡眠定时分钟数';label.append(input);dialog.append(label);
  const custom=receiverKey('开始定时',()=>{
   if(input.checkValidity()&&input.value!=='')return apply(Number(input.value));
   input.reportValidity();status.textContent='请输入 1 至 240 的整数分钟数。';
  });
  const cancel=receiverKey('取消定时',()=>apply(0));cancel.disabled=!receiverSleepUntil;
  dialog.append(custom,cancel);syncReceiverSleepDisplay();
 });
}
async function receiverSleepTick(){
 syncReceiverSleepDisplay();
 if(window.AndroidMedia||window.musicReceiver||!receiverSleepUntil||Date.now()<receiverSleepUntil||receiverSleepBusy)return;
 receiverSleepBusy=true;receiverSleepUntil=0;
 try{await pauseReceiver();receiverNotice('睡眠定时结束 · 已暂停')}
 finally{receiverSleepBusy=false;syncReceiverSleepDisplay()}
}
window.musicReceiver?.onSleepExpired(async()=>{
 receiverSleepUntil=0;await pauseReceiver();receiverNotice('睡眠定时结束 · 已暂停');
});
window.musicReceiver?.status().then(syncReceiverSleep).catch(error=>receiverNotice(error.message));
setInterval(receiverSleepTick,1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)receiverSleepTick()});

// A captured pointer/key belongs to one gesture. Its long press consumes the later click.
let receiverHold=null;
const consumedReceiverClicks=new WeakMap();
function finishReceiverHold(cancelled=false){
 const hold=receiverHold;if(!hold)return;
 clearTimeout(hold.timer);receiverHold=null;hold.key?.classList.remove('receiver-held');
 if(hold.key&&(hold.long||cancelled))consumedReceiverClicks.set(hold.key,performance.now()+900);
 if(hold.long&&!cancelled)receiverNotice((hold.direction>0?'快进至 ':'快退至 ')+time(seconds));
}
function beginReceiverHold(key,direction,identity){
 finishReceiverHold(true);
 if(key){consumedReceiverClicks.delete(key);key.classList.add('receiver-held')}
 const hold={key,direction,identity,track:playback.current,long:false,busy:false,started:performance.now()};receiverHold=hold;
 async function step(){
  if(receiverHold!==hold)return;
  hold.long=true;key?.classList.add('receiver-held');
  if(!playback.current||playback.current!==hold.track||!playbackDuration||playback.loading){finishReceiverHold(true);return}
  try{
   if(!hold.busy){hold.busy=true;await seek(Math.max(0,Math.min(playbackDuration-.02,seconds+direction*(performance.now()-hold.started>3000?5:2))))}
  }catch(error){receiverNotice(error.message);finishReceiverHold(true)}
  finally{hold.busy=false;if(receiverHold===hold)hold.timer=setTimeout(step,180)}
 }
 hold.timer=setTimeout(step,450);
}
document.addEventListener('pointerdown',event=>{
 const key=event.target.closest('[data-receiver-seek]');
 if(!key||key.disabled||event.button!==0||event.isPrimary===false)return;
 beginReceiverHold(key,Number(key.dataset.receiverSeek),event.pointerId);key.setPointerCapture(event.pointerId);
},true);
document.addEventListener('pointerup',event=>{
 const hold=receiverHold;if(hold?.identity!==event.pointerId)return;
 const hit=document.elementFromPoint(event.clientX,event.clientY);
 finishReceiverHold(!hit||!hold.key.contains(hit));
},true);
document.addEventListener('pointercancel',event=>{if(receiverHold?.identity===event.pointerId)finishReceiverHold(true)},true);
document.addEventListener('lostpointercapture',event=>{if(receiverHold?.identity===event.pointerId)finishReceiverHold(true)},true);
document.addEventListener('click',event=>{
 const key=event.target.closest('[data-receiver-seek]');
 if(key&&performance.now()<(consumedReceiverClicks.get(key)||0)){event.preventDefault();event.stopImmediatePropagation()}
},true);
document.addEventListener('contextmenu',event=>{if(event.target.closest('[data-receiver-seek]'))event.preventDefault()});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&receiverHold){event.preventDefault();finishReceiverHold(true);return}
 if(event.ctrlKey||event.metaKey||event.altKey||event.defaultPrevented)return;
 const target=event.target;if(target.closest('input,textarea,select,[contenteditable],.talk-modal'))return;
 if(target.closest('#elapsed')&&['Enter',' '].includes(event.key)){event.preventDefault();if(!event.repeat)cycleReceiverTime();return}
 const key=target.closest('[data-receiver-seek]');
 const onKey=key&&['Enter',' '].includes(event.key),arrow=!target.closest('button,[role="button"]')&&['ArrowLeft','ArrowRight'].includes(event.key);
 if(onKey||arrow){
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat)beginReceiverHold(onKey?key:null,onKey?Number(key.dataset.receiverSeek):event.key==='ArrowRight'?1:-1,event.code);
  return;
 }
 if(!target.closest('button,[role="button"]')&&event.code==='KeyM'){event.preventDefault();if(!event.repeat)toggleReceiverMute()}
},true);
document.addEventListener('keyup',event=>{
 const hold=receiverHold;if(!hold||hold.identity!==event.code)return;
 event.preventDefault();event.stopImmediatePropagation();
 const short=!hold.long;if(hold.key)consumedReceiverClicks.set(hold.key,performance.now()+900);
 finishReceiverHold();if(short)next(hold.direction);
},true);
window.addEventListener('blur',()=>finishReceiverHold(true));
document.addEventListener('visibilitychange',()=>{if(document.hidden)finishReceiverHold(true)});

function syncReceiverTitle(){
 const title=document.querySelector('.track-name'),span=title?.firstElementChild;
 if(!span)return;
 const overflow=Math.max(0,span.scrollWidth-title.clientWidth);
 title.classList.toggle('scrolling-title',overflow>2);
 title.style.setProperty('--title-overflow',-overflow+'px');title.style.setProperty('--title-duration',Math.max(8,overflow/22+5)+'s');
}
const receiverTitleObserver=new ResizeObserver(syncReceiverTitle);
function mountReceiverControls(){
 document.querySelectorAll('.controls .key:first-child,.queue-mini>.key:nth-child(2)').forEach(key=>{key.dataset.receiverSeek='-1';key.title=key.ariaLabel='短按上一曲，长按快退'});
 document.querySelectorAll('.controls .key:last-child,.queue-mini>.key:nth-child(4)').forEach(key=>{key.dataset.receiverSeek='1';key.title=key.ariaLabel='短按下一曲，长按快进'});
 const knob=document.querySelector('.knob');if(knob)knob.onclick=toggleReceiverMute;
 const timeDisplay=document.getElementById('elapsed');
 if(timeDisplay){timeDisplay.tabIndex=0;timeDisplay.setAttribute('role','button');timeDisplay.title='点击切换已播、剩余、总时长和专辑剩余';timeDisplay.onclick=cycleReceiverTime;}
 const bank=document.querySelector('.preset');
 if(bank){
  const sleep=receiverKey('',openReceiverSleep,'设置睡眠定时',receiverSleepUntil>0);sleep.classList.add('receiver-sleep');
  sleep.append(textNode('span','SLEEP','cap-primary'),textNode('span','定时','cap-legend'));bank.append(sleep);
  const dim=[...bank.children].find(key=>key.querySelector('.cap-primary')?.textContent==='DIM');if(dim)bank.append(dim);
 }
 document.querySelectorAll('.preset .key').forEach(key=>{
  const name=key.querySelector('.cap-primary')?.textContent;
  const description={EQ:'均衡器',LIST:'播放队列',RPT:'单曲循环',RDM:'随机播放','A/B':'设置或取消区间循环',DSP:'音频处理',OUT:'输出设备',INFO:'信号信息',AI:'音乐助手',DIM:'夜间显示'}[name];
  if(description)key.title=key.ariaLabel=description;
 });
 receiverTitleObserver.disconnect();
 const trackTitle=document.querySelector('.track-name');
 if(trackTitle){
  const text=trackTitle.textContent,span=textNode('span',text);trackTitle.replaceChildren(span);trackTitle.title=text;
  receiverTitleObserver.observe(trackTitle);syncReceiverTitle();
 }
 syncReceiverMute();syncReceiverSleepDisplay();drawSegmentTime();
}
const beforeReceiverControlsRender=render;
render=function(){finishReceiverHold(true);beforeReceiverControlsRender();mountReceiverControls()};
const beforeReceiverControlsVolume=setVolume;
setVolume=function(value){
 if(!Number.isFinite(value))return;
 const previous=volume;beforeReceiverControlsVolume(value);updateKnob();syncReceiverMute();
 if(previous!==volume){saveReceiverSettings();receiverNotice((muted?'静音 · 预设音量 ':'音量 ')+volume+' / 40')}
};
const beforeReceiverControlsPreset=eqPreset;
eqPreset=function(name){const value=beforeReceiverControlsPreset(name);receiverNotice('均衡器预设 · '+name.toUpperCase());return value};
render();
