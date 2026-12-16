# 宣传片配乐（v0.6.0）

v0.6.0 宣传片全长 80 秒，配乐是 `trailer/music/v060-update.mp3`，由 `node trailer/generate-bgm.mjs` 按 `trailer/score.js` 合成。

- 120 BPM、4/4 拍、40 小节。一小节 2 秒，30fps 下正好 60 帧。
- 战斗段落用 D 小调，回家段落用 F 大调，两段共用一个四小节主题。
- 成片在配乐上叠加了游戏自己的战斗音效。只要配乐时运行 `node trailer/compose.mjs --music-only`。

## 用 Suno 重混

1. 上传 `trailer/music/v060-update.mp3`，选择 **Cover / Remix**，开启 **Instrumental**。
2. **Audio Influence** 设为 75%–85%，**Style Influence** 60%–70%，**Weirdness** 20% 左右。速度必须保持 120 BPM，否则切点和枪声会偏离拍子。
3. 下载后覆盖 `trailer/music/v060-update.mp3`。如果文件开头多出一段前奏，在 `trailer/timeline.mjs` 的 `MUSIC.start` 填入第 1 小节开始的秒数。
4. 运行 `node trailer/compose.mjs`，约 1 分钟输出成片，不需要重录画面。

### Style of Music

```text
Dark cinematic synthwave action score for a winter survival game trailer, instrumental, strictly 120 BPM, 4/4, D minor. Deep taiko and punchy electronic drums, gritty analog bass gallop, staccato strings, icy glass bells, wide analog pads, one memorable four-bar synth theme. Cold suspenseful opening with a huge hit, driving first half, sudden half-time breaths with shimmering bells, then a warm cozy F major middle section with electric piano, nylon guitar, soft shaker and rimshot, then the heaviest boss battle section with braams and sixteenth-note strings, a triumphant half-time climax, uplifting major-key release, gentle bell and piano outro. Clean modern mix, no vocals.
```

### Exclude Styles

```text
vocals, singing, choir, rap, spoken word, lo-fi vinyl crackle, tempo changes, rubato, swing, long intro
```

## 分镜对拍表

| 小节 | 时间 | 画面 | 对拍 |
| --- | --- | --- | --- |
| 1–3 | 0:00–0:06 | 打开金色宝箱，霜脊兽王苏醒，放出第一道冰刺 | 第 2 小节兽王登场 |
| 4–5 | 0:06–0:10 | 冰封县城与标题 | 第 4 小节重击接闪白 |
| 6–9 | 0:10–0:18 | 发电厂、医院、居民楼、超市、公园、消防站、学校 | 每次切换一记重音 |
| 10–12 | 0:18–0:24 | 巡夜手枪、猎枪、雪原步枪 | 手枪每半拍、猎枪每一拍半、步枪每拍一发 |
| 13 | 0:24–0:26 | 打爆油桶，引爆第二桶 | 第 2、3 拍两次爆炸 |
| 14–17 | 0:26–0:34 | 两次完美闪避，两次反击 | 第 15、17 小节闪避时音乐收住，反击时回来 |
| 18–20 | 0:34–0:40 | 手机横屏双指操控，九连击 | 每拍一发 |
| 21–23 | 0:40–0:46 | 居民冬装与点击对白 | 转入 F 大调 |
| 24–26 | 0:46–0:52 | 拆除两个房间之间的隔墙 | 第 26 小节隔墙消失 |
| 27–28 | 0:52–0:56 | 避难所全景 | 第 28 小节回到小调 |
| 29–35 | 0:56–1:10 | 霜脊兽王战，搜刮悬赏 | 第 30 小节狂暴，32 小节三道冰刺，34 小节击倒 |
| 36–37 | 1:10–1:14 | 撤离 | 第 36 小节第 4 拍撤离成功 |
| 38–40 | 1:14–1:20 | 片尾 | 第 38 小节落在 F 大调 |
