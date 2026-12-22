// Baidu Netdisk + WebDAV/AList folder browser and streaming cache panel.
(()=>{
if(window.AndroidMedia?.cloudCall&&!window.musicCloud){
  const pending=new Map();
  let seq=0;
  window.__onAndroidCloud=function(reqId,raw){
    const entry=pending.get(reqId);if(!entry)return;
    pending.delete(reqId);
    try{
      const parsed=JSON.parse(raw);
      if(parsed.ok)entry.resolve(parsed.data);
      else entry.reject(new Error(parsed.error||'网盘请求失败'));
    }catch(error){entry.reject(error)}
  };
  const invoke=(action,payload={})=>new Promise((resolve,reject)=>{
    const id='c_'+(++seq)+'_'+Date.now();
    pending.set(id,{resolve,reject});
    try{AndroidMedia.cloudCall(id,action,JSON.stringify(payload))}
    catch(error){pending.delete(id);reject(error)}
  });
  window.musicCloud={
    config:()=>invoke('config'),
    save:input=>invoke('save',input),
    baiduDeviceStart:(appKey,secretKey)=>invoke('baiduDeviceStart',{appKey,secretKey}),
    baiduDevicePoll:deviceCode=>invoke('baiduDevicePoll',{deviceCode}),
    list:dir=>invoke('list',{dir}),
    search:(keyword,dir)=>invoke('search',{keyword,dir}),
    clearCache:()=>invoke('clearCache'),
    openExternal:url=>invoke('openExternal',{url}),
  };
}

function loadBookmarks(){
  try{
    const raw=JSON.parse(localStorage.getItem('bt-cloud-bookmarks')||'[]');
    if(Array.isArray(raw))return raw.filter(b=>b&&typeof b.path==='string'&&b.path);
  }catch{}
  return [];
}
function saveBookmarks(list){
  try{localStorage.setItem('bt-cloud-bookmarks',JSON.stringify(list))}catch{}
}
const cloud={
  config:null,
  loadedConfig:false,
  showSettings:false,
  draftMode:'baidu',
  dir:'/',
  coverUrl:'',
  folders:[],
  tracks:[],
  searchQuery:'',
  searchResults:null,
  bookmarks:loadBookmarks(),
  filter:'',
  loading:false,
  error:'',
  notice:'',
  auth:null,
  authTimer:null,
  draft:{appKey:'',secretKey:'',token:'',baiduRoot:'',webdavUrl:'',webdavUser:'',webdavPass:'',webdavRoot:''},
  get connected(){return Boolean(this.config?.connected)},
};
function isBookmarked(dirPath){
  return cloud.bookmarks.some(b=>b.path===dirPath);
}
function toggleBookmark(dirPath){
  const clean=dirPath||'/';
  const idx=cloud.bookmarks.findIndex(b=>b.path===clean);
  if(idx>=0){
    cloud.bookmarks.splice(idx,1);
    cloud.notice='已移除目录书签：'+clean;
  }else{
    const name=clean.split('/').filter(Boolean).at(-1)||'根目录';
    cloud.bookmarks.unshift({name,path:clean});
    cloud.bookmarks.length=Math.min(12,cloud.bookmarks.length);
    cloud.notice='已收藏目录书签：'+name;
  }
  saveBookmarks(cloud.bookmarks);
  if(page==='cloud')render();
  window.onCloudTrayUpdate?.();
}
window.cloudState=cloud;

const make=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n};
function fmtBytes(bytes){
  const n=Number(bytes)||0;
  if(n<1024)return n+' B';
  if(n<1048576)return (n/1024).toFixed(1)+' KB';
  if(n<1073741824)return (n/1048576).toFixed(1)+' MB';
  return (n/1073741824).toFixed(2)+' GB';
}
function stopAuthPoll(){
  if(cloud.authTimer){clearInterval(cloud.authTimer);cloud.authTimer=null}
  cloud.auth=null;
}

// Secondary-screen bottom-bar quick toggle next to the AI launcher.
const cloudCall=make('button','cloud-call','网盘');
cloudCall.type='button';
cloudCall.title='百度网盘 / WebDAV 文件夹听歌';
cloudCall.ariaLabel='打开网盘曲库';
cloudCall.onclick=()=>{if(page==='cloud'){page='player';render()}else openCloud()};
const aiBtn=document.querySelector('.ai-call');
if(aiBtn)aiBtn.before(cloudCall);else bottomNavigation.after(cloudCall);

function syncCloudCall(){
  const active=page==='cloud';
  cloudCall.dataset.latchState=String(active);
  latch(cloudCall,active);
  if(active)cloudCall.setAttribute('aria-current','page');else cloudCall.removeAttribute('aria-current');
}

async function ensureConfig(){
  if(!window.musicCloud)return null;
  if(!cloud.loadedConfig){
    cloud.config=await window.musicCloud.config();
    cloud.loadedConfig=true;
    cloud.draftMode=cloud.config.mode||'baidu';
    cloud.draft.appKey=cloud.config.baiduAppKey||'';
    cloud.draft.baiduRoot=cloud.config.baiduRoot||'/';
    cloud.draft.webdavUrl=cloud.config.webdavUrl||'';
    cloud.draft.webdavUser=cloud.config.webdavUser||'';
    cloud.draft.webdavRoot=cloud.config.webdavRoot||'/';
    cloud.dir=cloud.draftMode==='webdav'?(cloud.config.webdavRoot||'/'):(cloud.config.baiduRoot||'/');
    if(!cloud.config.connected)cloud.showSettings=true;
  }
  return cloud.config;
}

async function openCloud(){
  page='cloud';
  cloud.error='';
  render();
  if(!window.musicCloud){cloud.error='当前预览环境未接入网盘服务，请在桌面版或安卓手机中使用。';render();return}
  try{
    await ensureConfig();
    if(cloud.config.connected&&!cloud.folders.length&&!cloud.tracks.length){
      await loadCloudDir(cloud.dir);
    }else render();
  }catch(error){
    cloud.error=error.message;
    render();
  }
}
window.openCloud=openCloud;

async function loadCloudDir(targetDir){
  if(!window.musicCloud||cloud.loading)return;
  cloud.loading=true;cloud.error='';cloud.notice='';cloud.searchResults=null;cloud.searchQuery='';
  if(targetDir)cloud.dir=targetDir;
  if(page==='cloud')render();
  window.onCloudTrayUpdate?.();
  try{
    const res=await window.musicCloud.list(cloud.dir);
    cloud.dir=res.dir||'/';
    cloud.coverUrl=res.coverUrl||'';
    cloud.folders=res.folders||[];
    cloud.tracks=res.tracks||[];
    cloud.filter='';
    if(cloud.config){
      cloud.config.cacheBytes=res.cacheBytes??cloud.config.cacheBytes;
      cloud.config.cacheCount=res.cacheCount??cloud.config.cacheCount;
    }
    window.registerCloudTracks?.(cloud.tracks);
  }catch(error){
    cloud.error=error.message;
  }finally{
    cloud.loading=false;
    if(page==='cloud')render();
    window.onCloudTrayUpdate?.();
  }
}
async function searchCloudAudio(keyword){
  if(!window.musicCloud||cloud.loading)return;
  const q=String(keyword||'').trim();
  if(!q){cloud.searchResults=null;cloud.searchQuery='';if(page==='cloud')render();window.onCloudTrayUpdate?.();return}
  cloud.loading=true;cloud.error='';cloud.notice='';cloud.searchQuery=q;
  if(page==='cloud')render();
  window.onCloudTrayUpdate?.();
  try{
    const root=cloud.config?.mode==='webdav'?(cloud.config.webdavRoot||'/'):(cloud.config?.baiduRoot||'/');
    const res=await window.musicCloud.search(q,root);
    cloud.searchResults=res.tracks||[];
    window.registerCloudTracks?.(cloud.searchResults);
    cloud.notice=`网盘搜索「${q}」找到 ${cloud.searchResults.length} 首音频`;
  }catch(error){
    cloud.error=error.message;
    cloud.searchResults=[];
  }finally{
    cloud.loading=false;
    if(page==='cloud')render();
    window.onCloudTrayUpdate?.();
  }
}

async function startBaiduDevice(appKey,secretKey){
  if(!window.musicCloud)return;
  stopAuthPoll();
  cloud.draft.appKey=appKey;cloud.draft.secretKey=secretKey;
  cloud.error='';cloud.notice='正在向百度网盘请求授权码…';render();
  try{
    const info=await window.musicCloud.baiduDeviceStart(appKey,secretKey);
    if(cloud.config){
      if(appKey.trim())cloud.config.baiduAppKey=appKey.trim();
      if(secretKey.trim())cloud.config.hasBaiduSecret=true;
    }
    cloud.auth={...info,startedAt:Date.now()};
    cloud.notice='请扫描二维码或在浏览器打开链接并输入上方授权码，授权后将自动连接。';
    render();
    const intervalMs=Math.max(4000,(info.interval||5)*1000);
    cloud.authTimer=setInterval(async()=>{
      if(!cloud.auth)return;
      if(Date.now()-cloud.auth.startedAt>(cloud.auth.expiresIn||300)*1000){
        stopAuthPoll();cloud.error='百度授权码已过期，请重新获取。';render();return;
      }
      try{
        const polled=await window.musicCloud.baiduDevicePoll(cloud.auth.deviceCode);
        if(!polled.pending){
          stopAuthPoll();
          cloud.config=polled.config;
          cloud.loadedConfig=true;
          cloud.showSettings=false;
          cloud.notice='百度网盘授权成功！正在读取目录…';
          cloud.dir=cloud.config.baiduRoot||'/';
          await loadCloudDir(cloud.dir);
        }
      }catch(error){
        stopAuthPoll();cloud.error='授权失败：'+error.message;render();
      }
    },intervalMs);
  }catch(error){
    cloud.error=error.message;cloud.notice='';render();
  }
}

function playCloudTrack(song,allTracks){
  const list=(allTracks&&allTracks.length?allTracks:cloud.tracks);
  window.registerCloudTracks?.(list);
  const ids=list.map(t=>t.path);
  return playListFrom({ids},song.path);
}
function playCloudFolder(allTracks){
  const list=(allTracks&&allTracks.length?allTracks:cloud.tracks);
  if(!list.length)return;
  window.registerCloudTracks?.(list);
  return playListFrom({ids:list.map(t=>t.path)});
}
function appendCloudFolder(allTracks){
  const list=(allTracks&&allTracks.length?allTracks:cloud.tracks);
  if(!list.length)return;
  window.registerCloudTracks?.(list);
  const ids=list.map(t=>t.path);
  if(editQueue([...playback.ids,...ids])){
    cloud.notice=`已将当前文件夹 ${ids.length} 首曲目加入播放队列`;
    render();
  }
}

function renderSettings(panel){
  const cfg=cloud.config||{mode:'baidu',baiduRoot:'/',webdavRoot:'/',cacheMaxMb:512};
  const box=make('div','cloud-settings');

  const modeTabs=make('div','record-tabs cloud-mode-tabs');
  for(const [m,label] of [['baidu','百度网盘直连'],['webdav','WebDAV / AList']]){
    const btn=receiverKey(label,()=>{cloud.draftMode=m;stopAuthPoll();cloud.error='';render()},label,cloud.draftMode===m);
    modeTabs.append(btn);
  }
  box.append(modeTabs);

  if(cloud.draftMode==='baidu'){
    const form=make('div','cloud-form');
    const row1=make('div','cloud-grid-2');
    const appKeyInput=make('input','cloud-input');appKeyInput.placeholder='百度开放平台 AppKey（扫码登录需填）';appKeyInput.value=cloud.draft.appKey||cfg.baiduAppKey||'';
    appKeyInput.oninput=()=>{cloud.draft.appKey=appKeyInput.value};
    const secretInput=make('input','cloud-input');secretInput.type='password';secretInput.placeholder=cfg.hasBaiduSecret?'SecretKey 已保存（留空不变）':'百度开放平台 SecretKey';secretInput.value=cloud.draft.secretKey||'';
    secretInput.oninput=()=>{cloud.draft.secretKey=secretInput.value};
    row1.append(fieldWrap('APP KEY',appKeyInput),fieldWrap('SECRET KEY',secretInput));
    form.append(row1);

    const authActions=make('div','cloud-btn-row');
    const qrBtn=receiverKey('扫码 / 网页登录授权',()=>startBaiduDevice(appKeyInput.value,secretInput.value),'通过百度设备码 OAuth 授权登录');
    authActions.append(qrBtn);
    if(cfg.hasBaiduToken){
      authActions.append(receiverKey('断开当前授权',async()=>{
        stopAuthPoll();
        cloud.config=await window.musicCloud.save({clearBaiduToken:true});
        cloud.folders=[];cloud.tracks=[];cloud.notice='已断开百度网盘授权';render();
      },'清除已保存的百度 Token'));
    }
    form.append(authActions);

    if(cloud.auth){
      const card=make('div','cloud-oauth-vfd');
      const left=make('div','cloud-oauth-info');
      left.append(
        make('small','','BAIDU OAUTH · 等待授权'),
        make('strong','cloud-usercode',cloud.auth.userCode||'----'),
        make('p','',`授权地址：${cloud.auth.verificationUrl}`)
      );
      const oauthBtns=make('div','cloud-btn-row');
      oauthBtns.append(
        receiverKey('在浏览器打开授权',()=>window.musicCloud.openExternal(cloud.auth.verificationUrl),'在系统浏览器打开百度授权页'),
        receiverKey('取消授权',()=>{stopAuthPoll();cloud.notice='';render()},'取消本次授权')
      );
      left.append(oauthBtns);
      card.append(left);
      if(cloud.auth.qrcodeDataUrl){
        const img=make('img','cloud-qr');img.src=cloud.auth.qrcodeDataUrl;img.alt='百度网盘授权二维码';
        card.append(img);
      }
      form.append(card);
    }

    const divider=make('div','cloud-divider','或者直接粘贴 Access Token');
    form.append(divider);

    const row2=make('div','cloud-grid-2');
    const tokenInput=make('input','cloud-input');tokenInput.type='password';tokenInput.placeholder=cfg.hasBaiduToken?'Access Token 已保存（留空不变）':'粘贴百度网盘 Access Token';tokenInput.value=cloud.draft.token||'';
    tokenInput.oninput=()=>{cloud.draft.token=tokenInput.value};
    const rootInput=make('input','cloud-input');rootInput.placeholder='默认起始目录，例如 / 或 /音乐 或 /apps/应用名';rootInput.value=cloud.draft.baiduRoot||cfg.baiduRoot||'/';
    rootInput.oninput=()=>{cloud.draft.baiduRoot=rootInput.value};
    row2.append(fieldWrap('ACCESS TOKEN',tokenInput),fieldWrap('起始文件夹',rootInput));
    form.append(row2);

    const saveRow=make('div','cloud-btn-row');
    saveRow.append(receiverKey('保存并进入网盘',async()=>{
      cloud.error='';
      try{
        cloud.config=await window.musicCloud.save({
          mode:'baidu',
          baiduAppKey:appKeyInput.value,
          baiduSecretKey:secretInput.value,
          baiduAccessToken:tokenInput.value,
          baiduRoot:rootInput.value||'/',
        });
        cloud.draft.secretKey='';cloud.draft.token='';
        cloud.dir=cloud.config.baiduRoot||'/';
        if(cloud.config.connected){cloud.showSettings=false;await loadCloudDir(cloud.dir)}
        else{cloud.notice='配置已保存，请先点击「扫码 / 网页登录授权」或填入 Access Token。';render()}
      }catch(error){cloud.error=error.message;render()}
    },'保存百度网盘配置并读取目录'));
    form.append(saveRow);

    const tip=make('p','eq-status','说明：百度开放平台应用默认可访问 /apps/<应用名> 目录；拥有 netdisk 权限后可浏览全盘任意文件夹。播放采用边播边缓存（支持断点拖拽与后台播放）。');
    form.append(tip);
    box.append(form);
  }else{
    const form=make('div','cloud-form');
    const urlInput=make('input','cloud-input');urlInput.placeholder='例如 http://192.168.1.10:5244/dav/百度网盘';urlInput.value=cfg.webdavUrl||'';
    form.append(fieldWrap('WEBDAV / ALIST 地址',urlInput));

    const row=make('div','cloud-grid-3');
    const userInput=make('input','cloud-input');userInput.placeholder='用户名（可选）';userInput.value=cfg.webdavUser||'';
    const passInput=make('input','cloud-input');passInput.type='password';passInput.placeholder=cfg.hasWebdavPassword?'密码已保存（留空不变）':'密码或 Bearer Token';
    const rootInput=make('input','cloud-input');rootInput.placeholder='起始子目录，默认 /';rootInput.value=cfg.webdavRoot||'/';
    row.append(fieldWrap('用户名',userInput),fieldWrap('密码 / TOKEN',passInput),fieldWrap('起始文件夹',rootInput));
    form.append(row);

    const saveRow=make('div','cloud-btn-row');
    saveRow.append(receiverKey('保存并连接 WebDAV',async()=>{
      cloud.error='';
      try{
        cloud.config=await window.musicCloud.save({
          mode:'webdav',
          webdavUrl:urlInput.value,
          webdavUser:userInput.value,
          webdavPassword:passInput.value,
          webdavRoot:rootInput.value||'/',
        });
        cloud.dir=cloud.config.webdavRoot||'/';
        if(cloud.config.connected){cloud.showSettings=false;await loadCloudDir(cloud.dir)}
        else{cloud.error='请填写 WebDAV 地址';render()}
      }catch(error){cloud.error=error.message;render()}
    },'保存 WebDAV 配置并读取目录'));
    form.append(saveRow);

    const tip=make('p','eq-status','支持 AList / OpenList 挂载的百度网盘或任意标准 WebDAV 服务，自动跟随 302 音频直链并边播边缓存。');
    form.append(tip);
    box.append(form);
  }

  panel.append(box);
}

function fieldWrap(labelText,inputEl){
  const wrap=make('label','cloud-field');
  wrap.append(make('span','',labelText),inputEl);
  return wrap;
}

function renderBrowser(panel){
  const dir=cloud.dir||'/';
  const parts=dir.split('/').filter(Boolean);

  // VFD breadcrumb strip
  const crumbBar=make('div','cloud-crumbs');
  const navBtns=make('div','cloud-crumb-nav');
  const upBtn=receiverKey('↑ 上级',()=>{
    const parent='/'+parts.slice(0,-1).join('/');
    loadCloudDir(parent||'/');
  },'返回上一级文件夹');
  upBtn.disabled=parts.length===0||cloud.loading;
  const rootPath=cloud.config?.mode==='webdav'?(cloud.config.webdavRoot||'/'):(cloud.config?.baiduRoot||'/');
  const rootBtn=receiverKey('根目录',()=>loadCloudDir(rootPath),'回到默认根目录');
  rootBtn.disabled=cloud.loading;
  const starBtn=receiverKey(isBookmarked(dir)?'★ 已收藏':'☆ 收藏目录',()=>toggleBookmark(dir),'将当前网盘文件夹加入快捷书签',isBookmarked(dir));
  navBtns.append(upBtn,rootBtn,starBtn);

  const trail=make('div','cloud-trail');
  const rootCrumb=make('button','cloud-crumb','ROOT');rootCrumb.type='button';rootCrumb.onclick=()=>loadCloudDir('/');
  trail.append(rootCrumb);
  let acc='';
  parts.forEach((seg,i)=>{
    acc+='/'+seg;
    const target=acc;
    trail.append(make('span','cloud-sep','/'));
    const btn=make('button','cloud-crumb'+(i===parts.length-1?' current':''),seg);
    btn.type='button';btn.onclick=()=>loadCloudDir(target);
    trail.append(btn);
  });
  crumbBar.append(navBtns,trail);
  if(cloud.coverUrl){
    const cov=make('img','cloud-dir-cover');cov.src=cloud.coverUrl;cov.alt='专辑封面';
    crumbBar.prepend(cov);
  }
  panel.append(crumbBar);

  if(cloud.bookmarks.length){
    const bmBar=make('div','cloud-bm-bar');
    bmBar.append(make('span','cloud-bm-label','BOOKMARKS'));
    for(const bm of cloud.bookmarks){
      const b=receiverKey('★ '+bm.name,()=>loadCloudDir(bm.path),bm.path,bm.path===dir&&!cloud.searchResults);
      b.classList.add('cloud-bm-pill');
      bmBar.append(b);
    }
    panel.append(bmBar);
  }

  // Folder action bar & filter + cloud-wide search
  const activeTracks=cloud.searchResults!==null?cloud.searchResults:cloud.tracks;
  const q=cloud.filter.trim().toLowerCase();
  const visibleFolders=cloud.searchResults!==null?[]:(q?cloud.folders.filter(f=>f.name.toLowerCase().includes(q)):cloud.folders);
  const visibleTracks=q?activeTracks.filter(t=>(t.title+' '+t.artist+' '+t.filename).toLowerCase().includes(q)):activeTracks;

  const toolbar=make('div','cloud-toolbar');
  const playAll=receiverKey(`▶ 整夹播放 (${visibleTracks.length})`,()=>playCloudFolder(visibleTracks),'按当前列表顺序播放全部音频');
  playAll.disabled=!visibleTracks.length;
  const addAll=receiverKey('＋ 整夹加入队列',()=>appendCloudFolder(visibleTracks),'把当前列表音频加入播放队列');
  addAll.disabled=!visibleTracks.length;
  const searchForm=make('form','cloud-remote-search');
  const remoteInput=make('input','cloud-filter');
  remoteInput.type='search';remoteInput.placeholder='搜全网盘歌名 / 歌手（回车）…';remoteInput.value=cloud.searchQuery||'';
  const searchBtn=receiverKey('搜全网盘',()=>searchCloudAudio(remoteInput.value),'在网盘中递归搜索音频');
  searchForm.onsubmit=e=>{e.preventDefault();searchCloudAudio(remoteInput.value)};
  searchForm.append(remoteInput,searchBtn);
  if(cloud.searchResults!==null){
    searchForm.append(receiverKey('返回目录',()=>{cloud.searchResults=null;cloud.searchQuery='';render()},'清除搜索结果回到当前目录'));
  }
  toolbar.append(playAll,addAll,searchForm);
  panel.append(toolbar);

  const listsHost=make('div','cloud-lists');
  panel.append(listsHost);
  renderCloudLists(listsHost);
}

function renderCloudLists(host){
  host.replaceChildren();
  const isSearch=cloud.searchResults!==null;
  const sourceTracks=isSearch?cloud.searchResults:cloud.tracks;
  const q=cloud.filter.trim().toLowerCase();
  const visibleFolders=isSearch?[]:(q?cloud.folders.filter(f=>f.name.toLowerCase().includes(q)):cloud.folders);
  const visibleTracks=q?sourceTracks.filter(t=>(t.title+' '+t.artist+' '+t.filename).toLowerCase().includes(q)):sourceTracks;

  if(cloud.loading){
    const loading=make('div','cloud-empty','正在读取网盘文件夹…');
    loading.dataset.code='LOADING';
    host.append(loading);
    return;
  }

  if(visibleFolders.length){
    const fHead=make('div','cloud-section-label',`FOLDERS / 文件夹 (${visibleFolders.length})`);
    const fGrid=make('div','cloud-folders');
    for(const folder of visibleFolders){
      const btn=receiverKey('',()=>loadCloudDir(folder.path),'进入文件夹 '+folder.name);
      btn.classList.add('cloud-folder-item');
      btn.append(make('span','cloud-folder-icon','DIR'),make('b','',folder.name),make('em','','OPEN ▸'));
      fGrid.append(btn);
    }
    host.append(fHead,fGrid);
  }

  if(visibleTracks.length){
    const tHead=make('div','cloud-section-label',`AUDIO TRACKS / 音频文件 (${visibleTracks.length})`);
    const list=make('div','record-list cloud-tracks');
    visibleTracks.forEach((song,idx)=>{
      const active=song.path===playback.current;
      const row=make('div','record-row cloud-track-row');
      const main=receiverKey('',()=>playCloudTrack(song,visibleTracks),'播放 '+song.title,active);
      main.classList.add('record-title');
      const label=make('span','');
      const subParts=[song.artist,song.format,song.size?fmtBytes(song.size):''].filter(Boolean).join('  /  ');
      label.append(make('b','',song.title),make('small','',subParts));
      main.append(make('em','',active?(playing?'▶':'Ⅱ'):String(idx+1).padStart(2,'0')),label);
      if(song.cached)main.append(make('span','cloud-cached-badge','已缓存'));
      row.append(main);

      const pos=playback.ids.indexOf(song.path);
      const insert=receiverKey('插播',()=>{window.registerCloudTracks?.(visibleTracks);enqueue(song.path,true)},'下一首播放 '+song.title);
      insert.disabled=active||pos>=0&&pos===playback.ids.indexOf(playback.current)+1;
      const append=receiverKey(pos>=0?'已排':'＋',()=>{window.registerCloudTracks?.(visibleTracks);enqueue(song.path)},'加入队尾 '+song.title);
      append.disabled=pos>=0;
      row.append(insert,append);
      list.append(row);
    });
    host.append(tHead,list);
  }

  if(!visibleFolders.length&&!visibleTracks.length){
    const empty=make('div','cloud-empty',q?'当前文件夹没有匹配的项目。':'该文件夹内暂无子文件夹或支持的音频文件（MP3 / FLAC / WAV / M4A / OGG / APE 等）。');
    empty.dataset.code=q?'NO MATCH':'EMPTY DIR';
    host.append(empty);
  }
}

function renderCloudPage(){
  screen.replaceChildren();
  const panel=make('section','eq-panel cloud-panel');

  const head=make('div','eq-head');
  head.append(make('span','','CLOUD DRIVE / 百度网盘曲库'));
  const headActions=make('div','cloud-head-actions');
  const setBtn=receiverKey(cloud.showSettings?'收起设置':'连接设置',()=>{cloud.showSettings=!cloud.showSettings;render()},'展开或收起网盘连接设置',cloud.showSettings);
  const refBtn=receiverKey(cloud.loading?'读取中…':'刷新目录',()=>loadCloudDir(cloud.dir),'重新读取当前网盘文件夹');
  refBtn.disabled=cloud.loading||!cloud.connected;
  headActions.append(setBtn,refBtn);
  head.append(headActions);
  panel.append(head);

  // Connection & cache VFD telemetry strip
  const cfg=cloud.config;
  const telemetry=make('div','cloud-telemetry');
  const modeLabel=!cfg?'未初始化':cfg.mode==='webdav'?'WEBDAV / ALIST':'百度网盘直连';
  const accountText=!cfg?.connected?'未连接 · 请先完成下方配置':
    cfg.mode==='webdav'?cfg.webdavUrl:(cfg.baiduAccount?`已登录 · ${cfg.baiduAccount}`:'已授权 · 百度网盘');
  const infoText=make('div','cloud-telemetry-info');
  infoText.append(make('b','',modeLabel),make('span','',accountText));
  const cacheBox=make('div','cloud-cache-box');
  const modeNow=cfg?.cacheMode||'single';
  const modeGroup=make('div','cloud-cache-modes');
  for(const [m,label,tip] of [
    ['stream','纯流式','不写本地缓存，零额外空间占用（适合 500MB+ 超级无损）'],
    ['single','切歌即清','单连接边播边存，切到下一首自动删除上一首缓存'],
    ['lru','滚动缓存','按容量上限自动保留最近播放的曲目'],
  ]){
    const b=receiverKey(label,async()=>{
      if(!window.musicCloud)return;
      cloud.config=await window.musicCloud.save({cacheMode:m});
      if(m==='stream'){
        const stats=await window.musicCloud.clearCache();
        cloud.config.cacheBytes=stats.cacheBytes;cloud.config.cacheCount=stats.cacheCount;
        cloud.tracks.forEach(t=>{t.cached=false});
      }
      cloud.notice=`缓存模式已切换为：${label}（${tip}）`;
      render();
    },tip,modeNow===m);
    modeGroup.append(b);
  }
  const cacheLimitText=modeNow==='stream'?'不缓存':modeNow==='single'?'仅留当前曲':`上限 ${cfg?.cacheMaxMb>=1024?(cfg.cacheMaxMb/1024).toFixed(0)+' GB':(cfg?.cacheMaxMb||2048)+' MB'}`;
  const cacheText=make('span','',cfg?`${cacheLimitText} · 已占 ${fmtBytes(cfg.cacheBytes)}`:'缓存 —');
  const clearBtn=receiverKey('清空缓存',async()=>{
    if(!window.musicCloud)return;
    const stats=await window.musicCloud.clearCache();
    if(cloud.config){cloud.config.cacheBytes=stats.cacheBytes;cloud.config.cacheCount=stats.cacheCount}
    cloud.tracks.forEach(t=>{t.cached=false});
    cloud.notice='已清空网盘音频缓存';render();
  },'清空本地网盘音频缓存');
  clearBtn.disabled=!cfg||!(cfg.cacheCount>0);
  cacheBox.append(modeGroup,cacheText,clearBtn);
  telemetry.append(infoText,cacheBox);
  panel.append(telemetry);

  if(cloud.error)panel.append(make('div','cloud-banner error',cloud.error));
  else if(cloud.notice)panel.append(make('div','cloud-banner ok',cloud.notice));

  if(cloud.showSettings||!cloud.connected)renderSettings(panel);
  if(cloud.connected)renderBrowser(panel);

  screen.append(panel);
}

const beforeCloudRender=render;
render=function(){
  if(page==='cloud'){
    document.body.classList.remove('deck-playing');
    const deckEl=document.getElementById('deck-view');if(deckEl)deckEl.hidden=true;
    renderCloudPage();
    if(typeof renderPlayback==='function')renderPlayback();
    if(typeof updateBottomNavigation==='function')updateBottomNavigation();
    if(typeof syncAllButtons==='function')syncAllButtons();
    syncCloudCall();
    return;
  }
  const result=beforeCloudRender();
  syncCloudCall();
  return result;
};

window.cloudTray={
  state:cloud,
  ensureConfig,
  loadDir:loadCloudDir,
  search:searchCloudAudio,
  clearSearch(){cloud.searchResults=null;cloud.searchQuery='';if(page==='cloud')render();window.onCloudTrayUpdate?.()},
  isBookmarked,
  toggleBookmark,
  playTrack:playCloudTrack,
  playFolder:playCloudFolder,
  openSettings(){cloud.showSettings=true;openCloud()},
  fmtBytes,
};
if(window.musicCloud)ensureConfig().then(()=>window.onCloudTrayUpdate?.()).catch(()=>{});
syncCloudCall();
})();
