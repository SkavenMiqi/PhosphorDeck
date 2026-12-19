package com.lostf1sh.pixelplayeross

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

/** Integer polyphase Blackman-windowed sinc interpolation used internally by noise reduction. */
class ReceiverSincInterpolator(val factor:Int,channels:Int){
    private val taps=64
    private val history=Array(channels){DoubleArray(taps)}
    private var cursor=0
    private val phases=Array(factor){phase->
        val fraction=phase.toDouble()/factor
        val raw=DoubleArray(taps){tap->val x=tap-(taps-1)/2.0+fraction
            (if(abs(x)<1e-10)1.0 else sin(PI*x)/(PI*x))*(.42-.5*cos(2*PI*tap/(taps-1))+.08*cos(4*PI*tap/(taps-1)))}
        val sum=raw.sum();DoubleArray(taps){raw[it]/sum}
    }
    fun push(frame:DoubleArray,output:(Double)->Unit){
        frame.indices.forEach{history[it][cursor]=frame[it]}
        for(phase in 0 until factor)for(channel in frame.indices){var value=0.0;for(tap in 0 until taps)value+=history[channel][(cursor-tap+taps)%taps]*phases[phase][tap];output(value)}
        cursor=(cursor+1)%taps
    }
}

/** EQ -> internal oversampling -> spectral attenuation -> anti-alias FIR -> original rate.
 * Bounded streaming buffers; half-window lookahead and FIR delay, drained at end of stream. */
@androidx.annotation.OptIn(UnstableApi::class)
class ReceiverUpsampler:AudioProcessor{
    private var format=AudioFormat.NOT_SET
    private var output=AudioProcessor.EMPTY_BUFFER
    private var ended=false
    private var settings=ReceiverNoiseState.Settings()
    private var pipeline:ReceiverNoisePipeline?=null
    private var frame=DoubleArray(0)
    private var inputFrames=0L
    private var outputFrames=0L
    private var rawFrames=0L
    private val delayFrames=64 // combined interpolation/decimation FIR group delay
    override fun configure(inputAudioFormat:AudioFormat):AudioFormat{
        if(inputAudioFormat.encoding!=C.ENCODING_PCM_16BIT)throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        format=inputAudioFormat;settings=ReceiverNoiseState.settings
        ReceiverNoiseState.inputRate=format.sampleRate
        ReceiverNoiseState.processingRate=format.sampleRate*(if(settings.enabled)settings.factor else 1)
        ReceiverNoiseState.outputRate=format.sampleRate
        frame=DoubleArray(format.channelCount)
        rebuild();return inputAudioFormat
    }
    private fun rebuild(){pipeline=if(settings.enabled)ReceiverNoisePipeline(settings.factor,format.channelCount,settings.strength)else null;inputFrames=0;outputFrames=0;rawFrames=0}
    override fun isActive()=format!=AudioFormat.NOT_SET
    private fun writeFrame(values:DoubleArray,buffer:ByteBuffer){
        if(rawFrames++<delayFrames)return
        if(outputFrames>=inputFrames)return
        for(value in values)buffer.putShort((value.coerceIn(-1.0,.999969)*32768).roundToInt().toShort())
        outputFrames++
    }
    override fun queueInput(input:ByteBuffer){
        if(pipeline==null){val buffer=ByteBuffer.allocateDirect(input.remaining()).order(ByteOrder.nativeOrder());buffer.put(input).flip();output=buffer;return}
        val bytesPerFrame=format.channelCount*2
        val frames=input.remaining()/bytesPerFrame
        val buffer=ByteBuffer.allocateDirect((frames+1024)*bytesPerFrame).order(ByteOrder.nativeOrder())
        input.order(ByteOrder.nativeOrder());inputFrames+=frames
        repeat(frames){for(ch in frame.indices)frame[ch]=input.short/32768.0;pipeline!!.push(frame){writeFrame(it,buffer)}}
        buffer.flip();output=buffer
    }
    override fun queueEndOfStream(){
        ended=true
        if(pipeline==null)return
        val remaining=(inputFrames-outputFrames).toInt()
        val buffer=ByteBuffer.allocateDirect(remaining*format.channelCount*2).order(ByteOrder.nativeOrder())
        frame.fill(0.0)
        repeat(remaining+2048){if(outputFrames<inputFrames)pipeline!!.push(frame){writeFrame(it,buffer)}}
        buffer.flip();output=buffer
    }
    override fun getOutput():ByteBuffer{val result=output;output=AudioProcessor.EMPTY_BUFFER;return result}
    override fun isEnded()=ended&&!output.hasRemaining()
    override fun flush(){output=AudioProcessor.EMPTY_BUFFER;ended=false;if(format!=AudioFormat.NOT_SET)rebuild()}
    override fun reset(){flush();format=AudioFormat.NOT_SET;pipeline=null}
}
