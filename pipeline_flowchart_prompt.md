# 流程图 Prompt:The Court Is a Chessboard —— 从原始数据到成片视频

> 用法:把下面「Prompt 正文」整段交给绘图工具(Mermaid / draw.io AI / Whimsical / 图像模型均可)。
> 末尾附一份 Mermaid 骨架,可直接粘到 mermaid.live 预览,或作为参考一起交给绘图工具。

---

## Prompt 正文

请画一张**自上而下、分 6 个泳道(swimlane)的数据管线流程图**,标题为
**"The Court Is a Chessboard — Data-to-Video Pipeline"**,副标题
"Tennis tactics visualization · IEEE PacificVis submission"。

### 视觉要求
- 横版 16:9,白底,学术海报风格(参考 NYT Graphics / The Pudding 的克制配色),无 3D、无渐变、无卡通图标。
- 色盲友好配色,每个泳道一个浅色底:
  ① 原始数据 = 灰;② 清洗与关联 = 蓝;③ 分析与统计 = 青绿;④ 发布数据 = 橙;⑤ 网页前端 = 紫;⑥ 视频生产 = 深红。
- 节点:圆角矩形 = 处理步骤(写脚本名,等宽字体);圆柱 = 数据文件/文件夹;菱形 = 校验关卡;六边形 = 最终交付物。
- 箭头方向表示数据流;虚线箭头表示"校验 / 回查",不是数据流。
- 每个节点最多两行文字:第一行是名称,第二行是关键数字或说明(小字、灰色)。
- 所有文字用英文;字体用无衬线(节点)+ 等宽(文件名)。

### 泳道 ① Raw data (read-only, `Data/raw/`)
三个圆柱并排:
1. **Match Charting Project (MCP)**:逐分击球编码 + stats 表;男 7,566 场、女 4,264 场。
2. **Hawk-Eye** (seracio/hawkeye):逐分表 + 逐拍轨迹 ball_trajectory(hit / peak / net / bounce, x y z, 单位 m);catalogue 805 场。
3. **Sackmann ATP / WTA**(第三方镜像,快照到 2026-06):比赛结果、排名。
下方一个小节点 `s0_manifest.py` → `MANIFEST.md`(来源、commit、行数、sha256;不联网)。

### 泳道 ② Cleaning & linking (`src/`, 中间文件进 `Data/interim/*.parquet`)
- `names.py`(姓名去重音、去标点,生成匹配键)作为共享工具,用细线连到 S1。
- **S1 `s1_matches.py`**:定义三个样本并关联胜负。
  - Sample **M** = MCP 2024–2025 四大满贯 + Tour Finals,635 场(男 350 / 女 285),约 116,577 分。
  - Sample **H** = Hawk-Eye 792 场单打(排除双打、资格赛)。
  - MCP ↔ Sackmann 键:(year, tournament, round, sorted names);Hawk-Eye ↔ Sackmann 键:(year, league, tournament, sorted surnames)。
  - 输出 `matches_mcp.csv`、`matches_he.csv`、`mcp_points_M.parquet`。
- 菱形校验 **Winner check**:Sackmann winner 为主来源;MCP 最后一分、Hawk-Eye 最后一分只作校验;不一致项写入 `s1_winner_mismatch_*.csv`,**不自动覆盖**;未关联项写入 `s1_unlinked_*.csv`。
- **S2 `mcp_parser.py`**:把 MCP 击球字符串解析成每拍一行 → `shots.parquet`(未解析项 → `s2_unparsed.csv`)。
- **S3 `he_geometry.py`**:Hawk-Eye 坐标核验(网在 x = 0,底线 ±11.885 m,单打边线 ±4.115 m),统一击球方向 → `shots_he.parquet`。
- **S4 `s4_cases.py`**:Sample **C** = 10 场案例比赛 → `case_matches.csv`。

