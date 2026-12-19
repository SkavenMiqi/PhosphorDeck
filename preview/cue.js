// A sheet is stored once beside the physical index. Virtual tracks only exist in the UI catalog.
function expandCues(data){
 if(!data.cues?.length)return data;
 const tracks=data.tracks.filter(song=>!song.cueKey),missingClips=[];
 const sources=new Map(tracks.map(song=>[song.path,song]));
 const missing=new Map((data.missing||[]).map(song=>[song.path,song]));
 for(const sheet of data.cues){
  for(const part of sheet.tracks){
   const source=sources.get(part.sourceId)||missing.get(part.sourceId);if(!source)continue;
   const end=part.end??source.duration;
   const song={...source,path:part.id,sourceId:part.sourceId,cueKey:sheet.key,start:part.start,end,
    title:part.title||`第 ${part.number} 轨`,artist:part.artist||sheet.artist||source.artist,
    album:sheet.title,albumArtist:sheet.artist||source.albumArtist,year:sheet.year||source.year,
    genres:sheet.genre?[sheet.genre]:source.genres,track:part.number,disc:1,duration:end-part.start};
   if(missing.has(part.sourceId)||end>source.duration+.01||!(song.duration>0))missingClips.push(song);
   else tracks.push(song);
  }
 }
 return {...data,tracks,missingClips};
}
async function manageCue(remove){
 if(scanBusy)return;
 try{
  if(remove&&!confirm('移出这张 CUE 的分轨？整轨音频和原始文件会保留。'))return;
  const data=await window.musicLibrary.updateCue(remove);if(!data)return;
  installLibrary(data);scanError='';playback.error='';page='scan';
 }catch(error){scanError=error.message;page='scan'}
 render();
}
function cueManager(pane){
 const head=textNode('div','','eq-head');
 head.append(textNode('span','CUE / 整轨分曲'),receiverKey('导入 CUE',()=>manageCue()));pane.append(head);
 if(!diskLibrary.cues?.length){
  pane.append(textNode('p','先将整轨音频加入曲库，再导入配套的 .cue 文件。分轨可单独收藏、排队和续播。','eq-status'));return;
 }
 for(const sheet of diskLibrary.cues){
  const ids=sheet.tracks.map(part=>part.id).filter(isPlayable);
  const panel=textNode('div','','cue-sheet');
  panel.append(textNode('b',sheet.title),textNode('small',`${ids.length} / ${sheet.tracks.length} 轨可用`));
  const keys=textNode('div','','record-tabs');
  const play=receiverKey('播放',()=>{page='player';return playListFrom({ids})});
  const append=receiverKey('加入队尾',()=>{if(editQueue([...playback.ids,...ids]))openQueue()});
  const save=receiverKey('存为歌单',()=>playlistDialog({ids,name:sheet.title}));
  play.disabled=append.disabled=save.disabled=!ids.length;
  keys.append(play,append,save,receiverKey('移出分轨',()=>manageCue(sheet.key)));panel.append(keys);pane.append(panel);
 }
}

// Let the media element own physical EOF. Pausing even 2 ms early can suppress
// 'ended'. Only arm a separate clock for a boundary inside the source file.
let clipTimer;
function scheduleClipEnd(){
 clearTimeout(clipTimer);
 if(!activeClip||nativeMode||!objectUrl||audio.paused||audio.seeking||audio.ended||playback.loading)return;
 if(activeClip.end>=audio.duration)return;
 const remaining=activeClip.end-audio.currentTime;
 if(remaining>.002){clipTimer=setTimeout(scheduleClipEnd,Math.max(8,remaining*1000));return}
 audio.pause();playing=false;syncTransport(activeClip.duration,activeClip.duration);next(1,true);
}
for(const event of ['playing','pause','seeked','seeking','timeupdate','ended'])audio.addEventListener(event,scheduleClipEnd);
