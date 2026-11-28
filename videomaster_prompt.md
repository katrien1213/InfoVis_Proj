任务：为本项目制作一支约 5 分钟、1920×1080、30 fps 的数据故事视频《The Court Is a Chessboard》。

核心策略：不重画图表。视频页面直接复用网站已有的 D3 图表（通过 import 同一模块或 iframe 嵌入网站页面的对应锚点），Claude Code 只负责：
  a) 视频页面的布局、字幕层、章节卡
  b) 镜头之间的转场动画（crossfade、数据状态切换、角色色调切换）
  c) 叠加在图表上的标注动画（callout 箭头、高亮圈、数字揭示）
  d) GSAP 主时间轴编排 + Playwright 逐帧截图 + ffmpeg 合成

这样可以保证图表和网站完全一致，同时大幅减少代码量。

先阅读：docs/video_script_EN.md、docs/animation_prompts.md、docs/Court_Is_a_Chessboard_conclusions.md、package.json（本项目是 ES module，一律用 import）、Shared_Vis/ 下的 palette.js、data.js、figures.js 和各图的数据 json、app.js 和 style.css（了解网站每个图表的 DOM 结构和初始化方式）。

读完后先写 video/PLAN.md：
- 列出 30 个镜头各自复用网站哪个 figure（DOM id、初始化函数、数据 json）
- 哪些镜头可以直接用 iframe 嵌入（大部分图表镜头）
- 哪些需要新画（开场球场、章节卡、数字揭示、论文引用）
- 脚本与数据的不一致之处
不要猜数字；找不到来源的数字在 PLAN.md 中列出并在画面上用 "⏳" 占位。


一、设计方向与视觉规范（写入 video/config/style.json）

0. 设计风格：EDITORIAL DOCUMENTARY
   参考：Vox "explainer" 系列、3Blue1Brown 数据可视化段落、NYT Visual Investigations、The Pudding。
   特征：每帧信息密度高但层次清晰；图表占画面主体（60–70%）；文字标注紧贴数据；叙事节奏紧凑。

   核心原则：
   - 图表是主角：图表占据画面的大部分空间（至少 60% 面积），不要把图表缩小到中间然后四周大量留白。图表应该用接近网站的尺寸呈现，让观众看清每个数据点。
   - 信息分层：用 opacity 和 blur 管理前景/背景——当前讲解的元素 opacity 1.0，其余元素降至 0.3 或加 2px gaussian blur，讲完后恢复。
   - 标注即叙事：关键发现用 callout 箭头 + 简短标签（18–24px）直接标在图表上，不单独占一屏去展示一个数字。
   - 色彩沿用网站 palette：蓝 = 发球方，橙 = 接发球方，橙红 = 破发点，灰 = 中性；辛纳绿 / 阿尔卡拉斯紫沿用序章专属色。背景沿用网站米白色；章节卡和转场用深色底（#0A0A0A）。
   - 无装饰：无渐变、无阴影、无圆角卡片、无背景纹理。

1. 画布：1920×1080 CSS 像素；录制 deviceScaleFactor = 2（截图 3840×2160），合成时 lanczos 缩放到 1080p。

2. 安全区：四周 64 px（比之前小，给图表更多空间）；底部字幕区高 120 px（不是 200 px），字幕可以更紧凑地贴在底部。

3. 字号（1080p 下 CSS 像素）——比上一版全面缩小：
   - 章节标题：64 px（之前 88，太大）
   - 镜头小标题 / 图表标题：36 px
   - 图表标注、直接标签：20–24 px
   - 坐标轴刻度：16–18 px
   - 关键读数（如 99.1%、+0.7 km/h）：80–100 px（之前 140–180，太大了；数字应该是图表的一部分，不是独占整屏）
   - 字幕：28–32 px（之前 46，太大）；白字 + 半透明深色底条（rgba(0,0,0,0.65)），圆角 4px，内边距 8px 12px
   - 字体：沿用网站的字体栈；等宽数据用 tabular-nums

