const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const calls=[];
const context={
 window:{AndroidMedia:true},AndroidMedia:{
  aiConfig:()=>JSON.stringify({model:'test-model',hasKey:true}),
  aiSave:input=>{calls.push(['save',JSON.parse(input)]);return JSON.stringify({hasKey:true})},
  aiStart:input=>{calls.push(['chat',JSON.parse(input)]);return JSON.stringify({id:'job-1'})},
  aiPoll:id=>JSON.stringify({done:true,content:'测试回复'}),
  setEq:input=>{calls.push(['eq',JSON.parse(input)]);return '{"ok":true}'},
  spectrum:()=>JSON.stringify({bands:Array(24).fill(.5),sampleRate:48000,clipped:false}),
 },
 applyEq:()=>{},setPreamp:()=>{},render:()=>{},
 eqGains:Array(10).fill(0),eqPreamp:-3,eqEnabled:true,
 setInterval:()=>{},setTimeout:callback=>{callback();return 1},
 document:{hidden:false,querySelector:()=>null},aiError:'',page:'player',
};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.resolve(__dirname,'../preview/android-native-features.js'),'utf8'),context);
(async()=>{
 assert.equal((await context.window.musicAI.config()).model,'test-model');
 await context.window.musicAI.save({baseUrl:'https://example.invalid/v1',model:'test',apiKey:'mock-only'});
 assert.equal(await context.window.musicAI.chat({messages:[{role:'user',content:'分析当前歌曲'}],context:{title:'测试曲目'}}),'测试回复');
 context.eqGains[3]=2.5;context.applyEq();context.eqEnabled=false;context.applyEq();
 const eqCalls=calls.filter(call=>call[0]==='eq');assert.equal(eqCalls.at(-2)[1].gains[3],2.5);assert.equal(eqCalls.at(-1)[1].enabled,false);
  assert.equal(calls.find(call=>call[0]==='chat')[1].context.title,'测试曲目');
  let ticks=0,partial='',cancelled='';
  context.AndroidMedia.aiPoll=()=>++ticks===1?'{"done":false,"delta":"流式"}':'{"done":true,"content":"流式回复"}';
  assert.equal(await context.window.musicAI.chat({id:'a'},part=>{partial+=part}),'流式回复');
  assert.equal(partial,'流式');
  context.AndroidMedia.aiCancel=id=>{cancelled=id};
  const pending=context.window.musicAI.chat({id:'b'});await context.window.musicAI.cancel('b');
  await assert.rejects(pending,/已停止回复/);assert.equal(cancelled,'job-1');
 const call={id:'call1',type:'function',function:{name:'status',arguments:'{}'}};
 context.AndroidMedia.aiPoll=()=>JSON.stringify({done:true,content:{content:'',tool_calls:[call]}});
 const reply=await context.window.musicAI.control({id:'control',messages:[{role:'user',content:'查询音量'}]});
 assert.equal(calls.at(-1)[1].control,true);assert.equal(reply.tool_calls[0].function.name,'status');
 context.AndroidMedia.aiPoll=()=>'{"done":true,"content":{"content":"音量 26"}}';
 let text='';
 assert.equal((await context.window.musicAI.control({id:'control'},part=>{text+=part})).content,'音量 26');
 assert.equal(text,'音量 26');
 const control=context.window.musicAI.control({id:'control'});await context.window.musicAI.cancel('control');
 await assert.rejects(control,/已停止回复/);
 context.AndroidMedia.aiPoll=()=>'{"done":true,"error":"模拟接口错误"}';
 await assert.rejects(()=>context.window.musicAI.chat({messages:[]}),/模拟接口错误/);
 console.log('PASS Android UI bridge: config, save, asynchronous chat, tool calls, cancellation, music context, EQ update, bypass, error propagation');
})().catch(error=>{console.error(error);process.exitCode=1});
