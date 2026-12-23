function textNode(tag,text,className){const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node}
function talkButton(text,callback,className='talk-flat'){const button=textNode('button',text,className);button.type='button';button.onclick=callback;momentary(button);return button}
function talkLatch(button,value){button.dataset.latchState=String(!!value);latch(button,value)}
function closeTalkModal(){document.getElementById('talk-modal')?.remove()}
function talkDialog(title,build){
 closeTalkModal();const overlay=document.createElement('div');overlay.id='talk-modal';overlay.className='talk-modal';
 const dialog=document.createElement('section');dialog.className='talk-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-label',title);dialog.append(textNode('h2',title));
 build(dialog);dialog.append(talkButton('关闭',closeTalkModal,'talk-flat talk-dialog-close'));overlay.append(dialog);document.body.append(overlay);
 overlay.onclick=event=>{if(event.target===overlay)closeTalkModal()};dialog.querySelector('input,button,textarea')?.focus();
}
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeTalkModal()});
function talkSettings(){talkDialog('模型接口与外观',dialog=>{
 const fields={};for(const [key,label,value] of [['baseUrl','API 地址（OpenAI 兼容）',aiConfig.baseUrl],['model','主模型 ID',aiConfig.model],['apiKey','API Key（留空保留）','']]){
  const field=textNode('label',label,'talk-field'),input=document.createElement('input');input.value=value;input.type=key==='apiKey'?'password':'text';input.autocomplete='off';fields[key]=input;field.append(input);dialog.append(field);
 }
 const status=textNode('p',aiConfig.hasKey?'密钥已加密保存。':'本地助手无需密钥。配置后可使用模型对话。');dialog.append(status);
 async function store(clearKey){
  try{
   if(!window.musicAI)throw new Error('请在桌面或安卓应用中设置');
   const data=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
   if(clearKey)Object.assign(data,{...aiConfig,apiKey:'',clearKey:true});
   aiConfig=await window.musicAI.save(data);talkPrefs.local=false;saveTalk();aiError='';closeTalkModal();render();
  }catch(error){status.textContent=error.message}
 }
 dialog.append(talkButton('保存设置',()=>store(false)));
 if(aiConfig.hasKey){
  const local=talkButton('仅使用本地助手',()=>{talkPrefs.local=!talkPrefs.local;saveTalk();talkSettings();render()});
  talkLatch(local,talkPrefs.local);dialog.append(local,talkButton('清除已保存密钥',()=>{if(confirm('清除本机保存的模型密钥？'))store(true)}));
 }
 dialog.append(talkButton('字体大小',talkFontSettings));
})}
function talkFontSettings(){talkDialog('字体大小',dialog=>{
 dialog.append(textNode('p','今天想聊点什么？\n文字大小会立即生效，并在下次打开时保留。'));
 [['小',12],['标准',14],['大',17],['特大',20]].forEach(([label,size])=>{const button=talkButton(label,()=>{talkFont=size;localStorage.setItem('bt-talk-font',String(size));render();talkFontSettings()});talkLatch(button,talkFont===size);dialog.append(button)});
})}
function exportTalk(){const chat=activeChat();const content='# '+chat.title+'\n\n'+chat.messages.map(message=>'## '+(message.role==='user'?'我':'AI')+'\n\n'+message.content).join('\n\n');const url=URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=chat.title.replace(/[\\/:*?"<>|]/g,'_')+'.md';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function talkFind(){talkDialog('查找本对话',dialog=>{const input=document.createElement('input');input.placeholder='输入关键词';dialog.append(input);const results=document.createElement('div');dialog.append(results);input.oninput=()=>{results.replaceChildren();if(!input.value)return;activeChat().messages.forEach((message,index)=>{if(message.content.toLowerCase().includes(input.value.toLowerCase()))results.append(talkButton(message.content.slice(0,100),()=>{closeTalkModal();document.getElementById('talk-message-'+index)?.scrollIntoView({block:'center'})}))})}})}
function renderTalkText(text){
 const body=document.createElement('div');body.className='talk-content';
 const blocks=text.split(/(```[\s\S]*?```)/g);
 blocks.forEach(block=>{
  if(block.startsWith('```')){const pre=document.createElement('pre');pre.textContent=block.replace(/^```[^\n]*\n?/,'').replace(/```$/,'');body.append(pre);return}
  // Text-only rendering avoids treating provider output as executable HTML.
  const lines=block.split('\n');
  const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(cell=>cell.trim());
  for(let i=0;i<lines.length;i++){
   const line=lines[i];
   if(line.includes('|')&&lines[i+1]?.includes('|')&&cells(lines[i+1]).every(s=>/^:?-{2,}:?$/.test(s))){
    const table=document.createElement('table');
    const row=(raw,tag)=>{const tr=document.createElement('tr');cells(raw).forEach(cell=>tr.append(textNode(tag,cell)));table.append(tr)};
    row(line,'th');i++;while(lines[i+1]?.includes('|'))row(lines[++i],'td');body.append(table);continue;
   }
   if(/^#{1,4}\s/.test(line)){body.append(textNode('h3',line.replace(/^#+\s/,'')));continue}
   const p=document.createElement('div');
   for(const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)){
    if(part.startsWith('**')&&part.endsWith('**'))p.append(textNode('strong',part.slice(2,-2)));
    else if(part.startsWith('`')&&part.endsWith('`'))p.append(textNode('code',part.slice(1,-1)));
    else p.append(document.createTextNode(part));
   }
   if(!line)p.append(document.createElement('br'));body.append(p);
  }
 });return body;
}
function attachTalkText(){const input=document.createElement('input');input.type='file';input.accept='.txt,.md,.json,.csv,.log';input.multiple=true;
 const chat=activeChat();
 input.onchange=async()=>{
  try{
   for(const file of input.files){
    if(attachments(chat).length>=4)throw new Error('最多 4 个文本附件。');
    if(file.size>200*1024)throw new Error('文本附件不得超过 200 KB：'+file.name);
    attachments(chat).push({name:file.name,text:await file.text()});
   }
  }catch(error){aiError=error.message}
  if(page==='ai'&&activeChat()===chat)render();
 };input.click();
}

function fillTalk(text){
 const input=document.querySelector('.talk-composer textarea');if(!input)return;
 input.value=text;input.dispatchEvent(new Event('input'));input.focus();input.setSelectionRange(text.length,text.length);
}
function talkQuick(){talkDialog('音乐快捷操作',dialog=>{
 const actions=[['查看这首歌','请介绍这首歌和欣赏重点。'],['分析专辑','请分析当前专辑的曲目安排。'],['调节 EQ','请帮我调音，让人声更清晰。'],['整理音乐库','请检查音乐库的标签，给出待确认的整理建议。'],['查找歌曲','搜索 ']];
 for(const [label,prompt] of actions)dialog.append(talkButton(label,()=>{closeTalkModal();fillTalk(prompt)}));
 dialog.append(talkButton('打开 EQ 面板',()=>{closeTalkModal();page='eq';render()}),talkButton('导入音乐',()=>{closeTalkModal();if(window.AndroidMedia)AndroidMedia.importAudio();else queueInput.click()}));
})}

function talkWelcome(){
 const card=textNode('section','','talk-welcome');
 const title=textNode('header','','talk-welcome-title');
 title.append(textNode('span','SOUND ADVISOR   /   BT–01'),textNode('span','10 BAND · EQ'));
 card.append(title,textNode('h2','今天想听什么样的声音？'),textNode('p',localMode()?'选一种听感，预览调音曲线。也可以直接输入歌手或曲名查歌。':'选一种听感开始调音，或聊聊正在播放的专辑。'));
 const knobs=textNode('div','','talk-choices'),display=textNode('div','','talk-preview');
 const choices=['人声清晰','增强低频','柔和高音','摇滚现场'];
 const run=talkButton('',()=>choosePrompt(),'talk-flat talk-run');
 let target=choices[0];
 function choosePrompt(){
  const prompt='请按「'+target+'」帮我调音，给出 EQ 参数和试听建议。';
  if(talkDrafts[talkChatId]||attachments().length)fillTalk((talkDrafts[talkChatId]||'')+'\n'+prompt);
  else sendAI(prompt);
 }
 function preview(choice){
  target=choice;const {eq}=talkTune(choice);
  [...knobs.children].forEach(key=>talkLatch(key,key.textContent===choice));
  const legend=textNode('div','','talk-scale');legend.append(textNode('span','参考曲线  /  dB'),textNode('span','PREAMP  '+eq.preamp+' dB'));
  display.replaceChildren(legend,talkEqMeter(eq));run.textContent=localMode()?'生成调音方案  →':'请模型调音  →';
 }
 for(const choice of choices)knobs.append(talkButton(choice,()=>preview(choice)));
 preview(target);
 const shortcuts=textNode('div','','talk-shortcuts');
 for(const [label,prompt] of [['查歌','搜索 '],['聊聊这首','聊聊这首歌。'],['分析专辑','请分析当前专辑的曲目安排。'],['整理曲库','请检查并整理音乐库的标签。']])shortcuts.append(talkButton(label,()=>fillTalk(prompt)));
 card.append(display,knobs,run,shortcuts);return card;
}

function talkBubble(message,index){
 const bubble=textNode('article','','talk-message '+message.role);bubble.id='talk-message-'+index;
 const head=textNode('header','');head.append(textNode('span',message.role==='user'?'我  /  LOCAL TX':(message.model||'AI')+'  /  RX'));
 if(message.time)head.append(textNode('time',new Date(message.time).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'})));
 const more=talkButton('⋮',()=>talkMessageMenu(index),'talk-more');more.ariaLabel='消息操作';head.append(more);
 let text=message.content;
 if(message.eq||message.library)text=text.replace(/```(?:json)?\s*([\s\S]*?)```/gi,(block,body)=>{
  try{const data=JSON.parse(body);if((message.eq&&data.eq)||(message.library&&data.library))return ''}catch{}return block;
 }).trim();
 bubble.append(head);if(text)bubble.append(renderTalkText(text));
 if(message.warning)bubble.append(textNode('div',message.warning,'talk-error'));
 musicCards(bubble,message);
 const actions=textNode('div','','message-actions');
 actions.append(talkButton('复制',async event=>{
  const key=event.currentTarget;try{await navigator.clipboard.writeText(message.content);key.textContent='已复制'}catch{key.textContent='复制失败'}
 }),talkButton('引用',()=>fillTalk('引用：\n'+message.content+'\n\n我的问题：')),talkButton('记住',()=>talkNotes('preferences',message.content)));
 bubble.append(actions);return bubble;
}
function nearTalkBottom(node){return node.scrollHeight-node.scrollTop-node.clientHeight<52}
function paintTalkStream(job){
 const transcript=document.querySelector('.talk-transcript'),live=transcript?.querySelector('.talk-live');if(!live)return;
 const follow=nearTalkBottom(transcript);live.textContent=job.text;
 if(follow)transcript.scrollTop=transcript.scrollHeight;
}

function renderAI(forceLatest=false){
 const chat=activeChat(),job=talkJobs.get(chat.id),files=attachments(chat);
 const old=screen.querySelector('.talk-transcript'),same=old?.dataset.chat===chat.id;
 const topBefore=same?old.scrollTop:0,follow=forceLatest||!same||nearTalkBottom(old);
 const focused=same&&document.activeElement.matches('.talk-composer textarea');
 const caret=focused?[document.activeElement.selectionStart,document.activeElement.selectionEnd]:null;
 const root=textNode('section','','talkapp-chat');root.style.setProperty('--chat-font',talkFont+'px');
 const top=textNode('div','','talk-modelbar eq-head');
 top.append(textNode('span','','talk-led '+(localMode()?'local':'connected')),textNode('span','AI / 音乐助手','talk-heading'),talkButton(localMode()?'本地助手  /  模型设置':aiConfig.model,talkSettings,'talk-model'));
 for(const [icon,title,action] of [['☰','历史对话',talkHistory],['⚙','模型接口设置',talkSettings],['⋮','工作台菜单',talkMenu]]){
  const key=talkButton(icon,action,'talk-icon');key.ariaLabel=key.title=title;top.append(key);
 }
 const context=textNode('div','','talk-context'),song=diskLibrary.tracks[diskIndex];
 const current=talkButton('♫  '+(song?.title||localName||'当前音乐')+'  /  上下文',talkContext);
 current.title='查看发送上下文';
 const latest=talkButton('↓',()=>{transcript.scrollTop=transcript.scrollHeight});latest.ariaLabel='回到最新消息';
 context.append(current,talkButton('记忆 '+(talkPrefs.enabled?talkPrefs.notes.length:'关'),()=>talkNotes()),latest,talkButton('＋ 新对话',newTalkChat,'talk-flat talk-new'));
 const transcript=textNode('div','','talk-transcript');transcript.dataset.chat=chat.id;
 if(!chat.messages.length)transcript.append(talkWelcome());
 else{
  transcript.append(textNode('div',chat.title,'talk-session-title'));
  let day='';
  chat.messages.forEach((message,index)=>{
   const date=message.time?new Date(message.time).toLocaleDateString('zh-CN'):'';
   if(day!==date){day=date;transcript.append(textNode('div',date,'talk-date'))}
   transcript.append(talkBubble(message,index));
  });
 }
 if(job){
  const live=textNode('div',job.text||'正在等待回复…','talk-message assistant talk-live');transcript.append(live);
 }
 if(chat.error){
  if(chat.partial)transcript.append(textNode('div',chat.partial,'talk-message assistant talk-live'));
  const state=textNode('div',chat.error+'  ','talk-error');
  if(chat.messages.at(-1)?.role==='user')state.append(talkButton('重试',()=>sendAI('',true)));
  transcript.append(state);
 }
 if(aiError)transcript.append(textNode('div',aiError,'talk-error'));
 const tray=textNode('div','','talk-attachments');
 files.forEach((file,index)=>tray.append(talkButton(file.name+' ×',()=>{files.splice(index,1);aiError='';render()})));
 const progress=textNode('div','','talk-progress');
 const nextStep=chat.steps.find(step=>!step.done),done=chat.steps.filter(step=>step.done).length;
 const step=talkButton(chat.steps.length?`进度 ${done}/${chat.steps.length} · ${nextStep?.title||'已完成'}`:'＋ 试听计划',()=>talkNotes('steps'));
 step.style.setProperty('--completion',(chat.steps.length?done/chat.steps.length*100:0)+'%');
 progress.append(step,textNode('span',job?'正在接收…':(localMode()?'本地':'模型')+' · '+chat.messages.length+' 条'),talkButton('当前 EQ',()=>{page='eq';render()}));
 const form=textNode('form','','talk-composer');
 const attach=talkButton('＋',attachTalkText,'talk-compose-button');attach.ariaLabel=attach.title='添加文本附件';
 const music=talkButton('♫',talkQuick,'talk-compose-button voice');music.ariaLabel=music.title='音乐快捷操作';
 const input=document.createElement('textarea');input.placeholder=localMode()?'搜索曲名、歌手，或说说听感…':'输入消息…';input.ariaLabel='输入消息';input.value=talkDrafts[chat.id]||'';
 const resize=()=>{input.style.height='auto';input.style.height=Math.min(112,Math.max(46,input.scrollHeight))+'px'};
 input.rows=1;input.oninput=()=>{talkDrafts[chat.id]=input.value;resize();saveTalk(true)};
 input.onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!job)sendAI(input.value)}};
 const send=talkButton(job?'■':'↑',()=>job?stopTalk(chat):sendAI(input.value),'talk-compose-button '+(job?'stop':'send'));
 send.ariaLabel=send.title=job?'停止回复':'发送消息';form.onsubmit=event=>{event.preventDefault();if(!job)sendAI(input.value)};
 form.append(attach,music,input,send);root.append(top,context,transcript,tray,progress,form);screen.replaceChildren(root);
 if(input.value)resize();if(focused){input.focus({preventScroll:true});input.setSelectionRange(...caret)}
 transcript.scrollTop=follow?transcript.scrollHeight:topBefore;
}
