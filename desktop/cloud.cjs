const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');
const { URL } = require('node:url');

const AUDIO_EXTS = new Set([
  '.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.opus',
  '.wma', '.ape', '.alac', '.aiff', '.aif', '.wv', '.dff', '.dsf',
]);
const COVER_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const COVER_PRIORITY = ['cover', 'folder', 'front', 'album', 'artwork', 'folder_cover'];
const MIME_BY_EXT = {
  '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav',
  '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg',
  '.opus': 'audio/opus', '.wma': 'audio/x-ms-wma', '.ape': 'audio/x-ape',
  '.aiff': 'audio/aiff', '.aif': 'audio/aiff', '.wv': 'audio/wavpack',
  '.alac': 'audio/mp4', '.dff': 'audio/dsd', '.dsf': 'audio/dsd',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};
const BAIDU_UA = 'pan.baidu.com';

function isAudioName(name) {
  return AUDIO_EXTS.has(path.extname(name || '').toLowerCase());
}
function isCoverName(name) {
  return COVER_EXTS.has(path.extname(name || '').toLowerCase());
}
function coverRank(name) {
  const stem = path.basename(name || '', path.extname(name || '')).toLowerCase();
  const idx = COVER_PRIORITY.indexOf(stem);
  return idx >= 0 ? idx : 99;
}
function decodeTextBuffer(buf) {
  if (!buf || !buf.length) return '';
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  const utf8 = buf.toString('utf8');
  if (!utf8.includes('\uFFFD')) return utf8;
  try { return new TextDecoder('gb18030').decode(buf); } catch { return utf8; }
}
function parseCueTimestamp(raw) {
  const m = String(raw || '').trim().match(/^(\d+):(\d+):(\d+)$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]) + Number(m[3]) / 75;
}
function parseCueSheet(text, cueFilename, dirTracks) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  let albumTitle = path.basename(cueFilename, path.extname(cueFilename));
  let albumArtist = '';
  let currentFile = '';
  let currentTrack = null;
  const rawTracks = [];
  const unquote = s => String(s || '').trim().replace(/^"(.*)"$/, '$1').trim();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    let m;
    if ((m = line.match(/^FILE\s+(?:"([^"]+)"|(\S+))/i))) {
      currentFile = m[1] || m[2] || '';
      currentTrack = null;
    } else if ((m = line.match(/^TRACK\s+(\d+)\s+AUDIO/i))) {
      currentTrack = { number: Number(m[1]), file: currentFile, title: '', artist: '', start: null };
      rawTracks.push(currentTrack);
    } else if ((m = line.match(/^TITLE\s+(.+)$/i))) {
      if (currentTrack) currentTrack.title = unquote(m[1]);
      else albumTitle = unquote(m[1]) || albumTitle;
    } else if ((m = line.match(/^PERFORMER\s+(.+)$/i))) {
      if (currentTrack) currentTrack.artist = unquote(m[1]);
      else albumArtist = unquote(m[1]);
    } else if (currentTrack && (m = line.match(/^INDEX\s+01\s+(\d+:\d+:\d+)/i))) {
      currentTrack.start = parseCueTimestamp(m[1]);
    }
  }
  const valid = rawTracks.filter(t => t.start !== null);
  if (!valid.length || !dirTracks.length) return [];
  const findAudio = fileRef => {
    const refBase = path.basename(String(fileRef || '').replaceAll('\\', '/')).toLowerCase();
    const refStem = refBase.replace(/\.[^.]+$/, '');
    const cueStem = path.basename(cueFilename, path.extname(cueFilename)).toLowerCase();
    return dirTracks.find(t => (t.filename || '').toLowerCase() === refBase)
      || dirTracks.find(t => path.basename(t.filename || '', path.extname(t.filename || '')).toLowerCase() === refStem)
      || dirTracks.find(t => path.basename(t.filename || '', path.extname(t.filename || '')).toLowerCase() === cueStem)
      || (dirTracks.length === 1 ? dirTracks[0] : null);
  };
  const out = [];
  for (let i = 0; i < valid.length; i++) {
    const cur = valid[i];
    const source = findAudio(cur.file);
    if (!source) continue;
    const next = valid[i + 1];
    const sameFileNext = next && findAudio(next.file)?.path === source.path ? next : null;
    const end = sameFileNext ? sameFileNext.start : null;
    const duration = end !== null && end > cur.start ? end - cur.start : 0;
    const cueKey = `${source.folder}/${cueFilename}`;
    out.push({
      ...source,
      path: `${source.path}#cue:${String(cur.number).padStart(2, '0')}`,
      sourceId: source.path,
      cueKey,
      start: cur.start,
      end,
      duration,
      title: cur.title || `第 ${String(cur.number).padStart(2, '0')} 轨`,
      artist: cur.artist || albumArtist || source.artist,
      albumArtist: albumArtist || source.albumArtist,
      album: albumTitle || source.album,
      format: `CUE·${source.format || 'AUDIO'}`,
      track: cur.number,
    });
  }
  return out;
}
function mimeFor(name) {
  return MIME_BY_EXT[path.extname(name || '').toLowerCase()] || 'audio/mpeg';
}
function normalizeDir(dir) {
  let clean = String(dir || '/').trim().replaceAll('\\', '/');
  if (!clean.startsWith('/')) clean = '/' + clean;
  clean = clean.replace(/\/+/g, '/');
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  return clean;
}
function parseTrackMeta(filename, folderPath) {
  const ext = path.extname(filename);
  const stem = filename.slice(0, filename.length - ext.length).trim() || filename;
  const folderName = normalizeDir(folderPath).split('/').filter(Boolean).at(-1) || '网盘音乐';
  let title = stem;
  let artist = folderName;
  const numbered = stem.replace(/^\d{1,3}[\s._-]+/, '');
  const split = numbered.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (split) {
    artist = split[1].trim() || folderName;
    title = split[2].trim() || numbered;
  } else {
    title = numbered || stem;
  }
  return {
    title,
    artist,
    albumArtist: artist,
    album: folderName,
    ext: ext.toLowerCase(),
    format: ext.replace(/^\./, '').toUpperCase(),
  };
}
function decodeXmlEntities(text) {
  return String(text || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}
function parseWebDavPropfind(xml, requestUrl, requestedDir) {
  const baseUrl = new URL(requestUrl);
  const reqPath = decodeURIComponent(baseUrl.pathname).replace(/\/+$/, '') || '/';
  const blocks = xml.match(/<(?:[a-zA-Z0-9_-]+:)?response\b[\s\S]*?<\/(?:[a-zA-Z0-9_-]+:)?response>/gi) || [];
  const folders = [];
  const files = [];
  const seen = new Set();
  for (const block of blocks) {
    const hrefMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?href\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?href>/i);
    if (!hrefMatch) continue;
    const rawHref = decodeXmlEntities(hrefMatch[1].trim());
    let entryUrl;
    try { entryUrl = new URL(rawHref, baseUrl); } catch { continue; }
    const decodedPath = decodeURIComponent(entryUrl.pathname).replace(/\/+$/, '') || '/';
    if (decodedPath === reqPath || seen.has(decodedPath)) continue;
    seen.add(decodedPath);
    const isDir = /<(?:[a-zA-Z0-9_-]+:)?collection\b/i.test(block) || rawHref.endsWith('/');
    const name = decodedPath.split('/').filter(Boolean).at(-1);
    if (!name) continue;
    const lenMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?getcontentlength\b[^>]*>(\d+)<\/(?:[a-zA-Z0-9_-]+:)?getcontentlength>/i);
    const modMatch = block.match(/<(?:[a-zA-Z0-9_-]+:)?getlastmodified\b[^>]*>([\s\S]*?)<\/(?:[a-zA-Z0-9_-]+:)?getlastmodified>/i);
    const size = lenMatch ? Number(lenMatch[1]) : 0;
    const mtime = modMatch ? Math.floor(Date.parse(modMatch[1].trim()) / 1000) || 0 : 0;
    const relPath = normalizeDir((requestedDir === '/' ? '' : requestedDir) + '/' + name);
    if (isDir) {
      folders.push({ name, path: relPath, mtime });
    } else if (isAudioName(name) || isCoverName(name) || name.toLowerCase().endsWith('.cue')) {
      files.push({ name, path: relPath, remoteUrl: entryUrl.toString(), size, mtime });
    }
  }
  const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
  folders.sort((a, b) => collator.compare(a.name, b.name));
  files.sort((a, b) => collator.compare(a.name, b.name));
  return { folders, files };
}
function fetchJson(urlStr, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, {
      method: options.method || 'GET',
      headers: options.headers || {},
      timeout: options.timeout || 15000,
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        if (options.rawText) return resolve({ status: res.statusCode, headers: res.headers, text: raw });
        try { resolve({ status: res.statusCode, headers: res.headers, data: JSON.parse(raw) }); }
        catch { reject(new Error(`接口返回无效数据 (HTTP ${res.statusCode})`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('请求超时')));
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}
function openUpstreamStream(urlStr, headers = {}, redirectsLeft = 6) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(u, { method: 'GET', headers, timeout: 25000 }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirectsLeft <= 0) return reject(new Error('重定向次数过多'));
        const nextUrl = new URL(res.headers.location, u);
        const nextHeaders = { ...headers };
        // Never leak Basic/Bearer credentials to third-party redirect hosts.
        if (nextUrl.origin !== u.origin) delete nextHeaders.Authorization;
        return resolve(openUpstreamStream(nextUrl.toString(), nextHeaders, redirectsLeft - 1));
      }
      resolve({ res, req, finalUrl: u.toString() });
    });
    req.on('timeout', () => req.destroy(new Error('网盘音频流连接超时')));
    req.on('error', reject);
    req.end();
  });
}

