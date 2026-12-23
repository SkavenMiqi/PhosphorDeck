const fs=require('node:fs/promises');
const path=require('node:path');
const {once}=require('node:events');

// A real ID3v2.3 block in the RIFF stream; no sidecar or network artwork.
function withCover(pcm){
 const pixels=Buffer.alloc(32*32*4);
 for(let i=0;i<1024;i++)pixels.writeUInt32LE(i%32<i/32?0xff164365:0xffdd7627,i*4);
 const art=require('electron').nativeImage.createFromBitmap(pixels,{width:32,height:32}).toPNG();
 function frame(tag,value){
  const header=Buffer.alloc(10);header.write(tag);header.writeUInt32BE(value.length,4);
  return Buffer.concat([header,Buffer.from(value)]);
 }
 const tags=Buffer.concat([frame('TPE1','\0LUCIA'),frame('TYER','\0'+'1996'),frame('TCON','\0Jazz'),
  frame('APIC',Buffer.concat([Buffer.from('\0image/png\0\x03\0'),art]))]);
 const header=Buffer.alloc(18);header.write('id3 ');header.writeUInt32LE(tags.length+10,4);header.write('ID3\x03',8);
 for(let i=0;i<4;i++)header[17-i]=(tags.length>>>(i*7))&127;
 const wav=Buffer.concat([pcm,header,tags,Buffer.alloc(tags.length%2)]);wav.writeUInt32LE(wav.length-8,4);return wav;
}

