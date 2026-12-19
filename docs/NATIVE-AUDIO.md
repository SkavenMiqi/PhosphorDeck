# 原生 PCM / WASAPI

当前 Windows 桌面版使用 mpv 原生进程，通过命名管道 JSON IPC 控制。右侧 OUT
进入输出页，启用原生引擎、选择设备、设置 WASAPI 独占，再导入或播放扫描得到的音乐。

已接入本地解码、播放/暂停、进度跳转、音量、前后曲、设备枚举、设备切换、共享/独占
设置与输入/输出格式读回。禁用空音频输出回退；失败显示状态。原生模式不经过
Web Audio，因此浏览器 EQ、升频、降噪旁路，频谱未接入实时原生采样。

mpv 来源：https://github.com/shinchiro/mpv-winbuild-cmake/releases/tag/20261109

文件：mpv-x86_64-20261109-git-8bc468896e.7z

SHA256：7e9588d62c5b830ac2413a3a475b5588e445406e0466dd6333477e631237ec4a

可执行文件与附带许可放在项目 `.tools/`，不是全局安装。mpv 上游：
https://github.com/mpv-player/mpv 。分发构建时需遵守该构建及 FFmpeg 组件许可。

切换引擎时暂停当前歌曲并保留位置，再按播放从该位置开始。运行 `node tools/verify-native.cjs` 可验证设备枚举、共享/独占播放、非零起播、暂停和 seek。
本机测试用 48 kHz 双声道静音 WAV：共享输出 float，独占输出 s16，驱动均为 wasapi。
详细结果保存在 `.cache/native-verification.json`。这不是外接 DAC 或 ASIO 的验证。

尚未接入 ASIO、DSD/DoP、原生 DSP 或原生实时频谱。独占请求和输出格式会显示，
设备具体能力由 Windows 驱动决定。
