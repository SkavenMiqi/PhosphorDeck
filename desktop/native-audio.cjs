const {spawn,execFile}=require('node:child_process');
const net=require('node:net');
const {promisify}=require('node:util');
const path=require('node:path');
const exec=promisify(execFile);
class NativeAudio {
 constructor(){this.exe=path.resolve(__dirname,'../.tools/mpv.exe');this.pending=new Map();this.id=0;this.settings={device:'auto',exclusive:false};this.lastError='';}
 async devices(){const {stdout}=await exec(this.exe,['--no-config','--audio-device=help'],{windowsHide:true,encoding:'utf8'});return [...stdout.matchAll(/^\s+'([^']+)' \((.+)\)$/gm)].map(match=>({id:match[1],name:match[2]})).filter(device=>device.id==='auto'||device.id.startsWith('wasapi/'));}
 async start(){
  if(this.socket&&!this.socket.destroyed)return;
  if(this.starting)return this.starting;
  this.starting=this.launch();try{await this.starting}finally{this.starting=null}
 }
 async launch(){
  const pipe='\\\\.\\pipe\\bt-audio-'+process.pid+'-'+Date.now();
  this.process=spawn(this.exe,['--no-config','--idle=yes','--no-video','--no-terminal','--ao=wasapi','--audio-fallback-to-null=no','--input-ipc-server='+pipe,'--volume=25','--audio-exclusive='+ (this.settings.exclusive?'yes':'no'),'--audio-device='+this.settings.device],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  this.process.stderr.on('data',data=>{this.lastError=(this.lastError+data.toString()).slice(-4000)});
  let launchError;this.process.once('error',error=>{launchError=error});
  this.process.once('exit',()=>{this.socket?.destroy();for(const item of this.pending.values()){clearTimeout(item.timer);item.reject(new Error('原生音频进程已退出'))}this.pending.clear()});
  for(let attempt=0;attempt<80;attempt++){
   if(launchError)throw launchError;
   try{this.socket=await new Promise((resolve,reject)=>{const socket=net.createConnection(pipe);socket.once('error',reject);socket.once('connect',()=>{socket.removeListener('error',reject);resolve(socket)})});break}catch{await new Promise(resolve=>setTimeout(resolve,75))}
  }
  if(!this.socket||this.socket.destroyed)throw new Error('无法连接原生播放引擎');
  let buffer='';this.socket.on('data',data=>{buffer+=data;let newline;while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline);buffer=buffer.slice(newline+1);try{const reply=JSON.parse(line),item=this.pending.get(reply.request_id);if(item){clearTimeout(item.timer);this.pending.delete(reply.request_id);reply.error==='success'?item.resolve(reply.data):item.reject(new Error(reply.error))}if(reply.event==='end-file'&&reply.reason==='error')this.lastError='播放失败：'+reply.file_error}catch{}}});
  this.socket.on('error',error=>{this.lastError=error.message});
 }
 async command(command){await this.start();return new Promise((resolve,reject)=>{const id=++this.id;const timer=setTimeout(()=>{this.pending.delete(id);reject(new Error('原生音频响应超时'))},5000);this.pending.set(id,{resolve,reject,timer});this.socket.write(JSON.stringify({command,request_id:id})+'\n')})}
 async get(name){try{return await this.command(['get_property',name])}catch{return null}}
 async configure(settings){
  if(!settings||typeof settings.exclusive!=='boolean'||typeof settings.device!=='string')throw new Error('无效音频设置');
  const devices=await this.devices();if(!devices.some(device=>device.id===settings.device))throw new Error('所选设备已断开');
  await this.command(['set_property','audio-exclusive',settings.exclusive]);await this.command(['set_property','audio-device',settings.device]);this.settings=settings;return this.status();
 }
  async load(file,position=0,end){
   if(typeof file!=='string'||!path.isAbsolute(file))throw new Error('仅支持本地音频路径');
   if(!Number.isFinite(position)||position<0)throw new Error('无效起播时间');
   if(end!==undefined&&(!Number.isFinite(end)||end<=position))throw new Error('无效分轨终点');
   this.lastError='';
   const options={start:String(position),'keep-open':'yes'};
   if(end!==undefined)options.end=String(end);
   await this.command(['loadfile',file,'replace',-1,options]);
   await this.command(['set_property','pause',false]);return true;
  }
 async status(){
  const [time,duration,paused,idle,input,output,driver,exclusiveRequested,device,ended,file,volume]=await Promise.all(
   ['time-pos','duration','pause','idle-active','audio-params','audio-out-params','current-ao','audio-exclusive','audio-device','eof-reached','path','volume'].map(name=>this.get(name)));
  return {position:time||0,duration:duration||0,paused,idle,input,output,driver,exclusiveRequested,device,ended,path:file,volume,
   ready:time!=null||!!ended,error:this.lastError,settings:this.settings};
 }
 close(){this.process?.kill();this.socket?.destroy();}
}
module.exports={NativeAudio};
