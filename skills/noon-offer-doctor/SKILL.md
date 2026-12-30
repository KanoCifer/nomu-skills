---
name: noon-offer-doctor
description: 排查并安全修复 Noon 在售或异常下架商品的问题。查明商品无法在售或审核被拒的具体原因，提供修改方案并在保存前先预览对比，经用户确认后更新标题、卖点、售价与促销、条码或商品属性，也支持批量隐藏或恢复商品展示。当用户要求排查未在售商品、解决审核不通过、调整线上售价或促销活动、补录条码或批量下架恢复商品时使用。
---

# Noon 在售商品排查与修复

定位线上商品无法正常售卖或审核受阻的根因，遵循“先诊断、再预览对比、经确认后保存”的流程完成修复。若用户只需要换图或调整图片顺序，可直接使用 `noon-offer-images`。

## 沟通方式

- 向用户汇报诊断结果、修改前后对比和执行结果时，只使用电商业务语言：店铺名称与站点、商品标题与 SKU、异常原因、审核状态、改前/改后内容（价格、促销时间、标题、卖点、条码或上下架状态）。
- 不要向用户提及工具名、内部字段名（如 `offer_code`、`skuParent`、`zskuEn`、`savedParts`、`dry_run`、`idempotency_key`、`not_live`、`PLP`）、风险分级代码、OAuth 权限、接口路径或原始错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取权限（`store:read`）；执行修改或上下架另需编辑权限（`store:write`）。
- 修改线上商品或切换上下架状态前，必须先向用户展示明细并获得明确确认。

## 执行步骤

### 1. 找到目标商品并深度诊断

1. 若用户提供关键词或筛查条件，调用 `nomu_catalog_search`（每页最多 20 条，超出用 `page` 翻页）：
   - 查未正常在售商品：`status: "not_live"`
   - 查卖家已隐藏商品：`status: "inactive"`
   - 按履约方式筛选：`fulfillment: "fbn" | "fbp"`
2. 对目标商品调用 `nomu_offer_diagnose`（传 `offer_code`、`partner_sku` 或 `sku` 至少其一），整合：
   - 商品异常项与具体原因（`issues`、`issueDetails`）
   - 英文/阿拉伯文内容审核状态与拒审说明（`qcStatus`）
   - 价格、平台费用、佣金与库存情况（`economics`）
   - 若 `errors` 非空，仅用通俗语言说明哪项数据暂时未拉到，其余诊断正常展示。

### 2. 制定针对性修复方案

只修改与问题直接相关的项，不随意改动正常字段：
- **文案或审核问题**：调整 `en_title`、`ar_title`、`en_description`、`ar_description`、`en_bullets`、`ar_bullets` 或 `detail` 规格属性。
- **图片审核问题**：通过 `patch.images` 换图，或按 `noon-offer-images` 流程处理。
- **价格与促销问题**：调整 `price`、`sale_price`、`sale_start`、`sale_end`（日期 `YYYY-MM-DD`，清空促销传空串 `""`；确保促销价低于原价）。
- **条码问题**：补充或更正 `barcode`。
- **暂时停售或恢复展示**：使用 `nomu_offer_toggle_plp` 切换商品前台展示状态（可随时恢复，不会删除商品）。

### 3. 修改前先预览对比

对任何商品信息改动，先调用 `nomu_offer_edit_preview`（或 `nomu_offer_update` 并设 `dry_run: true`）：

```json
{
  "offer_code": "<pskuCode>",
  "patch": {
    "price": 129,
    "sale_price": 99,
    "sale_start": "2026-12-30",
    "sale_end": "2027-01-15"
  }
}
```

向用户清晰展示修改前后的业务对比（涉及哪家店铺的哪款商品、具体改了哪些字段、从什么改成什么），并请用户确认。若实际无变化（`hasChanges: false`），直接告知无需保存。

### 4. 用户确认后执行保存

等待用户明确确认后再写入：

- **保存商品信息**：调用 `nomu_offer_update`（`dry_run: false`），附带唯一 `idempotency_key`（如 `offer-fix-<offer_code>-<yyyymmdd-hhmm>`）防止重试重复写入。
- **批量隐藏或恢复展示**：调用 `nomu_offer_toggle_plp`（每批最多 20 个商品，超出按 20 个分批）；执行前向用户列出完整商品清单和目标状态（恢复在售或暂时隐藏）供确认。

### 5. 汇报结果

保存完成后，用简洁的业务语言告知哪些项已更新（或共隐藏/恢复了几款商品），并提醒平台前台生效可能存在短暂延迟。

## 异常处理

- 部分内容保存成功、部分失败（`offer_update_failed`）：清晰告知用户哪几项已经改好、哪一项没成功及原因，避免重复改动已成功的部分。
- 店铺不一致：告知用户浏览器当前登录的 Noon 店铺与 Nomu 选中店铺不一致，请先切回对应店铺后再重新预览。
- 批量上下架超出单批限制：内部自动按每批 20 个拆分处理，无需把接口限制抛给用户。
