if(window.AndroidMedia){
    window.musicLibrary={
        load:async()=>{try{return JSON.parse(localStorage.getItem('android-library')||'{"tracks":[],"roots":[]}')}catch{return {tracks:[],roots:[]}}},
        scan:async mode=>{
            await new Promise(resolve=>setTimeout(resolve,40));
            const data=JSON.parse(AndroidMedia.scan());if(data.error)throw new Error(data.error);
            const previous=await window.musicLibrary.load(),old=new Map(previous.tracks.map(song=>[song.path,song]));
            const stats={found:data.tracks.length,added:0,updated:0,unchanged:0,removed:0,errors:0};
            data.tracks.forEach(song=>{const before=old.get(song.path);song.addedAt=before?.addedAt||Date.now();if(!before)stats.added++;else if(mode==='incremental'&&before.mtime===song.mtime&&before.size===song.size)stats.unchanged++;else stats.updated++});
            data.tracks.push(...previous.tracks.filter(song=>song.path.startsWith('content:')));
            const present=new Set(data.tracks.map(song=>song.path));stats.removed=previous.tracks.filter(song=>!present.has(song.path)).length;
            data.stats=stats;data.lastScan=new Date().toISOString();localStorage.setItem('android-library',JSON.stringify(data));return data;
        },cancel:()=>{},onProgress:()=>()=>{},
    };
    openOutput=function(){page='output';screen.innerHTML='<section class="eq-panel"><div class="eq-head">ANDROID / 音频输出</div><p class="eq-status">手机测试版使用 Android WebView 系统 PCM 输出。WASAPI 为 Windows 专用，此版本未绕开安卓 SRC，也没有 USB DAC 独占或 DSD 直通。</p></section>';updateBottomNavigation();syncAllButtons()};
    const androidRender=render;render=function(){androidRender();document.querySelectorAll('.note').forEach(note=>note.textContent='Android 手机测试版 / 本地音乐');};
}
