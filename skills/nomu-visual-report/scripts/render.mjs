#!/usr/bin/env node
/**
 * Nomu Visual Report CLI (Dispatch Theme)
 * Zero-dependency Node.js 20+ ESM script that renders Nomu CloudMCP data
 * or Agent-authored HTML/Markdown into a self-contained single-file HTML report.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawn } from "node:child_process";

const NODE_MAJOR = Number.parseInt(process.versions.node.split(".")[0], 10);
if (Number.isNaN(NODE_MAJOR) || NODE_MAJOR < 20) {
  console.error(
    `✗ 需要 Node.js 20 或更高版本（当前 ${process.versions.node}）。\n` +
      `  macOS:   brew install node\n` +
      `  Windows: winget install OpenJS.NodeJS.LTS\n` +
      `  Linux:   https://nodejs.org/ 或使用 nvm install --lts`
  );
  process.exit(1);
}

const VALID_BLOCK_TYPES = new Set([
  "store",
  "kpi_trend",
  "kpi",
  "offers",
  "diff_list",
  "sla",
  "health",
  "tasks",
  "table",
  "gallery",
  "split_plan",
  "cards",
  "callout",
  "stack",
  "markdown",
  "custom_html",
  "custom_svg",
]);

const DEFAULT_SPAN = {
  store: 4,
  kpi_trend: 8,
  kpi: 12,
  offers: 8,
  diff_list: 8,
  sla: 4,
  health: 4,
  tasks: 4,
  table: 12,
  gallery: 12,
  split_plan: 12,
  cards: 12,
  callout: 12,
  stack: 4,
  markdown: 12,
  custom_html: 12,
  custom_svg: 6,
};

function printHelp() {
  console.log(`Nomu Visual Report CLI (Dispatch)

用法:
  node render.mjs render [input.json | -] [选项]
  node render.mjs shell  [input.html | -] [选项]
  node render.mjs schema
  node render.mjs help

常用选项:
  -o, --out <file.html>     指定输出 HTML 路径（默认写入 ~/.nomu-reports/）
  --title <text>            覆盖或指定页面标题
  --subtitle <text>         指定副标题（主要用于 shell 模式）
  --store <text>            顶部店铺标签（用于 shell 模式，如 "Kano Tech SA · 沙特站"）
  --theme <light|dark>      初始主题（默认 light）
  --allow-script            允许 custom_html 或 shell 中的内联 <script> 执行
  --open                    生成后自动用系统默认浏览器打开
  --no-open                 不自动打开浏览器（默认）
  --replace <old.html>      生成成功后删除旧报告文件

示例:
  node render.mjs render - <<'EOF'
  { "title": "店铺体检日报", "blocks": [ ... ] }
  EOF

  node render.mjs shell - --title "FBN 利润试算器" --allow-script <<'EOF'
  <section class="nm-card">...</section>
  EOF`);
}

function printSchema() {
  console.log(`Nomu Visual Report JSON Schema 速查:
顶层字段:
  title         string (必填) 页面主标题
  subtitle      string        副标题（默认显示生成时间）
  file          string        英文短文件名 slug（用于默认输出命名）
  generatedAt   string        生成时间（默认自动填当前时间）
  theme         "light"|"dark"
  replyTitle    string        复制给 AI 的确认指令标题
  replyIntro    string        确认指令引导语
  blocks        Block[] (必填) 按 12 列网格拼装的区块数组

标准区块 type 及默认 span:
  store (4)       Noon 黄店铺单据卡 { name, site, watermark, fulfillment, device, statusText, statusTone, metrics:[{label,value}] }
  kpi_trend (8)   KPI + 交互折线图 { kpis:[{label,value,delta,positive}], chart:{ title, series:[{key,label,prefix,suffix}], points:[{date,...}] } }
  kpi (12)        纯 KPI 条 { items:[{label,value,delta,positive}] }
  offers (8)      可筛选可展开 Diff 列表（别名 diff_list）{ title, subtitle, filters:[], items:[{id,title,sku,fulfillment,stock,category,severity,impact,summary,selectable,selected,actionText,diffs:[{field,old,new,rtl}]}] }
  sla (4)         健康/库容阈值条（别名 health）{ title, badge, badgeTone, items:[{name,current,target,pct,limitPct,status,note}] }
  tasks (4)       任务/待办列表 { title, badge, badgeTone, items:[{id,title,meta,reason,tone,selectable,selected,actionText}] }
  table (12)      数据表 { title, subtitle, searchable, columns:[{key,label,align,mono,bar,badge}], rows:[{}] }
  gallery (12)    商品换图改前/改后对比 { title, subtitle, before:[{url,label,status}], after:[{url,label,status,primary}] }
  split_plan (12) FBN 送仓拆单与尺寸核对 { title, subtitle, sealMode, capacity:{used,limit,unit,note}, shipments:[{warehouse,routeTag,totalQty,items:[{sku,title,qty,dimensions,dimStatus,note}]}] }
  cards (12)      卡片墙（共享池/多店概览）{ title, subtitle, cols, items:[{id,title,subtitle,image,badge,badgeTone,meta:[{label,value}],selectable,selected,actionText}] }
  callout (12)    结论/风险提示条 { tone:"info"|"ok"|"warn"|"err", title, body }
  stack (4)       纵向堆叠多个小区块（常配 span:8 主卡）{ blocks:[...] }

Agent 自编区块:
  markdown (12)    { title, subtitle, content }
  custom_html (12) { title, subtitle, bare, html, css }（脚本需 CLI 加 --allow-script）
  custom_svg (6)   { title, subtitle, svg, caption }`);
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let cmd = "render";
  let idx = 0;
  if (args[0] && ["render", "shell", "schema", "help", "-h", "--help"].includes(args[0])) {
    cmd = args[0] === "-h" || args[0] === "--help" ? "help" : args[0];
    idx = 1;
  }

  const opts = {
    input: "-",
    out: null,
    title: null,
    subtitle: null,
    store: null,
    theme: null,
    allowScript: false,
    open: false,
    replace: null,
  };

  for (let i = idx; i < args.length; i++) {
    const a = args[i];
    if (a === "-o" || a === "--out") {
      opts.out = args[++i];
    } else if (a === "--title") {
      opts.title = args[++i];
    } else if (a === "--subtitle") {
      opts.subtitle = args[++i];
    } else if (a === "--store") {
      opts.store = args[++i];
    } else if (a === "--theme") {
      opts.theme = args[++i];
    } else if (a === "--allow-script") {
      opts.allowScript = true;
    } else if (a === "--open") {
      opts.open = true;
    } else if (a === "--no-open") {
      opts.open = false;
    } else if (a === "--replace") {
      opts.replace = args[++i];
    } else if (a === "-h" || a === "--help") {
      cmd = "help";
    } else if (!a.startsWith("-") || a === "-") {
      opts.input = a;
    } else {
      console.error(`✗ 未知参数: ${a}`);
      process.exit(1);
    }
  }

  return { cmd, opts };
}

async function readInput(inputArg) {
  if (inputArg && inputArg !== "-") {
    if (!fs.existsSync(inputArg)) {
      console.error(`✗ 找不到输入文件: ${inputArg}`);
      process.exit(1);
    }
    return fs.readFileSync(inputArg, "utf8");
  }
  if (process.stdin.isTTY) {
    console.error("✗ 未提供输入文件，且 stdin 为空。请通过管道或 heredoc 传入内容，或运行 `node render.mjs help` 查看用法。");
    process.exit(1);
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function formatNow() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function slugify(str) {
  const ascii = String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return ascii || "nomu-report";
}

function makeTimestampSlug() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function resolveOutputPath(outOpt, slugSource) {
  if (outOpt) {
    const abs = path.resolve(outOpt);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    return { path: abs, fallbackNotice: null };
  }
  const fileName = `${makeTimestampSlug()}-${slugify(slugSource)}.html`;
  const homeDir = path.join(os.homedir(), ".nomu-reports");
  try {
    fs.mkdirSync(homeDir, { recursive: true });
    const testPath = path.join(homeDir, ".write-test");
    fs.writeFileSync(testPath, "");
    fs.unlinkSync(testPath);
    return { path: path.join(homeDir, fileName), fallbackNotice: null };
  } catch {
    const tmpDir = path.join(os.tmpdir(), "nomu-reports");
    fs.mkdirSync(tmpDir, { recursive: true });
    return {
      path: path.join(tmpDir, fileName),
      fallbackNotice: `! 无法写入 ${homeDir}，已改存临时目录 ${tmpDir}（系统可能自动清理）`,
    };
  }
}

function openInBrowser(filePath) {
  try {
    if (process.platform === "darwin") {
      spawn("open", [filePath], { detached: true, stdio: "ignore" }).unref();
    } else if (process.platform === "win32") {
      spawn("cmd", ["/c", "start", "", filePath], { detached: true, stdio: "ignore" }).unref();
    } else {
      spawn("xdg-open", [filePath], { detached: true, stdio: "ignore" }).unref();
    }
  } catch {
    // Non-fatal
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function sanitizeImageUrl(url) {
  const raw = String(url || "").trim();
  if (/^https?:\/\//i.test(raw) || /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml);base64,/i.test(raw)) {
    return raw;
  }
  return "";
}

function sanitizeCustomHtml(html, allowScript, warnings, label) {
  let out = String(html || "");
  if (!allowScript) {
    if (/<script\b/i.test(out)) {
      warnings.push(`! ${label} 包含 <script>，默认已移除；如确需自定义交互请添加 --allow-script`);
      out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
    }
    if (/\son[a-z]+\s*=/i.test(out)) {
      warnings.push(`! ${label} 包含内联事件属性（on*），默认已移除；如确需自定义交互请添加 --allow-script`);
      out = out.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
    }
    out = out.replace(/javascript:/gi, "");
  }
  return out;
}

function sanitizeCustomCss(css) {
  return String(css || "").replace(/<\/style/gi, "<\\/style");
}

function sanitizeCustomSvg(svg, warnings, label) {
  let out = String(svg || "");
  if (/<script\b/i.test(out)) {
    warnings.push(`! ${label} 的 SVG 中移除了 <script>`);
    out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
  }
  out = out.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "");
  out = out.replace(/javascript:/gi, "");
  return out;
}

/**
 * Validate input report JSON and collect actionable errors.
 */