class MusicCloud {
  constructor(configFile, cacheDir) {
    this.configFile = configFile;
    this.cacheDir = cacheDir;
    this.token = crypto.randomBytes(16).toString('hex');
    this.port = 0;
    this.server = null;
    this.dlinkCache = new Map();
    this.activeCaches = new Set();
    this.lastTrackId = '';
    this.trackIndex = new Map();
    this.config = this.loadConfig();
    fs.mkdirSync(this.cacheDir, { recursive: true });
  }
  defaultConfig() {
    return {
      mode: 'baidu',
      baiduAppKey: '',
      baiduSecretKey: '',
      baiduAccessToken: '',
      baiduRefreshToken: '',
      baiduExpiresAt: 0,
      baiduRoot: '/Music',
      baiduAccount: '',
      webdavUrl: '',
      webdavUser: '',
      webdavPassword: '',
      webdavRoot: '/',
      cacheMode: 'single',
      cacheMaxMb: 2048,
    };
  }
  loadConfig() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.configFile, 'utf8'));
      return { ...this.defaultConfig(), ...(saved && typeof saved === 'object' ? saved : {}) };
    } catch {
      return this.defaultConfig();
    }
  }
  saveConfig() {
    fs.mkdirSync(path.dirname(this.configFile), { recursive: true });
    fs.writeFileSync(this.configFile, JSON.stringify(this.config, null, 2));
  }
  cacheStats() {
    let bytes = 0;
    let count = 0;
    try {
      for (const name of fs.readdirSync(this.cacheDir)) {
        if (name.endsWith('.part')) continue;
        const stat = fs.statSync(path.join(this.cacheDir, name));
        if (stat.isFile()) { bytes += stat.size; count++; }
      }
    } catch {}
    return { cacheBytes: bytes, cacheCount: count };
  }
  publicConfig() {
    const c = this.config;
    const connected = c.mode === 'baidu' ? Boolean(c.baiduAccessToken) : Boolean(c.webdavUrl);
    return {
      mode: c.mode,
      baiduAppKey: c.baiduAppKey,
      hasBaiduSecret: Boolean(c.baiduSecretKey),
      hasBaiduToken: Boolean(c.baiduAccessToken),
      hasBaiduRefresh: Boolean(c.baiduRefreshToken),
      baiduRoot: normalizeDir(c.baiduRoot),
      baiduAccount: c.baiduAccount,
      webdavUrl: c.webdavUrl,
      webdavUser: c.webdavUser,
      hasWebdavPassword: Boolean(c.webdavPassword),
      webdavRoot: normalizeDir(c.webdavRoot),
      cacheMode: c.cacheMode || 'single',
      cacheMaxMb: c.cacheMaxMb,
      connected,
      proxyPort: this.port,
      ...this.cacheStats(),
    };
  }
  async save(input = {}) {
    const c = this.config;
    if (input.mode === 'baidu' || input.mode === 'webdav') c.mode = input.mode;
    if (typeof input.baiduAppKey === 'string') c.baiduAppKey = input.baiduAppKey.trim();
    if (typeof input.baiduSecretKey === 'string' && input.baiduSecretKey.trim()) c.baiduSecretKey = input.baiduSecretKey.trim();
    if (input.clearBaiduSecret) c.baiduSecretKey = '';
    if (typeof input.baiduAccessToken === 'string' && input.baiduAccessToken.trim()) {
      c.baiduAccessToken = input.baiduAccessToken.trim();
      c.baiduExpiresAt = 0;
      this.dlinkCache.clear();
    }
    if (input.clearBaiduToken) { c.baiduAccessToken = ''; c.baiduRefreshToken = ''; c.baiduAccount = ''; this.dlinkCache.clear(); }
    if (typeof input.baiduRefreshToken === 'string' && input.baiduRefreshToken.trim()) c.baiduRefreshToken = input.baiduRefreshToken.trim();
    if (typeof input.baiduRoot === 'string') c.baiduRoot = normalizeDir(input.baiduRoot);
    if (typeof input.webdavUrl === 'string') {
      const cleaned = input.webdavUrl.trim().replace(/\/+$/, '');
      if (cleaned && !/^https?:\/\//i.test(cleaned)) throw new Error('WebDAV 地址需以 http:// 或 https:// 开头');
      c.webdavUrl = cleaned;
    }
    if (typeof input.webdavUser === 'string') c.webdavUser = input.webdavUser.trim();
    if (typeof input.webdavPassword === 'string' && input.webdavPassword !== '') c.webdavPassword = input.webdavPassword;
    if (input.clearWebdavPassword) c.webdavPassword = '';
    if (typeof input.webdavRoot === 'string') c.webdavRoot = normalizeDir(input.webdavRoot);
    if (['stream', 'single', 'lru'].includes(input.cacheMode)) c.cacheMode = input.cacheMode;
    if (Number.isFinite(Number(input.cacheMaxMb))) c.cacheMaxMb = Math.max(64, Math.min(8192, Math.round(Number(input.cacheMaxMb))));
    this.saveConfig();
    if (c.mode === 'baidu' && c.baiduAccessToken) {
      await this.fetchBaiduUser().catch(() => {});
    }
    return this.publicConfig();
  }
  async fetchBaiduUser() {
    if (!this.config.baiduAccessToken) return;
    const url = `https://pan.baidu.com/rest/2.0/xpan/nas?method=uinfo&access_token=${encodeURIComponent(this.config.baiduAccessToken)}`;
    const { data } = await fetchJson(url, { headers: { 'User-Agent': BAIDU_UA } });
    if (data && !data.errno && (data.baidu_name || data.netdisk_name)) {
      this.config.baiduAccount = data.netdisk_name || data.baidu_name;
      this.saveConfig();
    }
  }
  async baiduStartDeviceAuth(appKey, secretKey) {
    const key = (appKey || this.config.baiduAppKey || '').trim();
    const secret = (secretKey || this.config.baiduSecretKey || '').trim();
    if (!key) throw new Error('请先填写百度网盘开放平台 AppKey');
    if (appKey) this.config.baiduAppKey = key;
    if (secretKey) this.config.baiduSecretKey = secret;
    this.saveConfig();
    const url = `https://openapi.baidu.com/oauth/2.0/device/code?response_type=device_code&client_id=${encodeURIComponent(key)}&scope=basic,netdisk`;
    const { data } = await fetchJson(url);
    if (data.error) throw new Error(data.error_description || data.error);
    let qrcodeDataUrl = '';
    if (data.qrcode_url && /^https:\/\//i.test(data.qrcode_url)) {
      qrcodeDataUrl = await new Promise(resolve => {
        https.get(data.qrcode_url, { timeout: 8000 }, res => {
          if (res.statusCode !== 200) { res.resume(); return resolve(''); }
          const chunks = [];
          let total = 0;
          res.on('data', c => { total += c.length; if (total <= 512000) chunks.push(c); });
          res.on('end', () => {
            if (!chunks.length || total > 512000) return resolve('');
            const mime = (res.headers['content-type'] || 'image/png').split(';')[0];
            resolve(`data:${mime};base64,${Buffer.concat(chunks).toString('base64')}`);
          });
        }).on('error', () => resolve('')).on('timeout', function () { this.destroy(); resolve(''); });
      });
    }
    return {
      deviceCode: data.device_code,
      userCode: data.user_code,
      verificationUrl: data.verification_url,
      qrcodeUrl: data.qrcode_url,
      qrcodeDataUrl,
      expiresIn: data.expires_in || 300,
      interval: data.interval || 5,
    };
  }
  async baiduPollDeviceAuth(deviceCode) {
    const key = this.config.baiduAppKey;
    const secret = this.config.baiduSecretKey;
    if (!key || !secret) throw new Error('设备码授权需要同时填写 AppKey 和 SecretKey');
    const url = `https://openapi.baidu.com/oauth/2.0/token?grant_type=device_token&code=${encodeURIComponent(deviceCode)}&client_id=${encodeURIComponent(key)}&client_secret=${encodeURIComponent(secret)}`;
    const { data } = await fetchJson(url);
    if (data.error === 'authorization_pending' || data.error === 'slow_down') {
      return { pending: true };
    }
    if (data.error) throw new Error(data.error_description || data.error);
    this.config.mode = 'baidu';
    this.config.baiduAccessToken = data.access_token;
    if (data.refresh_token) this.config.baiduRefreshToken = data.refresh_token;
    if (data.expires_in) this.config.baiduExpiresAt = Date.now() + data.expires_in * 1000;
    this.dlinkCache.clear();
    this.saveConfig();
    await this.fetchBaiduUser().catch(() => {});
    return { pending: false, config: this.publicConfig() };
  }
  async refreshBaiduToken() {
    const { baiduRefreshToken, baiduAppKey, baiduSecretKey } = this.config;
    if (!baiduRefreshToken || !baiduAppKey || !baiduSecretKey) return false;
    const url = `https://openapi.baidu.com/oauth/2.0/token?grant_type=refresh_token&refresh_token=${encodeURIComponent(baiduRefreshToken)}&client_id=${encodeURIComponent(baiduAppKey)}&client_secret=${encodeURIComponent(baiduSecretKey)}`;
    const { data } = await fetchJson(url);
    if (data.error || !data.access_token) return false;
    this.config.baiduAccessToken = data.access_token;
    if (data.refresh_token) this.config.baiduRefreshToken = data.refresh_token;
    if (data.expires_in) this.config.baiduExpiresAt = Date.now() + data.expires_in * 1000;
    this.dlinkCache.clear();
    this.saveConfig();
    return true;
  }
  async ensureBaiduToken() {
    if (!this.config.baiduAccessToken) throw new Error('尚未连接百度网盘，请先授权或填入 Access Token');
    if (this.config.baiduExpiresAt && Date.now() > this.config.baiduExpiresAt - 300000) {
      await this.refreshBaiduToken().catch(() => {});
    }
    return this.config.baiduAccessToken;
  }
  cachePathFor(trackId, ext) {
    const hash = crypto.createHash('sha256').update(trackId).digest('hex').slice(0, 32);
    const safeExt = AUDIO_EXTS.has((ext || '').toLowerCase()) ? ext.toLowerCase() : '.audio';
    return path.join(this.cacheDir, hash + safeExt);
  }
  coverCachePathFor(coverId, ext) {
    const dir = path.join(this.cacheDir, 'covers');
    fs.mkdirSync(dir, { recursive: true });
    const hash = crypto.createHash('sha256').update(coverId).digest('hex').slice(0, 32);
    const safeExt = COVER_EXTS.has((ext || '').toLowerCase()) ? ext.toLowerCase() : '.jpg';
    return path.join(dir, hash + safeExt);
  }
  streamUrlFor(trackId, ext) {
    return `http://127.0.0.1:${this.port}/stream?k=${this.token}&id=${encodeURIComponent(trackId)}&ext=${encodeURIComponent(ext || '')}`;
  }
  coverUrlFor(coverId, ext) {
    return `http://127.0.0.1:${this.port}/cover?k=${this.token}&id=${encodeURIComponent(coverId)}&ext=${encodeURIComponent(ext || '')}`;
  }
  async fetchSmallBuffer(trackId, maxBytes = 4 * 1024 * 1024) {
    const upstream = await this.resolveUpstream(trackId);
    const { res } = await openUpstreamStream(upstream.url, upstream.headers);
    if (res.statusCode < 200 || res.statusCode >= 300) { res.resume(); throw new Error(`HTTP ${res.statusCode}`); }
    const chunks = [];
    let total = 0;
    await new Promise((resolve, reject) => {
      res.on('data', c => {
        total += c.length;
        if (total <= maxBytes) chunks.push(c);
        else res.destroy(new Error('文件超出限制'));
      });
      res.on('end', resolve);
      res.on('error', reject);
    });
    return { buffer: Buffer.concat(chunks), contentType: res.headers['content-type'] || '' };
  }
  async expandCloudCues(cueItems, tracks) {
    if (!cueItems.length || !tracks.length) return tracks;
    const expanded = [];
    const consumedSources = new Set();
    for (const cue of cueItems.slice(0, 4)) {
      if (cue.size && cue.size > 262144) continue;
      try {
        const { buffer } = await this.fetchSmallBuffer(cue.id, 262144);
        const parts = parseCueSheet(decodeTextBuffer(buffer), cue.name, tracks);
        if (parts.length) {
          parts.forEach(p => { consumedSources.add(p.sourceId); expanded.push(p); });
        }
      } catch {}
    }
    if (!expanded.length) return tracks;
    return [...tracks.filter(t => !consumedSources.has(t.path)), ...expanded];
  }
  async list(dirInput) {
    await this.startProxy();
    if (this.config.mode === 'webdav') return this.listWebDav(dirInput);
    return this.listBaidu(dirInput);
  }
  async search(keyword, dirInput) {
    await this.startProxy();
    const q = String(keyword || '').trim();
    if (!q) throw new Error('请输入搜索关键词');
    if (this.config.mode === 'webdav') return this.searchWebDav(q, dirInput);
    return this.searchBaidu(q, dirInput);
  }
  async searchBaidu(keyword, dirInput, retried = false) {
    const token = await this.ensureBaiduToken();
    const dir = normalizeDir(dirInput || this.config.baiduRoot || '/');
    const url = `https://pan.baidu.com/rest/2.0/xpan/file?method=search&key=${encodeURIComponent(keyword)}&dir=${encodeURIComponent(dir)}&recursion=1&access_token=${encodeURIComponent(token)}`;
    const { data } = await fetchJson(url, { headers: { 'User-Agent': BAIDU_UA } });
    if ((data.errno === 111 || data.errno === -6) && !retried && await this.refreshBaiduToken()) {
      return this.searchBaidu(keyword, dir, true);
    }
    if (data.errno) throw new Error(`网盘搜索失败 (errno ${data.errno})`);
    const tracks = [];
    const items = Array.isArray(data.list) ? data.list : [];
    for (const item of items) {
      if (item.isdir === 1 || !isAudioName(item.server_filename)) continue;
      const itemPath = normalizeDir(item.path);
      const parentDir = itemPath.slice(0, itemPath.lastIndexOf('/')) || '/';
      const meta = parseTrackMeta(item.server_filename, parentDir);
      const id = `cloud:baidu:${item.fs_id}`;
      const cached = fs.existsSync(this.cachePathFor(id, meta.ext));
      const urlStr = this.streamUrlFor(id, meta.ext);
      const song = {
        path: id, sourceId: id, cloud: true, cloudProvider: 'baidu',
        fsid: String(item.fs_id), remotePath: itemPath,
        filename: item.server_filename, title: meta.title, artist: meta.artist,
        albumArtist: meta.albumArtist, album: meta.album, folder: parentDir,
        format: meta.format, ext: meta.ext, size: item.size || 0,
        mtime: item.server_mtime || 0, duration: 0, disc: 1, track: tracks.length + 1,
        uri: urlStr, url: urlStr, cached,
      };
      this.trackIndex.set(id, song);
      tracks.push(song);
    }
    return { mode: 'baidu', dir, keyword, tracks, ...this.cacheStats() };
  }
  async searchWebDav(keyword, dirInput) {
    const startDir = normalizeDir(dirInput || this.config.webdavRoot || '/');
    const q = keyword.toLowerCase();
    const queue = [{ dir: startDir, depth: 0 }];
    const visited = new Set();
    const tracks = [];
    while (queue.length && visited.size < 32 && tracks.length < 120) {
      const { dir, depth } = queue.shift();
      if (visited.has(dir)) continue;
      visited.add(dir);
      try {
        const listed = await this.listWebDav(dir, false);
        for (const t of listed.tracks) {
          if ((t.title + ' ' + t.artist + ' ' + t.filename + ' ' + t.folder).toLowerCase().includes(q)) {
            tracks.push(t);
          }
        }
        if (depth < 3) {
          for (const f of listed.folders) queue.push({ dir: f.path, depth: depth + 1 });
        }
      } catch {}
    }
    return { mode: 'webdav', dir: startDir, keyword, tracks, ...this.cacheStats() };
  }
  async listBaidu(dirInput, retried = false) {
    const token = await this.ensureBaiduToken();
    const dir = normalizeDir(dirInput || this.config.baiduRoot || '/');
    const url = `https://pan.baidu.com/rest/2.0/xpan/file?method=list&dir=${encodeURIComponent(dir)}&order=name&limit=1000&web=0&access_token=${encodeURIComponent(token)}`;
    const { data } = await fetchJson(url, { headers: { 'User-Agent': BAIDU_UA } });
    if ((data.errno === 111 || data.errno === -6) && !retried && await this.refreshBaiduToken()) {
      return this.listBaidu(dir, true);
    }
    if (data.errno) {
      const hints = {
        '-6': '百度网盘授权已失效，请重新登录或更新 Access Token',
        '-9': '目录不存在或无权访问（开放平台应用默认只能访问 /apps/应用名 目录）',
        '111': 'Access Token 已过期，请重新授权',
        '31066': '目录不存在',
      };
      throw new Error(hints[String(data.errno)] || `百度网盘接口错误 (errno ${data.errno})`);
    }
    const folders = [];
    const tracks = [];
    const covers = [];
    const cueItems = [];
    const items = Array.isArray(data.list) ? data.list : [];
    const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' });
    let trackNo = 0;
    for (const item of items) {
      if (item.isdir === 1) {
        folders.push({ name: item.server_filename, path: normalizeDir(item.path), mtime: item.server_mtime || 0 });
      } else if (isAudioName(item.server_filename)) {
        const meta = parseTrackMeta(item.server_filename, dir);
        const id = `cloud:baidu:${item.fs_id}`;
        const cached = fs.existsSync(this.cachePathFor(id, meta.ext));
        const urlStr = this.streamUrlFor(id, meta.ext);
        const song = {
          path: id, sourceId: id, cloud: true, cloudProvider: 'baidu',
          fsid: String(item.fs_id), remotePath: normalizeDir(item.path),
          filename: item.server_filename, title: meta.title, artist: meta.artist,
          albumArtist: meta.albumArtist, album: meta.album, folder: dir,
          format: meta.format, ext: meta.ext, size: item.size || 0,
          mtime: item.server_mtime || 0, duration: 0, disc: 1, track: ++trackNo,
          uri: urlStr, url: urlStr, cached,
        };
        this.trackIndex.set(id, song);
        tracks.push(song);
      } else if (isCoverName(item.server_filename) && (item.size || 0) <= 4 * 1024 * 1024) {
        covers.push({ name: item.server_filename, id: `cloud:baidu:${item.fs_id}`, ext: path.extname(item.server_filename).toLowerCase() });
      } else if ((item.server_filename || '').toLowerCase().endsWith('.cue')) {
        cueItems.push({ name: item.server_filename, id: `cloud:baidu:${item.fs_id}`, size: item.size || 0 });
      }
    }
    folders.sort((a, b) => collator.compare(a.name, b.name));
    tracks.sort((a, b) => collator.compare(a.filename, b.filename));
    covers.sort((a, b) => coverRank(a.name) - coverRank(b.name));
    const coverUrl = covers.length ? this.coverUrlFor(covers[0].id, covers[0].ext) : '';
    const finalTracks = await this.expandCloudCues(cueItems, tracks);
    finalTracks.forEach((song, i) => {
      song.track = song.cueKey ? song.track : i + 1;
      if (coverUrl) song.coverUrl = coverUrl;
    });
    return { mode: 'baidu', dir, coverUrl, folders, tracks: finalTracks, ...this.cacheStats() };
  }
  webdavAuthHeader() {
    const { webdavUser, webdavPassword } = this.config;
    if (!webdavUser && !webdavPassword) return {};
    if (!webdavUser && /^Bearer\s+/i.test(webdavPassword)) return { Authorization: webdavPassword };
    return { Authorization: 'Basic ' + Buffer.from(`${webdavUser}:${webdavPassword}`, 'utf8').toString('base64') };
  }
  webdavTargetUrl(remotePath) {
    const base = this.config.webdavUrl;
    if (!base) throw new Error('尚未配置 WebDAV / AList 地址');
    const clean = normalizeDir(remotePath);
    const encoded = clean.split('/').map(seg => encodeURIComponent(seg)).join('/');
    return base + (encoded === '/' ? '/' : encoded);
  }
  async listWebDav(dirInput, expandCues = true) {
    const dir = normalizeDir(dirInput || this.config.webdavRoot || '/');
    const url = this.webdavTargetUrl(dir).replace(/\/?$/, '/');
    const headers = { Depth: '1', ...this.webdavAuthHeader() };
    const { status, text } = await fetchJson(url, { method: 'PROPFIND', headers, rawText: true });
    if (status === 401 || status === 403) throw new Error('WebDAV 认证失败，请检查用户名与密码');
    if (status < 200 || status >= 300) throw new Error(`WebDAV 目录读取失败 (HTTP ${status})`);
    const parsed = parseWebDavPropfind(text, url, dir);
    const tracks = [];
    const covers = [];
    const cueItems = [];
    for (const item of parsed.files) {
      const id = `cloud:webdav:${item.path}`;
      if (isAudioName(item.name)) {
        const meta = parseTrackMeta(item.name, dir);
        const cached = fs.existsSync(this.cachePathFor(id, meta.ext));
        const urlStr = this.streamUrlFor(id, meta.ext);
        const song = {
          path: id, sourceId: id, cloud: true, cloudProvider: 'webdav',
          remotePath: item.path, remoteUrl: item.remoteUrl, filename: item.name,
          title: meta.title, artist: meta.artist, albumArtist: meta.albumArtist,
          album: meta.album, folder: dir, format: meta.format, ext: meta.ext,
          size: item.size || 0, mtime: item.mtime || 0, duration: 0, disc: 1, track: tracks.length + 1,
          uri: urlStr, url: urlStr, cached,
        };
        this.trackIndex.set(id, song);
        tracks.push(song);
      } else if (isCoverName(item.name) && (item.size || 0) <= 4 * 1024 * 1024) {
        this.trackIndex.set(id, { remoteUrl: item.remoteUrl });
        covers.push({ name: item.name, id, ext: path.extname(item.name).toLowerCase() });
      } else if (item.name.toLowerCase().endsWith('.cue')) {
        this.trackIndex.set(id, { remoteUrl: item.remoteUrl });
        cueItems.push({ name: item.name, id, size: item.size || 0 });
      }
    }
    covers.sort((a, b) => coverRank(a.name) - coverRank(b.name));
    const coverUrl = covers.length ? this.coverUrlFor(covers[0].id, covers[0].ext) : '';
    const finalTracks = expandCues ? await this.expandCloudCues(cueItems, tracks) : tracks;
    finalTracks.forEach((song, i) => {
      song.track = song.cueKey ? song.track : i + 1;
      if (coverUrl) song.coverUrl = coverUrl;
    });
    return { mode: 'webdav', dir, coverUrl, folders: parsed.folders, tracks: finalTracks, ...this.cacheStats() };
  }
  async resolveBaiduDlink(fsid, retried = false) {
    const cached = this.dlinkCache.get(fsid);
    if (cached && cached.expiresAt > Date.now()) return cached.url;
    const token = await this.ensureBaiduToken();
    const url = `https://pan.baidu.com/rest/2.0/xpan/multimedia?method=filemetas&fsids=${encodeURIComponent('[' + fsid + ']')}&dlink=1&access_token=${encodeURIComponent(token)}`;
    const { data } = await fetchJson(url, { headers: { 'User-Agent': BAIDU_UA } });
    if ((data.errno === 111 || data.errno === -6) && !retried && await this.refreshBaiduToken()) {
      return this.resolveBaiduDlink(fsid, true);
    }
    const entry = data?.list?.[0];
    if (data.errno || !entry?.dlink) {
      throw new Error(`无法获取百度网盘播放链接 (errno ${data.errno ?? 'unknown'})`);
    }
    const full = `${entry.dlink}${entry.dlink.includes('?') ? '&' : '?'}access_token=${encodeURIComponent(token)}`;
    this.dlinkCache.set(fsid, { url: full, expiresAt: Date.now() + 25 * 60 * 1000 });
    return full;
  }
  async resolveUpstream(trackId) {
    if (trackId.startsWith('cloud:baidu:')) {
      const fsid = trackId.slice('cloud:baidu:'.length);
      if (!/^\d+$/.test(fsid)) throw new Error('无效百度网盘文件 ID');
      const url = await this.resolveBaiduDlink(fsid);
      return { url, headers: { 'User-Agent': BAIDU_UA } };
    }
    if (trackId.startsWith('cloud:webdav:')) {
      const remotePath = trackId.slice('cloud:webdav:'.length);
      const indexed = this.trackIndex.get(trackId);
      const url = indexed?.remoteUrl || this.webdavTargetUrl(remotePath);
      return { url, headers: this.webdavAuthHeader() };
    }
    throw new Error('未知网盘曲目');
  }
  async pruneCache() {
    const maxBytes = (this.config.cacheMaxMb || 512) * 1024 * 1024;
    let files;
    try {
      files = fs.readdirSync(this.cacheDir)
        .filter(n => !n.endsWith('.part'))
        .map(n => {
          const full = path.join(this.cacheDir, n);
          const st = fs.statSync(full);
          return { full, size: st.size, atime: st.atimeMs || st.mtimeMs };
        })
        .sort((a, b) => a.atime - b.atime);
    } catch { return; }
    let total = files.reduce((s, f) => s + f.size, 0);
    for (const file of files) {
      if (total <= maxBytes) break;
      try { fs.unlinkSync(file.full); total -= file.size; } catch {}
    }
  }
  clearOtherCache(keepFile) {
    try {
      const keepName = keepFile ? path.basename(keepFile) : '';
      for (const name of fs.readdirSync(this.cacheDir)) {
        if (name === keepName || name === keepName + '.part') continue;
        try { fs.unlinkSync(path.join(this.cacheDir, name)); } catch {}
      }
    } catch {}
  }
  async clearCache() {
    this.clearOtherCache(null);
    return this.cacheStats();
  }
  serveCachedFile(cacheFile, ext, req, res) {
    const stat = fs.statSync(cacheFile);
    const total = stat.size;
    const type = mimeFor(ext);
    const range = req.headers.range;
    const baseHeaders = {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store',
    };
    if (req.method === 'HEAD') {
      res.writeHead(200, { ...baseHeaders, 'Content-Length': total });
      res.end();
      return;
    }
    if (range) {
      const m = range.match(/bytes=(\d*)-(\d*)/);
      if (m) {
        const start = m[1] === '' ? Math.max(0, total - Number(m[2])) : Number(m[1]);
        const end = m[2] === '' ? total - 1 : Math.min(total - 1, Number(m[2]));
        if (start >= total || start > end) {
          res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': end - start + 1,
        });
        fs.createReadStream(cacheFile, { start, end }).pipe(res);
        return;
      }
    }
    res.writeHead(200, { ...baseHeaders, 'Content-Length': total });
    fs.createReadStream(cacheFile).pipe(res);
  }
  async handleStream(req, res, urlObj) {
    if (urlObj.searchParams.get('k') !== this.token) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const trackId = urlObj.searchParams.get('id') || '';
    const ext = urlObj.searchParams.get('ext') || '';
    const cacheFile = this.cachePathFor(trackId, ext);
    const mode = this.config.cacheMode || 'single';
    if (trackId && trackId !== this.lastTrackId) {
      this.lastTrackId = trackId;
      if (mode === 'single') this.clearOtherCache(cacheFile);
    }
    if (mode !== 'stream' && fs.existsSync(cacheFile)) {
      try {
        const now = new Date();
        fs.utimesSync(cacheFile, now, now);
      } catch {}
      this.serveCachedFile(cacheFile, ext, req, res);
      return;
    }
    try {
      const upstream = await this.resolveUpstream(trackId);
      const headers = { ...upstream.headers };
      if (req.headers.range) headers.Range = req.headers.range;
      const { res: upRes, req: upReq } = await openUpstreamStream(upstream.url, headers);
      if (upRes.statusCode >= 400) {
        upRes.resume();
        if (trackId.startsWith('cloud:baidu:')) this.dlinkCache.delete(trackId.slice('cloud:baidu:'.length));
        res.writeHead(upRes.statusCode, { 'Access-Control-Allow-Origin': '*' });
        res.end('Upstream error');
        return;
      }
      const outHeaders = {
        'Content-Type': upRes.headers['content-type']?.startsWith('audio/') ? upRes.headers['content-type'] : mimeFor(ext),
        'Accept-Ranges': 'bytes',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-store',
      };
      if (upRes.headers['content-length']) outHeaders['Content-Length'] = upRes.headers['content-length'];
      if (upRes.headers['content-range']) outHeaders['Content-Range'] = upRes.headers['content-range'];
      res.writeHead(upRes.statusCode || 200, outHeaders);
      if (req.method === 'HEAD') { upRes.resume(); res.end(); return; }
      // Single-connection tee caching: zero duplicate bandwidth on huge lossless files.
      const rangeHeader = req.headers.range || '';
      const startsAtZero = !rangeHeader || /^bytes=0-\s*$/i.test(rangeHeader);
      const expectedTotal = Number(upRes.headers['content-length'] || 0);
      const canTee = mode !== 'stream' && startsAtZero && !fs.existsSync(cacheFile) && !this.activeCaches.has(trackId);
      let partStream = null;
      let written = 0;
      const partFile = cacheFile + '.part';
      if (canTee) {
        this.activeCaches.add(trackId);
        partStream = fs.createWriteStream(partFile);
        partStream.on('error', () => { partStream = null; });
      }
      let aborted = false;
      req.on('close', () => {
        if (!res.writableEnded) {
          aborted = true;
          upReq.destroy();
          if (partStream) {
            partStream.destroy();
            try { fs.unlinkSync(partFile); } catch {}
            this.activeCaches.delete(trackId);
          }
        }
      });
      upRes.on('data', chunk => {
        written += chunk.length;
        if (partStream && !partStream.destroyed) partStream.write(chunk);
        if (!res.write(chunk)) upRes.pause();
      });
      res.on('drain', () => upRes.resume());
      upRes.on('end', () => {
        res.end();
        if (partStream) {
          const complete = !aborted && (!expectedTotal || written >= expectedTotal);
          partStream.end(() => {
            if (complete) {
              try {
                fs.renameSync(partFile, cacheFile);
                if (mode === 'single') this.clearOtherCache(cacheFile);
                else if (mode === 'lru') this.pruneCache();
              } catch { try { fs.unlinkSync(partFile); } catch {} }
            } else {
              try { fs.unlinkSync(partFile); } catch {}
            }
            this.activeCaches.delete(trackId);
          });
        }
      });
      upRes.on('error', () => {
        aborted = true;
        if (partStream) {
          partStream.destroy();
          try { fs.unlinkSync(partFile); } catch {}
          this.activeCaches.delete(trackId);
        }
        if (!res.writableEnded) res.end();
      });
    } catch (error) {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
        res.end(error.message);
      }
    }
  }
  async handleCover(req, res, urlObj) {
    if (urlObj.searchParams.get('k') !== this.token) {
      res.writeHead(403); res.end('Forbidden'); return;
    }
    const coverId = urlObj.searchParams.get('id') || '';
    const ext = urlObj.searchParams.get('ext') || '.jpg';
    const file = this.coverCachePathFor(coverId, ext);
    const mime = mimeFor(ext);
    if (fs.existsSync(file)) {
      res.writeHead(200, { 'Content-Type': mime, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'max-age=3600' });
      fs.createReadStream(file).pipe(res);
      return;
    }
    try {
      const { buffer, contentType } = await this.fetchSmallBuffer(coverId, 4 * 1024 * 1024);
      try { fs.writeFileSync(file, buffer); } catch {}
      res.writeHead(200, {
        'Content-Type': contentType.startsWith('image/') ? contentType : mime,
        'Content-Length': buffer.length,
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'max-age=3600',
      });
      res.end(buffer);
    } catch {
      res.writeHead(404); res.end();
    }
  }
  async startProxy() {
    if (this.server) return this.port;
    await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
        if (urlObj.pathname === '/stream') {
          this.handleStream(req, res, urlObj);
          return;
        }
        if (urlObj.pathname === '/cover') {
          this.handleCover(req, res, urlObj);
          return;
        }
        res.writeHead(404); res.end('Not found');
      });
      server.on('error', reject);
      server.listen(0, '127.0.0.1', () => {
        this.server = server;
        this.port = server.address().port;
        resolve();
      });
    });
    return this.port;
  }
  close() {
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
}

module.exports = { MusicCloud };
