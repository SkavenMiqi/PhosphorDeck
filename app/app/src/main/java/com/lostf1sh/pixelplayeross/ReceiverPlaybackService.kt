package com.lostf1sh.pixelplayeross

import android.app.PendingIntent
import android.content.Intent
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/** Playback lives outside the WebView and continues while the screen is off. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
class ReceiverPlaybackService : MediaSessionService() {
    companion object {
        @Volatile var loopA = -1L
        @Volatile var loopB = -1L
        @Volatile var loopMediaId = ""
        @Volatile var sleepUntil = 0L
        @Volatile var sleepDeadline = 0L
    }
    private val handler = android.os.Handler(android.os.Looper.getMainLooper())
    private val loopTick = object : Runnable {
        override fun run() {
            session?.player?.let { player ->
                if(sleepDeadline>0 && android.os.SystemClock.elapsedRealtime()>=sleepDeadline) {
                    sleepUntil=0;sleepDeadline=0;player.pause()
                }
                if(loopA>=0 && loopB>loopA) {
                    if(player.currentMediaItem?.mediaId!=loopMediaId){loopA=-1;loopB=-1}
                    else if(player.playWhenReady && player.currentPosition>=loopB) player.seekTo(loopA)
                }
            }
            handler.postDelayed(this,40)
        }
    }
    private var session: MediaSession? = null
    override fun onCreate() {
        super.onCreate()
        val renderers=object:DefaultRenderersFactory(this){
            override fun buildAudioSink(context:android.content.Context,enableFloatOutput:Boolean,enableAudioOutputPlaybackParams:Boolean):AudioSink =
                DefaultAudioSink.Builder(context).setEnableFloatOutput(false)
                    .setAudioProcessorChain(DefaultAudioSink.DefaultAudioProcessorChain(ReceiverAudioProcessor(),ReceiverUpsampler())).build()
        }
        val player = ExoPlayer.Builder(this,renderers).build().apply {
            trackSelectionParameters=trackSelectionParameters.buildUpon().setAudioOffloadPreferences(
                androidx.media3.common.TrackSelectionParameters.AudioOffloadPreferences.Builder().setAudioOffloadMode(
                    androidx.media3.common.TrackSelectionParameters.AudioOffloadPreferences.AUDIO_OFFLOAD_MODE_DISABLED).build()).build()
            setAudioAttributes(AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC).build(), true)
            setWakeMode(C.WAKE_MODE_LOCAL)
            setHandleAudioBecomingNoisy(true)
        }
        val activity = PendingIntent.getActivity(this, 0, Intent(this, ReceiverActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        session = MediaSession.Builder(this, player).setSessionActivity(activity).build()
        handler.post(loopTick)
    }
    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session
    override fun onDestroy() {
        handler.removeCallbacks(loopTick);loopA=-1;loopB=-1;loopMediaId="";sleepUntil=0;sleepDeadline=0
        session?.let { it.player.release(); it.release() }; session = null
        super.onDestroy()
    }
}