function validateSpec(spec) {
  const errors = [];
  if (!spec || typeof spec !== "object" || Array.isArray(spec)) {
    errors.push("顶层内容必须是 JSON 对象");
    return errors;
  }
  if (!spec.title || typeof spec.title !== "string") {
    errors.push("缺少必填字段 `title`（字符串）");
  }
  if (!Array.isArray(spec.blocks) || spec.blocks.length === 0) {
    errors.push("缺少必填字段 `blocks`（至少包含 1 个区块）");
    return errors;
  }

  function checkBlock(block, pathLabel) {
    if (!block || typeof block !== "object") {
      errors.push(`${pathLabel}: 区块必须是对象`);
      return;
    }
    if (!block.type || !VALID_BLOCK_TYPES.has(block.type)) {
      errors.push(`${pathLabel}: 不支持的区块类型 "${block.type}"（可选: ${[...VALID_BLOCK_TYPES].join(", ")}）`);
      return;
    }
    if (block.span !== undefined) {
      if (!Number.isInteger(block.span) || block.span < 1 || block.span > 12) {
        errors.push(`${pathLabel}: span 必须是 1 到 12 的整数`);
      }
    }
    if (block.type === "stack") {
      if (!Array.isArray(block.blocks) || block.blocks.length === 0) {
        errors.push(`${pathLabel}: stack 区块需要非空 blocks 数组`);
      } else {
        block.blocks.forEach((child, j) => checkBlock(child, `${pathLabel}.blocks[${j}]`));
      }
    }
    if ((block.type === "offers" || block.type === "diff_list") && !Array.isArray(block.items)) {
      errors.push(`${pathLabel}: ${block.type} 区块需要 items 数组`);
    }
    if (block.type === "table") {
      if (!Array.isArray(block.columns) || !Array.isArray(block.rows)) {
        errors.push(`${pathLabel}: table 区块需要 columns 和 rows 数组`);
      }
    }
    if (block.type === "custom_html" && typeof block.html !== "string") {
      errors.push(`${pathLabel}: custom_html 区块需要 html 字符串`);
    }
    if (block.type === "custom_svg" && typeof block.svg !== "string") {
      errors.push(`${pathLabel}: custom_svg 区块需要 svg 字符串`);
    }
    if (block.type === "markdown" && typeof block.content !== "string") {
      errors.push(`${pathLabel}: markdown 区块需要 content 字符串`);
    }
  }

  spec.blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`));
  return errors;
}

/**
 * Lightweight safe Markdown renderer for `markdown` & `callout` blocks.
 */
function renderMarkdown(md) {
  const text = String(md || "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const out = [];
  let inCode = false;
  let codeLang = "";
  let codeBuf = [];
  let listType = null; // 'ul' | 'ol'
  let tableBuf = [];

  function flushList() {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  }

  function renderInline(str) {
    let s = escapeHtml(str);
    s = s.replace(/`([^`]+)`/g, '<code class="nm-inline-code">$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    s = s.replace(/~~([^~]+)~~/g, "<del>$1</del>");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    return s;
  }

  function renderCellStatus(cell) {
    const trimmed = cell.trim();
    if (/^(ok|正常|通过|健康)(\s+.*)?$/i.test(trimmed)) {
      const label = trimmed.replace(/^ok\s*/i, "") || "正常";
      return `<span class="nm-badge nm-badge-ok"><span class="nm-dot nm-dot-ok"></span>${escapeHtml(label)}</span>`;
    }
    if (/^(warn|预警|注意|风险)(\s+.*)?$/i.test(trimmed)) {
      const label = trimmed.replace(/^warn\s*/i, "") || "预警";
      return `<span class="nm-badge nm-badge-warn"><span class="nm-dot nm-dot-warn"></span>${escapeHtml(label)}</span>`;
    }
    if (/^(err|no|失败|异常|阻断)(\s+.*)?$/i.test(trimmed)) {
      const label = trimmed.replace(/^(err|no)\s*/i, "") || "异常";
      return `<span class="nm-badge nm-badge-err"><span class="nm-dot nm-dot-err"></span>${escapeHtml(label)}</span>`;
    }
    return renderInline(trimmed);
  }

  function flushTable() {
    if (tableBuf.length < 2) {
      tableBuf.forEach((l) => out.push(`<p>${renderInline(l)}</p>`));
      tableBuf = [];
      return;
    }
    const splitRow = (row) =>
      row
        .trim()
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map((c) => c.trim());
    const headers = splitRow(tableBuf[0]);
    const bodyRows = tableBuf.slice(2).map(splitRow);
    out.push('<div class="nm-table-scroll"><table class="nm-table nm-tnum"><thead><tr>');
    headers.forEach((h) => out.push(`<th>${renderInline(h)}</th>`));
    out.push("</tr></thead><tbody>");
    bodyRows.forEach((cells) => {
      out.push("<tr>");
      headers.forEach((_, idx) => out.push(`<td>${renderCellStatus(cells[idx] ?? "")}</td>`));
      out.push("</tr>");
    });
    out.push("</tbody></table></div>");
    tableBuf = [];
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith("```")) {
      flushList();
      flushTable();
      if (!inCode) {
        inCode = true;
        codeLang = line.trim().slice(3).trim();
        codeBuf = [];
      } else {
        out.push(
          `<pre class="nm-pre"><code${codeLang ? ` data-lang="${escapeHtml(codeLang)}"` : ""}>${escapeHtml(
            codeBuf.join("\n")
          )}</code></pre>`
        );
        inCode = false;
        codeLang = "";
        codeBuf = [];
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }

    if (/^\s*\|.+\|\s*$/.test(line)) {
      flushList();
      tableBuf.push(line);
      continue;
    } else if (tableBuf.length > 0) {
      flushTable();
    }

    if (!line.trim()) {
      flushList();
      continue;
    }

    const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      flushList();
      const lvl = Math.min(4, hMatch[1].length + 1);
      out.push(`<h${lvl} class="nm-md-h">${renderInline(hMatch[2])}</h${lvl}>`);
      continue;
    }

    const qMatch = line.match(/^>\s?(.*)$/);
    if (qMatch) {
      flushList();
      out.push(`<blockquote class="nm-quote">${renderInline(qMatch[1])}</blockquote>`);
      continue;
    }

    const ulMatch = line.match(/^\s*[-*]\s+(.+)$/);
    if (ulMatch) {
      if (listType && listType !== "ul") flushList();
      if (!listType) {
        listType = "ul";
        out.push('<ul class="nm-list">');
      }
      out.push(`<li>${renderInline(ulMatch[1])}</li>`);
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      if (listType && listType !== "ol") flushList();
      if (!listType) {
        listType = "ol";
        out.push('<ol class="nm-list">');
      }
      out.push(`<li>${renderInline(olMatch[1])}</li>`);
      continue;
    }

    flushList();
    out.push(`<p class="nm-md-p">${renderInline(line)}</p>`);
  }

  flushList();
  flushTable();
  if (inCode) {
    out.push(`<pre class="nm-pre"><code>${escapeHtml(codeBuf.join("\n"))}</code></pre>`);
  }
  return out.join("\n");
}

/**
 * Normalize spec before passing into client renderer:
 * - Pre-renders markdown & sanitizes custom HTML/SVG/CSS on the Node side
 * - Sanitizes all gallery/card image URLs
 * - Collects all selectable actions for the confirmation bar
 */
function prepareSpec(rawSpec, opts, warnings) {
  const spec = structuredClone(rawSpec);
  if (opts.title) spec.title = opts.title;
  if (opts.subtitle) spec.subtitle = opts.subtitle;
  if (opts.theme) spec.theme = opts.theme;
  spec.theme = spec.theme === "dark" ? "dark" : "light";
  spec.generatedAt = spec.generatedAt || formatNow();
  spec.subtitle = spec.subtitle || `由 Nomu 助手生成 · ${spec.generatedAt}`;

  const customStyles = [];
  const selectableActions = [];

  function processBlock(block, idxPath) {
    block.span = block.span || DEFAULT_SPAN[block.type] || 12;

    if (block.type === "stack") {
      block.blocks.forEach((child, j) => processBlock(child, `${idxPath}.blocks[${j}]`));
      return;
    }

    if (block.type === "callout") {
      block._bodyHtml = renderMarkdown(block.body || "");
      return;
    }

    if (block.type === "markdown") {
      block._html = renderMarkdown(block.content || "");
      return;
    }

    if (block.type === "custom_html") {
      block._html = sanitizeCustomHtml(block.html, opts.allowScript, warnings, idxPath);
      if (block.css) {
        customStyles.push(sanitizeCustomCss(block.css));
      }
      return;
    }

    if (block.type === "custom_svg") {
      block._svg = sanitizeCustomSvg(block.svg, warnings, idxPath);
      return;
    }

    if (block.type === "gallery") {
      block.before = (block.before || []).map((img) => ({
        ...img,
        url: sanitizeImageUrl(img.url),
      }));
      block.after = (block.after || []).map((img) => ({
        ...img,
        url: sanitizeImageUrl(img.url),
      }));
      return;
    }

    if (block.type === "offers" || block.type === "diff_list") {
      block.items = (block.items || []).map((item, i) => {
        const id = item.id || `offer-${idxPath}-${i}`;
        const selectable = item.selectable !== false && Boolean(item.actionText);
        if (selectable) {
          selectableActions.push({
            id,
            actionText: item.actionText,
            selected: Boolean(item.selected),
          });
        }
        return { ...item, id, selectable };
      });
      return;
    }

    if (block.type === "tasks") {
      block.items = (block.items || []).map((item, i) => {
        const id = item.id || `task-${idxPath}-${i}`;
        const selectable = item.selectable !== false && Boolean(item.actionText);
        if (selectable) {
          selectableActions.push({
            id,
            actionText: item.actionText,
            selected: Boolean(item.selected),
          });
        }
        return { ...item, id, selectable };
      });
      return;
    }

    if (block.type === "cards") {
      block.items = (block.items || []).map((item, i) => {
        const id = item.id || `card-${idxPath}-${i}`;
        const selectable = Boolean(item.selectable) && Boolean(item.actionText);
        if (selectable) {
          selectableActions.push({
            id,
            actionText: item.actionText,
            selected: Boolean(item.selected),
          });
        }
        return {
          ...item,
          id,
          selectable,
          image: item.image ? sanitizeImageUrl(item.image) : "",
        };
      });
      return;
    }

    if (block.type === "split_plan" && block.actionText) {
      const id = block.id || `asn-${idxPath}`;
      block.id = id;
      selectableActions.push({
        id,
        actionText: block.actionText,
        selected: block.selected !== false,
      });
    }
  }

  spec.blocks.forEach((b, i) => processBlock(b, `blocks[${i}]`));
  spec._selectableActions = selectableActions;

  return { spec, customStyles };
}

/* ============================================================================
   SHARED DISPATCH DESIGN SYSTEM CSS (Nomu Pure Grayscale + Noon Yellow)
   ============================================================================ */
