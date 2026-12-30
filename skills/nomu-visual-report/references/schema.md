# Nomu Visual Report — Schema 与自编参考

本文档供 Agent 按需查阅 `scripts/render.mjs` 的完整 JSON 字段定义、内置 CSS 变量以及各 Nomu 业务场景的拼装示例。

## CLI 命令与参数

```bash
# 1. 标准组件 + 自编块渲染
node "<技能目录>/scripts/render.mjs" render [input.json | -] [选项]

# 2. 整页自编（Shell 模式）
node "<技能目录>/scripts/render.mjs" shell [input.html | -] --title "<标题>" [选项]

# 3. 命令行速查
node "<技能目录>/scripts/render.mjs" schema
node "<技能目录>/scripts/render.mjs" help
```

| 参数 | 说明 |
| --- | --- |
| `-o, --out <file.html>` | 指定输出 HTML 文件路径（自动创建父目录）；不传默认写入 `~/.nomu-reports/` |
| `--title <text>` | 覆盖或指定页面主标题 |
| `--subtitle <text>` | 指定副标题（默认显示生成时间） |
| `--store <text>` | Shell 模式顶栏显示的黄色店铺徽章，如 `Kano Tech SA · 沙特站` |
| `--theme <light\|dark>` | 初始主题（默认 `light`，页面右上角可随时切换） |
| `--allow-script` | 允许 `custom_html` 或 `shell` 中的内联 `<script>` 执行（默认剥离） |
| `--open` / `--no-open` | 是否生成后用系统浏览器打开（默认 `--no-open`） |
| `--replace <old.html>` | 生成新文件后自动删除旧文件 |

## 顶层 JSON 字段

```json
{
  "title": "店铺经营体检与异常清单",
  "subtitle": "2026-12-30 17:40 · 只读诊断与修改预览",
  "file": "sa-store-briefing",
  "theme": "light",
  "replyTitle": "确认执行方案：Kano Tech SA（沙特站）",
  "replyIntro": "请按以下确认清单执行（其余未勾选项暂不处理）：",
  "blocks": []
}
```

- `blocks` 按 12 列网格布局；每个区块可选 `span`（`1`–`12` 整数），省略时取默认列宽。

## 标准区块明细

### 1. `store`（默认 `span: 4`）— Noon 黄店铺单据卡

```json
{
  "type": "store",
  "span": 4,
  "eyebrow": "Active Noon Store",
  "name": "Kano Tech SA",
  "site": "沙特站 (SA)",
  "watermark": "SA",
  "fulfillment": "FBN + FBP",
  "device": "深圳运营主机 · MacBook Pro",
  "statusText": "在线已校验",
  "statusTone": "ok",
  "metrics": [
    { "label": "在售商品", "value": 418 },
    { "label": "异常未售", "value": 4 },
    { "label": "手动隐藏", "value": 27 }
  ]
}
```

### 2. `kpi_trend`（默认 `span: 8`）— KPI + 悬停折线图

- `kpis` 与 `chart` 均可单独使用；`series` 含多个维度时自动出现右上角切换按钮。

```json
{
  "type": "kpi_trend",
  "span": 8,
  "kpis": [
    { "label": "近 30 天销售额", "value": "SAR 86,420", "delta": "+14.8%", "positive": true },
    { "label": "成交件数", "value": "1,284 件", "delta": "+11.2%", "positive": true },
    { "label": "账号健康", "value": "92 / 100", "delta": "1 项预警", "positive": false },
    { "label": "待处理异常", "value": "6 项", "delta": "4 商品 · 2 任务", "positive": false }
  ],
  "chart": {
    "title": "近 30 天经营走势（悬停查看每日明细）",
    "height": 144,
    "series": [
      { "key": "revenue", "label": "销售额", "prefix": "SAR " },
      { "key": "units", "label": "销量", "suffix": " 件" }
    ],
    "points": [
      { "date": "12-01", "revenue": 2180, "units": 32 },
      { "date": "12-15", "revenue": 2940, "units": 43 },
      { "date": "12-29", "revenue": 4120, "units": 62 }
    ]
  }
}
```

### 3. `kpi`（默认 `span: 12`）— 纯 KPI 条

```json
{
  "type": "kpi",
  "title": "多店铺汇总",
  "items": [
    { "label": "在线店铺", "value": "3 家", "delta": "SA / AE / EG" },
    { "label": "合计 30 日销售", "value": "USD 42,180", "delta": "+9.4%", "positive": true }
  ]
}
```

### 4. `offers` / `diff_list`（默认 `span: 8`）— 可筛选、可展开 Diff 列表

- 设 `actionText` 后自动接入页面顶部与底部的「复制执行指令」确认栏；默认展开首条带 `diffs` 的记录。
- 阿拉伯语字段加 `"rtl": true` 自动应用右向左排版与阿拉伯文字体栈。

