---
name: noon-catalog-duplicate
description: 基于 Noon 已有商品安全发起复制或跟卖，支持在当前店铺直接生成上架任务，也支持转发给同组其他电脑继续处理，同时可按需替换品牌、类目与条码。提交前会先核查源商品风险与条码冲突，经用户确认后再执行。当用户要求跟卖某个 Noon 商品、复制在售商品到新货号或跨电脑复制铺货时使用。
---

# Noon 商品复制与跟卖

基于源商品安全发起复制或跟卖任务，在提交前完成源品评估、条码去重核查、可选品牌/类目替换以及目标电脑确认。

## 沟通方式

- 向用户确认复制清单、说明风险和汇报结果时，只使用电商业务语言：店铺名称与站点、源商品标题与编码、新货号（SKU）、自定义条码、替换的品牌或类目、目标电脑名称以及当前处理状态。
- 不要向用户提及工具名、内部字段名（如 `source_psku`、`target_partner_sku`、`sync_to`、`publishTaskId`、`enqueued`、`forwarded`）、风险分级代码、OAuth 权限、接口路径或原始错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取与编辑权限（`store:read`、`store:write`）；若转发给同组其他成员的电脑，另需团队写入权限（`group:write`）且目标电脑需在 Nomu 扩展「CloudMCP」页面开启「允许同组远程写入」。
- 提交复制任务前必须向用户展示清单并获得明确确认。

## 执行步骤

### 1. 核对当前店铺并评估源商品

1. 调用 `nomu_store_status` 确认当前激活店铺（`country`、`partnerCode`）与登录态正常。
2. 对每个源商品调用 `nomu_offer_diagnose`（传 `offer_code`）：
   - 核查源商品标题、品牌、类目，以及是否存在明显的审核拒审或受限品牌风险，提前提醒用户。
   - 批量复制时，在提交前检查同批自定义条码是否有重复（留空表示沿用源商品条码，不参与冲突判定），同时检查新货号不能重复。

### 2. 查询可选替换项（按需）

仅当用户要求更改品牌、类目或转发到其他电脑时执行：
- **替换品牌**：调用 `nomu_taxonomy_and_brand`（`operation: "search_brands"`）查到有效品牌对象，优先选择已通过审核的品牌。
- **替换类目**：先用 `search_categories` / `list_categories` 定位叶子类目编码，再调 `get_taxonomy` 取回完整类目对象原样透传。
- **转发给其他电脑**：调用 `nomu_list_nodes` 查看团队电脑，确认目标设备的 `device_id`（转发模式只把商品快照送给对方电脑，本机不会自动上架）。

### 3. 用户确认后提交复制任务

向用户展示简洁的确认清单（源商品、新货号、条码、是否替换品牌或类目、本机上架还是发给哪台电脑），获得明确确认后调用 `nomu_duplicate_enqueue`：

```json
{
  "source_psku": "<source_psku>",
  "target_partner_sku": "<new_partner_sku>",
  "barcode": "<optional_barcode>",
  "brand": { "code": "<optional_brand_code>", "name_en": "...", "is_approved": 1 },
  "category": { "...optional get_taxonomy 完整对象..." },
  "sync_to": "<optional_target_device_id>"
}
```

### 4. 跟踪结果并用业务语言汇报

调用 `nomu_task_status`（`task_id: "<id>"`, `kind: "duplicate"`）核对进展：
- 内部状态 `enqueued`：告知用户商品已复制完成并自动进入上架队列；如需跟进上架进度，再用 `publishTaskId` 查询上架任务状态。
- 内部状态 `forwarded`：告知用户商品资料已成功发送到目标电脑。
- 内部状态 `failed`：翻译失败原因告知用户，修好问题后征得同意再用 `nomu_task_action` 重试。

## 异常处理

- 源商品查不到或已异常：提示用户核对源商品编码是否属于当前站点与店铺。
- 跨成员转发被拒绝：提示用户在目标电脑的 Nomu 扩展「CloudMCP」页面开启「允许同组远程写入」，或确认当前连接已授权团队协作。
- 同批条码重复：直接指出哪两行条码重复，请用户修改后再提交。
