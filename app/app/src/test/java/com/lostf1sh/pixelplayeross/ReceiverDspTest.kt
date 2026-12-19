package com.lostf1sh.pixelplayeross

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class ReceiverDspTest {
    private fun rms(gains:DoubleArray,enabled:Boolean=true,preamp:Double=0.0):Double{
        ReceiverDspState.settings=ReceiverDspState.Settings(gains,preamp,enabled)
        val core=ReceiverEqCore(48000,2);var sum=0.0
        for(i in 0 until 48000){val input=.1*sin(2*PI*1000*i/48000);val value=core.process(input,0);core.process(0.0,1);if(i>=24000)sum+=value*value}
        return sqrt(sum/24000)
    }
    @Test fun `EQ boost changes PCM and bypass restores signal`() {
        val flat=rms(DoubleArray(10));val boosted=DoubleArray(10).also{it[4]=6.0}
        assertTrue(rms(boosted)>flat*1.8)
        assertEquals(flat,rms(boosted,false),1e-7)
        assertEquals(flat*.501187,rms(DoubleArray(10),preamp=-6.0),1e-6)
    }
    @Test fun `processor derives spectrum from PCM and keeps channels isolated`() {
        ReceiverDspState.settings=ReceiverDspState.Settings();ReceiverDspState.clipped=false
        val processor=ReceiverAudioProcessor();processor.configure(AudioFormat(48000,2,C.ENCODING_PCM_16BIT));processor.flush()
        val input=ByteBuffer.allocateDirect(4096*4).order(ByteOrder.nativeOrder())
        repeat(4096){i->input.putShort((sin(2*PI*1000*i/48000)*10000).toInt().toShort());input.putShort(0)};input.flip()
        processor.queueInput(input);val output=processor.output.order(ByteOrder.nativeOrder())
        assertEquals(4096*4,output.remaining())
        repeat(4096){output.short;assertEquals(0,output.short.toInt())}
        val bands=ReceiverDspState.spectrum
        assertTrue(bands.max()>.4)
        val peak=bands.indices.maxBy{bands[it]};val frequency=63.0*(16000.0/63).pow(peak/23.0)
        assertTrue(frequency in 700.0..1300.0)
        processor.flush();assertTrue(ReceiverDspState.spectrum.all{it==0.0})
    }
}
