package com.lostf1sh.pixelplayeross

import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.AudioProcessor.AudioFormat
import androidx.media3.common.util.UnstableApi
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*

/** App-owned PCM processing; does not depend on a device's five-band Equalizer effect. */
object ReceiverDspState {
    data class Settings(val gains: DoubleArray = DoubleArray(10), val preamp: Double = 0.0, val enabled: Boolean = true, val bbeLevel: Int = 0)
    @Volatile var settings = Settings()
    @Volatile var spectrum = DoubleArray(24)
    @Volatile var sampleRate = 0
    @Volatile var clipped = false
    val frequencies = doubleArrayOf(60.0,170.0,310.0,600.0,1000.0,3000.0,6000.0,12000.0,14000.0,16000.0)
    val bbeFrequencies = doubleArrayOf(80.0, 4500.0, 10000.0)
    val bbeCurves = arrayOf(
        doubleArrayOf(0.0, 0.0, 0.0, 0.0),
        doubleArrayOf(1.2, 1.0, 1.2, -1.2),
        doubleArrayOf(2.2, 2.0, 2.4, -2.4),
        doubleArrayOf(3.2, 3.0, 3.5, -3.5)
    )
}

class ReceiverEqCore(private val rate: Int, channels: Int) {
    private var applied: ReceiverDspState.Settings? = null
    private val coefficients = Array(13) { doubleArrayOf(1.0,0.0,0.0,0.0,0.0) }
    private val history = Array(channels) { Array(13) { DoubleArray(2) } }
    private var gain = 1.0
    private var targetGain = 1.0
    private fun peakingCoeffs(frequency: Double, db: Double, q: Double = 1.0): DoubleArray {
        val safeDb = if (frequency < rate * .48) db else 0.0
        val a = 10.0.pow(safeDb / 40.0)
        val w = 2 * PI * frequency.coerceAtMost(rate * .48) / rate
        val alpha = sin(w) / (2.0 * q)
        val a0 = 1.0 + alpha / a
        return doubleArrayOf((1 + alpha * a) / a0, -2 * cos(w) / a0, (1 - alpha * a) / a0, -2 * cos(w) / a0, (1 - alpha / a) / a0)
    }
    fun process(input: Double, channel: Int): Double {
        val settings = ReceiverDspState.settings
        if (applied !== settings) {
            for (band in 0..9) {
                val db = if (settings.enabled) settings.gains[band] else 0.0
                coefficients[band] = peakingCoeffs(ReceiverDspState.frequencies[band], db, 1.0)
            }
            val bbe = ReceiverDspState.bbeCurves[settings.bbeLevel.coerceIn(0, 3)]
            for (i in 0..2) {
                coefficients[10 + i] = peakingCoeffs(ReceiverDspState.bbeFrequencies[i], bbe[i], if (i == 0) 0.75 else 0.9)
            }
            // Parameter updates clear residual states; preamp + BBE trim is smoothed below.
            history.forEach { bands -> bands.forEach { it.fill(0.0) } }
            val eqPreamp = if (settings.enabled) settings.preamp else 0.0
            targetGain = 10.0.pow((eqPreamp + bbe[3]) / 20.0)
            applied = settings
        }
        if(channel==0) gain += (targetGain-gain)*.002
        var sample = input * gain
        for (band in 0..12) {
            val c=coefficients[band];val h=history[channel][band]
            val output=c[0]*sample+h[0]
            h[0]=c[1]*sample-c[3]*output+h[1];h[1]=c[2]*sample-c[4]*output
            sample=output
        }
        return sample
    }
}

@androidx.annotation.OptIn(UnstableApi::class)
class ReceiverAudioProcessor : AudioProcessor {
    private var format=AudioFormat.NOT_SET
    private var output=AudioProcessor.EMPTY_BUFFER
    private var storage=AudioProcessor.EMPTY_BUFFER
    private var ended=false
    private var eq:ReceiverEqCore?=null
    private val samples=DoubleArray(1024)
    private val window=DoubleArray(1024){.5-.5*cos(2*PI*it/1023)}
    private var sampleCount=0
    private var windows=0
    override fun configure(inputAudioFormat:AudioFormat):AudioFormat {
        if(inputAudioFormat.encoding!=C.ENCODING_PCM_16BIT)throw AudioProcessor.UnhandledAudioFormatException(inputAudioFormat)
        format=inputAudioFormat;eq=ReceiverEqCore(format.sampleRate,format.channelCount)
        ReceiverDspState.sampleRate=format.sampleRate;return format
    }
    override fun isActive()=format!=AudioFormat.NOT_SET
    override fun queueInput(input:ByteBuffer){
        val bytes=input.remaining();if(storage.capacity()<bytes)storage=ByteBuffer.allocateDirect(bytes).order(ByteOrder.nativeOrder())
        storage.clear();input.order(ByteOrder.nativeOrder());val core=eq?:return
        while(input.remaining()>=format.channelCount*2){
            var mono=0.0
            for(channel in 0 until format.channelCount){
                val value=core.process(input.short/32768.0,channel)
                if(abs(value)>1)ReceiverDspState.clipped=true
                val limited=value.coerceIn(-1.0,.999969);storage.putShort((limited*32768).roundToInt().toShort());mono+=limited
            }
            samples[sampleCount++]=mono/format.channelCount
            if(sampleCount==samples.size){if(windows++%2==0)analyse();sampleCount=0}
        }
        storage.flip();output=storage
    }
    private fun analyse(){
        // Windowed Goertzel bank, logarithmic bands, post-EQ actual PCM.
        val result=DoubleArray(24)
        for(band in result.indices){
            val frequency=63.0*(16000.0/63).pow(band/23.0)
            if(frequency>=format.sampleRate*.49)continue
            // Cover each logarithmic band's width, not just its centre frequency.
            // Centre-only Goertzel misses tones between widely spaced high bands.
            val low=frequency/(16000.0/63).pow(.5/23)
            val high=min(format.sampleRate*.49,frequency*(16000.0/63).pow(.5/23))
            val first=floor(low*samples.size/format.sampleRate).toInt().coerceAtLeast(1)
            val last=ceil(high*samples.size/format.sampleRate).toInt().coerceAtLeast(first)
            var magnitude=0.0
            for(bin in first..last){
                val coefficient=2*cos(2*PI*bin/samples.size);var a=0.0;var b=0.0
                for(i in samples.indices){val value=samples[i]*window[i]+coefficient*a-b;b=a;a=value}
                magnitude=max(magnitude,sqrt(max(0.0,a*a+b*b-coefficient*a*b))*4/samples.size)
            }
            result[band]=((20*log10(max(1e-7,magnitude))+72)/72).coerceIn(0.0,1.0)
        }
        ReceiverDspState.spectrum=result
    }
    override fun queueEndOfStream(){ended=true}
    override fun getOutput():ByteBuffer {val value=output;output=AudioProcessor.EMPTY_BUFFER;return value}
    override fun isEnded()=ended&&!output.hasRemaining()
    override fun flush(){output=AudioProcessor.EMPTY_BUFFER;ended=false;sampleCount=0;ReceiverDspState.spectrum=DoubleArray(24);if(format!=AudioFormat.NOT_SET)eq=ReceiverEqCore(format.sampleRate,format.channelCount)}
    override fun reset(){flush();format=AudioFormat.NOT_SET;eq=null;storage=AudioProcessor.EMPTY_BUFFER;ReceiverDspState.sampleRate=0}
}
