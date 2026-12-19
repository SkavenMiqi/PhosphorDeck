// Run the shared controller and Android adapter together against a simulated Media3 service.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const tracks=['a','b','c'].map(path=>({path,uri:'content://music/'+path,title:path,duration:90}));
const store=new Map([['android-library',JSON.stringify({tracks,roots:[]})],['bt-playback-v1',JSON.stringify({current:'b',ids:['b','c','a'],seconds:25.6,repeat:true})]]);
let ids=[],state={mediaId:'',playing:false,position:0,duration:90,repeat:false,shuffle:false,sleepUntil:0,volume:.6},loads=0;
const service={
 status:()=>JSON.stringify(state),queueIds:()=>JSON.stringify({ids}),
 setSleep:milliseconds=>{state.sleepUntil=milliseconds?Date.now()+milliseconds:0;return JSON.stringify({sleepUntil:state.sleepUntil})},
 loadQueue:(raw,index,position)=>{
  ids=JSON.parse(raw).map(item=>item.path);loads++;
  Object.assign(state,{mediaId:ids[index],position,playing:true});return '{}';
 },
 editQueue:raw=>{ids=JSON.parse(raw).map(item=>item.path);return '{}'},
 control:(action,value)=>{
  if(['repeat','shuffle'].includes(action))state[action]=!!value;
  if(action==='clear'){state.mediaId='';state.error=null;state.playing=false;ids=[]}
  if(action==='pause')state.playing=false;
  if(action==='seek')state.position=value;
  if(action==='volume')state.volume=value;
  if(action==='next')state.mediaId=ids[(ids.indexOf(state.mediaId)+1)%ids.length];
  return '{}';
 },
};
async function launch(){
 const empty=()=>{};
 const env={AndroidMedia:service,localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},
   audio:{pause:empty,load:empty,removeAttribute:empty},document:{getElementById:id=>id==='audio-file'?{}:null,querySelectorAll:()=>[],querySelector:s=>s==='.note'?{}:null,addEventListener:empty,body:{append:empty}},
   setInterval:empty,setTimeout,clearTimeout,addEventListener:empty,scrollTo:empty,screen:{querySelector:()=>null,querySelectorAll:()=>[]},render:empty,renderPlayback:empty,
  diskLibrary:{tracks:[]},diskIndex:-1,activeClip:null,objectUrl:null,nativePath:null,nativeMode:false,nativeSettings:{},queueInput:{},removedTracks:new Map(),libraryEdits:{hidden:[]},
   page:'player',volume:24,muted:false,seconds:0,playbackDuration:0,playing:false,repeat:false,shuffle:false,localName:'',albumFinished:false,aiError:'',
   syncAlbumProgress:empty,overlayLibrary:empty,syncAllButtons:empty,updateBottomNavigation:empty,eqPreset:empty,updateKnob:empty,saveReceiverSettings:empty,drawSegmentTime:empty,
   setVolume:value=>{env.volume=value;env.audio.volume=env.outputVolume()},textNode:()=>({setAttribute:empty}),ResizeObserver:class{observe(){}disconnect(){}},
   currentAlbumTracks:()=>tracks,time:value=>Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0'),
   syncTransport:(position,duration)=>{env.seconds=position;env.playbackDuration=duration},
    outputVolume:()=>env.muted?0:env.volume/40,
 };
 env.window=env;vm.createContext(env);const run=code=>vm.runInContext(code,env);
  for(const file of ['android.js','android-player.js','playback.js','receiver-controls.js'])run(fs.readFileSync(path.resolve(__dirname,'../preview',file),'utf8'));
 await run('sessionReady');return run;
}
(async()=>{
 let run=await launch();assert.equal(run('playback.staged&&!playing&&seconds===25.6&&repeat'),true);assert.equal(loads,0);
 await run('toggle()');assert.equal(loads,1);assert.equal(state.position,25.6);assert.equal(state.repeat,true);assert.deepEqual(ids,['b','c','a']);
 run(`enqueue('a',true)`);assert.deepEqual(ids,['b','a','c']);assert.equal(loads,1);assert.equal(state.position,25.6);
 state.mediaId='c';state.position=17;state.repeat=false;ids=['c','b','a'];
 run=await launch();assert.equal(loads,1);assert.equal(run(`playing&&playback.current==='c'&&seconds===17&&!repeat&&playback.ids.join()==='c,b,a'`),true);
 state.playing=false;state.position=18;await run('syncPhonePlayer()');assert.equal(run('playing'),false);
 state.mediaId='';await run('syncPhonePlayer()');assert.equal(run('playback.staged&&seconds===18'),true);
 await run('toggle()');assert.equal(loads,2);assert.equal(state.position,18);
 state.error='权限已失效';await run('syncPhonePlayer()');assert.equal(run(`!playing&&playback.staged&&playback.error.includes('权限')`),true);
  await run('next(1)');assert.equal(state.mediaId,'b');assert.equal(state.playing,true);
  run('toggleReceiverMute()');assert.equal(state.volume,0);assert.equal(run('muted&&volume===24'),true);
  run('setVolume(19)');assert.equal(state.volume,0);run('toggleReceiverMute()');assert.equal(state.volume,19/40);
  const id=state.mediaId;await run('seek(42.5)');assert.equal(state.position,42.5);assert.equal(state.mediaId,id);
  await run('setReceiverSleep(15)');const deadline=state.sleepUntil;assert(deadline>Date.now()+14*60000);assert.equal(run('receiverSleepUntil'),deadline);
  run=await launch();assert.equal(run('receiverSleepUntil'),deadline);
  state.sleepUntil=0;state.playing=false;await run('syncPhonePlayer()');assert.equal(run('receiverSleepUntil===0&&!playing&&seconds===42.5'),true);
  await run('setReceiverSleep(30)');await run('setReceiverSleep(0)');assert.equal(state.sleepUntil,0);assert.equal(run('receiverSleepUntil'),0);
  const setSleep=service.setSleep;service.setSleep=()=>'{"error":"原生播放器尚未连接"}';
  await assert.rejects(run('setReceiverSleep(15)'),/尚未连接/);assert.equal(run('receiverSleepUntil'),0);service.setSleep=setSleep;
  console.log('PASS Media3 simulation: cold start, queue edits, live service priority, recreation, permissions, mute, seek and sleep bridge synchronization');
})().catch(error=>{console.error(error);process.exitCode=1});