// Exercise the real desktop file index, then reload the renderer to discard all JS state.
module.exports=async function verifyPlayback(contents,library,root){
 const directory=path.join(root,'试听');
 const samples=48000*8,pcm=Buffer.alloc(44+samples*2);
 pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);pcm.writeUInt32LE(16,16);
 pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(48000,24);pcm.writeUInt32LE(96000,28);
 pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(samples*2,40);
 const files=['01 归航','02 海岸线','03 & 夜航'].map((name,i)=>path.join(directory,'专辑 '+(i+1),name+'.wav'));
 await Promise.all(files.map(async (file,index)=>{await fs.mkdir(path.dirname(file),{recursive:true});await fs.writeFile(file,index===1?withCover(pcm):pcm)}));
 async function reload(){const loaded=once(contents,'did-finish-load');contents.reload();await loaded;await contents.executeJavaScript('sessionReady.then(()=>true)')}
 await reload();
 // Exercise the OS-backed File objects through the same input and isolated preload used in the UI.
 const debug=contents.debugger;debug.attach('1.3');
 try{
  const {root:doc}=await debug.sendCommand('DOM.getDocument');
  const {nodeId}=await debug.sendCommand('DOM.querySelector',{nodeId:doc.nodeId,selector:'#queue-files'});
  await contents.executeJavaScript(`const importChange=queueInput.onchange;queueInput.onchange=e=>{window.imported=importChange(e)};void 0`);
  await debug.sendCommand('DOM.setFileInputFiles',{nodeId,files:[...files,files[1]]});
  await contents.executeJavaScript('window.imported.then(()=>true)');
 }finally{debug.detach()}
 const data=await library.load(),ids=files;
 const host=require('electron').BrowserWindow.fromWebContents(contents);
 host.setContentSize(375,800);
 const result=await contents.executeJavaScript(`(${start.toString()})(${JSON.stringify(ids)})`);
 result.importIndex=data.tracks.length===3&&data.tracks.every(song=>song.sampleRate===48000&&song.duration===8);
 await contents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 const image=await contents.capturePage();if(!image.isEmpty())await fs.writeFile(path.join(root,'../queue-mobile.png'),image.resize({width:375}).toPNG());
 Object.assign(result,await contents.executeJavaScript(`(${browse.toString()})(${JSON.stringify(ids)})`));
 const archive=await contents.capturePage();if(!archive.isEmpty())await fs.writeFile(path.join(root,'../archive-mobile.png'),archive.resize({width:375}).toPNG());
 host.setContentSize(760,1000);
 Object.assign(result,await contents.executeJavaScript(`(${groupActions.toString()})(${JSON.stringify(ids)})`));
 Object.assign(result,await require('./verify-controls.cjs')(contents,root));
 const sleepUntil=await contents.executeJavaScript('setReceiverSleep(1).then(()=>receiverSleepUntil)');
 await reload();
 result.sleepReload=await contents.executeJavaScript(`musicReceiver.status().then(state=>{syncReceiverSleep(state);return receiverSleepUntil===${sleepUntil}})`);
 await contents.executeJavaScript('setReceiverSleep(0)');
 Object.assign(result,await contents.executeJavaScript(`(${resume.toString()})(${JSON.stringify(ids)},${process.argv.includes('--verify-wasapi')})`));
 const moved=path.join(directory,'海岸线 新位置.wav');await fs.rename(files[1],moved);
 await reload();
 const linked=await library.importFiles([moved],files[1]);
 Object.assign(result,await contents.executeJavaScript(`(${repair.toString()})(${JSON.stringify(ids)},${JSON.stringify(linked)})`));
 await fs.rename(files[2],files[2]+'.moved');
 Object.assign(result,await contents.executeJavaScript(`(${liveSkip.toString()})(${JSON.stringify([moved,files[2],files[0]])})`));
 await fs.rename(files[0],files[0]+'.moved');
 result.allMissing=await contents.executeJavaScript(`(async()=>{
  await toggle();return !playing&&audio.paused&&playback.staged&&page==='scan'&&!!screen.querySelector('.missing-files')&&
   !playback.loading&&JSON.parse(localStorage.getItem(sessionKey)).current===playback.current;
  })()`);
 const cue=path.join(directory,'整轨.cue');
 await fs.writeFile(cue,`TITLE "海风"\r\nPERFORMER "LUCIA"\r\nFILE "海岸线 新位置.wav" WAVE\r\n TRACK 01 AUDIO\r\n TITLE "远方"\r\n INDEX 01 00:00:00\r\n TRACK 02 AUDIO\r\n TITLE "岸边"\r\n INDEX 01 00:02:15\r\n TRACK 03 AUDIO\r\n TITLE "晚风"\r\n INDEX 01 00:06:00`);
 await library.updateCue({file:cue});await library.updateCue({file:cue});
 await library.scan('incremental',()=>{},[directory]);await reload();
 Object.assign(result,await contents.executeJavaScript(`(${cueStart.toString()})()`));
 await reload();
 Object.assign(result,await contents.executeJavaScript(`(${cueResume.toString()})(${process.argv.includes('--verify-wasapi')})`));
 const recovered=path.join(directory,'海风.wav');await fs.rename(moved,recovered);
 await reload();
 const repairSheet=await library.importFiles([recovered],moved);
 result.cueRelink=await contents.executeJavaScript(`(async()=>{
  const id=playback.current;
  if(!songsById.get(id)?.missing||diskLibrary.missingClips.length!==3||localName!=='岸边'||Math.abs(seconds-.9)>.02)return false;
  applyRelink(${JSON.stringify(moved)},${JSON.stringify(repairSheet)});await toggle();
  return playing&&playback.current===id&&activeClip.sourceId===${JSON.stringify(recovered)}&&playback.ids.length===3&&favoriteIds.has(id)&&Math.abs(audio.currentTime-3.1)<.2;
  })()`);
 const second=path.join(directory,'第二卷.wav'),multi=path.join(directory,'两卷.cue');
 await fs.writeFile(second,pcm);await library.importFiles([second]);
 await fs.writeFile(multi,`TITLE "两卷"
FILE "${path.basename(recovered)}" WAVE
 TRACK 01 AUDIO
 INDEX 01 00:06:00
FILE "${path.basename(second)}" WAVE
 TRACK 02 AUDIO
 INDEX 01 00:01:30
 TRACK 03 AUDIO
 INDEX 01 00:05:30`);
 const catalog=await library.updateCue({file:multi});
 const parts=catalog.cues.find(sheet=>sheet.title==='两卷').tracks.map(track=>track.id);
 await contents.executeJavaScript(`installLibrary(${JSON.stringify(catalog)})`);
 Object.assign(result,await contents.executeJavaScript(`(${cueEdges.toString()})(${JSON.stringify(parts)},${JSON.stringify(second)},${process.argv.includes('--verify-wasapi')})`));
 return result;
};