```json
{
  "type": "offers",
  "span": 8,
  "title": "异常商品排查与修复预览",
  "subtitle": "勾选想要执行的方案，点击整行展开改前/改后对比",
  "filters": ["全部", "审核受阻", "价格异常"],
  "items": [
    {
      "id": "OFF-1",
      "title": "MagSafe 15W 磁吸无线充支架 折叠款 黑色",
      "sku": "KT-MAG-15W-BLK",
      "fulfillment": "FBN",
      "stock": 146,
      "category": "审核受阻",
      "severity": "err",
      "impact": "日均损失约 SAR 1,120",
      "summary": "英文标题含促销词被内容审核退回，且阿拉伯文标题缺失",
      "selected": true,
      "actionText": "更新 KT-MAG-15W-BLK 中英阿标题并重新提交审核",
      "diffs": [
        { "field": "英文标题", "old": "Best Seller 15W Charger", "new": "15W Magnetic Foldable Charger - Black" },
        { "field": "阿拉伯文标题", "old": "（空缺）", "new": "حامل شاحن لاسلكي مغناطيسي قابل للطي بقدرة 15 واط", "rtl": true }
      ]
    }
  ]
}
```

### 5. `sla` / `health`（默认 `span: 4`）— 账号健康 / 库容阈值条

```json
{
  "type": "sla",
  "title": "账号健康指标",
  "badge": "1 项临近红线",
  "badgeTone": "warn",
  "items": [
    { "name": "卖家原因取消率", "current": "1.9%", "target": "≤ 2.0%", "pct": 95, "limitPct": 98, "status": "warn", "note": "近 7 天因 FBP 缺货取消 3 单" },
    { "name": "延迟履约率", "current": "0.8%", "target": "≤ 3.0%", "pct": 27, "limitPct": 98, "status": "ok", "note": "FBN 占比 78%，履约稳定" }
  ]
}
```

### 6. `tasks`（默认 `span: 4`）— 失败任务与待办列表

```json
{
  "type": "tasks",
  "title": "失败上架任务",
  "badge": "2 项",
  "badgeTone": "err",
  "items": [
    {
      "id": "TSK-1",
      "title": "车载磁吸无线充出风口支架（黑色）",
      "meta": "商品上架 · 今天 15:18",
      "reason": "缺少必填规格属性“输入电压”，建议补填 5V/9V 后重试",
      "tone": "err",
      "selected": false,
      "actionText": "为车载磁吸无线充补齐输入电压 5V/9V 并重新提交上架"
    }
  ]
}
```

### 7. `stack`（默认 `span: 4`）— 右侧纵向堆叠容器

用于将 `sla` 与 `tasks` 等小卡上下叠放，和左侧 `span: 8` 的 `offers` 对齐：

```json
{
  "type": "stack",
  "span": 4,
  "blocks": [
    { "type": "sla", "title": "账号健康指标", "items": [] },
    { "type": "tasks", "title": "失败上架任务", "items": [] }
  ]
}
```

### 8. `table`（默认 `span: 12`）— 明细与对比表

- 列配置支持 `align`（`left|right`）、`mono`、`strong`、`bar`（单元格传 `{ "pct": 77, "label": "29%" }`）、`badge`（传字符串或 `{ "tone": "ok|warn|err|info|neutral", "text": "..." }`）。
- 单元格传 `{ "title": "主标题", "sub": "SKU 副行" }` 会自动双行渲染。

```json
{
  "type": "table",
  "title": "近 30 天热销商品 Top 5",
  "subtitle": "合计占全店销售额 91.6%",
  "searchable": true,
  "columns": [
    { "key": "rank", "label": "#" },
    { "key": "product", "label": "商品 / SKU" },
    { "key": "fulfillment", "label": "履约", "badge": true },
    { "key": "share", "label": "占比", "bar": true },
    { "key": "revenue", "label": "销售额", "align": "right", "strong": true }
  ],
  "rows": [
    {
      "rank": 1,
      "product": { "title": "20000mAh 双向快充移动电源", "sub": "KT-PB-20K-BLK" },
      "fulfillment": "FBN",
      "share": { "pct": 100, "label": "29%" },
      "revenue": "SAR 25,276"
    }
  ]
}
```

### 9. `gallery`（默认 `span: 12`）— 在售商品换图对比（适配 `noon-offer-images`）

- 仅渲染 `https://`、`http://` 或 `data:image/...` 图片地址。`status` 支持 `"保留"` / `"新增"` / `"移除"`，`primary: true` 标注主图。

