# 宣传片 BGM · 程序化原声 & Suno Cover / Remix 提示词（v0.5.2 极简现代版）

`v0.5.2` 更新介绍视频全长 **77.3 秒（1 分 17 秒）、13 个实机镜头**，搭配完整连贯的独立电子/原声律动配乐 **《Warm Beneath the Frost》**（**37 小节 / 78.9 秒**）：

- 当前采用音轨：`trailer/music/v052-update.mp3`（Suno 重混终版，48kHz 立体声，全长 `2:29.96`，实测 `~112.35 BPM`；成片从 `MUSIC.start = 56.800s` 无剪断连续取用 `77.33s`，在 `0:08.53` 精准对上电钢星光过渡、`0:55.5` 切入全编吉他高潮、`1:12.53` 落入空灵 Rhodes 尾声）
- 程序化底轨脚本：`node trailer/generate-bgm.mjs`（如需重新生成 Suno 参考底轨，可重新运行该脚本）
- 节拍规格：**严格 112.50 BPM、4/4 拍、37 小节、78.93 秒**（每小节精确 `64/30s = 2.1333s` = `64` 帧 @ 30fps，零帧漂移）
- 调性与一体化编制：全曲统一在 **G 大调 / E 小调**，由 Fender Rhodes 电钢琴、指弹尼龙吉他、圆润电贝斯、Juno 温暖模拟铺底、柔滑主奏与现代声学电子鼓组一气呵成。

---

## Suno Cover / Remix 实操指南（直接复制即可重混）

1. 在 Suno 中上传 `trailer/music/v052-update.mp3`，选择 **Cover / Remix**。
2. 开启 **Instrumental（纯音乐）**，进入 **Custom** 模式，推荐滑块参数：
   - **Audio Influence**：`70% – 80%`（严格锁住 `112.5 BPM` 节拍、和声走向与 77 秒情绪起伏，确保重混后无需改剪辑就能精准踩点）
   - **Style Influence**：`65% – 75%`（把合成器音色升级为录音棚真乐器质感与丝滑混音）
   - **Weirdness**：`20% – 30%`（防止 Suno 擅自变调、变速或中途硬切曲风）

### Style of Music（直接粘贴到 Suno Styles 框）

```text
Cohesive indie chillhop and warm acoustic-electronic game showcase instrumental, strictly 112.5 BPM, 4/4, G major / E minor. One seamless continuous song with one consistent warm studio band throughout: lush Fender Rhodes electric piano, intimate fingerstyle nylon guitar arpeggios, smooth round electric bass, warm Juno analog synth pads, silky flute-bell synth lead carrying one recurring catchy melody motif, and crisp tight acoustic-electronic drums with soft snare, warm rimshots, swung hi-hats, gentle tom fills, and smooth cymbal swells connecting every phrase. Effortless studio dynamics from focused groovy opening to cozy warm mid-section to bright uplifting climax and peaceful Gmaj9 acoustic outro. Clean modern album mix, zero harsh cuts, zero vocals.
```

### Exclude Styles（直接粘贴到 Suno Exclude Styles 框）

```text
vocals, singing, choir, rap, spoken word, epic orchestral brass, cinematic trailer braams, heavy metal, dubstep, harsh sawtooth EDM, sudden genre switches, abrupt tempo changes, lo-fi vinyl crackle
```

### 可选结构提示（如果你关闭纯 Instrumental 开关、改用 Lyrics 框填纯器乐标签）

```text
[Instrumental]
[Intro - Focused Warm Indie Groove, Rhodes, Guitar, Round Bass, Tight Kick]
[Verse 1 - Gentle Intimate Dynamics, Warm Rhodes and Fingerstyle Guitar, Soft Rimshot]
[Verse 2 - Flowing Mid-Tempo Groove, Lush Juno Pads Entering Smoothly]
[Bridge - Bright Uplifting Harmonic Lift, Sparkling High Rhodes and Smooth Tom Fill]
[Chorus - Full-Band Melodic Climax, Driving Bass, Open Hi-Hats, Soaring Main Motif]
[Outro - Graceful Drum Wind-Down to Single Warm Gmaj9 Rhodes Chord and Gentle Guitar Echo]
[End]
```

### 重混完成后一键替换进视频（约 30 秒，无需重录画面）

将 Suno 下载的 MP3 覆盖保存到 `trailer/music/v052-update.mp3`，在项目根目录运行：

```bash
node trailer/compose.mjs
```

即可立即把新音轨按 `-14 LUFS` 标准母带响度重新混入 `marketing/coldwave-trailer.mp4`。

---

## v0.5.2 更新介绍视频分镜与对拍表（13 镜头 / 77.3 秒）

| 段落 | 小节 | 时间 | 时长 | 画面说明（统一左下角大字标签） |
| --- | --- | --- | --- | --- |
| 冷开场 | 1–4 | 0:00.00 – 0:08.53 | 8.53s | 空弹残血（44 HP / 斧头 / 0 弹 / 0 急救）开箱 → 自动装填雪原步枪并弹出 `[可用]` → 停顿展示 → 按 `Q` 当场回血至 82 HP → 5 发反杀三敌 |
| 宠物发现 | 5–6 | 0:08.53 – 0:12.80 | 4.27s | 仓鼠「布丁」发现弹窗 → 购置生态温室一键自动安置 |
| 宠物互动 | 7–9 | 0:12.80 – 0:19.20 | 6.40s | 点击小动物拉近特写，完整展示抚摸与喂食独立动画 |
| 七宠全景 | 10–12 | 0:19.20 – 0:25.60 | 6.40s | 无 UI 滑轨展示猫、狗、小熊猫、蛇、壁虎、刺猬、仓鼠与七款设施 |
| 地下三层 | 13–16 | 0:25.60 – 0:34.13 | 8.53s | 点击「向下挖掘」开辟地下 3 层，左下角纵向切换地下 3 / 2 / 1 层 |
| 旋转改色 | 17–19 | 0:34.13 – 0:40.53 | 6.40s | 150° 水平旋转展示四向自动剖切，「房间装修」实时切换多款墙纸配色 |
| 仓库行动 | 20–21 | 0:40.53 – 0:44.80 | 4.27s | 仓库按量出售步枪弹夹，顶栏清晰展示基础 5 点 + 居民加成的 7/7 行动 |
| 发电厂重启 | 22–24 | 0:44.80 – 0:51.20 | 6.40s | 发电厂 5/5 占领重启并切回亮灯避难所 |
| 全屋地暖 | 25–27 | 0:51.20 – 0:57.60 | 6.40s | 第 48 天安装「全屋地暖」恒温 22°C，打开清爽状态面板 |
| 探索备战 | 28–29 | 0:57.60 – 1:01.87 | 4.27s | 多花行动延长时间，装配雪原步枪、无人机、防弹衣、陈默与除颤仪 |
| 步枪防弹衣 | 30–31 | 1:01.87 – 1:06.13 | 4.27s | 发电厂北院雪原步枪 0.5 秒连射、防弹衣减伤 30% 与机械协同 |
| 除颤撤离 | 32–34 | 1:06.13 – 1:12.53 | 6.40s | 消防站清敌、靠近倒地陈默按住 `V` 救起并双人 100% 撤离 |
| 极简片尾 | 35–37 | 1:12.53 – 1:17.33 | 4.80s | 地下避难所缓移淡黑，居中呈现「极寒末世模拟器 / v0.5.2 / 项目已开源」 |