async function cueEdges(parts,second,wasapi){
 const result={},ids=playback.ids.slice();repeat=shuffle=audio.loop=false;
 async function until(check,label){
  const deadline=performance.now()+3000;
  while(!check()){
   if(performance.now()>deadline)throw new Error(label+' '+JSON.stringify({id:playback.current,seconds,playing,staged:playback.staged,media:audio.currentTime,error:playback.error}));
   await new Promise(resolve=>setTimeout(resolve,20));
  }
 }
 function transition(check){
  return new Promise((resolve,reject)=>{
   const limit=setTimeout(()=>{audio.removeEventListener('playing',onPlay);reject(new Error('CUE 边界等待失败 '+localName+' / '+seconds))},3000);
   function onPlay(){if(check()){audio.removeEventListener('playing',onPlay);clearTimeout(limit);setTimeout(resolve,0)}}
   audio.addEventListener('playing',onPlay);
  });
 }
 await startQueued(ids[0]);toggle();await seek(2.16);
 await new Promise(resolve=>setTimeout(resolve,350));
 result.cuePausedBoundary=!playing&&audio.paused&&playback.current===ids[0]&&Math.abs(seconds-2.16)<.02;
 const resumed=transition(()=>playback.current===ids[1]);await toggle();await resumed;toggle();
 result.cueResumeBoundary=playback.current===ids[1]&&seconds<.5&&!playing;
 repeat=true;await startQueued(ids[0]);const revision=playback.revision;
 const looped=transition(()=>playback.current===ids[0]&&playback.revision>revision&&audio.currentTime<.5);
 await seek(2.05);await looped;toggle();
 result.cueRepeat=playback.current===ids[0]&&seconds<.5&&!playing;
 repeat=false;await startQueued(ids[2]);
 await seek(1.85);await until(()=>playback.staged,'CUE 队列末尾未停止');
 const saved=JSON.parse(localStorage.getItem(sessionKey));
 result.cueQueueEnd=!playing&&audio.paused&&playback.current===ids[2]&&seconds===2&&!activeClip&&saved.current===ids[2]&&saved.seconds===2;
 await toggle();
 result.cueQueueReplay=playing&&playback.current===ids[2]&&seconds<.5&&audio.currentTime>=6&&audio.currentTime<6.5;
 // Only queue two tracks. The first ends at physical EOF, the second inside a different file.
 playback.ids=parts.slice(0,2);await startQueued(parts[0]);
 const before=playback.revision;
 await seek(1.85);await until(()=>playback.current===parts[1]&&!playback.loading&&playing,'CUE 跨文件切换失败');
 result.cueCrossFile=playback.revision===before+1&&activeClip.sourceId===second&&audio.currentSrc===activeClip.url&&
  Math.abs(playbackDuration-4)<.01&&seconds<.5&&audio.currentTime>=1.39&&audio.currentTime<1.9;
 await seek(3.85);await until(()=>playback.staged,'CUE 文件内末轨未停止');
 result.cueInternalEnd=!playing&&audio.paused&&playback.current===parts[1]&&seconds===4&&Math.abs(audio.currentTime-5.4)<.15&&playback.revision===before+1;
 if(wasapi){
  await switchNativeMode();await startQueued(parts[0],1.75);const revision=playback.revision;
  await until(()=>playback.current===parts[1]&&!playback.loading&&playing,'WASAPI 跨文件切换失败');
  const state=await nativeAudio.status();
  result.cueNativeCrossFile=playback.revision===revision+1&&state.driver==='wasapi'&&state.path===second&&state.position>=1.39&&state.position<3&&seconds<1.6&&playbackDuration===4;
  await seek(3.85);await until(()=>playback.staged,'WASAPI 分轨末尾未停止');
  result.cueNativeQueueEnd=!playing&&playback.current===parts[1]&&seconds===4&&playback.revision===revision+1;
  await switchNativeMode();
 }
 playback.ids=ids;
 await clearSegment();await startQueued(ids[1]);toggle();await seek(.9);return result;
}

