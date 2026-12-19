// TalkApp-style workspace: per-chat drafts, progress and independent in-flight replies.
function readTalk(key,fallback){try{return JSON.parse(localStorage.getItem('bt-talk-'+key))??fallback}catch{return fallback}}
function blankChat(title='新对话'){
 return {id:crypto.randomUUID(),title,messages:[],steps:[],created:Date.now()};
}
let talkChats=readTalk('chats',[]),talkDrafts=readTalk('drafts',{});
if(!Array.isArray(talkChats)||!talkChats.length)talkChats=[blankChat('音乐对话')];
for(const chat of talkChats)chat.steps??=[];
let talkChatId=localStorage.getItem('bt-talk-active');
if(!talkChats.some(chat=>chat.id===talkChatId))talkChatId=talkChats[0].id;
let talkFont=Number(localStorage.getItem('bt-talk-font'))||14;
const talkPrefs=readTalk('preferences',{enabled:true,notes:[]});
const talkJobs=new Map(),talkFiles=new Map();
function activeChat(){return talkChats.find(chat=>chat.id===talkChatId)}
function attachments(chat=activeChat()){
 if(!talkFiles.has(chat.id))talkFiles.set(chat.id,[]);
 return talkFiles.get(chat.id);
}
function saveTalk(draftOnly=false){
 try{
  if(!draftOnly){
   localStorage.setItem('bt-talk-chats',JSON.stringify(talkChats));
   localStorage.setItem('bt-talk-active',talkChatId);
   localStorage.setItem('bt-talk-preferences',JSON.stringify(talkPrefs));
  }
  localStorage.setItem('bt-talk-drafts',JSON.stringify(talkDrafts));
 }catch{aiError='对话存储空间不足，请导出并清理历史。'}
}
function selectTalkChat(chat){
 talkChatId=chat.id;aiError='';saveTalk();closeTalkModal();render();
}
function newTalkChat(){const chat=blankChat();talkChats.unshift(chat);selectTalkChat(chat)}
function branchTalk(index,retry=false){
 const source=activeChat(),chat=blankChat('分支 · '+source.title.slice(0,30));
 chat.steps=structuredClone(source.steps);chat.catalog=source.catalog;
 chat.messages=source.messages.slice(0,index).map(({role,content,time,model,interrupted})=>({role,content,time,model,interrupted}));
 talkChats.unshift(chat);selectTalkChat(chat);
 if(retry)return sendAI(source.messages[index].content);
 fillTalk(source.messages[index].content);
}
function talkHistory(){talkDialog('历史对话',dialog=>{
 const search=document.createElement('input');search.placeholder='搜索标题或消息';search.ariaLabel='搜索历史对话';
 const list=document.createElement('div');dialog.append(search,talkButton('＋ 新对话',newTalkChat),list);
 const populate=()=>{
  list.replaceChildren();const keyword=search.value.toLowerCase();
  const ordered=[...talkChats].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||(b.messages.at(-1)?.time||b.created)-(a.messages.at(-1)?.time||a.created));
  for(const chat of ordered){
   if(!chat.title.toLowerCase().includes(keyword)&&!chat.messages.some(m=>m.content.toLowerCase().includes(keyword)))continue;
   const row=textNode('div','','talk-history-entry');
   const label=(talkJobs.has(chat.id)?'接收中 · ':talkDrafts[chat.id]?'草稿 · ':'')+chat.title+' / '+chat.messages.length+' 条';
   const open=talkButton(label,()=>selectTalkChat(chat));talkLatch(open,chat===activeChat());
   const pin=talkButton(chat.pinned?'★':'☆',()=>{chat.pinned=!chat.pinned;saveTalk();populate()},'talk-icon');
   pin.ariaLabel='置顶 '+chat.title;talkLatch(pin,chat.pinned);
   const edit=talkButton('✎',()=>{
    const input=document.createElement('input');input.value=chat.title;input.maxLength=60;input.ariaLabel='对话名称';
    const commit=()=>{if(input.value.trim())chat.title=input.value.trim();saveTalk();populate();render()};
    input.onkeydown=event=>{if(event.key==='Enter'&&!event.isComposing)commit()};
    row.replaceChildren(input,talkButton('保存',commit));input.select();
   },'talk-icon');edit.ariaLabel='重命名 '+chat.title;
   const remove=talkButton('×',()=>{
    if(!confirm('删除“'+chat.title+'”及其消息？'))return;
    stopTalk(chat);talkChats=talkChats.filter(item=>item!==chat);delete talkDrafts[chat.id];talkFiles.delete(chat.id);
    if(!talkChats.length)return newTalkChat();
    if(chat.id===talkChatId)talkChatId=talkChats[0].id;
    saveTalk();populate();render();
   },'talk-icon');remove.ariaLabel='删除对话 '+chat.title;
   row.append(open,pin,edit,remove);list.append(row);
  }
  if(!list.children.length)list.append(textNode('p','没有匹配的会话。'));
 };
 search.oninput=populate;populate();
})}

