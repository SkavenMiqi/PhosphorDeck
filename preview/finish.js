let selectedEqPreset = 'flat';
const emblem=document.querySelector('.logo');
if(emblem){
    emblem.replaceChildren();
    const image=document.createElement('img');image.src='emblem.svg';image.alt='黑钛音频徽记';
    emblem.append(image);emblem.title='Black Titanium Audio';
}
const segmentMap = ['abcdef','bc','abged','abgcd','fgbc','afgcd','afgecd','abc','abcdefg','abfgcd'];
function drawSegmentTime() {
    const elapsed = document.getElementById('elapsed');
    if (!elapsed) return;
    const reading=typeof receiverTime==='function'?receiverTime():{value:seconds,label:'已播时间',code:'ELAPSED'};
    const text=reading.text||time(reading.value);
    elapsed.setAttribute('aria-label',reading.label+' '+text);
    const row=elapsed.closest('.readout');if(row)row.dataset.timeMode=reading.code;
    if (elapsed.dataset.readout === text && elapsed.querySelector('.seven')) return;
    elapsed.dataset.readout = text;
    elapsed.classList.add('segment-time');
    if (elapsed.children.length!==text.length) {
        elapsed.innerHTML = [...text].map(char => char === ':' ? '<span class="segment-colon" aria-hidden="true"></span>' :
            `<span class="seven" aria-hidden="true">${[...'abcdefg'].map(segment => `<i class="${segment}"></i>`).join('')}</span>`).join('');
    }
    const digits = [...text].filter(char => char !== ':');
    elapsed.querySelectorAll('.seven').forEach((digit, index) => {
        if(digit.dataset.value===digits[index])return;
        digit.dataset.value=digits[index];
        digit.querySelectorAll('i').forEach((segment, segmentIndex) => {
            const shape=digits[index]==='-'?'g':segmentMap[Number(digits[index])];
            segment.classList.toggle('on',shape.includes('abcdefg'[segmentIndex]));
        });
    });
}
function finishPanel() {
    const channel=document.getElementById('channel-name');
    if(channel&&page==='eq')channel.textContent='DSP / 均衡器';
    if(channel&&page==='playlist')channel.textContent='QUEUE / 播放列表';
    document.querySelectorAll('.navigation .key').forEach((key,index)=>{
        const active=index===(page==='albums'||page==='album'?0:page==='tracks'||page==='playlist'?1:page==='player'?2:-1);
        key.classList.toggle('active',active);key.setAttribute('aria-current',active?'page':'false');
    });
    const module = document.querySelector('.module-title');
    if (module) module.innerHTML = '<span class="brand-mark">Black Titanium</span><span class="model-mark">DSP RECEIVER / BT–01</span>';
    const previous = document.querySelector('.controls .key:first-child');
    const following = document.querySelector('.controls .key:last-child');
    const icons = [
        '<path d="M5 5h3v22H5zM26 5L10 16l16 11z"/>',
        '<path d="M24 5h3v22h-3zM6 5l16 11L6 27z"/>',
    ];
    [previous, following].forEach((key, index) => {
        if (!key) return;
        key.innerHTML = `<span class="transport-glyph"><svg viewBox="0 0 32 32" aria-hidden="true">${icons[index]}</svg></span><span class="cap-legend">${index?'SEEK +':'SEEK −'}</span>`;
        key.setAttribute('aria-label', index ? '下一曲' : '上一曲');
    });
    const playKey=document.querySelector('.controls .play');
    if(playKey){playKey.replaceChildren();playKey.setAttribute('aria-label',playing?'暂停':'播放');playKey.dataset.playing=String(playing);}
    const legends = ['DSP','QUEUE','REPEAT','RANDOM','WINAMP'];
    document.querySelectorAll('.preset .key').forEach((key, index) => {
        const label = index === 4 ? '经典' : key.textContent;
        key.innerHTML = `<span class="cap-primary">${label}</span><span class="cap-legend">${legends[index]}</span>`;
        const active = index === 0 ? eqEnabled : index === 2 ? repeat : index === 3 ? shuffle : false;
        key.classList.toggle('active', active);
        if ([0,2,3].includes(index)) key.setAttribute('aria-pressed', String(active));
        key.setAttribute('aria-label', ['均衡器','播放列表','单曲循环','随机播放','Webamp 经典模式'][index]);
    });
    document.querySelectorAll('.bottom-presets .key').forEach((key, index) => {
        key.innerHTML = `<span class="disc-number">${index + 1}</span><span class="cap-legend">DISC ${String(index+1).padStart(2,'0')}</span>`;
        key.classList.toggle('active', index === selected && !objectUrl);
    });
    const strip = document.querySelectorAll('.mode-strip span');
    const presetLabels = ['flat','vocal','pops','rock','jazz'];
    strip.forEach((label,index) => {
        label.classList.toggle('lit', index===0 ? eqEnabled : index>=1&&index<=5 ? eqEnabled&&presetLabels[index-1]===selectedEqPreset : index===6&&eqEnabled);
    });
    if (page === 'eq') {
        document.querySelectorAll('.eq-actions .key').forEach(key => key.classList.toggle('selected', key.textContent.toLowerCase() === selectedEqPreset));
        const bank=document.querySelector('.eq-bank');
        if(bank&&!document.querySelector('.eq-legend')){
            const legend=document.createElement('div');legend.className='eq-legend';legend.innerHTML='<span>GAIN / ±12 dB</span><span>10 CHANNEL DSP</span>';bank.before(legend);
        }
        const header=document.querySelector('.eq-head .key');
        if(header){header.setAttribute('aria-pressed',String(eqEnabled));header.classList.toggle('active',eqEnabled);}
    }
    if(objectUrl){
        const songName=document.querySelector('.track-name');if(songName)songName.title=localName;
        const artist=document.querySelector('.track-artist');if(artist)artist.textContent='本地音频输入';
    }
    const spectrum=document.getElementById('spectrum');
    if(spectrum){spectrum.setAttribute('role','img');spectrum.setAttribute('aria-label',objectUrl?'本地音乐频谱，蓝色暗格、青白色亮格':'演示频谱');}
    drawSegmentTime();
}
const beforeFinishRender = render;
render = function () { beforeFinishRender(); finishPanel(); };
const presetBeforeFinish = eqPreset;
eqPreset = function(name) { selectedEqPreset=name; presetBeforeFinish(name); };
const gainBeforeFinish = setEq;
setEq = function(index,value){ selectedEqPreset='custom';gainBeforeFinish(index,value);document.querySelectorAll('.eq-actions .key').forEach(key=>key.classList.remove('selected')); };
// The transport updates existing segment states directly, with no replacement timer.
// The playback session stores stable file IDs separately from receiver settings.
try {
    const saved=JSON.parse(localStorage.getItem('bt-receiver-settings')||'null');
    if(saved){
        if(Array.isArray(saved.gains)&&saved.gains.length===10&&saved.gains.every(value=>Number.isFinite(value)&&Math.abs(value)<=12))eqGains.splice(0,10,...saved.gains);
        if(typeof saved.enabled==='boolean')eqEnabled=saved.enabled;
        if(Number.isFinite(saved.volume))setVolume(saved.volume);
        muted=saved.muted===true;audio.volume=outputVolume();
        if(typeof saved.preset==='string')selectedEqPreset=saved.preset;
    }
} catch {}
function saveReceiverSettings(){
    try {localStorage.setItem('bt-receiver-settings',JSON.stringify({gains:eqGains,enabled:eqEnabled,volume,muted,preset:selectedEqPreset}));} catch {}
}
document.addEventListener('input',saveReceiverSettings);
document.addEventListener('click',()=>setTimeout(saveReceiverSettings,0));
document.addEventListener('wheel',()=>setTimeout(saveReceiverSettings,0),{passive:true});
// Rotary adjustment also supports mouse/touch dragging and keyboard operation.
let dialDrag=null;
document.addEventListener('pointerdown',event=>{
    const knob=event.target.closest('.knob,[data-a=mute]');if(!knob||event.button!==0||event.isPrimary===false)return;
    dialDrag={key:knob,pointer:event.pointerId,y:event.clientY,value:volume,moved:false};knob.setPointerCapture(event.pointerId);
});
document.addEventListener('pointermove',event=>{
    if(!dialDrag||event.pointerId!==dialDrag.pointer)return;
    const delta=Math.round((dialDrag.y-event.clientY)/3);
    if(Math.abs(delta)>0)dialDrag.moved=true;
    setVolume(dialDrag.value+delta);updateKnob();
});
function finishDialDrag(event){
    if(!dialDrag||event.pointerId!==dialDrag.pointer)return;
    const drag=dialDrag;if(drag.moved)saveReceiverSettings();
    setTimeout(()=>{if(dialDrag===drag)dialDrag=null},0);
}
document.addEventListener('pointerup',finishDialDrag);
document.addEventListener('pointercancel',finishDialDrag);
document.addEventListener('lostpointercapture',finishDialDrag);
window.addEventListener('blur',()=>{if(dialDrag)saveReceiverSettings();dialDrag=null});
document.addEventListener('click',event=>{if(dialDrag?.moved&&event.target.closest('.knob,[data-a=mute]')===dialDrag.key){event.stopImmediatePropagation();event.preventDefault();}},{capture:true});
document.addEventListener('keydown',event=>{
    if(!event.target.closest('.knob,[data-a=mute]')||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key))return;
    event.preventDefault();event.stopImmediatePropagation();setVolume(volume+(['ArrowUp','ArrowRight'].includes(event.key)?1:-1));updateKnob();saveReceiverSettings();
},{capture:true});
finishPanel();
