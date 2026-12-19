// Library edits are metadata overlays; original audio files are never rewritten or deleted.
let libraryEdits={hidden:[],tags:{}};
try{libraryEdits=JSON.parse(localStorage.getItem('bt-library-edits')||'{"hidden":[],"tags":{}}')}catch{}
let removedTracks=new Map(),libraryProposalError='';
const editableFields=['title','artist','album','albumArtist','year','track','disc'];
let overlaySource=null,overlayCount=0;
function overlayLibrary(){
 if(overlaySource===diskLibrary.tracks&&overlayCount===diskLibrary.tracks.length)return;
 const currentPath=diskLibrary.tracks[diskIndex]?.path;
 const hidden=new Set(libraryEdits.hidden);
 diskLibrary.tracks=diskLibrary.tracks.filter(song=>{if(hidden.has(song.path)){removedTracks.set(song.path,song);return false}return true}).map(song=>({...song,...libraryEdits.tags[song.path]}));
 diskIndex=currentPath?diskLibrary.tracks.findIndex(song=>song.path===currentPath):-1;
 overlaySource=diskLibrary.tracks;overlayCount=overlaySource.length;
}
function saveLibraryEdits(){localStorage.setItem('bt-library-edits',JSON.stringify(libraryEdits));overlaySource=null;overlayLibrary()}
function searchLibraryForAI(query){return diskLibrary.tracks.filter(musicSearch(query)).map(song=>({id:song.path}))}
function parseLibraryProposal(content,aliases){
 libraryProposalError='';
 for(const match of content.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi))try{
  const candidate=JSON.parse(match[1]).library;if(!candidate)continue;
  if(!Array.isArray(candidate.operations)||!candidate.operations.length||candidate.operations.length>200)throw new Error('操作条数必须为 1–200');
  const known=new Map(diskLibrary.tracks.map(song=>[song.path,song]));
   const seen=new Set();
   const operations=candidate.operations.map(operation=>{
    if(!['update','remove','restore'].includes(operation.action)||typeof operation.id!=='string')throw new Error('无效库操作');
    if(aliases)operation.id=aliases.get(operation.id);
    if(seen.has(operation.id))throw new Error('同一首曲目的操作请合并');
    seen.add(operation.id);
   if(operation.action==='restore'?!removedTracks.has(operation.id):!known.has(operation.id))throw new Error('曲目不存在或不在授权范围');
   const fields={};if(operation.action==='update'){
    if(!operation.fields||typeof operation.fields!=='object')throw new Error('缺少标签字段');
    Object.entries(operation.fields).forEach(([field,value])=>{
     if(!editableFields.includes(field))throw new Error('不允许修改字段 '+field);
     if(['year','track','disc'].includes(field)){if(!Number.isInteger(value)||value<0||value>9999)throw new Error('无效数字标签');}
     else if(typeof value!=='string'||value.length>500)throw new Error('无效文字标签');fields[field]=value;
    });if(!Object.keys(fields).length)throw new Error('标签变更为空');
   }
   return {action:operation.action,id:operation.id,fields};
  });return {operations,reason:String(candidate.reason||'')};
 }catch(error){libraryProposalError=error.message}
 return null;
}
function confirmLibraryProposal(proposal){
 // Validate again against current library before any mutation.
 const validated=parseLibraryProposal('```json\n'+JSON.stringify({library:proposal})+'\n```');if(!validated)throw new Error(libraryProposalError||'方案已失效');
 validated.operations.forEach(operation=>{
  if(operation.action==='update')libraryEdits.tags[operation.id]={...libraryEdits.tags[operation.id],...operation.fields};
  else if(operation.action==='remove'){if(!libraryEdits.hidden.includes(operation.id))libraryEdits.hidden.push(operation.id)}
  else{libraryEdits.hidden=libraryEdits.hidden.filter(id=>id!==operation.id);const song=removedTracks.get(operation.id);if(song&&!diskLibrary.tracks.some(item=>item.path===song.path))diskLibrary.tracks.push(song);removedTracks.delete(operation.id)}
  });saveLibraryEdits();reconcileQueue();render();
}
function showRemovedMusic(){talkDialog('已移出音乐库',dialog=>{
 const entries=[...removedTracks.values()];if(!entries.length)dialog.append(textNode('p','没有已加载的移出项；重新扫描可加载隐藏记录以便恢复。'));
 entries.forEach(song=>dialog.append(talkButton('恢复：'+song.title,()=>{confirmLibraryProposal({operations:[{action:'restore',id:song.path}]});closeTalkModal()})));
 dialog.append(talkButton('导入新音乐',()=>{closeTalkModal();if(window.AndroidMedia)AndroidMedia.importAudio();else queueInput.click()}));
})}
const organizerRender=render;
render=function(){overlayLibrary();return organizerRender()};
render();
