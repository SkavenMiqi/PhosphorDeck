package com.lostf1sh.pixelplayeross

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioMixerAttributes
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/** Android 14 system mixer preference, not an app-owned USB/ASIO driver. */
class ReceiverUsbOutput(context:Context){
 private val manager=context.getSystemService(AudioManager::class.java)
 private val attributes=AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build()
 private var selected:Int?=null
 fun isRequested()=selected!=null
 private var previous:ReceiverDspState.Settings?=null
 private fun devices()=manager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).filter{it.type in listOf(AudioDeviceInfo.TYPE_USB_DEVICE,AudioDeviceInfo.TYPE_USB_HEADSET,AudioDeviceInfo.TYPE_USB_ACCESSORY)}
 fun status():JSONObject{
  val list=JSONArray()
  devices().forEach{device->
   val profiles=JSONArray()
   val preferred=if(Build.VERSION.SDK_INT>=34)manager.getPreferredMixerAttributes(attributes,device) else null
   if(Build.VERSION.SDK_INT>=34)manager.getSupportedMixerAttributes(device).forEachIndexed{index,mixer->
    profiles.put(JSONObject().put("index",index).put("rate",mixer.format.sampleRate).put("encoding",mixer.format.encoding)
     .put("preferred",preferred==mixer)
     .put("channels",mixer.format.channelCount).put("bitPerfect",mixer.mixerBehavior==AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT)
     .put("compatible",mixer.format.encoding==AudioFormat.ENCODING_PCM_16BIT&&mixer.format.channelCount==2))
   }
   list.put(JSONObject().put("id",device.id).put("name",device.productName.toString()).put("profiles",profiles)
    .put("preferenceBitPerfect",preferred?.mixerBehavior==AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT))
  }
  return JSONObject().put("sdk",Build.VERSION.SDK_INT).put("devices",list).put("requestedDevice",selected?:JSONObject.NULL)
   .put("pcm16Only",true).put("sourceMatched",false)
 }
 fun configure(id:Int,profile:Int,enabled:Boolean):JSONObject{
  check(Build.VERSION.SDK_INT>=34){"系统 USB bit-perfect 需要 Android 14+"}
  val device=devices().find{it.id==id}?:error("USB 音频设备未连接")
  if(!enabled){
   check(manager.clearPreferredMixerAttributes(attributes,device)){"系统拒绝清除输出偏好"}
   previous?.let{ReceiverDspState.settings=it};previous=null;selected=null;return status()
  }
  val mixer=manager.getSupportedMixerAttributes(device).getOrNull(profile)?:error("输出格式已变化，请刷新设备")
  require(mixer.mixerBehavior==AudioMixerAttributes.MIXER_BEHAVIOR_BIT_PERFECT){"该格式不支持 bit-perfect"}
  require(mixer.format.encoding==AudioFormat.ENCODING_PCM_16BIT&&mixer.format.channelCount==2){"当前播放引擎仅适配 16-bit 双声道路径，不虚报 24-bit 直通"}
  check(manager.setPreferredMixerAttributes(attributes,device,mixer)){"系统拒绝 bit-perfect 输出请求"}
  if(previous==null)previous=ReceiverDspState.settings
  ReceiverDspState.settings=ReceiverDspState.Settings(enabled=false)
  selected=id
  return status()
 }
 fun clear(){if(Build.VERSION.SDK_INT>=34)devices().filter{it.id==selected}.forEach{manager.clearPreferredMixerAttributes(attributes,it)};previous?.let{ReceiverDspState.settings=it};selected=null;previous=null}
}
