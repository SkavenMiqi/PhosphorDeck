package com.lostf1sh.pixelplayeross

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedReader
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.io.OutputStream
import java.io.RandomAccessFile
import java.net.InetAddress
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URLDecoder
import java.net.URLEncoder
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.text.Collator
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Baidu Netdisk + WebDAV/AList folder browser and local range-aware streaming/caching proxy.
 * Singleton scoped to applicationContext so background Media3 playback continues with screen off.
 */
class ReceiverCloud private constructor(private val appContext: Context) {

    companion object {
        private const val BAIDU_UA = "pan.baidu.com"
        private const val KEY_ALIAS = "black-titanium-cloud"
        private val AUDIO_EXTS = setOf(
            ".mp3", ".flac", ".wav", ".m4a", ".aac", ".ogg", ".opus",
            ".wma", ".ape", ".alac", ".aiff", ".aif", ".wv", ".dff", ".dsf"
        )
        private val COVER_EXTS = setOf(".jpg", ".jpeg", ".png", ".webp")
        private val COVER_PRIORITY = listOf("cover", "folder", "front", "album", "artwork", "folder_cover")
        private val MIME_BY_EXT = mapOf(
            ".mp3" to "audio/mpeg", ".flac" to "audio/flac", ".wav" to "audio/wav",
            ".m4a" to "audio/mp4", ".aac" to "audio/aac", ".ogg" to "audio/ogg",
            ".opus" to "audio/opus", ".wma" to "audio/x-ms-wma", ".ape" to "audio/x-ape",
            ".aiff" to "audio/aiff", ".aif" to "audio/aiff", ".wv" to "audio/wavpack",
            ".alac" to "audio/mp4", ".dff" to "audio/dsd", ".dsf" to "audio/dsd",
            ".jpg" to "image/jpeg", ".jpeg" to "image/jpeg", ".png" to "image/png", ".webp" to "image/webp"
        )

        @Volatile private var singleton: ReceiverCloud? = null
        fun getInstance(context: Context): ReceiverCloud =
            singleton ?: synchronized(this) {
                singleton ?: ReceiverCloud(context.applicationContext).also { singleton = it }
            }
    }

