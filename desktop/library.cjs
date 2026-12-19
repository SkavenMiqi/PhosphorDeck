const fs = require('node:fs/promises');
const {createReadStream} = require('node:fs');
const {createHash} = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const {readCue}=require('./playlists.cjs');
const extensions = new Set(['.mp3','.flac','.m4a','.aac','.ogg','.opus','.wav','.wma','.aiff','.aif','.ape','.alac']);
const skipped = new Set(['windows','program files','program files (x86)','programdata','appdata','$recycle.bin','system volume information','node_modules','.git','.cache','.tools']);
const pathKey=file=>path.normalize(file).toLowerCase();
const directoryPrefix=directory=>pathKey(path.join(directory,path.sep));
const isMissing=error=>['ENOENT','ENOTDIR'].includes(error.code);

async function readTrack(full,stat,stats,existing){
  const {parseFile}=await import('music-metadata');
  let metadata;
  try{metadata=await parseFile(full,{skipCovers:true,duration:false})}catch{stats.errors++}
  const common=metadata?.common||{};
  return {path:full,url:pathToFileURL(full).href,size:stat.size,mtime:stat.mtimeMs,
    title:common.title||path.basename(full,path.extname(full)),artist:common.artist||'未知艺术家',
    albumArtist:common.albumartist||common.artist||'未知艺术家',album:common.album||path.basename(path.dirname(full))||'未知专辑',
    genres:common.genre||[],year:common.year||0,track:common.track?.no||0,disc:common.disk?.no||1,
    duration:metadata?.format.duration||0,sampleRate:metadata?.format.sampleRate||null,
    bitrate:metadata?.format.bitrate||null,addedAt:existing?.addedAt||Date.now(),imported:!!existing?.imported};
}