async function cueStart(){
 const result={};page='scan';render();
 result.cueInventory=diskLibrary.cues.length===1&&document.querySelectorAll('.cue-sheet').length===1&&diskLibrary.tracks.length===4;
 await document.querySelector('.cue-sheet .key').onclick();
 result.cueStart=playing&&localName==='远方'&&playback.ids.length===3&&playbackDuration===2.2&&currentAlbumTracks().length===3;
 const advanced=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error('分轨没有自动切换：'+[localName,seconds,audio.currentTime,playback.error])),3000);
  const first=playback.current;
  // Seeking may fire another 'playing' on the first track before its boundary.
  audio.addEventListener('playing',function onPlay(){
   if(playback.current===first)return;
   audio.removeEventListener('playing',onPlay);clearTimeout(timeout);
   const point={localName,media:audio.currentTime,seconds};
   // Let audio.play() settle before pausing. Hidden windows throttle animation frames.
   setTimeout(()=>resolve(point),0);
  });
 });
 await seek(1.95);const point=await advanced;
 result.cueBoundary=point.localName==='岸边'&&point.media>=2.19&&point.media<2.7&&point.seconds<.5&&playing||point;
 toggle();await seek(1.25);favoriteSong(playback.current);
 result.cueSeek=Math.abs(audio.currentTime-3.45)<.02&&Math.abs(playbackDuration-3.8)<.01&&document.querySelector('#elapsed').dataset.readout==='00:01'||{localName,seconds,playing,media:audio.currentTime,playbackDuration};
 return result;
}
async function cueResume(wasapi){
 const result={};
 result.cueRestore=playback.staged&&!playing&&localName==='岸边'&&favoriteIds.has(playback.current)&&Math.abs(seconds-1.25)<.02||{localName,seconds,playing,staged:playback.staged};
 await toggle();result.cueWebResume=playing&&audio.currentTime>=3.44&&audio.currentTime<3.9&&Math.abs(seconds-1.25)<.5;
 if(wasapi){
  await switchNativeMode();await toggle();
  await new Promise(resolve=>setTimeout(resolve,700));await pollNative();
  result.cueNative=playing&&nativePath===activeClip?.sourceId&&Math.abs(playbackDuration-3.8)<.01&&seconds>=1.24&&seconds<2.6&&recentIds[0]===playback.current||{localName,seconds,playing,playbackDuration,nativeState};
  await seek(3.55);
  await new Promise(resolve=>setTimeout(resolve,1500));await pollNative();
  result.cueNativeBoundary=playing&&localName==='晚风'&&seconds<1.9&&playbackDuration===2||{localName,seconds,playing,playbackDuration,nativeState};
  await switchNativeMode();
 }
 await startQueued(playback.ids[1]);toggle();await seek(.9);return result;
}

async function browse(ids){
 const result={},source=audio.currentSrc;
 const click=(selector,title)=>[...screen.querySelectorAll(selector)].find(key=>key.textContent===title).click();
 const search=query=>{const box=screen.querySelector('.search');box.value=query;box.dispatchEvent(new Event('input'))};
 page='tracks';render();search('HAIANXIAN');
 result.fullPinyin=screen.querySelectorAll('.record-title').length===1&&screen.querySelector('.record-title').textContent.includes('海岸线');
 search('hax lucia');
 result.initials=screen.querySelectorAll('.record-title').length===1&&localTalkReply('搜索 hax').tracks?.[0]===ids[1];
 search('航');click('.record-tabs .key','多选');click('.selection-controls .key','全选结果');
 result.batchSelection=screen.querySelectorAll('.record-title[aria-pressed=true]').length===2&&document.body.scrollWidth<=innerWidth;
 click('.selection-controls .key','收藏');
 result.batchFavorites=ids.every(id=>favoriteIds.has(id))&&screen.querySelector('.selection-controls .key').ariaPressed==='true';
 click('.selection-controls .key','取消收藏');click('.selection-controls .key','加入队尾');
 result.batchAppend=page==='playlist'&&favoriteIds.size===1&&playback.ids.join()===[ids[1],ids[0],ids[2]].join()&&audio.paused&&source===audio.currentSrc;
 page='albums';render();
 result.shelfModes=[['歌手','LUCIA'],['流派','Jazz'],['年代','1990 年代'],['文件夹','专辑 2'],['专辑','专辑 2']].every(([key,name])=>{
  click('.shelf-tabs .key',key);
  return screen.querySelectorAll('.shelf-tabs [aria-pressed=true]').length===1&&screen.querySelector('.shelf-tabs [aria-pressed=true]').textContent===key&&
   screen.querySelector('.shelf-current .shelf-label b')?.textContent===name;
 });
 search('hax');screen.querySelector('.shelf-current summary').click();
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 click('.shelf-tabs .key','流派');click('.shelf-tabs .key','专辑');
 result.shelfRestore=!!screen.querySelector('details[open] .record-title')&&screen.querySelector('.search').value==='hax'&&screen.querySelectorAll('details').length===1;
 search('');
 const image=screen.querySelector('.shelf-current img');
 await new Promise(resolve=>{
  if(image.naturalWidth)return resolve();
  const timer=setTimeout(resolve,2400);image.addEventListener('load',()=>{clearTimeout(timer);resolve()},{once:true});
 });
 if(image.naturalWidth)await image.decode();
 result.embeddedCover=image.naturalWidth===32&&getComputedStyle(image).opacity==='1'&&image.src.startsWith('data:image/jpeg;')&&!JSON.stringify(diskLibrary).includes('base64');
 result.shelfMobile=document.body.scrollWidth<=innerWidth&&audio.paused&&audio.currentSrc===source&&seconds===3.25;
 await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 return result;
}

