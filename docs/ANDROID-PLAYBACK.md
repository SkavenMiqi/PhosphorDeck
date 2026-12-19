# Android 原生播放迁移

车机界面继续由 WebView 展示；声音不再由 HTMLAudioElement 播放。

## 已接入

- `ReceiverPlaybackService`：Media3 ExoPlayer + MediaSessionService。
- 原生队列、播放/暂停、跳转、前后曲、音量、随机、单曲循环。
- 旋钮静音与恢复音量映射到 Media3 音量。A/B 区间循环和睡眠定时由播放服务执行，页面通过状态轮询同步。
- 睡眠定时使用 `elapsedRealtime()` 检查到期，播放时持有播放器的本地唤醒锁。服务销毁时清除本次定时和区间循环。
- 音频焦点及耳机拔出暂停；媒体通知、锁屏/耳机控制由 Media3 会话提供。
- `ReceiverActivity` 通过 MediaController 控制服务，JS 桥在主线程调用播放器。
- 系统文件选择器导入 content URI，申请持久读取授权；扫描通过 MediaStore 获取音频。
- 扫描读取系统提供的专辑艺术家、流派、年代和相对目录。资料馆按需从 MediaStore 读取缩略图；只持有单个文档授权的曲目使用默认唱片图案。
- 500ms 状态读回，手机界面按原生进度、曲目及播放状态更新。
- 有存活的 Media3 队列时优先跟随服务。服务无曲目时恢复本地队列并等待按播放；调整待播顺序保留正在解码的 MediaItem。
- `node tools/verify-phone-queue.cjs` 模拟冷启动、编辑、服务存活及重建、权限失败与跳过，以及静音、定位、睡眠设置和状态读回。
- 页面导航只允许本地接收机域名，播放桥仅接受 content URI。

## 已接入原生 DSP 与 AI

- App 自有十段双二阶 EQ、前级、旁路，处理真实解码 PCM；禁用 offload 避免绕过处理器。
- EQ 后 PCM 分析为 24 个对数频带，网页只负责显示，不再产生演示信号。
- Android Keystore AES-GCM 保存 API Key；HTTPS OpenAI 兼容请求由工作线程执行，页面通过任务 ID 异步轮询。
- AI 对话发送当前音乐上下文，EQ 建议仍须用户确认；确认后更新原生处理器。
- `ReceiverDspTest` 验证 EQ 实际增益、旁路、前级、声道隔离、频谱峰值及 flush。
- `node tools/verify-android-bridge.cjs` 验证 JS 桥配置、异步回复、上下文传递、EQ 更新和错误传播（模拟原生接口，不代表真机网络请求）。

## 尚未完成

- USB DAC 独占、SRC 绕过、DSD。
- 手机 AI 真实服务商调用、Keystore 及 AudioTrack 设备输出仍需真机；桌面密钥不复制到手机。
- 未完成真实手机熄屏、睡眠定时、蓝牙媒体键与通知行为验证。

手机 EQ 和过采样降噪已映射到原生 PCM 处理。Android 14+ 可向系统请求 USB 混音器偏好，实际设备输出需真机确认。

## 构建

`tools/sync-android.ps1` 同步当前网页资源；`tools/build.ps1 -Tasks :app:compileDebugKotlin`
进行源码编译检查。工具、Gradle/SDK/临时文件使用项目 `.tools/` 和 `.cache/`。
本轮进行了 Kotlin 编译检查，不代表已安装手机或完成真机测试。