class Library {
  constructor(file) { this.file=file;this.running=false;this.cancelled=false; }
  index(data){
    this.byId=new Map(data.tracks.map(song=>[song.path,song]));
    for(const song of data.missing||[])this.byId.set(song.path,{...song,missing:true});
  }
  async load() {
    let data;
    try { data=JSON.parse(await fs.readFile(this.file,'utf8')); }
    catch(error) { if(error.code!=='ENOENT')throw error;data={tracks:[],roots:[],lastScan:null}; }
    if(!this.byId)this.index(data);
    return data;
  }
  async restore(current){
    const data=await this.load();
    if(typeof current==='string'&&current.startsWith('cue:')){
      current=data.cues?.flatMap(sheet=>sheet.tracks).find(clip=>clip.id===current)?.sourceId;
    }
    // Check just the saved track at startup. A disconnected drive must not invalidate the whole index.
    const song=current&&data.tracks.find(item=>item.path===current);
    if(song)try{await fs.access(song.path)}catch(error){
      if(isMissing(error)){
        data.tracks=data.tracks.filter(item=>item!==song);
        data.missing=[...(data.missing||[]),song];
      }
    }
    return data;
  }
  async cover(id){
    const song=this.byId?.get(id);
    if(!song||song.missing)return null;
    const {parseFile,selectCover}=await import('music-metadata');
    const metadata=await parseFile(song.path,{duration:false});
    const picture=selectCover(metadata.common.picture);
    if(!picture||picture.data.byteLength>12*1024*1024)return null;
    return Buffer.from(picture.data);
  }
  async checkTrack(id){
    // Normal playback needs one stat, even during a long scan. Only catalog changes cross IPC.
    if(!this.byId)await this.load();
    const old=this.byId.get(id);
    if(!old)throw new Error('曲目已从音乐库移除，请重新扫描');
    let stat;
    try{stat=await fs.stat(old.path)}catch(error){if(!isMissing(error))throw error}
    const missing=!stat?.isFile();
    if(this.running||this.byId.get(id)!==old)return {missing};
    if(missing?old.missing:!old.missing&&old.size===stat.size&&old.mtime===stat.mtimeMs)return {missing};
    this.running=true;
    try{
      const data=await this.load();
      const index=data.tracks.findIndex(song=>song.path===id);
      if(missing){
        if(index<0)return {missing};
        (data.missing??=[]).push(...data.tracks.splice(index,1));
      }else{
        const song=await readTrack(id,stat,{errors:0},old);
        if(index>=0)data.tracks[index]=song;
        else{data.missing=data.missing.filter(item=>item.path!==id);data.tracks.push(song)}
      }
      delete data.duplicates;
      await this.save(data);
      return {missing,library:data};
    }finally{this.running=false}
  }
  async roots() {
    const found=[];
    for(let code=65;code<=90;code++) {const root=String.fromCharCode(code)+':\\';try{await fs.access(root);found.push(root)}catch{}}
    return found;
  }
  async save(data){
    await fs.mkdir(path.dirname(this.file),{recursive:true});
    await fs.writeFile(this.file+'.tmp',JSON.stringify(data));await fs.rename(this.file+'.tmp',this.file);
    this.index(data);
  }
  async updateCue({file,remove}){
    if(this.running)throw new Error('音乐库正在更新，请稍后重试');
    this.running=true;
    try{
      const data=await this.load();
      const sheet=file?await readCue(file,data.tracks):null;
      data.cues=(data.cues||[]).filter(item=>item.key!==(sheet?.key||remove));
      if(sheet)data.cues.unshift(sheet);
      await this.save(data);
      return data;
    }finally{this.running=false}
  }
  async importFiles(files,replaceId){
    if(this.running)throw new Error('曲库正在更新，请稍后导入');
    if(!Array.isArray(files)||!files.length)throw new Error('没有选择音乐文件');
    this.running=true;
    try{
      const data=await this.load(),index=new Map(data.tracks.map(t=>[pathKey(t.path),t]));
      const missing=new Map((data.missing||[]).map(t=>[pathKey(t.path),t]));
      let replaced;
      if(replaceId){
        const key=pathKey(replaceId);
        replaced=missing.get(key)||index.get(key);
        if(!replaced||files.length!==1)throw new Error('待关联的曲目已变化，请重新检查文件');
        if(key!==pathKey(files[0])){
          try{await fs.access(replaced.path);throw new Error('原文件已恢复，请重新检查文件')}
          catch(error){if(!isMissing(error))throw error}
        }
        missing.delete(key);index.delete(key);
      }
      const ids=new Set(),stats={errors:0,skipped:0};
      for(const file of files){
        if(typeof file!=='string'||!path.isAbsolute(file)||!extensions.has(path.extname(file).toLowerCase())){stats.skipped++;continue}
        const key=pathKey(file),old=index.get(key)||missing.get(key);
        if(old&&ids.has(old.path))continue;
        try{
          const full=old?.path||path.normalize(file),stat=await fs.stat(full);
          if(!stat.isFile()){stats.skipped++;continue}
          const track=old?.genres&&old.size===stat.size&&old.mtime===stat.mtimeMs?old:await readTrack(full,stat,stats,old||replaced);
          track.imported=true;track.addedAt??=Date.now();index.set(key,track);missing.delete(key);ids.add(track.path);
        }catch{stats.skipped++}
      }
      if(!ids.size)throw new Error('所选文件无法读取或格式不支持');
      if(replaced)for(const sheet of data.cues||[])for(const clip of sheet.tracks){
        if(clip.sourceId===replaced.path)clip.sourceId=ids.values().next().value;
      }
      data.tracks=[...index.values()];data.missing=[...missing.values()];delete data.duplicates;
      await this.save(data);
      return {library:data,ids:[...ids],skipped:stats.skipped};
    }finally{this.running=false}
  }
  async checkFiles(onProgress=()=>{}){
    if(this.running)throw new Error('曲库正在更新');
    this.running=true;this.cancelled=false;
    try{
      const old=await this.load(),tracks=[],missing=[],sizes=new Map(),hashes=new Map();
      const items=[...old.tracks,...(old.missing||[])];
      const stats={mode:'check',total:items.length,visited:0,errors:0,hashed:0,current:'',cancelled:false};
      let lastReport=0;
      const report=track=>{if(Date.now()-lastReport>180){lastReport=Date.now();stats.current=track.path;onProgress({...stats})}};
      for(const track of items){
        if(this.cancelled)break;
        stats.visited++;report(track);
        try{
          const stat=await fs.stat(track.path);
          if(!stat.isFile()){missing.push(track);continue}
          const song=stat.size===track.size&&stat.mtimeMs===track.mtime?track:await readTrack(track.path,stat,stats,track);
          tracks.push(song);
          if(!sizes.has(stat.size))sizes.set(stat.size,[]);
          sizes.get(stat.size).push(song);
        }catch(error){
          if(isMissing(error))missing.push(track);
          else{stats.errors++;tracks.push(track)}
        }
      }
      // Only compare equal-size candidates, streaming one file at a time. Never infer duplicates from titles.
      for(const group of sizes.values()){
        if(this.cancelled)break;
        if(group.length<2)continue;
        for(const track of group){
          if(this.cancelled)break;
          report(track);
          try{
            const hash=createHash('sha256');
            for await(const chunk of createReadStream(track.path)){
              if(this.cancelled)break;
              hash.update(chunk);
            }
            if(this.cancelled)break;
            const key=hash.digest('hex');stats.hashed++;
            if(!hashes.has(key))hashes.set(key,[]);
            hashes.get(key).push(track.path);
          }catch{stats.errors++}
        }
      }
      if(this.cancelled)return {...old,stats:{...stats,cancelled:true}};
      const duplicates=[...hashes.values()].filter(group=>group.length>1);
      const data={...old,tracks,missing,duplicates,stats};await this.save(data);return data;
    }finally{this.running=false}
  }
  async scan(mode,onProgress=()=>{}, explicitRoots) {
    if(this.running)throw new Error('已有扫描正在进行');
    this.running=true;this.cancelled=false;
    try {
      const old=await this.load();
      const roots=explicitRoots||(mode==='incremental'&&old.roots.length?old.roots:await this.roots());
      const previous=new Map(old.tracks.map(track=>[pathKey(track.path),track]));
      const missing=new Map((old.missing||[]).map(track=>[pathKey(track.path),track]));
      const tracks=[];const seen=new Set(),visited=new Set(),failed=[],unreadable=new Set();
      const stats={mode,visited:0,found:0,added:0,updated:0,unchanged:0,removed:0,errors:0,current:'',cancelled:false};
      let lastReport=0;
      const report=(force=false)=>{if(force||Date.now()-lastReport>180){lastReport=Date.now();onProgress({...stats})}};
      const stack=[...roots];
      while(stack.length&&!this.cancelled){
        const directory=stack.pop(),prefix=directoryPrefix(directory);if(visited.has(prefix))continue;
        visited.add(prefix);stats.current=directory;stats.visited++;report();
        let entries;
        try{entries=await fs.readdir(directory,{withFileTypes:true})}catch{stats.errors++;failed.push(prefix);continue}
        for(const entry of entries){
          if(this.cancelled)break;
          const full=path.join(directory,entry.name);
          if(entry.isSymbolicLink()){failed.push(directoryPrefix(full));unreadable.add(pathKey(full));continue}
          if(entry.isDirectory()){
            if(!skipped.has(entry.name.toLowerCase()))stack.push(full);else failed.push(directoryPrefix(full));
            continue;
          }
          if(!entry.isFile()||!extensions.has(path.extname(entry.name).toLowerCase()))continue;
          try{
            const key=pathKey(full);if(seen.has(key))continue;
            const stat=await fs.stat(full),existing=previous.get(key)||missing.get(key);
            if(mode==='incremental'&&existing?.genres&&existing.size===stat.size&&existing.mtime===stat.mtimeMs){tracks.push(existing);stats.unchanged++}
            else{
              tracks.push(await readTrack(existing?.path||full,stat,stats,existing));
              if(existing)stats.updated++;else stats.added++;
            }
            seen.add(key);missing.delete(key);stats.found++;
            report();
          }catch{stats.errors++;unreadable.add(pathKey(full))}
        }
      }
      if(this.cancelled){stats.cancelled=true;report(true);return {...old,stats}}
      // Inaccessible subtrees/drives are retained rather than mistaken for deleted files.
      for(const track of old.tracks){
        const key=pathKey(track.path);if(seen.has(key))continue;
        if(unreadable.has(key)||failed.some(prefix=>key.startsWith(prefix))||!roots.some(root=>key.startsWith(directoryPrefix(root))))tracks.push(track);
        else{stats.removed++;missing.set(key,track)}
      }
      const data={tracks,missing:[...missing.values()],cues:old.cues||[],roots:explicitRoots?[...new Set([...old.roots,...roots])]:roots,lastScan:new Date().toISOString(),stats};
      await this.save(data);
      report(true);return data;
    }finally{this.running=false}
  }
  cancel(){this.cancelled=true;}
}
module.exports={Library};
