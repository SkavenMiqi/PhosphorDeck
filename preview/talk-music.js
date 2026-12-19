// Keep the most recent complete turns, including the full question and its attachments.
function talkWindow(messages){
 const recent=[];let cost=0,start=0;
 for(let i=messages.length-1;i>=0&&recent.length<16;i--){
  const {role,content,interrupted}=messages[i];
  if(interrupted)continue;
  if(cost+content.length>60000)break;
  cost+=content.length;recent.unshift({role,content});
  if(role==='user')start=recent.length;
 }
 return recent.slice(recent.length-start);
}

// Alias paths only for the lifetime of this request. Remote proposals cannot target
// another file even if the library order changes while waiting for a reply.
function talkPayload(chat,question){
 const context=aiContext(),aliases=new Map();
 context.preferences=talkPrefs.enabled?talkPrefs.notes:[];
 context.steps=chat.steps||[];
 context.albumTotal=context.album.length;
 context.album=context.album.slice(0,80);
 while(context.album.length&&JSON.stringify(context).length>12500)context.album.pop();
 if(chat.catalog||/曲库|音乐库|整理.*标签|恢复.*移出/.test(question)){
  const library=context.library={total:diskLibrary.tracks.length,catalog:[],removed:[],truncated:false,
   instructions:'仅在用户要求整理时输出 JSON 代码块 {"library":{"operations":[{"action":"update","id":"T1","fields":{"album":"新专辑名"}},{"action":"remove","id":"T2"},{"action":"restore","id":"R1"}],"reason":"说明"}}。只用本次提供的 id，每首一项，remove 只移出库，restore 只恢复已移出项。目录截断时不可声称看过全部。'};
  let remaining=23000-JSON.stringify(context).length;
  function include(song,list,prefix){
   const id=prefix+(list.length+1),entry={id};
   for(const key of editableFields)entry[key]=song[key];
   const size=JSON.stringify(entry).length+1;
   if(size>remaining)return false;
   remaining-=size;aliases.set(id,song.path);list.push(entry);return true;
  }
  for(const song of removedTracks.values())if(library.removed.length>=30||!include(song,library.removed,'R'))break;
  for(const song of diskLibrary.tracks)if(library.catalog.length>=120||!include(song,library.catalog,'T'))break;
  library.truncated=library.catalog.length<library.total||library.removed.length<removedTracks.size;
 }
 return {context,aliases};
}

function validTalkEq(eq){
 return Array.isArray(eq?.gains)&&eq.gains.length===10&&eq.gains.every(n=>Number.isFinite(n)&&Math.abs(n)<=12)&&Number.isFinite(eq.preamp)&&eq.preamp>=-24&&eq.preamp<=0;
}
function parseTalkEq(content){
 for(const match of content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)){
  try{const {eq}=JSON.parse(match[1]);if(validTalkEq(eq))return eq}catch{}
 }
 return null;
}
function talkTune(text){
 const effective=text+' '+(talkPrefs.enabled?talkPrefs.notes.join(' '):'');
 const curves=[
  [/还原|平直|复位|flat/i,'平直参考','所有频段归零，先听清原来的平衡。',[0,0,0,0,0,0,0,0,0,0]],
  [/刺耳|齿音|柔和|高音太|耐听/,'柔和高频','收一点 3–6 kHz，试听时留意齿音和镲片尾音。',[0,0,0,0,0,-1,-2.5,-1.5,-1,-.5]],
  [/低音太|低频太|轰头|减.*低|少.*低/,'收紧低频','降低 60–310 Hz，听听鼓点和贝斯是否更容易分辨。',[-2.5,-2,-1,0,0,0,0,0,0,0]],
  [/低频|低音|重鼓|bass/i,'低频增强','轻推 60 Hz，略收 310 Hz，尽量给人声留出空间。',[2.5,1,-.5,0,0,0,0,0,0,0]],
  [/人声|对白|清晰|vocal/i,'人声靠前','略减低频，突出 1–3 kHz 的咬字。用熟悉的副歌对比。',[-1.5,-1,-.5,.5,1.5,2,.5,0,0,0]],
  [/摇滚|rock/i,'摇滚现场','略抬鼓点和吉他轮廓，收一点中低频。',[2,1,0,-.5,-1,1,1.5,1,0,0]],
  [/爵士|jazz/i,'爵士小编制','轻托低音提琴，保留中频并柔化高频。',[1.5,1,0,.5,0,-.5,-1,0,.5,.5]],
 ];
 const [,label,reason,gains]=curves.find(([pattern])=>pattern.test(text))||curves.find(([pattern])=>pattern.test(effective))||
  [null,'均衡起点','稍微抬高两端，收一点低中频。建议先用同一段音乐对比。',[1.5,1,-.5,-.5,0,.5,.5,1,1,0]];
 const peak=Math.max(...gains);
 return {content:`**${label}** · ${reason}\n这是按听感目标选的参考曲线，未测量音频。`,eq:{gains,preamp:peak>0?-Math.ceil(peak+1):0}};
}

