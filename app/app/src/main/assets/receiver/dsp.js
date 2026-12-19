let noiseGate=null,dspContext=null,noiseEnabled=false,upsampleEnabled=false,dspBusy=false,dspMessage='',originalMediaUrl=null,resampledUrl=null,internalRate=null;
const beforeDspConnect=connectEqualizer;
connectEqualizer=function(){beforeDspConnect();attachNoiseGate().catch(error=>{noiseEnabled=false;dspMessage='降噪未接入：'+error.message})};
async function attachNoiseGate(){
    if(!audioContext||!eqFilters.length)return;
    if(dspContext===audioContext&&noiseGate)return;
    await audioContext.audioWorklet.addModule('dsp-worklet.js');
    noiseGate=new AudioWorkletNode(audioContext,'bt-noise-gate');
    const last=eqFilters[eqFilters.length-1];last.disconnect();last.connect(noiseGate);noiseGate.connect(audioContext.destination);
    dspContext=audioContext;noiseGate.port.postMessage({enabled:noiseEnabled});
}
async function toggleNoise(){
    try{
        if(!audioContext||!objectUrl){dspMessage='请先播放本地音乐，再开启降噪。';render();return}
        await attachNoiseGate();noiseEnabled=!noiseEnabled;noiseGate.port.postMessage({enabled:noiseEnabled});
        dspMessage=noiseEnabled?'底噪门限已开启：主要压低安静段底噪，可能减弱弱音和尾音。':'底噪门限已旁路。';
    }catch(error){noiseEnabled=false;dspMessage='降噪启动失败：'+error.message}
    render();
}
function wavFromBuffer(buffer){
    const channels=buffer.numberOfChannels,frames=buffer.length,bytes=frames*channels*4;
    const data=new ArrayBuffer(44+bytes),view=new DataView(data);
    const text=(offset,s)=>[...s].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)));
    text(0,'RIFF');view.setUint32(4,36+bytes,true);text(8,'WAVE');text(12,'fmt ');view.setUint32(16,16,true);
    view.setUint16(20,3,true);view.setUint16(22,channels,true);view.setUint32(24,buffer.sampleRate,true);view.setUint32(28,buffer.sampleRate*channels*4,true);view.setUint16(32,channels*4,true);view.setUint16(34,32,true);text(36,'data');view.setUint32(40,bytes,true);
    const planes=Array.from({length:channels},(_,i)=>buffer.getChannelData(i));let offset=44;
    for(let frame=0;frame<frames;frame++)for(let ch=0;ch<channels;ch++){view.setFloat32(offset,planes[ch][frame],true);offset+=4}
    return new Blob([data],{type:'audio/wav'});
}
async function toggleUpsample(){
    if(dspBusy)return;
    if(!audioContext||!objectUrl){dspMessage='请先播放本地音乐。';render();return}
    const revision=webLoad;
    let position=audio.currentTime,wasPlaying=!audio.paused;
    if(upsampleEnabled){audio.pause();audio.src=originalMediaUrl;objectUrl=originalMediaUrl;upsampleEnabled=false;internalRate=null;audio.currentTime=position;if(wasPlaying)await audio.play();if(resampledUrl)URL.revokeObjectURL(resampledUrl);resampledUrl=null;dspMessage='重采样已旁路，恢复源文件。';render();return}
    dspBusy=true;dspMessage='正在解码并重采样为 96 kHz 浮点 PCM…';render();
    try{
        const response=await fetch(audio.src);const raw=await response.arrayBuffer();
        if(raw.byteLength>100*1024*1024)throw new Error('当前整曲处理限制为 100 MB，请使用较小文件');
        const decoder=new OfflineAudioContext(2,1,96000);const decoded=await decoder.decodeAudioData(raw);
        if(decoded.duration>15*60)throw new Error('当前整曲处理限制为 15 分钟');
        const renderer=new OfflineAudioContext(decoded.numberOfChannels,Math.ceil(decoded.duration*96000),96000);
        const source=renderer.createBufferSource();source.buffer=decoded;source.connect(renderer.destination);source.start();
        const converted=await renderer.startRendering();
        if(revision!==webLoad||!objectUrl||nativeMode){dspMessage='播放源已切换，本次重采样已取消。';return}
        position=audio.currentTime;wasPlaying=!audio.paused;
        originalMediaUrl=audio.src;resampledUrl=URL.createObjectURL(wavFromBuffer(converted));
        audio.pause();audio.src=resampledUrl;objectUrl=resampledUrl;audio.currentTime=position;upsampleEnabled=true;internalRate=96000;
        if(wasPlaying)await audio.play();
        dspMessage='已生成 96 kHz 浮点 PCM。最终送声卡仍按浏览器/系统采样率输出；不恢复已丢失高频。';
    }catch(error){dspMessage='重采样失败：'+error.message;upsampleEnabled=false}
    finally{dspBusy=false;render()}
}
const previousDspRender=render;
render=function(){
    if(page==='dsp'){
        screen.replaceChildren();const panel=document.createElement('section');panel.className='eq-panel';
        const heading=document.createElement('div');heading.className='eq-head';heading.textContent='DSP / 音频处理';panel.append(heading);
        const controls=document.createElement('div');controls.className='eq-actions';
        const up=makeKey(dspBusy?'处理中…':upsampleEnabled?'升频 ON':'升频 OFF',toggleUpsample);up.disabled=dspBusy;up.setAttribute('aria-pressed',String(upsampleEnabled));
        const noise=makeKey(noiseEnabled?'降噪 ON':'降噪 OFF',toggleNoise);noise.setAttribute('aria-pressed',String(noiseEnabled));
        const dsd=makeKey('All to DSD：不可用',()=>{});dsd.disabled=true;controls.append(up,noise,dsd);panel.append(controls);
        const info=document.createElement('p');info.className='eq-status';info.textContent=dspMessage||'升频使用 Chromium/Web Audio 重采样，生成 96 kHz 浮点 PCM；降噪为轻度自适应门限，不是 AI 音乐修复。';panel.append(info);
        const path=document.createElement('p');path.className='eq-status';path.textContent=`信号路径：文件解码 → ${internalRate?'96 kHz PCM → ':''}10 段 EQ → ${noiseEnabled?'底噪门限':'降噪旁路'} → Web Audio ${audioContext?.sampleRate||'—'} Hz → 系统混音器`;panel.append(path);
        const limit=document.createElement('p');limit.className='eq-status';limit.textContent='DSD 原生输出尚未实现：需要 PCM→DSD 调制器、原生 ASIO/DoP 输出及兼容 DAC。当前不是 Roon/Sony 的 DSD 重制或 DSEE。';panel.append(limit);screen.append(panel);return;
    }
    previousDspRender();const side=document.querySelector('.preset');
    if(side){
        const key=makeKey('DSP',()=>{page='dsp';render()});
        key.innerHTML='<span class="cap-primary">DSP</span><span class="cap-legend">PROCESS</span>';
        key.setAttribute('aria-label','DSP 音频处理');side.append(key);
    }
};
audio.addEventListener('loadstart',()=>{
    if(upsampleEnabled&&audio.src!==resampledUrl){upsampleEnabled=false;internalRate=null;if(resampledUrl)URL.revokeObjectURL(resampledUrl);resampledUrl=null;originalMediaUrl=null}
});
render();
