package com.lostf1sh.pixelplayeross

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.ContentUris
import android.content.ComponentName
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.speech.RecognizerIntent
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.*
import android.net.Uri
import android.graphics.Bitmap
import android.util.Size
import java.io.ByteArrayOutputStream
import org.json.JSONArray
import org.json.JSONObject

/** Phone test shell for the current receiver UI. Android owns media permissions. */
class ReceiverActivity : Activity() {
    private lateinit var web: WebView
    private var picker: ValueCallback<Array<Uri>>? = null
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var playbackError: String? = null
    private lateinit var receiverAI: ReceiverAI
    private lateinit var receiverCloud: ReceiverCloud
    private lateinit var usbOutput: ReceiverUsbOutput
    private lateinit var mechanicalSound: ReceiverMechanicalSound
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        receiverAI=ReceiverAI(this)
        receiverCloud=ReceiverCloud.getInstance(applicationContext)
        usbOutput=ReceiverUsbOutput(this)
        mechanicalSound=ReceiverMechanicalSound(this)
        controllerFuture = MediaController.Builder(this,
            SessionToken(this, ComponentName(this, ReceiverPlaybackService::class.java))).buildAsync().also { future ->
            future.addListener({
                try {
                    controller = future.get()
                    controller?.addListener(object : Player.Listener {
                        override fun onPlayerError(error: androidx.media3.common.PlaybackException) { playbackError = error.message }
                    })
                } catch (error: Exception) { playbackError = error.message }
            }, java.util.concurrent.Executor { mainHandler.post(it) })
        }
        window.statusBarColor = android.graphics.Color.rgb(12,20,27)
        window.navigationBarColor = android.graphics.Color.rgb(12,20,27)
        web = WebView(this)
        web.setBackgroundColor(android.graphics.Color.BLACK)
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        web.settings.allowFileAccess = false
        web.addJavascriptInterface(MediaBridge(), "AndroidMedia")
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val uri = request.url
                if (uri.host != "receiver.local") return WebResourceResponse("text/plain", "UTF-8", 403, "Forbidden", emptyMap(), "Blocked".byteInputStream())
                return try {
                    if (uri.path?.startsWith("/cover/") == true) {
                        val media = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, uri.lastPathSegment!!.toLong())
                        val image = contentResolver.loadThumbnail(media, Size(320, 320), null)
                        val out = ByteArrayOutputStream()
                        try { image.compress(Bitmap.CompressFormat.JPEG, 85, out) } finally { image.recycle() }
                        WebResourceResponse("image/jpeg", null, out.toByteArray().inputStream())
                    } else if (uri.path == "/cloud-cover") {
                        val coverId = uri.getQueryParameter("id") ?: ""
                        val ext = uri.getQueryParameter("ext") ?: ".jpg"
                        val pair = receiverCloud.loadCover(coverId, ext)
                        if (pair != null) WebResourceResponse(pair.first, null, pair.second.inputStream())
                        else WebResourceResponse("text/plain", "UTF-8", 404, "Not found", emptyMap(), "Not found".byteInputStream())
                    } else if (uri.path?.startsWith("/media/") == true) {
                        val media = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, uri.lastPathSegment!!.toLong())
                        WebResourceResponse(contentResolver.getType(media) ?: "audio/mpeg", null, contentResolver.openInputStream(media))
                    } else {
                        val file = uri.path!!.removePrefix("/").ifBlank { "index.html" }
                        val mime = when(file.substringAfterLast('.')) { "js" -> "application/javascript"; "css" -> "text/css"; "svg" -> "image/svg+xml"; else -> "text/html" }
                        WebResourceResponse(mime, "UTF-8", assets.open("receiver/$file"))
                    }
                } catch (_: Exception) { WebResourceResponse("text/plain", "UTF-8", 404, "Not found", emptyMap(), "Not found".byteInputStream()) }
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = request.url.host != "receiver.local"
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                picker?.onReceiveValue(null); picker = callback
                val audio = params.acceptTypes.any { it.startsWith("audio/") }
                startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    type = if (audio) "audio/*" else "*/*"
                    if (!audio) putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("text/*", "application/json"))
                    addCategory(Intent.CATEGORY_OPENABLE); putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true)
                }, if (audio) 10 else 12)
                return true
            }
        }
        setContentView(web)
        applyImmersiveLandscape()
        web.loadUrl("https://receiver.local/index.html")
        val permissions = mutableListOf(if(Build.VERSION.SDK_INT >= 33) Manifest.permission.READ_MEDIA_AUDIO else Manifest.permission.READ_EXTERNAL_STORAGE)
        if(Build.VERSION.SDK_INT >= 33) permissions.add(Manifest.permission.POST_NOTIFICATIONS)
        requestPermissions(permissions.toTypedArray(), 11)
    }
    private fun applyImmersiveLandscape() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let { controller ->
                controller.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
                controller.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        }
    }
    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) applyImmersiveLandscape()
    }
    private fun sendVoiceResult(text: String, error: String = "") {
        if (isFinishing || isDestroyed) return
        val detail = JSONObject().put("text", text).put("error", error)
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('receiver-voice',{detail:$detail}))", null)
    }
    @Deprecated("Activity result compatibility")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode,resultCode,data)
        if (requestCode == 13) {
            val words = data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull().orEmpty()
            if (resultCode == RESULT_OK && words.isNotBlank()) sendVoiceResult(words)
            else sendVoiceResult("", "未收到语音，请重试或输入文字。")
            return
        }
        if(requestCode==12){
            val files = if(resultCode==RESULT_OK) data?.clipData?.let { clip -> Array(clip.itemCount){clip.getItemAt(it).uri} } ?: data?.data?.let { arrayOf(it) } else null
            picker?.onReceiveValue(files);picker=null
        }
        if(requestCode==10){
            val uris = if(resultCode==RESULT_OK) data?.clipData?.let { clip -> Array(clip.itemCount){clip.getItemAt(it).uri} } ?: data?.data?.let { arrayOf(it) } else null
            uris?.forEach { uri ->
                try { contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION) } catch (_: Exception) {}
            }
            if (uris != null) {
                val imported = JSONArray()
                uris.forEach { uri ->
                    var title = "导入音频"
                    contentResolver.query(uri, arrayOf(android.provider.OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor -> if(cursor.moveToFirst()) title = cursor.getString(0) }
                    imported.put(JSONObject().put("path",uri.toString()).put("uri",uri.toString()).put("url",uri.toString())
                        .put("title",title).put("artist","未知艺术家").put("albumArtist","未知艺术家").put("album","导入音频").put("duration",0).put("disc",1).put("track",0))
                }
                web.evaluateJavascript("window.receiveAndroidImports && window.receiveAndroidImports($imported)", null)
            }
            picker?.onReceiveValue(null); picker=null
        }
    }
    inner class MediaBridge {
        @JavascriptInterface fun startVoice() {
            mainHandler.post {
                if (isFinishing || isDestroyed) return@post
                try {
                    val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                        .putExtra(RecognizerIntent.EXTRA_LANGUAGE, "zh-CN")
                        .putExtra(RecognizerIntent.EXTRA_PROMPT, "说出播放器指令，识别后可编辑")
                    startActivityForResult(intent, 13)
                } catch (_: android.content.ActivityNotFoundException) {
                    sendVoiceResult("", "系统没有可用的语音识别服务，请输入文字。")
                } catch (_: SecurityException) {
                    sendVoiceResult("", "无法使用系统语音识别，请检查权限。")
                }
            }
        }
        @JavascriptInterface fun setSleep(milliseconds:Double):String=onPlayer {
            require(milliseconds.isFinite() && milliseconds in 0.0..14400000.0){"无效睡眠定时"}
            val delay=milliseconds.toLong()
            ReceiverPlaybackService.sleepUntil=if(delay>0)System.currentTimeMillis()+delay else 0L
            ReceiverPlaybackService.sleepDeadline=if(delay>0)android.os.SystemClock.elapsedRealtime()+delay else 0L
            JSONObject().put("sleepUntil",ReceiverPlaybackService.sleepUntil)
        }
        @JavascriptInterface fun setSegmentLoop(a:Double,b:Double):String=onPlayer { player ->
            require(a.isFinite()&&b.isFinite())
            if(a<0){ReceiverPlaybackService.loopA=-1;ReceiverPlaybackService.loopB=-1}
            else {
                require(b-a>=.5&&player.currentMediaItem!=null){"请播放音乐并设置至少半秒的循环区间"}
                require(player.duration>0&&b*1000<=player.duration){"循环终点超出歌曲时长"}
                ReceiverPlaybackService.loopMediaId=player.currentMediaItem!!.mediaId
                ReceiverPlaybackService.loopA=(a*1000).toLong();ReceiverPlaybackService.loopB=(b*1000).toLong()
            }
            JSONObject().put("ok",true)
        }
        @JavascriptInterface fun mechanicalSound(kind:String){mainHandler.post{mechanicalSound.play(kind)}}
        @JavascriptInterface fun setNoiseReduction(enabled:Boolean,factor:Int,strength:Double):String=onPlayer { player ->
            require(factor in listOf(2,4)){"仅支持 2×、4× 过采样"}
            require(strength.isFinite()&&strength in 0.0..1.0){"无效降噪强度"}
            check(!usbOutput.isRequested()){ "USB bit-perfect 偏好开启时不能升频，请先在 OUT 关闭" }
            val position=player.currentPosition;val resume=player.playWhenReady
            ReceiverNoiseState.settings=ReceiverNoiseState.Settings(enabled,factor,strength)
            player.stop();player.seekTo(position);player.prepare();player.playWhenReady=resume
            JSONObject().put("ok",true).put("enabled",enabled).put("factor",factor)
        }
        @JavascriptInterface fun usbStatus():String=try{usbOutput.status().toString()}catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun usbConfigure(id:Int,profile:Int,enabled:Boolean):String=try{
            val result=usbOutput.configure(id,profile,enabled)
            mainHandler.post{controller?.let{it.pause();it.volume=1f;it.stop();it.prepare()}}
            result.put("note","输出偏好已设置，播放器暂停并重建输出；请点击播放。请求成功不等于已验证位完美。 ").toString()
        }catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun aiConfig():String = try{receiverAI.config().toString()}catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun aiSave(json:String):String = try{receiverAI.save(JSONObject(json)).toString()}catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun aiStart(json:String):String = try{JSONObject().put("id",receiverAI.start(JSONObject(json))).toString()}catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun aiPoll(id:String):String = receiverAI.poll(id).toString()
        @JavascriptInterface fun aiCancel(id:String) = receiverAI.cancel(id)
        @JavascriptInterface fun cloudCall(reqId:String, action:String, payloadJson:String) {
            receiverCloud.dispatch(action, payloadJson) { resultJson ->
                mainHandler.post {
                    if (!isFinishing && !isDestroyed) {
                        web.evaluateJavascript(
                            "window.__onAndroidCloud && window.__onAndroidCloud(${JSONObject.quote(reqId)},${JSONObject.quote(resultJson)})",
                            null
                        )
                    }
                }
            }
        }
        @JavascriptInterface fun setEq(json:String):String = try{
            check(!usbOutput.isRequested()){ "USB bit-perfect 偏好开启时不允许 EQ，先在 OUT 关闭" }
            val input=JSONObject(json);val values=input.getJSONArray("gains");require(values.length()==10)
            val gains=DoubleArray(10){values.getDouble(it).also { value -> require(value.isFinite()&&value in -12.0..12.0) }}
            val preamp=input.getDouble("preamp");require(preamp.isFinite()&&preamp in -24.0..0.0)
            val bbeLevel=if(input.has("bbeLevel")) input.getInt("bbeLevel").coerceIn(0,3) else ReceiverDspState.settings.bbeLevel
            ReceiverDspState.settings=ReceiverDspState.Settings(gains,preamp,input.getBoolean("enabled"),bbeLevel);ReceiverDspState.clipped=false
            JSONObject().put("ok",true).toString()
        }catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun setBbe(level:Int):String = try{
            check(!usbOutput.isRequested()){ "USB bit-perfect 偏好开启时不允许 BBE，先在 OUT 关闭" }
            val cur=ReceiverDspState.settings
            ReceiverDspState.settings=cur.copy(bbeLevel=level.coerceIn(0,3));ReceiverDspState.clipped=false
            JSONObject().put("ok",true).put("level",level.coerceIn(0,3)).toString()
        }catch(error:Exception){JSONObject().put("error",error.message).toString()}
        @JavascriptInterface fun spectrum():String=JSONObject().put("bands",JSONArray(ReceiverDspState.spectrum.toList()))
            .put("sampleRate",ReceiverDspState.sampleRate).put("clipped",ReceiverDspState.clipped)
            .put("srcInput",ReceiverNoiseState.inputRate).put("processingRate",ReceiverNoiseState.processingRate)
            .put("srcOutput",ReceiverNoiseState.outputRate).put("noiseEnabled",ReceiverNoiseState.settings.enabled).toString()
        private fun onPlayer(action: (MediaController) -> JSONObject): String {
            val done=CountDownLatch(1); var result=JSONObject().put("error","原生播放器尚未连接")
            mainHandler.post { try { controller?.let { result=action(it) } } catch(error:Exception) { result=JSONObject().put("error",error.message) } finally { done.countDown() } }
            if(!done.await(3,TimeUnit.SECONDS)) return JSONObject().put("error","播放器响应超时").toString()
            return result.toString()
        }
        @JavascriptInterface fun status(): String = onPlayer { player ->
            val spec = JSONObject()
            for (group in player.currentTracks.groups) {
                if (group.type == androidx.media3.common.C.TRACK_TYPE_AUDIO && group.isSelected) {
                    for (i in 0 until group.length) {
                        if (group.isTrackSelected(i)) {
                            val fmt = group.getTrackFormat(i)
                            if (fmt.sampleRate > 0) spec.put("sampleRate", fmt.sampleRate)
                            if (fmt.channelCount > 0) spec.put("channels", fmt.channelCount)
                            if (fmt.bitrate > 0) spec.put("bitrate", fmt.bitrate)
                            val bits = when (fmt.pcmEncoding) {
                                androidx.media3.common.C.ENCODING_PCM_8BIT -> 8
                                androidx.media3.common.C.ENCODING_PCM_16BIT -> 16
                                androidx.media3.common.C.ENCODING_PCM_24BIT, androidx.media3.common.C.ENCODING_PCM_24BIT_BIG_ENDIAN -> 24
                                androidx.media3.common.C.ENCODING_PCM_32BIT, androidx.media3.common.C.ENCODING_PCM_32BIT_BIG_ENDIAN, androidx.media3.common.C.ENCODING_PCM_FLOAT -> 32
                                else -> 0
                            }
                            if (bits > 0) spec.put("bitsPerSample", bits)
                            val mime = fmt.sampleMimeType ?: fmt.codecs ?: ""
                            if (mime.isNotEmpty()) spec.put("codec", mime.substringAfter('/').uppercase())
                            break
                        }
                    }
                    break
                }
            }
            JSONObject().put("playing",player.isPlaying).put("position",player.currentPosition/1000.0)
                .put("duration",if(player.duration>0) player.duration/1000.0 else 0)
                .put("index",player.currentMediaItemIndex).put("mediaId",player.currentMediaItem?.mediaId ?: "")
                .put("ended",player.playbackState==Player.STATE_ENDED).put("shuffle",player.shuffleModeEnabled)
                .put("repeat",player.repeatMode==Player.REPEAT_MODE_ONE).put("error",playbackError ?: JSONObject.NULL)
                .put("sleepUntil",ReceiverPlaybackService.sleepUntil)
                .put("audioSpec",spec)
        }
        private fun queueItems(json: String): List<MediaItem> {
            val entries=JSONArray(json); require(entries.length() in 1..20000)
            return (0 until entries.length()).map { n ->
                val entry=entries.getJSONObject(n);val uri=Uri.parse(entry.getString("uri"))
                require(uri.scheme=="content" || receiverCloud.isProxyUri(uri)) { "只允许本地音频或网盘代理 URI" }
                val builder = MediaItem.Builder().setMediaId(entry.getString("path")).setUri(uri)
                    .setMediaMetadata(MediaMetadata.Builder().setTitle(entry.optString("title"))
                        .setArtist(entry.optString("artist")).setAlbumTitle(entry.optString("album")).build())
                val startSec = entry.optDouble("start", -1.0)
                val endSec = entry.optDouble("end", -1.0)
                if (startSec >= 0.0 && startSec.isFinite()) {
                    val clip = MediaItem.ClippingConfiguration.Builder().setStartPositionMs((startSec * 1000).toLong())
                    if (endSec > startSec && endSec.isFinite()) clip.setEndPositionMs((endSec * 1000).toLong())
                    builder.setClippingConfiguration(clip.build())
                }
                builder.build()
            }
        }
        @JavascriptInterface fun load(json: String, index: Int): String = loadQueue(json,index,0.0)
        @JavascriptInterface fun loadQueue(json: String, index: Int, seconds: Double): String = onPlayer { player ->
            val items=queueItems(json)
            require(index in items.indices && seconds.isFinite() && seconds>=0);playbackError=null
            player.setMediaItems(items,index,(seconds*1000).toLong());player.prepare();player.play();JSONObject().put("ok",true)
        }
        @JavascriptInterface fun queueIds(): String = onPlayer { player ->
            val ids=JSONArray()
            for (i in 0 until player.mediaItemCount) ids.put(player.getMediaItemAt(i).mediaId)
            JSONObject().put("ids",ids)
        }
        @JavascriptInterface fun editQueue(json: String): String = onPlayer { player ->
            val items=queueItems(json)
            val current=player.currentMediaItemIndex
            val index=items.indexOfFirst { it.mediaId==player.currentMediaItem?.mediaId }
            require(index>=0){"当前曲目已变化，请重试"}
            // Keep the playing MediaItem in place so editing the tail cannot restart the decoder.
            player.removeMediaItems(current+1,player.mediaItemCount)
            player.removeMediaItems(0,current)
            if(index>0)player.addMediaItems(0,items.take(index))
            if(index<items.lastIndex)player.addMediaItems(items.drop(index+1))
            JSONObject().put("ok",true)
        }
        @JavascriptInterface fun control(action: String, value: Double): String = onPlayer { player ->
            when(action){
                "play" -> {
                    if(player.playbackState==Player.STATE_ENDED)player.seekTo(0L)
                    player.play()
                }
                "pause" -> player.pause()
                "clear" -> { player.pause();player.clearMediaItems();playbackError=null }
                "seek" -> { require(value.isFinite());player.seekTo((value.coerceAtLeast(0.0)*1000).toLong()) }
                "volume" -> { require(value.isFinite());player.volume=value.coerceIn(0.0,1.0).toFloat() }
                "next", "previous" -> if(player.mediaItemCount>0){
                    val forward=action=="next"
                    val target=if(forward)player.nextMediaItemIndex else player.previousMediaItemIndex
                    player.seekTo(if(target>=0)target else if(forward)0 else player.mediaItemCount-1,0L)
                    player.play()
                }
                "shuffle" -> player.shuffleModeEnabled=value!=0.0
                "repeat" -> player.repeatMode=if(value!=0.0) Player.REPEAT_MODE_ONE else Player.REPEAT_MODE_OFF
                else -> throw IllegalArgumentException("未知播放命令")
            };JSONObject().put("ok",true)
        }
        @JavascriptInterface fun importAudio() { mainHandler.post {
            startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply { type="audio/*";addCategory(Intent.CATEGORY_OPENABLE);putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) },10)
        } }
        @JavascriptInterface fun scan(): String {
            val tracks=JSONArray()
            try {
                val columns=arrayOf("_id","title","artist","album","album_id","year","track","duration","date_modified","_size",
                    MediaStore.Audio.Media.ALBUM_ARTIST,MediaStore.Audio.Media.GENRE,MediaStore.Audio.Media.RELATIVE_PATH)
                contentResolver.query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,columns,"is_music != 0",null,"album ASC, track ASC")?.use { cursor ->
                    while(cursor.moveToNext()){
                        val id=cursor.getLong(0)
                        tracks.put(JSONObject().put("path","mediastore:$id").put("url","https://receiver.local/media/$id")
                            .put("uri",ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,id).toString())
                            .put("title",cursor.getString(1) ?: "未知曲目").put("artist",cursor.getString(2) ?: "未知艺术家")
                            .put("album",cursor.getString(3) ?: "未知专辑").put("albumArtist",cursor.getString(10) ?: cursor.getString(2) ?: "未知艺术家")
                            .put("genres",JSONArray().apply { cursor.getString(11)?.let { put(it) } })
                            .put("folder",cursor.getString(12)?.trimEnd('/') ?: "")
                            .put("albumId",cursor.getLong(4)).put("year",cursor.getInt(5)).put("track",cursor.getInt(6)%1000)
                            .put("disc",1).put("duration",cursor.getLong(7)/1000.0).put("mtime",cursor.getLong(8)).put("size",cursor.getLong(9)))
                    }
                }
                return JSONObject().put("tracks",tracks).put("roots",JSONArray().put("Android MediaStore / 已授权音频" )).toString()
            } catch(error:Exception) { return JSONObject().put("error",error.message).toString() }
        }
    }
    override fun onDestroy(){ picker?.onReceiveValue(null);mechanicalSound.release();receiverAI.close();controllerFuture?.let { MediaController.releaseFuture(it) };controller=null;web.destroy();super.onDestroy() }
}
