const fs=require('node:fs/promises');
const path=require('node:path');
const {fileURLToPath}=require('node:url');
const {createHash}=require('node:crypto');

async function readListText(file){
 const {size}=await fs.stat(file);
 if(size>8*1024*1024)throw new Error('歌单大于 8 MB，请拆分后导入');
 const bytes=await fs.readFile(file);
 try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{
  if(path.extname(file).toLowerCase()==='.m3u8')throw new Error('M3U8 文件需要使用 UTF-8 编码');
  return new TextDecoder('gb18030').decode(bytes);
 }
}

// Resolve entries only against the existing catalog. Reading a playlist never scans a new directory.
async function readPlaylist(file,tracks){
 const text=await readListText(file);
 const known=new Map(tracks.map(song=>[path.normalize(song.path).toLowerCase(),song.path]));
 const ids=new Set();let skipped=0;
 for(const line of text.split(/\r\n?|\n/)){
  const entry=line.trim();if(!entry||entry.startsWith('#'))continue;
  try{
   const full=/^file:/i.test(entry)?fileURLToPath(entry):path.resolve(path.dirname(file),entry);
   const id=known.get(path.normalize(full).toLowerCase());
   if(id)ids.add(id);else skipped++;
  }catch{skipped++}
 }
 return {name:path.basename(file,path.extname(file)),ids:[...ids],skipped};
}

async function readCue(file,tracks){
 const text=await readListText(file);
 const known=new Map(tracks.map(track=>[path.normalize(track.path).toLowerCase(),track]));
 const key=createHash('sha256').update(path.resolve(file).toLowerCase()).digest('hex').slice(0,24);
 const sheet={key,title:path.basename(file,path.extname(file)),artist:'',tracks:[]};
 let source,track;
 for(const raw of text.split(/\r\n?|\n/)){
  const line=raw.trim();if(!line)continue;
  const field=line.match(/^(TITLE|PERFORMER|REM DATE|REM GENRE)\s+(.+)$/i);
  if(field){
   const value=field[2].replace(/^"(.*)"$/,'$1').trim();
   switch(field[1].toUpperCase()){
    case 'PERFORMER':(track||sheet).artist=value;break;
    case 'TITLE':(track||sheet).title=value;break;
    case 'REM DATE':if(/^\d{4}/.test(value))sheet.year=Number(value.slice(0,4));break;
    case 'REM GENRE':sheet.genre=value;break;
   }
  }else if(/^FILE\s/i.test(line)){
   const entry=line.match(/^FILE\s+(?:"([^"]+)"|(.+?))\s+\S+$/i);
   if(!entry)throw new Error('CUE 文件名格式有误');
   const name=entry[1]||entry[2];
   source=known.get(path.resolve(path.dirname(file),name).toLowerCase());
   if(!source)throw new Error(`请先将 CUE 对应的音频文件加入曲库：${name}`);
   if(!(source.duration>0))throw new Error(`无法读取整轨时长：${name}`);
   track=null;
  }else if(/^TRACK\s/i.test(line)){
   const number=Number(line.match(/^TRACK\s+(\d{1,2})\s+AUDIO$/i)?.[1]);
   if(!source||!number||number<=(sheet.tracks.at(-1)?.number||0))throw new Error('CUE 需要按升序排列的音频轨道');
   track={id:`cue:${key}:${number}`,number,sourceId:source.path};sheet.tracks.push(track);
  }else if(/^INDEX\s+0?1\b/i.test(line)){
   const point=line.match(/^INDEX\s+0?1\s+(\d+):(\d\d):(\d\d)$/i);
   if(!track||track.start!==undefined||!point||+point[2]>=60||+point[3]>=75)throw new Error('CUE 的 INDEX 01 时间无效');
   // CUE offsets count CD frames (75 per second), not decimal hundredths.
   track.start=Number(point[1])*60+Number(point[2])+Number(point[3])/75;
   if(track.start>=source.duration)throw new Error(`第 ${track.number} 轨超出音频时长`);
   const previous=sheet.tracks.at(-2);
   if(previous?.sourceId===source.path){
    if(!(track.start>previous.start))throw new Error('同一文件内的分轨时间必须递增');
    previous.end=track.start;
   }
  }
 }
 if(!sheet.tracks.length||sheet.tracks.some(item=>item.start===undefined))throw new Error('CUE 缺少有效音轨或 INDEX 01');
 return sheet;
}

async function writePlaylist(file,ids,tracks){
 const known=new Set(tracks.map(song=>song.path));
 const lines=['#EXTM3U'];
 for(const id of new Set(ids)){
  if(!known.has(id))continue;
  const relative=path.relative(path.dirname(file),id).replaceAll('\\','/');
  lines.push(relative.startsWith('#')||relative.startsWith(' ')?'./'+relative:relative);
 }
 if(lines.length===1)throw new Error('歌单里没有可导出的本地音乐');
 if(path.extname(file).toLowerCase()!=='.m3u8')throw new Error('请选择 .m3u8 作为扩展名');
 await fs.writeFile(file,lines.join('\r\n')+'\r\n','utf8');
 return {count:lines.length-1};
}
module.exports={readPlaylist,writePlaylist,readCue};
