const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('musicReceiver',{
 setSleep:milliseconds=>ipcRenderer.invoke('receiver:sleep',milliseconds),status:()=>ipcRenderer.invoke('receiver:status'),
 onSleepExpired:callback=>{
  const listener=()=>callback();ipcRenderer.on('receiver:sleep-expired',listener);
  return ()=>ipcRenderer.removeListener('receiver:sleep-expired',listener);
 },
});
contextBridge.exposeInMainWorld('musicAI',{
 config:()=>ipcRenderer.invoke('ai:config'),save:input=>ipcRenderer.invoke('ai:save',input),
 control:async(input,onPart)=>{
  const reply=await ipcRenderer.invoke('ai:control',input);
  if(reply.content&&!reply.tool_calls?.length)onPart?.(reply.content);
  return reply;
 },
 chat:async(input,onText)=>{
  const receive=(_event,id,part)=>{if(input.id===id)onText?.(part)};
  ipcRenderer.on('ai:delta',receive);
  try{return await ipcRenderer.invoke('ai:chat',input)}
  finally{ipcRenderer.removeListener('ai:delta',receive)}
 },
 cancel:id=>ipcRenderer.invoke('ai:cancel',id),
});
contextBridge.exposeInMainWorld('nativeAudio',{
 devices:()=>ipcRenderer.invoke('audio:devices'),status:()=>ipcRenderer.invoke('audio:status'),
  configure:settings=>ipcRenderer.invoke('audio:configure',settings),load:(file,position,end)=>ipcRenderer.invoke('audio:load',file,position,end),
 control:(action,value)=>ipcRenderer.invoke('audio:control',action,value),
 filePath:file=>require('electron').webUtils.getPathForFile(file),
});
contextBridge.exposeInMainWorld('musicLibrary',{
  load:current=>ipcRenderer.invoke('library:load',current),
  cover:id=>ipcRenderer.invoke('library:cover',id),
  checkTrack:id=>ipcRenderer.invoke('library:check-track',id),
  updateCue:remove=>ipcRenderer.invoke('library:cue',remove),
  relink:id=>ipcRenderer.invoke('library:relink',id),
  openPlaylist:()=>ipcRenderer.invoke('playlist:open'),
  savePlaylist:(name,ids)=>ipcRenderer.invoke('playlist:save',name,ids),
  importFiles:files=>ipcRenderer.invoke('library:import',files.map(file=>require('electron').webUtils.getPathForFile(file))),
  scan:mode=>ipcRenderer.invoke('library:scan',mode),
  cancel:()=>ipcRenderer.invoke('library:cancel'),
  onProgress:callback=>{
    const listener=(_event,data)=>callback(data);ipcRenderer.on('library:progress',listener);
    return ()=>ipcRenderer.removeListener('library:progress',listener);
  },
});
contextBridge.exposeInMainWorld('musicCloud',{
  config:()=>ipcRenderer.invoke('cloud:config'),
  save:input=>ipcRenderer.invoke('cloud:save',input),
  baiduDeviceStart:(appKey,secretKey)=>ipcRenderer.invoke('cloud:baidu-device-start',appKey,secretKey),
  baiduDevicePoll:deviceCode=>ipcRenderer.invoke('cloud:baidu-device-poll',deviceCode),
  list:dir=>ipcRenderer.invoke('cloud:list',dir),
  search:(keyword,dir)=>ipcRenderer.invoke('cloud:search',keyword,dir),
  clearCache:()=>ipcRenderer.invoke('cloud:clear-cache'),
  openExternal:url=>ipcRenderer.invoke('cloud:open-external',url),
});
