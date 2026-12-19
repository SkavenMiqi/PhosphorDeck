const {NativeAudio}=require('../desktop/native-audio.cjs');
const fs=require('node:fs/promises');const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const engine=new NativeAudio();const result={};
 try{
  result.devices=await engine.devices();assert(result.devices.some(device=>device.id.startsWith('wasapi/')));
  const file=path.resolve(__dirname,'../.cache/native-silence.wav');const frames=48000*5;const buffer=Buffer.alloc(44+frames*4);
  buffer.write('RIFF',0);buffer.writeUInt32LE(buffer.length-8,4);buffer.write('WAVEfmt ',8);buffer.writeUInt32LE(16,16);buffer.writeUInt16LE(1,20);buffer.writeUInt16LE(2,22);buffer.writeUInt32LE(48000,24);buffer.writeUInt32LE(192000,28);buffer.writeUInt16LE(4,32);buffer.writeUInt16LE(16,34);buffer.write('data',36);buffer.writeUInt32LE(frames*4,40);await fs.writeFile(file,buffer);
  for(const exclusive of [false,true]){
   await engine.configure({device:'auto',exclusive});await engine.load(file,1);await new Promise(resolve=>setTimeout(resolve,700));
   const status=await engine.status();result[exclusive?'exclusive':'shared']=status;
   assert.equal(status.driver,'wasapi');assert(status.output);assert.equal(status.exclusiveRequested,exclusive);assert(status.position>=1&&status.position<2.5);
   await engine.command(['set_property','pause',true]);assert.equal(await engine.get('pause'),true);
   await engine.command(['seek',2,'absolute']);assert(Math.abs((await engine.get('time-pos'))-2)<.3);
   await engine.command(['stop']);
  }
  console.log(JSON.stringify(result,null,2));await fs.writeFile(path.resolve(__dirname,'../.cache/native-verification.json'),JSON.stringify(result,null,2));
 }finally{engine.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
