# 思维导图项目源码简报

检索和下载日期为 2026-12-22。本次按思维导图核心能力、GitHub 关注度、源码可读性筛选，下载了三个官方仓库的默认分支浅克隆，未安装依赖、未启动应用、未运行项目测试。以下实现分析来自本地固定提交的静态阅读。

## 检索范围与关注度

检索覆盖 GitHub 的 [mindmap 主题按星标排序](https://github.com/topics/mindmap?o=desc&s=stars)、[mind-mapping 主题按星标排序](https://github.com/topics/mind-mapping?o=desc&s=stars)，以及官方仓库 README。主题集合包含 Mermaid、思源、Drawnix 等综合工具，因此这里是专项候选比较，不能视为 GitHub 全站前三名。星标为网页显示的约数，可能随时间和缓存变化。

| 候选项目 | 约星标 | 本次处理 | 定位和限制 |
| --- | --- | --- | --- |
| [markmap/markmap](https://github.com/markmap/markmap) | 13.4k | 下载并研究 | Markdown 驱动的导图，MIT |
| [wanglin2/mind-map](https://github.com/wanglin2/mind-map) | 13.3k | 下载并研究 | 中文 Web 编辑器及核心库，MIT，开源部分已停止维护 |
| [freeplane/freeplane](https://github.com/freeplane/freeplane) | 4.6k | 查询候选 | Java 桌面应用，GPL-2.0，未在本次下载范围内 |
| [hizzgdev/jsmind](https://github.com/hizzgdev/jsmind) | 3.8k | 查询候选 | JavaScript 导图库，未在本次下载范围内 |
| [SSShooter/mind-elixir-core](https://github.com/SSShooter/mind-elixir-core) | 3.2k | 下载并研究 | TypeScript 导图编辑核心，MIT |

思绪 README 明确区分开源库/Web 和闭源客户端。开源部分停止维护，客户端及插件仍维护，不能将客户端的新功能直接归为本仓库的能力。来源见 [README 固定版本](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/README.md#L12-L32)。

## 下载版本

| 本地目录 | 完整提交 SHA | 提交时间 |
| --- | --- | --- |
| `Canvas-References/mind-map` | `5ee941de4aa135057383af47f08b4e1b7e172c26` | 2026-11-25，UTC+08 |
| `Canvas-References/markmap` | `af00ac5d581f1cfd63f48c0fb7979bbb7667795f` | 2026-12-17，UTC+09 |
| `Canvas-References/mind-elixir-core` | `bb2139de2d46e68e0504b6c317f97357838dbcb3` | 2026-12-21，UTC+08 |

三者均保留 `.git` 和上游许可证，下载后 `git status --short` 均为空。提交时间表示该快照的最新提交时间，不代表所有模块仍积极维护。

## 思绪的节点编辑与布局

- 节点采用 `data` 与 `children` 的树形结构。`data.uid` 标识节点，`text`、`expand`、`richText` 等字段承载显示和展开状态。[Render.js 的 insertChildNode](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/simple-mind-map/src/core/render/Render.js#L893)先关闭文本框，再按选中节点创建子树、补充 UID、自动展开父节点，最后调用重绘。支持同时向多个选中节点添加子节点。
- 交互通过 `INSERT_CHILD_NODE`、`SET_NODE_TEXT` 等命令分发。[Command.js](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/simple-mind-map/src/core/command/Command.js#L64)在命令执行后收集历史，历史使用 JSON 快照，过滤选择操作和重复状态，并限制最大条数。该结构适合参考命令入口与撤销逻辑的组织方式，大图场景仍需评估快照体积。
- [TextEdit.js](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/simple-mind-map/src/core/render/TextEdit.js#L310)创建定位覆盖层和 `contenteditable` 文本框，处理粘贴、快捷键传播与实时文本变更。可以参考它如何把 SVG 节点显示与原生文本编辑结合。
- [MindMap.js](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/simple-mind-map/src/layouts/MindMap.js#L14)分三步布局，先计算尺寸、左右方向和水平位置，再排列纵向位置，最后扩展兄弟子树间距。根节点分支默认按索引交替分配左右，后代继承方向。连线单独支持折线、直线和曲线。
- [markdownTo.js](https://github.com/wanglin2/mind-map/blob/5ee941de4aa135057383af47f08b4e1b7e172c26/simple-mind-map/src/parse/markdownTo.js#L1)使用 `mdast-util-from-markdown`，通过标题深度栈构造层级，递归处理列表。当前函数最终返回 `root.children[0]`，输入多个并列顶层标题时不能假设全部保留。转换主要提取文字，普通段落及丰富格式的保留能力需要另行设计。

## Markmap 的 Markdown 与渲染管线

- 本次版本采用 [parse.ts](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/parse/src/parse.ts#L26)中的 unified/remark 管线，支持 GFM、YAML frontmatter、引用解析和额外插件。不要直接套用旧版教程中关于解析器和包结构的描述。
- [to-tree.ts](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/parse/src/to-tree.ts#L20)用栈把标题深度转换成树，列表项递归成为子节点，其他块作为节点 notes 保存。只有一个一级标题时提升为根，否则保留合成根。节点记录源码位置，可用于编辑器与导图的定位联动。
- [tree.ts](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/render/src/layouts/tree.ts#L23)使用 `d3-flextree`，输入每个节点实际测量的宽高，以高度作为横向树的排列宽度，以节点宽度加层级间距作为纵深，再交换布局坐标。折叠节点不参与后代布局。
- [two-sided.ts](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/render/src/layouts/two-sided.ts#L23)按叶子数量平衡根节点两边的连续分支，保留文档顺序。左右分别调用树布局，左侧镜像。分配权重忽略折叠状态，避免用户折叠节点时整个分支换边。
- [render.ts](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/render/src/render.ts#L1)分离内容测量、布局和绘图原语。[markmap.ts 的 setTree](https://github.com/markmap/markmap/blob/af00ac5d581f1cfd63f48c0fb7979bbb7667795f/packages/view/src/markmap.ts#L294)替换树时保留仍存在节点 ID 的折叠状态。编辑流程适合文本输入后重新解析，再更新视图。若需要鼠标直接新增或重命名节点，还需设计与原始 Markdown 的双向映射。

## Mind Elixir 的交互编辑核心

- [nodeOperation.ts](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/nodeOperation.ts#L42)直接维护 `NodeObj` 树和对应 DOM。新增子节点时补齐 parent 指针、创建 wrapper、更新 DOM、发出 operation 事件并进入编辑。插入兄弟、父节点和移动节点有独立操作函数，适合参考可编辑导图的 API 边界。
- [dom.ts 的 openInlineEditor/editTopic](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/utils/dom.ts#L337)创建 `contentEditable='plaintext-only'` 覆盖层，对齐节点文字区域并暂时隐藏原文字。失焦提交时用 `innerText` 保留换行，更新 topic、重绘连线，发出 finishEdit 事件。当前逻辑忽略空字符串提交，应在产品需求中决定是否保留这一行为。
- [layout.ts](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/utils/layout.ts#L8)建立左侧、根节点、右侧容器，配合 [index.css](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/index.css#L70)的 Flex 排版。未指定方向的一级分支按两侧数量补齐，另外支持向下布局。布局思路偏浏览器 DOM 排版。
- 节点 Markdown 显示通过外部 `markdown` 回调接入，见 [dom.ts](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/utils/dom.ts#L54)。完整文档导入需要额外的 Markdown 到节点树转换层。[plaintextToMindElixir.ts](https://github.com/SSShooter/mind-elixir-core/blob/bb2139de2d46e68e0504b6c317f97357838dbcb3/src/utils/plaintextToMindElixir.ts#L71)提供另一条缩进纯文本导入路径，使用缩进栈、多顶层合成根和延迟解析连线引用。

## 后续产品参考建议

1. 若目标是白板中可直接编辑的导图，优先研究 Mind Elixir 的节点操作、内联编辑和事件结构，再对接白板自己的坐标、选择与撤销系统。嵌入后需要实际验证缩放、文本编辑定位和跨图选择。
2. 若目标是 Markdown 或 AI 大纲生成导图，优先借鉴 Markmap 的 AST、notes、尺寸测量和双侧布局。保留稳定节点 ID 有利于持续编辑时保持折叠状态。
3. 若目标是完整中文思维导图产品，思绪具备丰富的命令、布局和插件实现可供学习。由于开源部分停更，应按固定版本评估需要接管的维护工作。
4. 在自有数据模型中明确区分导图的父子关系、节点内容、自由连线和视图状态，后续再实现上述库的数据适配。先做节点创建、编辑、拖动、折叠、撤销、导入导出的小型验证，再决定集成范围。

以上为源码参考建议，尚无安装运行、性能、触屏或浏览器兼容性实测结论。本次没有修改三个上游仓库内容。
