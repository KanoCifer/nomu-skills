---
name: noon-offer-images
description: 更换、重排或精简 Noon 线上在售商品的图片。支持本地图片（经 nomu_asset_upload_ticket 上传）、公网 https 图链与既有 Noon CDN 图混排，执行前强制预览 imagePlan 并经用户确认后再幂等写入。当用户要求给线上 Noon 商品换图、换主图、调整图片顺序、删掉某张附图或修复图片 QC 问题时触发。
---

# Noon 线上商品换图

通过 Nomu CloudMCP 安全替换已上架 Noon Offer 的图片（`image_url_1..7`），自动复用既有 Noon CDN 图、将新图归一化并上传至 Noon CDN。

## 前置条件与权限

- 所需 OAuth Scope：`store:read`、`store:write`
- 至少一台安装 Nomu 扩展并登录目标 Noon 店铺的浏览器节点在线（多节点授权时先调 `nomu_list_nodes` 确定 `target_device_id`）
- 风险等级：`L2`（写入远端 Noon 商品内容，执行真实写入前必须经用户确认）

## 执行流程

### 1. 核对店铺并定位目标 Offer

1. 调用 `nomu_store_status` 确认当前激活店铺（`country`、`partnerCode`）与登录态一致。
2. 若用户只给了关键词、标题或 `partner_sku`，调用 `nomu_catalog_search` 找到准确的 `offer_code` / `pskuCode`。

### 2. 读取当前图片基线

调用 `nomu_offer_edit_preview`（不传 `patch`）：

```json
{
  "offer_code": "<pskuCode 或 offer_code>"
}
```

从返回结果读取 `snapshot.images`（按 `image_url_1..10` 顺序排列的既有 Noon CDN URL），向用户列出当前图位编号与数量。

### 3. 准备目标图片 URL（1–7 张）

按图片来源分别处理：

- **保留/重排既有图片**：直接复用 `snapshot.images` 中的 `https://f.nooncdn.com/...` URL，扩展会自动识别并跳过重复上传。
- **本地图片文件**：
  1. 调用 `nomu_asset_upload_ticket`（`max_files` 设为待上传张数，上限 20；票据有效期 5 分钟）。
  2. 按返回的 `upload_url` 与 `ticket` 用 `curl` 逐张上传：
     ```bash
     curl -sS -X POST \
       -H "X-Upload-Ticket: <ticket>" \
       -F "file=@/abs/path/to/image.jpg" \
       "<upload_url>"
     ```
  3. 收集每张返回的 `https://` URL（单张 ≤ 8 MB，支持 `jpeg`/`png`/`gif`/`webp`）。
- **公网 `https://` 图片链接**：直接放入 `patch.images`，扩展会在真实保存时自动拉取、按 Noon 官方下限归一化（宽 ≥ 660 px、宽高比 ≥ 0.5、≤ 10 MB JPEG）并上传至 Noon CDN。

### 4. 构造 `patch.images` 并 Dry-Run 预览

输入规则：
- 必须是包含 **1–7** 个元素的数组；不允许空数组，不允许重复 URL，只接受 `https://`。
- 每项可为 URL 字符串，或 `{ "url": "https://...", "is_primary": true }`（最多标记一张为主图，自动置入 `image_url_1`）。
- 缩减图片数量时，扩展会自动将尾部旧槽位设为空串 `""` 清除。

调用 `nomu_offer_edit_preview`（或 `nomu_offer_update` 且 `dry_run: true`）做无副作用预览：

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

向用户清晰展示：
- 目标店铺与 Offer（`offerCode` / `partnerSku` / `skuParent`）
- 新旧图片槽位对照（`imagePlan.toReuseFromNoonCdn`、`imagePlan.toUploadToNoonCdn`、`imagePlan.clearedSlots`）
- `plan` 中 `zskuImages.attributes` 的具体槽位变更

### 5. 用户确认后幂等写入

**必须等待用户明确确认后**，再调用 `nomu_offer_update`：

```json
{
  "offer_code": "<pskuCode>",
  "patch": {
    "images": ["..."]
  },
  "idempotency_key": "offer-img-<offer_code>-<yyyymmdd-hhmm>"
}
```

写入完成后向用户汇报：
- `savedParts`（确认包含 `zskuImages`）
- `uploadedImages`（每张新图的 `sourceUrl` → `noonCdnUrl` 映射）
- 若需与标题、卖点或价格一起修改，可合并在同一次 `patch` 中提交

## 异常与排障

- `image_upload_failed`：某张外部图抓取、归一化或上传 Noon CDN 失败。扩展在调用 `zsku/upsert` 前已原子中止，线上商品未被部分改写；检查源 URL 可访问性或票据是否过期（5 分钟 TTL）后重试。
- `invalid_argument`：检查 `patch.images` 是否为空、超过 7 张、含非 `https://` 协议、重复 URL 或多个 `is_primary: true`。
- 店铺不一致报错：浏览器切换了 Noon 店铺，先回扩展确认激活店铺与浏览器登录店铺一致，再重新执行预览。