function localTalkReply(question){
 const query=question.replace(/^(?:请|帮我|我想|给我|想要)*\s*(?:搜(?:索)?|找(?:一下|找|歌)?|播放|听)\s*[:：]?\s*/,'').trim();
 if(query!==question||/^(查歌|曲库|音乐库)$/.test(question)){
  const term=query===question?'':query;
  const matches=searchLibraryForAI(term);
  return {content:matches.length?`曲库里找到 ${matches.length} 首${matches.length>8?'，先列出前 8 首':''}。点曲名播放。`:diskLibrary.tracks.length?'没有匹配的曲目，请换个曲名、歌手或专辑名。':'曲库是空的。请到「全部曲目」扫描本地音乐。',tracks:matches.slice(0,8).map(song=>song.id)};
 }
 if(/调音|均衡|eq|低音|低频|高音|人声|刺耳|齿音|轰头|摇滚|爵士|柔和|平直/i.test(question))return talkTune(question);
 if(/整理|检查.*标签/.test(question)){
  const operations=[];
  for(const song of diskLibrary.tracks){
   const fields={};
   for(const key of ['title','artist','album','albumArtist']){
    const value=song[key];if(typeof value!=='string')continue;
    const clean=value.trim().replace(/[ \t]{2,}/g,' ');
    if(clean&&clean!==value&&clean.length<=500)fields[key]=clean;
   }
   if(Object.keys(fields).length)operations.push({action:'update',id:song.path,fields});
   if(operations.length===50)break;
  }
  return operations.length?{content:`找到 ${operations.length} 首标签里有多余空格的曲目。每次最多整理 50 首，只更改播放器中的标签。`,library:{operations}}:
   {content:diskLibrary.tracks.length?`检查了 ${diskLibrary.tracks.length} 首歌的曲名、歌手与专辑标签，没有发现多余空格。`:'请先到「全部曲目」扫描音乐，再检查标签。'};
 }
 if(/这首|当前|曲目|专辑|信号/.test(question)){
  const {currentSong:song,album}=aiContext();
  if(!song)return {content:'还没有选择音乐。先在「专辑资料馆」播放一首歌，再来查看曲目和专辑。'};
  const total=album.every(item=>item.duration>0)?album.reduce((n,t)=>n+t.duration,0):0;
  return {content:`**${song.title}**\n${[song.artist,song.album,song.year].filter(Boolean).join(' · ')||'本地导入'}\n${nativeMode?'WASAPI 原生输出':eqEnabled?`EQ 已开启 · 前级 ${eqPreamp} dB`:'EQ 已旁路'}`+
   (album.length?`\n专辑共 ${album.length} 首${total?' · '+time(total):''}\n`+album.slice(0,12).map((t,i)=>`${i+1}. ${t.title}  ${t.duration?time(t.duration):''}`).join('\n'):'')};
 }
 if(searchLibraryForAI(question).length)return localTalkReply('搜索 '+question);
 return {content:'本地模式可查歌、读曲目标签、整理空格和生成 EQ 参考曲线。试试「搜索 歌手名」「这首歌」「人声更清晰」。自由对话和专辑赏析请在顶部配置模型。'};
}

