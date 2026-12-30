---
name: nomu-cross-store
description: "指导通过 Nomu CloudMCP 在同一同步组（Group）内安全执行跨店铺、多设备节点的读取、草稿投递、云采集池认领、Offer 变更、复制转发、上架与 FBN ASN 操作。依赖 Nomu CloudMCP 的 group:read / group:write 及各 store:* 能力。当用户要求跨店铺、跨店、Group/同步组内多设备协同、使用 target_device_id 或 sync_to、认领云采集池快照或跨节点投递草稿时触发。"
---

# Nomu 跨店铺（Group）操作

通过 Nomu CloudMCP 在同一同步组的多台扩展节点间执行跨店铺读写、草稿派发、云端池认领与跨店任务调度。

## 前置条件与安全原则

- **先定位，后核对，再操作**：任何跨店操作前，先调用 `nomu_list_nodes`（或读取 `nomu://nodes/group`）获取目标 `device_id`，再带 `target_device_id` 调用 `nomu_store_status` 确认目标节点的 `activeStore`（`partnerCode`、`country`）与 `consistency`（`ok`、`matched`、`loggedIn`）。
- **显式传参**：调用浏览器端工具时显式传入 `target_device_id`，避免落到默认节点。
- **风险分层与确认边界**：
  - `L0`（只读）：可直接执行，不触发跨用户写门禁。
  - `L1`（本地草稿变更 / 云池认领）、`L2`（线上 Offer 变更、任务操作、复制入队、草稿投递）、`L3`（上架入队、FBN ASN 管理）：跨用户调用时，目标浏览器必须开启本机 `nomu_allow_group_agent_write`。
  - 执行 `L2` / `L3` 跨店写操作前，向用户复述目标 `device_id`、店铺 `partnerCode` + `country`、操作内容与影响范围；**`L3` 及线上写操作必须经用户明确确认后再执行**。
- **不盲目重试写操作**：`nomu_offer_update` 始终传 `idempotency_key`；失败先查错误码与 `nomu_task_status`。

## 工具与权限矩阵

除 `nomu_list_nodes`、`nomu_asset_upload_ticket` 外，其余 21 个工具均接受可选 `target_device_id`。

### 同步组与云端池（3 个）

| 工具 | Scope | 风险 | 写操作 | 关键参数与约束 |
| --- | --- | --- | --- | --- |
| `nomu_cloud_pool_list` | `group:read` | `L0` | 否 | `refresh`（默认刷新）、`limit`（1–30）；剥离二进制图片 |
| `nomu_cloud_pool_claim` | `group:write` | `L1` | 是 | `snapshot_id` 必填；`save_as_draft` 默认 `true`，会先校验目标节点有激活店铺，再独占移除快照并铸造新 `partner_sku` |
| `nomu_draft_deliver` | `group:write` | `L2` | 是 | `product_id`、`sync_to` 必填；源草稿不可为 `archived`；本地图转为可传输 URL 后投递至目标设备 |

### 跨店铺读取（`L0`，不触发跨用户写门禁）

| 领域 | 工具 | Scope | 备注 |
| --- | --- | --- | --- |
| 节点发现 | `nomu_list_nodes` | `store:read` | 无 `target_device_id`；含 `group:read` 时返回全组节点 |
| 店铺状态 | `nomu_store_status` | `store:read` | `include_profiles: true` 可拉取该浏览器可访问的全部店铺资料 |
| 经营数据 | `nomu_sales_report` / `nomu_store_reputation` | `store:read` | 支持 `country`；销量可选 `include_sku_counts` |
| 类目品牌 | `nomu_taxonomy_and_brand` | `store:read` | 按 `operation` 查询，不一次性返回完整类目树 |
| 线上目录 | `nomu_catalog_search` / `nomu_offer_diagnose` / `nomu_offer_edit_preview` | `store:read` | `catalog_search` `per_page <= 20`；`edit_preview` 只读 dry-run |
| 本地草稿 | `nomu_draft_list` / `nomu_draft_get` | `store:read` | `draft_list` `limit <= 30`，剥离二进制图片 |
| 任务与 ASN | `nomu_task_status` / `nomu_asn_overview` | `store:read`（ASN 支持 `store:read` 或 `store:asn`，需 `fbn_asn` 权益） | `limit <= 30` |

### 跨店铺写入（`L1`–`L3`，跨用户需目标端开启 `nomu_allow_group_agent_write`）