const DISPATCH_CSS = `
:root {
  --page: #f2f2f2;
  --surface: #ffffff;
  --card: #f7f7f7;
  --secondary: #f0f0f0;
  --gray-50: #f7f7f7;
  --gray-150: #ebebeb;
  --gray-500: #777777;
  --gray-800: #2a2a2a;
  --ink: #2a2a2a;
  --muted-text: #777777;
  --border: #e0e0e0;
  --control-border: #d4d4d4;
  --hairline: #e0e0e0;

  --nomu-accent: #f7e600;
  --nomu-accent-strong: #feee00;
  --nomu-accent-soft: #fdf9c4;
  --nomu-accent-ink: #1f1f1f;

  --success: #1f9d68;
  --success-soft: rgba(31, 157, 104, 0.1);
  --success-ink: #166a46;

  --warning: #d9820b;
  --warning-soft: #fdf3d8;
  --warning-ink: #804a06;

  --destructive: #d63b3b;
  --destructive-soft: #fdeaea;
  --destructive-ink: #992222;

  --info: #2878d8;
  --info-soft: rgba(40, 120, 216, 0.1);
  --info-ink: #1c559c;

  --shadow-soft: 0 1px 2px rgba(0, 0, 0, 0.06);
  --shadow-sm:
    0 12px 32px rgba(0, 0, 0, 0.03),
    0 4px 10px rgba(0, 0, 0, 0.02),
    0 1px 2px rgba(0, 0, 0, 0.03);
  --shadow-md:
    0 18px 36px rgba(0, 0, 0, 0.06),
    0 6px 14px rgba(0, 0, 0, 0.03);

  --ease-fluid: cubic-bezier(0.22, 1, 0.36, 1);
  --dur-press: 110ms;

  --font-sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Hiragino Sans GB", "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --font-arabic: "Geeza Pro", "Noto Sans Arabic", Tahoma, sans-serif;
}

[data-theme="dark"] {
  --page: #141414;
  --surface: #1d1d1d;
  --card: #252525;
  --secondary: #2c2c2c;
  --gray-50: #252525;
  --gray-150: #303030;
  --gray-500: #999999;
  --gray-800: #f0f0f0;
  --ink: #f2f2f2;
  --muted-text: #9a9a9a;
  --border: #323232;
  --control-border: #444444;
  --hairline: #323232;

  --nomu-accent: #e5d200;
  --nomu-accent-strong: #f0dc00;
  --nomu-accent-soft: rgba(240, 220, 0, 0.14);
  --nomu-accent-ink: #161616;

  --success: #34c786;
  --success-soft: rgba(52, 199, 134, 0.14);
  --success-ink: #6ee0ac;

  --warning: #f0a429;
  --warning-soft: rgba(240, 164, 41, 0.14);
  --warning-ink: #f6c268;

  --destructive: #ef5b5b;
  --destructive-soft: rgba(239, 91, 91, 0.15);
  --destructive-ink: #ff8c8c;

  --info: #5aa2f5;
  --info-soft: rgba(90, 162, 245, 0.14);
  --info-ink: #8ec1fb;

  --shadow-soft: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-sm: 0 10px 28px rgba(0, 0, 0, 0.25);
  --shadow-md: 0 18px 40px rgba(0, 0, 0, 0.38);
}

*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--page);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

button, input, select { font-family: inherit; color: inherit; }
button { cursor: pointer; padding: 0; border: 0; background: transparent; }
button:focus-visible, input:focus-visible { outline: 2px solid var(--gray-500); outline-offset: 2px; }
a { color: var(--info-ink); }
[hidden] { display: none !important; }

.nm-tnum { font-variant-numeric: tabular-nums; }
.nm-mono { font-family: var(--font-mono); }
.nm-rtl { direction: rtl; font-family: var(--font-arabic); unicode-bidi: isolate; }

@keyframes nm-rise {
  from { opacity: 0; transform: translate3d(0, 8px, 0); }
  to { opacity: 1; transform: translate3d(0, 0, 0); }
}
@keyframes nm-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}
@keyframes nm-draw {
  from { stroke-dashoffset: 1400; }
  to { stroke-dashoffset: 0; }
}

.nm-rise { opacity: 0; animation: nm-rise 260ms var(--ease-fluid) forwards; }
@media (prefers-reduced-motion: reduce) {
  .nm-rise { opacity: 1; animation: none !important; transform: none !important; }
  .nm-chart-line { stroke-dashoffset: 0 !important; animation: none !important; }
  * { transition-duration: 0.01ms !important; }
}

/* Layout Shell */
.nm-shell {
  max-width: 1220px;
  margin: 0 auto;
  padding: 24px 24px 56px;
}

.nm-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 18px;
  flex-wrap: wrap;
}
.nm-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.nm-logo {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--nomu-accent);
  color: var(--nomu-accent-ink);
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 14px;
  letter-spacing: -0.04em;
  flex-shrink: 0;
}
.nm-title-group h1 {
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.nm-title-group p {
  margin: 0;
  font-size: 12px;
  color: var(--muted-text);
}
.nm-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.nm-grid {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 14px;
  align-items: stretch;
}
.nm-span-1 { grid-column: span 1; }
.nm-span-2 { grid-column: span 2; }
.nm-span-3 { grid-column: span 3; }
.nm-span-4 { grid-column: span 4; }
.nm-span-5 { grid-column: span 5; }
.nm-span-6 { grid-column: span 6; }
.nm-span-7 { grid-column: span 7; }
.nm-span-8 { grid-column: span 8; }
.nm-span-9 { grid-column: span 9; }
.nm-span-10 { grid-column: span 10; }
.nm-span-11 { grid-column: span 11; }
.nm-span-12 { grid-column: span 12; }

.nm-stack {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* Badges & Buttons */
.nm-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}
.nm-badge-ok { background: var(--success-soft); color: var(--success-ink); }
.nm-badge-warn { background: var(--warning-soft); color: var(--warning-ink); }
.nm-badge-err { background: var(--destructive-soft); color: var(--destructive-ink); }
.nm-badge-info { background: var(--info-soft); color: var(--info-ink); }
.nm-badge-neutral { background: var(--secondary); color: var(--muted-text); }
.nm-badge-yellow { background: var(--nomu-accent); color: var(--nomu-accent-ink); }

.nm-dot { width: 6px; height: 6px; border-radius: 999px; display: inline-block; flex-shrink: 0; }
.nm-dot-ok { background: var(--success); }
.nm-dot-warn { background: var(--warning); }
.nm-dot-err { background: var(--destructive); }
.nm-dot-info { background: var(--info); }

.nm-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 10px;
  background: var(--ink);
  color: var(--surface);
  font-size: 13px;
  font-weight: 600;
  transition: opacity 150ms ease-out, transform var(--dur-press) var(--ease-fluid);
}
.nm-btn-primary:hover { opacity: 0.9; }
.nm-btn-primary:active { transform: scale(0.97); }

.nm-btn-accent {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 10px;
  background: var(--nomu-accent);
  color: var(--nomu-accent-ink);
  font-size: 13px;
  font-weight: 700;
  transition: filter 150ms ease-out, transform var(--dur-press) var(--ease-fluid);
}
.nm-btn-accent:hover { filter: brightness(0.96); }
.nm-btn-accent:active { transform: scale(0.97); }

.nm-btn-ghost {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
  transition: background-color 150ms ease-out, border-color 150ms ease-out, transform var(--dur-press) var(--ease-fluid);
}
.nm-btn-ghost:hover { background: var(--card); border-color: var(--control-border); }
.nm-btn-ghost:active { transform: scale(0.97); }

/* Cards */
.nm-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 18px;
  padding: 18px 20px;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
}
.nm-card-bare {
  padding: 0;
  overflow: hidden;
}
.nm-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.nm-card-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 8px;
}
.nm-card-sub {
  font-size: 12px;
  color: var(--muted-text);
  margin-top: 2px;
}

/* Store Voucher Card (Noon Yellow Hero) */
.nm-voucher {
  background: var(--nomu-accent);
  color: var(--nomu-accent-ink);
  border-radius: 18px;
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  position: relative;
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(247, 230, 0, 0.2);
}
.nm-voucher-watermark {
  position: absolute;
  right: -8px;
  bottom: -24px;
  font-size: 96px;
  font-weight: 900;
  letter-spacing: -0.06em;
  color: rgba(0, 0, 0, 0.06);
  pointer-events: none;
  line-height: 1;
}
.nm-voucher-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}
.nm-voucher-eyebrow {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0.65;
}
.nm-voucher-store {
  margin: 4px 0 2px;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.nm-voucher-sub { font-size: 12px; opacity: 0.78; }
.nm-voucher-pill {
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.1);
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}
.nm-voucher-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px dashed rgba(0, 0, 0, 0.18);
  position: relative;
  z-index: 1;
}
.nm-voucher-meta-label { font-size: 11px; opacity: 0.65; }
.nm-voucher-meta-val { font-size: 14px; font-weight: 800; margin-top: 2px; }

/* KPI Strip */
.nm-kpi-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
  gap: 12px;
}
.nm-kpi {
  padding: 10px 12px;
  border-radius: 12px;
  background: var(--card);
}
.nm-kpi-label { font-size: 11px; color: var(--muted-text); font-weight: 600; }
.nm-kpi-val { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; margin-top: 3px; }
.nm-kpi-delta { font-size: 11px; font-weight: 600; margin-top: 2px; color: var(--muted-text); }
.nm-delta-up { color: var(--success-ink); }
.nm-delta-down { color: var(--destructive-ink); }

/* Chips */
.nm-chip-group {
  display: inline-flex;
  gap: 4px;
  padding: 3px;
  border-radius: 10px;
  background: var(--card);
  flex-wrap: wrap;
}
.nm-chip {
  height: 26px;
  padding: 0 10px;
  border-radius: 7px;
  font-size: 12px;
  font-weight: 600;
  color: var(--muted-text);
  transition: background-color 140ms ease-out, color 140ms ease-out;
}
.nm-chip:hover { color: var(--ink); }
.nm-chip[data-active="true"] {
  background: var(--surface);
  color: var(--ink);
  box-shadow: var(--shadow-soft);
}

/* SVG Chart */
.nm-chart-wrap { position: relative; width: 100%; }
.nm-chart-svg { width: 100%; height: auto; display: block; overflow: visible; }
.nm-chart-line {
  stroke-dasharray: 1400;
  stroke-dashoffset: 0;
  animation: nm-draw 560ms var(--ease-fluid) forwards;
}
.nm-chart-tooltip {
  position: absolute;
  top: 6px;
  pointer-events: none;
  padding: 6px 10px;
  border-radius: 8px;
  background: var(--ink);
  color: var(--surface);
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  box-shadow: var(--shadow-sm);
  opacity: 0;
  transform: translate3d(-50%, 4px, 0);
  transition: opacity 120ms ease-out, transform 120ms ease-out;
  z-index: 10;
}
.nm-chart-tooltip.visible { opacity: 1; transform: translate3d(-50%, 0, 0); }

/* Offers / Diff Expandable Rows */
.nm-offer-list { display: flex; flex-direction: column; gap: 8px; }
.nm-offer-row {
  border: 1px solid var(--border);
  border-radius: 12px;
  background: var(--surface);
  overflow: hidden;
  transition: border-color 150ms ease-out;
}
.nm-offer-row[data-selected="true"] { border-color: var(--ink); }
.nm-offer-main {
  display: grid;
  grid-template-columns: auto 1fr auto auto;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  cursor: pointer;
}
.nm-offer-main:hover { background: var(--card); }
.nm-check {
  width: 18px;
  height: 18px;
  border-radius: 6px;
  border: 1.5px solid var(--control-border);
  display: grid;
  place-items: center;
  background: var(--surface);
  font-size: 12px;
  font-weight: 700;
  flex-shrink: 0;
  transition: background-color 120ms ease-out, border-color 120ms ease-out;
}
.nm-check[data-checked="true"] {
  background: var(--ink);
  border-color: var(--ink);
  color: var(--surface);
}
.nm-offer-name { font-weight: 600; font-size: 13px; line-height: 1.35; }
.nm-offer-meta {
  font-size: 12px;
  color: var(--muted-text);
  margin-top: 2px;
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}
.nm-offer-diff {
  border-top: 1px solid var(--border);
  background: var(--card);
  padding: 12px 14px 14px 44px;
  font-size: 12px;
  animation: nm-fade 140ms ease-out;
}
.nm-diff-grid {
  display: grid;
  grid-template-columns: 100px 1fr 1fr;
  gap: 8px 12px;
  align-items: baseline;
  margin-top: 8px;
}
.nm-diff-head {
  font-size: 11px;
  font-weight: 700;
  color: var(--muted-text);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.nm-diff-old {
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--destructive-soft);
  color: var(--destructive-ink);
  text-decoration: line-through;
  word-break: break-word;
}
.nm-diff-new {
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--success-soft);
  color: var(--success-ink);
  font-weight: 600;
  word-break: break-word;
}

/* SLA / Capacity Bars */
.nm-sla-list { display: flex; flex-direction: column; gap: 12px; }
.nm-sla-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 12px;
  margin-bottom: 5px;
  gap: 8px;
}
.nm-sla-track {
  height: 7px;
  border-radius: 999px;
  background: var(--secondary);
  position: relative;
}
.nm-sla-fill {
  height: 100%;
  border-radius: 999px;
  transition: width 360ms var(--ease-fluid);
}
.nm-sla-limit {
  position: absolute;
  top: -3px;
  width: 2px;
  height: 13px;
  background: var(--ink);
  border-radius: 2px;
  opacity: 0.45;
}

/* Tasks */
.nm-task-item {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--border);
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.nm-task-item[data-selected="true"] { border-color: var(--ink); }

/* Data Table */
.nm-table-scroll { overflow-x: auto; }
.nm-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.nm-table th {
  text-align: left;
  font-size: 11px;
  font-weight: 700;
  color: var(--muted-text);
  padding: 0 10px 10px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.nm-table td {
  padding: 10px;
  border-bottom: 1px solid var(--hairline);
  vertical-align: middle;
}
.nm-table tr:last-child td { border-bottom: 0; }
.nm-bar-inline {
  width: 84px;
  height: 6px;
  border-radius: 999px;
  background: var(--secondary);
  overflow: hidden;
  display: inline-block;
  vertical-align: middle;
  margin-right: 8px;
}
.nm-bar-inline span {
  display: block;
  height: 100%;
  background: var(--nomu-accent);
  border-radius: 999px;
}
.nm-search {
  height: 28px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--card);
  padding: 0 10px;
  font-size: 12px;
  min-width: 180px;
}

/* Gallery (Offer Images Before / After) */
.nm-gallery-split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}
.nm-gallery-col {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 12px 14px;
}
.nm-gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.nm-img-tile {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.nm-img-box {
  aspect-ratio: 1;
  background: var(--secondary);
  display: grid;
  place-items: center;
  overflow: hidden;
  position: relative;
}
.nm-img-box img { width: 100%; height: 100%; object-fit: cover; display: block; }
.nm-img-cap {
  padding: 5px 6px;
  font-size: 11px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}

/* Split Plan (FBN ASN) */
.nm-split-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 12px;
  margin-top: 12px;
}
.nm-split-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 14px;
}

/* Cards Grid (Cloud Pool / Multi-Store) */
.nm-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}
.nm-item-card {
  background: var(--card);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.nm-item-card[data-selected="true"] { border-color: var(--ink); }
.nm-item-thumb {
  width: 100%;
  aspect-ratio: 16 / 10;
  border-radius: 10px;
  overflow: hidden;
  background: var(--secondary);
}
.nm-item-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }

/* Callout */
.nm-callout {
  border-radius: 16px;
  padding: 14px 18px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nm-callout-warn { border-left: 4px solid var(--warning); }
.nm-callout-err { border-left: 4px solid var(--destructive); }
.nm-callout-ok { border-left: 4px solid var(--success); }
.nm-callout-info { border-left: 4px solid var(--info); }

/* Markdown & Custom SVG */
.nm-md-h { margin: 12px 0 6px; font-size: 14px; font-weight: 700; }
.nm-md-p { margin: 0 0 8px; font-size: 13px; line-height: 1.65; }
.nm-md-p:last-child { margin-bottom: 0; }
.nm-list { margin: 0 0 10px; padding-left: 18px; font-size: 13px; line-height: 1.65; }
.nm-inline-code {
  font-family: var(--font-mono);
  font-size: 12px;
  padding: 1px 5px;
  border-radius: 5px;
  background: var(--secondary);
}
.nm-pre {
  margin: 8px 0;
  padding: 12px;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--border);
  overflow-x: auto;
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.55;
}
.nm-quote {
  margin: 8px 0;
  padding: 6px 12px;
  border-left: 3px solid var(--nomu-accent);
  background: var(--card);
  border-radius: 0 8px 8px 0;
  font-size: 13px;
  color: var(--muted-text);
}
.nm-svg-box {
  width: 100%;
  overflow-x: auto;
  display: flex;
  justify-content: center;
}
.nm-svg-box svg { max-width: 100%; height: auto; }

/* Action Banner */
.nm-action-banner {
  margin-top: 14px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 14px 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  box-shadow: var(--shadow-sm);
}

/* Toast & Reply Modal */
.nm-toast {
  position: fixed;
  top: 20px;
  right: 20px;
  z-index: 999999;
  padding: 10px 14px;
  border-radius: 12px;
  background: var(--ink);
  color: var(--surface);
  font-size: 13px;
  font-weight: 600;
  box-shadow: var(--shadow-md);
  opacity: 0;
  transform: translate3d(0, -8px, 0);
  pointer-events: none;
  transition: opacity 180ms var(--ease-fluid), transform 180ms var(--ease-fluid);
}
.nm-toast.show { opacity: 1; transform: translate3d(0, 0, 0); }

.nm-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 999998;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  animation: nm-fade 150ms ease-out;
}
.nm-modal {
  width: 100%;
  max-width: 580px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  box-shadow: var(--shadow-md);
  overflow: hidden;
  animation: nm-rise 180ms var(--ease-fluid);
}
.nm-modal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border);
  font-weight: 700;
  font-size: 14px;
}
.nm-modal-body { padding: 16px 18px; }
.nm-modal pre {
  margin: 0;
  padding: 14px;
  border-radius: 10px;
  background: var(--card);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 320px;
  overflow: auto;
}
.nm-modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 18px;
  border-top: 1px solid var(--border);
  background: var(--card);
}

@media (max-width: 960px) {
  .nm-span-1, .nm-span-2, .nm-span-3, .nm-span-4, .nm-span-5, .nm-span-6,
  .nm-span-7, .nm-span-8, .nm-span-9, .nm-span-10, .nm-span-11, .nm-span-12 {
    grid-column: span 12;
  }
  .nm-gallery-split { grid-template-columns: 1fr; }
  .nm-diff-grid { grid-template-columns: 1fr; }
  .nm-offer-diff { padding-left: 14px; }
}

@media print {
  body { background: #ffffff; }
  .nm-actions, .nm-action-banner, .nm-search, .nm-chip-group { display: none !important; }
  .nm-card, .nm-voucher { box-shadow: none !important; break-inside: avoid; }
}
`;

