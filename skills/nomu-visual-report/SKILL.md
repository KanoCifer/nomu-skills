---
name: nomu-visual-report
description: 将 Noon 店铺经营体检、多店铺对比、异常商品诊断与改前改后对比、在售商品换图预览、FBN 送仓拆单与库容核对、批量任务排查以及团队共享商品选品等信息，通过本地脚本生成单页可交互 HTML 可视化报告，也支持由 AI 自由编写定制交互看板。当汇报内容包含多维经营指标、趋势图表、批量清单、视觉对比或写前逐项确认时使用。
---

# Nomu 可视化 HTML 报告（Dispatch 商单台账）

使用本技能内置的零依赖脚本 `scripts/render.mjs`，把从 Nomu 获得的店铺、商品、任务与 FBN 送仓信息渲染为单文件可离线打开的 HTML 可视化页面（支持深浅色切换、悬停趋势图、改前/改后对比、阿拉伯语 RTL 排版与一键复制执行确认指令）。

## 沟通与内容原则

- 页面标题、指标、诊断说明和确认指令一律使用通俗的电商业务语言：店铺名称与站点、电脑名称、商品标题与货号（SKU）、销售额、销量、账号健康指标、改前/改后内容、送仓仓库与件数。
- 不要在页面或对话中暴露内部工具名、内部字段名、风险分级代码、OAuth 权限、接口路径或原始错误码，除非用户主动询问。
- 页面为只读可视化展示，不会直接改动线上店铺数据；涉及修改商品、上架、建单或认领时，通过页面勾选并复制确认指令回对话，经用户确认后再执行。

## 何时生成可视化页面

- **默认生成**：店铺经营日报与健康体检、多店铺跨站对比、异常商品诊断与修改前预览、商品换图前/后画廊对比、FBN 送仓建单拆单与库容预检。
- **按需生成（批量或复杂场景）**：批量失败上架任务排障、多货件/多日期 FBN 仓位演练、批量复制跟卖风控对比、完整采集草稿双语就绪检查单、浏览团队共享池多款候选商品，或用户要求临时定制可视化看板（如毛利试算器、促销模拟）。
- **保持纯文本**：写操作完成后的简短结果回执、单条简单查询（查单品价格/单台电脑是否在线）、异常拦截提示（未登录/店铺不一致），或用户明确要求纯文本回复。

## 第一步：检查并引导安装 Node.js（必需）

`scripts/render.mjs` 仅依赖 **Node.js 20+**，无需安装任何第三方 npm 包。执行渲染前先检查环境：

```bash
node --version
```

- 若返回 `v20.x` 或更高版本，直接进入下一步。
- 若提示 `command not found` 或主版本号低于 20：**先向用户说明需要安装 Node.js 20+（LTS）才能本地生成可视化 HTML 报告**，给出对应系统的安装命令，并在获得用户明确同意后再执行安装：
  - **macOS**：
    - 先检查 `command -v brew`；已装 Homebrew 时执行 `brew install node`。
    - 未装 Homebrew 时，可改用 `nvm` 安装 LTS（会向 `~/.zshrc` 或 `~/.bash_profile` 写入初始化行，需提前告知用户），或请用户前往 https://nodejs.org 下载 macOS LTS 安装包。
  - **Windows**：
    - 可用 `winget` 时执行 `winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements`（无 `winget` 时前往 https://nodejs.org 下载安装包）。
    - 装完后若当前终端尚未刷新 `PATH` 导致 `node` 仍不可用，可直接调用 `"C:\Program Files\nodejs\node.exe"` 校验版本与执行脚本，并提示用户重开终端后 `node` 命令即生效。
  - **Linux**：
    - 优先使用已有版本管理器（如 `nvm install --lts`）或发行版 Node.js 20+ 官方源；若首次安装 `nvm`，先告知用户其会修改 shell 配置文件，安装后需 `source` 配置或新开终端。
- 安装完成后再次运行 `node --version`（Windows 未刷新 `PATH` 时用 `"C:\Program Files\nodejs\node.exe" --version`）确认生效。
- 若用户暂不想安装或安装失败，不要中断任务：直接改为清晰的 Markdown 文本汇报结果，并提示安装 Node.js 后即可开启 HTML 可视化报告。

## 第二步：定位脚本路径

- 在会自动展开 `${CLAUDE_SKILL_DIR}` 的客户端中，直接使用 `node "${CLAUDE_SKILL_DIR}/scripts/render.mjs"`。
- 在其他客户端中，将 `${CLAUDE_SKILL_DIR}` 替换为本 `SKILL.md` 所在的绝对目录（常见位置：`~/.agents/skills/nomu-visual-report`、`~/.claude/skills/nomu-visual-report` 或仓库内 `skills/nomu-visual-report`），首次调用前可用 `test -f "<目录>/scripts/render.mjs"` 核实路径。

## 第三步：按三层能力生成 HTML

完整区块字段与示例见 `references/schema.md`，也可运行 `node "<技能目录>/scripts/render.mjs" schema` 快速查看。

