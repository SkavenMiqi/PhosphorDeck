const fs=require('node:fs/promises');
const path=require('node:path');

// Real mouse/key events test the click that follows a long press as well as the hold.
module.exports=async function verifyControls(contents,root){
 const {BrowserWindow}=require('electron'),host=BrowserWindow.fromWebContents(contents);
 const run=code=>contents.executeJavaScript(code).catch(error=>{console.error('Failed control check',code.slice(0,100));throw error});
 const wait=milliseconds=>new Promise(resolve=>setTimeout(resolve,milliseconds));
 const result={};
 host.setContentSize(1080,666);
 await wait(120);
 await run(`window.controlsSaved={id:playback.current,seconds,volume,muted,repeat,shuffle,mode:receiverTimeMode};page='player';render();repeat=shuffle=audio.loop=false;void 0`);
 const point=selector=>run(`(()=>{const box=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:Math.round(box.x+box.width/2),y:Math.round(box.y+box.height/2)}})()`);
 async function click(selector,hold=0){
  const center=await point(selector);
  contents.sendInputEvent({type:'mouseDown',...center,button:'left',clickCount:1});
  if(hold)await wait(hold);
  contents.sendInputEvent({type:'mouseUp',...center,button:'left',clickCount:1});
  await wait(70);
 }
 await run(`seek(.2)`);const initial=await run('playback.current');
 await click('[data-a=next]',620);
 result.longSeek=await run(`playback.current===${JSON.stringify(initial)}&&seconds>=2.19&&seconds<4.5&&audio.paused&&!document.querySelector('.receiver-held')`);
 await click('[data-a=prev]',620);
 result.longRewind=await run(`playback.current===${JSON.stringify(initial)}&&seconds<.5&&audio.paused`);
 const outside=await point('[data-a=next]');
 contents.sendInputEvent({type:'mouseDown',...outside,button:'left',clickCount:1});
 contents.sendInputEvent({type:'mouseMove',x:outside.x+80,y:outside.y});
 contents.sendInputEvent({type:'mouseUp',x:outside.x+80,y:outside.y,button:'left',clickCount:1});await wait(100);
 result.dragOutCancels=await run(`playback.current===${JSON.stringify(initial)}&&!receiverHold&&!playing`);
 const debug=contents.debugger;debug.attach('1.3');
 try{
  await debug.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:true});
  const touch=await point('[data-a=next]');
  // Chromium may defer the touchStart acknowledgement until the gesture ends.
  // Send the end without awaiting that acknowledgement or a short gesture turns into a long one.
  let started=debug.sendCommand('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[touch]});await wait(620);
  let ended=debug.sendCommand('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await Promise.all([started,ended]);await wait(100);
  result.touchHold=await run(`playback.current===${JSON.stringify(initial)}&&seconds>=1.99&&!receiverHold&&!playing`);
  const rewind=await point('[data-a=prev]'),position=await run('seconds');
  await run(`(()=>{
   const events=[],controller=new AbortController();
   window.cancelTrace={events,controller};
   for(const type of ['pointerdown','pointerup','pointercancel','lostpointercapture','touchstart','touchcancel','touchend','click','seeking','seeked']){
    document.addEventListener(type,event=>events.push({type,pointer:event.pointerId,at:Math.round(performance.now()),position:seconds,held:receiverHold?.identity}),{capture:true,signal:controller.signal});
   }
  })()`);
  started=debug.sendCommand('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rewind]});await wait(60);
  ended=debug.sendCommand('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});await Promise.all([started,ended]);await wait(530);
  result.touchCancel=await run(`(()=>{
   const {events,controller}=window.cancelTrace;controller.abort();delete window.cancelTrace;
   const down=events.find(e=>e.type==='pointerdown'),cancel=events.find(e=>e.type==='pointercancel');
   return down&&cancel&&cancel.at-down.at<450&&
    playback.current===${JSON.stringify(initial)}&&seconds===${position}&&!receiverHold&&!playing||
    {events,expected:${position},seconds,playing,held:receiverHold?.identity,current:playback.current};
  })()`);
 }finally{await debug.sendCommand('Emulation.setTouchEmulationEnabled',{enabled:false});debug.detach()}
 // No latent consumed-click flag may block a later independent click.
 await click('[data-a=next]');await wait(180);
 result.shortNext=await run(`playback.current!==${JSON.stringify(initial)}&&playing`);
 await run(`pauseReceiver();void 0`);await run(`seek(.25)`);
 await run(`document.querySelector('[data-a=next]').focus()`);
 const keyboardId=await run('playback.current');
 contents.sendInputEvent({type:'keyDown',keyCode:'Space'});await wait(620);contents.sendInputEvent({type:'keyUp',keyCode:'Space'});await wait(100);
 result.keyboardHold=await run(`playback.current===${JSON.stringify(keyboardId)}&&seconds>=2.2&&!playing`);
 contents.sendInputEvent({type:'keyDown',keyCode:'Return'});contents.sendInputEvent({type:'keyUp',keyCode:'Return'});await wait(230);
 result.keyboardShort=await run(`playback.current!==${JSON.stringify(keyboardId)}&&playing`);
 await run(`pauseReceiver();void 0`);
 await run(`document.querySelector('[data-a=next]').focus()`);
 const cancelledId=await run('playback.current');
 contents.sendInputEvent({type:'keyDown',keyCode:'Space'});contents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
 contents.sendInputEvent({type:'keyUp',keyCode:'Escape'});contents.sendInputEvent({type:'keyUp',keyCode:'Space'});await wait(100);
 result.escapeCancels=await run(`playback.current===${JSON.stringify(cancelledId)}&&!playing&&!receiverHold`);
 const cancelledPosition=await run('seconds');
 contents.sendInputEvent({type:'keyDown',keyCode:'Space'});
 await wait(60);
 await run(`window.dispatchEvent(new Event('blur'));void 0`);
 contents.sendInputEvent({type:'keyUp',keyCode:'Space'});await wait(510);
 result.blurCancels=await run(`playback.current===${JSON.stringify(cancelledId)}&&seconds===${cancelledPosition}&&!playing&&!receiverHold`);
 result.keyRepeatIgnored=await run(`(()=>{
  const key=document.querySelector('[data-a=next]');
  const emit=repeat=>key.dispatchEvent(new KeyboardEvent('keydown',{key:' ',code:'Space',bubbles:true,cancelable:true,repeat}));
  emit(false);const first=receiverHold;emit(true);emit(true);
  const valid=!!first&&receiverHold===first;finishReceiverHold(true);return valid;
 })()`);
 const redrawPoint=await point('[data-a=next]');
 contents.sendInputEvent({type:'mouseDown',...redrawPoint,button:'left',clickCount:1});await wait(60);await run('render()');await wait(520);
 contents.sendInputEvent({type:'mouseUp',...redrawPoint,button:'left',clickCount:1});await wait(100);
 result.redrawCancels=await run(`playback.current===${JSON.stringify(cancelledId)}&&!playing&&!receiverHold`);
 const dial=await point('[data-a=mute]'),oldVolume=await run('volume');
 contents.sendInputEvent({type:'mouseDown',...dial,button:'left',clickCount:1});
 contents.sendInputEvent({type:'mouseMove',x:dial.x,y:dial.y-15});
 contents.sendInputEvent({type:'mouseUp',x:dial.x,y:dial.y-15,button:'left',clickCount:1});await wait(100);
 result.dialDrag=await run(`volume===Math.min(40,${oldVolume}+5)&&!muted&&!dialDrag`);
 await click('[data-a=mute]');
 result.mute=await run(`muted&&audio.volume===0&&document.querySelector('[data-a=mute]').ariaPressed==='true'&&JSON.parse(localStorage.getItem('bt-receiver-settings')).muted`);
 await run(`setVolume(19);void 0`);
 result.mutedVolume=await run(`muted&&volume===19&&audio.volume===0`);
 await click('[data-a=mute]');
 result.unmute=await run(`!muted&&volume===19&&Math.abs(audio.volume-19/40)<.001&&document.querySelector('[data-a=mute]').ariaPressed==='false'`);
 await run(`(async()=>{await seek(2.25);receiverTimeMode='elapsed';drawSegmentTime()})()`);
 await wait(100);
 const media=await run('audio.currentTime');
 await click('.bt-read');
 result.remainingClock=await run(`receiverTimeMode==='remaining'&&document.getElementById('elapsed').dataset.readout==='00:05'&&audio.currentTime===${media}`);
 await click('.bt-read');
 result.totalClock=await run(`receiverTimeMode==='total'&&document.getElementById('elapsed').dataset.readout==='00:08'&&audio.currentTime===${media}`);
 await click('.bt-read');
 result.albumClock=await run(`receiverTimeMode==='album'&&document.querySelector('.readout').dataset.timeMode==='DISC REMAIN'&&document.getElementById('elapsed').dataset.readout==='00:05'`);
 await run(`document.querySelector('.bt-read').focus()`);contents.sendInputEvent({type:'keyDown',keyCode:'Return'});contents.sendInputEvent({type:'keyUp',keyCode:'Return'});await wait(50);
 result.clockKeyboard=await run(`receiverTimeMode==='elapsed'&&audio.currentTime===${media}&&localStorage.getItem('bt-time-mode')==='elapsed'`);
 if(!result.remainingClock||!result.clockKeyboard||!result.blurCancels)console.error('Transport state',await run('({seconds,media:audio.currentTime,playing,mode:receiverTimeMode,track:playback.current,paused:audio.paused})'),{media,cancelledPosition});
 result.unknownClock=await run(`(()=>{const old=playbackDuration;playbackDuration=0;receiverTimeMode='remaining';drawSegmentTime();const valid=document.getElementById('elapsed').dataset.readout==='--:--'&&[...document.querySelectorAll('.seven')].every(digit=>digit.querySelectorAll('i.on').length===1&&digit.querySelector('.g.on'));playbackDuration=old;receiverTimeMode='elapsed';drawSegmentTime();return !!valid})()`);
 await click('[data-a=func]');await click('[data-number="10"]');
 result.sleepDialog=await run(`document.querySelector('.talk-dialog').textContent.includes('睡眠定时')&&document.querySelector('.receiver-sleep-input input').max==='240'`);
 await run(`document.querySelector('.talk-dialog .record-tabs .key').click();void 0`);await wait(120);
 result.sleepSchedule=await run(`receiverSleepUntil>Date.now()+14*60000&&document.querySelector('.receiver-sleep').ariaPressed==='true'`);
 await run('setReceiverSleep(0)');
 result.sleepCancel=await run(`receiverSleepUntil===0&&document.querySelector('.receiver-sleep').ariaPressed==='false'`);
 await click('[data-a=func]');
 result.landscapeTracks=await run(`document.querySelectorAll('#deck-view [data-a=track]').length===12&&document.querySelectorAll('#deck-view [data-a=track][aria-pressed=true]').length===1`);
 await click('.bt-door');
 result.landscapeTray=await run(`document.querySelector('.bt-door').ariaPressed==='true'&&document.querySelectorAll('#bt-albums [data-a=album]').length>0`);
 await click('[data-a=close]');
 await click('[data-a=advice]');
 result.deckAdvice=await run(`!document.querySelector('#bt-advice').hidden&&document.querySelectorAll('.bt-cells .on').length===3`);
 await click('[data-a=close-tip]');
 await click('[data-a=repeat]');
 result.deckRepeat=await run(`repeat&&document.querySelector('[data-a=repeat]').ariaPressed==='true'&&document.querySelector('.bt-loop').classList.contains('on')`);
 await click('[data-a=repeat]');
 await click('[data-a=eq]');
 result.deckEqualizer=await run(`page==='eq'&&!document.querySelector('#deck-view').hidden&&document.querySelector('.bt-body').inert&&document.querySelectorAll('.bt-body [aria-pressed=true],.bt-bank [aria-pressed=true]').length===0&&document.querySelector('.station-modes [data-page=eq]').ariaPressed==='true'&&document.querySelectorAll('.eq-band').length===10`);
 await click('.navigation .key:last-child');
 result.deckReturn=await run(`page==='player'&&!document.querySelector('.bt-body').inert&&document.querySelector('main').hidden&&!repeat&&document.querySelector('.bt-door').ariaPressed==='false'`);
 await run(`toggle()`);await run('setReceiverSleep(.003)');await wait(460);
 result.sleepPause=await run(`!playing&&audio.paused&&receiverSleepUntil===0&&document.querySelector('.receiver-sleep').ariaPressed==='false'&&seconds>2`);
 await run('setReceiverSleep(1)');
 const deadline=await run('receiverSleepUntil');
 // Confirm that the main process owns the deadline independently of the UI.
 result.sleepOwner=await run(`musicReceiver.status().then(state=>state.sleepUntil===${deadline})`);
 await run('setReceiverSleep(0)');
 result.marquee=await run(`(()=>{const song=songsById.get(playback.current),title=song.title;song.title='这是用于验证长曲名滚动的完整标题 · BLACK TITANIUM MUSIC RECEIVER';render();const el=document.querySelector('.bt-message'),valid=el.classList.contains('scrolling-title')&&el.title.startsWith(song.title)&&getComputedStyle(el.firstElementChild).animationName==='receiver-title-scroll';song.title=title;render();return valid})()`);
 for(const width of [800,1080]){
  host.setContentSize(width,width===800?390:666);await run('render()');await wait(70);
  result['controlsWidth'+width]=await run(`document.body.scrollWidth<=innerWidth&&[...document.querySelectorAll('#deck-view button:not(:disabled)')].every(key=>{const r=key.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})&&document.querySelectorAll('#deck-view [data-a=track]').length===12&&document.querySelector('.bt-door').offsetWidth>0`);
  const image=await contents.capturePage();if(!image.isEmpty())await fs.writeFile(path.join(root,'../controls-'+width+'.png'),image.resize({width}).toPNG());
  result['libraryAlignment'+width]=await run(`(()=>{
   // Previous playlist checks leave multi-select on and album details open.
   const saved={...archive},shelf=shelves.get(shelfMode);
   function measure(destination){
    page=destination;render();
    const areas=screen.querySelectorAll(':scope>.title,:scope>.library-actions button,:scope>.record-tabs button,:scope>.search,.record-list>.record-row:first-child,.disk-albums>.shelf-group:first-child');
    const origin=screen.getBoundingClientRect();
    return [...areas].map(el=>{const r=el.getBoundingClientRect();return [r.left-origin.left,r.top-origin.top,r.width,r.height]});
   }
   try{
    Object.assign(archive,{filter:'all',query:'',selection:null});
    shelves.set(shelfMode,{...shelf,query:'',expanded:new Map()});
    const tracks=measure('tracks'),albums=measure('albums');
    return tracks.length===11&&albums.length===11&&tracks.every((box,i)=>box.every((n,j)=>Math.abs(n-albums[i][j])<0.1))
     &&tracks.slice(1,9).every(box=>Math.abs(box[2]-tracks[1][2])<0.1&&Math.abs(box[3]-tracks[1][3])<0.1)||{tracks,albums};
   }finally{Object.assign(archive,saved);shelves.set(shelfMode,shelf);page='player';render()}
  })()`);
  result['stationFrame'+width]=await run(`(()=>{
   const door=document.querySelector('.bt-door'),dock=document.querySelector('.deck-dock'),panel=document.querySelector('.station-window');
   const top=door.getBoundingClientRect().top,bottom=dock.getBoundingClientRect().bottom;
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   try{
    return ['tracks','albums','playlist','eq','dsp','info','output','scan','cloud','ai'].every(destination=>{
     page=destination;render();
     const content=panel.getBoundingClientRect(),home=rect('.navigation .key:last-child');
     return content.width>0&&home.width>0&&rect('main>.top').height===0&&panel.scrollWidth<=panel.clientWidth+1&&
      Math.abs(rect('.bt-door').top-top)<1&&Math.abs(rect('.deck-dock').bottom-bottom)<1&&
      content.top>=rect('.bt-door').bottom-1&&content.bottom<=home.top+1&&home.bottom<=rect('.deck-dock').top&&
      document.querySelector('.bt-body').inert&&!document.querySelector('.bt-body [aria-pressed=true],.bt-bank [aria-pressed=true]');
    });
   }finally{page='player';render()}
  })()`);
  result['stationAlignment'+width]=await run(`(()=>{
   const oldTab=queueTab,cloud=window.cloudTray.state;
   const original=Object.fromEntries(['config','showSettings','notice','error','loading','searchResults','filter','folders','tracks'].map(k=>[k,cloud[k]]));
   const box=selector=>{
    const el=screen.querySelector(selector);
    if(!el)throw new Error('Missing '+page+' '+selector);
    const r=el.getBoundingClientRect(),origin=screen.getBoundingClientRect();
    return [r.x-origin.x,r.y-origin.y-(el.ariaPressed==='true'?2*origin.width/screen.offsetWidth:0),r.width,r.height];
   };
   const matches=(selector,reference)=>box(selector).every((n,i)=>Math.abs(n-reference[i])<0.2);
   try{
    page='albums';render();
    const head=box('.title'),key=box('.library-actions button'),line=box('.search');
    const first=[...line];first[1]+=43*screen.getBoundingClientRect().width/screen.offsetWidth;
    first[3]=58*screen.getBoundingClientRect().width/screen.offsetWidth;
    const controls={tracks:'.library-actions button',playlist:'.queue-bank button',cloud:'.cloud-head-actions button',
      output:'.eq-panel>.key',dsp:'.eq-actions button',scan:'.library-actions button'};
    Object.assign(cloud,{config:{connected:false},showSettings:true,notice:'',error:'',loading:false});
    for(const destination of ['tracks','playlist','cloud','output','info','eq','dsp','scan','ai']){
     page=destination;queueTab='queue';render();
     if(!matches('.title,.eq-head',head))return destination+' heading';
     if(controls[page]&&!matches(controls[page],key))return {destination,key,actual:box(controls[page])};
     if(page==='cloud'&&!matches('.cloud-telemetry',line))return 'cloud status';
     if(page==='playlist'){
      for(const tab of ['queue','album','saved']){
       queueTab=tab;render();
       if(!matches('.queue-status',line))return tab+' status';
       if(screen.querySelector('.record-row')&&!matches('.record-row',first))return tab+' rows';
      }
     }
    }
    Object.assign(cloud,{config:{connected:true,mode:'webdav'},showSettings:false,searchResults:null,filter:'',folders:[],
      tracks:[{path:'test-track',title:'测试曲目',artist:'测试歌手'}]});
    page='cloud';render();
    return matches('.cloud-crumbs',line)&&matches('.cloud-tracks .record-row',first);
   }catch(error){return error.message}
   finally{Object.assign(cloud,original);queueTab=oldTab;page='player';render()}
  })()`);
 }
 if(process.argv.includes('--verify-wasapi')){
  await run(`switchNativeMode()`);await run('toggle()');await wait(450);await run('pollNative()');await run('pauseReceiver()');
  await run('pollNative()');await run('seek(.3)');const nativeId=await run('playback.current');
  await click('[data-a=next]',620);
  result.nativeHold=await run(`nativeAudio.status().then(state=>state.paused&&playback.current===${JSON.stringify(nativeId)}&&state.position>=2.29&&state.position<4.6)`);
  await click('[data-a=mute]');await wait(60);
  result.nativeMute=await run(`nativeAudio.status().then(state=>muted&&state.volume===0&&document.querySelector('[data-a=mute]').ariaPressed==='true')`);
  await run('setVolume(21)');await click('[data-a=mute]');await wait(60);
  result.nativeUnmute=await run(`nativeAudio.status().then(state=>!muted&&Math.abs(state.volume-52.5)<.01)`);
  await run('toggle()');await run('setReceiverSleep(.004)');await wait(550);await run('pollNative()');
  result.nativeSleepPause=await run(`nativeAudio.status().then(state=>state.paused&&!playing&&receiverSleepUntil===0&&document.querySelector('.receiver-sleep').ariaPressed==='false')`);
  await run('switchNativeMode()');
 }
 await run(`(async()=>{const saved=controlsSaved;repeat=saved.repeat;shuffle=saved.shuffle;muted=saved.muted;audio.loop=repeat;setVolume(saved.volume);await startQueued(saved.id);toggle();await seek(saved.seconds);receiverTimeMode=saved.mode;localStorage.setItem('bt-time-mode',saved.mode);page='albums';render();saveSession();delete window.controlsSaved})()`);
 return result;
};
