if(window.AndroidMedia){
 let noiseOn=false,noiseFactor=2,noiseStrength=.2,noiseMessage='',noiseBusy=false;
 const beforeNoisePage=render;
 function configureNoise(enabled,factor,strength){
  if(noiseBusy)return;noiseBusy=true;
  try{const reply=JSON.parse(AndroidMedia.setNoiseReduction(enabled,factor,strength));if(reply.error)throw new Error(reply.error);noiseOn=enabled;noiseFactor=factor;noiseStrength=strength;noiseMessage=enabled?'已开启过采样降噪；最终恢复源采样率。':'降噪已旁路。'}
  catch(error){noiseMessage=error.message}finally{noiseBusy=false}render();
 }
 window.phoneNoise=Object.freeze({
  state:()=>({enabled:noiseOn,factor:noiseFactor,strength:noiseStrength,message:noiseMessage}),
  set:enabled=>configureNoise(enabled,noiseFactor,noiseStrength)
 });
 render=function(){
  beforeNoisePage();if(page!=='dsp')return;
  screen.replaceChildren();const panel=document.createElement('section');panel.className='eq-panel';
  const header=textNode('div','','eq-head');header.append(textNode('span','DSP / 过采样降噪'));
  const toggle=makeKey(noiseOn?'降噪 ON':'降噪 OFF',()=>configureNoise(!noiseOn,noiseFactor,noiseStrength));toggle.setAttribute('aria-pressed',String(noiseOn));toggle.classList.toggle('active',noiseOn);header.append(toggle);panel.append(header);
  const factors=document.createElement('div');factors.className='eq-actions';[2,4].forEach(factor=>{const key=makeKey(factor+'× 过采样',()=>configureNoise(true,factor,noiseStrength));key.disabled=!noiseOn;key.setAttribute('aria-pressed',String(noiseOn&&noiseFactor===factor));key.classList.toggle('active',noiseOn&&noiseFactor===factor);factors.append(key)});panel.append(factors);
  const strengths=document.createElement('div');strengths.className='eq-actions';[['轻度',.2],['标准',.5],['较强',.8]].forEach(([label,value])=>{const key=makeKey(label,()=>configureNoise(true,noiseFactor,value));key.disabled=!noiseOn;key.setAttribute('aria-pressed',String(noiseOn&&noiseStrength===value));key.classList.toggle('active',noiseOn&&noiseStrength===value);strengths.append(key)});panel.append(strengths);
  const path=textNode('p','','eq-status');path.id='phone-src-rates';panel.append(path,textNode('p',noiseMessage,'eq-status'));
  panel.append(textNode('p','处理链：EQ → 窗函数 sinc 过采样 → STFT 噪声估计与频谱衰减 → 抗混叠低通 → 降回源采样率。用于低电平稳定底噪；可能减弱弱音、残响，建议轻度。不是 AI 修复，不恢复丢失信息。','eq-status'));
  panel.append(textNode('p','约 12 ms 分析延迟；输出仍为原采样率的 16-bit PCM。系统还可能再次重采样。DSD 未实现。','eq-status'));screen.append(panel);updateBottomNavigation();
  toggle.dataset.latchState=String(noiseOn);
  [...factors.children].forEach((key,index)=>key.dataset.latchState=String(noiseOn&&noiseFactor===[2,4][index]));
  [...strengths.children].forEach((key,index)=>key.dataset.latchState=String(noiseOn&&noiseStrength===[.2,.5,.8][index]));
  syncAllButtons();
 };
 setInterval(()=>{try{const state=JSON.parse(AndroidMedia.spectrum());const label=document.getElementById('phone-src-rates');if(label)label.textContent=`${state.srcInput||'—'} Hz → ${state.processingRate||'—'} Hz 内部处理 → ${state.srcOutput||'—'} Hz 软件输出（非 DAC 读数）`;}catch{}},600);
}