### 方式 1：标准业务组件拼装（首选，覆盖大多数 Nomu 场景）

通过 12 列网格拼装标准区块，保证样式、深浅色、打印与确认回执完全一致：

- `store`（默认 4 列）：Noon 黄店铺单据卡（店铺名、站点、履约、执行设备、在线态、核心计数）
- `kpi_trend`（默认 8 列） / `kpi`（12 列）：指标卡 + 30 天悬停折线图（支持多指标切换）
- `offers` / `diff_list`（默认 8 列）：可筛选、可展开的改前/改后 Diff 清单（支持阿拉伯语 `rtl: true` 与勾选确认）
- `sla` / `health`（默认 4 列）：账号健康或 FBN 库容阈值进度条
- `tasks`（默认 4 列）：失败任务或待办清单（支持勾选重试）
- `table`（默认 12 列）：支持站内筛选、占比条和状态徽章的明细表（Top 热销、跨店对比、仓位矩阵）
- `gallery`（默认 12 列）：在售商品换图改前/改后缩略图对比
- `split_plan`（默认 12 列）：FBN 送仓自动拆单方案、库容占用与包装尺寸核对
- `cards`（默认 12 列）：团队共享池或多店铺卡片墙（支持缩略图与单选/多选认领）
- `callout`（默认 12 列）：结论前置或风险预警提示条
- `stack`（默认 4 列）：纵向堆叠多个小卡（例如把 `sla` 和 `tasks` 叠在右侧配左侧 8 列主卡）

通过 stdin heredoc 一次完成渲染：

```bash
node "<技能目录>/scripts/render.mjs" render - <<'NOMU_EOF'
{
  "title": "店铺经营体检与异常清单",
  "file": "sa-store-briefing",
  "blocks": [
    { "type": "store", "span": 4, "name": "Kano Tech SA", "site": "沙特站 (SA)", "fulfillment": "FBN + FBP", "statusText": "在线已校验", "metrics": [{ "label": "在售商品", "value": 418 }] },
    { "type": "kpi_trend", "span": 8, "kpis": [{ "label": "近 30 天销售额", "value": "SAR 86,420", "delta": "+14.8%", "positive": true }] }
  ]
}
NOMU_EOF
```

### 方式 2：在标准页面中插入 Agent 自编块

当标准区块差一小块表达时，直接在 `blocks` 中插入以下区块，自动复用 Nomu 卡片外观与深浅色 Token：

- `markdown`：自由撰写 Markdown（支持标题、列表、引用、表格及 `ok` / `warn` / `err` 状态徽章）。
- `custom_html`：自由编写 HTML 与局部 `css`（可使用 `--surface`、`--card`、`--border`、`--ink`、`--muted-text`、`--nomu-accent`、`--success-ink`、`--warning-ink`、`--destructive-ink`）。
- `custom_svg`：自由绘制自定义 SVG 流程图、结构图或数据图。

### 方式 3：整页自编模式（Shell 模式）

当需要高度定制的专属视图或交互工具（如 FBN/FBP 毛利试算器、大促定价模拟器、自定义复盘看板）时，使用 `shell` 子命令。脚本自动包裹 Nomu Dispatch 顶栏、全部设计变量、深浅色切换、打印样式以及 `window.NomuReport.openReply(text)` 回复弹窗：

```bash
node "<技能目录>/scripts/render.mjs" shell - --title "FBN 单品毛利试算器" --store "Kano Tech SA · 沙特站" --allow-script <<'NOMU_EOF'
<section class="nm-card">
  <!-- Agent 自行编写的业务 HTML 与交互脚本 -->
</section>
NOMU_EOF
```

### 自编内容安全规则

- 默认禁止 `custom_html` 和 `shell` 中的 `<script>` 与内联事件；仅当 Agent 自己编写交互小工具时，才显式加 `--allow-script`。
- 严禁把 Noon 线上抓回来的商品标题、描述、评论等不可信文本直接拼进 `custom_html` 或 `shell` 的脚本中；这类数据务必走标准组件字段或做好 HTML 转义。

## 第四步：读取输出并回复用户

- 默认输出目录为 `~/.nomu-reports/<时间戳>-<slug>.html`（若环境限制写入主目录，脚本会自动退回系统临时目录并打印 `!` 提示；如需落盘到工作区可加 `-o <路径.html>`）。
- 需要原地更新刚生成的页面时，传 `--replace <上次输出的绝对路径>` 覆盖替换；需要直接唤起系统浏览器时加 `--open`。
- 渲染成功后，脚本输出 `✓ <绝对路径>`。在对话中仅回复 **2–4 行**：
  1. 核心结论与关键风险（1–2 句，业务语言）
  2. 若页面包含可勾选待办，提示用户可在页面勾选后点「复制执行指令」发回确认
  3. 末尾给出可点击的本地文件链接：`[file://<绝对路径>](file://<绝对路径>)`
- 不要把完整 JSON 或 HTML 源码贴回聊天框。