4. 图表嵌入规则：
   - 优先方案：在 video/index.html 中 import 网站 Shared_Vis/figures.js 中对应图表的初始化函数，传入视频页面中预留的容器 div，让图表在视频页面中直接渲染。图表的 CSS 也从网站 style.css 中提取对应部分。
   - 备选方案：用 iframe 嵌入 http://localhost:5502/#figure-id（Live Server），设置 iframe 透明背景、隐藏网站的导航和其他元素（通过 URL 参数 ?video=1 触发网站端的视频模式样式）。
   - 图表尺寸：宽度至少 1400px，高度至少 600px（给图表充分展示空间）。
   - 去掉网站上的交互控件（slider、按钮），改由 GSAP 时间轴驱动状态切换。
   - 保留网站图表的 tooltip 样式元素用于 callout 标注。

5. 构图模板（三种，覆盖所有镜头）：
   A. 全幅图表：图表占 80% 画面，标题在左上角（36px），字幕在底部 120px 区域。用于大部分数据镜头。
   B. 左文右图 / 左图右文：40:60 分割。用于需要同时展示引文/解释和图表的镜头（如论文引用 + 散点图）。
   C. 全屏文字：章节标题卡、关键问题、开场/结尾。深色底 + 居中文字。


二、动画规范

1. 确定性：所有动画只由 GSAP 主时间轴驱动；禁止 setTimeout、setInterval、rAF 计时、D3 transition、CSS animation/transition。对网站图表的状态切换（原本由 slider 驱动），改为 GSAP 补间代理对象 { t: 0→1 }，在 onUpdate 中调用图表的 render/update 函数。

2. 节奏（比上一版更紧凑）：
   - 图表出场：标题淡入 0.3s → 图表整体淡入 0.5s → 数据动画 1.5–2.5s → callout 标注 stagger 进入 → 字幕出现。
   - 总原则：动画先行 1–2 秒，字幕跟随解释。不要动画和字幕之间空太久。
   - 关键数字高亮：缩放至 1.05×（不是 1.15×，更克制）+ 底色 highlight 条（同色 opacity 0.12）持续 0.3s，复位。

3. 转场（重点——这是"高级感"的核心）：

   镜头间转场分三类，不要千篇一律 crossfade：

   TYPE A — 同图表状态切换（如 naive → corrected）：
   不换画面！图表保持在原位，数据点/线通过 D3 key join 平滑过渡到新状态（1.5–2s power2.inOut）。旧状态的标注淡出（0.3s），新标注淡入。标题文字中变化的部分（如 "All serves" → "Same match"）做 inline 切换：旧词上滑出 + 新词下滑入，其余文字不动。这种连续变化要让观众感觉"同一张图在进化"。

   TYPE B — 切换到新图表（同一章节内）：
   当前图表整体向左平移 + 缩小至 85% + opacity 降至 0.15（0.6s），变成背景缩略图钉在左上角；新图表从右侧 translateX(100px) + opacity 0 进入（0.6s）。旧图缩略图在新图表讲解时一直可见（让观众记住上下文），讲完后淡出。如果连续出现 3+ 个缩略图，只保留最近两个。

   TYPE C — 章节切换：
   当前画面 → 0.4s fade to #0A0A0A → 章节号 + 标题（见下方细节）→ 0.4s fade → 新章节第一个镜头。
   章节卡：深色底，章节号 80px 白色 600weight 居中 → 0.3s 后标题 36px 300weight 从下淡入 → 停 1.5s → 淡出。比上一版更紧凑（章节号 80 不是 200，不要太 dramatic）。

   特殊转场：
   - 论文引用（Shot 7 Walker & Wooders）：采用 TYPE B 的左文右图布局。左侧 40%：深色底 + 蓝色左竖线（3px）+ 引文逐行 stagger 淡入（衬线体 24px，每行 stagger 0.12s）+ 作者信息最后淡入。右侧 60%：图表同时展开。引文在图表讲解完后淡出（整个左侧面板 opacity → 0），图表扩展到全幅。
   - 角色切换（SERVER → RETURNER）：不做全画面色调切换。在图表内部：发球方数据线/点 opacity 降至 0.2（0.5s），接发球方数据从各自原点生长（1.0s power2.out）。画面角落的角色标签（16px 全大写 + 2px 下划线）同步切换颜色。这样更自然，不会让整个画面"闪"一下。
   - 数字对比揭示（−3.5 → −1.0）：两个数字左右并排，中间细箭头（1px #999）；旧数字用删除线效果（不是变灰缩小），新数字用 tabular-nums 计数器从旧值滚到新值（0.8s）；新值到位后底部出现简短标签解释（如 "after controlling for who is serving"，18px，opacity 0.6）。

