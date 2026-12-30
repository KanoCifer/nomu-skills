---
name: noon-publish-ops
description: 将准备好的商品草稿安全上架到 Noon 店铺，跟踪上架进度并排查失败任务。上架前会核对当前登录店铺与草稿必填信息，经用户确认后再提交上架；遇到失败任务时会定位具体卡在哪一步，先修数据再重试或按需取消。当用户要求把草稿上架到 Noon、查看上架进度、排查上架失败原因或重试和取消上架任务时使用。
---

# Noon 安全上架与任务排障

负责本地草稿的上架提交、进度跟踪以及失败任务的定位、重试与取消。

## 沟通方式

- 向用户确认上架信息、汇报进度和解释失败原因时，只使用电商业务语言：店铺名称与站点、商品标题与货号、售价、品牌、类目、当前进度（已完成几步、卡在哪一步）以及下一步建议。
- 不要向用户提及工具名、内部字段名（如 `product_id`、`partner_code`、`taskId`、`publicationId`、`stepSummary`、`retryable`、`zsku`）、风险分级代码、OAuth 权限、接口路径或原始错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取权限（`store:read`）；上架提交需发布权限（`store:publish`），任务重试与取消需编辑权限（`store:write`）。
- 提交上架会在 Noon 店铺创建正式商品，执行前必须向用户确认店铺与商品摘要。

## 场景 A：草稿安全上架

### 1. 核对店铺登录与一致性

调用 `nomu_store_status` 检查 `consistency.ok`、`consistency.matched` 与 `consistency.loggedIn`，记下当前激活店铺的 `country`、`partnerCode` 与履约方式（FBN/FBP）。若未登录或店铺不一致，直接停止并提示用户在浏览器登录或切回对应店铺。

### 2. 检查草稿是否具备上架条件

调用 `nomu_draft_get`（传 `product_id` 或 `partner_sku`），核对：
- 商品未被归档（`product.row !== "archived"`）
- 已有匹配当前店铺的发布配置（`publications`）
- 英文标题非空、至少有 1 张商品图
- 已填售价、品牌、类目（FBP 店铺另核对发货仓库与库存）

缺少任何必填项时，不要强行提交，直接列出缺项并建议先补全草稿。

### 3. 请用户确认后提交上架

向用户展示即将上架的摘要（目标店铺与站点、商品标题与货号、售价与促销价、品牌、类目），获得明确确认后调用 `nomu_publish_enqueue`，**务必同时传入 `country` 和 `partner_code`** 以防止期间切换店铺：

```json
{
  "product_id": "<product_id>",
  "country": "<active_country>",
  "partner_code": "<active_partner_code>"
}
```

### 4. 跟踪上架进度

通过 `nomu_task_status`（`task_id: "<taskId>"`, `kind: "publish"`）查看进展，用通俗语言告知用户已加入上架队列、当前执行状态或成功/失败结果。

## 场景 B：失败任务排障与处置

### 1. 查看失败列表与具体卡点

1. 调用 `nomu_task_status`（`kind: "all"`, `status: "failed"`, `limit: 20`）拉取失败任务。
2. 对上架失败的任务调用 `nomu_task_status`（传 `task_id` 与 `kind: "publish"`），读取具体失败步骤的 `type`、`error` 与 `retryable`。

### 2. 先归因，不盲目重试

将底层步骤翻译成卖家能直接理解的原因并给出处置建议：
- **临时网络波动或平台繁忙（`retryable: true`）**：可直接建议重试。
- **登录态失效**：提示用户先在浏览器重新登录 Noon 卖家后台，再决定是否重试。
- **图片上传环节失败**：检查商品图是否失效或尺寸不符，先换图再重试。
- **商品信息、价格、库存或条码环节失败**：属于商品资料问题（如品牌未通过、类目不符、缺少 FBP 仓库库存、条码冲突或促销价设置异常），先修改草稿资料再重试。
- **商品复制任务失败**：结合错误原因判断是源商品不可用还是条码冲突。

### 3. 用户确认后执行重试或取消

明确告知用户将要重试或取消哪一款商品的任务，获得确认后调用 `nomu_task_action`：

```json
{
  "task_id": "<task_id>",
  "kind": "publish",
  "action": "retry"
}
```

内部规则：复制任务仅待处理状态可取消，失败状态可重试；操作完成后向用户简明汇报最新状态。

## 异常处理

- `store_mismatch`：告知用户当前浏览器店铺与确认时不一致，已自动拦截防误上架，请切回目标店铺后重新确认。
- `conflict.archived`：告知用户该草稿已被归档，需先恢复草稿再上架。
- `publication_missing`：告知用户该草稿尚未配置当前店铺的售价和类目，请先完善草稿资料。