/* ============================================================================
   CLIENT RUNTIME FOR STRUCTURED DISPATCH MODE
   ============================================================================ */
const DISPATCH_RUNTIME_JS = `
(function() {
  const SPEC = window.__NOMU_REPORT__;
  const root = document.getElementById("app");
  const toastEl = document.getElementById("nm-toast");
  const modalRoot = document.getElementById("nm-modal-root");

  const state = {
    theme: SPEC.theme || "light",
    selected: new Set((SPEC._selectableActions || []).filter(a => a.selected).map(a => a.id)),
    expanded: new Set(),
    filters: {},
    chartSeries: {}
  };

  // Auto-expand first diff row for immediate visibility
  (SPEC.blocks || []).forEach((b) => {
    const check = (blk) => {
      if ((blk.type === "offers" || blk.type === "diff_list") && blk.items && blk.items[0] && blk.items[0].diffs && blk.items[0].diffs.length) {
        state.expanded.add(blk.items[0].id);
      }
      if (blk.type === "stack" && Array.isArray(blk.blocks)) blk.blocks.forEach(check);
    };
    check(b);
  });

  function esc(v) {
    return String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
  }
  applyTheme();

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }

  function toneBadge(tone, text) {
    const map = { ok: "ok", warn: "warn", err: "err", info: "info", yellow: "yellow" };
    const t = map[tone] || "neutral";
    const hasDot = t === "ok" || t === "warn" || t === "err" || t === "info";
    return '<span class="nm-badge nm-badge-' + t + '">' +
      (hasDot ? '<span class="nm-dot nm-dot-' + t + '"></span>' : '') +
      esc(text) + '</span>';
  }

  function buildReplyText() {
    const actions = (SPEC._selectableActions || []).filter(a => state.selected.has(a.id));
    const lines = [
      "# " + (SPEC.replyTitle || ("确认执行方案：" + SPEC.title)),
      "生成时间：" + (SPEC.generatedAt || ""),
      ""
    ];
    if (!actions.length) {
      lines.push("暂不执行任何写入修改，仅保留本次记录。");
    } else {
      lines.push(SPEC.replyIntro || "请按以下确认清单执行（未勾选项暂不处理）：");
      actions.forEach((a, i) => lines.push((i + 1) + ". " + a.actionText));
    }
    return lines.join("\\n");
  }

  function openReplyModal(customText) {
    const text = typeof customText === "string" ? customText : buildReplyText();
    modalRoot.innerHTML =
      '<div class="nm-modal-backdrop" id="nm-mb">' +
        '<div class="nm-modal" role="dialog" aria-modal="true">' +
          '<div class="nm-modal-head">' +
            '<span>发送给 AI 助手的执行确认指令</span>' +
            '<button class="nm-btn-ghost" id="nm-mc" style="height:26px;padding:0 8px;">关闭</button>' +
          '</div>' +
          '<div class="nm-modal-body">' +
            '<p style="margin:0 0 10px;font-size:12px;color:var(--muted-text);">复制下方内容粘贴回对话窗口，AI 将按你确认的清单逐项执行。</p>' +
            '<pre>' + esc(text) + '</pre>' +
          '</div>' +
          '<div class="nm-modal-foot">' +
            '<button class="nm-btn-ghost" id="nm-mc2">取消</button>' +
            '<button class="nm-btn-accent" id="nm-mcopy">复制到剪贴板</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("nm-mc").onclick = close;
    document.getElementById("nm-mc2").onclick = close;
    document.getElementById("nm-mb").onclick = (e) => { if (e.target.id === "nm-mb") close(); };
    document.getElementById("nm-mcopy").onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast("已复制确认指令，可直接粘贴发给 AI");
      } catch {
        toast("请手动复制文本");
      }
      close();
    };
  }

  window.NomuReport = { openReply: openReplyModal, toast };

  const chartRegistry = {};

  function buildChartInner(chartId, chart, animateLine) {
    const seriesList = Array.isArray(chart.series) && chart.series.length
      ? chart.series
      : [{ key: "value", label: "数值", prefix: "", suffix: "" }];
    const activeKey = state.chartSeries[chartId] || seriesList[0].key;
    const activeSeries = seriesList.find(s => s.key === activeKey) || seriesList[0];
    const points = Array.isArray(chart.points) ? chart.points : [];
    if (points.length < 2) {
      return { html: '<div style="padding:16px;font-size:12px;color:var(--muted-text);">暂无足够趋势数据点</div>', meta: null };
    }
    const vals = points.map(p => Number(p[activeSeries.key] || 0));
    const rawMax = Math.max(...vals);
    const rawMin = Math.min(...vals);
    const max = rawMax === rawMin ? rawMax + 10 : rawMax * 1.12;
    const min = rawMax === rawMin ? Math.max(0, rawMin - 10) : Math.max(0, rawMin * 0.78);

    const w = 680, h = chart.height || 144, padL = 8, padR = 8, padT = 16, padB = 26;
    const innerW = w - padL - padR, innerH = h - padT - padB;

    const pts = points.map((p, i) => {
      const val = Number(p[activeSeries.key] || 0);
      const x = padL + (i / (points.length - 1)) * innerW;
      const y = padT + innerH - ((val - min) / (max - min || 1)) * innerH;
      return { x, y, raw: p, val };
    });

    const linePath = pts.map((p, i) => (i === 0 ? "M" : "L") + p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ");
    const areaPath = linePath + " L" + pts[pts.length - 1].x.toFixed(1) + "," + (h - padB).toFixed(1) + " L" + pts[0].x.toFixed(1) + "," + (h - padB).toFixed(1) + " Z";
    const grid = [0, 0.5, 1].map(r => {
      const y = (padT + innerH * r).toFixed(1);
      return '<line x1="' + padL + '" y1="' + y + '" x2="' + (w - padR) + '" y2="' + y + '" stroke="var(--border)" stroke-dasharray="3 3" stroke-width="1" />';
    }).join("");

    const step = Math.max(1, Math.floor(points.length / 5));
    const labels = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(p =>
      '<text x="' + p.x.toFixed(1) + '" y="' + (h - 6) + '" text-anchor="middle" fill="var(--muted-text)" font-size="11" font-family="var(--font-mono)">' + esc(p.raw.date || "") + '</text>'
    ).join("");

    const segW = innerW / points.length;
    const hits = pts.map((p, i) =>
      '<rect data-pt-idx="' + i + '" x="' + (p.x - segW / 2).toFixed(1) + '" y="' + padT + '" width="' + segW.toFixed(1) + '" height="' + innerH + '" fill="transparent" style="cursor:crosshair" />'
    ).join("");

    const html =
      '<div class="nm-chart-tooltip nm-tnum" data-tooltip></div>' +
      '<svg class="nm-chart-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img">' +
        '<defs><linearGradient id="' + chartId + '-g" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0%" stop-color="var(--nomu-accent)" stop-opacity="0.38" />' +
          '<stop offset="100%" stop-color="var(--nomu-accent)" stop-opacity="0" />' +
        '</linearGradient></defs>' +
        grid +
        '<path d="' + areaPath + '" fill="url(#' + chartId + '-g)" />' +
        '<path class="' + (animateLine ? "nm-chart-line" : "") + '" d="' + linePath + '" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />' +
        '<line data-crosshair x1="0" y1="' + padT + '" x2="0" y2="' + (h - padB) + '" stroke="var(--muted-text)" stroke-width="1" stroke-dasharray="2 2" opacity="0" />' +
        '<circle data-dot cx="0" cy="0" r="4.5" fill="var(--nomu-accent)" stroke="var(--ink)" stroke-width="2" opacity="0" />' +
        labels + hits +
      '</svg>';

    return { html, meta: { chartId, pts, seriesList, activeSeries, w } };
  }

  function wireSingleChart(meta) {
    if (!meta) return;
    const { chartId, pts, seriesList, activeSeries, w } = meta;
    const wrap = document.getElementById(chartId);
    if (!wrap) return;
    const tip = wrap.querySelector("[data-tooltip]");
    const ch = wrap.querySelector("[data-crosshair]");
    const dot = wrap.querySelector("[data-dot]");

    wrap.querySelectorAll("[data-pt-idx]").forEach(rect => {
      rect.addEventListener("mouseenter", () => {
        const p = pts[Number(rect.getAttribute("data-pt-idx"))];
        if (!p) return;
        ch.setAttribute("x1", p.x);
        ch.setAttribute("x2", p.x);
        ch.setAttribute("opacity", "1");
        dot.setAttribute("cx", p.x);
        dot.setAttribute("cy", p.y);
        dot.setAttribute("opacity", "1");
        const pctX = Math.max(12, Math.min(88, (p.x / w) * 100));
        tip.style.left = pctX + "%";
        const details = seriesList.map(s => {
          const v = p.raw[s.key];
          const fmt = (s.prefix || "") + (typeof v === "number" ? v.toLocaleString() : esc(v)) + (s.suffix || "");
          return s.key === activeSeries.key ? "<strong>" + fmt + "</strong>" : "(" + fmt + ")";
        }).join(" ");
        tip.innerHTML = '<span class="nm-mono" style="opacity:.75">' + esc(p.raw.date || "") + '</span> · ' + details;
        tip.classList.add("visible");
      });
    });

    wrap.onmouseleave = () => {
      ch.setAttribute("opacity", "0");
      dot.setAttribute("opacity", "0");
      tip.classList.remove("visible");
    };
  }

  function renderChart(chartId, chart) {
    const seriesList = Array.isArray(chart.series) && chart.series.length
      ? chart.series
      : [{ key: "value", label: "数值", prefix: "", suffix: "" }];
    const activeKey = state.chartSeries[chartId] || seriesList[0].key;
    const built = buildChartInner(chartId, chart, true);
    chartRegistry[chartId] = { chart, meta: built.meta };

    const switcher = seriesList.length > 1
      ? '<div class="nm-chip-group">' + seriesList.map(s =>
          '<button class="nm-chip" data-chart-id="' + chartId + '" data-series-key="' + esc(s.key) + '" data-active="' + (s.key === activeKey) + '">' + esc(s.label) + '</button>'
        ).join("") + '</div>'
      : '';

    return (
      '<div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">' +
          '<span style="font-size:12px;font-weight:700;color:var(--muted-text);">' + esc(chart.title || "趋势走势（悬停查看明细）") + '</span>' +
          switcher +
        '</div>' +
        '<div class="nm-chart-wrap" id="' + chartId + '">' + built.html + '</div>' +
      '</div>'
    );
  }

  function renderBlock(b, idxKey, delayMs) {
    const spanClass = "nm-span-" + (b.span || 12);
    const delayStyle = delayMs ? ' style="animation-delay:' + delayMs + 'ms"' : '';

    if (b.type === "stack") {
      return '<div class="nm-stack ' + spanClass + '">' +
        (b.blocks || []).map((c, j) => renderBlock({ ...c, span: 12 }, idxKey + "-" + j, delayMs + j * 40)).join("") +
        '</div>';
    }

    if (b.type === "store") {
      const wm = b.watermark || (b.site ? String(b.site).match(/[A-Z]{2}/)?.[0] : "") || "NOON";
      const metrics = Array.isArray(b.metrics) ? b.metrics : [];
      return (
        '<section class="nm-voucher ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<span class="nm-voucher-watermark" aria-hidden="true">' + esc(wm) + '</span>' +
          '<div>' +
            '<div class="nm-voucher-top">' +
              '<div>' +
                '<div class="nm-voucher-eyebrow">' + esc(b.eyebrow || "Active Noon Store") + '</div>' +
                '<div class="nm-voucher-store">' + esc(b.name || "未命名店铺") + '</div>' +
                '<div class="nm-voucher-sub">' + esc([b.site, b.fulfillment].filter(Boolean).join(" · ")) + '</div>' +
              '</div>' +
              (b.statusText ? '<span class="nm-voucher-pill"><span class="nm-dot nm-dot-' + (b.statusTone || "ok") + '"></span>' + esc(b.statusText) + '</span>' : '') +
            '</div>' +
            (b.device ? '<div style="margin-top:12px;font-size:12px;opacity:.75;">执行设备：' + esc(b.device) + '</div>' : '') +
          '</div>' +
          (metrics.length ? '<div class="nm-voucher-meta nm-tnum" style="grid-template-columns:repeat(' + Math.min(4, metrics.length) + ',minmax(0,1fr));">' +
            metrics.map(m => '<div><div class="nm-voucher-meta-label">' + esc(m.label) + '</div><div class="nm-voucher-meta-val">' + esc(m.value) + '</div></div>').join("") +
          '</div>' : '') +
        '</section>'
      );
    }

    if (b.type === "kpi_trend") {
      const kpis = Array.isArray(b.kpis) ? b.kpis : [];
      const chartId = "nm-chart-" + idxKey;
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise" style="justify-content:space-between;gap:14px;' + (delayMs ? "animation-delay:" + delayMs + "ms" : "") + '">' +
          (b.title ? '<div class="nm-card-head" style="margin-bottom:0;"><h2 class="nm-card-title">' + esc(b.title) + '</h2>' + (b.subtitle ? '<span class="nm-card-sub">' + esc(b.subtitle) + '</span>' : '') + '</div>' : '') +
          (kpis.length ? '<div class="nm-kpi-row nm-tnum">' + kpis.map(k =>
            '<div class="nm-kpi">' +
              '<div class="nm-kpi-label">' + esc(k.label) + '</div>' +
              '<div class="nm-kpi-val">' + esc(k.value) + '</div>' +
              (k.delta ? '<div class="nm-kpi-delta ' + (k.positive === true ? "nm-delta-up" : k.positive === false ? "nm-delta-down" : "") + '">' + esc(k.delta) + '</div>' : '') +
            '</div>'
          ).join("") + '</div>' : '') +
          (b.chart ? renderChart(chartId, b.chart) : '') +
        '</section>'
      );
    }

    if (b.type === "kpi") {
      const items = Array.isArray(b.items) ? b.items : [];
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          (b.title ? '<div class="nm-card-head"><h2 class="nm-card-title">' + esc(b.title) + '</h2>' + (b.subtitle ? '<span class="nm-card-sub">' + esc(b.subtitle) + '</span>' : '') + '</div>' : '') +
          '<div class="nm-kpi-row nm-tnum">' + items.map(k =>
            '<div class="nm-kpi">' +
              '<div class="nm-kpi-label">' + esc(k.label) + '</div>' +
              '<div class="nm-kpi-val">' + esc(k.value) + '</div>' +
              (k.delta ? '<div class="nm-kpi-delta ' + (k.positive === true ? "nm-delta-up" : k.positive === false ? "nm-delta-down" : "") + '">' + esc(k.delta) + '</div>' : '') +
            '</div>'
          ).join("") + '</div>' +
        '</section>'
      );
    }

    if (b.type === "offers" || b.type === "diff_list") {
      const items = b.items || [];
      const cats = Array.isArray(b.filters) && b.filters.length
        ? b.filters
        : ["全部", ...new Set(items.map(x => x.category).filter(Boolean))];
      const curFilter = state.filters[idxKey] || "全部";
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise" data-offer-block="' + idxKey + '"' + delayStyle + '>' +
          '<div class="nm-card-head">' +
            '<div>' +
              '<h2 class="nm-card-title">' + esc(b.title || "异常商品排查与修复预览") +
                ' <span class="nm-badge nm-badge-neutral nm-tnum" data-offer-count="' + idxKey + '">' + items.length + ' / ' + items.length + '</span>' +
              '</h2>' +
              (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') +
            '</div>' +
            (cats.length > 2 ? '<div class="nm-chip-group">' + cats.map(c =>
              '<button class="nm-chip" data-filter-block="' + idxKey + '" data-filter-val="' + esc(c) + '" data-active="' + (curFilter === c) + '">' + esc(c) + '</button>'
            ).join("") + '</div>' : '') +
          '</div>' +
          '<div class="nm-offer-list">' +
            items.map(o => {
              const checked = state.selected.has(o.id);
              const expanded = state.expanded.has(o.id);
              const hasDetail = Boolean(o.summary || (o.diffs && o.diffs.length));
              return (
                '<article class="nm-offer-row" data-act-row="' + esc(o.id) + '" data-category="' + esc(o.category || "") + '" data-selected="' + checked + '">' +
                  '<div class="nm-offer-main" ' + (hasDetail ? 'data-expand-id="' + esc(o.id) + '"' : '') + '>' +
                    (o.selectable
                      ? '<button class="nm-check" data-toggle-act="' + esc(o.id) + '" data-checked="' + checked + '" aria-label="勾选">' + (checked ? "✓" : "") + '</button>'
                      : '<span class="nm-dot nm-dot-' + (o.severity || "info") + '"></span>') +
                    '<div style="min-width:0;">' +
                      '<div class="nm-offer-name">' + esc(o.title) + '</div>' +
                      '<div class="nm-offer-meta">' +
                        (o.sku ? '<span class="nm-mono">' + esc(o.sku) + '</span>' : '') +
                        (o.fulfillment ? '<span>' + esc(o.fulfillment) + (o.stock !== undefined ? ' · 库存 ' + esc(o.stock) : '') + '</span>' : '') +
                        (o.subtitle ? '<span>' + esc(o.subtitle) + '</span>' : '') +
                        (o.impact ? '<span style="color:var(--ink);font-weight:600;">' + esc(o.impact) + '</span>' : '') +
                      '</div>' +
                    '</div>' +
                    (o.category ? toneBadge(o.severity || "info", o.category) : '<span></span>') +
                    (hasDetail ? '<span data-expand-label="' + esc(o.id) + '" style="font-size:12px;color:var(--muted-text);white-space:nowrap;">' + (expanded ? "收起 ▴" : "预览 ▾") + '</span>' : '<span></span>') +
                  '</div>' +
                  (hasDetail ? (
                    '<div class="nm-offer-diff" data-diff-panel="' + esc(o.id) + '"' + (expanded ? '' : ' hidden') + '>' +
                      (o.summary ? '<div style="color:var(--muted-text);margin-bottom:8px;"><strong style="color:var(--ink);">诊断说明：</strong>' + esc(o.summary) + '</div>' : '') +
                      (o.diffs && o.diffs.length ? (
                        '<div class="nm-diff-grid">' +
                          '<div class="nm-diff-head">修改项</div>' +
                          '<div class="nm-diff-head">修改前</div>' +
                          '<div class="nm-diff-head">建议修改后</div>' +
                          o.diffs.map(d =>
                            '<div style="font-weight:600;color:var(--ink);">' + esc(d.field) + '</div>' +
                            '<div class="nm-diff-old">' + esc(d.old) + '</div>' +
                            '<div class="nm-diff-new ' + (d.rtl ? "nm-rtl" : "") + '">' + esc(d.new) + '</div>'
                          ).join("") +
                        '</div>'
                      ) : '') +
                    '</div>'
                  ) : '') +
                '</article>'
              );
            }).join("") +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "sla" || b.type === "health") {
      const items = b.items || [];
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<div class="nm-card-head" style="margin-bottom:12px;">' +
            '<h2 class="nm-card-title">' + esc(b.title || "账号健康指标") + '</h2>' +
            (b.badge ? toneBadge(b.badgeTone || "warn", b.badge) : '') +
          '</div>' +
          '<div class="nm-sla-list">' +
            items.map(r => {
              const pct = Math.max(2, Math.min(100, Number(r.pct || 0)));
              const barColor = r.status === "err" ? "var(--destructive)" : r.status === "warn" ? "var(--warning)" : "var(--success)";
              const textColor = r.status === "err" ? "var(--destructive-ink)" : r.status === "warn" ? "var(--warning-ink)" : "var(--ink)";
              return (
                '<div>' +
                  '<div class="nm-sla-top nm-tnum">' +
                    '<span style="font-weight:600;">' + esc(r.name) + '</span>' +
                    '<span><strong style="color:' + textColor + '">' + esc(r.current) + '</strong>' +
                    (r.target ? '<span style="color:var(--muted-text);"> / ' + esc(r.target) + '</span>' : '') + '</span>' +
                  '</div>' +
                  '<div class="nm-sla-track">' +
                    '<div class="nm-sla-fill" style="width:' + pct + '%;background:' + barColor + ';"></div>' +
                    (r.limitPct ? '<div class="nm-sla-limit" style="left:' + Math.min(98, Number(r.limitPct)) + '%;"></div>' : '') +
                  '</div>' +
                  (r.note ? '<div style="font-size:11px;color:var(--muted-text);margin-top:4px;">' + esc(r.note) + '</div>' : '') +
                '</div>'
              );
            }).join("") +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "tasks") {
      const items = b.items || [];
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<div class="nm-card-head" style="margin-bottom:10px;">' +
            '<h2 class="nm-card-title">' + esc(b.title || "任务与待办") + '</h2>' +
            (b.badge ? toneBadge(b.badgeTone || "err", b.badge) : '<span class="nm-badge nm-badge-neutral nm-tnum">' + items.length + ' 项</span>') +
          '</div>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            items.map(t => {
              const checked = state.selected.has(t.id);
              const reasonColor = t.tone === "ok" ? "var(--success-ink)" : t.tone === "warn" ? "var(--warning-ink)" : "var(--destructive-ink)";
              return (
                '<div class="nm-task-item" data-act-row="' + esc(t.id) + '" data-selected="' + checked + '">' +
                  (t.selectable
                    ? '<button class="nm-check" style="margin-top:2px;" data-toggle-act="' + esc(t.id) + '" data-checked="' + checked + '">' + (checked ? "✓" : "") + '</button>'
                    : '<span class="nm-dot nm-dot-' + (t.tone || "err") + '" style="margin-top:6px;"></span>') +
                  '<div style="min-width:0;">' +
                    '<div style="font-size:12px;font-weight:700;">' + esc(t.title) + '</div>' +
                    (t.meta ? '<div style="font-size:11px;color:var(--muted-text);margin-top:2px;">' + esc(t.meta) + '</div>' : '') +
                    (t.reason ? '<div style="font-size:12px;color:' + reasonColor + ';margin-top:4px;">' + esc(t.reason) + '</div>' : '') +
                  '</div>' +
                '</div>'
              );
            }).join("") +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "table") {
      const cols = b.columns || [];
      const rows = b.rows || [];
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise" data-table-block="' + idxKey + '"' + delayStyle + '>' +
          '<div class="nm-card-head">' +
            '<div>' +
              '<h2 class="nm-card-title">' + esc(b.title || "数据明细") + '</h2>' +
              (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') +
            '</div>' +
            (b.searchable ? '<input class="nm-search" id="nm-ts-' + idxKey + '" name="table-search-' + idxKey + '" aria-label="筛选表格" data-table-search="' + idxKey + '" type="search" placeholder="筛选表格..." />' : '') +
          '</div>' +
          '<div class="nm-table-scroll">' +
            '<table class="nm-table nm-tnum">' +
              '<thead><tr>' + cols.map(c => '<th style="text-align:' + (c.align || "left") + ';">' + esc(c.label) + '</th>').join("") + '</tr></thead>' +
              '<tbody>' + rows.map(r => {
                const searchText = cols.map(c => {
                  const v = r[c.key];
                  if (v && typeof v === "object") return [v.title, v.sub, v.text, v.label].filter(Boolean).join(" ");
                  return String(v ?? "");
                }).join(" ").toLowerCase();
                return '<tr data-search-text="' + esc(searchText) + '">' + cols.map(c => {
                  const val = r[c.key];
                  let content = "";
                  if (c.bar && typeof val === "object" && val !== null) {
                    const pct = Math.max(0, Math.min(100, Number(val.pct || 0)));
                    content = '<span class="nm-bar-inline"><span style="width:' + pct + '%;"></span></span><span style="font-size:12px;color:var(--muted-text);">' + esc(val.label ?? (pct + "%")) + '</span>';
                  } else if (c.badge && typeof val === "object" && val !== null) {
                    content = toneBadge(val.tone || "neutral", val.text || "");
                  } else if (c.badge) {
                    content = toneBadge("neutral", val);
                  } else if (typeof val === "object" && val !== null && "title" in val) {
                    content = '<div style="font-weight:600;">' + esc(val.title) + '</div>' + (val.sub ? '<div class="nm-mono" style="font-size:11px;color:var(--muted-text);">' + esc(val.sub) + '</div>' : '');
                  } else {
                    content = '<span class="' + (c.mono ? "nm-mono" : "") + '" style="' + (c.strong ? "font-weight:700;" : "") + '">' + esc(val) + '</span>';
                  }
                  return '<td style="text-align:' + (c.align || "left") + ';">' + content + '</td>';
                }).join("") + '</tr>';
              }).join("") + '</tbody>' +
            '</table>' +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "gallery") {
      const renderSide = (title, imgs) => (
        '<div class="nm-gallery-col">' +
          '<div style="font-size:12px;font-weight:700;">' + esc(title) + '（' + (imgs || []).length + ' 张）</div>' +
          '<div class="nm-gallery-grid">' +
            (imgs || []).map((img, i) => {
              const statusTone = img.status === "新增" ? "ok" : img.status === "移除" ? "err" : img.primary ? "yellow" : "neutral";
              return (
                '<div class="nm-img-tile">' +
                  '<div class="nm-img-box">' +
                    (img.url ? '<img src="' + esc(img.url) + '" alt="' + esc(img.label || ("图片 " + (i + 1))) + '" loading="lazy" />' : '<span style="font-size:11px;color:var(--muted-text);">无预览</span>') +
                  '</div>' +
                  '<div class="nm-img-cap">' +
                    '<span class="nm-tnum" style="font-weight:700;">#' + (i + 1) + (img.primary ? " 主图" : "") + '</span>' +
                    (img.status ? toneBadge(statusTone, img.status) : '') +
                  '</div>' +
                '</div>'
              );
            }).join("") +
          '</div>' +
        '</div>'
      );
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<div class="nm-card-head">' +
            '<div>' +
              '<h2 class="nm-card-title">' + esc(b.title || "商品图片调整预览") + '</h2>' +
              (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="nm-gallery-split">' +
            renderSide("修改前", b.before) +
            renderSide("修改后", b.after) +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "split_plan") {
      const cap = b.capacity;
      const shipments = b.shipments || [];
      const checked = b.id && state.selected.has(b.id);
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<div class="nm-card-head">' +
            '<div>' +
              '<h2 class="nm-card-title">' + esc(b.title || "FBN 送仓自动拆单预览") +
                ' <span class="nm-badge nm-badge-yellow nm-tnum">拆为 ' + shipments.length + ' 单</span>' +
              '</h2>' +
              (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') +
            '</div>' +
            (b.actionText ? '<button class="nm-btn-ghost" data-toggle-act="' + esc(b.id) + '" data-toggle-kind="split">' + (checked ? "✓ 已选执行建单" : "勾选确认建单") + '</button>' : '') +
          '</div>' +
          (cap ? (
            '<div style="padding:10px 14px;border-radius:12px;background:var(--card);border:1px solid var(--border);">' +
              '<div class="nm-sla-top nm-tnum">' +
                '<span style="font-weight:700;">FBN 库容占用预估</span>' +
                '<span><strong>' + esc(cap.used) + '</strong> / ' + esc(cap.limit) + ' ' + esc(cap.unit || "") + '</span>' +
              '</div>' +
              '<div class="nm-sla-track"><div class="nm-sla-fill" style="width:' + Math.min(100, Math.round((Number(cap.used) / (Number(cap.limit) || 1)) * 100)) + '%;background:' + (Number(cap.used) / (Number(cap.limit) || 1) > 0.85 ? "var(--warning)" : "var(--success)") + ';"></div></div>' +
              (cap.note ? '<div style="font-size:11px;color:var(--muted-text);margin-top:5px;">' + esc(cap.note) + '</div>' : '') +
            '</div>'
          ) : '') +
          '<div class="nm-split-grid">' +
            shipments.map((s, si) => (
              '<div class="nm-split-card">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">' +
                  '<div><div style="font-weight:800;font-size:14px;">送仓单 #' + (si + 1) + ' · ' + esc(s.warehouse) + '</div>' +
                    (s.routeTag ? '<div style="font-size:11px;color:var(--muted-text);">' + esc(s.routeTag) + '</div>' : '') +
                  '</div>' +
                  '<span class="nm-badge nm-badge-neutral nm-tnum">共 ' + esc(s.totalQty) + ' 件</span>' +
                '</div>' +
                '<div style="display:flex;flex-direction:column;gap:8px;">' +
                  (s.items || []).map(it => (
                    '<div style="padding:8px 10px;border-radius:10px;background:var(--surface);border:1px solid var(--border);font-size:12px;">' +
                      '<div style="display:flex;justify-content:space-between;gap:8px;font-weight:600;">' +
                        '<span>' + esc(it.title || it.sku) + '</span>' +
                        '<span class="nm-tnum">× ' + esc(it.qty) + '</span>' +
                      '</div>' +
                      '<div style="display:flex;justify-content:space-between;gap:8px;margin-top:4px;font-size:11px;color:var(--muted-text);flex-wrap:wrap;">' +
                        '<span class="nm-mono">' + esc(it.sku) + '</span>' +
                        (it.dimensions ? '<span>' + esc(it.dimensions) + '</span>' : '') +
                        (it.dimStatus ? toneBadge(it.dimStatus === "缺失" ? "err" : it.dimStatus === "已补齐" ? "ok" : "neutral", it.dimStatus) : '') +
                      '</div>' +
                      (it.note ? '<div style="font-size:11px;color:var(--warning-ink);margin-top:3px;">' + esc(it.note) + '</div>' : '') +
                    '</div>'
                  )).join("") +
                '</div>' +
              '</div>'
            )).join("") +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "cards") {
      const items = b.items || [];
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          '<div class="nm-card-head">' +
            '<div>' +
              '<h2 class="nm-card-title">' + esc(b.title || "候选清单") + '</h2>' +
              (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') +
            '</div>' +
          '</div>' +
          '<div class="nm-cards-grid">' +
            items.map(it => {
              const checked = state.selected.has(it.id);
              return (
                '<article class="nm-item-card" data-act-row="' + esc(it.id) + '" data-selected="' + checked + '">' +
                  (it.image ? '<div class="nm-item-thumb"><img src="' + esc(it.image) + '" alt="' + esc(it.title) + '" loading="lazy" /></div>' : '') +
                  '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">' +
                    '<div style="font-weight:700;font-size:13px;line-height:1.35;">' + esc(it.title) + '</div>' +
                    (it.selectable ? '<button class="nm-check" data-toggle-act="' + esc(it.id) + '" data-checked="' + checked + '">' + (checked ? "✓" : "") + '</button>' : '') +
                  '</div>' +
                  (it.subtitle ? '<div style="font-size:12px;color:var(--muted-text);">' + esc(it.subtitle) + '</div>' : '') +
                  (it.badge ? '<div>' + toneBadge(it.badgeTone || "neutral", it.badge) + '</div>' : '') +
                  (it.meta && it.meta.length ? '<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:6px;padding-top:8px;border-top:1px solid var(--border);font-size:11px;">' +
                    it.meta.map(m => '<div><div style="color:var(--muted-text);">' + esc(m.label) + '</div><div style="font-weight:700;">' + esc(m.value) + '</div></div>').join("") +
                  '</div>' : '') +
                '</article>'
              );
            }).join("") +
          '</div>' +
        '</section>'
      );
    }

    if (b.type === "callout") {
      const tone = ["ok", "warn", "err", "info"].includes(b.tone) ? b.tone : "info";
      return (
        '<section class="nm-callout nm-callout-' + tone + ' ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          (b.title ? '<div style="font-weight:700;font-size:13px;display:flex;align-items:center;gap:6px;"><span class="nm-dot nm-dot-' + tone + '"></span>' + esc(b.title) + '</div>' : '') +
          '<div>' + (b._bodyHtml || "") + '</div>' +
        '</section>'
      );
    }

    if (b.type === "markdown") {
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          (b.title ? '<div class="nm-card-head"><div><h2 class="nm-card-title">' + esc(b.title) + '</h2>' + (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>' : '') +
          '<div>' + (b._html || "") + '</div>' +
        '</section>'
      );
    }

    if (b.type === "custom_html") {
      return (
        '<section class="nm-card ' + (b.bare ? "nm-card-bare " : "") + spanClass + ' nm-rise"' + delayStyle + '>' +
          (!b.bare && b.title ? '<div class="nm-card-head"><div><h2 class="nm-card-title">' + esc(b.title) + '</h2>' + (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>' : '') +
          '<div>' + (b._html || "") + '</div>' +
        '</section>'
      );
    }

    if (b.type === "custom_svg") {
      return (
        '<section class="nm-card ' + spanClass + ' nm-rise"' + delayStyle + '>' +
          (b.title ? '<div class="nm-card-head"><div><h2 class="nm-card-title">' + esc(b.title) + '</h2>' + (b.subtitle ? '<div class="nm-card-sub">' + esc(b.subtitle) + '</div>' : '') + '</div></div>' : '') +
          '<div class="nm-svg-box">' + (b._svg || "") + '</div>' +
          (b.caption ? '<div style="margin-top:8px;font-size:12px;color:var(--muted-text);text-align:center;">' + esc(b.caption) + '</div>' : '') +
        '</section>'
      );
    }

    return "";
  }

  function syncActionUI(changedId) {
    const total = (SPEC._selectableActions || []).length;
    const count = state.selected.size;
    const topBtn = root.querySelector("[data-top-reply-btn]");
    if (topBtn) topBtn.textContent = "复制执行指令 (" + count + ")";
    const bannerTitle = root.querySelector("[data-selected-summary]");
    if (bannerTitle) bannerTitle.textContent = "已勾选 " + count + " / " + total + " 项待执行方案";

    const ids = changedId ? [changedId] : (SPEC._selectableActions || []).map(a => a.id);
    ids.forEach(id => {
      const checked = state.selected.has(id);
      root.querySelectorAll('[data-toggle-act="' + CSS.escape(id) + '"]').forEach(btn => {
        if (btn.getAttribute("data-toggle-kind") === "split") {
          btn.textContent = checked ? "✓ 已选执行建单" : "勾选确认建单";
        } else {
          btn.setAttribute("data-checked", String(checked));
          btn.textContent = checked ? "✓" : "";
        }
      });
      root.querySelectorAll('[data-act-row="' + CSS.escape(id) + '"]').forEach(row => {
        row.setAttribute("data-selected", String(checked));
      });
    });
  }

  function mountOnce() {
    const totalActions = (SPEC._selectableActions || []).length;
    const selectedCount = state.selected.size;

    root.innerHTML =
      '<div class="nm-shell">' +
        '<header class="nm-topbar nm-rise">' +
          '<div class="nm-brand">' +
            '<div class="nm-logo">N</div>' +
            '<div class="nm-title-group">' +
              '<h1>' + esc(SPEC.title) + '</h1>' +
              '<p>' + esc(SPEC.subtitle) + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="nm-actions">' +
            '<button class="nm-btn-ghost" data-toggle-theme>' + (state.theme === "light" ? "深色模式" : "浅色模式") + '</button>' +
            '<button class="nm-btn-ghost" data-print>打印 / PDF</button>' +
            (totalActions > 0 ? '<button class="nm-btn-accent" data-open-reply data-top-reply-btn>复制执行指令 (' + selectedCount + ')</button>' : '') +
          '</div>' +
        '</header>' +
        '<main class="nm-grid">' +
          (SPEC.blocks || []).map((b, i) => renderBlock(b, String(i), Math.min(240, (i + 1) * 40))).join("") +
        '</main>' +
        (totalActions > 0 ? (
          '<section class="nm-action-banner nm-rise" style="animation-delay:220ms;">' +
            '<div>' +
              '<div data-selected-summary style="font-weight:700;font-size:13px;">已勾选 ' + selectedCount + ' / ' + totalActions + ' 项待执行方案</div>' +
              '<div style="font-size:12px;color:var(--muted-text);">本页为只读预览，不会自动改动线上店铺数据。确认后复制指令粘贴给 AI 执行。</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;">' +
              '<button class="nm-btn-ghost" data-select-all>全选全部 (' + totalActions + ')</button>' +
              '<button class="nm-btn-primary" data-open-reply>生成并复制指令</button>' +
            '</div>' +
          '</section>'
        ) : '') +
      '</div>';

    Object.values(chartRegistry).forEach(entry => wireSingleChart(entry.meta));

    const themeBtn = root.querySelector("[data-toggle-theme]");
    themeBtn?.addEventListener("click", () => {
      state.theme = state.theme === "light" ? "dark" : "light";
      applyTheme();
      themeBtn.textContent = state.theme === "light" ? "深色模式" : "浅色模式";
    });

    root.querySelector("[data-print]")?.addEventListener("click", () => window.print());
    root.querySelectorAll("[data-open-reply]").forEach(b => b.addEventListener("click", () => openReplyModal()));

    root.querySelector("[data-select-all]")?.addEventListener("click", () => {
      (SPEC._selectableActions || []).forEach(a => state.selected.add(a.id));
      syncActionUI(null);
    });

    root.querySelectorAll("[data-toggle-act]").forEach(btn => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = btn.getAttribute("data-toggle-act");
        if (state.selected.has(id)) state.selected.delete(id);
        else state.selected.add(id);
        syncActionUI(id);
      });
    });

    root.querySelectorAll("[data-expand-id]").forEach(row => {
      row.addEventListener("click", () => {
        const id = row.getAttribute("data-expand-id");
        const willExpand = !state.expanded.has(id);
        if (willExpand) state.expanded.add(id);
        else state.expanded.delete(id);
        const panel = root.querySelector('[data-diff-panel="' + CSS.escape(id) + '"]');
        const label = root.querySelector('[data-expand-label="' + CSS.escape(id) + '"]');
        if (panel) panel.hidden = !willExpand;
        if (label) label.textContent = willExpand ? "收起 ▴" : "预览 ▾";
      });
    });

    root.querySelectorAll("[data-filter-block]").forEach(btn => {
      btn.addEventListener("click", () => {
        const blkKey = btn.getAttribute("data-filter-block");
        const val = btn.getAttribute("data-filter-val");
        state.filters[blkKey] = val;
        const section = root.querySelector('[data-offer-block="' + CSS.escape(blkKey) + '"]');
        if (!section) return;
        section.querySelectorAll("[data-filter-block]").forEach(c => {
          c.setAttribute("data-active", String(c.getAttribute("data-filter-val") === val));
        });
        const rows = section.querySelectorAll(".nm-offer-row");
        let shown = 0;
        rows.forEach(r => {
          const match = val === "全部" || r.getAttribute("data-category") === val;
          r.hidden = !match;
          if (match) shown++;
        });
        const badge = section.querySelector('[data-offer-count="' + CSS.escape(blkKey) + '"]');
        if (badge) badge.textContent = shown + " / " + rows.length;
      });
    });

    root.querySelectorAll("[data-chart-id]").forEach(btn => {
      btn.addEventListener("click", () => {
        const chartId = btn.getAttribute("data-chart-id");
        const seriesKey = btn.getAttribute("data-series-key");
        const entry = chartRegistry[chartId];
        if (!entry) return;
        state.chartSeries[chartId] = seriesKey;
        root.querySelectorAll('[data-chart-id="' + CSS.escape(chartId) + '"]').forEach(c => {
          c.setAttribute("data-active", String(c.getAttribute("data-series-key") === seriesKey));
        });
        const wrap = document.getElementById(chartId);
        if (!wrap) return;
        const built = buildChartInner(chartId, entry.chart, false);
        wrap.innerHTML = built.html;
        entry.meta = built.meta;
        wireSingleChart(built.meta);
      });
    });

    root.querySelectorAll("[data-table-search]").forEach(inp => {
      inp.addEventListener("input", (e) => {
        const blkKey = inp.getAttribute("data-table-search");
        const q = e.target.value.trim().toLowerCase();
        const section = root.querySelector('[data-table-block="' + CSS.escape(blkKey) + '"]');
        if (!section) return;
        section.querySelectorAll("tbody tr").forEach(tr => {
          const hay = tr.getAttribute("data-search-text") || "";
          tr.hidden = Boolean(q && !hay.includes(q));
        });
      });
    });
  }

  mountOnce();
})();
`;