4. 物体恒常：同一数据点在动画前后必须是同一个 DOM/SVG 元素（D3 key join），绝不"闪一下换图"。

5. 镜头内运动方向与数据含义一致：点从坐标轴上升、线从左向右描画（stroke-dashoffset）、柱从零线长出。


三、结构与工具

1. 文件结构：
   - video/index.html：舞台（1920×1080）+ 字幕层 + 图表容器
   - video/js/timeline.js：主时间轴（paused）
   - video/scenes/shotNN.js：每个镜头一个模块，导出 build(master, stage)
   - video/config/style.json：所有视觉参数
   - video/config/shots.json：镜头编号、时间、类型、数据引用
   - video/config/subtitles.json：字幕时间轴

2. 暴露 window.__READY__、window.__DURATION__、window.__SEEK__(seconds)（master.seek 后同步刷新画面）。

3. 开发预览（?dev）：进度条、时间码、镜头列表（点击跳转）、播放/暂停、0.5×/1×/2×；空格播放暂停，←→ ±1 秒。

4. 字幕：
   - 从脚本提取，生成 subtitles.json
   - 每条最多两行、每行不超过 46 字符
   - 白字 + 半透明深色底条（rgba(0,0,0,0.65)），紧贴画面底部
   - 字幕字号 28–32 px，不要太大
   - 同时导出 video/out/subtitles.srt

5. 渲染脚本 video/render/render.mjs：
   - Playwright 无头 Chromium，视口 1920×1080，deviceScaleFactor 2
   - 30 fps 逐帧 __SEEK__，截图到 video/out/frames/
   - 支持 --from/--to、--scale 0.5（预览）、--fps、断点续录
   - ffmpeg 合成：scale=1920:1080:flags=lanczos, libx264, -preset veryfast, -crf 18, -pix_fmt yuv420p
   - 输出 video/out/court_is_a_chessboard.mp4

6. 质检脚本 video/render/qa.mjs：
   - 每 5 秒抽一帧拼 contact.png
   - 视频中数字与 conclusions 文档核对
   - Shot 27 字幕不含因果词
   - 列出 ⏳ 镜头
   - 字幕时间、重叠、越界检查


四、工作方式与检查点

阶段 A：
- 写 video/PLAN.md（每个镜头的图表来源、复用方式、需新建的元素）
- 搭骨架、style.json、开发预览、渲染脚本
- 完成 Shot 1–5（Cold Open）
- 重点验证：图表嵌入是否正常工作、字号是否合适、转场是否流畅
- render.mjs --scale 0.5 --from 0 --to 50 预览
- 停下报告，等确认

阶段 B：Shot 6–17（问题 + 第 1–2 章），每镜头预览检查后继续，全部完成停下报告。

阶段 C：Shot 18–30 + 字幕 + 旁白（若有），全片预览，qa.mjs，修复后停下报告。

阶段 D：全分辨率最终版 + qa.mjs，给出文件路径和报告。

每阶段结束更新 video/PLAN.md 末尾的"已完成 / 待确认 / 已知问题"。不要修改网站已有文件。脚本与数据矛盾时以数据为准。