    private val prefs = appContext.getSharedPreferences("receiver-cloud", Context.MODE_PRIVATE)
    private val cacheDir = File(appContext.cacheDir, "cloud-audio").apply { mkdirs() }
    private val apiPool = Executors.newCachedThreadPool()
    private val streamPool = Executors.newCachedThreadPool()

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(30, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private val streamClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()

    private val proxyToken: String = ByteArray(16).also { SecureRandom().nextBytes(it) }
        .joinToString("") { "%02x".format(it) }

    @Volatile var proxyPort: Int = 0
        private set
    private var serverSocket: ServerSocket? = null

    private data class DlinkEntry(val url: String, val expiresAt: Long)
    private val dlinkCache = ConcurrentHashMap<String, DlinkEntry>()
    private val trackUrls = ConcurrentHashMap<String, String>()
    private val activeCaches = ConcurrentHashMap.newKeySet<String>()
    @Volatile private var lastTrackId: String = ""

    init {
        ensureProxyStarted()
    }

    private fun secretKey(): SecretKey? = try {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(KEY_ALIAS, null) as? SecretKey) ?: KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore"
        ).apply {
            init(
                KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build()
            )
        }.generateKey()
    } catch (_: Exception) { null }

    private fun putSecret(name: String, value: String) {
        val edit = prefs.edit()
        if (value.isEmpty()) {
            edit.remove("sec_$name").remove("iv_$name").remove("plain_$name").apply()
            return
        }
        val key = secretKey()
        if (key != null) {
            try {
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.ENCRYPT_MODE, key)
                val enc = Base64.encodeToString(cipher.doFinal(value.toByteArray(Charsets.UTF_8)), Base64.NO_WRAP)
                val iv = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
                edit.putString("sec_$name", enc).putString("iv_$name", iv).remove("plain_$name").apply()
                return
            } catch (_: Exception) {}
        }
        edit.putString("plain_$name", value).remove("sec_$name").remove("iv_$name").apply()
    }

    private fun getSecret(name: String): String {
        val enc = prefs.getString("sec_$name", null)
        val iv = prefs.getString("iv_$name", null)
        if (enc != null && iv != null) {
            val key = secretKey()
            if (key != null) {
                try {
                    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)))
                    return String(cipher.doFinal(Base64.decode(enc, Base64.NO_WRAP)), Charsets.UTF_8)
                } catch (_: Exception) {}
            }
        }
        return prefs.getString("plain_$name", "") ?: ""
    }

    private fun hasSecret(name: String): Boolean =
        prefs.contains("sec_$name") || !prefs.getString("plain_$name", "").isNullOrEmpty()

    private fun normalizeDir(dir: String?): String {
        var clean = (dir ?: "/").trim().replace('\\', '/')
        if (!clean.startsWith("/")) clean = "/$clean"
        clean = clean.replace(Regex("/+"), "/")
        if (clean.length > 1 && clean.endsWith("/")) clean = clean.dropLast(1)
        return clean
    }

    private fun extOf(name: String): String {
        val idx = name.lastIndexOf('.')
        return if (idx >= 0) name.substring(idx).lowercase(Locale.ROOT) else ""
    }

    private fun isAudioName(name: String): Boolean = extOf(name) in AUDIO_EXTS
    private fun isCoverName(name: String): Boolean = extOf(name) in COVER_EXTS
    private fun coverRank(name: String): Int {
        val ext = extOf(name)
        val stem = if (ext.isNotEmpty()) name.dropLast(ext.length).lowercase(Locale.ROOT) else name.lowercase(Locale.ROOT)
        val idx = COVER_PRIORITY.indexOf(stem)
        return if (idx >= 0) idx else 99
    }
    private fun mimeFor(ext: String): String = MIME_BY_EXT[ext.lowercase(Locale.ROOT)] ?: "audio/mpeg"

    private fun coverCacheFileFor(coverId: String, ext: String): File {
        val dir = File(cacheDir, "covers").apply { mkdirs() }
        val safeExt = if (ext.lowercase(Locale.ROOT) in COVER_EXTS) ext.lowercase(Locale.ROOT) else ".jpg"
        return File(dir, sha256Prefix(coverId) + safeExt)
    }

    private fun coverUrlFor(coverId: String, ext: String): String {
        val idEnc = URLEncoder.encode(coverId, "UTF-8")
        val extEnc = URLEncoder.encode(ext, "UTF-8")
        return "https://receiver.local/cloud-cover?id=$idEnc&ext=$extEnc"
    }

    fun loadCover(coverId: String, ext: String): Pair<String, ByteArray>? = try {
        val file = coverCacheFileFor(coverId, ext)
        if (file.exists() && file.length() > 0) {
            mimeFor(ext) to file.readBytes()
        } else {
            val (bytes, mime) = fetchSmallBytes(coverId, 4 * 1024 * 1024)
            try { file.writeBytes(bytes) } catch (_: Exception) {}
            (mime.takeIf { it.startsWith("image/") } ?: mimeFor(ext)) to bytes
        }
    } catch (_: Exception) { null }

    private fun fetchSmallBytes(trackId: String, maxBytes: Int): Pair<ByteArray, String> {
        val (url, headers) = resolveUpstream(trackId)
        openUpstream(url, headers, null).use { resp ->
            if (!resp.isSuccessful) throw IllegalStateException("HTTP ${resp.code}")
            val input = resp.body.byteStream()
            val out = java.io.ByteArrayOutputStream()
            val buf = ByteArray(16384)
            var total = 0
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                total += n
                if (total > maxBytes) throw IllegalStateException("文件超出大小限制")
                out.write(buf, 0, n)
            }
            val mime = resp.header("Content-Type")?.substringBefore(';') ?: ""
            return out.toByteArray() to mime
        }
    }

    private fun decodeCueBytes(bytes: ByteArray): String {
        if (bytes.isEmpty()) return ""
        val slice = if (bytes.size >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() && bytes[2] == 0xBF.toByte()) {
            bytes.copyOfRange(3, bytes.size)
        } else bytes
        val utf8 = String(slice, Charsets.UTF_8)
        if (!utf8.contains('\uFFFD')) return utf8
        return try { String(slice, java.nio.charset.Charset.forName("GB18030")) } catch (_: Exception) { utf8 }
    }

    private fun parseCueTimestamp(raw: String): Double? {
        val m = Regex("^(\\d+):(\\d+):(\\d+)$").matchEntire(raw.trim()) ?: return null
        return m.groupValues[1].toDouble() * 60.0 + m.groupValues[2].toDouble() + m.groupValues[3].toDouble() / 75.0
    }

    private fun expandCloudCues(cueItems: List<Triple<String, String, Long>>, tracks: MutableList<JSONObject>): MutableList<JSONObject> {
        if (cueItems.isEmpty() || tracks.isEmpty()) return tracks
        val expanded = mutableListOf<JSONObject>()
        val consumed = HashSet<String>()
        for ((cueName, cueId, cueSize) in cueItems.take(4)) {
            if (cueSize > 262_144L) continue
            try {
                val (bytes, _) = fetchSmallBytes(cueId, 262_144)
                val text = decodeCueBytes(bytes)
                val parts = parseCueSheet(text, cueName, tracks)
                if (parts.isNotEmpty()) {
                    parts.forEach { p -> consumed.add(p.optString("sourceId")); expanded.add(p) }
                }
            } catch (_: Exception) {}
        }
        if (expanded.isEmpty()) return tracks
        val merged = mutableListOf<JSONObject>()
        tracks.filterTo(merged) { it.optString("path") !in consumed }
        merged.addAll(expanded)
        return merged
    }

    private fun parseCueSheet(text: String, cueName: String, dirTracks: List<JSONObject>): List<JSONObject> {
        val lines = text.replace("\r\n", "\n").replace('\r', '\n').split('\n')
        var albumTitle = cueName.removeSuffix(extOf(cueName))
        var albumArtist = ""
        var currentFile = ""
        data class RawTrack(val num: Int, val file: String, var title: String = "", var artist: String = "", var start: Double? = null)
        val rawTracks = mutableListOf<RawTrack>()
        var current: RawTrack? = null
        fun unquote(s: String) = s.trim().removeSurrounding("\"").trim()
        for (rawLine in lines) {
            val line = rawLine.trim()
            if (line.isEmpty()) continue
            Regex("^FILE\\s+(?:\"([^\"]+)\"|(\\S+))", RegexOption.IGNORE_CASE).find(line)?.let {
                currentFile = it.groupValues[1].ifEmpty { it.groupValues[2] }; current = null; continue
            }
            Regex("^TRACK\\s+(\\d+)\\s+AUDIO", RegexOption.IGNORE_CASE).find(line)?.let {
                current = RawTrack(it.groupValues[1].toInt(), currentFile).also { t -> rawTracks.add(t) }; continue
            }
            Regex("^TITLE\\s+(.+)$", RegexOption.IGNORE_CASE).find(line)?.let {
                val v = unquote(it.groupValues[1])
                if (current != null) current!!.title = v else if (v.isNotEmpty()) albumTitle = v
                continue
            }
            Regex("^PERFORMER\\s+(.+)$", RegexOption.IGNORE_CASE).find(line)?.let {
                val v = unquote(it.groupValues[1])
                if (current != null) current!!.artist = v else albumArtist = v
                continue
            }
            if (current != null) {
                Regex("^INDEX\\s+01\\s+(\\d+:\\d+:\\d+)", RegexOption.IGNORE_CASE).find(line)?.let {
                    current!!.start = parseCueTimestamp(it.groupValues[1])
                }
            }
        }
        val valid = rawTracks.filter { it.start != null }
        if (valid.isEmpty()) return emptyList()
        val cueStem = cueName.removeSuffix(extOf(cueName)).lowercase(Locale.ROOT)
        fun findAudio(fileRef: String): JSONObject? {
            val base = fileRef.replace('\\', '/').substringAfterLast('/').lowercase(Locale.ROOT)
            val stem = base.substringBeforeLast('.')
            return dirTracks.firstOrNull { it.optString("filename").lowercase(Locale.ROOT) == base }
                ?: dirTracks.firstOrNull { it.optString("filename").lowercase(Locale.ROOT).substringBeforeLast('.') == stem }
                ?: dirTracks.firstOrNull { it.optString("filename").lowercase(Locale.ROOT).substringBeforeLast('.') == cueStem }
                ?: if (dirTracks.size == 1) dirTracks[0] else null
        }
        val out = mutableListOf<JSONObject>()
        for (i in valid.indices) {
            val cur = valid[i]
            val src = findAudio(cur.file) ?: continue
            val next = valid.getOrNull(i + 1)
            val sameNext = if (next != null && findAudio(next.file)?.optString("path") == src.optString("path")) next else null
            val start = cur.start!!
            val end = sameNext?.start
            val duration = if (end != null && end > start) end - start else 0.0
            val copy = JSONObject(src.toString())
            val srcPath = src.optString("path")
            copy.put("path", "$srcPath#cue:${"%02d".format(cur.num)}")
            copy.put("sourceId", srcPath)
            copy.put("cueKey", "${src.optString("folder")}/$cueName")
            copy.put("start", start)
            if (end != null) copy.put("end", end) else copy.remove("end")
            copy.put("duration", duration)
            copy.put("title", cur.title.ifEmpty { "第 ${"%02d".format(cur.num)} 轨" })
            copy.put("artist", cur.artist.ifEmpty { albumArtist.ifEmpty { src.optString("artist") } })
            copy.put("albumArtist", albumArtist.ifEmpty { src.optString("albumArtist") })
            copy.put("album", albumTitle.ifEmpty { src.optString("album") })
            copy.put("format", "CUE·${src.optString("format", "AUDIO")}")
            copy.put("track", cur.num)
            out.add(copy)
        }
        return out
    }

    private fun sha256Prefix(text: String): String =
        MessageDigest.getInstance("SHA-256").digest(text.toByteArray(Charsets.UTF_8))
            .take(16).joinToString("") { "%02x".format(it) }

    private fun cacheFileFor(trackId: String, ext: String): File {
        val safeExt = if (ext.lowercase(Locale.ROOT) in AUDIO_EXTS) ext.lowercase(Locale.ROOT) else ".audio"
        return File(cacheDir, sha256Prefix(trackId) + safeExt)
    }

    private fun streamUrlFor(trackId: String, ext: String): String {
        ensureProxyStarted()
        val idEnc = URLEncoder.encode(trackId, "UTF-8")
        val extEnc = URLEncoder.encode(ext, "UTF-8")
        return "http://127.0.0.1:$proxyPort/stream?k=$proxyToken&id=$idEnc&ext=$extEnc"
    }

    fun isProxyUri(uri: Uri): Boolean =
        uri.scheme == "http" && uri.host == "127.0.0.1" && proxyPort > 0 && uri.port == proxyPort

    private fun cacheStats(): Pair<Long, Int> {
        var bytes = 0L
        var count = 0
        cacheDir.listFiles()?.forEach { file ->
            if (file.isFile && !file.name.endsWith(".part")) {
                bytes += file.length()
                count++
            }
        }
        return bytes to count
    }

    private fun publicConfig(): JSONObject {
        val mode = prefs.getString("mode", "baidu") ?: "baidu"
        val webdavUrl = prefs.getString("webdavUrl", "") ?: ""
        val connected = if (mode == "baidu") hasSecret("baiduAccessToken") else webdavUrl.isNotBlank()
        val (bytes, count) = cacheStats()
        return JSONObject()
            .put("mode", mode)
            .put("baiduAppKey", prefs.getString("baiduAppKey", "") ?: "")
            .put("hasBaiduSecret", hasSecret("baiduSecretKey"))
            .put("hasBaiduToken", hasSecret("baiduAccessToken"))
            .put("hasBaiduRefresh", hasSecret("baiduRefreshToken"))
            .put("baiduRoot", normalizeDir(prefs.getString("baiduRoot", "/Music")))
            .put("baiduAccount", prefs.getString("baiduAccount", "") ?: "")
            .put("webdavUrl", webdavUrl)
            .put("webdavUser", prefs.getString("webdavUser", "") ?: "")
            .put("hasWebdavPassword", hasSecret("webdavPassword"))
            .put("webdavRoot", normalizeDir(prefs.getString("webdavRoot", "/")))
            .put("cacheMode", prefs.getString("cacheMode", "single") ?: "single")
            .put("cacheMaxMb", prefs.getInt("cacheMaxMb", 2048))
            .put("connected", connected)
            .put("proxyPort", proxyPort)
            .put("cacheBytes", bytes)
            .put("cacheCount", count)
    }

    private fun saveConfig(input: JSONObject): JSONObject {
        val edit = prefs.edit()
        val mode = input.optString("mode")
        if (mode == "baidu" || mode == "webdav") edit.putString("mode", mode)
        if (input.has("baiduAppKey")) edit.putString("baiduAppKey", input.optString("baiduAppKey").trim())
        if (input.optBoolean("clearBaiduSecret")) putSecret("baiduSecretKey", "")
        else if (input.optString("baiduSecretKey").isNotBlank()) putSecret("baiduSecretKey", input.optString("baiduSecretKey").trim())
        if (input.optBoolean("clearBaiduToken")) {
            putSecret("baiduAccessToken", "")
            putSecret("baiduRefreshToken", "")
            edit.putString("baiduAccount", "").putLong("baiduExpiresAt", 0L)
            dlinkCache.clear()
        } else if (input.optString("baiduAccessToken").isNotBlank()) {
            putSecret("baiduAccessToken", input.optString("baiduAccessToken").trim())
            edit.putLong("baiduExpiresAt", 0L)
            dlinkCache.clear()
        }
        if (input.optString("baiduRefreshToken").isNotBlank()) {
            putSecret("baiduRefreshToken", input.optString("baiduRefreshToken").trim())
        }
        if (input.has("baiduRoot")) edit.putString("baiduRoot", normalizeDir(input.optString("baiduRoot")))
        if (input.has("webdavUrl")) {
            val cleaned = input.optString("webdavUrl").trim().trimEnd('/')
            if (cleaned.isNotEmpty()) {
                require(cleaned.startsWith("http://", true) || cleaned.startsWith("https://", true)) {
                    "WebDAV 地址需以 http:// 或 https:// 开头"
                }
            }
            edit.putString("webdavUrl", cleaned)
        }
        if (input.has("webdavUser")) edit.putString("webdavUser", input.optString("webdavUser").trim())
        if (input.optBoolean("clearWebdavPassword")) putSecret("webdavPassword", "")
        else if (input.optString("webdavPassword").isNotEmpty()) putSecret("webdavPassword", input.optString("webdavPassword"))
        if (input.has("webdavRoot")) edit.putString("webdavRoot", normalizeDir(input.optString("webdavRoot")))
        val cacheMode = input.optString("cacheMode")
        if (cacheMode in listOf("stream", "single", "lru")) edit.putString("cacheMode", cacheMode)
        if (input.has("cacheMaxMb")) {
            val mb = input.optInt("cacheMaxMb", 2048).coerceIn(64, 8192)
            edit.putInt("cacheMaxMb", mb)
        }
        edit.apply()
        if ((prefs.getString("mode", "baidu") == "baidu") && hasSecret("baiduAccessToken")) {
            try { fetchBaiduUser() } catch (_: Exception) {}
        }
        return publicConfig()
    }

    private fun fetchJson(url: String, headers: Map<String, String> = emptyMap()): JSONObject {
        val builder = Request.Builder().url(url).get()
        headers.forEach { (k, v) -> builder.header(k, v) }
        httpClient.newCall(builder.build()).execute().use { resp ->
            val body = resp.body?.string() ?: ""
            return try {
                JSONObject(body)
            } catch (_: Exception) {
                throw IllegalStateException("接口返回无效数据 (HTTP ${resp.code})")
            }
        }
    }

    private fun fetchBaiduUser() {
        val token = getSecret("baiduAccessToken")
        if (token.isBlank()) return
        val url = "https://pan.baidu.com/rest/2.0/xpan/nas?method=uinfo&access_token=${URLEncoder.encode(token, "UTF-8")}"
        val data = fetchJson(url, mapOf("User-Agent" to BAIDU_UA))
        if (data.optInt("errno", 0) == 0) {
            val name = data.optString("netdisk_name").ifBlank { data.optString("baidu_name") }
            if (name.isNotBlank()) prefs.edit().putString("baiduAccount", name).apply()
        }
    }

    private fun baiduStartDeviceAuth(appKeyInput: String, secretInput: String): JSONObject {
        val key = appKeyInput.trim().ifBlank { prefs.getString("baiduAppKey", "") ?: "" }
        val secret = secretInput.trim().ifBlank { getSecret("baiduSecretKey") }
        require(key.isNotBlank()) { "请先填写百度网盘开放平台 AppKey" }
        prefs.edit().putString("baiduAppKey", key).apply()
        if (secret.isNotBlank()) putSecret("baiduSecretKey", secret)
        val url = "https://openapi.baidu.com/oauth/2.0/device/code?response_type=device_code&client_id=${URLEncoder.encode(key, "UTF-8")}&scope=basic,netdisk"
        val data = fetchJson(url)
        if (data.has("error")) {
            throw IllegalStateException(data.optString("error_description").ifBlank { data.optString("error") })
        }
        val qrUrl = data.optString("qrcode_url")
        val qrDataUrl = if (qrUrl.startsWith("https://")) fetchImageDataUrl(qrUrl) else ""
        return JSONObject()
            .put("deviceCode", data.optString("device_code"))
            .put("userCode", data.optString("user_code"))
            .put("verificationUrl", data.optString("verification_url"))
            .put("qrcodeUrl", qrUrl)
            .put("qrcodeDataUrl", qrDataUrl)
            .put("expiresIn", data.optInt("expires_in", 300))
            .put("interval", data.optInt("interval", 5))
    }

    private fun fetchImageDataUrl(url: String): String = try {
        httpClient.newCall(Request.Builder().url(url).get().build()).execute().use { resp ->
            val bytes = if (resp.isSuccessful) resp.body?.bytes() else null
            if (bytes != null && bytes.isNotEmpty() && bytes.size <= 512_000) {
                val mime = resp.header("Content-Type")?.substringBefore(';')?.takeIf { it.startsWith("image/") } ?: "image/png"
                "data:$mime;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            } else ""
        }
    } catch (_: Exception) { "" }

    private fun baiduPollDeviceAuth(deviceCode: String): JSONObject {
        val key = prefs.getString("baiduAppKey", "") ?: ""
        val secret = getSecret("baiduSecretKey")
        require(key.isNotBlank() && secret.isNotBlank()) { "设备码授权需要同时填写 AppKey 和 SecretKey" }
        val url = "https://openapi.baidu.com/oauth/2.0/token?grant_type=device_token&code=${URLEncoder.encode(deviceCode, "UTF-8")}&client_id=${URLEncoder.encode(key, "UTF-8")}&client_secret=${URLEncoder.encode(secret, "UTF-8")}"
        val data = fetchJson(url)
        val err = data.optString("error")
        if (err == "authorization_pending" || err == "slow_down") {
            return JSONObject().put("pending", true)
        }
        if (err.isNotEmpty()) {
            throw IllegalStateException(data.optString("error_description").ifBlank { err })
        }
        prefs.edit().putString("mode", "baidu").apply()
        putSecret("baiduAccessToken", data.getString("access_token"))
        if (data.optString("refresh_token").isNotBlank()) {
            putSecret("baiduRefreshToken", data.getString("refresh_token"))
        }
        val exp = data.optLong("expires_in", 0L)
        if (exp > 0) prefs.edit().putLong("baiduExpiresAt", System.currentTimeMillis() + exp * 1000L).apply()
        dlinkCache.clear()
        try { fetchBaiduUser() } catch (_: Exception) {}
        return JSONObject().put("pending", false).put("config", publicConfig())
    }

    private fun refreshBaiduToken(): Boolean {
        val refresh = getSecret("baiduRefreshToken")
        val key = prefs.getString("baiduAppKey", "") ?: ""
        val secret = getSecret("baiduSecretKey")
        if (refresh.isBlank() || key.isBlank() || secret.isBlank()) return false
        return try {
            val url = "https://openapi.baidu.com/oauth/2.0/token?grant_type=refresh_token&refresh_token=${URLEncoder.encode(refresh, "UTF-8")}&client_id=${URLEncoder.encode(key, "UTF-8")}&client_secret=${URLEncoder.encode(secret, "UTF-8")}"
            val data = fetchJson(url)
            val token = data.optString("access_token")
            if (data.has("error") || token.isBlank()) return false
            putSecret("baiduAccessToken", token)
            if (data.optString("refresh_token").isNotBlank()) putSecret("baiduRefreshToken", data.getString("refresh_token"))
            val exp = data.optLong("expires_in", 0L)
            if (exp > 0) prefs.edit().putLong("baiduExpiresAt", System.currentTimeMillis() + exp * 1000L).apply()
            dlinkCache.clear()
            true
        } catch (_: Exception) { false }
    }

    private fun ensureBaiduToken(): String {
        var token = getSecret("baiduAccessToken")
        require(token.isNotBlank()) { "尚未连接百度网盘，请先授权或填入 Access Token" }
        val expiresAt = prefs.getLong("baiduExpiresAt", 0L)
        if (expiresAt > 0 && System.currentTimeMillis() > expiresAt - 300_000L) {
            if (refreshBaiduToken()) token = getSecret("baiduAccessToken")
        }
        return token
    }

    private data class TrackMeta(val title: String, val artist: String, val album: String, val ext: String, val format: String)

    private fun parseTrackMeta(filename: String, folderPath: String): TrackMeta {
        val ext = extOf(filename)
        val stem = if (ext.isNotEmpty()) filename.dropLast(ext.length).trim().ifEmpty { filename } else filename
        val folderName = normalizeDir(folderPath).split('/').filter { it.isNotEmpty() }.lastOrNull() ?: "网盘音乐"
        val numbered = stem.replaceFirst(Regex("^\\d{1,3}[\\s._-]+"), "")
        val split = Regex("^(.+?)\\s+[-–—]\\s+(.+)$").matchEntire(numbered)
        val artist = split?.groupValues?.get(1)?.trim()?.ifEmpty { folderName } ?: folderName
        val title = split?.groupValues?.get(2)?.trim()?.ifEmpty { numbered } ?: numbered.ifEmpty { stem }
        return TrackMeta(title, artist, folderName, ext, ext.removePrefix(".").uppercase(Locale.ROOT))
    }

    private fun listBaidu(dirInput: String?, retried: Boolean = false): JSONObject {
        val token = ensureBaiduToken()
        val dir = normalizeDir(dirInput?.ifBlank { null } ?: prefs.getString("baiduRoot", "/Music"))
        val url = "https://pan.baidu.com/rest/2.0/xpan/file?method=list&dir=${URLEncoder.encode(dir, "UTF-8")}&order=name&limit=1000&web=0&access_token=${URLEncoder.encode(token, "UTF-8")}"
        val data = fetchJson(url, mapOf("User-Agent" to BAIDU_UA))
        val errno = data.optInt("errno", 0)
        if ((errno == 111 || errno == -6) && !retried && refreshBaiduToken()) {
            return listBaidu(dir, true)
        }
        if (errno != 0) {
            val hint = when (errno) {
                -6 -> "百度网盘授权已失效，请重新登录或更新 Access Token"
                -9 -> "目录不存在或无权访问（开放平台应用默认只能访问 /apps/应用名 目录）"
                111 -> "Access Token 已过期，请重新授权"
                31066 -> "目录不存在"
                else -> "百度网盘接口错误 (errno $errno)"
            }
            throw IllegalStateException(hint)
        }
        val collator = Collator.getInstance(Locale.CHINA)
        val folderList = mutableListOf<JSONObject>()
        val trackList = mutableListOf<JSONObject>()
        val coverList = mutableListOf<Triple<String, String, String>>()
        val cueList = mutableListOf<Triple<String, String, Long>>()
        val items = data.optJSONArray("list") ?: JSONArray()
        for (i in 0 until items.length()) {
            val item = items.getJSONObject(i)
            val name = item.optString("server_filename")
            val itemPath = normalizeDir(item.optString("path"))
            if (item.optInt("isdir", 0) == 1) {
                folderList.add(JSONObject().put("name", name).put("path", itemPath).put("mtime", item.optLong("server_mtime", 0L)))
            } else if (isAudioName(name)) {
                val meta = parseTrackMeta(name, dir)
                val fsid = item.optString("fs_id")
                val id = "cloud:baidu:$fsid"
                val streamUrl = streamUrlFor(id, meta.ext)
                val cached = cacheFileFor(id, meta.ext).exists()
                trackList.add(
                    JSONObject()
                        .put("path", id).put("sourceId", id).put("cloud", true).put("cloudProvider", "baidu")
                        .put("fsid", fsid).put("remotePath", itemPath).put("filename", name)
                        .put("title", meta.title).put("artist", meta.artist).put("albumArtist", meta.artist)
                        .put("album", meta.album).put("folder", dir).put("format", meta.format).put("ext", meta.ext)
                        .put("size", item.optLong("size", 0L)).put("mtime", item.optLong("server_mtime", 0L))
                        .put("duration", 0).put("disc", 1).put("track", 0)
                        .put("uri", streamUrl).put("url", streamUrl).put("cached", cached)
                )
            } else if (isCoverName(name) && item.optLong("size", 0L) <= 4 * 1024 * 1024L) {
                val fsid = item.optString("fs_id")
                coverList.add(Triple(name, "cloud:baidu:$fsid", extOf(name)))
            } else if (name.lowercase(Locale.ROOT).endsWith(".cue")) {
                val fsid = item.optString("fs_id")
                cueList.add(Triple(name, "cloud:baidu:$fsid", item.optLong("size", 0L)))
            }
        }
        folderList.sortWith { a, b -> collator.compare(a.optString("name"), b.optString("name")) }
        trackList.sortWith { a, b -> collator.compare(a.optString("filename"), b.optString("filename")) }
        coverList.sortBy { coverRank(it.first) }
        val coverUrl = coverList.firstOrNull()?.let { coverUrlFor(it.second, it.third) } ?: ""
        val finalTracks = expandCloudCues(cueList, trackList)
        val folders = JSONArray().apply { folderList.forEach { put(it) } }
        val tracks = JSONArray().apply {
            finalTracks.forEachIndexed { idx, obj ->
                if (!obj.has("cueKey")) obj.put("track", idx + 1)
                if (coverUrl.isNotEmpty()) obj.put("coverUrl", coverUrl)
                put(obj)
            }
        }
        val (bytes, count) = cacheStats()
        return JSONObject().put("mode", "baidu").put("dir", dir).put("coverUrl", coverUrl)
            .put("folders", folders).put("tracks", tracks)
            .put("cacheBytes", bytes).put("cacheCount", count)
    }

    private fun searchBaidu(keyword: String, dirInput: String?, retried: Boolean = false): JSONObject {
        val q = keyword.trim()
        require(q.isNotEmpty()) { "请输入搜索关键词" }
        val token = ensureBaiduToken()
        val dir = normalizeDir(dirInput?.ifBlank { null } ?: prefs.getString("baiduRoot", "/Music"))
        val url = "https://pan.baidu.com/rest/2.0/xpan/file?method=search&key=${URLEncoder.encode(q, "UTF-8")}&dir=${URLEncoder.encode(dir, "UTF-8")}&recursion=1&access_token=${URLEncoder.encode(token, "UTF-8")}"
        val data = fetchJson(url, mapOf("User-Agent" to BAIDU_UA))
        val errno = data.optInt("errno", 0)
        if ((errno == 111 || errno == -6) && !retried && refreshBaiduToken()) {
            return searchBaidu(q, dir, true)
        }
        if (errno != 0) throw IllegalStateException("网盘搜索失败 (errno $errno)")
        val tracks = JSONArray()
        val items = data.optJSONArray("list") ?: JSONArray()
        var idx = 0
        for (i in 0 until items.length()) {
            val item = items.getJSONObject(i)
            val name = item.optString("server_filename")
            if (item.optInt("isdir", 0) == 1 || !isAudioName(name)) continue
            val itemPath = normalizeDir(item.optString("path"))
            val parentDir = itemPath.substringBeforeLast('/', "").ifEmpty { "/" }
            val meta = parseTrackMeta(name, parentDir)
            val fsid = item.optString("fs_id")
            val id = "cloud:baidu:$fsid"
            val streamUrl = streamUrlFor(id, meta.ext)
            val cached = cacheFileFor(id, meta.ext).exists()
            tracks.put(
                JSONObject()
                    .put("path", id).put("sourceId", id).put("cloud", true).put("cloudProvider", "baidu")
                    .put("fsid", fsid).put("remotePath", itemPath).put("filename", name)
                    .put("title", meta.title).put("artist", meta.artist).put("albumArtist", meta.artist)
                    .put("album", meta.album).put("folder", parentDir).put("format", meta.format).put("ext", meta.ext)
                    .put("size", item.optLong("size", 0L)).put("mtime", item.optLong("server_mtime", 0L))
                    .put("duration", 0).put("disc", 1).put("track", ++idx)
                    .put("uri", streamUrl).put("url", streamUrl).put("cached", cached)
            )
        }
        val (bytes, count) = cacheStats()
        return JSONObject().put("mode", "baidu").put("dir", dir).put("keyword", q)
            .put("tracks", tracks).put("cacheBytes", bytes).put("cacheCount", count)
    }

    private fun webdavAuthHeader(): Pair<String, String>? {
        val user = prefs.getString("webdavUser", "") ?: ""
        val pass = getSecret("webdavPassword")
        if (user.isEmpty() && pass.isEmpty()) return null
        if (user.isEmpty() && pass.startsWith("Bearer ", ignoreCase = true)) {
            return "Authorization" to pass
        }
        val encoded = Base64.encodeToString("$user:$pass".toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
        return "Authorization" to "Basic $encoded"
    }

    private fun webdavTargetUrl(remotePath: String): String {
        val base = prefs.getString("webdavUrl", "") ?: ""
        require(base.isNotBlank()) { "尚未配置 WebDAV / AList 地址" }
        val clean = normalizeDir(remotePath)
        val encoded = clean.split('/').joinToString("/") { seg ->
            if (seg.isEmpty()) "" else URLEncoder.encode(seg, "UTF-8").replace("+", "%20")
        }
        return base + if (encoded == "/") "/" else encoded
    }

    private fun decodeXml(text: String): String = text
        .replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
        .replace("&quot;", "\"").replace("&apos;", "'")

    private fun listWebDav(dirInput: String?, expandCues: Boolean = true): JSONObject {
        val dir = normalizeDir(dirInput?.ifBlank { null } ?: prefs.getString("webdavRoot", "/"))
        val target = webdavTargetUrl(dir).let { if (it.endsWith("/")) it else "$it/" }
        val reqBuilder = Request.Builder()
            .url(target)
            .method("PROPFIND", "".toRequestBody(null))
            .header("Depth", "1")
        webdavAuthHeader()?.let { (k, v) -> reqBuilder.header(k, v) }
        val xml = httpClient.newCall(reqBuilder.build()).execute().use { resp ->
            if (resp.code == 401 || resp.code == 403) throw IllegalStateException("WebDAV 认证失败，请检查用户名与密码")
            if (resp.code !in 200..299) throw IllegalStateException("WebDAV 目录读取失败 (HTTP ${resp.code})")
            resp.body.string()
        }
        val baseUri = URI(target)
        val reqPath = URLDecoder.decode(baseUri.rawPath ?: "/", "UTF-8").trimEnd('/').ifEmpty { "/" }
        val responseRe = Regex("<(?:[a-zA-Z0-9_-]+:)?response\\b[\\s\\S]*?</(?:[a-zA-Z0-9_-]+:)?response>", RegexOption.IGNORE_CASE)
        val hrefRe = Regex("<(?:[a-zA-Z0-9_-]+:)?href\\b[^>]*>([\\s\\S]*?)</(?:[a-zA-Z0-9_-]+:)?href>", RegexOption.IGNORE_CASE)
        val dirRe = Regex("<(?:[a-zA-Z0-9_-]+:)?collection\\b", RegexOption.IGNORE_CASE)
        val lenRe = Regex("<(?:[a-zA-Z0-9_-]+:)?getcontentlength\\b[^>]*>(\\d+)</(?:[a-zA-Z0-9_-]+:)?getcontentlength>", RegexOption.IGNORE_CASE)

        val collator = Collator.getInstance(Locale.CHINA)
        val folderList = mutableListOf<JSONObject>()
        val trackList = mutableListOf<JSONObject>()
        val coverList = mutableListOf<Triple<String, String, String>>()
        val cueList = mutableListOf<Triple<String, String, Long>>()
        val seen = HashSet<String>()

        for (match in responseRe.findAll(xml)) {
            val block = match.value
            val hrefRaw = decodeXml(hrefRe.find(block)?.groupValues?.get(1)?.trim() ?: continue)
            val resolved = try { baseUri.resolve(hrefRaw) } catch (_: Exception) { continue }
            val decodedPath = try {
                URLDecoder.decode(resolved.rawPath ?: "/", "UTF-8").trimEnd('/').ifEmpty { "/" }
            } catch (_: Exception) { continue }
            if (decodedPath == reqPath || !seen.add(decodedPath)) continue
            val isDir = dirRe.containsMatchIn(block) || hrefRaw.endsWith("/")
            val name = decodedPath.split('/').filter { it.isNotEmpty() }.lastOrNull() ?: continue
            val relPath = normalizeDir((if (dir == "/") "" else dir) + "/" + name)
            val size = lenRe.find(block)?.groupValues?.get(1)?.toLongOrNull() ?: 0L
            if (isDir) {
                folderList.add(JSONObject().put("name", name).put("path", relPath).put("mtime", 0L))
            } else if (isAudioName(name)) {
                val meta = parseTrackMeta(name, dir)
                val id = "cloud:webdav:$relPath"
                trackUrls[id] = resolved.toString()
                val streamUrl = streamUrlFor(id, meta.ext)
                val cached = cacheFileFor(id, meta.ext).exists()
                trackList.add(
                    JSONObject()
                        .put("path", id).put("sourceId", id).put("cloud", true).put("cloudProvider", "webdav")
                        .put("remotePath", relPath).put("filename", name)
                        .put("title", meta.title).put("artist", meta.artist).put("albumArtist", meta.artist)
                        .put("album", meta.album).put("folder", dir).put("format", meta.format).put("ext", meta.ext)
                        .put("size", size).put("mtime", 0L).put("duration", 0).put("disc", 1).put("track", 0)
                        .put("uri", streamUrl).put("url", streamUrl).put("cached", cached)
                )
            } else if (isCoverName(name) && size <= 4 * 1024 * 1024L) {
                val id = "cloud:webdav:$relPath"
                trackUrls[id] = resolved.toString()
                coverList.add(Triple(name, id, extOf(name)))
            } else if (name.lowercase(Locale.ROOT).endsWith(".cue")) {
                val id = "cloud:webdav:$relPath"
                trackUrls[id] = resolved.toString()
                cueList.add(Triple(name, id, size))
            }
        }
        folderList.sortWith { a, b -> collator.compare(a.optString("name"), b.optString("name")) }
        trackList.sortWith { a, b -> collator.compare(a.optString("filename"), b.optString("filename")) }
        coverList.sortBy { coverRank(it.first) }
        val coverUrl = coverList.firstOrNull()?.let { coverUrlFor(it.second, it.third) } ?: ""
        val finalTracks = if (expandCues) expandCloudCues(cueList, trackList) else trackList
        val folders = JSONArray().apply { folderList.forEach { put(it) } }
        val tracks = JSONArray().apply {
            finalTracks.forEachIndexed { idx, obj ->
                if (!obj.has("cueKey")) obj.put("track", idx + 1)
                if (coverUrl.isNotEmpty()) obj.put("coverUrl", coverUrl)
                put(obj)
            }
        }
        val (bytes, count) = cacheStats()
        return JSONObject().put("mode", "webdav").put("dir", dir).put("coverUrl", coverUrl)
            .put("folders", folders).put("tracks", tracks)
            .put("cacheBytes", bytes).put("cacheCount", count)
    }

    private fun searchWebDav(keyword: String, dirInput: String?): JSONObject {
        val q = keyword.trim().lowercase(Locale.ROOT)
        require(q.isNotEmpty()) { "请输入搜索关键词" }
        val startDir = normalizeDir(dirInput?.ifBlank { null } ?: prefs.getString("webdavRoot", "/"))
        val queue = ArrayDeque<Pair<String, Int>>().apply { add(startDir to 0) }
        val visited = HashSet<String>()
        val found = JSONArray()
        while (queue.isNotEmpty() && visited.size < 32 && found.length() < 120) {
            val (dir, depth) = queue.removeFirst()
            if (!visited.add(dir)) continue
            try {
                val listed = listWebDav(dir, false)
                val tracks = listed.optJSONArray("tracks") ?: JSONArray()
                for (i in 0 until tracks.length()) {
                    val t = tracks.getJSONObject(i)
                    val hay = "${t.optString("title")} ${t.optString("artist")} ${t.optString("filename")} ${t.optString("folder")}".lowercase(Locale.ROOT)
                    if (hay.contains(q)) found.put(t)
                }
                if (depth < 3) {
                    val folders = listed.optJSONArray("folders") ?: JSONArray()
                    for (i in 0 until folders.length()) queue.add(folders.getJSONObject(i).optString("path") to (depth + 1))
                }
            } catch (_: Exception) {}
        }
        val (bytes, count) = cacheStats()
        return JSONObject().put("mode", "webdav").put("dir", startDir).put("keyword", keyword.trim())
            .put("tracks", found).put("cacheBytes", bytes).put("cacheCount", count)
    }

    private fun resolveBaiduDlink(fsid: String, retried: Boolean = false): String {
        val cached = dlinkCache[fsid]
        if (cached != null && cached.expiresAt > System.currentTimeMillis()) return cached.url
        val token = ensureBaiduToken()
        val url = "https://pan.baidu.com/rest/2.0/xpan/multimedia?method=filemetas&fsids=${URLEncoder.encode("[$fsid]", "UTF-8")}&dlink=1&access_token=${URLEncoder.encode(token, "UTF-8")}"
        val data = fetchJson(url, mapOf("User-Agent" to BAIDU_UA))
        val errno = data.optInt("errno", 0)
        if ((errno == 111 || errno == -6) && !retried && refreshBaiduToken()) {
            return resolveBaiduDlink(fsid, true)
        }
        val list = data.optJSONArray("list")
        val dlink = if (list != null && list.length() > 0) list.getJSONObject(0).optString("dlink") else ""
        if (errno != 0 || dlink.isBlank()) {
            throw IllegalStateException("无法获取百度网盘播放链接 (errno $errno)")
        }
        val sep = if (dlink.contains("?")) "&" else "?"
        val full = "$dlink${sep}access_token=${URLEncoder.encode(token, "UTF-8")}"
        dlinkCache[fsid] = DlinkEntry(full, System.currentTimeMillis() + 25 * 60 * 1000L)
        return full
    }

    private fun resolveUpstream(trackId: String): Pair<String, Map<String, String>> {
        if (trackId.startsWith("cloud:baidu:")) {
            val fsid = trackId.removePrefix("cloud:baidu:")
            require(fsid.matches(Regex("^\\d+$"))) { "无效百度网盘文件 ID" }
            return resolveBaiduDlink(fsid) to mapOf("User-Agent" to BAIDU_UA)
        }
        if (trackId.startsWith("cloud:webdav:")) {
            val remotePath = trackId.removePrefix("cloud:webdav:")
            val url = trackUrls[trackId] ?: webdavTargetUrl(remotePath)
            val headers = mutableMapOf<String, String>()
            webdavAuthHeader()?.let { (k, v) -> headers[k] = v }
            return url to headers
        }
        throw IllegalArgumentException("未知网盘曲目")
    }

    private fun openUpstream(urlStr: String, headers: Map<String, String>, range: String?): okhttp3.Response {
        var currentUrl = urlStr
        var currentHeaders = headers.toMutableMap()
        if (!range.isNullOrBlank()) currentHeaders["Range"] = range
        repeat(6) {
            val builder = Request.Builder().url(currentUrl).get()
            currentHeaders.forEach { (k, v) -> builder.header(k, v) }
            val resp = streamClient.newCall(builder.build()).execute()
            if (resp.code in listOf(301, 302, 303, 307, 308)) {
                val loc = resp.header("Location")
                resp.close()
                if (loc.isNullOrBlank()) throw IllegalStateException("重定向地址为空")
                val prevUri = URI(currentUrl)
                val nextUri = prevUri.resolve(loc)
                if (nextUri.host != prevUri.host || nextUri.port != prevUri.port || nextUri.scheme != prevUri.scheme) {
                    currentHeaders.remove("Authorization")
                }
                currentUrl = nextUri.toString()
            } else {
                return resp
            }
        }
        throw IllegalStateException("重定向次数过多")
    }

    private fun clearOtherCache(keepFile: File?) {
        val keepName = keepFile?.name ?: ""
        cacheDir.listFiles()?.forEach { file ->
            if (file.name != keepName && file.name != "$keepName.part") {
                file.delete()
            }
        }
    }

    private fun pruneCache() {
        val maxBytes = prefs.getInt("cacheMaxMb", 2048).toLong() * 1024L * 1024L
        val files = cacheDir.listFiles()?.filter { it.isFile && !it.name.endsWith(".part") }
            ?.sortedBy { it.lastModified() } ?: return
        var total = files.sumOf { it.length() }
        for (file in files) {
            if (total <= maxBytes) break
            val len = file.length()
            if (file.delete()) total -= len
        }
    }

    private fun clearCache(): JSONObject {
        clearOtherCache(null)
        val (bytes, count) = cacheStats()
        return JSONObject().put("cacheBytes", bytes).put("cacheCount", count)
    }

    @Synchronized
    private fun ensureProxyStarted() {
        if (serverSocket != null && !serverSocket!!.isClosed) return
        val server = ServerSocket(0, 16, InetAddress.getByName("127.0.0.1"))
        serverSocket = server
        proxyPort = server.localPort
        Thread({
            while (!server.isClosed) {
                try {
                    val client = server.accept()
                    streamPool.execute { handleClient(client) }
                } catch (_: Exception) {
                    if (server.isClosed) break
                }
            }
        }, "bt-cloud-proxy").apply { isDaemon = true; start() }
    }

    private fun writeStatus(out: OutputStream, status: Int, reason: String, headers: Map<String, String>) {
        val sb = StringBuilder("HTTP/1.1 $status $reason\r\n")
        headers.forEach { (k, v) -> sb.append("$k: $v\r\n") }
        sb.append("Connection: close\r\n\r\n")
        out.write(sb.toString().toByteArray(Charsets.ISO_8859_1))
    }

    private fun handleClient(socket: Socket) {
        socket.use { sock ->
            sock.soTimeout = 30000
            val reader = BufferedReader(InputStreamReader(BufferedInputStream(sock.getInputStream()), Charsets.ISO_8859_1))
            val requestLine = reader.readLine() ?: return
            val parts = requestLine.split(' ')
            if (parts.size < 2) return
            val method = parts[0].uppercase(Locale.ROOT)
            val rawTarget = parts[1]
            val reqHeaders = mutableMapOf<String, String>()
            while (true) {
                val line = reader.readLine() ?: break
                if (line.isEmpty()) break
                val colon = line.indexOf(':')
                if (colon > 0) reqHeaders[line.substring(0, colon).trim().lowercase(Locale.ROOT)] = line.substring(colon + 1).trim()
            }
            val out = sock.getOutputStream()
            val uri = try { Uri.parse("http://127.0.0.1$rawTarget") } catch (_: Exception) {
                writeStatus(out, 400, "Bad Request", emptyMap()); return
            }
            if (uri.path != "/stream" || uri.getQueryParameter("k") != proxyToken) {
                writeStatus(out, 403, "Forbidden", emptyMap()); return
            }
            val trackId = uri.getQueryParameter("id") ?: ""
            val ext = uri.getQueryParameter("ext") ?: ""
            val rangeHeader = reqHeaders["range"]
            val cacheFile = cacheFileFor(trackId, ext)
            val cacheMode = prefs.getString("cacheMode", "single") ?: "single"

            if (trackId.isNotEmpty() && trackId != lastTrackId) {
                lastTrackId = trackId
                if (cacheMode == "single") clearOtherCache(cacheFile)
            }

            if (cacheMode != "stream" && cacheFile.exists()) {
                cacheFile.setLastModified(System.currentTimeMillis())
                serveCachedFile(cacheFile, ext, method, rangeHeader, out)
                return
            }
            try {
                val (upUrl, upHeaders) = resolveUpstream(trackId)
                openUpstream(upUrl, upHeaders, rangeHeader).use { resp ->
                    if (resp.code >= 400) {
                        if (trackId.startsWith("cloud:baidu:")) dlinkCache.remove(trackId.removePrefix("cloud:baidu:"))
                        writeStatus(out, resp.code, "Upstream Error", mapOf("Access-Control-Allow-Origin" to "*"))
                        return
                    }
                    val respHeaders = linkedMapOf(
                        "Content-Type" to (resp.header("Content-Type")?.takeIf { it.startsWith("audio/") } ?: mimeFor(ext)),
                        "Accept-Ranges" to "bytes",
                        "Access-Control-Allow-Origin" to "*",
                        "Cache-Control" to "no-store"
                    )
                    val contentLenStr = resp.header("Content-Length")
                    contentLenStr?.let { respHeaders["Content-Length"] = it }
                    resp.header("Content-Range")?.let { respHeaders["Content-Range"] = it }
                    val reason = if (resp.code == 206) "Partial Content" else "OK"
                    writeStatus(out, resp.code, reason, respHeaders)
                    if (method == "HEAD") return

                    // Single-connection tee caching: zero duplicate bandwidth for 500MB+ Hi-Res tracks.
                    val startsAtZero = rangeHeader.isNullOrBlank() || Regex("^bytes=0-\\s*$", RegexOption.IGNORE_CASE).matches(rangeHeader.trim())
                    val expectedLen = contentLenStr?.toLongOrNull() ?: 0L
                    val canTee = cacheMode != "stream" && startsAtZero && !cacheFile.exists() && activeCaches.add(trackId)
                    val partFile = File(cacheFile.absolutePath + ".part")
                    var partOut: FileOutputStream? = null
                    var written = 0L
                    var completed = false
                    try {
                        if (canTee) partOut = FileOutputStream(partFile)
                        val input = resp.body.byteStream()
                        val buf = ByteArray(65536)
                        while (true) {
                            val n = input.read(buf)
                            if (n <= 0) break
                            out.write(buf, 0, n)
                            if (partOut != null) {
                                try {
                                    partOut.write(buf, 0, n)
                                    written += n
                                } catch (_: Exception) {
                                    try { partOut.close() } catch (_: Exception) {}
                                    partOut = null
                                    partFile.delete()
                                }
                            }
                        }
                        out.flush()
                        completed = (expectedLen == 0L || written >= expectedLen)
                    } finally {
                        if (canTee) {
                            try { partOut?.close() } catch (_: Exception) {}
                            if (completed && partOut != null && partFile.renameTo(cacheFile)) {
                                if (cacheMode == "single") clearOtherCache(cacheFile)
                                else if (cacheMode == "lru") pruneCache()
                            } else {
                                partFile.delete()
                            }
                            activeCaches.remove(trackId)
                        }
                    }
                }
            } catch (e: Exception) {
                try { writeStatus(out, 502, "Bad Gateway", mapOf("Content-Type" to "text/plain")) } catch (_: Exception) {}
            }
        }
    }

    private fun serveCachedFile(file: File, ext: String, method: String, rangeHeader: String?, out: OutputStream) {
        val total = file.length()
        val base = linkedMapOf(
            "Content-Type" to mimeFor(ext),
            "Accept-Ranges" to "bytes",
            "Access-Control-Allow-Origin" to "*",
            "Cache-Control" to "no-store"
        )
        if (method == "HEAD") {
            base["Content-Length"] = total.toString()
            writeStatus(out, 200, "OK", base)
            return
        }
        var start = 0L
        var end = total - 1L
        var partial = false
        if (!rangeHeader.isNullOrBlank()) {
            val m = Regex("bytes=(\\d*)-(\\d*)").find(rangeHeader)
            if (m != null) {
                val s = m.groupValues[1]
                val e = m.groupValues[2]
                start = if (s.isEmpty()) (total - (e.toLongOrNull() ?: 0L)).coerceAtLeast(0L) else s.toLongOrNull() ?: 0L
                end = if (e.isEmpty()) total - 1L else (e.toLongOrNull() ?: (total - 1L)).coerceAtMost(total - 1L)
                if (start >= total || start > end) {
                    base["Content-Range"] = "bytes */$total"
                    writeStatus(out, 416, "Range Not Satisfiable", base)
                    return
                }
                partial = true
            }
        }
        val len = end - start + 1L
        base["Content-Length"] = len.toString()
        if (partial) base["Content-Range"] = "bytes $start-$end/$total"
        writeStatus(out, if (partial) 206 else 200, if (partial) "Partial Content" else "OK", base)
        RandomAccessFile(file, "r").use { raf ->
            raf.seek(start)
            val buf = ByteArray(32768)
            var left = len
            while (left > 0) {
                val n = raf.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
                if (n <= 0) break
                out.write(buf, 0, n)
                left -= n
            }
            out.flush()
        }
    }

    fun dispatch(action: String, payloadJson: String, onDone: (String) -> Unit) {
        apiPool.execute {
            val out = try {
                val payload = if (payloadJson.isBlank()) JSONObject() else JSONObject(payloadJson)
                val data: Any = when (action) {
                    "config" -> publicConfig()
                    "save" -> saveConfig(payload)
                    "baiduDeviceStart" -> baiduStartDeviceAuth(payload.optString("appKey"), payload.optString("secretKey"))
                    "baiduDevicePoll" -> baiduPollDeviceAuth(payload.getString("deviceCode"))
                    "list" -> {
                        val mode = prefs.getString("mode", "baidu") ?: "baidu"
                        if (mode == "webdav") listWebDav(payload.optString("dir")) else listBaidu(payload.optString("dir"))
                    }
                    "search" -> {
                        val mode = prefs.getString("mode", "baidu") ?: "baidu"
                        if (mode == "webdav") searchWebDav(payload.optString("keyword"), payload.optString("dir"))
                        else searchBaidu(payload.optString("keyword"), payload.optString("dir"))
                    }
                    "clearCache" -> clearCache()
                    "openExternal" -> {
                        val url = payload.getString("url")
                        require(url.startsWith("http://", true) || url.startsWith("https://", true)) { "仅支持打开 http/https 链接" }
                        appContext.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                        JSONObject().put("ok", true)
                    }
                    else -> throw IllegalArgumentException("未知网盘操作：$action")
                }
                JSONObject().put("ok", true).put("data", data).toString()
            } catch (e: Exception) {
                JSONObject().put("ok", false).put("error", e.message ?: "网盘请求失败").toString()
            }
            onDone(out)
        }
    }
}
