/* Non-modal: the transport stays usable while the operator is talking to the assistant. */
(()=>{
const panel=document.querySelector('#bt-advice'),header=panel.firstElementChild;
const face=document.querySelector('.bt-bus-face'),dock=document.querySelector('.deck-dock [data-a=ai]');
const detail=document.querySelector('.bt-range');
const launcher=talkButton('AI',toggle,'ai-call');
launcher.title='AI 控制台 (Ctrl + I)';
launcher.ariaLabel='打开 AI 控制台';
bottomNavigation.after(launcher);
document.body.append(panel);
panel.className='ai-panel';
panel.setAttribute('role','dialog');
panel.ariaLabel='AI 控制台';
const hint=panel.querySelector('p'),mode=header.querySelector('span'),exit=header.querySelector('button');
header.className='ai-head';
header.querySelector('b').textContent='AI 控制台';
exit.ariaLabel='关闭 AI 控制台';
exit.onclick=close;
const workspace=talkButton('对话',()=>{close();openAI()});
workspace.title='打开完整对话和历史记录';
const settings=talkButton('设置',async()=>{
  close();
  try{if(window.musicAI)aiConfig=await musicAI.config()}catch(error){receiverNotice(error.message);return}
  talkSettings();
});
header.insertBefore(workspace,exit);
header.insertBefore(settings,exit);

panel.insertAdjacentHTML('beforeend',`
  <div class="ai-monitor">
    <div class="ai-track"><strong></strong><time></time></div>
    <div class="ai-signal"><b></b><span></span><span></span><span></span></div>
  </div>
  <div class="ai-window">
    <div class="ai-log" role="log" aria-label="控制记录" aria-live="polite"></div>
  </div>
  <div class="ai-keys" role="group" aria-label="快捷指令"></div>
  <form id="ai-form">
    <button type="button" data-ai="voice" aria-label="语音输入" title="语音转文字，确认后发送">
      <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4M9 22h6"/>
      </svg>
    </button>
    <input id="ai-command" type="text" aria-label="播放器指令" autocomplete="off" maxlength="2000" enterkeyhint="send" placeholder="输入指令，如「音量调到 20」">
    <button id="ai-submit" type="submit">发送</button>
  </form>`);
const find=s=>panel.querySelector(s);
const log=find('.ai-log'),transcript=find('.ai-window'),keys=find('.ai-keys');
const form=find('form'),input=find('input'),submit=find('#ai-submit'),voice=find('[data-ai=voice]');
const title=find('.ai-track strong'),clock=find('.ai-track time'),signal=find('.ai-signal').children;
hint.removeAttribute('aria-live');
transcript.prepend(hint);
let timer,focusBefore,task,pending,recognition,voiceTimer;
const isOpen=()=>!panel.hidden;
const show=(node,value)=>{if(node.textContent!==value)node.textContent=value};
function syncKeys(){
  for(const button of [face,dock,launcher]){
    const expanded=isOpen()&&(button===launcher?page!=='player':page==='player');
    button.setAttribute('aria-controls',panel.id);
    button.setAttribute('aria-expanded',String(expanded));
    talkLatch(button,expanded);
  }
  const fn=document.querySelector('.bt-func [data-a=track][data-number="11"]');
  if(fn&&page==='player')latch(fn,isOpen());
}
new MutationObserver(syncKeys).observe(document.getElementById('deck-view'),{attributes:true,attributeFilter:['hidden']});
syncKeys();

function command(label,text){
  const button=talkButton(label,()=>ask(typeof text==='function'?text():text));
  keys.append(button);
  return button;
}
command('状态','当前状态');
command('队列','播放队列');
command('音效','当前音效');
const play=command('播放',()=>playing?'暂停':'继续播放');
command('下一首','下一首');
const clear=talkButton('清屏',()=>{log.replaceChildren();hint.hidden=false});
keys.append(clear);
function monitor(){
  if(!isOpen())return;
  const state=window.receiverControl?.snapshot();
  if(!state)return;
  const {song,volume,muted,eq,queue,library}=state;
  const name=[song?.title,song?.artist].filter(Boolean).join(' · ');
  show(mode,window.receiverAssistant?.mode?.()||'本地');
  show(title,name||'未选择曲目');
  title.title=name;
  show(clock,time(state.seconds||0)+' / '+(state.duration?time(state.duration):'--:--'));
  show(signal[0],state.playing?'▶ PLAY':song?'Ⅱ PAUSE':'STANDBY');
  signal[0].classList.toggle('on',state.playing);
  show(signal[1],muted?'MUTE':'VOL '+String(volume).padStart(2,'0'));
  show(signal[2],eq.enabled?'EQ ON':'EQ OFF');
  show(signal[3],'队列 '+queue.count);
  show(play,state.playing?'暂停':'播放');
  const hints=[
    song?'可以直接说「下一首」或「音量减小 2」。':'按银色碟仓选择专辑或导入音乐。',
    '曲库中有 '+library.count+' 首歌。',
    '试试「当前音效」，查看播放设置。',
    '点「对话」打开完整助手，查看历史对话和调音方案。'
  ];
  show(hint,hints.slice(0,detail.valueAsNumber+1).join(''));
}
detail.addEventListener('input',monitor);
function open(){
  if(isOpen())return;
  focusBefore=document.activeElement;
  panel.hidden=false;
  syncKeys();
  monitor();
  timer=setInterval(monitor,1000);
  (matchMedia('(pointer:coarse)').matches?exit:input).focus({preventScroll:true});
}
function close(){
  if(!isOpen())return;
  stopVoice();
  panel.hidden=true;
  clearInterval(timer);
  syncKeys();
  if(focusBefore?.isConnected)focusBefore.focus({preventScroll:true});
}
function toggle(){isOpen()?close():open()}
window.receiverPanel={open,close,toggle,isOpen};
document.addEventListener('keydown',event=>{
  if(event.isComposing||document.querySelector('#talk-modal'))return;
  if(event.key==='Escape'&&isOpen()){
    event.preventDefault();event.stopPropagation();close();
  }else if((event.ctrlKey||event.metaKey)&&event.code==='KeyI'&&!event.shiftKey&&!event.altKey){
    event.preventDefault();toggle();
  }
},true);

function line(text,kind='answer'){
  hint.hidden=true;
  const node=textNode('div',text,'ai-line '+kind);
  log.append(node);
  while(log.children.length>80)log.firstElementChild.remove();
  transcript.scrollTop=transcript.scrollHeight;
  return node;
}
function busy(){
  const waiting=!!(task||pending||voiceTimer);
  for(const key of keys.children)key.disabled=waiting;
  submit.disabled=!!pending||!!voiceTimer||!!task?.confirming;
  submit.textContent=task&&!task.confirming?'停止':'发送';
  voice.disabled=!!(task||pending);
  voice.ariaLabel=voiceTimer?'停止语音输入':'语音输入';
  talkLatch(voice,!!voiceTimer);
  input.disabled=!!pending;
}
function promptConfirmation(confirmation){
  pending=confirmation;
  const node=line(confirmation.label,'confirm');
  const yes=talkButton('确认执行',()=>resolve(true)),no=talkButton('取消',()=>resolve(false));
  yes.dataset.ai='confirm';no.dataset.ai='cancel';
  node.append(yes,no);
  transcript.scrollTop=transcript.scrollHeight;
  async function resolve(accepted){
    if(pending!==confirmation)return;
    pending=null;
    node.replaceChildren(document.createTextNode(confirmation.label));
    if(accepted)await ask('',confirmation.id);
    else{
      window.receiverAssistant.cancel(confirmation.id);
      line('已取消。');busy();
    }
  }
}
async function ask(text,confirmationId){
  if(task||pending||voiceTimer||(!text.trim()&&confirmationId===undefined))return;
  const controller=new AbortController();
  task={controller,confirming:confirmationId!==undefined};
  if(!task.confirming)line(text,'request');
  const status=line('正在处理…','progress');
  busy();
  const onProgress=message=>{
    if(typeof message==='string'&&!controller.signal.aborted)show(status,message);
  };
  try{
    const result=task.confirming
      ?await window.receiverAssistant.confirm(confirmationId)
      :await window.receiverAssistant.ask(text,{onProgress,signal:controller.signal});
    status.remove();
    if(result.text)line(result.text);
    if(result.confirmation)promptConfirmation(result.confirmation);
  }catch(error){
    status.remove();
    if(controller.signal.aborted)line('已停止。');
    else line(error.message||'无法执行指令，请重试。','error');
  }finally{
    task=null;busy();monitor();
  }
}
form.onsubmit=event=>{
  event.preventDefault();
  if(task){if(!task.confirming)task.controller.abort();return}
  const text=input.value.trim();
  if(!text||voiceTimer||pending)return;
  input.value='';
  ask(text);
};
function stopVoice(){
  clearTimeout(voiceTimer);voiceTimer=null;
  const current=recognition;
  recognition=null;
  current?.abort();
  input.placeholder='输入指令，如「音量调到 20」';
  busy();
}
function received({text,error}){
  if(!voiceTimer)return;
  stopVoice();
  if(error||!text)return line(error||'未识别到语音，请重试或打字。','error');
  input.value=(input.value+text).slice(0,input.maxLength);
  input.focus();
}
window.addEventListener('receiver-voice',event=>received(event.detail||{}));
voice.onclick=()=>{
  if(voiceTimer)return stopVoice();
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!window.AndroidMedia?.startVoice&&!Speech){
    line('当前环境不支持语音识别，请打字或使用输入法语音。');
    input.focus();return;
  }
  voiceTimer=setTimeout(()=>received({error:'语音识别超时，请重试。'}),45000);
  busy();input.placeholder='正在聆听…';
  try{
    if(window.AndroidMedia?.startVoice)return AndroidMedia.startVoice();
    const current=recognition=new Speech();
    current.lang='zh-CN';
    current.onresult=event=>{if(current===recognition)received({text:event.results[0][0].transcript})};
    current.onerror=()=>{if(current===recognition)received({error:'语音不可用，请检查麦克风权限或使用文字输入。'})};
    current.onend=()=>{if(current===recognition)received({})};
    current.start();
  }catch{received({error:'语音识别启动失败，请使用文字输入。'})}
};
busy();
})();