### 泳道 ③ Analysis & statistics (`src/ch*.py`, `src/intro_*.py`)
按章节排成 5 组小节点,每组一个框:
- **Intro**:`intro_worm.py`、`intro_winprob.py`(2025 Roland Garros 决赛,Markov 胜率模型)。
- **Ch1 Placement & net**:repeat placement、wide angles、net rate、volley win rate。
- **Ch2 Mixed strategy**:serve minimax、repeat/switch、rally histogram、shot sequences、diversity vs win rate。
- **Ch3 Skill vs tactics**:player profiles、upsets、upset tempo、skill–tactics by tier。
- **Ch4 Pressure**:break-point decomposition、serve speed under pressure、returner、clutch heatmap、dose response。
- **Ch5 Ledger**:`ch5_ledger.py` 只汇总前四章已发布的数字,不重新估计。
另画一个横跨各组的共享工具条:**Stats conventions** —— Wilson 95% CI(比例)、cluster bootstrap by match(`cluster_boot.py`,B = 1000,seed 42)、n < 30 标记 masked(保留不删)。
再画一个节点 `anim_states.py` / `anim_states_more.py`:把已发布 JSON 预计算成每个滑块步骤一份状态(浏览器只插值)。
菱形校验 **pytest**(`tests/test_*.py`,每个脚本一份)+ 每个脚本末尾的 "validation report",用虚线连到本泳道所有节点。

### 泳道 ④ Published data (`Data/processed/`, 每个文件 < 5 MB,提交 git)
一排圆柱:`intro/`、`ch1/`、`ch2/`、`ch3/`、`ch4/`、`ch5/`、`shared/`。
小字注明:JSON/CSV + 同名 `.md`(字段、样本口径、生成脚本);每个 JSON 带 facet 字段(gender、surface、tier);`_mock/` 仅供开发,图上带 MOCK 水印。

### 泳道 ⑤ Web front end (scrollytelling site)
- `index.html` + `app.js`(CHARTS 注册表:id → 模块文件 → mount 节点)+ `style.css`。
- `Shared_Vis/`:theme、palette、court(真实尺寸球场 SVG)、data(loadJSON / loadCSV + 缓存)、tooltip、format、bus(第 5 章联动事件总线)、figures、`anim/`(slider controller、插值)。
- 图表模块:`Intro_Vis/`、`Chapter1_Vis/` … `Chapter5_Vis/`,每个文件统一契约 `export meta` + `render(container, ctx)`;技术栈 ES modules + D3 v7.9.0(+ d3-sankey)。
- 一个注释框:"Front end only renders, filters and re-shapes — no statistical inference."
- 出口:本地预览 `python -m http.server 8000`。

### 泳道 ⑥ Video production (`video/`)
从左到右一条链:
1. **Script & plan**:`PLAN.md`(30 个镜头、每个数字的来源;脚本与数据矛盾时以数据为准,无来源的数字标 ⏳)。
2. **Config**:`config/style.json`(安全区、字号、配色、动效参数)、`shots.json`(30 个镜头,0–324 s,转场类型 A / B / C / cut)、`subtitles.json`(由 `tools/build_subtitles.mjs` 生成,59 条)。
3. **Scenes**:`scenes/shot01–30.js` —— 通过 `js/charts.js` 的 `mountChart` **直接复用网站图表模块**(从泳道 ⑤ 画一条粗箭头指过来,标注 "reuse, not redraw"),再叠加 `js/kit.js` 的标题、批注栏、callout、数字对比,以及 `js/transitions.js` 的转场。
4. **Master timeline**:`js/timeline.js` —— 一条 GSAP 主时间轴;确定性渲染(按时间点 seek、关闭动画偏好、预加载字体),对外暴露 `__SEEK__(t)`。
5. **Frame capture**:`render/render.mjs` —— Playwright 逐帧截图,3840×2160(dsf 2),30 fps,共 9,720 帧,可断点续跑。
6. **Encode**:ffmpeg —— lanczos 缩放到 1920×1080,H.264 CRF 18,烧录字幕。
7. 菱形校验 **QA** `render/qa.mjs`:版面(裁切、安全区、字号 ≥ 15 px)、确定性(正向 / 反向 seek 帧一致)、数字对账(回查泳道 ④ 的 JSON,用虚线箭头连回去)、字幕时序、预期黑场。
8. 六边形交付物:**`court_is_a_chessboard.mp4`**(1920×1080 · 30 fps · 5:24)+ **`subtitles.srt`**。

