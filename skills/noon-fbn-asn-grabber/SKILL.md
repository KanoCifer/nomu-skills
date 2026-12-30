---
name: noon-fbn-asn-grabber
description: 查看 Noon FBN 送仓货件与可约仓库，先演练目标日期的仓位命中情况，再协助创建、调整、重试或取消自动送仓抢约任务。提交前会明确核对店铺、货件号、仓库、日期和时段偏好，经用户确认后再保存。当用户要求查看 FBN 送仓预约状态、查可约仓库日期、设置或修改自动抢约任务、重试或取消抢约时使用。
---

# Noon FBN 送仓侦察与自动抢约

协助卖家查询 FBN 货件的可约仓库与档期，先做无副作用的仓位检查，经用户确认后再创建或管理后台自动抢约任务。

## 沟通方式

- 向用户汇报仓位、确认抢约设置和说明异常时，只使用电商业务语言：店铺名称与站点、货件编号（ASN）、目标仓库、候选送仓日期、期望时段（早/晚、起止时间）、是否允许预约当天及截止时间、任务进度与是否命中平台限流。
- 不要向用户提及工具名、内部字段名（如 `asn_nr`、`target_dates`、`slot_strategy`、`allow_same_day_booking`、`partner_code`、`task_id`、`preview`）、权益标识（如 `fbn_asn`）、风险分级代码、OAuth 权限、接口路径或原始错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取权限（`store:read`）及 FBN 送仓管理权限（`store:asn`），且账号已开通 FBN 自动抢约功能权益（`fbn_asn`）。
- 创建、修改、重试或取消抢约任务前，必须向用户确认关键参数并获得明确同意。

## 执行步骤

### 1. 核对店铺与现有抢约概况

1. 调用 `nomu_store_status` 确认当前激活店铺（`country`、`partnerCode`）与登录态一致。
2. 调用 `nomu_asn_overview`（`view: "summary"`, `limit: 20`）查看当前抢约任务数量、各状态分布、轮询档位与限流冷却状态，简洁汇报给用户。如需一并核对全部送仓单列表或库容概况，可按需调用 `nomu_asn_overview`（`view: "asn_list"` 或 `view: "storage"`）。

### 2. 查询可约货件、仓库并先做仓位演练

新建或调整抢约任务前，按顺序只读核查：

1. 若用户未提供货件编号，调用 `nomu_asn_overview`（`view: "shipments"`）列出当前可预约的 FBN 货件供用户选择。如果用户尚未创建送仓单（ASN），可先转用 `noon-fbn-asn-create` 流程完成预检并建单。
2. 调用 `nomu_asn_overview`（`view: "warehouses"`, `asn_id: "<asn_nr>"`）获取该货件支持的仓库列表，确保目标仓库有效。
3. 调用 `nomu_asn_overview`（`view: "preview"`, `asn_id: "<asn_nr>"`, `target_dates: ["YYYY-MM-DD", ...]`, `preferred_warehouse: "..."`）模拟检查当前仓位情况，将可约结果反馈给用户。

### 3. 向用户确认抢约配置

向用户展示完整配置摘要并等待明确确认：
- 目标店铺与站点
- 操作内容（新建抢约 / 修改配置 / 取消任务 / 重试失败任务）
- 新建或修改时明确列清：货件编号、目标送仓日期、首选仓库、时段偏好（优先最早或最晚、时间范围）以及是否允许预约当天（若开启当天预约，务必确认当天最晚截止时间，避免约到赶不上的时段）

### 4. 执行抢约管理

**新建或修改任务**（务必同时传入 `country` 和 `partner_code` 防止期间切换店铺）：

```json
{
  "action": "create",
  "asn_nr": "<ASN_NR>",
  "target_dates": ["2026-12-31", "2027-01-01"],
  "preferred_warehouse": "<WH_CODE>",
  "slot_strategy": "earliest",
  "slot_time_start": "09:00",
  "slot_time_end": "18:00",
  "allow_same_day_booking": false,
  "country": "<active_country>",
  "partner_code": "<active_partner_code>"
}
```

**取消任务**：调用 `nomu_asn_manage`（`action: "cancel"`, `task_id`）。

**重试任务**：调用 `nomu_asn_manage`（`action: "retry"`, `task_id` 或 `task_ids`）。

### 5. 汇报结果

用通俗语言告知用户抢约任务已生效（或已取消/已重新开始尝试），说明覆盖的送仓日期、当前状态，以及若当前处于平台限流冷却期，提醒系统会在冷却结束后自动恢复轮询。

## 异常处理

- 未开通功能权益或权限不足：告知用户当前账号尚未开通 FBN 自动送仓抢约功能，或当前连接未授权送仓管理，请先开通权益或补充授权后再试。
- 店铺不一致（`store_mismatch`）：告知用户浏览器当前店铺与确认时不一致，已自动拦截，请切回目标店铺后重新确认。
- 找不到任务（`not_found`）：告知用户该送仓任务已不存在或已完成，先刷新任务列表核对最新状态。
