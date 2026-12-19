// Run independent Electron processes against the same isolated copy of the desktop source.
const fs=require('node:fs/promises');
const path=require('node:path');
const {promisify}=require('node:util');
const exec=promisify(require('node:child_process').execFile);

async function run(){
 const root=await fs.mkdtemp(path.resolve(__dirname,'../.cache/restart-'));
 const desktop=path.join(root,'desktop');await fs.mkdir(desktop);
 const sources=await fs.readdir(path.resolve(__dirname,'../desktop'));
 await Promise.all([
  ...sources.filter(name=>name.endsWith('.cjs')).map(name=>fs.copyFile(path.resolve(__dirname,'../desktop',name),path.join(desktop,name))),
  fs.cp(path.resolve(__dirname,'../preview'),path.join(root,'preview'),{recursive:true})
 ]);
 const {Library}=require('../desktop/library.cjs');
 const library=new Library(path.join(root,'.cache/desktop/music-library.json'));
 const media=Buffer.alloc(44+48000*2*6);
 media.write('RIFF');media.writeUInt32LE(media.length-8,4);media.write('WAVEfmt ',8);media.writeUInt32LE(16,16);
 media.writeUInt16LE(1,20);media.writeUInt16LE(1,22);media.writeUInt32LE(48000,24);media.writeUInt32LE(96000,28);
 media.writeUInt16LE(2,32);media.writeUInt16LE(16,34);media.write('data',36);media.writeUInt32LE(media.length-44,40);
 const files=['01','02','03'].map(name=>path.join(root,name+'.wav'));
 await Promise.all(files.map(file=>fs.writeFile(file,media)));await library.importFiles(files);
 const cue=path.join(root,'02.cue');
 await fs.writeFile(cue,'FILE "02.wav" WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nINDEX 01 00:02:15');
 await library.updateCue({file:cue});
 const electron=require('../desktop/node_modules/electron');
 for(const phase of ['save','restore','cue']){
  await exec(electron,[__filename,root,phase],{cwd:desktop,windowsHide:true,timeout:30000,env:{...process.env,TEMP:root,TMP:root}});
 }
  console.log('PASS full Electron restarts: silent restore, queue order, 2.75s resume, favorites, playback mode, volume, mute, time mode and 1.25s into CUE track 02');
}

async function verify(phase){
 await sessionReady;
 const [one,two,three,part1,part2]=diskLibrary.tracks.map(song=>song.path);
  if(phase==='cue'){
   if(playing||!audio.paused||playback.current!==part2||Math.abs(seconds-1.25)>.02||playback.ids.join()!==[part1,part2,one].join()||!muted||receiverTimeMode!=='total')return false;
  await toggle();return playing&&activeClip?.start===2.2&&Math.abs(playbackDuration-3.8)<.01&&Math.abs(audio.currentTime-3.45)<.3;
 }
 if(phase==='save'){
  await acceptImport([three,two,one]);await next(1);toggle();await seek(2.75);favoriteSong(two);
   setVolume(13);toggleReceiverMute();receiverTimeMode='total';localStorage.setItem('bt-time-mode','total');shuffle=true;return playing===false&&audio.paused&&audio.volume===0;
 }
 if(playing||!audio.paused||playback.current!==two||Math.abs(seconds-2.75)>.05||!shuffle||volume!==13||
     !favoriteIds.has(two)||playback.ids.join()!==[three,two,one].join()||!muted||receiverTimeMode!=='total')return false;
 await toggle();if(!playing||audio.paused||audio.currentTime<2.7||audio.currentTime>=3.5)return false;
 await playListFrom({ids:[part1,part2,one]},part2);toggle();await seek(1.25);
 return !playing&&Math.abs(audio.currentTime-3.45)<.02;
}
if(process.versions.electron){
 const {app}=require('electron');
 const [root,phase]=process.argv.slice(2);
 app.once('browser-window-created',(_event,window)=>{
  window.hide();
  window.webContents.once('did-finish-load',async()=>{
   try{
    const ok=await window.webContents.executeJavaScript(`(${verify.toString()})(${JSON.stringify(phase)})`);
    if(!ok)throw new Error('重启检查未通过：'+phase);
    app.quit();
   }catch(error){console.error(error);app.exit(1)}
  });
 });
 require(path.join(root,'desktop/main.cjs'));
}else run().catch(error=>{console.error(error);process.exitCode=1});
