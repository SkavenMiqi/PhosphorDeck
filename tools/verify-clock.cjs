// Replay playback snapshots against the actual receiver timers, without a wall clock.
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const read=file=>fs.readFileSync(path.join(__dirname,'../preview',file),'utf8');
const inline=read('index.html').split('<script>')[1].split('</script>')[0];
function player(kind){
 let now=0,position=0,playing=true;
 const timers=[],slider={dataset:{},setAttribute(){}},events={},audio={duration:6400,paused:false,addEventListener:(event,fn)=>events[event]=fn};
 const state=()=>({playing,position,duration:6400,paused:!playing,mediaId:'song',repeat:false,shuffle:false});
 const env={
  window:{},console,performance:{now:()=>now},requestAnimationFrame:()=>{},
  setInterval:(fn,period)=>timers.push({fn,period}),
  document:{getElementById:id=>id==='audio'?audio:{},querySelector:s=>s==='.slider'?slider:s==='.note'?{}:null,
   querySelectorAll:()=>[],addEventListener:()=>{}},
  addEventListener:()=>{},diskLibrary:{tracks:[{path:'song',title:'song'}]},diskIndex:0,playlistIndex:-1,
  playDisk(){},playLocal(){},syncAllButtons(){},syncAlbumProgress(){},updateBottomNavigation(){},
  nativeAudio:{control:async()=>{},status:async()=>state()},
 };
 env.window=env;
 if(kind==='android')env.AndroidMedia={status:()=>JSON.stringify(state()),control:()=>'{"ok":true}'};
 vm.createContext(env);
 const run=code=>vm.runInContext(code,env);
 run(inline.replace('render();requestAnimationFrame(animate);',''));
 run(`render=()=>{};page='ai';function drawSegmentTime(){readout=time(seconds)}`);
 run(read('native.js'));
 if(kind==='native')run(`nativeMode=true;nativePath='song'`);
 if(kind==='web')run(`objectUrl='blob:song'`);
 if(kind==='android')run(read('android-player.js'));
 return {run,slider,async sample(t,value,active=true){
  now=t;position=value;playing=active;audio.currentTime=value;audio.paused=!active;
  if(events.timeupdate)events.timeupdate();
  for(const {fn,period} of timers)if(t%period===0)await fn();
  return env.readout;
 },async pulse(period){for(const timer of timers)if(timer.period===period)await timer.fn();return env.readout}};
}
(async()=>{
 const failures=[];
 function expect(name,actual,expected){try{assert.deepEqual(actual,expected);console.log('PASS',name)}catch{failures.push(name+': '+JSON.stringify(actual)+' expected '+JSON.stringify(expected))}}
 const phone=player('android');
 await phone.sample(500,57.05);
 expect('Media3 between polls',await phone.pulse(1000),'00:57');
 const values=[];
 for(let i=0;i<6;i++)values.push(await phone.sample(500+i*500,58.15+i*.5));
 expect('Media3 minute rollover',values,['00:58','00:58','00:59','00:59','01:00','01:00']);
 expect('Media3 long recording',await phone.sample(4000,6001.3),'100:01');
 expect('Media3 pause',await phone.sample(5000,6001.3,false),'100:01');
 const native=player('native');await native.sample(400,10.4);
 await native.run('seek(123.4)');expect('WASAPI seek',native.run('time(seconds)'),'02:03');
 const delayed=player('native');await delayed.sample(400,10.4);
 delayed.run('nativeAudio.status=()=>new Promise(resolve=>{resume=resolve})');
 const oldPoll=delayed.run('pollNative()');await delayed.run('seek(73.5)');
 delayed.run('resume({position:11,duration:90})');await oldPoll;
 expect('WASAPI stale poll',delayed.run('time(seconds)'),'01:13');
 const web=player('web');const times=[];
 for(const [t,v] of [[1000,2.98],[1250,3.24],[1500,3.5],[1750,3.75],[2000,4.01]])times.push(await web.sample(t,v));
 expect('Web Audio short boundary',times,['00:02','00:03','00:03','00:03','00:04']);
 expect('Web Audio pause',await web.sample(2250,4.99,false),'00:04');
 if(failures.length)throw new Error(failures.join('\n'));
})().catch(error=>{console.error(error.message);process.exitCode=1});