async function groupActions(ids){
 const result={};
 const second=screen.querySelector('.shelf-current');
 result.shelfWide=second.open&&document.body.scrollWidth<=innerWidth&&Math.abs(innerWidth-760)<=1;
 const actions=second.querySelectorAll('.record-tabs .key');
 await actions[0].onclick();
 result.shelfPlay=playing&&playback.current===ids[1]&&playback.ids.length===1;
 toggle();await seek(3.25);
 const first=screen.querySelector('details');first.open=true;first.dispatchEvent(new Event('toggle'));
 first.querySelectorAll('.record-tabs .key')[1].click();
 result.shelfAppend=page==='playlist'&&playback.ids.join()===[ids[1],ids[0]].join()&&!playing&&Math.abs(audio.currentTime-3.25)<.02;
 page='tracks';render();screen.querySelector('.record-tabs [aria-label="多选曲目"]').click();
 screen.querySelector('.selection-controls .key').click();
 screen.querySelector('.selection-controls .key:last-child').click();
 document.querySelector('.talk-dialog input').value='两首归航';document.querySelector('.talk-dialog .key').click();
 result.selectionPlaylist=savedPlaylists[0]?.name==='两首归航'&&savedPlaylists[0].ids.join()===[ids[0],ids[2]].join()&&!playing;
 storePlaylists(savedPlaylists.slice(1));editQueue([ids[1],ids[0],ids[2]]);
 return result;
}

