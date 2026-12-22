// Secondary screens get the same machined detail as the faceplate.
// Presentation only: every lamp and readout is derived from real application state.
(()=>{
const plates={
  eq:['EQ-10','GRAPHIC EQUALIZER'],dsp:['DSP-96','SIGNAL PROCESSOR'],output:['OUT-W','AUDIO OUTPUT'],
  info:['INF-01','SIGNAL MONITOR'],scan:['IDX-01','MEDIA INDEX'],
  albums:['ARC-01','MUSIC ARCHIVE'],album:['ARC-02','ALBUM VIEW'],tracks:['TRK-01','TRACK LIBRARY'],playlist:['LST-01','PLAY QUEUE'],
  cloud:['CLD-01','CLOUD DRIVE'],
};
const channels={dsp:'DSP / 音频处理',output:'OUTPUT / 音频输出',info:'INFO / 信号信息',cloud:'CLOUD / 网盘曲库'};
const make=(tag,className,text)=>{const node=document.createElement(tag);if(className)node.className=className;if(text!==undefined)node.textContent=text;return node};
// Later layers own these globals; read them defensively so Android builds without a layer still render.
const state={
  get eq(){return typeof eqEnabled!=='undefined'?eqEnabled:true},
  get preamp(){return typeof eqPreamp!=='undefined'?Number(eqPreamp):0},
  get upsample(){return typeof upsampleEnabled!=='undefined'&&upsampleEnabled},
  get noise(){return typeof noiseEnabled!=='undefined'&&noiseEnabled},
  get native(){return typeof nativeMode!=='undefined'&&nativeMode},
  get scanning(){return typeof scanBusy!=='undefined'&&scanBusy},
  get rate(){return typeof audioContext!=='undefined'?audioContext?.sampleRate:0},
  get source(){return typeof objectUrl!=='undefined'&&!!objectUrl},
  get desktopDsp(){return typeof upsampleEnabled!=='undefined'&&!window.AndroidMedia},
  get trackCount(){return typeof diskLibrary!=='undefined'?diskLibrary.tracks.length:0},
  get queueCount(){return typeof playback!=='undefined'?playback.ids.length:0},
};

function lampState(){
  if(page==='eq')return state.eq?'on':'off';
  if(page==='dsp')return state.upsample||state.noise?'on':'off';
  if(page==='output')return state.native?'on':'off';
  if(page==='info')return playing?'live':'off';
  if(page==='scan')return state.scanning?'live':'off';
  if(page==='playlist')return playing?'live':state.queueCount?'on':'off';
  if(page==='cloud')return window.cloudState?.loading?'live':window.cloudState?.connected?'on':'off';
  if(['albums','album','tracks'].includes(page))return state.trackCount?'on':'off';
  return 'off';
}
function dressPanel(panel,index){
  panel.classList.add('st-plate');
  if(!panel.querySelector(':scope>.st-screw'))
    for(const corner of ['tl','tr','bl','br']){const screw=make('i','st-screw '+corner);screw.setAttribute('aria-hidden','true');panel.append(screw)}
  const head=panel.querySelector(':scope>.eq-head');
  if(!head||head.querySelector('.st-lamp'))return;
  const lamp=make('i','st-lamp');lamp.setAttribute('aria-hidden','true');head.prepend(lamp);
  const plate=plates[page];
  if(index===0&&plate){
    const code=make('em','st-code');code.append(make('b','',plate[0]),make('span','',plate[1]));code.setAttribute('aria-hidden','true');
    const key=head.querySelector('.cloud-head-actions,.key');key?head.insertBefore(code,key):head.append(code);
  }
}
function refreshLamps(){
  const current=lampState();
  document.querySelectorAll('#screen .st-plate>.eq-head:first-child .st-lamp,#screen.st-plate>.title .st-lamp').forEach(lamp=>lamp.dataset.state=current);
}

// EQ: dB scale, 0 dB datum and the live response curve behind the faders.
function curvePath(points){
  if(points.length<2)return '';
  let d=`M${points[0][0]} ${points[0][1]}`;
  for(let i=0;i<points.length-1;i++){
    const p0=points[i-1]||points[i],p1=points[i],p2=points[i+1],p3=points[i+2]||p2;
    const c1=[p1[0]+(p2[0]-p0[0])/6,p1[1]+(p2[1]-p0[1])/6],c2=[p2[0]-(p3[0]-p1[0])/6,p2[1]-(p3[1]-p1[1])/6];
    d+=`C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}
function drawCurve(){
  const bank=document.querySelector('#screen .eq-bank');if(!bank)return;
  const inputs=[...bank.querySelectorAll('.eq-band input')];if(!inputs.length)return;
  let svg=bank.querySelector('.st-curve'),scale=bank.querySelector('.st-scale');
  if(!svg){
    svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('st-curve');svg.setAttribute('aria-hidden','true');
    svg.innerHTML='<defs><linearGradient id="st-fill" x2="0" y2="1"><stop stop-color="#5fe7ff" stop-opacity=".26"/><stop offset="1" stop-color="#5fe7ff" stop-opacity="0"/></linearGradient></defs><path class="st-zero"/><path class="st-area"/><path class="st-line"/><g class="st-nodes"></g>';
    bank.prepend(svg);
  }
  if(!scale){
    scale=make('div','st-scale');scale.setAttribute('aria-hidden','true');
    for(const value of ['+12','+6','0','−6','−12'])scale.append(make('span','',value));
    bank.prepend(scale);
  }
  const box=bank.getBoundingClientRect();if(!box.width)return;
  const first=inputs[0].getBoundingClientRect();
  const thumb=12,top=first.top-box.top+thumb/2,travel=first.height-thumb;
  svg.setAttribute('viewBox',`0 0 ${box.width.toFixed(0)} ${box.height.toFixed(0)}`);
  bank.style.setProperty('--st-top',top+'px');bank.style.setProperty('--st-travel',travel+'px');
  const y=gain=>top+(12-Math.max(-12,Math.min(12,gain)))/24*travel;
  const points=inputs.map(input=>{const r=input.getBoundingClientRect();return [r.left-box.left+r.width/2,y(Number(input.value))]});
  const zero=y(0),left=points[0][0],right=points[points.length-1][0];
  const line=curvePath(points);
  svg.querySelector('.st-zero').setAttribute('d',`M${left-14} ${zero}H${right+14}`);
  svg.querySelector('.st-line').setAttribute('d',line);
  svg.querySelector('.st-area').setAttribute('d',line+`L${right} ${zero}L${left} ${zero}Z`);
  svg.querySelector('.st-nodes').innerHTML=points.map(([x,py])=>`<circle cx="${x.toFixed(1)}" cy="${py.toFixed(1)}" r="2.4"/>`).join('');
  svg.classList.toggle('bypass',!state.eq);
  updateHeadroom();
}
function updateHeadroom(){
  const legend=document.querySelector('#screen .eq-legend');if(!legend)return;
  let meter=legend.querySelector('.st-headroom');
  if(!meter){meter=make('span','st-headroom');legend.insertBefore(meter,legend.lastElementChild)}
  const gains=[...document.querySelectorAll('#screen .eq-band input')].map(input=>Number(input.value));
  const peak=Math.max(...gains)+state.preamp;
  meter.dataset.state=peak>0?'clip':peak>-1?'near':'safe';
  meter.textContent=(peak>0?'CLIP RISK +':'HEADROOM ')+Math.abs(peak).toFixed(1)+' dB';
  meter.title='最大频段增益与前级相加；超过 0 dB 可能削波';
}
const atePresets=[
  {id:'ate-studio',name:'STUDIO',sub:'录音监听',gains:[0,0,-0.5,0,0.5,1,1,1.5,1,0.5],preamp:-1.5},
  {id:'ate-sweet',name:'SWEET',sub:'温润人声',gains:[1,1.5,1,1.5,2,1.5,0.5,-1,-1.5,-2],preamp:-2},
  {id:'ate-near',name:'NEAR',sub:'近场箱感',gains:[1.5,2,1.5,0.5,0,-0.5,-1,-0.5,0.5,0.5],preamp:-2},
  {id:'ate-bright',name:'BRIGHT',sub:'通透弦乐',gains:[-0.5,0,0,0,0.5,1.5,2.5,3,2.5,2],preamp:-3},
  {id:'ate-vinyl',name:'VINYL',sub:'黑胶模拟',gains:[3,2.5,1.5,0.5,0,-0.5,-1.5,-2.5,-3,-3.5],preamp:-3},
];
function applyAtePreset(preset){
  if(typeof eqGains==='undefined')return;
  if(typeof eqEnabled!=='undefined'&&!eqEnabled)eqEnabled=true;
  eqGains.splice(0,10,...preset.gains);
  if(typeof selectedEqPreset!=='undefined')selectedEqPreset=preset.id;
  if(typeof setPreamp==='function')setPreamp(preset.preamp);
  if(typeof applyEq==='function')applyEq();
  if(typeof saveReceiverSettings==='function')saveReceiverSettings();
  render();
  if(typeof receiverNotice==='function')receiverNotice(`ATE / PMEQ · ${preset.name}（前级 ${preset.preamp.toFixed(1)} dB 防削波）`);
}
function autoPreamp(){
  if(typeof eqGains==='undefined'||typeof setPreamp!=='function')return;
  const maxGain=Math.max(0,...eqGains.map(Number));
  const target=-Math.min(24,Math.ceil(maxGain*10)/10);
  setPreamp(target);
  const slider=document.querySelector('#screen .preamp-row input');
  if(slider)slider.value=target;
  updateHeadroom();
  if(typeof saveReceiverSettings==='function')saveReceiverSettings();
  if(typeof receiverNotice==='function')receiverNotice(`已自动补偿前级至 ${target.toFixed(1)} dB`);
}
function dressEq(){
  const bank=document.querySelector('#screen .eq-bank');if(!bank)return;
  bank.querySelectorAll('.eq-band>span:last-child').forEach(label=>{label.classList.add('st-hz')});
  document.querySelectorAll('#screen .eq-actions .key').forEach(key=>{
    key.classList.add('st-preset');
    if(key.textContent.trim().toLowerCase()==='flat'){
      key.onclick=()=>{if(typeof setPreamp==='function')setPreamp(0);eqPreset('flat')};
    }
  });
  const preamp=document.querySelector('#screen .preamp-row');
  if(preamp&&!preamp.querySelector('.st-ticks')){
    const ticks=make('div','st-ticks');ticks.setAttribute('aria-hidden','true');
    for(const value of ['−24','−18','−12','−6','0'])ticks.append(make('span','',value));
    preamp.append(ticks);
  }
  const actions=document.querySelector('#screen .eq-actions');
  const panel=bank.closest('.eq-panel');
  if(actions&&panel&&!panel.querySelector('.st-ate-section')){
    const sec=make('div','st-ate-section');
    const bar=make('div','st-ate-head');
    bar.append(make('span','','ATE / PMEQ 发烧参考预设 · 自动负前级防削波'));
    const autoBtn=make('button','key st-auto-preamp','一键防削波');
    autoBtn.type='button';autoBtn.dataset.behavior='action';
    autoBtn.title='按当前最大增益自动设置负前级，避免 0 dBFS 母带削波';
    autoBtn.onclick=autoPreamp;
    bar.append(autoBtn);
    const grid=make('div','st-ate-bank');
    const activeId=typeof selectedEqPreset!=='undefined'?selectedEqPreset:'';
    const disabled=Boolean(document.querySelector('#screen .eq-actions .key')?.disabled);
    for(const preset of atePresets){
      const btn=make('button','key st-ate-key');
      btn.type='button';
      btn.disabled=disabled;
      btn.dataset.ateId=preset.id;
      const isOn=activeId===preset.id;
      btn.dataset.latchState=String(isOn);
      btn.dataset.behavior='toggle';
      btn.setAttribute('aria-pressed',String(isOn));
      btn.classList.toggle('active',isOn);
      btn.classList.toggle('selected',isOn);
      btn.title=`${preset.name} (${preset.sub}) · 前级 ${preset.preamp.toFixed(1)} dB`;
      btn.append(make('b','',preset.name),make('small','',preset.sub));
      btn.onclick=()=>applyAtePreset(preset);
      grid.append(btn);
    }
    sec.append(bar,grid);
    actions.after(sec);
  }
  requestAnimationFrame(drawCurve);
}

// DSP: the processing chain as a lit signal-flow strip.
function dressDsp(){
  if(!state.desktopDsp)return;
  const panel=document.querySelector('#screen .eq-panel');if(!panel||panel.querySelector('.st-chain'))return;
  const rate=state.rate;
  const nodes=[
    ['SRC','文件解码',state.source],
    ['96K','重采样',state.upsample],
    ['EQ·10','均衡器',state.eq],
    ['NR','底噪门限',state.noise],
    [rate?Math.round(rate/100)/10+'K':'MIX','系统混音',!!rate],
  ];
  const chain=make('div','st-chain');chain.setAttribute('role','img');
  chain.setAttribute('aria-label','信号路径：'+nodes.map(([,label,on])=>label+(on?'开启':'旁路')).join('，'));
  // Bypassed stages still pass audio; the flow lights only while a real source feeds the chain.
  const flowing=state.source&&!!rate;
  nodes.forEach(([code,label,on],index)=>{
    if(index)chain.append(make('i','st-arrow'+(flowing?' on':'')));
    const node=make('div','st-node');node.dataset.state=on?'on':'off';
    node.append(make('i','st-dot'),make('b','',code),make('small','',label));chain.append(node);
  });
  const actions=panel.querySelector('.eq-actions');(actions||panel.querySelector('.eq-head')).after(chain);
}

// Output and info: VFD readouts.
function dressOutput(){
  const state=document.getElementById('native-path');if(state)state.classList.add('st-vfd');
  document.querySelectorAll('#screen .output-label').forEach(label=>label.classList.add('st-field'));
  const check=document.getElementById('output-exclusive');if(check)check.classList.add('st-switch');
}
function dressInfo(){
  document.querySelectorAll('#screen .signal-list').forEach(list=>list.classList.add('st-vfd-list'));
}
function dressScan(){
  const progress=document.getElementById('scan-progress');if(progress)progress.classList.add('st-vfd');
}
function dressLibrary(){
  const root=document.getElementById('screen');if(!root)return;
  root.classList.add('st-plate','st-browse');
  if(!root.querySelector(':scope>.st-screw'))
    for(const corner of ['tl','tr','bl','br']){const screw=make('i','st-screw '+corner);screw.setAttribute('aria-hidden','true');root.append(screw)}
  const head=root.querySelector(':scope>.title');
  if(head&&!head.querySelector('.st-lamp')){
    const lamp=make('i','st-lamp');lamp.setAttribute('aria-hidden','true');head.prepend(lamp);
    const plate=plates[page];
    if(plate){
      const code=make('em','st-code');code.append(make('b','',plate[0]),make('span','',plate[1]));code.setAttribute('aria-hidden','true');
      const tail=head.querySelector('small,button');tail?head.insertBefore(code,tail):head.append(code);
    }
  }
}
// Empty library lists read as a changer display with no disc loaded.
function dressEmpty(){
  document.querySelectorAll('#screen p.eq-status').forEach(note=>{
    const parent=note.parentElement;
    if(note.closest('.eq-panel'))return;
    const next=note.nextElementSibling;
    if(next&&!next.classList.contains('st-screw')&&next.children.length>0)return;
    if(parent.querySelector('button.track,.playlist-row,.album,.shelf-row'))return;
    note.classList.add('st-empty');
    note.dataset.code=/没有匹配/.test(note.textContent)?'NO MATCH':page==='playlist'?'NO QUEUE':page==='albums'||page==='album'?'NO DISC':'NO TRACK';
  });
}

function station(){
  const deck=document.body.classList.contains('deck-playing');
  document.body.dataset.stationPage=page;
  const channel=document.getElementById('channel-name');
  if(channel&&channels[page])channel.textContent=channels[page];
  const root=document.getElementById('screen');
  const browse=['albums','album','tracks','playlist'].includes(page);
  if(root&&(!browse||deck)){
    root.classList.remove('st-plate','st-browse');
    root.querySelectorAll(':scope>.st-screw').forEach(screw=>screw.remove());
  }
  if(deck)return;
  document.querySelectorAll('#screen .eq-panel').forEach(dressPanel);
  if(page==='eq')dressEq();
  if(page==='dsp')dressDsp();
  if(page==='output')dressOutput();
  if(page==='info')dressInfo();
  if(page==='scan')dressScan();
  if(browse){dressLibrary();dressEmpty()}
  refreshLamps();
}
const beforeStation=render;
render=function(){try{return beforeStation()}finally{station()}};
document.addEventListener('input',event=>{
  if(event.target.closest?.('#screen .eq-bank')){
    document.querySelectorAll('#screen .st-ate-key').forEach(btn=>{
      btn.dataset.latchState='false';btn.setAttribute('aria-pressed','false');btn.classList.remove('active','selected');
    });
    requestAnimationFrame(drawCurve);
  }else if(event.target.closest?.('#screen .preamp-row')){
    requestAnimationFrame(drawCurve);
  }
  if(event.target.closest?.('#screen .search'))requestAnimationFrame(dressEmpty);
});
addEventListener('resize',()=>{if(page==='eq')requestAnimationFrame(drawCurve)});
document.addEventListener('click',()=>queueMicrotask(refreshLamps));
setInterval(refreshLamps,500);
station();
})();
