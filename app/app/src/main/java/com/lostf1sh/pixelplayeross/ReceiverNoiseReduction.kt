package com.lostf1sh.pixelplayeross

import kotlin.math.*

object ReceiverNoiseState {
    data class Settings(val enabled:Boolean=false,val factor:Int=2,val strength:Double=.5)
    @Volatile var settings=Settings()
    @Volatile var inputRate=0
    @Volatile var processingRate=0
    @Volatile var outputRate=0
}

/** Radix-2 transform, reusable storage and no dependencies in the audio callback. */
class ReceiverFft(private val size:Int){
    fun transform(real:DoubleArray,imag:DoubleArray,inverse:Boolean=false){
        var j=0
        for(i in 1 until size){var bit=size shr 1;while(j and bit!=0){j=j xor bit;bit=bit shr 1};j=j xor bit
            if(i<j){val r=real[i];real[i]=real[j];real[j]=r;val im=imag[i];imag[i]=imag[j];imag[j]=im}}
        var length=2
        while(length<=size){
            val angle=(if(inverse)2 else -2)*PI/length;val wr=cos(angle);val wi=sin(angle)
            var offset=0
            while(offset<size){var ur=1.0;var ui=0.0
                for(k in 0 until length/2){val a=offset+k;val b=a+length/2
                    val vr=real[b]*ur-imag[b]*ui;val vi=real[b]*ui+imag[b]*ur
                    real[b]=real[a]-vr;imag[b]=imag[a]-vi;real[a]+=vr;imag[a]+=vi
                    val next=ur*wr-ui*wi;ui=ur*wi+ui*wr;ur=next
                };offset+=length
            };length=length shl 1
        }
        if(inverse)for(i in 0 until size){real[i]/=size;imag[i]/=size}
    }
}

/** Linked stereo STFT attenuation. Noise estimates are bounded to avoid learning loud music as noise.
 * This suppresses low-level stationary noise; it is not source separation or restoration. */
class ReceiverSpectralDenoiser(private val factor:Int,private val channels:Int,private val strength:Double){
    private val size=1024*factor // factor is 2 or 4; about 23ms at 44.1kHz source
    private val hop=size/2
    private val fft=ReceiverFft(size)
    private val window=DoubleArray(size){sqrt(.5-.5*cos(2*PI*it/size))}
    private val input=Array(channels){DoubleArray(size)}
    private val overlap=Array(channels){DoubleArray(hop)}
    private val real=Array(channels){DoubleArray(size)}
    private val imag=Array(channels){DoubleArray(size)}
    private val minimum=DoubleArray(size/2+1){Double.POSITIVE_INFINITY}
    private val gains=DoubleArray(size/2+1){1.0}
    private val outputFrame=DoubleArray(channels)
    private var position=hop // initial half-window of zeros
    private var warmup=true
    fun push(frame:DoubleArray,emit:(DoubleArray)->Unit){
        for(ch in 0 until channels)input[ch][position]=frame[ch]
        position++
        if(position<size)return
        for(ch in 0 until channels){
            for(i in 0 until size){real[ch][i]=input[ch][i]*window[i];imag[ch][i]=0.0}
            fft.transform(real[ch],imag[ch])
        }
        for(bin in 0..size/2){
            var power=0.0
            for(ch in 0 until channels)power+=(real[ch][bin]*real[ch][bin]+imag[ch][bin]*imag[ch][bin])/channels
            minimum[bin]=min(power,minimum[bin]*1.015)
            // FFT white-noise power scales with N; use source-equivalent floor after interpolation.
            val base=.0006.pow(2)*size*factor
            val ceiling=.0025.pow(2)*size*factor
            val noise=max(base,min(ceiling,minimum[bin]*1.3))
            val subtraction=(.6+strength*2.4)*noise/max(1e-20,power)
            val floor=10.0.pow(-(3+strength*15)/20)
            val target=max(floor,sqrt(max(0.0,1-subtraction)))
            gains[bin]+=(target-gains[bin])*(if(target>gains[bin]).8 else .35)
            for(ch in 0 until channels){
                real[ch][bin]*=gains[bin];imag[ch][bin]*=gains[bin]
                if(bin>0&&bin<size/2){real[ch][size-bin]*=gains[bin];imag[ch][size-bin]*=gains[bin]}
            }
        }
        for(ch in 0 until channels)fft.transform(real[ch],imag[ch],true)
        for(i in 0 until hop){
            for(ch in 0 until channels)outputFrame[ch]=real[ch][i]*window[i]+overlap[ch][i]
            if(!warmup)emit(outputFrame)
        }
        warmup=false
        for(ch in 0 until channels){
            for(i in 0 until hop)overlap[ch][i]=real[ch][hop+i]*window[hop+i]
            input[ch].copyInto(input[ch],0,hop,size)
        }
        position=hop
    }
}

/** Anti-alias FIR then integer decimation, state retained between frames. */
class ReceiverDecimator(private val factor:Int,channels:Int){
    private val taps=64*factor+1
    private val coefficients=DoubleArray(taps){i->
        val x=i-(taps-1)/2.0;val cutoff=.47/factor
        val sinc=if(x==0.0)2*cutoff else sin(2*PI*cutoff*x)/(PI*x)
        sinc*(.42-.5*cos(2*PI*i/(taps-1))+.08*cos(4*PI*i/(taps-1)))
    }.let{raw->val sum=raw.sum();DoubleArray(taps){raw[it]/sum}}
    private val history=Array(channels){DoubleArray(taps)}
    private val output=DoubleArray(channels)
    private var cursor=0;private var count=0
    fun push(frame:DoubleArray,emit:(DoubleArray)->Unit){
        for(ch in frame.indices)history[ch][cursor]=frame[ch]
        if(++count%factor==0){
            for(ch in frame.indices){var value=0.0;for(tap in 0 until taps)value+=history[ch][(cursor-tap+taps)%taps]*coefficients[tap];output[ch]=value}
            emit(output)
        }
        cursor=(cursor+1)%taps
    }
}

class ReceiverNoisePipeline(factor:Int,private val channels:Int,strength:Double){
    private val up=ReceiverSincInterpolator(factor,channels)
    private val denoise=ReceiverSpectralDenoiser(factor,channels,strength)
    private val down=ReceiverDecimator(factor,channels)
    private val oversampled=DoubleArray(channels)
    private var channelIndex=0
    fun push(frame:DoubleArray,emit:(DoubleArray)->Unit){
        up.push(frame){value->oversampled[channelIndex++]=value
            if(channelIndex==channels){channelIndex=0;denoise.push(oversampled){processed->down.push(processed,emit)}}}
    }
}
