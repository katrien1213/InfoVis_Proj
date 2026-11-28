# 项目:The Court Is a Chessboard(网球战术可视化,拟投 IEEE PacificVis)

## 环境
- macOS,VS Code,Python 3.11,pandas 3.1.1,虚拟环境在项目根的 .venv(激活:source .venv/bin/activate)
- pandas 3.x:字符串默认是 str 类型,且是写时复制;不要用链式赋值,统一用 .loc
- 依赖已装:pandas numpy pyarrow scipy matplotlib pytest jupyter;需要新库时先问我,再写入 requirements.txt
- 不要联网下载数据,除非我明确要求;不要 git commit 或 push,除非我明确要求

## 目录结构
- Data/raw/ :原始数据,只读,已在 .gitignore
  - Data/raw/mcp/ :Match Charting Project(github.com/JeffSackmann/tennis_MatchChartingProject)
  - Data/raw/hawkeye/ :Hawk-Eye(github.com/seracio/hawkeye)
  - Data/raw/sackmann/atp、wta/ :Sackmann 数据的第三方镜像(Aneeshers/tennis-sackmann-archive),快照到 2026 年 6 月;Sackmann 的 ATP/WTA 原仓库已下线
- Data/interim/ :中间文件(parquet 等),已在 .gitignore
- Data/processed/ :给 D3 用的最终小文件(JSON 或 CSV,单文件小于 5MB),分子文件夹 ch1 到 ch4 和 shared,会提交 git
- src/ :Python 处理脚本;tests/ :pytest
- index.html、app.js、style.css、Chapter1_Vis 到 Chapter4_Vis :现有网页前端,除非我要求,不要改动
- Data/ 下原有的其他文件不要动;动手前先 ls 看一下
- 本地预览网页:在项目根运行 python -m http.server 8000(直接双击 html 会因 fetch 受限而读不到 JSON)
- 路径映射:我给你的提示词里若出现小写的 data/raw、data/interim、data/processed 或 web/data,一律分别对应上面的 Data/raw、Data/interim、Data/processed、Data/processed

## 已核对的数据事实(我已在本机运行 check.py 核对过)
- charting-m-matches.csv 共 7566 行,charting-w-matches.csv 共 4264 行
- Hawk-Eye catalogue 共 805 行 = 792 场单打 + 13 场其他(男双 6、女双 3、男单资格赛 4);单打 395 男、397 女
- atp_matches_2025.csv 共 2944 行,winner_rank 非空率约 100%
- MCP 逐分表列:match_id, Pt, Set1, Set2, Gm1, Gm2, Pts, Gm#, TbSet, Svr, 1st, 2nd, Notes, PtWinner
- MCP stats 表(男:charting-m-stats-*;女的对应文件需先 ls 确认是否齐全):Overview(set 列取 Total)、ServeBasics、ServeDirection、ReturnOutcomes、Rally、NetPoints、KeyPointsServe、KeyPointsReturn、ShotTypes、ShotDirection
- MCP 的 Tournament 列要先 strip 空白;年终总决赛写作 Tour Finals(男)和 Riyadh Finals(女,只有小组赛);Sackmann 的 tourney_name 大小写不统一(如 Us Open、Wta Finals),匹配前统一转小写
- Hawk-Eye 逐分表约 192,718 个单打分;发球落点坐标和方向约 86% 非空,接发球落点约 61%,最后一拍落点约 82%,破发点约 18,464 个,抢七分约 5,373 个;ball_trajectory 每拍有 hit、peak、net、bounce 四类位置(x, y, z)
- Hawk-Eye 球员名字格式不统一("D.THIEM"、"K. KHACHANOV"):先把 "." 换成空格,再取姓

## 样本定义
- M = MCP 中 2024-01-01 至 2025-12-31 的 Australian Open、Roland Garros、Wimbledon、US Open、Tour Finals,预期 635 场(男 350、女 285),约 116,577 个分;含少量资格赛
- H = Hawk-Eye 的 792 场单打(排除双打和资格赛)
- C = 10 场案例,见 Data/processed/shared/case_matches.csv(match_id 列表在 S4 prompt 里)

## 关联与胜负规则(重要)
- MCP 对 Sackmann:键为 (year, 赛事名小写, round, 双方姓名去重音去标点后排序拼接);必须含 round(2024 年终总决赛辛纳和弗里茨交手过两次);只用 (year, 球员对) 会错配
- Hawk-Eye 对 Sackmann:键为 (year, league, tournament, 双方姓氏排序)
- 预期关联成功:M 约 607/635(未关联的应主要是资格赛),H 约 778/792;未关联的要列出来给我看
- 胜负:主来源是 Sackmann 的 winner、loser;校验用 MCP 最后一分(Set1、Set2、Gm1、Gm2、PtWinner)和 Hawk-Eye 最后一分(p1_cum_sets、p2_cum_sets);输出 winner、loser、winner_source;不一致的单独列表,不要自动覆盖
- 任何代码都不得假设 Player 1 或 match_id 里先出现的人是胜者
- 逐分层面谁赢分,MCP 用 PtWinner,Hawk-Eye 用 point_winner_id