| 工具 | Scope | 风险 | 防护机制 |
| --- | --- | --- | --- |
| `nomu_asset_upload_ticket` | `store:write` | `L1` | 服务端签发，无 `target_device_id`；凭证 5 分钟有效 |
| `nomu_draft_patch` | `store:write` | `L1` | `expected_revision` 乐观锁；图片仅接受 `https://` URL |
| `nomu_offer_update` | `store:write` | `L2` | `assertStoreWriteSafe` + `dry_run` + `idempotency_key`（10 分钟内存去重） |
| `nomu_offer_toggle_plp` | `store:write` | `L2` | 单批 1–20 个 Offer |
| `nomu_task_action` | `store:write` | `L2` | 必填 `task_id`、`kind`（`publish` / `duplicate`）、`action`（`retry` / `cancel`） |
| `nomu_duplicate_enqueue` | `store:write` | `L2` | `assertStoreWriteSafe`；可选 `sync_to` 将复制快照转发至同组另一节点 |
| `nomu_publish_enqueue` | `store:publish` | `L3` | `assertStoreWriteSafe`；支持 `partner_code` / `country` 双重护栏；需已配置对应店铺的 `publication` |
| `nomu_asn_manage` | `store:asn`（需 `fbn_asn` 权益） | `L3` | `assertStoreWriteSafe`；支持 `partner_code` / `country` 护栏 |

> `country` 仅支持 `sa` / `ae`（以目标扩展校验为准）。`assertStoreWriteSafe` 校验失败会阻断写入。相关只读 Resource：`nomu://store/active`、`nomu://nodes/group`、`nomu://tasks/recent`。

## 标准操作流程（SOP）

### SOP 1：跨店铺只读巡检 / 对比

1. 调用 `nomu_list_nodes(include_offline=false)` 获取在线节点列表与设备 ID。
2. 对每个目标设备调用 `nomu_store_status(target_device_id=...)`，建立 `device_id -> (partnerCode, country, loggedIn, matched)` 映射。
3. 跳过未登录或店铺不匹配的节点并在结果中标注。
4. 按需对已核对节点并行调用 `nomu_sales_report`、`nomu_store_reputation`、`nomu_catalog_search`、`nomu_offer_diagnose`、`nomu_task_status` 或 `nomu_asn_overview`。
5. 汇总时每条记录明确标注来源 `device_id`、`partnerCode` 与 `country`，避免混淆同品牌不同站点数据。

### SOP 2：云采集池认领 → 编辑草稿 → 上架

1. 在任一可用节点调用 `nomu_cloud_pool_list(target_device_id=..., refresh=true)` 查看待认领快照，记录 `id`（`snapshot_id`）。
2. 调用 `nomu_store_status(target_device_id=TARGET_ID)` 确认目标店铺已配置且一致。
3. 经用户确认后调用 `nomu_cloud_pool_claim(target_device_id=TARGET_ID, snapshot_id=..., save_as_draft=true)`。
   - 若返回 `claimed: false`（`already_claimed_or_missing`），说明已被同组其他节点认领，停止对该快照的后续步骤。
   - 认领成功会从云池独占移除，并自动在目标节点生成新 `partner_sku`。
4. 调用 `nomu_draft_get(target_device_id=TARGET_ID, product_id=...)` 获取当前 `revision` 与 `publications`。
5. 如需补图（本地文件）：
   1. 调用 `nomu_asset_upload_ticket` 获取短时上传凭证。
   2. 以 `multipart/form-data`（字段 `file`，头 `X-Upload-Ticket`）POST 至 `https://api.kanocifer.chat/v3/mcp/assets`。
   3. 取回 `https://` URL 写入 `product_patch.images`。
6. 调用 `nomu_taxonomy_and_brand` 确认类目（先 `search_categories` / `list_categories`，再用 `get_taxonomy` 取完整对象）。
7. 调用 `nomu_draft_patch(target_device_id=TARGET_ID, product_id=..., expected_revision=..., product_patch=..., publication_patch=...)` 补齐目标店铺价格、类目等发布配置。
8. 经用户明确确认后，调用 `nomu_publish_enqueue(target_device_id=TARGET_ID, product_id=..., partner_code=VERIFIED_PARTNER, country=VERIFIED_COUNTRY)`。
9. 使用 `nomu_task_status(target_device_id=TARGET_ID, kind="publish", task_id=...)` 跟踪步骤结果。

### SOP 3：跨节点传递商品数据

按数据来源二选一：

