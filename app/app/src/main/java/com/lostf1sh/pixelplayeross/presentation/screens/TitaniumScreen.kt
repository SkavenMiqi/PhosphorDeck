package com.lostf1sh.pixelplayeross.presentation.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.media3.common.util.UnstableApi
import coil.compose.AsyncImage
import com.lostf1sh.pixelplayeross.data.model.Song
import com.lostf1sh.pixelplayeross.presentation.viewmodel.MainViewModel
import com.lostf1sh.pixelplayeross.presentation.viewmodel.PlayerViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.util.Locale

private val Chassis = Color(0xFF050607)
private val Panel = Color(0xFF111518)
private val Glass = Color(0xFF030C0C)
private val Orange = Color(0xFFFF650D)
private val Cyan = Color(0xFF00EAC3)
private val Steel = Color(0xFF424B4F)
private val Muted = Color(0xFF85918F)
private val White = Color(0xFFE4E9E5)
private val Edge = RoundedCornerShape(2.dp)

private data class Record(val key: String, val title: String, val artist: String, val tracks: List<Song>)

/** Independent instrument front panel; scanning, persistence and playback stay upstream. */
@androidx.annotation.OptIn(UnstableApi::class)
@Composable
fun TitaniumScreen(player: PlayerViewModel, main: MainViewModel, onOpenOriginal: () -> Unit) {
    val songs by player.allSongsFlow.collectAsStateWithLifecycle()
    val playback by player.stablePlayerState.collectAsStateWithLifecycle()
    val position by player.currentPlaybackPosition.collectAsStateWithLifecycle()
    val library by player.playerUiState.collectAsStateWithLifecycle()
    var tab by rememberSaveable { mutableIntStateOf(0) }
    var selectedRecord by rememberSaveable { mutableStateOf<String?>(null) }
    var query by rememberSaveable { mutableStateOf("") }
    var descending by rememberSaveable { mutableStateOf(false) }
    val records by produceState<List<Record>>(emptyList(), songs) {
        value = withContext(Dispatchers.Default) {
            songs.filter { it.navidromeId == null && it.jellyfinId == null }
                .groupBy { "${it.albumId}|${it.albumArtist ?: it.artist}" }
                .map { (key, tracks) ->
                    Record(key, tracks.first().album.ifBlank { "未知专辑" },
                        tracks.first().albumArtist ?: tracks.first().displayArtist,
                        tracks.sortedWith(compareBy<Song> { it.discNumber ?: 1 }
                            .thenBy { it.trackNumber }.thenBy { it.title }))
                }.sortedBy { it.title.lowercase(Locale.ROOT) }
        }
    }
    val visibleRecords = remember(records, query, descending) {
        records.filter { query.isBlank() || it.title.contains(query, true) || it.artist.contains(query, true) }
            .let { if (descending) it.reversed() else it }
    }
    val selected = records.firstOrNull { it.key == selectedRecord }
    val visibleSongs = remember(records, selected, query) {
        (selected?.tracks ?: records.flatMap { it.tracks }).filter {
            query.isBlank() || it.title.contains(query, true) || it.displayArtist.contains(query, true)
        }
    }
    LaunchedEffect(Unit) { player.loadSongsIfNeeded() }
    DisposableEffect(tab) {
        player.setSliderUiMounted(tab == 2)
        onDispose { player.setSliderUiMounted(false) }
    }
    BackHandler(selectedRecord != null || tab != 0) {
        if (selectedRecord != null) selectedRecord = null else tab = 0
    }

    Column(Modifier.fillMaxSize().background(Chassis).safeDrawingPadding().padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)) {
        HardwarePanel {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically) {
                Column {
                    InstrumentText("TITANIUM / AUDIO SYSTEM", Orange, 11)
                    Text("黑钛 · 本地音乐", color = White, fontSize = 21.sp, fontWeight = FontWeight.Light)
                }
                Column(horizontalAlignment = Alignment.End) {
                    InstrumentText(if (playback.isPlaying) "● PLAYBACK" else "● STANDBY", Cyan, 10)
                    InstrumentText("LOCAL / OFFLINE", Muted, 9)
                }
            }
        }
        Row(Modifier.fillMaxWidth().background(Glass).border(1.dp, Steel).padding(10.dp),
            horizontalArrangement = Arrangement.SpaceBetween) {
            InstrumentText("LIBRARY BUS / 音乐资料库", Cyan, 10)
            InstrumentText("${records.size} ALB / ${records.sumOf { it.tracks.size }} TRK", Muted, 10)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            listOf("01 专辑", "02 曲目", "03 播放").forEachIndexed { index, title ->
                HardwareKey(title, Modifier.weight(1f), active = tab == index) {
                    tab = index; selectedRecord = null; query = ""
                }
            }
        }

        if (tab == 2) {
            Column(Modifier.weight(1f).fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                HardwarePanel(Modifier.weight(1f)) {
                    InstrumentText("DIGITAL AUDIO TRANSPORT / 01", Muted, 10)
                    Spacer(Modifier.height(12.dp))
                    Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) {
                        Cover(playback.currentSong, Modifier.fillMaxHeight().aspectRatio(1f, matchHeightConstraintsFirst = true))
                    }
                    Spacer(Modifier.height(16.dp))
                    Text(playback.currentSong?.title ?: "等待播放", color = White, fontSize = 22.sp,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(playback.currentSong?.displayArtist ?: "从专辑架选择一张唱片", color = Muted, fontSize = 13.sp)
                    Spacer(Modifier.height(12.dp))
                    InstrumentText(playback.currentSong?.let {
                        listOfNotNull(it.mimeType?.substringAfter('/'), it.sampleRate?.let { hz -> "${hz / 1000f} kHz" },
                            it.bitrate?.let { rate -> "${rate / 1000} kbps" }).joinToString(" / ")
                    } ?: "LOCAL FILE • NO STREAMING", Cyan, 10)
                }
                HardwarePanel {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        InstrumentText(timecode(position), Orange, 30)
                        InstrumentText(timecode(playback.totalDuration), Muted, 14)
                    }
                    var dragPosition by remember { mutableStateOf<Float?>(null) }
                    val duration = playback.totalDuration.coerceAtLeast(1L)
                    Slider(value = dragPosition ?: position.toFloat().coerceIn(0f, duration.toFloat()),
                        onValueChange = { dragPosition = it },
                        onValueChangeFinished = { dragPosition?.let { player.seekTo(it.toLong()) }; dragPosition = null },
                        enabled = playback.currentSong != null,
                        valueRange = 0f..duration.toFloat(),
                        colors = SliderDefaults.colors(thumbColor = Orange, activeTrackColor = Cyan, inactiveTrackColor = Steel))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        HardwareKey("|◀", Modifier.weight(1f), enabled = playback.currentSong != null, description = "上一曲") { player.previousSong() }
                        HardwareKey(if (playback.isPlaying) "PAUSE / 暂停" else "PLAY / 播放", Modifier.weight(2f),
                            active = true, enabled = playback.currentSong != null) { player.playPause() }
                        HardwareKey("▶|", Modifier.weight(1f), enabled = playback.currentSong != null, description = "下一曲") { player.nextSong() }
                    }
                    Spacer(Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        HardwareKey("SHUFFLE", Modifier.weight(1f), playback.isShuffleEnabled) { player.toggleShuffle() }
                        HardwareKey("队列 / ${library.currentPlaybackQueue.size}", Modifier.weight(1f)) { tab = 3 }
                    }
                }
            }
        } else {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    InstrumentText(if (tab == 3) "PLAY QUEUE" else if (selected != null) "ALBUM CONTENTS" else "RECORD COLLECTION", Orange, 10)
                    Text(if (tab == 3) "当前播放队列" else selected?.title ?: if (tab == 0) "我的专辑架" else "全部曲目",
                        color = White, fontSize = 22.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                if (selected != null) {
                    TextButton(onClick = { selectedRecord = null }) { Text("返回", color = Cyan) }
                    TextButton(onClick = { selected.tracks.firstOrNull()?.let { player.playSongs(selected.tracks, it, selected.title); tab = 2 } }) {
                        Text("整张播放", color = Orange)
                    }
                } else if (tab == 0) {
                    TextButton(onClick = { descending = !descending }) { Text(if (descending) "Z → A" else "A → Z", color = Cyan) }
                }
            }
            if (tab != 3) {
                OutlinedTextField(query, { query = it }, modifier = Modifier.fillMaxWidth(), singleLine = true,
                    placeholder = { Text("检索专辑 / 艺术家 / 曲目", color = Muted, fontSize = 13.sp) },
                    shape = Edge, colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = Cyan,
                        unfocusedBorderColor = Steel, focusedTextColor = White, unfocusedTextColor = White, cursorColor = Orange))
            }
            Box(Modifier.weight(1f).fillMaxWidth()) {
                if (records.isEmpty() && tab != 3) {
                    Column(Modifier.align(Alignment.Center).padding(24.dp), horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        InstrumentText(if (library.isSyncingLibrary || library.isLoadingLibrary) "SCANNING LOCAL MEDIA…" else "NO RECORDS DETECTED", Cyan, 14)
                        Text("将音乐放入手机 Music 文件夹，再扫描音乐库。\n需要允许读取音频文件。", color = Muted, fontSize = 14.sp)
                        HardwareKey("SCAN / 扫描音乐") { main.startSync() }
                        HardwareKey("音乐库设置") { onOpenOriginal() }
                    }
                } else if (tab == 0 && selected == null) {
                    LazyVerticalGrid(columns = GridCells.Adaptive(145.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(visibleRecords, key = { it.key }) { record ->
                            HardwarePanel(Modifier.clickable { selectedRecord = record.key; query = "" }) {
                                Cover(record.tracks.first(), Modifier.fillMaxWidth().aspectRatio(1f))
                                Spacer(Modifier.height(9.dp))
                                Text(record.title, color = White, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(record.artist, color = Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Spacer(Modifier.height(8.dp))
                                InstrumentText("${record.tracks.size.toString().padStart(2, '0')} TRACKS / ${record.tracks.first().year.takeIf { it > 0 } ?: "----"}", Cyan, 9)
                            }
                        }
                    }
                } else {
                    val trackList = if (tab == 3) library.currentPlaybackQueue else visibleSongs
                    if (trackList.isEmpty()) Text("没有匹配曲目", color = Muted, modifier = Modifier.align(Alignment.Center))
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(trackList.size, key = { "${it}:${trackList[it].id}" }) { index ->
                            val song = trackList[index]
                            val active = song.id == playback.currentSong?.id
                            Row(Modifier.fillMaxWidth().background(if (active) Glass else Panel)
                                .border(1.dp, if (active) Cyan else Steel)
                                .clickable { player.playSongs(trackList, song, selected?.title ?: "本地音乐"); tab = 2 }
                                .padding(10.dp), verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                InstrumentText((index + 1).toString().padStart(2, '0'), if (active) Orange else Muted, 13)
                                Column(Modifier.weight(1f)) {
                                    Text(song.title, color = if (active) Cyan else White, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(song.displayArtist, color = Muted, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                InstrumentText(timecode(song.duration), Muted, 10)
                            }
                        }
                    }
                }
            }
            playback.currentSong?.let { song ->
                HardwarePanel {
                    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Cover(song, Modifier.size(44.dp).clickable { tab = 2 })
                        Column(Modifier.weight(1f).clickable { tab = 2 }) {
                            InstrumentText("NOW PLAYING / ${timecode(position)}", Cyan, 9)
                            Text(song.title, color = White, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        HardwareKey(if (playback.isPlaying) "Ⅱ" else "▶", description = if (playback.isPlaying) "暂停" else "播放") { player.playPause() }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically) {
            InstrumentText("BT—01 / PERSONAL AUDIO", Muted, 9)
            TextButton(onClick = onOpenOriginal, contentPadding = PaddingValues(0.dp), modifier = Modifier.height(32.dp)) {
                InstrumentText("设置 / ADVANCED →", Cyan, 10)
            }
        }
    }
}

@Composable
private fun HardwarePanel(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(modifier.fillMaxWidth().clip(Edge)
        .background(Brush.verticalGradient(listOf(Color(0xFF191F23), Panel, Color(0xFF0C0F10))))
        .border(1.dp, Steel, Edge).padding(12.dp), content = content)
}

@Composable
private fun InstrumentText(text: String, color: Color, size: Int) {
    Text(text, color = color, fontSize = size.sp, fontFamily = FontFamily.Monospace, letterSpacing = 0.7.sp)
}

@Composable
private fun HardwareKey(text: String, modifier: Modifier = Modifier, active: Boolean = false,
    enabled: Boolean = true, description: String = text, onClick: () -> Unit) {
    Button(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, shape = Edge,
        border = androidx.compose.foundation.BorderStroke(1.dp, if (active) Orange else Steel),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
        colors = ButtonDefaults.buttonColors(containerColor = if (active) Color(0xFF351809) else Color(0xFF20272B),
            contentColor = if (active) Orange else White)) {
        Text(text, fontSize = 12.sp, fontFamily = FontFamily.Monospace,
            modifier = Modifier.then(Modifier.semanticsDescription(description)))
    }
}

private fun Modifier.semanticsDescription(description: String): Modifier = this.then(
    Modifier.semantics { contentDescription = description }
)

@Composable
private fun Cover(song: Song?, modifier: Modifier) {
    Box(modifier.clip(Edge).background(Glass).border(1.dp, Steel), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize().padding(12.dp)) {
            val radius = size.minDimension * 0.40f
            drawCircle(Steel, radius, style = androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
            drawCircle(Steel.copy(alpha = 0.5f), radius * 0.8f, style = androidx.compose.ui.graphics.drawscope.Stroke(1.dp.toPx()))
            drawCircle(Orange, radius * 0.23f)
            drawCircle(Glass, radius * 0.06f)
            drawLine(Cyan.copy(alpha = 0.3f), Offset(0f, size.height - 2), Offset(size.width, size.height - 2))
        }
        if (song?.albumArtUriString != null) AsyncImage(model = song.albumArtUriString,
            contentDescription = "${song.album} 专辑封面", contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
    }
}

private fun timecode(ms: Long): String {
    val seconds = ms.coerceAtLeast(0) / 1000
    return "%02d:%02d".format(Locale.ROOT, seconds / 60, seconds % 60)
}
