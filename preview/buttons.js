// One final state pass owns every visible mechanical button.
// Rendering layers must not decide latch state through colour or :active alone.
function latch(button,pressed){
    if(!button)return;
    button.dataset.behavior='toggle';
    button.setAttribute('aria-pressed',String(!!pressed));
    button.classList.toggle('active',!!pressed);
    button.classList.toggle('selected',!!pressed);
}
function momentary(button){
    button.dataset.behavior='action';
    button.removeAttribute('aria-pressed');button.removeAttribute('aria-current');
    button.classList.remove('active','selected');
}
function syncAllButtons(){
    document.querySelectorAll('button').forEach(button=>{
        if(button.closest('#deck-view'))return; // The horizontal faceplate owns its persistent switches.
        if(button.dataset.latchState!==undefined)latch(button,button.dataset.latchState==='true');
        else momentary(button);
    });
    const navigation=[...document.querySelectorAll('.navigation .key')];
    navigation.forEach((button,index)=>{
        const active=index===0?['albums','album'].includes(page):index===1?page==='tracks':page==='player';
        latch(button,active);
        if(active)button.setAttribute('aria-current','page');
    });
    document.querySelectorAll('.preset .key').forEach(button=>{
        const name=button.querySelector('.cap-primary')?.textContent.trim()||button.textContent.trim();
        if(name==='EQ')latch(button,page==='eq');
        else if(name==='LIST')latch(button,page==='playlist');
        else if(name==='DSP')latch(button,page==='dsp');
        else if(name==='OUT')latch(button,page==='output');
        else if(name==='AI')latch(button,page==='ai');
        else if(name==='INFO')latch(button,page==='info');
        else if(name==='RPT')latch(button,repeat);
        else if(name==='RDM')latch(button,shuffle);
    });
    latch(document.querySelector('.controls .play'),playing);
    const mini=document.querySelector('.queue-mini .mini-play');if(mini)latch(mini,playing);
    if(page==='eq'){
        latch(document.querySelector('.eq-head .key'),eqEnabled);
        document.querySelectorAll('.eq-actions .key').forEach(button=>latch(button,button.textContent.trim().toLowerCase()===selectedEqPreset));
    }
    if(page==='dsp'&&!window.AndroidMedia){
        const switches=document.querySelectorAll('.eq-actions .key');
        latch(switches[0],upsampleEnabled);latch(switches[1],noiseEnabled);
        // DSD is unavailable, rather than a functioning off switch.
        if(switches[2])momentary(switches[2]);
    }
    if(page==='output'&&!window.AndroidMedia){
        latch(document.querySelector('.eq-panel>.key'),nativeMode);
    }
    const albumTracks=currentAlbumTracks();
    const currentSong=diskLibrary.tracks[diskIndex];
    document.querySelectorAll('.bottom-presets>.key').forEach((button,index)=>{
        const song=albumTracks[trackPresetOffset+index];
        latch(button,!!song&&song.path===currentSong?.path);
    });
    document.querySelectorAll('.filters button').forEach(button=>{
        const name=button.textContent.trim();
        if(name==='全部')latch(button,page==='albums');
        else if(name==='曲目')latch(button,page==='tracks');
        else if(name==='正在播放')latch(button,page==='player');
    });
    document.querySelectorAll('.playlist-row[data-library-track]').forEach(button=>latch(button,button.dataset.libraryTrack===diskLibrary.tracks[diskIndex]?.path));
}
const renderWithLegacyStates=render;
render=function(){try{return renderWithLegacyStates()}finally{syncAllButtons()}};
// Pointer state is momentary; latch state is recomputed only from application data.
document.addEventListener('click',()=>queueMicrotask(syncAllButtons));
document.addEventListener('change',()=>queueMicrotask(syncAllButtons));
const oldSliderMount=mountTrackPresets;
mountTrackPresets=function(){oldSliderMount();syncAllButtons()};
syncAllButtons();