- **传递已有本地草稿**（源节点 -> 目标节点）：
  1. 用 `nomu_draft_get(target_device_id=SOURCE_ID, ...)` 确认草稿存在且非 `archived`。
  2. 确认目标设备 `DEST_ID` 在 `nomu_list_nodes` 在线列表中。
  3. 经用户确认后调用 `nomu_draft_deliver(target_device_id=SOURCE_ID, product_id=..., sync_to=DEST_ID)`。
  4. 检查返回的 `failedImages` 与 `withoutPrice`；若 `failedImages > 0`，提示目标端补图后再上架。
- **从源店铺线上 Offer 复制并转发到目标设备**：
  1. 用 `nomu_store_status(target_device_id=SOURCE_ID)` 确认源店铺登录一致。
  2. 经用户确认后调用 `nomu_duplicate_enqueue(target_device_id=SOURCE_ID, source_psku=..., target_partner_sku=..., sync_to=DEST_ID)`（按需带 `barcode`、`brand`、`category`）。
  3. 用 `nomu_task_status(target_device_id=SOURCE_ID, kind="duplicate", task_id=...)` 轮询完成状态。

### SOP 4：跨店铺线上 Offer 修改与 ASN 调度

- **Offer 字段 / 价格 / 条码修改**（若仅更换线上商品图片，优先使用 `noon-offer-images` 技能）：
  1. `nomu_store_status(target_device_id=TARGET_ID)` 核验登录与店铺一致。
  2. `nomu_offer_edit_preview(target_device_id=TARGET_ID, offer_code=..., patch=...)` 检查 dry-run save plan diff。
  3. 经用户确认后调用 `nomu_offer_update(target_device_id=TARGET_ID, offer_code=..., patch=..., idempotency_key="<unique-key>")`；不确定时先设 `dry_run: true`。
- **PLP 批量启停**：
  1. 先用 `nomu_catalog_search` 或 `nomu_offer_diagnose` 确认待操作 `offer_code` 清单。
  2. 经用户确认后每批不超过 20 项调用 `nomu_offer_toggle_plp(target_device_id=TARGET_ID, items=[...])`。
- **FBN ASN 抢槽**：
  1. 先调用 `nomu_asn_overview(target_device_id=TARGET_ID, view="summary" | "shipments" | "warehouses" | "preview")`。
  2. 经用户确认目标仓库、日期与时间窗后，调用 `nomu_asn_manage`，显式传入 `partner_code` 与 `country` 防止跨店误建任务。

## 常见错误码与排障

| 错误码 / 返回值 | 含义 | 处理方式 |
| --- | --- | --- |
| `cross_user_write_disabled` | 目标浏览器未开启同组远程写开关 | 告知用户在目标扩展本机开启 `nomu_allow_group_agent_write`；不要反复重试 |
| `store_mismatch` | 目标浏览器 Noon 登录账号与激活店铺不一致，或显式 `partner_code`/`country` 不匹配 | 停止写入；调用 `nomu_store_status` 核对 `consistency.reasons`，提醒用户在目标浏览器切回正确账号/店铺 |
| `noon_not_logged_in` | 目标节点 Noon 卖家会话未登录或已过期 | 提醒用户在目标浏览器重新登录 Noon SellerLab |
| `no_active_store` | 目标扩展未配置激活店铺 | 提醒用户在目标扩展配置并激活店铺后再认领/投递 |
| `conflict.archived` | 草稿已归档，无法投递或上架 | 终止操作，或提示用户另行确认其他草稿 |
| `publication_missing` | 目标店铺缺少对应 `publication`（价格/类目等） | 先用 `nomu_draft_patch` 配置该 `partnerCode` + `country` 的 `publication_patch` |
| `claimed: false`（`already_claimed_or_missing`） | 云池快照已被其他节点认领或不存在 | 重新调用 `nomu_cloud_pool_list(refresh=true)` 更新列表 |
| `payload_too_large` | 响应超过扩展端 200 KB 上限 | 缩小 `limit` / `per_page` 或改用单条查询工具 |

## 能力边界

- 服务端 OAuth grant 是否允许跨用户 `target_device_id` 读取由服务端校验；若被拒，提示用户检查 OAuth 授权 scope（如 `group:read`、`group:write`、`store:publish`、`store:asn`）。
- 本技能不绕过目标浏览器的 `nomu_allow_group_agent_write`、`assertStoreWriteSafe` 或账号/店铺一致性检查。
