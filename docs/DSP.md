# DSP 调研与实现边界

## 已实现

- 十段 EQ：Web Audio BiquadFilter，支持旁路与预设。
- 96 kHz 整曲重采样：Chromium/Web Audio 解码与离线渲染，32-bit float WAV 内存中间文件；最终输出遵循 AudioContext 与系统混音器采样率。不是独占高采样率声卡输出，不恢复有损编码丢失信息。
- 轻度底噪门限：AudioWorklet 内实时包络跟踪、平滑衰减，独立开关。可能影响弱音与混响，不是频谱去噪或 AI 修复。
- DSP 页面显示内部处理和最终 AudioContext 采样率。

## DSD 未实现

Electron/Web Audio 当前播放链只输出 PCM。没有 ASIO、WASAPI 独占、DoP 或原生 DSD 后端，因此 All to DSD 控件不可开启，不能宣称已实现 Roon/Sony 同等功能。

## GitHub 调研

- https://github.com/avaneev/r8brain-free-src ：MIT，高精度 C++ PCM SRC；支持 DSD 所需的高采样率，但不是 DSD 1-bit 调制器。本项目尚未集成该库。
- https://github.com/serieril/PCM-DSD_Converter ：PCM→DSD 离线转换参考，API 搜索结果未识别许可，未复制代码。
- https://github.com/DJ-TOYO/PCM-DSD_Converter ：搜索结果标为 MIT；仍需审查源码、稳定性和输出链，尚未集成。
- https://github.com/xiph/rnnoise ：BSD-3-Clause，语音导向降噪；不作为整曲音乐默认降噪。
- https://github.com/FFmpeg/FFmpeg ：解码、重采样与 afftdn 等滤镜候选，尚未集成。

真正的 All to DSD 下一阶段需先选原生音频后端，再核查 DAC、驱动支持和许可，进行调制器稳定性、带内噪声与超声噪声测试。
