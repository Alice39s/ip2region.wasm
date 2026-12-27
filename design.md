---
name: ip2region-wasm-design
description: 开发者文档的入口、长文和单栏工具。用地图册的图文比例、字阶和索引组织屏幕，兼顾桌面阅读与触屏操作。
version: 2026-12-27.2
---

## 1. 适用范围

- [MUST] 适用于文档站的导航、图文入口、正文、表格、操作区和搜索浮层。终端输出沿用终端自身的呈现方式。
- [MUST] 冲突时依次保护事实与用户要求、可访问性、任务路径、现有组件约定、品牌细节。
- [SHOULD] 入口采用浅色纸面。阅读区和操作区提供浅深两套配色。（Decision。长时间阅读时保留系统主题选择。）

## 2. 视觉定位

- [SHOULD] 以印刷地图册为参照。大幅图形占中列，读者可沿两侧同一条水平线对读标题和数值。图上只强调当前选点。（Decision。图形和文本要表达同一条记录。）
- [SHOULD] 读者习惯浏览代码。正文用比例字体，标识符和原始值用等宽字体。标题直接写对象，操作名称写动词和对象。（Decision。便于对比长串内容。）

## 3. 结构和构图

- [SHOULD] 图文入口采用三栏。左栏放左对齐的主标题、两三行用途和主链接。中栏放一幅完整的正投影点阵图。右栏以细线排布选中记录。下沿用一排可切换的实例收尾。（Decision。对应 Taste 的 triptych 构图。）
- [SHOULD] 大屏导航、图文和底部索引共用 1280px 上限。1440px 屏幕两侧各留 80px。图文区以一屏为起点，内容或字号增大时自然增高。（Decision。保证图形完整和控件可达。）
- [SHOULD] 阅读区沿用左侧目录、中栏正文、右侧章节索引。标题、摘要、正文和页尾翻页链接共用左边线。复制和下载入口靠近标题。（Decision。保留 Fumadocs 的键盘和章节导航。）
- [SHOULD] 工具区沿正文左边线单列展开，主输入与提交按钮同行，反馈紧跟输入，结果按行排列，原始值可选中复制。（Decision。减少表单与结果之间的视线移动。）

## 4. 视觉规则

- [MUST] 页首字标用 IBM Plex Mono 600，字距 -0.045em。名称和后缀连写，后缀与地球图标共用主色。常规尺寸为 17px，窄屏为 15px。视口不足 16rem 时保留图标和可访问名称。
- [SHOULD] 分享图用 1200 × 630 的浅色纸面。左侧字标、标题、摘要和网址共用左边线，右侧放完整的点阵地球。标题采用 64px，摘要采用 24px，网址采用 18px 等宽字体。（Decision。便于读者区分页面并识别来源。）
- [SHOULD] 入口拉丁标题用 Familjen Grotesk 400，中文用 Noto Sans SC 500。桌面标题 50–64px，行高 1.09，字距 -0.04em。手机按宽度取 31–40px，行高 1.15。阅读区标题 32–40px，行高 1.25。二级标题 24px，正文 16px / 1.75，标签 13–14px / 1.5。（Observation。见页面标题和 DocsBody 的字号。）
- [SHOULD] 纸面用 #dfdedb，次表面 #d3d2ce，文字 #26251e，次文字 #5a5850，主操作 #2456d6 配白字。正文用更浅的 #faf9f6，深色用 #191a1c、#f3f2ed、#a4baff。状态错误用 #a12d1f 或深色背景上的 #ffada0。（Decision。Taste 的 stone-blueprint 配色，浅正文用于连续阅读。）
- [SHOULD] 版心用 12 列，间距 24px，大屏三栏各占 3、6、3 列。640–1023px 时标题和图形并排，记录另占一行。低于 640px 时单列，两侧各留视口宽度的 5.2%，上限 20px。下方索引在 336–1023px 分两列，更窄时单列。（Observation。见 AtlasView 的网格和边距。）
- [SHOULD] 阅读栏宽度上限 900px，大屏两侧内边距各 32px，手机各 16px。表单按 20px 的间隔分组。短数据行的名称和数值两端对齐，数值使用等宽数字。过窄时让数值换到下一行。（Observation。见 DocsPage、Playground 和 Timings。）
- [SHOULD] 同层信息之间用 1px 墨色低透明度分隔线。按钮用 4px 圆角，操作区域最多 8px。浮层以外不投影。（Decision。让点阵图保持最高视觉权重。）
- [MUST] 每页一个 h1。正文随字号重排。宽表格仅在自身区域横向滚动，表头与单元格按列对齐。弹窗中的表格结果按行展示，标识符允许折行。
- [MUST] 正文代码按可用宽度折行，右侧给复制按钮留出 48px。入口的示例代码在容器宽度低于 34rem 时折行。复制时保留原文的缩进和换行。
- [MUST] 控件有名称和可见焦点。输入有可见标签。错误要给出恢复操作，加载与空结果使用不同文本。禁用状态同步改变对比度和原生属性。
- [SHOULD] 指针悬停时改变下划线或明度。入口、表单和触屏目录链接的操作区高至少 44px。紧凑的工具栏保留组件默认间距。文本框字号至少 16px，允许粘贴。（Decision。兼顾触屏与键盘。）
- [MUST] 轮播提供暂停和继续按钮。焦点通过键盘进入选项时暂停，离开视口时停止计时。系统要求减少动态效果时默认静止，切换后直接呈现终态。图形外保留同等信息的文本。
- [SHOULD] 首页的性能对比使用深蓝黑底和等宽数字，以蓝色标明当前项目。条形从共同的零点开始，长度与吞吐量成正比，数字和单位始终可见。窄屏把筛选器和图表分行排列。（Decision。便于同一条件下比较多组实测值。）
- [SHOULD] 地图用真实海岸线、透视缩短的点阵和细经纬线。图标取自 Lucide，旗帜采用现有组件。地区图以城市为单位，点只表达示意位置。（Decision。原始记录没有精确位置。）

