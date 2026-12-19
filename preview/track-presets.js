let trackPresetOffset=0,trackPresetAlbum='',albumCache=null;
function currentAlbumTracks(){
    const current=diskLibrary.tracks[diskIndex];
    if(!current)return [];
    const tracks=diskLibrary.tracks;
    if(albumCache?.source===tracks&&albumCache.length===tracks.length&&albumCache.album===current.album&&albumCache.artist===current.albumArtist&&albumCache.cue===current.cueKey)return albumCache.items;
    const items=tracks.filter(song=>song.album===current.album&&song.albumArtist===current.albumArtist&&song.cueKey===current.cueKey)
        .sort((a,b)=>a.disc-b.disc||a.track-b.track||a.title.localeCompare(b.title));
    albumCache={source:tracks,length:tracks.length,album:current.album,artist:current.albumArtist,cue:current.cueKey,items};
    return items;
}
function mountTrackPresets(){
    const bank=document.querySelector('.bottom-presets');if(!bank)return;
    const tracks=currentAlbumTracks();
    const current=diskLibrary.tracks[diskIndex];
    const albumKey=current?current.album+'\u0000'+current.albumArtist+'\u0000'+(current.cueKey||''):'';
    const activeIndex=current?tracks.findIndex(song=>song.path===current.path):-1;
    if(albumKey!==trackPresetAlbum){trackPresetAlbum=albumKey;trackPresetOffset=Math.max(0,Math.min(tracks.length-6,Math.floor(activeIndex/6)*6));}
    trackPresetOffset=Math.max(0,Math.min(Math.max(0,tracks.length-6),trackPresetOffset));
    const previousSliderRow=bank.querySelector('.track-preset-scroll');
    bank.replaceChildren();bank.classList.add('track-presets');bank.setAttribute('aria-label','当前专辑曲目切换');
    for(let slot=0;slot<6;slot++){
        const index=trackPresetOffset+slot,song=tracks[index];
        const key=makeKey('',()=>{if(song){if(playback.ids.includes(song.path))startQueued(song.path);else playDisk(song)}});
        key.innerHTML=`<span class="disc-number">${String(index+1).padStart(2,'0')}</span><span class="cap-legend">TRACK</span>`;
        key.disabled=!song;key.title=song?song.title:'尚未选择专辑';
        key.setAttribute('aria-label',song?`播放第 ${index+1} 首：${song.title}`:'空曲目位');
        key.classList.toggle('active',index===activeIndex);key.setAttribute('aria-pressed',String(index===activeIndex));bank.append(key);
    }
    if(tracks.length>6){
        if(previousSliderRow){previousSliderRow.querySelector('span').textContent=`${trackPresetOffset+1}–${Math.min(trackPresetOffset+6,tracks.length)} / ${tracks.length}`;bank.append(previousSliderRow);return;}
        const row=document.createElement('label');row.className='track-preset-scroll';
        const label=document.createElement('span');label.textContent=`${trackPresetOffset+1}–${Math.min(trackPresetOffset+6,tracks.length)} / ${tracks.length}`;
        const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=tracks.length-6;slider.step=1;slider.value=trackPresetOffset;slider.ariaLabel='选择快捷曲目范围';
        slider.oninput=()=>{trackPresetOffset=Number(slider.value);mountTrackPresets()};
        row.append(label,slider);bank.append(row);
    }
}
const beforeTrackPresetRender=render;
render=function(){try{const result=beforeTrackPresetRender();mountTrackPresets();return result}finally{updateBottomNavigation()}};
mountTrackPresets();
