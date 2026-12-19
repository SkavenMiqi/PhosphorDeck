if(window.AndroidMedia){
 function phoneResult(raw){const value=JSON.parse(raw);if(value.error)throw new Error(value.error);return value}
 const phoneRequests=new Map();
 window.musicAI={
  config:async()=>phoneResult(AndroidMedia.aiConfig()),
  save:async input=>phoneResult(AndroidMedia.aiSave(JSON.stringify(input))),
  cancel:async request=>{const id=phoneRequests.get(request);if(id){phoneRequests.delete(request);AndroidMedia.aiCancel(id)}},
  chat:async (input,onText)=>{
   const {id}=phoneResult(AndroidMedia.aiStart(JSON.stringify(input)));
   phoneRequests.set(input.id,id);
   try{
    const deadline=Date.now()+120000;
    while(Date.now()<deadline){
     await new Promise(resolve=>setTimeout(resolve,160));
     if(phoneRequests.get(input.id)!==id)throw new Error('已停止回复');
     const value=phoneResult(AndroidMedia.aiPoll(id));
     if(value.done)return value.content;
     if(value.delta)onText?.(value.delta);
    }
    AndroidMedia.aiCancel(id);throw new Error('AI 请求超时');
   }finally{phoneRequests.delete(input.id)}
  },
 };
 function updatePhoneEq(){
  try{phoneResult(AndroidMedia.setEq(JSON.stringify({gains:[...eqGains],preamp:eqPreamp,enabled:eqEnabled})))}
  catch(error){aiError=error.message}
 }
 const oldApply=applyEq;applyEq=function(){oldApply();updatePhoneEq()};
 const oldPreamp=setPreamp;setPreamp=function(value){oldPreamp(value);updatePhoneEq()};
 let phoneBands=Array(24).fill(0),phoneSampleRate=0,phoneClipped=false;
 setInterval(()=>{
  if(document.hidden)return;
  try{const value=phoneResult(AndroidMedia.spectrum());phoneBands=value.bands;phoneSampleRate=value.sampleRate;phoneClipped=value.clipped;
   const source=document.querySelector('.source-row');if(source)source.firstElementChild.textContent=`PCM ${phoneSampleRate||'—'} Hz / ${phoneClipped?'CLIP':'POST EQ'}`;
  }catch{}
 },65);
 animate=function(now){
  const canvas=document.getElementById('spectrum');
  if(canvas&&now-lastTick>45){
   lastTick=now;const ratio=devicePixelRatio||1,w=canvas.clientWidth,h=canvas.clientHeight;
   if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
   const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);ctx.fillStyle='#030609';ctx.fillRect(0,0,w,h);
   const rows=26,gap=4,cw=(w-gap*23)/24,rh=(h-2*(rows-1))/rows;
   for(let band=0;band<24;band++){
    const target=playing?(phoneBands[band]||0)*rows:0;
    levels[band]+=(target-levels[band])*(target>levels[band]?.75:.2);peaks[band]=Math.max(levels[band],peaks[band]-.14);
    for(let row=0;row<rows;row++){ctx.fillStyle=row<levels[band]?(row<3?'#dffff4':row<8?'#8ee3ef':row>21?'#ffad83':'#4ba6d7'):'#203e80';ctx.fillRect(band*(cw+gap),h-(row+1)*(rh+2),cw,rh)}
    if(peaks[band]>1){ctx.fillStyle='#dcfff5';ctx.fillRect(band*(cw+gap),h-(Math.floor(peaks[band])+1)*(rh+2),cw,2)}
   }
  }requestAnimationFrame(animate);
 };
 updatePhoneEq();render();
}