function buildStructuredDocument(spec, customStyles) {
  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${escapeHtml(spec.theme)}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(spec.title)} · Nomu</title>
<style>${DISPATCH_CSS}
${customStyles.join("\n")}
</style>
</head>
<body>
<div id="app"></div>
<div id="nm-toast" class="nm-toast" role="status" aria-live="polite"></div>
<div id="nm-modal-root"></div>
<script>window.__NOMU_REPORT__ = ${safeJsonForScript(spec)};</script>
<script>${DISPATCH_RUNTIME_JS}</script>
</body>
</html>
`;
}

function buildShellDocument(rawHtml, opts, warnings) {
  const title = opts.title || "Nomu 可视化报告";
  const subtitle = opts.subtitle || `由 Nomu 助手生成 · ${formatNow()}`;
  const theme = opts.theme === "dark" ? "dark" : "light";
  const bodyHtml = sanitizeCustomHtml(rawHtml, opts.allowScript, warnings, "shell 内容");

  return `<!DOCTYPE html>
<html lang="zh-CN" data-theme="${escapeHtml(theme)}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(title)} · Nomu</title>
<style>${DISPATCH_CSS}</style>
</head>
<body>
<div class="nm-shell">
  <header class="nm-topbar nm-rise">
    <div class="nm-brand">
      <div class="nm-logo">N</div>
      <div class="nm-title-group">
        <h1>${escapeHtml(title)}</h1>
        <p>${escapeHtml(subtitle)}</p>
      </div>
    </div>
    <div class="nm-actions">
      ${opts.store ? `<span class="nm-badge nm-badge-yellow">${escapeHtml(opts.store)}</span>` : ""}
      <button class="nm-btn-ghost" id="nm-shell-theme">${theme === "light" ? "深色模式" : "浅色模式"}</button>
      <button class="nm-btn-ghost" id="nm-shell-print">打印 / PDF</button>
    </div>
  </header>
  <main id="nm-shell-main">