function currentTalkEq(){return {gains:[...eqGains],preamp:eqPreamp,enabled:eqEnabled,preset:selectedEqPreset}}
function applyTalkEq(eq){
 if(!validTalkEq(eq))throw new Error('参数超出 EQ 范围');
 if(nativeMode)throw new Error('请先在 OUT 关闭原生 WASAPI 引擎。');
 eqGains.splice(0,10,...eq.gains);eqEnabled=eq.enabled;selectedEqPreset=eq.preset;
 setPreamp(eq.preamp);applyEq();saveReceiverSettings();
}
function talkEqMeter(eq){
 const meter=textNode('div','','talk-meter');
 eq.gains.forEach((gain,i)=>{
  const hz=frequencies[i],col=textNode('div','','talk-band');
  const bar=textNode('i','');bar.style.height=Math.abs(gain)*4+'%';
  bar.className=gain<0?'cut':'boost';
  const slot=textNode('div','','talk-slot');slot.append(bar);
  col.append(textNode('b',(gain>0?'+':'')+Number(gain.toFixed(1))),slot,textNode('small',hz>=1000?hz/1000+'k':hz));
  col.title=hz+' Hz · '+gain+' dB';meter.append(col);
 });return meter;
}

function musicCards(bubble,message){
 const refresh=()=>{saveTalk();render()};
 function run(action){try{aiError='';action();refresh()}catch(error){talkDialog('无法应用',dialog=>dialog.append(textNode('p',error.message)))}}
 for(const id of message.tracks||[]){
  const song=diskLibrary.tracks.find(item=>item.path===id);if(!song)continue;
  const key=talkButton('▶  '+[song.title,song.artist].filter(Boolean).join(' / '),()=>playDisk(song),'talk-flat talk-song');
  talkLatch(key,diskLibrary.tracks[diskIndex]?.path===id);bubble.append(key);
 }
 if(validTalkEq(message.eq)){
  const {eq}=message,card=textNode('section','','talk-eq-card');
  card.append(textNode('strong',`10 BAND EQ  /  ${message.eqState||'待确认'} · 前级 ${eq.preamp} dB`),talkEqMeter(eq));
  if(!message.eqState){
   card.append(talkButton('确认应用 EQ',()=>run(()=>{
    const before=currentTalkEq();applyTalkEq({gains:eq.gains,preamp:eq.preamp,preset:'custom',enabled:true});
    message.before=before;message.eqState='已应用';
   })),talkButton('放弃',()=>{message.eqState='已放弃';refresh()}));
  }else if(message.eqState==='已应用'&&message.before){
   card.append(talkButton('恢复应用前的 EQ',()=>run(()=>{applyTalkEq(message.before);message.eqState='已还原'})));
  }
  bubble.append(card);
 }
 if(message.library){
  const {operations}=message.library,card=textNode('section','','talk-eq-card');
  card.append(textNode('strong',`音乐库 · ${operations.length} 项 / ${message.libraryState||'待确认'}`));
  if(!message.libraryState){
   for(const op of operations){
    const song=diskLibrary.tracks.find(item=>item.path===op.id)||removedTracks.get(op.id);
    const detail=Object.entries(op.fields||{}).map(([name,value])=>`${name}：「${song?.[name]??''}」 → 「${value}」`).join('\n');
    card.append(textNode('p',`${{update:'修改标签',remove:'移出音乐库',restore:'恢复到音乐库'}[op.action]}：${song?.title||'已失效'}\n${detail}`));
   }
   card.append(talkButton('确认应用音乐库变更',()=>run(()=>{confirmLibraryProposal(message.library);message.libraryState='已应用'})),talkButton('放弃方案',()=>{message.libraryState='已放弃';refresh()}));
  }
  bubble.append(card);
 }
}
