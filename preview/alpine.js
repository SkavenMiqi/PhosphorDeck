const frequencies = [60,170,310,600,1000,3000,6000,12000,14000,16000];
const eqGains = frequencies.map(() => 0);
let eqFilters = [], eqEnabled = true, webamp;
const beforeAlpineRender = render;

function connectEqualizer() {
    if (!analyser || eqFilters.length) return;
    analyser.disconnect();
    let previous = analyser;
    frequencies.forEach((frequency, index) => {
        const filter = audioContext.createBiquadFilter();
        filter.type = index === 0 ? 'lowshelf' : index === 9 ? 'highshelf' : 'peaking';
        filter.frequency.value = frequency;
        filter.Q.value = 1;
        previous.connect(filter);
        eqFilters.push(filter);
        previous = filter;
    });
    previous.connect(audioContext.destination);
    applyEq();
}
function applyEq() {
    eqFilters.forEach((filter, index) => filter.gain.setTargetAtTime(eqEnabled ? eqGains[index] : 0, audioContext.currentTime, .025));
}
function setEq(index, value) {
    eqGains[index] = Number(value); applyEq();
    document.getElementById('eq-value-' + index).textContent = (value > 0 ? '+' : '') + value;
}
function eqPreset(name) {
    const presets = {flat:[0,0,0,0,0,0,0,0,0,0],rock:[5,4,2,-1,-2,1,3,4,4,3],jazz:[3,2,1,2,-1,-1,1,2,3,3],vocal:[-3,-2,0,3,5,4,2,0,-1,-2]};
    eqGains.splice(0,10,...presets[name]);applyEq();render();
}
function eqMarkup() {
    return `<section class="eq-panel"><div class="eq-head"><span>10 BAND GRAPHIC EQUALIZER</span><button class="key" onclick="eqEnabled=!eqEnabled;applyEq();render()">${eqEnabled?'EQ ON':'BYPASS'}</button></div><div class="eq-bank">${frequencies.map((hz,i)=>`<label class="eq-band"><output id="eq-value-${i}">${eqGains[i]>0?'+':''}${eqGains[i]}</output><input aria-label="${hz}赫兹增益" type="range" min="-12" max="12" step="1" value="${eqGains[i]}" oninput="setEq(${i},this.value)"><span>${hz>=1000?hz/1000+'k':hz}</span></label>`).join('')}</div><div class="eq-actions"><button class="key" onclick="eqPreset('flat')">FLAT</button><button class="key" onclick="eqPreset('rock')">ROCK</button><button class="key" onclick="eqPreset('jazz')">JAZZ</button><button class="key" onclick="eqPreset('vocal')">VOCAL</button></div><div class="eq-status">±12 dB / 真实音频处理${objectUrl?'已连接':'，导入音频后生效'}。负增益优先，提升过多可能产生削波。</div></section>`;
}
function mountReceiver() {
    const panel=document.querySelector('.player-module');
    if (!panel) return;
    panel.querySelector('.module-title').textContent='BLACK TITANIUM  /  CD · AUX · DSP RECEIVER';
    const glass=panel.querySelector('.glass');
    const strip=document.createElement('div');strip.className='mode-strip';
    strip.innerHTML='<span class="lit">EQ</span><span>FLAT</span><span>VOCAL</span><span>POPS</span><span>ROCK</span><span>JAZZ</span><span>DSP</span><span>STEREO</span>';
    glass.insertBefore(strip,glass.querySelector('.spectrum'));
    const meters=document.createElement('div');meters.className='meter-pair';
    meters.innerHTML=['L','R'].map(ch=>`<label>${ch}</label><div class="meter">${'<i></i>'.repeat(14)}</div>`).join('');
    glass.append(meters);
    const legends=document.createElement('div');legends.className='display-options';
    legends.innerHTML='<span>PCM</span><span>44.1 / 48</span><span>DIGITAL</span><span>RPT / RDM</span><span>USER PRESET</span>';
    legends.title='复古面板装饰丝印，非音频参数读数';glass.append(legends);
    const preset=panel.querySelector('.preset');
    preset.replaceChildren();
    for(const [name,handler] of [['EQ',()=>{page='eq';render()}],['LIST',()=>openQueue()],['RPT',()=>{repeat=!repeat;audio.loop=repeat&&!activeClip;render()}],['RDM',()=>{shuffle=!shuffle;render()}],['AMP',openWebamp]]) {
        const key=document.createElement('button');key.className='key';key.textContent=name;key.onclick=handler;preset.append(key);
    }
    const bottom=document.createElement('div');bottom.className='bottom-presets';
    for(let i=0;i<6;i++){const key=document.createElement('button');key.className='key';key.textContent=i+1;key.title='专辑预选 '+(i+1);key.onclick=()=>choose(i);bottom.append(key)}panel.append(bottom);
}
render=function(){
    if(page==='eq') {screen.innerHTML=eqMarkup();return;}
    beforeAlpineRender();mountReceiver();
};
const queueInput=document.createElement('input');queueInput.id='queue-files';queueInput.type='file';queueInput.accept='audio/*';queueInput.multiple=true;queueInput.hidden=true;document.body.append(queueInput);
async function openWebamp(){
    if(webamp)return;
    audio.pause();playing=false;
    const host=document.createElement('div');host.id='webamp-host';
    const mount=document.createElement('div');mount.id='webamp-mount';
    const toolbar=document.createElement('div');toolbar.className='classic-toolbar';
    const label=document.createElement('strong');label.textContent='Winamp 经典模式';
    const add=document.createElement('button');add.textContent='添加本地音乐';
    const close=document.createElement('button');close.textContent='返回车机';
    const files=document.createElement('input');files.type='file';files.accept='audio/*';files.multiple=true;files.hidden=true;
    const urls=[];
    const tracksFor=items=>Array.from(items,file=>{const url=URL.createObjectURL(file);urls.push(url);return {url,defaultName:file.name,metaData:{title:file.name.replace(/\.[^.]+$/,'')}}});
    const dispose=()=>{webamp?.dispose();webamp=null;urls.forEach(url=>URL.revokeObjectURL(url));host.remove();render()};
    close.onclick=dispose;add.onclick=()=>files.click();
    files.onchange=()=>{if(files.files.length)webamp?.setTracksToPlay(tracksFor(files.files));files.value=''};
    toolbar.append(label,add,close);host.append(toolbar,mount,files);document.body.append(host);
    try{
        if(!window.Webamp)await new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='../desktop/node_modules/webamp/built/webamp.bundle.min.js';script.onload=resolve;script.onerror=reject;document.body.append(script)});
        webamp=new Webamp({initialTracks:tracksFor([...temporarySongs.values()].map(song=>song.file))});
        await webamp.renderWhenReady(mount);webamp.onClose(dispose);
    }catch(error){const message=document.createElement('p');message.className='classic-error';message.textContent='Webamp 加载失败：'+error.message;host.append(message);webamp=null}
}
setInterval(()=>{document.querySelectorAll('.meter').forEach((meter,ch)=>{const level=playing?Math.round((levels.slice(ch*8,ch*8+16).reduce((a,b)=>a+b,0)/16)/20*14):0;meter.querySelectorAll('i').forEach((cell,i)=>{cell.className=i<level?(i>11?'hot':'lit'):''})})},100);
// Blue inactive phosphor and white/cyan active segments, following the Alpine display.
animate=function(now){
    const canvas=document.getElementById('spectrum');
    if(canvas&&now-lastTick>65){
        lastTick=now;
        const ratio=devicePixelRatio||1,w=canvas.clientWidth,h=canvas.clientHeight;
        if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
            canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
        }
        const ctx=canvas.getContext('2d');ctx.setTransform(ratio,0,0,ratio,0,0);
        ctx.fillStyle='#030609';ctx.fillRect(0,0,w,h);
        if(analyser&&objectUrl)analyser.getByteFrequencyData(data);
        const cols=24,rows=26,gap=4,cw=(w-gap*(cols-1))/cols,rh=(h-2*(rows-1))/rows;
        for(let c=0;c<cols;c++){
            let target=0;
            if(playing&&!nativeMode){if(objectUrl){const lo=Math.floor(Math.pow(c/cols,2.3)*(data.length-1)),hi=Math.max(lo+1,Math.floor(Math.pow((c+1)/cols,2.3)*(data.length-1)));let sum=0;for(let k=lo;k<hi;k++)sum+=data[k];target=sum/(hi-lo)/255*rows}else target=(.2+.4*Math.abs(Math.sin(now/510+c*.32))+.2*Math.sin(now/190+c*.8))*rows*(1-c/50)}
            levels[c]+=(target-levels[c])*(target>levels[c]?.8:.25);peaks[c]=Math.max(levels[c],peaks[c]-.16);
            for(let r=0;r<rows;r++){ctx.fillStyle=r<levels[c]?(r<3?'#dffff4':r<8?'#8ee3ef':r>21?'#ffad83':'#4ba6d7'):'#203e80';ctx.fillRect(c*(cw+gap),h-(r+1)*(rh+2),cw,rh)}
            if(peaks[c]>1){ctx.fillStyle='#dcfff5';ctx.fillRect(c*(cw+gap),h-(Math.floor(peaks[c])+1)*(rh+2),cw,2)}
        }
    }
    requestAnimationFrame(animate);
};
render();