function talkNotes(kind='preferences',initial=''){
 const memory=kind==='preferences',chat=activeChat(),items=memory?talkPrefs.notes:chat.steps;
 talkDialog(memory?'听音记忆':'本次调音进度',dialog=>{
  const limit=memory?12:16;
  if(memory){
   const toggle=talkButton('跨会话使用记忆 · '+(talkPrefs.enabled?'开启':'关闭'),()=>{talkPrefs.enabled=!talkPrefs.enabled;saveTalk();talkNotes(kind,initial);render()});
   talkLatch(toggle,talkPrefs.enabled);dialog.append(toggle,textNode('p','只记录你保存的偏好。开启后用于本地调音，并随问题提供给模型。'));
  }else{
   dialog.append(textNode('p','每个会话独立记录，勾选后更新进度。进度会随问题提供给模型。'));
   if(!items.length)dialog.append(talkButton('载入三步试听计划',()=>{
    for(const title of ['选择熟悉的参考曲目','对比原声与 EQ 方案','记录喜欢的听感'])items.push({title,done:false});
    saveTalk();talkNotes(kind);render();
   }));
  }
  const list=textNode('div',''),input=document.createElement('textarea');
  input.maxLength=memory?240:100;input.placeholder=memory?'例如：偏爱人声，避免刺耳高音':'下一步要试听什么？';
  input.value=initial.slice(0,input.maxLength);input.ariaLabel=input.placeholder;
  let editing=-1;
  const save=talkButton('添加',()=>{
   const value=input.value.trim();if(!value)return input.focus();
   if(editing<0&&items.length>=limit){notice.textContent=`最多 ${limit} 条，请先删除一条。`;return}
   const item=memory?value:{title:value,done:items[editing]?.done||false};
   if(editing<0)items.push(item);else items[editing]=item;
   input.value='';editing=-1;save.textContent='添加';update();
  });
  const notice=textNode('p','');
  function update(){
   list.replaceChildren();notice.textContent='';saveTalk();render();
   items.forEach((item,i)=>{
    const row=textNode('div','','talk-note-row'),text=memory?item:item.title;
    if(!memory){const done=talkButton(item.done?'✓':'○',()=>{item.done=!item.done;update()},'talk-icon');done.ariaLabel='完成 '+text;talkLatch(done,item.done);row.append(done)}
    row.append(talkButton(text,()=>{editing=i;input.value=text;save.textContent='保存修改';input.focus()}));
    const del=talkButton('×',()=>{items.splice(i,1);if(editing===i){editing=-1;input.value='';save.textContent='添加'}else if(editing>i)editing--;update()},'talk-icon');
    del.ariaLabel='删除 '+text;row.append(del);list.append(row);
   });
  }
  dialog.append(list,input,notice,save);update();
  if(initial.length>input.maxLength)notice.textContent=`已取前 ${input.maxLength} 字，可编辑后保存。`;
 });
}
function talkContext(){const chat=activeChat();talkDialog('发送上下文 / 当前音乐',dialog=>{
 const include=talkButton('附带曲库目录 · '+(chat.catalog?'开启':'按需'),()=>{chat.catalog=!chat.catalog;saveTalk();talkContext()});
 talkLatch(include,chat.catalog);dialog.append(include);
 const question=composeTalk(chat,talkDrafts[chat.id]||'');
 const {context}=talkPayload(chat,question),history=talkWindow([...chat.messages,{role:'user',content:question}]);
 dialog.append(textNode('p',`本次预计带入 ${history.length-1} 条历史消息（最近完整轮次，含当前问题最多 16 条、6 万字）。\n曲库按需模式仅在提及曲库、音乐库或整理标签时附带目录，使用临时编号。仅模型模式会发出请求。`));
 for(const [label,value] of [['音乐、EQ、偏好及进度',context],['对话与附件',history]]){
  const details=document.createElement('details');details.append(textNode('summary',label),textNode('p',JSON.stringify(value,null,2)));dialog.append(details);
 }
})}
function talkMenu(){talkDialog('音乐工作台',dialog=>{
 for(const [title,action] of [['听音记忆',()=>talkNotes()],['本次调音进度',()=>talkNotes('steps')],['发送上下文 / 当前音乐',talkContext],['模型接口与外观',talkSettings],['历史对话',talkHistory],['查找本对话',talkFind],['导出当前对话',exportTalk],['音乐库 / 恢复移出项或导入',showRemovedMusic],['回到最新消息',()=>{closeTalkModal();document.querySelector('.talk-transcript')?.scrollTo(0,1e9)}]])dialog.append(talkButton(title,action));
})}
function talkMessageMenu(index){talkDialog('消息操作',dialog=>{
 const chat=activeChat(),message=chat.messages[index];
 dialog.append(talkButton('存入听音记忆',()=>talkNotes('preferences',message.content)),talkButton('添加为试听步骤',()=>talkNotes('steps',message.content)));
 if(message.role==='user')dialog.append(talkButton('编辑并创建新分支',()=>branchTalk(index)));
 else{
  const previous=chat.messages.slice(0,index).map(m=>m.role).lastIndexOf('user');
  if(previous>=0)dialog.append(talkButton('重新生成 · 保留原对话',()=>branchTalk(previous,true)));
 }
 const remove=talkButton('删除这条消息',()=>{if(confirm('删除这条消息？')){chat.messages.splice(index,1);saveTalk();closeTalkModal();render()}});
 remove.disabled=talkJobs.has(chat.id);dialog.append(remove);
})}