async function start(ids){
 const result={};
 if(playback.ids.join()!==ids.join()||!playing)throw new Error('文件选择器导入失败：'+playback.error);
 await next(1);
 if(!playing)throw new Error('无法播放磁盘测试文件：'+playback.error);
 toggle();await seek(3.25);setVolume(14);repeat=true;audio.loop=true;shuffle=true;
 const src=audio.currentSrc;page='tracks';render();favoriteSong(ids[1]);
 enqueue(ids[0],true);openQueue();
 result.queueEdit=audio.currentSrc===src&&Math.abs(audio.currentTime-3.25)<.05&&playback.ids.join() === [ids[1],ids[0],ids[2]].join();
 result.queueUI=document.querySelectorAll('.record-row').length===3&&document.querySelectorAll('.record-title[aria-pressed=true]').length===1&&!!document.querySelector('.queue-mini');
 const bounds={width:innerWidth,body:document.body.scrollWidth,mini:document.querySelector('.queue-mini').getBoundingClientRect(),nav:document.querySelector('.navigation').getBoundingClientRect()};
 result.queueMobile=bounds.body<=bounds.width&&Math.abs(bounds.width-375)<=1&&bounds.mini.width>0&&bounds.mini.right<=bounds.nav.left&&bounds.nav.right<=innerWidth&&bounds.mini.bottom<=innerHeight||bounds;
 screen.querySelectorAll('.record-tabs .key')[2].click();screen.querySelectorAll('.record-tabs')[1].firstElementChild.click();
 document.querySelector('.talk-dialog input').value='深夜试音';document.querySelector('.talk-dialog .key').click();
 result.saveNamedList=screen.querySelector('.saved-list summary').textContent.includes('深夜试音')&&audio.paused&&document.body.scrollWidth<=innerWidth;
 openQueue();
 const old=diskLibrary;installLibrary({...old,tracks:[old.tracks[1],old.tracks[0],old.tracks[2]]});
 result.queueStableIdentity=diskLibrary.tracks[diskIndex].path===ids[1];
 return result;
}
async function resume(ids,testOutput){
 const result={};
 result.coldRestore=audio.paused&&!playing&&localName==='02 海岸线'&&Math.abs(seconds-3.25)<.05&&volume===14&&repeat&&shuffle;
 result.savedOrder=playback.ids.join()===[ids[1],ids[0],ids[2]].join()&&favoriteIds.has(ids[1])&&recentIds[0]===ids[1];
 result.listRestore=savedPlaylists[0]?.name==='深夜试音'&&savedPlaylists[0].ids.join()===playback.ids.join();
 repeat=shuffle=audio.loop=false;await toggle();
 result.resumeAudio=playing&&!audio.paused&&audio.currentTime>=3.15&&audio.currentTime<4.5;
 const position=audio.currentTime;await switchNativeMode();
 result.stageNative=playback.staged&&nativeMode&&audio.paused&&!playing&&Math.abs(seconds-position)<.2;
 if(testOutput){
  await toggle();
  await new Promise(resolve=>setTimeout(resolve,1000));
  result.nativeResume=playing&&nativeState?.driver==='wasapi'&&seconds>=position-.1&&seconds<position+2&&nativePath===ids[1];
 }
 const lastPosition=seconds;await switchNativeMode();await toggle();
 result.switchBack=playing&&!nativeMode&&audio.currentTime>=lastPosition-.1&&audio.currentTime<lastPosition+.6;
 page='tracks';render();
 const search=screen.querySelector('.search');search.value='海岸';search.dispatchEvent(new Event('input'));
 search.focus();await next(1);
 result.queueTransport=page==='tracks'&&diskLibrary.tracks[diskIndex].path===ids[0]&&!audio.paused&&screen.querySelector('.search').value==='海岸'&&document.activeElement===screen.querySelector('.search')||{page,diskIndex,paused:audio.paused,query:screen.querySelector('.search')?.value,focus:document.activeElement.className};
 await removeQueued(ids[0]);result.removeCurrent=playback.current===ids[2]&&playing&&diskLibrary.tracks.length===3;
 const ended=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(new Error('队列末尾未停止')),3000);
  audio.addEventListener('ended',()=>{clearTimeout(timeout);resolve()},{once:true});
 });
 await seek(audio.duration-.25);await ended;result.queueEnd=!playing&&audio.paused&&seconds===8;
 await startQueued(ids[1]);toggle();await seek(1.5);
 return result;
}
async function liveSkip([first,missing,last]){
 const result={};
 await next(1);
 result.liveMissing=playing&&!audio.paused&&playback.current===last&&diskLibrary.tracks[diskIndex]?.path===last&&
  !!songsById.get(missing)?.missing&&playback.ids.includes(missing)&&!!screen.querySelector('.queue-warning');
 await next(-1);
 result.skipBack=playback.current===first&&!audio.paused;
 playback.ids=[last];await startQueued(last);toggle();stageCurrent(1.5);
 return result;
}
async function repair(ids,linked){
 const result={};
 result.missingResume=!playing&&playback.current===ids[2]&&seconds===0&&!!playback.error;
 page='scan';render();result.repairUI=!!screen.querySelector('.missing-files button');
 applyRelink(ids[1],linked);
 const id=linked.ids[0];result.relinkState=playback.ids.join()===[id,ids[2]].join()&&favoriteIds.has(id)&&!favoriteIds.has(ids[1])&&recentIds.includes(id);
 await next(-1);result.relinkedAudio=playing&&localName==='海岸线 新位置'&&audio.duration===8;
 openQueue();const source=audio.currentSrc;
 screen.querySelector('.queue-strip .key').click();
 result.clearUpcoming=playback.ids.length===1&&playback.current===id&&source===audio.currentSrc&&playing;
 queueTab='saved';render();
 const list=screen.querySelector('.saved-list');list.open=true;list.dispatchEvent(new Event('toggle'));
 await list.querySelector('.disk-song').onclick();
 result.listReplay=playing&&playback.ids.join()===[id,ids[0],ids[2]].join()&&playback.current===id&&queueTab==='queue';
 const move=screen.querySelector('.record-row:nth-child(3) button:nth-child(2)');move.click();
 result.listIndependent=playback.ids.join()===[id,ids[2],ids[0]].join()&&savedPlaylists[0].ids.join()===[id,ids[0],ids[2]].join()&&playing;
 return result;
}