## 尚未核实、动手前必须先自己查证的事项
- MCP 击球编码:先读 tennisabstract.com/charting/meta.html 的说明,不要凭记忆
- Rally 表里带 -1、-2 后缀的行含义:用各行 pts 之和与 Total 对账来判断
- ShotTypes 表里 Fside、Bside、F、B 等行是否互相重叠:先对账,再选互斥行
- Hawk-Eye 坐标系(单位应为米,网在 x=0):用几场比赛的轨迹验证,画图给我看
- Hawk-Eye catalogue 的 match_status(C、I、R)含义:看 ReadME 和数据,确认前不要排除任何比赛
- Hawk-Eye 的 rally_length 含发球,有 -1 等异常值;MCP 的回合长度分档是否含发球,先核对口径

## 性能与工作方式
- 不要 cat 或打印整个数据文件;只用 head、df.info()、df.describe() 看结构
- MCP points 文件很大:先按 match_id 过滤到样本 M 再处理,存成 parquet 到 Data/interim
- Hawk-Eye 只读用到的列;逐拍轨迹先在 3 场案例上试跑,通过后再跑全量
- 长任务放后台运行并写日志,不要在对话里等输出
- 每个任务先进入 plan 模式给我方案,确认后再写代码;先在 3 场比赛上跑通,再跑全量
- 每个脚本末尾打印"验证报告"(行数、缺失率、与预期值对比);写 pytest

## 统计与输出约定
- 比例类指标给 Wilson 95% 置信区间,均值类给 bootstrap 95% 置信区间;样本量 n<30 的格子标记 masked,不要删除
- 随机种子固定为 42
- 每个输出文件附同名 .md,说明字段、样本口径、生成脚本
- MCP 是志愿者标注样本,偏向热门球员和关键比赛:文档和图注都写"在已标注比赛中"
- 数据许可 CC BY-NC-SA 4.0;README 注明 Jeff Sackmann / Tennis Abstract 以及镜像来源
## 前端约定
- 技术:原生 ES modules + D3 v7.9.0(https://cdn.jsdelivr.net/npm/d3@7.9.0/+esm);Sankey 用 d3-sankey@0.12.3(https://cdn.jsdelivr.net/npm/d3-sankey@0.12.3/+esm);不引入打包工具和其他框架。图表不强制用 D3,但统一用 SVG 渲染,点数超过约 5000 才用 Canvas
- 文件命名:每个小节一个 JS 文件,格式 Chap<章>.<节><小节字母>_<图表名>.js,放在对应的 ChapterN_Vis 文件夹,例如 Chapter1_Vis/Chap1.1a_RepeatPlacement.js;引言放 Intro_Vis/Intro_ScoreTimeline.js;第 5 章放 Chapter5_Vis/Chap5_CoordinatedViews.js
- 共享代码放 Shared_Vis/:theme.js(配色、字体、尺寸)、tooltip.js、court.js(球场 SVG,按真实尺寸:单打宽 8.23m、半场长 11.89m、发球线距网 6.40m;坐标约定等 Hawk-Eye 坐标系验证后再定)、data.js(loadJSON、loadCSV,带缓存和错误提示)、bus.js(第 5 章联动用的事件总线)、format.js(百分比、置信区间的格式化)
- 模块契约:每个图表文件必须导出
    export const meta = { id: 'Chap1.1a', title: '...', takeaway: '一句话结论(优先取数据文件的 summary 字段)', data: ['Data/processed/ch1/xxx.json'] };
    export async function render(container, ctx)   // ctx = { d3, theme, tooltip, bus, loadJSON, loadCSV, options }
  render 只往 container 里画,不碰页面其他部分;重复调用要先清空 container;ctx.options.compact 为 true 时画缩略版(第 5 章用)
- 注册:新图表在 app.js 的 CHARTS 数组里加一项 { id, file, mountId };不要改其他图表的代码;单个图表加载失败只在它自己的容器里显示错误
- 数据:前端只读 Data/processed 下的小文件,只做渲染、过滤、排序和轻量重组;不做统计推断。先读同名 .md 了解字段;文件不存在时,按下面的字段说明生成最小 mock 到 Data/processed/_mock/,并把字段约定写进对应 .md,图上必须显示 MOCK 水印。所有 JSON 带 facet 字段(gender、surface、tier 等),方便前端过滤和第 5 章联动
- 视觉规则:色盲友好调色板;每张图有标题、坐标轴名称和单位、图例、样本量 n;masked 格子用斜线纹理并在图例里说明;置信区间必须显示;悬停提示显示具体数值和 n;响应式(SVG viewBox);不使用 localStorage
- 避免拥挤:柱状图一律先聚合再画,不允许一场比赛一根柱子(案例比赛图除外);点超过约 3000 个时用透明度或 hexbin
- 每个图下方一行"数据说明":样本(H、M 或 C)、场次数、时间范围、口径提示
- 代码质量:函数小而清晰,注释写"为什么";不加没用的功能