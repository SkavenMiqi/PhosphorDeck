// Run in Electron's isolated --verify profile. Nothing leaves the loopback interface.
const http=require('node:http');
module.exports=async function verifyTalk(contents,ai){
 const requests=[];
 const server=http.createServer(async(req,res)=>{
  let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
  const body=JSON.parse(raw);requests.push(body);
  const question=body.messages.at(-1).content;
  if(body.tools){
   res.setHeader('Content-Type','application/json');
   const call={id:'call_1',type:'function',function:{name:'status',arguments:'{}'}};
   const message=body.messages.at(-1).role==='tool'?{content:'音量 26'}:{content:null,tool_calls:[call]};
   res.end(JSON.stringify({choices:[{message}]}));return;
  }
  if(question==='JSON'){
   res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify({choices:[{message:{content:'普通回复'}}]}));return;
  }
  res.setHeader('Content-Type','text/event-stream; charset=utf-8');
  const event=content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\r\n\r\n';
  const bytes=Buffer.from(event('收到'));
  const split=bytes.indexOf('收')+1;
  res.write(bytes.subarray(0,split));res.write(bytes.subarray(split));
  if(question==='停止'&&requests.filter(r=>r.messages.at(-1).content==='停止').length===1)return;
  if(question==='中断'){res.end();return}
  const proposal={library:{operations:[{action:'update',id:'T1',fields:{title:'更名'}}]}};
  const answer=question.startsWith('整理音乐库')?'\n```json\n'+JSON.stringify(proposal)+'\n```':'，已回复';
  res.end(event(answer)+'data: [DONE]\n\n');
 });
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 try{
  const config=await ai.save({baseUrl:`http://127.0.0.1:${server.address().port}/v1`,model:'loopback',apiKey:'test-only'});
  const result=await contents.executeJavaScript(`(${checkRenderer.toString()})(${JSON.stringify(config)})`);
  const catalog=requests.find(r=>r.messages.at(-1).content.startsWith('整理音乐库'));
  const prompt=catalog?.messages[0].content||'';
  result.talkPrivateCatalog=prompt.includes('T1')&&!JSON.stringify(requests).includes('private-path');
  result.talkFullAttachment=catalog?.messages.at(-1).content.endsWith('附件结束')===true;
  result.talkMemory=prompt.includes('听音测试')&&prompt.includes('试听副歌')&&!requests.at(-1).messages[0].content.includes('听音测试');
  result.modelControl=await contents.executeJavaScript(`(${checkControl.toString()})()`);
  const control=requests.at(-1);
  result.modelToolFormat=control.stream===false&&control.tools?.[0]?.function?.name==='status'&&
   control.messages[0].content.includes('状态测试')&&control.messages.at(-2).tool_calls?.[0]?.id==='call_1'&&
   control.messages.at(-1).role==='tool'&&control.messages.at(-1).tool_call_id==='call_1';
  return result;
 }finally{server.close();server.closeAllConnections()}
};

async function checkControl(){
 const input={id:'test-control',context:{title:'状态测试'},messages:[{role:'user',content:'当前音量？'}],
  tools:[{name:'status',description:'查询状态',parameters:{type:'object',properties:{}}}]};
 const first=await window.musicAI.control(input);
 if(first.content!==''||first.tool_calls?.[0]?.function?.name!=='status')return false;
 input.messages.push({role:'assistant',...first},{role:'tool',tool_call_id:first.tool_calls[0].id,content:'{"volume":26}'});
 let text='';
 const final=await window.musicAI.control(input,part=>{text+=part});
 return final.content==='音量 26'&&text===final.content;
}

async function checkRenderer(config){
 const result={},$=selector=>document.querySelector(selector);
 const click=label=>[...document.querySelectorAll('button')].find(b=>b.textContent===label).click();
 diskLibrary={tracks:[{path:'private-path',title:'回声',artist:'测试',album:'轻音乐'}],roots:[]};diskIndex=0;
 page='ai';newTalkChat();
 result.talkNavReleased=![...document.querySelectorAll('.navigation button')].some(button=>button.ariaPressed!=='false');
 click('增强低频');syncAllButtons();
 result.talkLatches=$('.talk-choices [aria-pressed=true]')?.textContent==='增强低频'&&!$('.talk-run').hasAttribute('aria-pressed');
 const saved=JSON.stringify(currentTalkEq());$('.talk-run').click();
 result.talkPreview=!!$('.talk-eq-card')&&saved===JSON.stringify(currentTalkEq());
 click('确认应用 EQ');result.talkApply=eqEnabled&&eqGains[0]===2.5&&eqPreamp===-4;
 click('恢复应用前的 EQ');result.talkRestore=JSON.stringify(currentTalkEq())===saved;
 await sendAI('搜索 回声');result.talkLocalSearch=$('.talk-song')?.textContent.includes('回声')===true;
 const old=activeChat();branchTalk(0);result.talkBranch=old.messages.length===4&&!activeChat().messages.length&&$('.talk-composer textarea').value.includes('低频');
 const before=playing;$('.talk-composer textarea').dispatchEvent(new KeyboardEvent('keydown',{bubbles:true,code:'Space'}));result.talkTyping=playing===before;
 const chat=activeChat();aiConfig=config;talkPrefs.notes=['听音测试'];chat.steps.push({title:'试听副歌',done:false});
 attachments().push({name:'notes.txt',text:'字'.repeat(13000)+'附件结束'});
 const sending=sendAI('整理音乐库');newTalkChat();await sending;
 result.talkIsolation=activeChat().messages.length===0&&chat.messages.length===2&&!$('.talk-eq-card');
 selectTalkChat(chat);result.talkRemoteProposal=chat.messages.at(-1).library?.operations[0].id==='private-path'&&diskLibrary.tracks[0].title==='回声';
 click('确认应用音乐库变更');result.talkRemoteApply=diskLibrary.tracks[0].title==='更名';
 const flight=sendAI('停止');
 await new Promise(resolve=>{
  const timer=setTimeout(done,4000),observer=new MutationObserver(()=>{if($('.talk-live')?.textContent==='收到')done()});
  function done(){clearTimeout(timer);observer.disconnect();resolve()}
  observer.observe($('.talk-live'),{childList:true});
 });
 result.talkStreaming=$('.talk-live')?.textContent==='收到';$('.talk-composer .stop').click();await flight;
 result.talkCancel=chat.error==='已停止回复'&&chat.messages.at(-1).role==='user';
 await sendAI('',true);result.talkRetry=chat.messages.length===4&&chat.messages.at(-1).content==='收到，已回复';
 await sendAI('中断');result.talkInterrupted=!!chat.error&&chat.messages.at(-1).role==='user';
 talkPrefs.enabled=false;await sendAI('JSON');result.talkJSON=chat.messages.at(-1).content==='普通回复';
 return result;
}