```json
{
  "type": "gallery",
  "title": "换图前 / 后预览 · KT-MAG-15W-BLK",
  "subtitle": "共 5 张图：新增 1 张主图，保留 4 张原图，移除 1 张旧图",
  "before": [
    { "url": "https://f.nooncdn.com/p/pzsku/old-1.jpg", "primary": true, "status": "移除" },
    { "url": "https://f.nooncdn.com/p/pzsku/old-2.jpg", "status": "保留" }
  ],
  "after": [
    { "url": "https://api.kanocifer.chat/uploads/mcp/new-hero.jpg", "primary": true, "status": "新增" },
    { "url": "https://f.nooncdn.com/p/pzsku/old-2.jpg", "status": "保留" }
  ]
}
```

### 10. `split_plan`（默认 `span: 12`）— FBN 送仓拆单与尺寸核对（适配 `noon-fbn-asn-create`）

```json
{
  "type": "split_plan",
  "title": "FBN 送仓预检与自动拆单方案",
  "subtitle": "默认保存为草稿，补齐的包装尺寸将同步回写商品档案",
  "actionText": "按上述 2 张送仓单创建 FBN 草稿，并回写补齐的包装尺寸",
  "capacity": { "used": 620, "limit": 1000, "unit": "件", "note": "本次入仓 120 件，入仓后库容占用 74%" },
  "shipments": [
    {
      "warehouse": "利雅得主仓 RUH-01",
      "routeTag": "标准小件路由",
      "totalQty": 90,
      "items": [
        { "sku": "KT-MAG-15W-BLK", "title": "磁吸无线充支架", "qty": 60, "dimensions": "18×12×6 cm · 0.42 kg", "dimStatus": "已补齐" },
        { "sku": "KT-GAN-65W-WHT", "title": "65W 氮化镓快充头", "qty": 30, "dimensions": "11×8×5 cm · 0.24 kg", "dimStatus": "已有" }
      ]
    }
  ]
}
```

### 11. `cards`（默认 `span: 12`）— 卡片墙（适配 `noon-team-sync` 共享池 / 多店概览）

```json
{
  "type": "cards",
  "title": "团队共享中转站待认领商品",
  "subtitle": "认领后将从共享列表移除并独占进入你的草稿箱，勾选后再复制确认指令",
  "items": [
    {
      "id": "POOL-1",
      "title": "桌面磁吸三合一折叠充电座",
      "subtitle": "1688 采集 · 来源：运营小陈",
      "image": "https://example.com/item.jpg",
      "badge": "6 张图片",
      "badgeTone": "info",
      "meta": [{ "label": "采集时间", "value": "今天 14:20" }, { "label": "目标店铺", "value": "Kano Tech SA" }],
      "selectable": true,
      "actionText": "认领共享商品“桌面磁吸三合一折叠充电座”到深圳运营主机草稿箱"
    }
  ]
}
```

### 12. `callout`（默认 `span: 12`）— 结论 / 风险提示

```json
{
  "type": "callout",
  "tone": "warn",
  "title": "本次巡检核心结论",
  "body": "近 30 天销售额 **SAR 86,420（+14.8%）**；优先处理 2 款审核受阻主推商品，预计可挽回日销 **SAR 1,840**。"
}
```

## Agent 自编区块与 Shell 模式

### 自编块：`markdown` / `custom_html` / `custom_svg`

```json
{
  "type": "custom_html",
  "span": 6,
  "title": "自定义利润对比",
  "css": ".demo-row{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);}",
  "html": "<div class=\"demo-row\"><span>FBN 单件毛利</span><strong style=\"color:var(--success-ink)\">SAR 44.1</strong></div>"
}
```

### 可复用的 Nomu Dispatch CSS 变量与工具类

Agent 在编写 `custom_html` 或 `shell` 模式页面时，直接复用以下已内置变量与类，即可自动适配浅色/深色模式：

- **背景层级**：`--page`（底色）、`--surface`（主卡）、`--card`（嵌套容器）、`--secondary`（次级控件）
- **文字与边框**：`--ink`（主文字）、`--muted-text`（次要文字）、`--border`（分隔线）、`--control-border`（控件外框）
- **品牌与语义色**：`--nomu-accent`（Noon 黄）、`--nomu-accent-ink`、`--success-soft` / `--success-ink`、`--warning-soft` / `--warning-ink`、`--destructive-soft` / `--destructive-ink`、`--info-soft` / `--info-ink`
- **常用内置类**：`.nm-grid` + `.nm-span-1..12`、`.nm-card`、`.nm-badge nm-badge-{ok|warn|err|info|yellow|neutral}`、`.nm-btn-primary`、`.nm-btn-accent`、`.nm-btn-ghost`、`.nm-table`、`.nm-diff-grid`、`.nm-tnum`、`.nm-mono`、`.nm-rtl`
- **内置回执弹窗 API**（在 `--allow-script` 下可用）：`window.NomuReport.openReply(text)`、`window.NomuReport.toast(msg)`
