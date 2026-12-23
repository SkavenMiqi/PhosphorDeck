<div align="center">

# PhosphorDeck · 斯卡文爱听歌

**上世纪末车机高密度机械拟物风 · 本地无损 & 百度网盘母带播放器（Desktop + Android · v0.4.1）**

[![Version](https://img.shields.io/badge/Release-v0.4.1-ff6500?style=for-the-badge)](https://github.com/SkavenMiqi/PhosphorDeck/releases/latest)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-ffb35c?style=for-the-badge)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Android-4fd9ff?style=for-the-badge)](#快速开始)
[![Android APK](https://img.shields.io/badge/Download-Android%20APK-2bb336?style=for-the-badge)](https://github.com/SkavenMiqi/PhosphorDeck/releases/latest)

<br>

<img src="docs/screenshots/01-faceplate.png" alt="斯卡文爱听歌主车机面板" width="100%">

*BT-01 黑钛车机主面板：拉丝金属机身、15 段荧光频谱、3D 弧形音量电平、14 段 VFD 时钟、机械自锁按键*

</div>

---

## 核心特性

### 1. 一体化横屏车机机身与真实机械交互（v0.4.1 全新统一）
- **全页面统一实体机箱**：曲库、均衡器、DSP、音频输出、网盘与 AI 控制台全部收进同一套拉丝黑钛车机机身——顶部 `In-Dash CD Changer` 碟仓门、`AI 提示` 总线表、`EQ / DSP / SCAN` 与 `车机播放` 实体按键排、底栏进度条与音量控制常驻不割裂。
- **严格机械按键状态**：所有切换型开关、页面切换键、EQ 预设与自锁按键均具备持续按下 / 弹起机械行程与真实状态指示灯（与 `aria-pressed` 严格同步），一次性动作键仅提供瞬时按压反馈。
- **手机端默认全面屏横屏**：安卓端原生锁定感应横屏（`sensorLandscape`）+ 沉浸式全面屏，拿在手里就是一台随身黑钛车机。

### 2. CD Changer 碟仓直连百度网盘 & WebDAV（专为发烧友超大无损优化）
- **不跳页、在主面板碟仓直接选歌**：按下顶部 **`In-Dash CD Changer`** 碟仓门或 **`OPEN`**，直接在荧光屏玻璃内切换 **`本地碟仓`** / **`百度网盘`**，支持**常用目录书签一键直达**、**全网盘递归搜歌**、**专辑 `cover.jpg` 封面读取**、**网盘整轨 `.cue` 自动分轨**以及一键 **`▶ 整夹播放`**，同时映射到底部 `1–12` 实体曲目快捷键。
- **双接入方式**：
  - **百度网盘开放平台直连**：支持设备码扫码 / 浏览器 OAuth 登录授权（自动刷新 Token），也支持直接粘贴 `Access Token`。
  - **WebDAV / AList / OpenList**：支持挂载百度网盘或任意 NAS / WebDAV 服务，自动跟随 302 音频直链。
- **单连接流式缓存引擎（适配 500 MB+ 母带 / DSD / Hi-Res）**：
  - 本地回环流式代理（桌面端 Node.js + 安卓端 Kotlin/OkHttp），**单连接边播边存**，绝不另开后台下载抢占带宽或双倍耗费流量；完整支持 `HTTP 206 Range` 断点秒拖。
  - 三档缓存模式一键切换：**「切歌即清」**（默认，切到下一首立即删除上一首缓存，零空间堆积）、**「纯流式」**（零本地写入）、**「滚动缓存」**（2 GB LRU）。

### 3. 发烧级音频引擎与 ATE / PMEQ 听感预设
- **真实 10 段均衡器 + 实时频响曲线**：支持 `±12 dB` 0.1 dB 步进调节、实时 SVG 频响曲线、`HEADROOM / CLIP RISK` 动态余量监测。
- **ATE / PMEQ 发烧参考预设 + 自定义槽位 + A/B 盲听对比**：受乐图金菊花（Lotoo PAW Gold）启发，内置 `STUDIO`、`SWEET`、`NEAR`、`BRIGHT`、`VINYL` 五组参考曲线并**自动匹配负前级防削波补偿**；配备 **3 组可持久化自定义槽位（`U1 大耳` / `U2 入耳` / `U3 车载`）**、**`存至 B` / `A/B 对比`** 瞬时盲听开关以及 **「一键防削波」**。
- **真实高解析参数显示 & 真实 3 档 BBE 音效**：真实读取并 VFD 展示当前解码的位深、采样率、码率与编码（如 `FLAC · 24-bit / 192 kHz`，绝不伪造参数）；主面板 `BBE` 1/2/3 档升级为真实低频轮廓与高频清晰度处理（桌面 Web Audio + 安卓原生 64 位双精度 PCM 双端生效）。
- **原生播放架构**：
  - **Android**：原生 Media3 ExoPlayer + FFmpeg 解码器（支持 FLAC / WAV / ALAC / APE / MP3 / AAC / OGG / OPUS 等）+ 前台服务熄屏后台播放 + 原生浮点 PCM 10 段 EQ 与实时频谱。
  - **Windows 桌面端**：Electron + Web Audio 实时分析 / DSP 升频与底噪门限 + 可选原生 `mpv` WASAPI（含独占模式）输出。
- **本地音乐库与 AI 音乐助手**：支持全盘 / 增量 / 指定目录扫描、CUE 整轨分轨、拼音首字母搜索、自定义歌单、A–B 区间循环、睡眠定时以及侧边 AI 控制台。

---

## 界面一览

### CD Changer 碟仓内直接逛百度网盘文件夹
> 按下 `In-Dash CD Changer` 即可在主面板玻璃内逐层进入网盘文件夹、查看格式与体积，点歌或整夹播放自动收起开播。

<img src="docs/screenshots/02-cd-changer-cloud.png" alt="CD Changer 碟仓内嵌百度网盘" width="100%">

### 10 段均衡器 + ATE / PMEQ 发烧预设与自动负前级防削波
<img src="docs/screenshots/03-eq-ate-pmeq.png" alt="10段均衡器与ATE PMEQ预设" width="100%">

### 更多功能面板

| DSP 信号链路 (`DSP-96`) | 网盘文件夹与缓存管理 (`CLD-01`) |
| :---: | :---: |
| <img src="docs/screenshots/04-dsp-chain.png" alt="DSP 信号链路"> | <img src="docs/screenshots/05-cloud-browser.png" alt="网盘文件夹与缓存管理"> |

| 原生 WASAPI 输出面板 (`OUT-W`) |
| :---: |
| <img src="docs/screenshots/06-output-vfd.png" alt="WASAPI 输出面板" width="75%"> |

---

## 下载与快速开始

### Android 手机端安装
1. 前往 [**Releases 最新版本**](https://github.com/SkavenMiqi/PhosphorDeck/releases/latest) 下载 `app-debug.apk` 并安装到手机。
2. 首次打开授予本地音频与通知权限即可扫描本机无损曲库。
3. **接入百度网盘听歌**：
   - 点击底栏 **「网盘」**（或展开 `In-Dash CD Changer` → `百度网盘` → `设置`）。
   - **百度网盘直连**：在[百度网盘开放平台](https://pan.baidu.com/union)免费创建个人应用获取 `AppKey` / `SecretKey`，填入后点击 **「扫码 / 网页登录授权」**；将音乐文件夹放入网盘根目录或 `/我的应用数据/<应用名>` 即可按文件夹播放。
   - **WebDAV / AList**：切换至 `WebDAV / AList` 填入服务地址、用户名与密码即可连接。

### Windows 桌面端直接运行源码
```powershell
powershell -ExecutionPolicy Bypass -File .\tools\desktop.ps1
```

### 从源码编译 Android APK
```powershell
# 同步前端预览资源到安卓 assets
powershell -ExecutionPolicy Bypass -File .\tools\sync-android.ps1

# 编译 Debug APK（输出至 app/app/build/outputs/apk/debug/app-debug.apk）
powershell -ExecutionPolicy Bypass -File .\tools\build.ps1
```

---

## 目录结构

```text
├── preview/          # 桌面端与安卓端共用的车机面板 UI、EQ/DSP、网盘浏览器源码
├── desktop/          # Electron 桌面外壳、本地曲库扫描、WASAPI 桥接与本地网盘流式代理
├── app/              # Android 原生壳（Media3 后台服务、PCM EQ、USB 输出、OkHttp 网盘代理）
├── tools/            # 桌面启动、安卓资源同步、Gradle 构建与自动化校验脚本
└── docs/             # 面板设计说明与展示截图
```

---

## 开源协议与贡献说明

- 本项目基于 [**GNU General Public License v3.0 (GPL-3.0)**](LICENSE) 开源（安卓原生播放底座基于开源项目 PixelPlayerOSS）。
- 欢迎通过 **Fork + Pull Request** 或 **Issue** 交流建议与提交改进；`main` 分支受保护，仅由仓库维护者审核合并。