${bodyHtml}
  </main>
</div>
<div id="nm-toast" class="nm-toast" role="status" aria-live="polite"></div>
<div id="nm-modal-root"></div>
<script>
(function() {
  const btn = document.getElementById("nm-shell-theme");
  const printBtn = document.getElementById("nm-shell-print");
  const toastEl = document.getElementById("nm-toast");
  const modalRoot = document.getElementById("nm-modal-root");
  let theme = document.documentElement.getAttribute("data-theme") || "light";

  btn?.addEventListener("click", () => {
    theme = theme === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", theme);
    btn.textContent = theme === "light" ? "深色模式" : "浅色模式";
  });
  printBtn?.addEventListener("click", () => window.print());

  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => toastEl.classList.remove("show"), 2200);
  }
  function esc(v) {
    return String(v ?? "").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  }
  function openReply(text) {
    modalRoot.innerHTML =
      '<div class="nm-modal-backdrop" id="nm-mb">' +
        '<div class="nm-modal" role="dialog" aria-modal="true">' +
          '<div class="nm-modal-head"><span>发送给 AI 助手的回复</span><button class="nm-btn-ghost" id="nm-mc" style="height:26px;padding:0 8px;">关闭</button></div>' +
          '<div class="nm-modal-body"><pre>' + esc(text) + '</pre></div>' +
          '<div class="nm-modal-foot"><button class="nm-btn-ghost" id="nm-mc2">取消</button><button class="nm-btn-accent" id="nm-mcopy">复制到剪贴板</button></div>' +
        '</div>' +
      '</div>';
    const close = () => { modalRoot.innerHTML = ""; };
    document.getElementById("nm-mc").onclick = close;
    document.getElementById("nm-mc2").onclick = close;
    document.getElementById("nm-mb").onclick = (e) => { if (e.target.id === "nm-mb") close(); };
    document.getElementById("nm-mcopy").onclick = async () => {
      try { await navigator.clipboard.writeText(text); toast("已复制回复内容"); }
      catch { toast("请手动复制文本"); }
      close();
    };
  }
  window.NomuReport = { openReply, toast };
})();
</script>
</body>
</html>
`;
}

async function main() {
  const { cmd, opts } = parseArgs(process.argv);
  if (cmd === "help") {
    printHelp();
    return;
  }
  if (cmd === "schema") {
    printSchema();
    return;
  }

  const raw = await readInput(opts.input);
  const warnings = [];
  let html = "";
  let slugSource = opts.title || "nomu-report";

  if (cmd === "shell") {
    html = buildShellDocument(raw, opts, warnings);
  } else {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch (err) {
      console.error(`✗ JSON 解析失败: ${err.message}`);
      process.exit(1);
    }
    const errors = validateSpec(parsed);
    if (errors.length > 0) {
      console.error(`✗ 输入校验失败（共 ${errors.length} 处）:`);
      errors.forEach((e) => console.error(`  - ${e}`));
      console.error("提示：运行 `node render.mjs schema` 查看标准区块结构。");
      process.exit(1);
    }
    const { spec, customStyles } = prepareSpec(parsed, opts, warnings);
    slugSource = spec.file || spec.title;
    html = buildStructuredDocument(spec, customStyles);
  }

  const { path: outPath, fallbackNotice } = resolveOutputPath(opts.out, slugSource);
  fs.writeFileSync(outPath, html, "utf8");

  if (opts.replace && opts.replace !== outPath && fs.existsSync(opts.replace)) {
    try {
      fs.unlinkSync(opts.replace);
    } catch {
      // Ignore cleanup failure
    }
  }

  console.log(`✓ ${outPath}`);
  if (fallbackNotice) console.log(fallbackNotice);
  warnings.forEach((w) => console.log(w));

  if (opts.open) {
    openInBrowser(outPath);
  }
}

main().catch((err) => {
  console.error(`✗ 渲染失败: ${err?.message || err}`);
  process.exit(1);
});
