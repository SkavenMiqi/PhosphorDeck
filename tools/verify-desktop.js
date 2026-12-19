(async () => {
    const result = {};
    await sessionReady;
    page='eq';render();
    result.eqBands = document.querySelectorAll('.eq-band input').length === 10;
    audioContext=new AudioContext();analyser=audioContext.createAnalyser();
    connectEqualizer();
    setEq(0,6);eqPreset('rock');
    result.eqFilters = eqFilters.length === 10;
    result.eqPreset = eqGains[0] === 5 && selectedEqPreset === 'rock';
    eqEnabled=false;applyEq();
    await new Promise(resolve=>setTimeout(resolve,200));
    result.eqBypass = eqFilters.every(filter=>Math.abs(filter.gain.value)<.02);
    eqEnabled=true;applyEq();
    // Render a sine through the actual EQ coefficients in an offline graph.
    async function measure(enabled) {
        const context = new OfflineAudioContext(1,24000,48000);
        const oscillator=context.createOscillator();oscillator.frequency.value=60;
        let previous=oscillator;
        eqFilters.forEach((filter,index)=>{
            const copy=context.createBiquadFilter();copy.type=filter.type;
            copy.frequency.value=filter.frequency.value;copy.Q.value=filter.Q.value;
            copy.gain.value=enabled?eqGains[index]:0;previous.connect(copy);previous=copy;
        });
        previous.connect(context.destination);oscillator.start();
        const samples=(await context.startRendering()).getChannelData(0).slice(12000);
        return Math.sqrt(samples.reduce((sum,value)=>sum+value*value,0)/samples.length);
    }
    result.eqChangesAudio = await measure(true) > (await measure(false))*1.2;
    page='player';render();seconds=125;drawSegmentTime();
    result.segmentClock = document.querySelectorAll('.seven').length===4 && document.getElementById('elapsed').dataset.readout==='02:05';
    const clock=document.getElementById('elapsed');
    const firstDigit=clock.querySelector('.seven');
    const initialBounds=clock.getBoundingClientRect();
    seconds=126;updateElapsed();
    const updatedBounds=clock.getBoundingClientRect();
    result.stableClockNodes=clock.querySelector('.seven')===firstDigit;
    result.stableClockLayout=initialBounds.width===updatedBounds.width&&initialBounds.height===updatedBounds.height;
    seconds=5999.98;drawSegmentTime();
    seconds=6000;drawSegmentTime();
    result.longClockDigits=clock.querySelectorAll('.seven').length===5&&clock.dataset.readout==='100:00';
    seconds=60;drawSegmentTime();
    result.clockSeekBack=clock.querySelectorAll('.seven').length===4&&clock.dataset.readout==='01:00';
    result.segmentGlyphs=Array.from({length:10},(_,digit)=>{
        seconds=digit;drawSegmentTime();
        const shape=[...clock.querySelectorAll('.seven:last-child i.on')].map(i=>i.classList[0]).join('');
        return shape===['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg'][digit];
    }).every(Boolean);
    result.physicalButtons = document.querySelectorAll('.preset .key').length===11;
    result.noPlayerImportButtons=![...document.querySelectorAll('.preset button,.knobrow button')].some(button=>/导入|全盘|增量/.test(button.textContent));
    page='tracks';render();
    result.trackLibraryActions=document.querySelectorAll('.library-actions .key').length===3;
    page='player';render();
    result.noOverflow = document.body.scrollWidth<=innerWidth;
    // Small PCM wave generated in memory: checks the real import/play path.
    const buffer=new ArrayBuffer(44+9600);const view=new DataView(buffer);
    function ascii(offset,text){[...text].forEach((char,index)=>view.setUint8(offset+index,char.charCodeAt(0)))}
    ascii(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);ascii(8,'WAVE');ascii(12,'fmt ');
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,48000,true);view.setUint32(28,96000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    ascii(36,'data');view.setUint32(40,9600,true);
    for(let i=0;i<4800;i++)view.setInt16(44+i*2,Math.sin(i/48000*440*2*Math.PI)*1000,true);
    // In-memory File objects have no on-disk path, but still share the normal queue and EQ.
    await audioContext.close();audioContext=null;eqFilters=[];
    await queueInput.onchange({target:{files:[new File([buffer],'verification-tone.wav',{type:'audio/wav'})]}});
    result.localImport = audio.currentSrc.startsWith('blob:')&&localName==='verification-tone';
    result.localEqConnected = eqFilters.length===10;
    // Play real silent PCM through the media element and observe the actual seven-segment output.
    const longBuffer=new ArrayBuffer(44+48000*2*3),longView=new DataView(longBuffer);
    new Uint8Array(longBuffer).set(new Uint8Array(buffer,0,44));
    longView.setUint32(4,longBuffer.byteLength-8,true);longView.setUint32(40,longBuffer.byteLength-44,true);
    await removeQueued(playback.current);
    await queueInput.onchange({target:{files:[new File([longBuffer],'clock-test.wav',{type:'audio/wav'})]}});
    const readings=new Set();
    const record=()=>readings.add(document.getElementById('elapsed')?.dataset.readout);
    record();audio.addEventListener('timeupdate',record);
    await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(new Error('Clock fixture failed to finish')),6500);
        audio.addEventListener('ended',()=>{clearTimeout(timeout);resolve()},{once:true});
    });
    audio.removeEventListener('timeupdate',record);record();
    result.mediaClock=[...readings].join(',')==='00:00,00:01,00:02,00:03';
    await seek(1.4);
    result.pausedSeek=document.getElementById('elapsed').dataset.readout==='00:01'&&Math.abs(Number(document.querySelector('.slider').value)-1.4)<.02;
    await toggle();toggle();
    await attachNoiseGate();
    result.noiseProcessorConnected=!!noiseGate&&dspContext===audioContext;
    await toggleUpsample();
    result.upsampling=upsampleEnabled&&internalRate===96000;
    await toggleUpsample();
    result.upsamplingBypass=!upsampleEnabled;
    audio.pause();playing=false;
    page='playlist';render();result.playlistView=document.querySelector('.title').textContent.includes('播放顺序')&&document.querySelector('.record-tabs').textContent.includes('当前专辑');
    result.noClassicEntry=![...document.querySelectorAll('button')].some(button=>button.textContent.includes('Webamp'));
    result.scannerBridge=typeof window.musicLibrary?.scan==='function';
    page='scan';render();result.scanView=!!document.getElementById('scan-progress');
    result.navigationStates=['player','eq','dsp','output','albums','tracks','scan'].every(destination=>{
        page=destination;render();
        return [...document.querySelectorAll('.navigation .key')].every((button,index)=>
            button.classList.contains('active')===(index===0?destination==='albums':index===1?destination==='tracks':destination==='player'));
    });
    const savedLibrary=diskLibrary,savedIndex=diskIndex;
    diskLibrary={tracks:Array.from({length:9},(_,i)=>({path:'test-'+i,album:'Test album',albumArtist:'Test artist',title:'Track '+(i+1),disc:1,track:i+1})),roots:[]};
    diskIndex=0;page='player';render();
    result.trackPresets=document.querySelectorAll('.bottom-presets>.key').length===6&&!!document.querySelector('.track-preset-scroll');
    const presetSlider=document.querySelector('.track-preset-scroll input');presetSlider.value=3;presetSlider.dispatchEvent(new Event('input'));
    result.laterTrackPresets=document.querySelector('.bottom-presets>.key').title==='Track 4'&&[...document.querySelectorAll('.bottom-presets>.key')].at(-1).title==='Track 9';
    diskLibrary=savedLibrary;diskIndex=savedIndex;
    result.buttonSemantics=['player','eq','dsp','output','albums','tracks','playlist','scan'].every(destination=>{
        page=destination;render();
        return [...document.querySelectorAll('button')].every(button=>
            button.dataset.behavior==='toggle'
                ? button.classList.contains('active')===(button.getAttribute('aria-pressed')==='true')
                : !button.hasAttribute('aria-pressed')&&!button.classList.contains('active'));
    });
    page='eq';eqEnabled=true;eqPreset('rock');render();
    result.eqButtonLatch=document.querySelector('.eq-head .key').getAttribute('aria-pressed')==='true'&&
        [...document.querySelectorAll('.eq-actions .key')].filter(button=>button.getAttribute('aria-pressed')==='true').length===1;
    eqEnabled=false;render();result.eqButtonRelease=document.querySelector('.eq-head .key').getAttribute('aria-pressed')==='false';
    page='tracks';render();result.scanActionsMomentary=[...document.querySelectorAll('.library-actions .key')].every(button=>button.dataset.behavior==='action');
    result.weekdayIndicator=Array.from({length:7},(_,index)=>{
        updateWeekdayIndicator(new Date(2026,10,9+index,12));
        const cells=[...document.querySelectorAll('.channel .segments i')];
        return cells.length===7&&cells.filter(cell=>cell.classList.contains('on')||cell.classList.contains('orange')).length===index+1&&cells[index].classList.contains('orange');
    }).every(Boolean);
    updateWeekdayIndicator();
    const progressLibrary=diskLibrary,progressIndex=diskIndex;
    diskLibrary={tracks:[{path:'a',album:'A',albumArtist:'B',title:'One',disc:1,track:1,duration:100},{path:'b',album:'A',albumArtist:'B',title:'Two',disc:1,track:2,duration:100}],roots:[]};
    diskIndex=1;seconds=50;albumFinished=false;albumProgressKey='';
    result.albumProgress=Math.abs(albumProgress()-.75)<.001;
    albumFinished=true;result.albumComplete=albumProgress()===1;
    diskLibrary=progressLibrary;diskIndex=progressIndex;albumFinished=false;
    page='ai';render();result.aiScreen=!!document.querySelector('.talk-composer')&&!!document.querySelector('.talk-modelbar');
    result.talkLayout=!!document.querySelector('.talk-context')&&!!document.querySelector('.talk-transcript');
    const draft=document.querySelector('.talk-composer textarea');draft.value='测试草稿';draft.dispatchEvent(new Event('input'));render();
    result.talkDraft=document.querySelector('.talk-composer textarea').value==='测试草稿';
    talkSettings();result.talkSettings=document.querySelectorAll('.talk-dialog input').length===3;closeTalkModal();
    talkHistory();result.talkHistory=!!document.querySelector('.talk-history-entry');closeTalkModal();
    result.talkEqParser=!!parseTalkEq('```json\n'+JSON.stringify({eq:{gains:Array(10).fill(0),preamp:-3}})+'\n```');
    page='eq';render();result.preciseEq=[...document.querySelectorAll('.eq-band input')].every(input=>input.step==='.1')&&!!document.querySelector('.preamp-row');
    const originalOrganizeLibrary=diskLibrary,originalOrganizeEdits=JSON.parse(JSON.stringify(libraryEdits));
    diskLibrary={tracks:[{path:'organize-test',title:'Old',artist:'Artist',albumArtist:'Artist',album:'Album',disc:1,track:1,duration:120}],roots:[]};diskIndex=0;
    const proposal=parseLibraryProposal('```json\n'+JSON.stringify({library:{operations:[{action:'update',id:'organize-test',fields:{album:'New Album'}}]}})+'\n```');
    result.libraryProposal=!!proposal;
    confirmLibraryProposal(proposal);result.libraryUpdate=diskLibrary.tracks[0].album==='New Album';
    confirmLibraryProposal({operations:[{action:'remove',id:'organize-test'}]});result.libraryRemove=diskLibrary.tracks.length===0;
    confirmLibraryProposal({operations:[{action:'restore',id:'organize-test'}]});result.libraryRestore=diskLibrary.tracks.length===1;
    result.libraryRejectsUnknown=!parseLibraryProposal('```json\n'+JSON.stringify({library:{operations:[{action:'remove',id:'unknown-file'}]}})+'\n```');
    libraryEdits=originalOrganizeEdits;diskLibrary=originalOrganizeLibrary;saveLibraryEdits();
    page='player';render();
    result.receiverToolOrder=[...document.querySelectorAll('.preset .cap-primary')].map(node=>node.textContent).join(',')==='EQ,LIST,RPT,RDM,A/B,DSP,OUT,INFO,AI,SLEEP,DIM';
    page='info';render();result.signalInfo=!!document.querySelector('.signal-list')&&![...document.querySelectorAll('.navigation .key')].some(key=>key.classList.contains('active'));
    dimDisplay=true;page='player';render();result.displayDim=document.documentElement.classList.contains('display-dim');dimDisplay=false;render();
    seconds=1;await cycleSegment();seconds=3;await cycleSegment();result.abLoop=segmentA===1&&segmentB===3;await clearSegment();result.abRelease=segmentA===null&&segmentB===null;
    return result;
})()
