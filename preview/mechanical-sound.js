// Short physical transients, independent of the music processing context.
let mechanicalContext=null,mechanicalLast=0;
function mechanicalSound(kind){
    if(kind==='dial'&&performance.now()-mechanicalLast<28)return;
    if(kind==='dial')mechanicalLast=performance.now();
    if(window.AndroidMedia?.mechanicalSound){AndroidMedia.mechanicalSound(kind);return;}
    try{
        mechanicalContext??=new AudioContext();
        if(mechanicalContext.state==='suspended')mechanicalContext.resume();
        const ctx=mechanicalContext,duration=kind==='down'?.023:kind==='up'?.016:.012;
        const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*duration),ctx.sampleRate),samples=buffer.getChannelData(0);
        const frequency=kind==='down'?950:kind==='up'?1500:2100;
        for(let i=0;i<samples.length;i++){const t=i/ctx.sampleRate;samples[i]=(.6*Math.sin(2*Math.PI*frequency*t)+.4*(Math.random()*2-1))*Math.exp(-t/(duration/6))*.12;}
        const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);source.start();
    }catch{}
}
const mechanicalPointers=new Set();
document.addEventListener('pointerdown',event=>{const button=event.target.closest('button');if(!button||button.disabled||button.classList.contains('knob'))return;mechanicalPointers.add(event.pointerId);mechanicalSound('down')},{capture:true});
document.addEventListener('pointerup',event=>{if(mechanicalPointers.delete(event.pointerId))mechanicalSound('up')},{capture:true});
document.addEventListener('pointercancel',event=>mechanicalPointers.delete(event.pointerId));
document.addEventListener('keydown',event=>{if(!event.repeat&&['Enter',' '].includes(event.key)&&event.target.matches('button:not(:disabled)'))mechanicalSound('down')},true);
document.addEventListener('keyup',event=>{if(['Enter',' '].includes(event.key)&&event.target.matches('button:not(:disabled)'))mechanicalSound('up')},true);
const volumeBeforeSound=setVolume;
setVolume=function(value){const previous=volume;volumeBeforeSound(value);if(volume!==previous)mechanicalSound('dial')};
