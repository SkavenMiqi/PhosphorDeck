const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs');
const cache=path.resolve(__dirname,'../.cache');
const temp=path.join(cache,'alpine-study-check');
fs.mkdirSync(temp,{recursive:true});
app.setPath('userData',temp);
app.setPath('sessionData',temp);
app.whenReady().then(async()=>{
 const w=new BrowserWindow({show:false,width:736,height:900,webPreferences:{offscreen:true,backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 w.webContents.setAudioMuted(true);
 w.webContents.on('console-message',event=>{if(event.level==='error')console.log(event.message)});
 const file=path.resolve(__dirname,'../docs/alpine-panel.html');
 const html=fs.readFileSync(file,'utf8').replace('const audio=new Audio();','const audio=window.testMedia=new Audio();');
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#e6e6e6}</style>'+html));
 const evaluate=cmd=>w.webContents.executeJavaScript(cmd);
 for(const width of [1280,1080,850,736,580,570,405,320]){
   w.setContentSize(width,900);
   await new Promise(done=>setTimeout(done,260));
   const info=await evaluate("([Math.ceil(document.getElementById('bt-key-study').getBoundingClientRect().height),document.body.scrollWidth])");
   if(info[1]>width+1)throw Error('水平溢出 '+width);
   console.log(width,JSON.stringify(info));
   const proportions=await evaluate(`(()=>{const rect=s=>document.querySelector(s)?.getBoundingClientRect();const unit=rect('.bt-unit');return {unit:unit&&{width:unit.width,height:unit.height},metal:rect('.bt-metal')?.height,foot:rect('.bt-foot')?.height}})()`);
   console.log('机体比例',width,JSON.stringify(proportions));
   const img=await w.webContents.capturePage({x:0,y:0,width,height:info[0]});
   fs.writeFileSync(path.join(cache,'alpine-'+width+'.png'),img.resize({width}).toPNG());
   if([1080,736,580,320].includes(width)){
     const bounds=await evaluate("document.querySelector('.bt-range').getBoundingClientRect().toJSON()");
     const mouse=(type,frac)=>w.webContents.sendInputEvent({type,button:'left',clickCount:1,x:Math.round(bounds.x+frac*bounds.width),y:Math.round(bounds.y+bounds.height/2)});
     await evaluate("document.querySelector('.bt-bus-face').click()");
     mouse('mouseDown',.12);
     await new Promise(done=>setTimeout(done,90));
     const short=await evaluate("document.querySelector('#bt-advice p').textContent");
     mouse('mouseMove',.88);
     mouse('mouseUp',.88);
     await new Promise(done=>setTimeout(done,240));
     const long=await evaluate("document.querySelector('#bt-advice p').textContent");
     console.log('提示窗拖动',width,short.length,long.length);
     const hint=await w.webContents.capturePage({x:0,y:0,width,height:info[0]});
     fs.writeFileSync(path.join(cache,'alpine-hint-'+width+'.png'),hint.resize({width}).toPNG());
     if(!short||long.length<=short.length)throw Error('提示长度未变化');
     await evaluate("document.querySelector('[data-a=close-tip]').click()");
     mouse('mouseDown',.625);mouse('mouseUp',.625);
     await new Promise(done=>setTimeout(done,80));
     if(!await evaluate("document.querySelector('#bt-advice').hidden && document.querySelector('.bt-bus-face').ariaPressed==='false' && document.querySelector('.bt-range').value==='2'"))throw Error('提示开关或档位未复位');
     await evaluate("document.querySelector('.bt-door').click()");
     await new Promise(done=>setTimeout(done,120));
     const height=await evaluate("Math.ceil(document.getElementById('bt-key-study').getBoundingClientRect().height)");
     if(height!==info[0])throw Error('碟仓改变面板高度 '+width+' '+height+' / '+info[0]);
     const tray=await w.webContents.capturePage({x:0,y:0,width,height});
     fs.writeFileSync(path.join(cache,'alpine-tray-'+width+'.png'),tray.resize({width}).toPNG());
     await evaluate("document.querySelector('.bt-door').click()");
   }
 }
 await checkBank(w,evaluate);
 const checks=await evaluate(`(async()=>{
   const root=document.querySelector('#bt-key-study'), key=a=>root.querySelector('[data-a="'+a+'"]'), all=s=>[...root.querySelectorAll(s)];
   const digits=all('.bt-digits svg'), tracks=all('[data-a="track"]');
   const result={digits:digits.length===5&&digits.filter((_,i)=>i!==2).every(d=>d.querySelectorAll('path').length===14),noMeters:all('.bt-needle,.bt-vu').length===0,ribs:root.querySelector('#bt-ribs').children.length===40};
   const read=s=>root.querySelector(s).dataset.value;
   result.legends=all('.bt-legend').length===12 && all('.bt-col').length===15;
   result.displays=read('.bt-disc-code')==='01'&&read('.bt-track-code')==='_01';
   const volume=root.querySelector('.bt-level');const before=volume.getAttribute('aria-label');key('softer').click();result.volume=volume.getAttribute('aria-label')!==before;
   const bbe=key('bbe'),readBBE=()=>all('.bt-step.on').map(el=>el.textContent).join('')||'0';
   result.bbeDisplay=readBBE()==='2'&&[3,0,1,2].every(level=>{
     bbe.click();
     return readBBE()===String(level)&&bbe.ariaPressed===String(level!==0)&&root.querySelector('.bt-bbe').classList.contains('on')===(level!==0);
   });
   const eq=key('eq'), pressed=eq.getAttribute('aria-pressed');eq.click();result.toggle=eq.getAttribute('aria-pressed')===(pressed==='true'?'false':'true');
   key('play').click();result.pause=key('play').getAttribute('aria-pressed')==='false'&&all('.bt-col').every(c=>parseFloat(c.style.getPropertyValue('--level'))===0);
   key('next').click();result.next=tracks[1].getAttribute('aria-pressed')==='true'&&tracks[0].getAttribute('aria-pressed')==='false'&&key('play').getAttribute('aria-pressed')==='true';
   result.trackCode=read('.bt-track-code')==='_02'&&read('.bt-disc-code')==='01';
   key('eject').click();result.eject=key('open').getAttribute('aria-pressed')==='true'&&key('play').getAttribute('aria-pressed')==='false'&&root.querySelector('.bt-message').textContent==='OPEN';
   result.actionsMomentary=['softer','next','eject'].every(a=>!key(a).hasAttribute('aria-pressed'));
   const door=root.querySelector('.bt-door'), albums=all('[data-a=album]');
   result.tray=door.ariaPressed==='true'&&albums.length===6;
   albums[2].click();
   result.album=door.ariaPressed==='false'&&root.querySelector('.bt-disc b').textContent==='03'&&tracks[0].ariaPressed==='true';
   result.discCode=read('.bt-track-code')==='_01'&&read('.bt-disc-code')==='03';
   door.click();
   result.latch=all('[data-a=album]').filter(e=>e.ariaPressed==='true').length===1&&all('[data-a=album]')[2].ariaPressed==='true';
   const bus=root.querySelector('.bt-bus'), range=bus.querySelector('input.bt-range');
   result.aiClock=/^[0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(bus.querySelector('time').textContent.trim());
   result.aiRails=bus.querySelectorAll('.bt-rails i').length===3;
   result.aiDefault=range.type==='range'&&range.min==='0'&&range.max==='3'&&range.value==='2';
   const state=()=>[key('play').ariaPressed,door.ariaPressed,...tracks.map(t=>t.ariaPressed)].join(',');
   const initialState=state();
   result.aiLevels=['精简','适度','标准','详细'].every((label,index)=>{
     range.value=String(index);
     range.dispatchEvent(new Event('input',{bubbles:true}));
     range.dispatchEvent(new Event('change',{bubbles:true}));
     return range.getAttribute('aria-valuetext')===label&&bus.querySelectorAll('.bt-cells i.on').length===index+1&&state()===initialState;
   });
   range.value='2';range.dispatchEvent(new Event('input',{bubbles:true}));range.dispatchEvent(new Event('change',{bubbles:true}));
   const buf=new ArrayBuffer(44+16000*2*3),dv=new DataView(buf);
   for(const [index,tag] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])[...tag].forEach((c,i)=>dv.setUint8(index+i,c.charCodeAt(0)));
   [ [4,buf.byteLength-8],[16,16],[24,16000],[28,32000],[40,buf.byteLength-44] ].forEach(([i,n])=>dv.setUint32(i,n,true));
   [ [20,1],[22,1],[32,2],[34,16] ].forEach(([i,n])=>dv.setUint16(i,n,true));
   for(let n=44;n<buf.byteLength;n+=2)dv.setInt16(n,7500*Math.sin(n*.05),true);
   const file=new File([buf],'track.wav',{type:'audio/wav'});
   Object.defineProperty(file,'webkitRelativePath',{value:'Test/track.wav'});
   const input=root.querySelector('input[type=file]'),dt=new DataTransfer();
   dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('change'));
   result.localSelected=tracks[1].disabled&&door.ariaPressed==='false'&&root.querySelector('.bt-message').textContent==='track';
   key('play').click();
   await new Promise(resolve=>setTimeout(resolve,520));
   result.audio=key('play').ariaPressed==='true'&&all('.bt-col').some(c=>parseFloat(c.style.getPropertyValue('--level'))>0);
   key('play').click();
   return result;
 })()`);
 console.log('交互检查',checks);
 if(Object.values(checks).some(value=>!value))throw new Error('样稿检查未通过');
 app.quit();
}).catch(e=>{console.error(e);app.exit(1)});

async function checkBank(w,evaluate){
  const errors=[],size=w.getContentSize();
  const check=async expression=>evaluate(`(()=>{${expression}})()`);
  try{
    const initial=await check(`const unit=document.querySelector('.bt-unit'),func=document.querySelector('[data-a="func"]'),tracks=[...document.querySelectorAll('[data-a="track"]')];
      if(!unit||!func)return {error:'缺少机体或 FUNC 按键'};
      const audio=window.testMedia;
      return {pressed:func.getAttribute('aria-pressed'),panel:unit.classList.contains('bt-func'),tracks:tracks.map(t=>t.getAttribute('aria-pressed')),play:document.querySelector('[data-a="play"]')?.getAttribute('aria-pressed'),audio:audio&&{paused:audio.paused,src:audio.currentSrc}};`);
    if(initial.error)throw new Error(initial.error);
    if(initial.pressed!=='false'||initial.panel)errors.push('初始 FUNC 应关闭');
    await check(`document.querySelector('[data-a="func"]').click()`);
    const active=await check(`const unit=document.querySelector('.bt-unit'),button=document.querySelector('[data-a="func"]'),lamp=document.querySelector('.bt-source span');
      return {pressed:button.getAttribute('aria-pressed'),panel:unit.classList.contains('bt-func'),lamp:!!lamp&&getComputedStyle(lamp).display!=='none'&&lamp.getBoundingClientRect().width>0};`);
    if(active.pressed!=='true'||!active.panel||!active.lamp)errors.push('FUNC 开启时按键、面板或指示灯状态错误');
    const interactions=await check(`const tracks=[...document.querySelectorAll('[data-a="track"]')],audio=window.testMedia;
      const before={tracks:tracks.map(t=>t.getAttribute('aria-pressed')),play:document.querySelector('[data-a="play"]')?.getAttribute('aria-pressed'),audio:audio&&{paused:audio.paused,src:audio.currentSrc}};
      const failures=[];tracks.forEach((t,i)=>{t.click();const now={tracks:tracks.map(x=>x.getAttribute('aria-pressed')),play:document.querySelector('[data-a="play"]')?.getAttribute('aria-pressed'),audio:audio&&{paused:audio.paused,src:audio.currentSrc}};
        if(JSON.stringify(now)!==JSON.stringify(before))failures.push('曲目键 '+(i+1)+' 改变播放或曲目状态');
        const lamp=document.querySelector('[data-lamp="'+(i+1)+'"]');
        if(lamp&&!lamp.classList.contains('bt-test'))failures.push('未试亮灯组 '+(i+1));
        if(t.hasAttribute('aria-pressed'))failures.push('功能预览不应锁定 '+(i+1));
        if(t.matches(':active'))failures.push('曲目键 '+(i+1)+' 松开后仍按下');});return failures;`);
    errors.push(...interactions);
    for(const width of [320,375,405,420,570,580,620,705,736,900,1024,1280]){
      w.setContentSize(width,size[1]);
      await check('return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))));');
      const issues=await check(`const issues=[],root=document.querySelector('#bt-key-study'),unit=root.querySelector('.bt-unit'),tracks=[...root.querySelectorAll('[data-a="track"]')];
        if(document.documentElement.scrollWidth>innerWidth+1||document.body.scrollWidth>innerWidth+1)issues.push('页面横向溢出');
        if(tracks.length!==12)issues.push('曲目键数量 '+tracks.length+'（应为 12）');
        const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'};
        const name=e=>e.getAttribute('aria-label')||e.dataset.a||e.textContent.trim()||e.className;
        const buttons=[...unit.querySelectorAll('button')].filter(visible);
        for(const track of tracks)if(!visible(track))issues.push('隐藏控件 '+name(track));
        for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++){const a=buttons[i].getBoundingClientRect(),b=buttons[j].getBoundingClientRect();if(Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)issues.push('控件重叠 '+name(buttons[i])+' / '+name(buttons[j]));}
        const bays=[...root.querySelectorAll('.bt-indicators .bt-bay')];if(bays.length!==4)issues.push('指示灯组数量 '+bays.length+'（应为 4）');
        bays.forEach((bay,i)=>{if(!visible(bay))issues.push('指示灯组不可见 '+(bay.className||i+1));});return issues;`);
      errors.push(...issues.map(issue=>`${width}px：${issue}`));
      if(width===375||width===1024){
        const height=await check('return Math.ceil(document.getElementById("bt-key-study").getBoundingClientRect().height)');
        const image=await w.webContents.capturePage({x:0,y:0,width,height});
        fs.writeFileSync(path.join(cache,`alpine-func-${width}.png`),image.resize({width}).toPNG());
      }
    }
    await check(`document.querySelector('[data-a="func"]').click()`);
    if(await check("return !!document.querySelector('.bt-test')"))errors.push('退出 FUNC 仍有灯处于预览状态');
    const restored=await check(`const unit=document.querySelector('.bt-unit'),func=document.querySelector('[data-a="func"]');return {pressed:func.getAttribute('aria-pressed'),panel:unit.classList.contains('bt-func'),tracks:[...document.querySelectorAll('[data-a="track"]')].map(t=>t.getAttribute('aria-pressed'))};`);
    if(restored.pressed!=='false'||restored.panel||JSON.stringify(restored.tracks)!==JSON.stringify(initial.tracks))errors.push('退出 FUNC 后状态或曲目未恢复');
  }finally{
    await check(`const f=document.querySelector('[data-a="func"]');if(f?.getAttribute('aria-pressed')==='true')f.click();`);
    w.setContentSize(...size);
  }
  if(errors.length)throw new Error('FUNC 检查失败：\n'+errors.join('\n'));
  console.log('FUNC 与响应式布局检查通过');
};
