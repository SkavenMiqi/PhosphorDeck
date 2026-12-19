package com.lostf1sh.pixelplayeross

import android.content.Context
import android.media.AudioAttributes
import android.media.SoundPool
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*
import kotlin.random.Random

/** SoundPool uses sonification attributes, not the music MediaSession. */
class ReceiverMechanicalSound(context:Context){
 private val pool=SoundPool.Builder().setMaxStreams(3).setAudioAttributes(AudioAttributes.Builder()
  .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build()
 private val ids=mutableMapOf<String,Int>()
 private val ready=java.util.concurrent.ConcurrentHashMap.newKeySet<Int>()
 init{
  pool.setOnLoadCompleteListener{_,id,status->if(status==0)ready.add(id)}
  listOf("down","up","dial").forEach{kind->
   val rate=48000;val duration=when(kind){"down"->.023;"up"->.016;else->.012};val frames=(rate*duration).toInt()
   val frequency=when(kind){"down"->950;"up"->1500;else->2100}
   val bytes=ByteBuffer.allocate(44+frames*2).order(ByteOrder.LITTLE_ENDIAN)
   bytes.put("RIFF".toByteArray());bytes.putInt(36+frames*2);bytes.put("WAVEfmt ".toByteArray());bytes.putInt(16)
   bytes.putShort(1);bytes.putShort(1);bytes.putInt(rate);bytes.putInt(rate*2);bytes.putShort(2);bytes.putShort(16)
   bytes.put("data".toByteArray());bytes.putInt(frames*2)
   val random=Random(71)
   repeat(frames){i->val t=i.toDouble()/rate;val value=(.6*sin(2*PI*frequency*t)+.4*random.nextDouble(-1.0,1.0))*exp(-t/(duration/6))*.12;bytes.putShort((value*32767).toInt().toShort())}
   val file=File(context.cacheDir,"mechanical-$kind.wav");file.writeBytes(bytes.array());ids[kind]=pool.load(file.path,1)
  }
 }
 fun play(kind:String){val id=ids[kind]?:return;if(id in ready)pool.play(id,1f,1f,1,0,1f)}
 fun release(){pool.release()}
}
