let diskLibrary={tracks:[],roots:[]},scanBusy=false,scanProgress=null,scanError='';
const beforeLibraryRender=render;
let diskIndex=-1;
let webLoad=0;
async function playWebSong(song,position=0){
    const revision=++webLoad;
    audio.pause();if(objectUrl?.startsWith('blob:'))URL.revokeObjectURL(objectUrl);
    objectUrl=song.file?URL.createObjectURL(song.file):song.url;audio.src=objectUrl;localName=song.title;seconds=position;playing=false;audio.loop=repeat&&!activeClip;
    if(sourceTime(position)>0)audio.currentTime=sourceTime(position);
    try{
        if(!audioContext){audioContext=new AudioContext();analyser=audioContext.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.7;audioContext.createMediaElementSource(audio).connect(analyser);analyser.connect(audioContext.destination);data=new Uint8Array(analyser.frequencyBinCount)}
        connectEqualizer();audio.volume=outputVolume();await audioContext.resume();if(revision!==webLoad)return;
        await audio.play();if(revision!==webLoad)return;playing=!audio.paused;
    }catch(error){if(revision===webLoad){playing=false;throw error}}
}
function makeKey(text,handler){const key=document.createElement('button');key.className='key';key.textContent=text;key.onclick=handler;return key}
function scanMarkup(){
    const pane=document.createElement('section');pane.className='eq-panel scan-panel';
    const heading=document.createElement('div');heading.className='eq-head';heading.textContent='MEDIA INDEX / 本地音乐库';pane.append(heading);
    const summary=document.createElement('p');summary.className='eq-status';summary.textContent=`${diskLibrary.tracks.length} 首音乐 / ${libraryGroups().length} 张专辑`;pane.append(summary);
    const actions=document.createElement('div');actions.className='library-actions';
    actions.append(makeKey('全盘扫描',()=>startScan('full')),makeKey('增量扫描',()=>startScan('incremental')));pane.append(actions);
    if(!window.AndroidMedia)actions.append(makeKey('选择文件夹',()=>startScan('folder')),makeKey('检查文件',()=>startScan('check')));
    if(scanBusy){actions.querySelectorAll('button').forEach(button=>button.disabled=true);if(!window.AndroidMedia)pane.append(makeKey('取消扫描',()=>window.musicLibrary.cancel()))}
    const progress=document.createElement('div');progress.id='scan-progress';progress.className='eq-status';pane.append(progress);
    const info=document.createElement('p');info.className='eq-status';info.textContent=window.AndroidMedia?'扫描系统已授权的音乐，保留通过文件选择器导入的歌曲。':'增量扫描只更新上次范围内的变动。检查文件会查找缺失曲目，并逐字节校验同样大小的文件。重复项只列出位置，不会删除。';pane.append(info);
    const roots=document.createElement('p');roots.className='eq-status';roots.textContent='上次扫描范围：'+(diskLibrary.roots.join('  ')||'尚未扫描');pane.append(roots);
    if(!scanBusy&&!window.AndroidMedia)showFileIssues(pane);
    if(!scanBusy&&window.musicLibrary?.updateCue)cueManager(pane);
    screen.append(pane);updateScanStatus();
}
function showFileIssues(pane){
    const missing=diskLibrary.missing||[],duplicates=diskLibrary.duplicates||[];
    if(missing.length){
        pane.append(textNode('div',`缺失文件 · ${missing.length} 首`,'eq-head'));
        const rows=textNode('div','','missing-files');pane.append(rows);
        function addRows(offset){
            for(const song of missing.slice(offset,offset+30)){
                const row=textNode('div','','file-issue'),label=textNode('div','');
                label.append(textNode('b',song.title),textNode('small',song.path));
                row.append(label,receiverKey('重新关联',()=>relinkFile(song.path),'重新关联 '+song.title));rows.append(row);
            }
            if(missing.length>offset+30){const more=receiverKey('更多缺失文件',()=>{more.remove();addRows(offset+30)});rows.append(more)}
        }
        addRows(0);
    }
    if(duplicates.length){
        pane.append(textNode('div',`内容相同 · ${duplicates.length} 组`,'eq-head'));
        for(const group of duplicates){
            const row=textNode('details','','duplicate-files');
            row.append(textNode('summary',`${group.length} 份 · ${songsById.get(group[0])?.title||group[0]}`));
            for(const path of group)row.append(textNode('p',path));
            pane.append(row);
        }
    }
}
async function relinkFile(id){
    if(scanBusy)return;
    try{
        const result=await window.musicLibrary.relink(id);if(!result)return;
        applyRelink(id,result);scanProgress=null;scanError='';playback.error='';
    }catch(error){scanError='重新关联失败：'+error.message}
    render();
}
function updateScanStatus(){
    const status=document.getElementById('scan-progress');if(!status)return;
    if(scanError){status.textContent=scanError;return}
    const p=scanProgress||(scanBusy?null:diskLibrary.stats);
    if(p?.cancelled){status.textContent='已取消，原音乐库未更改。';return}
    if(p?.mode==='check'){
        status.textContent=scanBusy?`检查中 · 已检查 ${p.visited} / ${p.total} 首 · 已校验 ${p.hashed} 首\n${p.current}`:
            `检查完成 · 缺失 ${diskLibrary.missing?.length||0} 首 / 内容重复 ${diskLibrary.duplicates?.length||0} 组 / 读取失败 ${p.errors} 次`;
        return;
    }
    status.textContent=p?`${scanBusy?'扫描中':'扫描完成'}：找到 ${p.found} 首 / 新增 ${p.added} / 更新 ${p.updated} / 未改动 ${p.unchanged} / 移除 ${p.removed} / 跳过或读取失败 ${p.errors}\n${scanBusy?p.current:''}`:scanBusy?'正在准备扫描…':'选择扫描方式，建立或更新音乐库。';
}
async function startScan(mode){
    if(scanBusy)return;
    if(!window.musicLibrary){scanError='请在桌面软件中使用扫描功能';page='scan';render();return}
    scanBusy=true;scanError='';scanProgress=null;page='scan';render();
    try{const result=await window.musicLibrary.scan(mode);if(result){if(!result.stats.cancelled)installLibrary(result);scanProgress=result.stats}else scanError='已取消选择，曲库未更改。'}
    catch(error){scanError='扫描失败：'+error.message}
    finally{scanBusy=false;render()}
}
render=function(){
    document.querySelectorAll('.navigation .key').forEach((key,index)=>{
        const active=index===(page==='albums'||page==='album'?0:page==='tracks'||page==='playlist'||page==='scan'?1:page==='player'?2:-1);
        key.classList.toggle('active',active);key.setAttribute('aria-current',active?'page':'false');key.setAttribute('aria-pressed',String(active));
    });
    if(page==='playlist'){screen.replaceChildren();queueView();return}
    if(page==='tracks'){screen.replaceChildren();trackArchive();return}
    if(page==='scan'){screen.replaceChildren();scanMarkup();return}
    if(page==='albums'){screen.replaceChildren();renderDiskLibrary();return}
    beforeLibraryRender();
    document.querySelectorAll('.preset .key')[4]?.remove();
    document.querySelector('.knobrow > div:last-child')?.remove();
};
if(window.musicLibrary)window.musicLibrary.onProgress(progress=>{scanProgress=progress;updateScanStatus()});
render();
