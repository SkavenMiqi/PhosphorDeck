if(window.AndroidMedia){
 let usbState=null,usbNotice='',usbBusy=false;
 function usbResult(raw){const value=JSON.parse(raw);if(value.error)throw new Error(value.error);return value}
 function refreshUsb(){try{usbState=usbResult(AndroidMedia.usbStatus());usbNotice=''}catch(error){usbNotice=error.message}}
 const beforeUsbRender=render;
 render=function(){
  beforeUsbRender();if(page!=='output')return;
  refreshUsb();screen.replaceChildren();const panel=document.createElement('section');panel.className='eq-panel';
  panel.append(textNode('div','USB DAC / ANDROID OUTPUT','eq-head'));
  panel.append(talkButton('刷新 USB 设备',()=>{refreshUsb();render()},'key'));
  const devices=usbState?.devices||[];
  if(!devices.length)panel.append(textNode('p','未发现 USB 音频输出设备，请连接耳放后刷新。','eq-status'));
  devices.forEach(device=>{
   panel.append(textNode('p',device.name,'eq-status'));
   const profiles=device.profiles.filter(profile=>profile.bitPerfect);
   if(!profiles.length)panel.append(textNode('p','系统未公开此设备的 bit-perfect 格式。普通 USB 出声不代表独占或绕过 SRC。','eq-status'));
   profiles.forEach(profile=>{
    const active=device.preferenceBitPerfect&&usbState.requestedDevice===device.id&&profile.preferred;
    const key=makeKey(`${profile.rate} Hz / ${profile.encoding===2?'16-bit':'格式 '+profile.encoding} / ${profile.channels}声道${active?' / 请求已设置':''}`,()=>{
     try{const result=usbResult(AndroidMedia.usbConfigure(device.id,profile.index,!active));usbState=result;usbNotice=result.note||'已清除输出偏好';eqEnabled=false;render();const notice=document.getElementById('usb-notice');if(notice)notice.textContent=usbNotice}catch(error){usbNotice=error.message;document.getElementById('usb-notice').textContent=usbNotice}
    });key.disabled=!profile.compatible;key.dataset.latchState=String(active);panel.append(key);
   });
  });
  panel.append(textNode('p',usbNotice,'eq-status'));panel.lastChild.id='usb-notice';
  panel.append(textNode('p','这是 Android 14+ 的系统 bit-perfect 偏好请求，不是独立 USB 驱动。当前引擎仅支持 16-bit 双声道；开启会旁路 EQ、重置音量并暂停。需源采样率/位深与设备一致，并实机验证；未实现 DSD 或 ASIO。','eq-status'));
  screen.append(panel);updateBottomNavigation();syncAllButtons();
 };
}