function localMode(){return !aiConfig.hasKey||talkPrefs.local===true}
function composeTalk(chat,text){
 return [text.trim(),...attachments(chat).map(file=>'[文本附件：'+file.name+']\n'+file.text)].filter(Boolean).join('\n\n');
}
function stopTalk(chat){
 const job=talkJobs.get(chat.id);if(!job)return;
 job.stopped=true;window.musicAI.cancel(job.id).catch(()=>{});
}
async function sendAI(input,retry=false){
 const chat=activeChat();if(talkJobs.has(chat.id))return;
 const last=chat.messages.at(-1);
 const content=retry?last?.content:composeTalk(chat,input);
 if(!content?.trim()||(retry&&last.role!=='user'))return;
 if(content.length>45000){aiError='消息和附件合计最多 45,000 字，请缩短后重试。';render();return}
 if(!retry&&localMode()&&attachments(chat).length){aiError='分析文本附件需切换到模型模式。';render();return}
 aiError='';delete chat.error;delete chat.partial;
 if(!retry){
  if(!chat.messages.length&&['新对话','音乐对话'].includes(chat.title))chat.title=content.split('\n')[0].slice(0,24);
  chat.messages.push({role:'user',content,time:Date.now()});
  delete talkDrafts[chat.id];talkFiles.delete(chat.id);
 }
 const local=localMode(),model=local?'本地助手':aiConfig.model;
 const job={id:crypto.randomUUID(),text:'',model};talkJobs.set(chat.id,job);saveTalk();
 if(page==='ai')renderAI(true);
 try{
  let reply;
  if(local)reply=localTalkReply(content);
  else{
   const {context,aliases}=talkPayload(chat,content);
   const payload={id:job.id,messages:talkWindow(chat.messages),context};
   const answer=await window.musicAI.chat(payload,part=>{
    if(job.stopped)return;
    job.text+=part;
    if(!job.frame)job.frame=requestAnimationFrame(()=>{job.frame=0;if(talkJobs.get(chat.id)===job&&chat===activeChat())paintTalkStream(job)});
   });
   if(job.stopped)throw new Error('已停止回复');
   const eq=parseTalkEq(answer),library=parseLibraryProposal(answer,aliases);
   reply={content:answer,eq,library};
   if(!library&&/"library"\s*:/.test(answer))reply.warning='曲库方案无法使用：'+(libraryProposalError||'格式无效');
   if(!eq&&/"eq"\s*:/.test(answer))reply.warning='EQ 方案格式或范围无效，未应用。';
  }
  chat.messages.push({...reply,role:'assistant',model,time:Date.now()});
 }catch(error){
  chat.error=job.stopped?'已停止回复':error.message.replace(/^Error invoking remote method .*?: Error: /,'');
  if(job.text)chat.partial=job.text;
 }finally{
  talkJobs.delete(chat.id);if(!chat.error)delete chat.partial;saveTalk();
  if(page==='ai'&&chat===activeChat())renderAI(local);
 }
}