## 5. 可复用组件

| 角色       | 实现名称或数值                            | 来源                                             | 适用条件                         | 状态   |
| ---------- | ----------------------------------------- | ------------------------------------------------ | -------------------------------- | ------ |
| 页首标识   | Wordmark                                  | website/components/brand.tsx                     | 入口和侧栏                       | 已实现 |
| 字体与颜色 | paper、reading、primary、secondary、focus | website/components/brand.tsx                     | 纸面、阅读区、操作和键盘焦点     | 已实现 |
| 图文入口   | Atlas，children 为左栏                    | website/components/atlas.tsx                     | 选项与地图需要联动               | 已实现 |
| 地图       | Earth                                     | website/components/earth.tsx                     | 正投影点阵和城市标注             | 已实现 |
| 示例代码   | Examples、CopySource                      | website/components/examples.tsx、copy-source.tsx | 同一任务的不同环境               | 已实现 |
| 搜索       | Search                                    | website/components/search.tsx                    | 需要呈现表格中的命中项           | 已实现 |
| 首页对比   | Throughput                                | website/components/throughput.tsx                | 按地址族、分布和线程数比较吞吐量 | 已实现 |
| 数据对照   | Timings                                   | website/components/timings.tsx                   | 按输入条件比较同一单位的数值     | 已实现 |
| 正文       | DocsLayout、DocsPage、DocsBody            | fumadocs-ui                                      | 长文及工具页                     | 已实现 |
| 文档操作   | MarkdownCopyButton、ViewOptionsPopover    | fumadocs-ui、fumadocs-extras                     | 可导出的长文                     | 已实现 |
| 分享图     | Wordmark、Earth、页面标题和摘要           | website/social-cards.mjs                         | 链接预览                         | 已实现 |
| 操作区     | Playground，locale 指定文案               | website/components/playground.tsx                | 单文件、单输入                   | 已实现 |

- [SHOULD] 上表列出共享名称。页面局部样式限于 Tailwind 工具类，可以改变排列和留白。共享字体、边界和表面在所属组件中调整。（Decision。避免多套控件样式。）

## 6. 文案和数字

- [MUST] 示例标清数据来源。时长和容量保留单位。性能数字同时交代输入分布和环境。未知值明确标为未知。
- [SHOULD] 排名表将名次、名称、原始数值和相对速度放在同一行，最优值用主色。多列对照表按每行的指标方向标出最优值，保留原始数字和单位。窄屏优先保留原始值，将条形移到数值下方。（Decision。便于从紧凑的表格中找到同条件下的最快结果。）
- [SHOULD] 标识符保持原文。数值使用等宽数字，范围和单位在同一行。中文与拉丁单词间留空格。（Decision。便于核对和复制。）
- [SHOULD] 数据表中的名称链接用主色。版本和提交放在名称下方，采用等宽字体。窄列允许链接之间换行，保持每个提交缩写完整。（Decision。便于逐行核对测量版本。）

## 7. 常见误用

- [SHOULD] 避免居中大标题接同形卡片网格、卡片套卡片和装饰性图标底板。
- [SHOULD] 避免在组件中另设字体、字重和颜色，避免让重要文字使用小号浅色字。
- [SHOULD] 版本、来源和编号用普通文字，避免胶囊标签。

## 8. 实现入口

- [SHOULD] 样式从 website/app/globals.css 和 website/components/brand.tsx 引入。Fontsource 提供站内字体。用 next/font/local 预加载 Familjen Grotesk 和 IBM Plex Mono 的拉丁字符，中文按页面文字加载 Noto Sans SC 分片。Fumadocs 的 RootProvider 控制阅读主题。（Observation。见 brand.tsx 和静态页面的字体预加载链接。）
- [SHOULD] 地图使用 Natural Earth 的 world-atlas 陆地数据。D3 地理投影负责形状，Motion 负责转动。旗帜从 @sankyu/react-circle-flags 按国家代码引入。站点图标使用 Lucide Globe。各项来源和许可见静态站的 `/third-party.txt`。（Observation。见 Earth、AtlasView 和站点资源清单。）
- [SHOULD] 入口按 `<Atlas><h1>…</h1><p>…</p></Atlas>` 排列左栏。工具区使用 `<Playground locale="zh" databases={databases} />`。（Decision。由外层提供排版，业务组件自行处理反馈。）
