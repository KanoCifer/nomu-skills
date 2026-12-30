---
name: noon-offer-images
description: 更换、调整顺序或删减 Noon 在售商品的图片。支持使用本地图片、网络图片链接或保留现有商品图，修改前会先预览调整结果，经用户确认后再保存。当用户要求给 Noon 商品换图、换主图、调整图片顺序、删掉某张附图或修复图片审核问题时使用。
---

# Noon 在售商品换图

安全替换已上架 Noon 商品的主图和附图（最多 7 张）。保留的原图会自动复用，新增图片会自动整理并上传到 Noon。

## 沟通方式

- 与用户确认、汇报结果和说明异常时，只使用业务语言：店铺名称与站点、商品标题或 SKU、主图和附图顺序（保留几张、新增几张、移除几张）。
- 不要向用户提及工具名、内部字段名（如 `imagePlan`、`zskuImages`、`savedParts`、`idempotency_key`）、上传凭证、接口路径、OAuth 权限或底层错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取与编辑权限（`store:read`、`store:write`）。
- 至少有一台安装 Nomu 扩展并登录目标 Noon 店铺的浏览器在线（多浏览器场景先调 `nomu_list_nodes` 确定 `target_device_id`）。
- 属于线上商品修改操作，真实保存前必须由用户明确确认。

## 执行步骤

### 1. 核对店铺并找到目标商品

1. 调用 `nomu_store_status` 确认当前激活店铺（`country`、`partnerCode`）与浏览器登录状态一致。
2. 若用户只提供了关键词、商品标题或 `partner_sku`，调用 `nomu_catalog_search` 查出对应的 `offer_code` / `pskuCode`。

### 2. 读取当前商品图片

调用 `nomu_offer_edit_preview`（不传 `patch`）：

```json
{
  "offer_code": "<pskuCode 或 offer_code>"
}
```

从返回结果读取 `snapshot.images`，向用户简洁列出当前图片数量和顺序（第 1 张为主图，其余为附图）。

### 3. 准备新图片列表（1 到 7 张）

按图片来源分别处理（上传和转换细节在内部完成，无需向用户展开）：

- **保留或调整现有图片**：直接复用 `snapshot.images` 中已有的 `https://f.nooncdn.com/...` 链接，系统会自动跳过重复上传。
- **本地图片文件**：
  1. 调用 `nomu_asset_upload_ticket`（`max_files` 设为待上传张数，上限 20；凭证 5 分钟内有效）。
  2. 按返回的 `upload_url` 与 `ticket` 用 `curl` 逐张上传：
     ```bash
     curl -sS -X POST \
       -H "X-Upload-Ticket: <ticket>" \
       -F "file=@/abs/path/to/image.jpg" \
       "<upload_url>"
     ```
  3. 收集每张返回的 `https://` 链接（单张不超过 8 MB，支持 `jpeg`、`png`、`gif`、`webp`）。
- **网络图片链接**：直接放入 `patch.images`，保存时会自动拉取、按 Noon 规格整理并上传。

### 4. 预览调整结果并请用户确认

提交参数约束：
- 列表需包含 1 到 7 张图片，不能为空，不能包含重复链接，仅支持 `https://`。
- 每项可填图片链接字符串，或 `{ "url": "https://...", "is_primary": true }`（最多标记一张为主图，自动排到第 1 位）。
- 减少图片数量时，多余的旧图位会自动清空。

调用 `nomu_offer_edit_preview`（或 `nomu_offer_update` 并设 `dry_run: true`）生成预览：

```json
{
  "offer_code": "<pskuCode>",
  "patch": {
    "images": [
      { "url": "https://api.kanocifer.chat/uploads/mcp/new-hero.jpg", "is_primary": true },
      "https://f.nooncdn.com/p/pzsku/existing-2.jpg"
    ]
  }
}
```

向用户清晰展示以下业务信息并请求确认：
- 目标店铺和商品（店铺、站点、商品名称或 SKU）
- 调整后的图片安排：哪张设为主图，保留哪些原图，新增哪些图片，以及删除了哪几张旧图

### 5. 用户确认后保存

等待用户明确确认后，再调用 `nomu_offer_update`（附带唯一 `idempotency_key` 防止重试重复写入）：

```json
{
  "offer_code": "<pskuCode>",
  "patch": {
    "images": ["..."]
  },
  "idempotency_key": "offer-img-<offer_code>-<yyyymmdd-hhmm>"
}
```

保存完成后，用简明的话向用户汇报：
- 确认该商品的图片已更新，说明共保留了几张原图、新增了几张图、移除了几张旧图。
- 若同时修改了标题、卖点或价格，一并说明已同步保存（这些字段可合并在同一次 `patch` 中提交）。

## 异常处理

内部捕获异常后，按下面方式向用户说明并给出可执行建议：

- `image_upload_failed`：告知用户有图片无法读取、格式不符合要求或上传超时，原商品图片未被改动，建议检查图片是否可正常打开或换一张图重试（本地图需检查上传凭证是否在 5 分钟有效期内）。
- `invalid_argument`：内部检查图片数量（1 到 7 张）、链接是否为 `https://`、有无重复链接或标记了多张主图；能自动修正则修正后重试，否则简明告知用户调整图片列表。
- 店铺不一致：告知用户浏览器当前登录的 Noon 店铺与 Nomu 选中的店铺不一致，请先切回对应店铺后再重新预览。
