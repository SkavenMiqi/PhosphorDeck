// The panel and model share this allowlist. Only public metadata crosses the
// boundary. File names used as IDs, paths, bridge objects and credentials stay here.
(() => {
'use strict';
const tools = [], handlers = new Map();
const choice = (...values) => ({type:typeof values[0] === 'number' ? 'integer' : 'string',enum:values});
const integer = (minimum,maximum) => ({type:'integer',minimum,maximum});
const flag = {type:'boolean'}, number = {type:'number'};
const query = {type:'string',minLength:1,maxLength:240};
const paging = {offset:integer(0,1000000),limit:integer(1,50)};
const sections = {queue:'播放队列',album:'当前专辑',recent:'最近播放',favorites:'我的收藏',playlists:'歌单'};
const pages = {player:'播放器',albums:'专辑库',tracks:'全部曲目',queue:'播放队列',eq:'均衡器',dsp:'音频处理',output:'输出设备',info:'信号信息',scan:'扫描管理',ai:'音乐对话'};
const presets = {flat:'平直',rock:'摇滚',jazz:'爵士',vocal:'人声'};
const timeLabels = {elapsed:'已播时间',remaining:'剩余时间',total:'总时长',album:'专辑剩余'};
const undo = [];
const ok = (message,data) => ({ok:true,message,data});
function check(condition,message){if(!condition)throw new Error(message)}
function tool(name,description,properties,required,run){
  const parameters = {type:'object',properties,required,additionalProperties:false};
  tools.push({name,description,parameters});
  handlers.set(name,{parameters,run});
}
function valid(value,schema){
  if(schema.enum)return schema.enum.includes(value);
  if(schema.type==='array')return Array.isArray(value) && value.length===schema.minItems &&
    Array.from(value).every(item=>valid(item,schema.items));
  if(schema.type==='string')return typeof value==='string' && value.trim().length>0 && value.length<=schema.maxLength;
  if(schema.type==='boolean')return typeof value==='boolean';
  return Number.isFinite(value) && (schema.type!=='integer'||Number.isInteger(value)) &&
    value>=(schema.minimum??-Infinity) && value<=(schema.maximum??Infinity);
}
function safeError(message){
  return String(message||'').replace(/(?:[a-z]:[\\/]|(?:file|content|blob|https?):|\/(?:storage|data|media)\/).*/i,'（本地资源）').slice(0,200);
}
async function execute(name,args={}){
  try{
    const handler=handlers.get(name);
    check(handler,'不支持此播放器操作。');
    const {properties,required}=handler.parameters;
    check(args && Object.getPrototypeOf(args)===Object.prototype,'操作参数无效。');
    for(const key of required)check(Object.hasOwn(args,key),'缺少参数 '+key);
    for(const [key,value] of Object.entries(args)){
      check(Object.hasOwn(properties,key) && valid(value,properties[key]),'参数无效或超出范围：'+key);
    }
    await sessionReady;
    return await handler.run(args);
  }catch(error){return {ok:false,message:safeError(error.message)||'操作失败。'}}
}

function metadata(song){
  if(!song)return null;
  const {title,artist,album,year,track,disc,duration,sampleRate,bitrate,bitDepth,channels,genres}=song;
  const ext=(song.sourceId||song.path||'').match(/\.([a-z0-9]{2,5})$/i)?.[1];
  return {title,artist,album,year,track,disc,duration,sampleRate,bitrate,bitDepth,channels,
    genres:genres?.slice(0,5),format:song.format||ext?.toUpperCase(),missing:!!song.missing};
}
function snapshot(){
  const song=songsById.get(playback.current)||diskLibrary.tracks[diskIndex];
  const phone=!!window.AndroidMedia;
  let pcm;
  if(phone && AndroidMedia.spectrum)try{pcm=JSON.parse(AndroidMedia.spectrum())}catch{}
  const engine=phone?'Android Media3':nativeMode?'mpv / WASAPI':'Web Audio';
  const rate=phone?pcm?.srcOutput||pcm?.sampleRate:nativeMode?nativeState?.output?.samplerate:audioContext?.sampleRate;
  const device=nativeDevices.find(item=>item.id===nativeSettings.device)?.name;
  const output={engine,sampleRate:rate||null,processingRate:phone?pcm?.processingRate:nativeMode?undefined:internalRate,
    clipped:pcm?.clipped,device:nativeMode?device||(nativeSettings.device==='auto'?'自动':null):'系统输出',
    exclusiveRequested:nativeMode&&nativeSettings.exclusive,format:nativeMode?nativeState?.output?.format:undefined,
    channels:nativeMode?nativeState?.output?.channels:undefined};
  const eq={...currentTalkEq(),frequencies:[...frequencies],bypassed:nativeMode||!eqEnabled,canUndo:undo.length>0};
  const noise=phone?pcm?.noiseEnabled??window.phoneNoise?.state().enabled:!nativeMode&&noiseEnabled;
  const dsp={bbe:window.deckControls?.getBbe()??0,bbePreviewOnly:true,surround:false,surroundAvailable:false,
    noise:!!noise,upsample:!phone&&!nativeMode&&upsampleEnabled,busy:dspBusy};
  return {page:page==='playlist'?'queue':page,song:metadata(song)||(localName?{title:localName}:null),
    playing,seconds:Math.floor(seconds),duration:playbackDuration,loading:playback.loading||nativePending,
    volume,muted,repeat,shuffle,favorite:favoriteIds.has(playback.current),
    sleepMinutes:Math.max(0,Math.ceil((receiverSleepUntil-Date.now())/60000)),
    segment:{start:segmentA,end:segmentB},queue:{count:playback.ids.length,index:playback.ids.indexOf(playback.current)+1},
    library:{count:diskLibrary.tracks.length,favorites:favoriteIds.size,recent:recentIds.length,
      playlists:savedPlaylists.length,scanning:scanBusy,missing:(diskLibrary.missing?.length||0)+(diskLibrary.missingClips?.length||0)},
    eq,dsp,output,display:{dim:dimDisplay,timeMode:receiverTimeMode,
      clock:window.deckControls?.getClock(),spectrum:window.deckControls?.getSpectrum()},
    error:safeError(playback.error||nativeError||scanError)};
}
function songName(song){return song?.title ? [song.title,song.artist].filter(Boolean).join(' · ') : '未知曲目'}
function list(section,{offset=0,limit=12}){
  let items;
  switch(section){
    case 'queue':items=playback.ids;break;
    case 'album':items=currentAlbumTracks();break;
    case 'recent':items=recentIds;break;
    case 'favorites':items=[...favoriteIds];break;
    case 'playlists':items=savedPlaylists;break;
  }
  const rows=items.slice(offset,offset+limit).map((item,i)=>{
    const index=offset+i+1;
    if(section==='playlists')return {index,title:item.name,count:item.ids.length};
    const song=typeof item==='string'?songsById.get(item):item;
    return {index,title:song?.title||'无法读取',artist:song?.artist,album:song?.album,
      duration:song?.duration,missing:!song||!!song.missing,current:song?.path===playback.current};
  });
  const summary=rows.map(row=>row.index+'. '+songName(row)+(row.current?'（当前）':'')).join('\n');
  return ok(sections[section]+'共 '+items.length+' 项。'+(summary?'\n'+summary:''),{total:items.length,offset,items:rows});
}
tool('get_status','读取实际播放状态。signal 查信号链，system 查系统，列表 offset 从 0 开始。未知的位深、采样率、歌词等不可臆测。',
  {section:choice('all','signal','system',...Object.keys(sections)),...paging},[],({section='all',...params})=>{
    if(Object.hasOwn(sections,section))return list(section,params);
    const state=snapshot(),{song,output,eq,dsp}=state;
    if(section==='signal'){
      const rates=[song?.sampleRate?'源 '+song.sampleRate+' Hz':'源采样率未知',output.engine,
        output.sampleRate?'软件输出 '+output.sampleRate+' Hz':'软件输出采样率未知'];
      return ok(rates.join(' → ')+'。EQ '+(eq.bypassed?'已旁路':'开启')+'。',{song,output,eq,dsp});
    }
    if(section==='system')return ok('当前使用 '+output.engine+'。'+(state.error||'未记录播放错误。'),
      {page:state.page,output,library:state.library,display:state.display,loading:state.loading,error:state.error,
        sleepMinutes:state.sleepMinutes,platform:window.AndroidMedia?'Android':window.nativeAudio?'Windows':'浏览器'});
    const title=song?(playing?'正在播放':'已暂停')+'《'+songName(song)+'》 '+time(seconds)+' / '+time(playbackDuration):'尚未选择曲目';
    return ok(title+'。音量 '+volume+'/40'+(muted?'（静音）':'')+'，队列 '+state.queue.count+' 首。',state);
  });

async function playingResult(expected){
  // Media3 and mpv acknowledge a request before audio reaches the output.
  for(let i=0;i<12 && (!playing || expected&&playback.current!==expected) && !playback.staged;i++){
    await new Promise(resolve=>setTimeout(resolve,80));
  }
  const state=snapshot();
  check(playing && (!expected||playback.current===expected),state.error||'尚未确认播放，请检查歌曲和输出设备。');
  return ok('正在播放《'+songName(state.song)+'》。',{song:state.song,index:state.queue.index});
}
tool('transport','播放、暂停、下一首或上一首。',{action:choice('play','pause','next','previous')},['action'],async({action})=>{
  if(action==='pause'){
    if(playing||playback.loading||nativePending)await pauseReceiver();
    return ok('已暂停。');
  }
  check(playback.current||objectUrl||nativePath,'未选择歌曲，请先点歌。');
  if(action==='play'){
    if(!playing&&!playback.loading)await toggle();
    return playingResult(playback.current);
  }
  check(playback.ids.some(isPlayable),'队列中没有可播放的歌曲。');
  const before=playback.current;
  await next(action==='next'?1:-1);
  if(window.AndroidMedia&&playback.ids.length>1&&before===playback.current){
    for(let i=0;i<10&&before===playback.current;i++)await new Promise(resolve=>setTimeout(resolve,80));
    check(before!==playback.current,'暂未确认切歌。');
  }
  return playingResult();
});
tool('set_volume','设置播放器音量 value 或相对变化 delta，满量程 40。可单独设置静音 muted。',
  {value:integer(0,40),delta:integer(-40,40),muted:flag},[],args=>{
    check(Object.keys(args).length && !(args.delta!=null&&args.value!=null),'请指定音量、增减值或静音状态。');
    if(args.muted!==undefined)muted=args.muted;
    setVolume(args.value??(volume+(args.delta??0)));
    saveReceiverSettings();render();
    return ok((muted?'已静音，预设音量 ':'音量 ')+volume+' / 40。',{volume,muted});
  });
tool('seek','跳转至绝对秒数 seconds，或相对快进、快退 delta 秒。',{seconds:{...number,minimum:0},delta:number},[],async args=>{
  check((args.seconds!=null)!==(args.delta!=null),'请指定绝对或相对秒数。');
  check(playbackDuration>0,'当前没有可定位的曲目。');
  const target=Math.max(0,Math.min(playbackDuration,args.seconds??seconds+args.delta));
  await seek(target);
  check(Math.abs(seconds-target)<1,'尚未确认跳转。');
  return ok('已定位到 '+time(seconds)+'。',{seconds});
});
tool('set_mode','分别控制单曲循环 repeat 和随机播放 shuffle。顺序播放时两项都设 false。',{repeat:flag,shuffle:flag},[],args=>{
  check(Object.keys(args).length,'请指定循环或随机模式。');
  for(const name of ['repeat','shuffle']){
    if(args[name]===undefined)continue;
    if(window.AndroidMedia)phoneResultOrThrow(AndroidMedia.control(name,args[name]?1:0));
    if(name==='repeat'){repeat=args.repeat;audio.loop=repeat&&!activeClip}
    else shuffle=args.shuffle;
  }
  saveSession();render();
  return ok('单曲循环'+(repeat?'开启':'关闭')+'，随机播放'+(shuffle?'开启':'关闭')+'。',{repeat,shuffle});
});
tool('set_sleep','设置定时暂停，0 取消。',{minutes:integer(0,240)},['minutes'],async({minutes})=>{
  await setReceiverSleep(minutes);render();
  return ok(minutes?minutes+' 分钟后暂停。':'已取消睡眠定时。');
});
tool('set_segment','设置 A/B 区间循环，start 和 end 为秒数，clear=true 取消。',{start:number,end:number,clear:flag},[],async({start,end,clear})=>{
  if(clear){await clearSegment();render();return ok('已取消区间循环。')}
  check(currentTrackIdentity()&&!playback.staged&&(objectUrl||nativePath||phoneAttached),'请先播放一首歌。');
  check(start>=0&&end-start>=.5&&end<=playbackDuration,'请选择曲目内至少半秒的区间。');
  if(window.AndroidMedia)phoneResultOrThrow(AndroidMedia.setSegmentLoop(start,end));
  segmentA=start;segmentB=end;segmentTrack=currentTrackIdentity();render();
  return ok('已设置区间循环 '+segmentStatus()+'。');
});
tool('favorite','收藏或取消收藏当前曲目。',{enabled:flag},['enabled'],({enabled})=>{
  check(playback.current,'请先选择歌曲。');
  favoriteBatch([playback.current],enabled);
  return ok(enabled?'已收藏当前曲目。':'已取消收藏当前曲目。');
});

function matches(text){
  const term=canonicalText(text.trim());
  const songs=diskLibrary.tracks.filter(musicSearch(text));
  // Prefer exact title matches over tracks sharing an album name.
  const first=songs.findIndex(song=>canonicalText(song.title||'')===term);
  if(first>0)songs.unshift(...songs.splice(first,1));
  return songs;
}
tool('search_music','按曲名、歌手、专辑、拼音等查询音乐库，多个关键词用空格分隔。',{query,...paging},['query'],
  ({query,offset=0,limit=10})=>{
    const songs=matches(query);
    const items=songs.slice(offset,offset+limit).map(metadata);
    return ok('找到 '+songs.length+' 首。'+(items.length?'\n'+items.map(songName).join('\n'):''),{total:songs.length,offset,items});
  });
tool('play_music','按关键词点歌。默认播放首个匹配，all=true 用全部匹配结果作为新队列。',{query,all:flag},['query'],
  async({query,all})=>{
    const songs=matches(query).filter(song=>isPlayable(song.path));
    check(songs.length,'音乐库中未找到可播放的匹配曲目。');
    if(all)await playListFrom({ids:songs.map(song=>song.path)});
    else await playDisk(songs[0]);
    return playingResult(songs[0].path);
  });
tool('play_collection','播放当前专辑、最近播放、收藏或已保存歌单。歌单 index 从 1 开始。',{
  section:choice('album','favorites','recent','playlists'),index:integer(1,1000000)},['section'],async({section,index})=>{
  const ids=section==='album'?currentAlbumTracks().map(song=>song.path):section==='favorites'?[...favoriteIds]:
    section==='recent'?recentIds:savedPlaylists[index-1]?.ids;
  const available=ids?.filter(isPlayable);
  check(available?.length,'所选列表中没有可播放的曲目。');
  await playListFrom({ids:available});
  return playingResult(available[0]);
});
tool('queue','查看队列 list，播放指定序号 play，用曲名 query 或现有队列序号 index 安排下一首 next 或追加 add。序号从 1 开始。',
  {action:choice('list','play','next','add'),index:integer(1,1000000),query,...paging},['action'],async args=>{
    if(args.action==='list')return list('queue',args);
    check((args.index!=null)!==(args.query!=null),'请指定一个队列序号或曲名。');
    const id=args.index?playback.ids[args.index-1]:matches(args.query).find(song=>isPlayable(song.path))?.path;
    check(id&&isPlayable(id),'未找到可用曲目。');
    if(args.action==='play'){
      if(playback.ids.includes(id))await startQueued(id);
      else await playDisk(songsById.get(id));
      return playingResult(id);
    }
    check(id!==playback.current,'这首歌正在播放或已被选中。');
    const first=args.action==='next';
    enqueue(id,first);
    const index=playback.ids.indexOf(id);
    check(index>=0&&(first?index===playback.ids.indexOf(playback.current)+1:index===playback.ids.length-1),
      playback.error||'队列未更新。');
    return ok('已将《'+songName(songsById.get(id))+'》放到队列第 '+(index+1)+' 位。'+(shuffle||repeat?'循环或随机模式会影响播放顺序。':''));
  });

function writeEq(eq){
  // The Android UI records bridge failures separately. Check the native reply
  // before committing the local controls (USB bit-perfect can reject EQ).
  if(window.AndroidMedia)phoneResultOrThrow(AndroidMedia.setEq(JSON.stringify(eq)));
  applyTalkEq(eq);render();
}
tool('set_eq','设置十段 EQ。preset 与 gains 二选一。频率见 get_status，增益 ±12 dB，前级 -24 至 0 dB。提升频段时默认预留前级余量。',
  {preset:choice(...Object.keys(presets)),gains:{type:'array',items:{...number,minimum:-12,maximum:12},minItems:10,maxItems:10},
    preamp:{...number,minimum:-24,maximum:0},enabled:flag},[],args=>{
    check(!nativeMode,'WASAPI 旁路软件 EQ，请先切换到 Web Audio。');
    check(Object.keys(args).length&&!(args.preset&&args.gains),'请选择预设、增益、前级或 EQ 开关。');
    const before=currentTalkEq();
    try{
      if(args.preset)eqPreset(args.preset);
      const gains=args.gains||[...eqGains];
      const preamp=args.preamp??(args.preset||args.gains?Math.min(before.preamp,-Math.max(0,...gains)):before.preamp);
      const eq={enabled:args.enabled??true,preset:args.preset||(args.gains?'custom':before.preset),gains,preamp};
      writeEq(eq);
      undo.push(before);
      if(undo.length>12)undo.shift();
      return ok('EQ '+(eq.enabled?(presets[eq.preset]||'自定义')+'，前级 '+eq.preamp+' dB':'已旁路')+'。',currentTalkEq());
    }catch(error){
      if(args.preset){applyTalkEq(before);render()}
      throw error;
    }
  });
tool('undo_eq','撤销上一次助手 EQ 调整。',{},[],()=>{
  check(!nativeMode,'WASAPI 已旁路 EQ，请切回 Web Audio。');
  check(undo.length,'还没有可撤销的 EQ 调整。');
  writeEq(undo.at(-1));undo.pop();
  return ok('已恢复上次调音前的 EQ。',currentTalkEq());
});
tool('set_bbe','切换 BBE 面板灯效，0 关闭，1 至 3 档。仅预览，不改变声音。',{level:integer(0,3)},['level'],({level})=>{
  window.deckControls.setBbe(level);
  check(window.deckControls.getBbe()===level,'未能同步 BBE 灯效。');
  return ok('BBE 指示灯'+(level?'已切到 '+level+' 档':'已关闭')+'。仅灯效预览，声音未改变。');
});
tool('set_dsp','切换降噪或桌面升频。SUR 没有实际环绕处理。',{effect:choice('noise','upsample','surround'),enabled:flag},
  ['effect','enabled'],async({effect,enabled})=>{
    check(effect!=='surround','SUR 目前仅打开 DSP 页面，没有环绕声处理。');
    check(!nativeMode,'WASAPI 已旁路软件 DSP。');
    check(!dspBusy,'正在重采样，请稍候。');
    if(window.AndroidMedia){
      check(effect==='noise'&&window.phoneNoise,'手机仅提供过采样降噪，不支持独立升频。');
      if(snapshot().dsp.noise!==enabled)window.phoneNoise.set(enabled);
      check(snapshot().dsp.noise===enabled,window.phoneNoise.state().message||'降噪未切换。');
    }else{
      check(objectUrl&&audioContext,'请先播放本地音乐。');
      if(effect==='noise'&&noiseEnabled!==enabled)await toggleNoise();
      if(effect==='upsample'&&upsampleEnabled!==enabled)await toggleUpsample();
      check(snapshot().dsp[effect]===enabled,dspMessage||'DSP 未切换。');
    }
    return ok((effect==='noise'?'降噪':'96 kHz 软件重采样')+(enabled?'已开启。':'已关闭。'));
  });
tool('set_display','控制面板调光、时钟、时间读数与频谱显示。spectrum 0 频谱，1 峰值，2 柱状。',
  {dim:flag,clock:flag,timeMode:choice(...Object.keys(timeLabels)),spectrum:choice(0,1,2)},[],args=>{
    check(Object.keys(args).length,'请指定显示方式。');
    const messages=[];
    if(args.dim!==undefined){
      dimDisplay=args.dim;localStorage.setItem('bt-dim-display',String(dimDisplay));
      messages.push(dimDisplay?'已调暗':'已恢复亮度');
    }
    if(args.timeMode){
      receiverTimeMode=args.timeMode;localStorage.setItem('bt-time-mode',receiverTimeMode);
      messages.push(timeLabels[receiverTimeMode]);
    }
    if(args.clock!==undefined||args.timeMode){
      window.deckControls.setClock(args.clock??false);
      if(args.clock!==undefined)messages.push(args.clock?'时钟已开启':'时钟已关闭');
    }
    if(args.spectrum!==undefined){
      window.deckControls.setSpectrum(args.spectrum);
      messages.push(['频谱','峰值','柱状'][args.spectrum]+'显示');
    }
    render();return ok(messages.join('，')+'。',snapshot().display);
  });
tool('open_page','切换播放器页面。scan 只打开扫描管理，ai 打开完整对话。',{page:choice(...Object.keys(pages))},['page'],
  async args=>{
    if(args.page==='queue')openQueue();
    else if(args.page==='output'&&window.nativeAudio)await openOutput();
    else if(args.page==='ai')await openAI();
    else {page=args.page;render()}
    return ok('已打开'+pages[args.page]+'。');
  });
tool('list_outputs','查询可用的 Windows WASAPI 或 Android USB 输出设备。',{},[],async()=>{
  let devices;
  if(window.AndroidMedia){
    const usb=phoneResultOrThrow(AndroidMedia.usbStatus());
    devices=usb.devices.map((item,i)=>({index:i+1,name:item.name,
      bitPerfectRequested:!!item.preferenceBitPerfect&&item.id===usb.requestedDevice}));
  }else{
    check(window.nativeAudio,'当前仅支持系统默认输出。');
    nativeDevices=await window.nativeAudio.devices();
    devices=nativeDevices.map((item,i)=>({index:i+1,name:item.name,selected:nativeSettings.device===item.id}));
  }
  const names=devices.map(d=>d.index+'. '+d.name).join('\n');
  return ok(names||'未检测到可选设备。',{devices});
});
tool('set_output','仅 Windows。切换引擎会暂停，WASAPI 旁路软件 EQ 和 DSP。设备序号使用 list_outputs 返回的 index，独占只是请求。',
  {engine:choice('web','wasapi'),index:integer(1,1000),exclusive:flag},[],async args=>{
    check(window.nativeAudio&&!window.AndroidMedia,'请在 OUT 页面手动选择手机 USB 偏好，此操作会重置音量。');
    check(Object.keys(args).length,'请指定引擎、设备或独占模式。');
    const useNative=args.engine?args.engine==='wasapi':nativeMode;
    const configure=args.index!==undefined||args.exclusive!==undefined;
    check(!configure||useNative,'设备选择和独占请求仅适用于 WASAPI。');
    const device=args.index?nativeDevices[args.index-1]?.id:nativeSettings.device;
    check(device,'设备序号无效，请先刷新设备列表。');
    const switching=useNative!==nativeMode;
    if(switching)await switchNativeMode();
    check(nativeMode===useNative,nativeError||'未能切换输出引擎。');
    if(configure){
      const settings={device,exclusive:args.exclusive??nativeSettings.exclusive};
      try{nativeState=await window.nativeAudio.configure(settings)}
      catch(error){throw new Error((switching?'已切换引擎并暂停，但未能设置设备。':'')+error.message)}
      nativeSettings=settings;nativeError='';saveSession();
    }
    render();
    const {output}=snapshot();
    return ok('当前引擎 '+output.engine+'。'+(switching?'已暂停。':'')+(nativeMode?'软件 EQ 和 DSP 已旁路。':''),output);
  });

window.receiverControl={snapshot,execute,tools};
})();
