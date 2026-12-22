const { app, BrowserWindow, Menu, ipcMain, dialog, nativeImage, shell } = require('electron');
const path = require('node:path');

// All writable desktop data stays alongside the project on F:.
const dataRoot = path.resolve(__dirname, '../.cache/desktop');
const isInspection = process.argv.includes('--capture') || process.argv.includes('--verify');
if(process.argv.includes('--capture'))app.disableHardwareAcceleration();
const sessionRoot = path.join(dataRoot, isInspection ? `inspection-${process.pid}-${Date.now()}` : 'application');
app.setPath('userData', sessionRoot);
app.setPath('sessionData', path.join(sessionRoot, 'session'));
app.setPath('logs', path.join(sessionRoot, 'logs'));
app.commandLine.appendSwitch('disk-cache-dir', path.join(sessionRoot, 'cache'));

let window;
let sleepTimer,sleepUntil=0;
ipcMain.handle('receiver:status',()=>({sleepUntil}));
ipcMain.handle('receiver:sleep',(_event,milliseconds)=>{
 if(!Number.isFinite(milliseconds)||milliseconds<0||milliseconds>240*60000)throw new Error('无效睡眠定时');
 clearTimeout(sleepTimer);sleepUntil=milliseconds?Date.now()+milliseconds:0;
 if(milliseconds)sleepTimer=setTimeout(async()=>{
  sleepUntil=0;
  if(nativeAudio.process)await nativeAudio.command(['set_property','pause',true]).catch(()=>{});
  if(window&&!window.isDestroyed())window.webContents.send('receiver:sleep-expired');
 },milliseconds);
 return {sleepUntil};
});
const {Library}=require('./library.cjs');
const {readPlaylist,writePlaylist}=require('./playlists.cjs');
const library=new Library(path.join(isInspection?sessionRoot:dataRoot,'music-library.json'));
const {NativeAudio}=require('./native-audio.cjs');
const nativeAudio=new NativeAudio();
const {MusicAI}=require('./ai.cjs');
const musicAI=new MusicAI(path.join(isInspection?sessionRoot:dataRoot,'ai-config.json'));
const {MusicCloud}=require('./cloud.cjs');
const musicCloud=new MusicCloud(path.join(isInspection?sessionRoot:dataRoot,'cloud-config.json'),path.join(isInspection?sessionRoot:path.resolve(__dirname,'../.cache'),'cloud-audio'));
ipcMain.handle('cloud:config',()=>musicCloud.publicConfig());
ipcMain.handle('cloud:save',(_event,input)=>musicCloud.save(input));
ipcMain.handle('cloud:baidu-device-start',(_event,appKey,secretKey)=>musicCloud.baiduStartDeviceAuth(appKey,secretKey));
ipcMain.handle('cloud:baidu-device-poll',(_event,deviceCode)=>musicCloud.baiduPollDeviceAuth(deviceCode));
ipcMain.handle('cloud:list',(_event,dir)=>musicCloud.list(dir));
ipcMain.handle('cloud:search',(_event,keyword,dir)=>musicCloud.search(keyword,dir));
ipcMain.handle('cloud:clear-cache',()=>musicCloud.clearCache());
ipcMain.handle('cloud:open-external',(_event,url)=>{
 if(typeof url==='string'&&/^https?:\/\//i.test(url))return shell.openExternal(url);
 throw new Error('仅支持打开 http/https 链接');
});
ipcMain.handle('ai:config',()=>musicAI.publicConfig());
ipcMain.handle('ai:save',(_event,input)=>musicAI.save(input));
ipcMain.handle('ai:control',(_event,input)=>musicAI.control(input));
ipcMain.handle('ai:chat',(event,input)=>musicAI.chat(input,part=>{
 if(!event.sender.isDestroyed())event.sender.send('ai:delta',input.id,part);
}));
ipcMain.handle('ai:cancel',(_event,id)=>musicAI.cancel(id));
ipcMain.handle('audio:devices',()=>nativeAudio.devices());
ipcMain.handle('audio:status',()=>nativeAudio.status());
ipcMain.handle('audio:configure',(_event,settings)=>nativeAudio.configure(settings));
ipcMain.handle('audio:load',(_event,file,position,end)=>nativeAudio.load(file,position,end));
ipcMain.handle('audio:control',(_event,action,value)=>{
 if(action==='pause')return nativeAudio.command(['set_property','pause',!!value]);
 if(action==='seek'&&Number.isFinite(value))return nativeAudio.command(['seek',Math.max(0,value),'absolute']);
 if(action==='volume'&&Number.isFinite(value))return nativeAudio.command(['set_property','volume',Math.max(0,Math.min(100,value))]);
 if(action==='stop')return nativeAudio.command(['stop']);
 throw new Error('无效播放命令');
});
app.on('before-quit',()=>{clearTimeout(sleepTimer);nativeAudio.close();musicCloud.close()});
ipcMain.handle('library:load',(_event,current)=>library.restore(current));
ipcMain.handle('library:cover',async(_event,id)=>{
  try{
    const picture=await library.cover(id);if(!picture)return null;
    const image=nativeImage.createFromBuffer(picture);if(image.isEmpty())return null;
    const {width,height}=image.getSize();
    const small=Math.max(width,height)>320?image.resize(width>height?{width:320}:{height:320}):image;
    return 'data:image/jpeg;base64,'+small.toJPEG(85).toString('base64');
  }catch{return null}
});
ipcMain.handle('library:import',(_event,files)=>library.importFiles(files));
ipcMain.handle('library:cue',async(_event,remove)=>{
  if(typeof remove==='string'&&remove)return library.updateCue({remove});
  const result=await dialog.showOpenDialog(window,{title:'导入 CUE 分轨',filters:[{name:'CUE 文件',extensions:['cue']}],properties:['openFile']});
  if(result.canceled)return null;
  return library.updateCue({file:result.filePaths[0]});
});
ipcMain.handle('library:check-track',(_event,id)=>{
  if(typeof id!=='string')throw new Error('无效曲目');
  return library.checkTrack(id);
});
ipcMain.handle('playlist:open',async()=>{
  const result=await dialog.showOpenDialog(window,{title:'导入本地歌单',filters:[{name:'M3U 歌单',extensions:['m3u','m3u8']}],properties:['openFile']});
  if(result.canceled)return null;
  return readPlaylist(result.filePaths[0],(await library.load()).tracks);
});
ipcMain.handle('playlist:save',async(_event,name,ids)=>{
  if(typeof name!=='string'||!Array.isArray(ids))throw new Error('无效歌单');
  const result=await dialog.showSaveDialog(window,{title:'导出本地歌单',defaultPath:path.join(dataRoot,name.replace(/[\\/:*?"<>|]/g,'_')+'.m3u8'),filters:[{name:'UTF-8 歌单',extensions:['m3u8']}]});
  if(result.canceled)return null;
  return writePlaylist(result.filePath,ids,(await library.load()).tracks);
});
ipcMain.handle('library:relink',async(_event,id)=>{
  if(typeof id!=='string'||!id)throw new Error('请选择待关联的音乐');
  const result=await dialog.showOpenDialog(window,{title:'重新定位：'+path.basename(id),properties:['openFile']});
  if(result.canceled)return null;
  return library.importFiles(result.filePaths,id);
});
ipcMain.handle('library:scan',async(_event,mode)=>{
  const report=progress=>{if(window&&!window.isDestroyed())window.webContents.send('library:progress',progress)};
  if(mode==='check')return library.checkFiles(report);
  if(!['full','incremental','folder'].includes(mode))throw new Error('无效扫描模式');
  let roots;
  if(mode==='folder'){
    const result=await dialog.showOpenDialog(window,{title:'添加音乐文件夹',properties:['openDirectory','multiSelections']});
    if(result.canceled)return null;
    roots=result.filePaths;
  }
  return library.scan(mode,report,roots);
});
ipcMain.handle('library:cancel',()=>library.cancel());
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const workArea=require('electron').screen.getPrimaryDisplay().workAreaSize;
  const scale=Math.min(1,(workArea.width-32)/1080,(workArea.height-64)/666);
  window = new BrowserWindow({
    useContentSize:true,
    width: Math.floor(1080*scale),
    height: Math.floor(666*scale),
    minWidth: isInspection?320:640,
    minHeight: 360,
    title: '斯卡文爱听歌',
    backgroundColor: '#080a0a',
    autoHideMenuBar: true,
    show:!isInspection,
    webPreferences: { preload:path.join(__dirname,'preload.cjs'),nodeIntegration: false, contextIsolation: true, sandbox: true,
      backgroundThrottling:!isInspection,offscreen:process.argv.includes('--capture') },
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.loadFile(path.resolve(__dirname, '../preview/index.html'));
  if (process.argv.includes('--verify')) {
    window.webContents.once('did-finish-load', async () => {
      try {
        const source = require('node:fs').readFileSync(path.resolve(__dirname,'../tools/verify-desktop.js'),'utf8');
        const result = await window.webContents.executeJavaScript(source);
        Object.assign(result,await require('../tools/verify-talk.cjs')(window.webContents,musicAI));
        Object.assign(result,await require('../tools/verify-playback.cjs')(window.webContents,library,sessionRoot));
        require('node:fs').writeFileSync(path.resolve(__dirname,'../.cache/desktop/verification.json'), JSON.stringify(result,null,2));
        const failed=Object.keys(result).filter(key=>result[key]!==true);
        if(failed.length)throw new Error('Verification failed: '+failed.join(', '));
      } catch(error) { console.error(error);app.exit(1);return; }
      app.quit();
    });
  }
  if (process.argv.includes('--capture')) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const fs = require('node:fs');
        const captureMode = process.argv.find(arg => arg.startsWith('--page='))?.split('=')[1] || 'player';
        const narrow = process.argv.includes('--narrow');
        window.setContentSize(narrow ? 800 : 1080, narrow ? 390 : 666);
        await window.webContents.executeJavaScript(captureMode === 'classic' ? `page='player';render();openWebamp()` : `page=${JSON.stringify(captureMode)};render()`);
        await new Promise(resolve => setTimeout(resolve, 500));
        if(captureMode==='classic'){
          const geometry=await window.webContents.executeJavaScript(`JSON.stringify([...document.querySelectorAll('#webamp, #webamp *')].filter(e=>e.id).map(e=>({id:e.id,rect:e.getBoundingClientRect().toJSON(),display:getComputedStyle(e).display,visibility:getComputedStyle(e).visibility})))`);
          fs.writeFileSync(path.resolve(__dirname,'../.cache/desktop/classic-geometry.json'),geometry);
        }
        const capture=await window.webContents.capturePage();
        if(capture.isEmpty()){console.error('Empty window capture');app.exit(1);return}
        const image = capture.resize({width:narrow?800:1080});
        fs.writeFileSync(path.resolve(__dirname, '../.cache/desktop/mechanical.png'), image.toPNG());
        fs.writeFileSync(path.resolve(__dirname, `../.cache/desktop/${captureMode}-${narrow?'mobile':'desktop'}.png`), image.toPNG());
        const measurements = await window.webContents.executeJavaScript(`JSON.stringify({page, width:innerWidth, bodyWidth:document.body.scrollWidth, controls:[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width>0).length, navigation:[...document.querySelectorAll('.navigation .key')].map(key=>key.ariaPressed)})`);
        fs.writeFileSync(path.resolve(__dirname, `../.cache/desktop/${captureMode}-${narrow?'mobile':'desktop'}.json`), measurements);
        app.quit();
      }, 1200);
    });
  }
  window.on('closed', () => { musicAI.cancelAll();window = null; });
});
app.on('window-all-closed', () => app.quit());
