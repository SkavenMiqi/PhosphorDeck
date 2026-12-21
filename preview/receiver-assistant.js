// Voice and keyboard share this path. Only complete, unambiguous local commands
// execute immediately. The model can read state, but can only propose changes.
(()=>{
'use strict';
const control=window.receiverControl;
const ready=window.musicAI?.config().then(config=>{aiConfig=config}).catch(error=>{aiError=error.message});
const mode=()=>localMode()?'本地':'模型';
const pending=new Map(), history=[];
const request=(name,args={})=>({name,args});
const pages={播放器:'player',主界面:'player',车机:'player',专辑:'albums',专辑库:'albums',曲库:'tracks',音乐库:'tracks',全部曲目:'tracks',队列:'queue',播放队列:'queue',均衡器:'eq',eq:'eq',音效:'dsp',dsp:'dsp',输出:'output',输出设备:'output',信号信息:'info',扫描:'scan',ai对话:'ai'};
const commands={
 '播放':request('transport',{action:'play'}),'继续播放':request('transport',{action:'play'}),'继续':request('transport',{action:'play'}),'恢复播放':request('transport',{action:'play'}),
 '暂停':request('transport',{action:'pause'}),'暂停播放':request('transport',{action:'pause'}),'停止播放':request('transport',{action:'pause'}),
 '上一首':request('transport',{action:'previous'}),'下一首':request('transport',{action:'next'}),'切歌':request('transport',{action:'next'}),
 '静音':request('set_volume',{muted:true}),'取消静音':request('set_volume',{muted:false}),'恢复声音':request('set_volume',{muted:false}),
 '收藏':request('favorite',{enabled:true}),'收藏这首歌':request('favorite',{enabled:true}),'取消收藏':request('favorite',{enabled:false}),
 '单曲循环':request('set_mode',{repeat:true,shuffle:false}),'顺序播放':request('set_mode',{shuffle:false,repeat:false}),'随机播放':request('set_mode',{shuffle:true,repeat:false}),
 '取消定时':request('set_sleep',{minutes:0}),'取消睡眠定时':request('set_sleep',{minutes:0}),
 '播放队列':request('queue',{action:'list'}),'输出设备':request('list_outputs'),
 '我的收藏':request('get_status',{section:'favorites'}),'最近播放':request('get_status',{section:'recent'}),'当前专辑':request('get_status',{section:'album'}),
 '信号信息':request('get_status',{section:'signal'}),'系统状态':request('get_status',{section:'system'}),'我的歌单':request('get_status',{section:'playlists'}),
 '取消区间循环':request('set_segment',{clear:true})
};
function parse(input){
 const q=input.trim().replace(/[。！!]+$/,'').replace(/^(?:(?:请|帮我|给我|麻烦|把|将)\s*)+/,'').replace(/\s+/g,' ');
 const t=q.toLowerCase().replace(/\s/g,'');
 if(Object.hasOwn(commands,t))return commands[t];
 let m;
 if(/^(?:查看|查询|显示)?(?:当前状态|现在的状态|播放状态|播放器状态|当前歌曲|这首歌|当前音效|当前音量|当前信息|状态|现在播放的是什么歌|现在在放什么|现在音量多少)[？?]?$/.test(t))return request('get_status');
 if(/^(?:撤销|回退|恢复)(?:上次|上一次|刚才|之前)?的?(?:eq|调音|均衡器|音效|调音设置)$/.test(t))return request('undo_eq');
 if((m=t.match(/^(?:把|将)?音量(?:调到|调整到|调至|设为|设置为|改为|到)?(\d+)(%|格)?$/)))return request('set_volume',{value:m[2]==='%'?Math.round(Number(m[1])*.4):Number(m[1])});
 if((m=t.match(/^(?:把)?(?:音量|声音)?(增加|增大|调高|提高|大|加|\+|减小|降低|调低|小|减|-)(?:了)?(\d+|一点|一些)?(?:格|级)?$/))&&(/音量|声音/.test(t)||m[2]))return request('set_volume',{delta:(/^(减小|降低|调低|小|减|-)$/.test(m[1])?-1:1)*(/^\d+$/.test(m[2])?Number(m[2]):2)});
 if((m=t.match(/^(快进|快退|后退)(\d+)(秒|分钟)?$/)))return request('seek',{delta:(m[1]==='快进'?1:-1)*Number(m[2])*(m[3]==='分钟'?60:1)});
 if((m=t.match(/^(?:跳到|跳转到|定位到|播放到)(?:(\d+)[:：分])?(\d+)秒?$/)))return request('seek',{seconds:Number(m[1]||0)*60+Number(m[2])});
 if((m=t.match(/^(?:设置)?(?:睡眠)?定时(\d+)分(?:钟)?$/))||(m=t.match(/^(\d+)分钟后(?:暂停|停止)(?:播放)?$/)))return request('set_sleep',{minutes:Number(m[1])});
 if((m=t.match(/^(?:播放)?队列第(\d+)首$/)))return request('queue',{action:'play',index:Number(m[1])});
 if((m=t.match(/^(?:打开|进入|显示|切换到|回到|返回)(.+?)(?:页面|界面)?$/))&&Object.hasOwn(pages,m[1]))return request('open_page',{page:pages[m[1]]});
 if((m=t.match(/^(?:把)?bbe(?:音效)?(?:开到|调到|设为|切换到|切到|第)?第?([0-3零一二两三])档?$/)))return request('set_bbe',{level:Number(m[1].replace('两','二').replace(/[零一二三]/,d=>'零一二三'.indexOf(d)))});
 if((m=t.match(/^(开启|启用|打开|关闭|取消|关掉)(静音|单曲循环|循环|随机播放|随机|降噪|升频|环绕声|sur|bbe|时钟|暗屏|eq|均衡器)$/))){
  const enabled=/^开|^启/.test(m[1]),target=m[2];
  if(target==='静音')return request('set_volume',{muted:enabled});
  if(target==='bbe')return request('set_bbe',{level:enabled?1:0});
  if(target==='eq'||target==='均衡器')return request('set_eq',{enabled});
  if(/循环|随机/.test(target))return request('set_mode',{[target.includes('循环')?'repeat':'shuffle']:enabled});
  if(/时钟|暗屏/.test(target))return request('set_display',{[target==='时钟'?'clock':'dim']:enabled});
  return request('set_dsp',{effect:target==='降噪'?'noise':target==='升频'?'upsample':'surround',enabled});
 }
 if((m=t.match(/^(?:切换到|切换|开启|使用|设为)?(人声|摇滚|爵士|平直|vocal|rock|jazz|flat)(?:预设|模式|eq)$/)))return request('set_eq',{preset:({人声:'vocal',摇滚:'rock',爵士:'jazz',平直:'flat'})[m[1]]||m[1],enabled:true});
 if(/^(?:把|让|加强|增强|提升|调节|调低|减少)?(?:低音|低频|人声|高音|齿音)(?:加强|增强|靠前|更清晰|清晰|有点闷|太重|太多|柔和|刺耳|少)?(?:一点|一些)?(?:[，,]?(?:别失真|不要失真|帮我调一下))?$/.test(t)){
  const {gains,preamp}=talkTune(t).eq;
  return request('set_eq',{gains,preamp,enabled:true});
 }
 if((m=q.match(/^(搜索|搜一下|查找|找歌|播放|我想听|放一首|加入队列|下一首播放)\s*[:：]?\s*(.+)$/))&&!/[，。！？,;；?]|然后|并且|接着/.test(m[2])){
  const query=m[2].replace(/的(?:歌|歌曲|音乐)$/,'').trim();
  if(!query)return;
  if(m[1]==='加入队列'||m[1]==='下一首播放')return request('queue',{action:m[1]==='加入队列'?'add':'next',query});
  return /播放|想听|放一首/.test(m[1])?request('play_music',{query,all:/的(?:歌|歌曲|音乐)$/.test(m[2])}):request('search_music',{query});
 }
}
const readOnly=new Set(['get_status','search_music','list_outputs']);
const isRead=({name,args})=>readOnly.has(name)||(name==='queue'&&args.action==='list');
const labels={transport:'播放控制',set_volume:'音量',seek:'跳转',set_mode:'播放模式',set_sleep:'睡眠定时',play_music:'点歌',queue:'队列',favorite:'收藏',set_eq:'调音',undo_eq:'撤销调音',set_bbe:'BBE 灯效预览',set_dsp:'DSP',open_page:'打开页面',set_display:'显示',set_segment:'区间循环',set_output:'切换输出'};
const fields={value:'等级',delta:'增减',muted:'静音',enabled:'开启',action:'操作',minutes:'分钟',seconds:'秒',preset:'预设',preamp:'前级 dB',gains:'各频段 dB',repeat:'循环',shuffle:'随机',query:'关键词',all:'全部',page:'页面',index:'序号',level:'档位',engine:'引擎',exclusive:'独占',effect:'效果',dim:'暗屏',clock:'时钟',timeMode:'时间模式',spectrum:'频谱',start:'起点',end:'终点',clear:'清除'};
function describe({name,args}){
 const details=Object.entries(args).map(([k,v])=>(fields[k]||k)+' '+(typeof v==='boolean'?(v?'是':'否'):JSON.stringify(v)));
 return [labels[name]||name,...details].join(' · ');
}
function propose(text,label,run){
 const id=crypto.randomUUID();
 pending.set(id,{until:Date.now()+120000,run});
 return {text,confirmation:{id,label}};
}
async function confirm(id){
 const job=pending.get(id);pending.delete(id);
 if(!job||job.until<Date.now())return {text:'操作已过期，请重新发送指令。'};
 try{return {text:await job.run()}}catch(error){return {text:'未完成操作 · '+error.message}}
}
function cleanLibrary(){
 const {content,library}=localTalkReply('整理曲库标签');
 if(!library)return {text:content};
 const tracks=diskLibrary.tracks;
 return propose(content+'\n将去掉标签首尾和重复空格，原音乐文件保持不变。','确认整理 '+library.operations.length+' 首',()=>{
  if(tracks!==diskLibrary.tracks)return '曲库已更新，请重新检查。';
  confirmLibraryProposal(library);
  return '已整理 '+library.operations.length+' 首歌曲的播放器标签。';
 });
}
async function runAll(actions,signal){
 const replies=[];
 for(const action of actions){
  if(signal?.aborted){replies.push('已停止后续操作。');break}
  const result=await control.execute(action.name,action.args);
  replies.push(result.message);
  if(!result.ok)break;
 }
 return replies.join('\n');
}
function askBefore(actions){
 const state=control.snapshot(),track=playback.current;
 const warning=actions.some(a=>a.name==='set_output')?'\n切换输出可能暂停播放或旁路 EQ。':'';
 return propose('待确认，尚未执行\n'+actions.map(describe).join('\n')+warning,'确认执行',()=>{
  const current=control.snapshot();
  if(track!==playback.current||current.volume!==state.volume&&actions.some(a=>a.name==='set_volume'))return '播放状态已变化，请重新发送指令。';
  return runAll(actions);
 });
}
function remoteData(value){
 // Keep local paths, device identifiers and credentials out of model requests.
 return JSON.parse(JSON.stringify(value,(key,item)=>{
  if(/^(?:id|path|uri|url|deviceId|apiKey|token|cover|artwork|sourcePath|filePath)$/i.test(key))return;
  if(typeof item==='string')return item.slice(0,500).replace(/(?:[a-z]:[\\/]|file:|content:|\/storage\/|\/sdcard\/)\S+/gi,'[本地媒体]');
  return item;
 }));
}
async function modelReply(text,{signal,onProgress}){
 if(!window.musicAI?.control)throw new Error('当前版本未连接模型控制接口。');
 const messages=[...history,{role:'user',content:text}];
 const tools=control.tools;
 const remember=answer=>{
  history.push({role:'user',content:text},{role:'assistant',content:answer.slice(0,1400)});
  if(history.length>6)history.splice(0,2);
  return {text:answer};
 };
 for(let round=0;round<4;round++){
  signal?.throwIfAborted();
  const id=crypto.randomUUID(),cancel=()=>window.musicAI.cancel(id).catch(()=>{});
  signal?.addEventListener('abort',cancel,{once:true});
  let answer;
  try{
   onProgress?.(round?'正在核对播放器信息…':'正在分析请求…');
   answer=await window.musicAI.control({id,messages,tools,context:remoteData(control.snapshot())});
  }finally{signal?.removeEventListener('abort',cancel)}
  signal?.throwIfAborted();
  const calls=answer.tool_calls||[];
  if(!calls.length)return remember(answer.content.trim()+'\n本次仅回答，未更改播放器。');
  const actions=calls.map(call=>{
   const name=call.function.name,args=JSON.parse(call.function.arguments);
   if(!tools.some(t=>t.name===name)||!args||typeof args!=='object'||Array.isArray(args))throw new Error('模型返回了无效操作。');
   return request(name,args);
  });
  const changes=actions.filter(action=>!isRead(action));
  if(changes.length){
   if(changes.some(a=>!Object.hasOwn(labels,a.name))||JSON.stringify(changes).length>2000)throw new Error('操作过多或不支持，请拆分指令。');
   return askBefore(changes);
  }
  messages.push({role:'assistant',content:answer.content||'',tool_calls:calls});
  for(const [i,action] of actions.entries()){
   signal?.throwIfAborted();
   const result=await control.execute(action.name,action.args);
   const body=JSON.stringify(remoteData(result));
   messages.push({role:'tool',tool_call_id:calls[i].id,content:body.length<=12000?body:JSON.stringify({truncated:true,summary:body.slice(0,6000)})});
  }
 }
 throw new Error('查询次数已达上限，请缩小范围。');
}
async function ask(raw,options={}){
 const text=String(raw||'').trim();
 pending.clear();
 if(!text||text.length>2000)return {text:'请输入 1 至 2000 字的播放器指令。'};
 if(options.signal?.aborted)return {text:'已停止。'};
 if(/^(帮助|能做什么|你能做什么|指令)[？?]?$/.test(text))return {text:'试试「播放 周杰伦的歌」「音量调到 18」「人声更清晰」「撤销上次调音」「30 分钟后暂停」「信号信息」「播放队列」「整理曲库」。多条口令可用“然后”连接。'};
 if(/^(?:请|帮我)?(?:整理|检查)(?:音乐库|曲库)(?:标签)?[。！]?$/.test(text))return cleanLibrary();
 const actions=text.split(/(?:[，,。；;]?\s*(?:然后|再帮我|接着)\s*|[；;])/).map(parse);
 if(actions.length<=6&&actions.every(Boolean)){
  if(actions.some(({name,args})=>name==='set_volume'&&(args.value>32&&args.value<=40||args.delta>6)))return askBefore(actions);
  return {text:await runAll(actions,options.signal)};
 }
 await ready;
 if(localMode())return {text:'本地助手未识别这条指令。输入「帮助」查看示例，或在设置中连接支持工具调用的模型。'};
 return modelReply(text,options);
}
window.receiverAssistant=Object.freeze({ask,mode,confirm,cancel:id=>pending.delete(id)});
})();
