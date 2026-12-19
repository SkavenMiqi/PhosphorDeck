package com.lostf1sh.pixelplayeross

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*
import kotlin.random.Random

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class ReceiverNoiseReductionTest{
 private fun process(signal:DoubleArray,enabled:Boolean,factor:Int):DoubleArray{
  ReceiverNoiseState.settings=ReceiverNoiseState.Settings(enabled,factor,.5)
  val processor=ReceiverUpsampler();val format=processor.configure(AudioFormat(44100,1,C.ENCODING_PCM_16BIT));processor.flush()
  assertEquals(44100,format.sampleRate)
  val result=ArrayList<Double>()
  fun collect(){val out=processor.output.order(ByteOrder.nativeOrder());while(out.remaining()>=2)result.add(out.short/32768.0)}
  for(start in signal.indices step 257){val end=min(start+257,signal.size);val input=ByteBuffer.allocateDirect((end-start)*2).order(ByteOrder.nativeOrder());for(i in start until end)input.putShort((signal[i]*32768).toInt().toShort());input.flip();processor.queueInput(input);collect()}
  processor.queueEndOfStream();collect();assertEquals(signal.size,result.size);assertTrue(processor.isEnded)
  return result.toDoubleArray()
 }
 private fun rms(signal:DoubleArray)=sqrt(signal.sumOf{it*it}/signal.size)
 @Test fun `noise attenuation preserves duration rate and audible tone`() {
  val random=Random(77);val noise=DoubleArray(22050){random.nextDouble(-.001,.001)}
  for(factor in listOf(2,4)){
   val filtered=process(noise,true,factor)
   assertTrue(rms(filtered.copyOfRange(2048,filtered.size))<rms(noise)*.85)
   val tone=DoubleArray(22050){.12*sin(2*PI*1000*it/44100)}
   val output=process(tone,true,factor)
   assertEquals(rms(tone),rms(output.copyOfRange(2048,output.size)),.004)
   assertTrue(output.all{it.isFinite()&&abs(it)<.2})
  }
 }
 @Test fun `disabled pipeline is sample exact`() {
  val source=DoubleArray(3500){((it*17)%2000-1000)/32768.0}
  assertArrayEquals(source,process(source,false,2),0.0)
 }
 @Test fun `short streams drain without losing samples`() {
  for(length in listOf(1,31,511,512,513,1025))assertEquals(length,process(DoubleArray(length){.01},true,2).size)
 }
}