### 图上要额外标出的三条"规则"(用小旗帜或角标)
- "Winner comes from Sackmann; never assume Player 1 won"(放在 S1 旁)。
- "In charted matches only — MCP is a volunteer sample"(放在泳道 ③ 旁)。
- "Data: Jeff Sackmann / Tennis Abstract, CC BY-NC-SA 4.0"(放在图的右下角)。

---

## Mermaid 骨架(可直接预览)

```mermaid
flowchart TB
  subgraph RAW["① Raw data · Data/raw (read-only)"]
    MCP[("MCP<br/>7,566 M + 4,264 W matches")]
    HE[("Hawk-Eye<br/>805 matches · trajectories")]
    SK[("Sackmann ATP/WTA<br/>mirror to 2026-06")]
    S0["s0_manifest.py<br/>provenance, sha256"]
  end

  subgraph CLEAN["② Cleaning & linking · src/ → Data/interim"]
    NAMES["names.py<br/>name keys"]
    S1["S1 s1_matches.py<br/>samples M=635 · H=792"]
    WIN{"Winner check<br/>Sackmann primary"}
    S2["S2 mcp_parser.py<br/>→ shots.parquet"]
    S3["S3 he_geometry.py<br/>→ shots_he.parquet"]
    S4["S4 s4_cases.py<br/>sample C = 10"]
  end

  subgraph ANA["③ Analysis · src/ch*.py"]
    INTRO["intro_worm / intro_winprob"]
    CH1["Ch1 placement & net"]
    CH2["Ch2 mixed strategy"]
    CH3["Ch3 skill vs tactics"]
    CH4["Ch4 pressure"]
    CH5["Ch5 ledger<br/>(summarises only)"]
    STATS["Wilson CI · cluster bootstrap<br/>seed 42 · n under 30 masked"]
    ANIM["anim_states.py<br/>slider states"]
    TEST{"pytest +<br/>validation reports"}
  end

  subgraph PUB["④ Data/processed (<5 MB, + .md)"]
    OUT[("intro · ch1–ch5 · shared<br/>JSON / CSV with facets")]
  end

  subgraph WEB["⑤ Web front end"]
    APP["index.html + app.js<br/>CHARTS registry"]
    SHARED["Shared_Vis<br/>theme · court · data · bus · anim"]
    MODS["Intro_Vis, Chapter1–5_Vis<br/>meta + render(container, ctx)"]
  end

  subgraph VID["⑥ Video · video/"]
    PLAN["PLAN.md<br/>30 shots, sourced numbers"]
    CFG["config: style · shots · subtitles"]
    SCN["scenes/shot01–30<br/>mountChart + kit + transitions"]
    TL["timeline.js<br/>GSAP master, __SEEK__"]
    CAP["render.mjs<br/>Playwright 9,720 frames @4K"]
    FF["ffmpeg<br/>1080p H.264 CRF 18 + subs"]
    QA{"qa.mjs<br/>layout · determinism · numbers"}
    MP4{{"court_is_a_chessboard.mp4<br/>+ subtitles.srt"}}
  end

  MCP --> S0
  HE --> S0
  SK --> S0
  MCP --> S1
  HE --> S1
  SK --> S1
  NAMES --> S1
  S1 --> WIN
  S1 --> S2
  S1 --> S3
  S1 --> S4
  S2 --> CH1
  S2 --> CH2
  S2 --> CH3
  S2 --> CH4
  S3 --> CH1
  S3 --> CH2
  S3 --> CH4
  S4 --> INTRO
  S4 --> CH2
  S4 --> CH3
  STATS -.-> CH1
  STATS -.-> CH4
  CH1 --> OUT
  CH2 --> OUT
  CH3 --> OUT
  CH4 --> OUT
  INTRO --> OUT
  OUT --> CH5
  CH5 --> OUT
  OUT --> ANIM
  ANIM --> OUT
  TEST -.-> ANA
  OUT --> MODS
  SHARED --> MODS
  MODS --> APP
  PLAN --> CFG
  CFG --> SCN
  MODS ==>|"reuse, not redraw"| SCN
  SCN --> TL
  TL --> CAP
  CAP --> FF
  FF --> QA
  QA -.->|"check numbers"| OUT
  QA --> MP4
```
