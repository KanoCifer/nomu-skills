---
name: nomu-cross-store
description: 在多店铺、多台电脑之间查看店铺数据、认领团队共享采集商品、把草稿或商品发给其他店铺、修改在售商品、上架、创建或预约 FBN 送仓。当用户需要跨店对比、跨店铺货、认领共享商品、转发草稿或在团队多店铺间协同操作时使用。
---

# Nomu 跨店铺与团队协作

在多台已连接 Nomu 的浏览器之间，安全完成跨店铺查数据、领共享商品、发草稿、复制铺货、改商品信息、上架、创建及预约 FBN 送仓。

## 沟通方式

- 向用户汇报、确认和说明异常时，只使用业务信息：电脑或浏览器名称、店铺名称与站点（如沙特站、阿联酋站）、商品标题或 SKU、具体改动与影响范围。
- 不要向用户暴露内部标识和技术细节：`device_id`、`target_device_id`、`sync_to`、风险分级代码、OAuth scope、`nomu_allow_group_agent_write`、`assertStoreWriteSafe`、`expected_revision`、接口路径或原始错误码，除非用户主动询问。
- 需要用户在界面操作时，直接给出界面入口名称，例如在目标电脑的 Nomu 扩展「CloudMCP」页面打开「允许同组远程写入」开关。

## 安全与确认原则

- **先定位，再核对，后执行**：跨店操作前，先调用 `nomu_list_nodes`（或读取 `nomu://nodes/group`）找到目标浏览器，再带 `target_device_id` 调用 `nomu_store_status` 核对目标店铺（`partnerCode`、`country`）和登录状态。
- **显式指定目标浏览器**：调用浏览器端工具时始终显式传入 `target_device_id`，避免误操作默认浏览器。
- **按影响范围决定是否先确认**：
  - **只读查询**：直接执行。
  - **修改在售商品、转发草稿、复制商品、认领共享商品、上架新商品、操作任务、创建或预约 FBN 送仓**：执行前先用业务语言向用户确认操作对象（哪台电脑上的哪个店铺、涉及哪些商品）和改动内容，经用户明确同意后再执行。
  - **跨成员写操作**：目标电脑必须在 Nomu 扩展本机开启「允许同组远程写入」（内部对应 `nomu_allow_group_agent_write`）。
- **避免盲目重试写操作**：调用 `nomu_offer_update` 时始终传 `idempotency_key`；遇到失败先查原因或用 `nomu_task_status` 核对结果。

## 工具速查（内部参考）

除 `nomu_list_nodes` 和 `nomu_asset_upload_ticket` 外，其余 23 个工具均支持可选参数 `target_device_id`。

### 团队共享与跨浏览器传输

| 工具 | 所需权限 | 写操作 | 关键参数与说明 |
| --- | --- | --- | --- |
| `nomu_cloud_pool_list` | `group:read` | 否 | `refresh`（默认刷新）、`limit`（1 到 30），返回不含图片原文件的商品列表 |
| `nomu_cloud_pool_claim` | `group:write` | 是 | `snapshot_id` 必填；`save_as_draft` 默认 `true`，会先校验目标浏览器已选定店铺，再从共享池独占领走并生成新的 `partner_sku` |
| `nomu_draft_deliver` | `group:write` | 是 | `product_id`、`sync_to` 必填；已归档草稿不可发送；本地图片会自动转换为可传输链接 |

### 跨店铺查询（只读）

| 场景 | 工具 | 所需权限 | 备注 |
| --- | --- | --- | --- |
| 查看在线浏览器 | `nomu_list_nodes` | `store:read` | 含 `group:read` 时返回团队全部浏览器 |
| 核对店铺与登录态 | `nomu_store_status` | `store:read` | `include_profiles: true` 可查看该浏览器可切换的全部店铺 |
| 销量与店铺表现 | `nomu_sales_report` / `nomu_store_reputation` | `store:read` | 支持按 `country` 指定站点；销量支持 `include_sku_counts` |
| 类目、品牌与仓库 | `nomu_taxonomy_and_brand` | `store:read` | 按 `operation` 分步查询，不一次性返回完整类目树 |
| 在售商品查询与预览 | `nomu_catalog_search` / `nomu_offer_diagnose` / `nomu_offer_edit_preview` | `store:read` | `per_page` 上限 20；`edit_preview` 仅预览不保存 |
| 本地商品草稿 | `nomu_draft_list` / `nomu_draft_get` | `store:read` | `limit` 上限 30，列表不含图片原文件 |
| 任务进度与 FBN 送仓 | `nomu_task_status` / `nomu_asn_overview` / `nomu_asn_create_preview` | `store:read`（ASN 支持 `store:read` 或 `store:asn`，需开通 FBN ASN 权益） | `limit` 上限 30；支持查送仓概况、可入仓目录、库容及建单拆单预检 |

### 跨店铺修改与提交（写操作）

| 工具 | 所需权限 | 关键参数与保护 |
| --- | --- | --- |
| `nomu_asset_upload_ticket` | `store:write` | 服务端签发本地图片上传凭证，5 分钟有效，不传 `target_device_id` |
| `nomu_draft_patch` | `store:write` | 支持 `expected_revision` 防并发覆盖；图片传 `https://` 链接 |
| `nomu_offer_update` | `store:write` | 内置店铺一致性校验；支持 `dry_run` 预览与 `idempotency_key` 防重复 |
| `nomu_offer_toggle_plp` | `store:write` | 批量上架或下架在售商品，每批 1 到 20 个 |
| `nomu_task_action` | `store:write` | 必填 `task_id`、`kind`（`publish` / `duplicate`）、`action`（`retry` / `cancel`） |
| `nomu_duplicate_enqueue` | `store:write` | 可选 `sync_to`，把复制的商品直接发往团队其他浏览器 |
| `nomu_publish_enqueue` | `store:publish` | 支持 `partner_code` 与 `country` 双重核对；草稿需已配好目标店铺发布信息 |
| `nomu_asn_create` | `store:asn`（需 FBN ASN 权益） | 支持 `partner_code` 与 `country` 核对；创建前先经 `nomu_asn_create_preview` 预检并确认，支持尺寸补全回写与按路由规则自动拆单 |
| `nomu_asn_manage` | `store:asn`（需 FBN ASN 权益） | 支持 `partner_code` 与 `country` 核对，防跨店误建预约任务 |

> 相关只读资源：`nomu://store/active`、`nomu://nodes/group`、`nomu://tasks/recent`。

## 常用业务流程

### 1. 多店铺查数与对比

1. 调用 `nomu_list_nodes(include_offline=false)` 找到当前在线的浏览器。
2. 逐个调用 `nomu_store_status(target_device_id=...)`，建立每个浏览器对应的店铺名、站点和登录状态。
3. 跳过未登录或店铺不匹配的浏览器，并在汇报中简明提示。
4. 按需求并行调用 `nomu_sales_report`、`nomu_store_reputation`、`nomu_catalog_search`、`nomu_offer_diagnose`、`nomu_task_status` 或 `nomu_asn_overview`。
5. 汇总结果时，每条数据清晰标出店铺名称与站点（必要时附上浏览器名称），方便用户区分不同站点数据。

### 2. 从团队共享池认领商品并上架

1. 调用 `nomu_cloud_pool_list(target_device_id=..., refresh=true)` 查看待认领的共享商品。
2. 调用 `nomu_store_status(target_device_id=TARGET_ID)` 确认目标浏览器的激活店铺和登录状态正常。
3. 向用户确认要认领哪件商品、放到哪个店铺后，调用 `nomu_cloud_pool_claim(target_device_id=TARGET_ID, snapshot_id=..., save_as_draft=true)`。
   - 若返回 `claimed: false`，告知用户该商品已被团队其他人领走，无需继续处理。
4. 调用 `nomu_draft_get(target_device_id=TARGET_ID, product_id=...)` 读取刚生成的草稿和版本信息。
5. 如需补充本地图片：
   1. 调用 `nomu_asset_upload_ticket` 获取临时上传凭证。
   2. 按返回信息上传本地图片至 `https://api.kanocifer.chat/v3/mcp/assets`，拿到 `https://` 链接后写入 `product_patch.images`。
6. 调用 `nomu_taxonomy_and_brand` 查找并确认类目（先用 `search_categories` 或 `list_categories` 查找，再用 `get_taxonomy` 获取完整类目信息）。
7. 调用 `nomu_draft_patch(target_device_id=TARGET_ID, product_id=..., expected_revision=..., product_patch=..., publication_patch=...)` 补全价格、类目、品牌等目标店铺配置。
8. 向用户确认商品标题、售价、目标店铺与站点后，调用 `nomu_publish_enqueue(target_device_id=TARGET_ID, product_id=..., partner_code=VERIFIED_PARTNER, country=VERIFIED_COUNTRY)` 提交上架。
9. 调用 `nomu_task_status(target_device_id=TARGET_ID, kind="publish", task_id=...)` 跟进上架进度并向用户汇报结果。

### 3. 把草稿或商品发给其他店铺

按来源选择对应方式：

- **发送已有草稿**：
  1. 用 `nomu_draft_get(target_device_id=SOURCE_ID, ...)` 确认草稿可用且未归档。
  2. 用 `nomu_list_nodes` 确认接收端浏览器在同组列表中。
  3. 经用户确认后，调用 `nomu_draft_deliver(target_device_id=SOURCE_ID, product_id=..., sync_to=DEST_ID)`。
  4. 检查返回中的 `failedImages` 与 `withoutPrice`；如有图片同步失败或缺少售价，提醒用户在接收端补齐后再上架。
- **从某店铺在售商品复制并转发**：
  1. 用 `nomu_store_status(target_device_id=SOURCE_ID)` 确认源店铺登录状态一致。
  2. 经用户确认后，调用 `nomu_duplicate_enqueue(target_device_id=SOURCE_ID, source_psku=..., target_partner_sku=..., sync_to=DEST_ID)`（按需传入 `barcode`、`brand`、`category`）。
  3. 用 `nomu_task_status(target_device_id=SOURCE_ID, kind="duplicate", task_id=...)` 跟踪完成状态并汇报。

### 4. 跨店铺改商品、创建与预约 FBN 送仓

- **修改商品文字、价格或条码**（仅换图时优先使用 `noon-offer-images`）：
  1. 调用 `nomu_store_status(target_device_id=TARGET_ID)` 核对店铺与登录状态。
  2. 调用 `nomu_offer_edit_preview(target_device_id=TARGET_ID, offer_code=..., patch=...)` 预览改动。
  3. 用业务语言向用户确认改动内容后，调用 `nomu_offer_update(target_device_id=TARGET_ID, offer_code=..., patch=..., idempotency_key="<unique-key>")`。
- **批量上下架（启停在售状态）**：
  1. 先用 `nomu_catalog_search` 或 `nomu_offer_diagnose` 核对商品清单。
  2. 经用户确认后，每批最多 20 个调用 `nomu_offer_toggle_plp(target_device_id=TARGET_ID, items=[...])`。
- **创建 FBN 送仓单（ASN）**（完整建单与尺寸补全流程见 `noon-fbn-asn-create`）：
  1. 调用 `nomu_store_status(target_device_id=TARGET_ID)` 核对店铺；如需检索可入仓商品或库容，调用 `nomu_asn_overview(target_device_id=TARGET_ID, view="catalog" | "storage")`。
  2. 调用 `nomu_asn_create_preview(target_device_id=TARGET_ID, items=[...])` 预检商品、库容、缺失尺寸与自动拆单方案；若有缺失尺寸，请卖家补齐长宽高（cm）和重量（kg）后再次预检。
  3. 向用户确认店铺、商品数量、补齐尺寸、拆单方案及是否封单后，调用 `nomu_asn_create` 并显式传入 `target_device_id`、`partner_code` 与 `country`。
- **预约 FBN 送仓时段**：
  1. 调用 `nomu_asn_overview(target_device_id=TARGET_ID, view="summary" | "asn_list" | "shipments" | "warehouses" | "preview")` 查看可预约货件、仓库与可选时段。
  2. 向用户确认目标店铺、ASN 单号、仓库、日期和时段偏好后，调用 `nomu_asn_manage` 并显式传入 `target_device_id`、`partner_code` 与 `country`。

## 异常处理

捕获错误后，按右侧建议用通俗中文告知用户，不要原样输出错误码：

| 内部错误码 | 原因 | 如何告知与处理 |
| --- | --- | --- |
| `cross_user_write_disabled` | 目标浏览器未允许团队成员远程修改 | 告知用户在目标电脑的 Nomu 扩展「CloudMCP」页面打开「允许同组远程写入」开关后再试，不要反复重试 |
| `store_mismatch` | 目标浏览器登录的 Noon 店铺与所选店铺不一致 | 停止操作，告知用户目标浏览器当前登录的店铺不匹配，请切回对应店铺后再试 |
| `noon_not_logged_in` | 目标浏览器未登录 Noon 或登录已过期 | 提醒用户在目标浏览器重新登录 Noon 卖家后台 |
| `no_active_store` | 目标扩展尚未选定激活店铺 | 提醒用户先在目标扩展中配置并选定一个店铺 |
| `conflict.archived` | 该草稿已归档 | 告知用户该草稿已归档无法发送或上架，请换一条草稿或先恢复 |
| `publication_missing` | 缺少目标店铺的售价、类目等发布配置 | 先帮用户补齐目标店铺的价格和类目信息，再提交上架 |
| `claimed: false`（`already_claimed_or_missing`） | 共享商品已被其他人认领或已移除 | 刷新共享列表并告知用户该商品已被认领 |
| `payload_too_large` | 单次返回数据过大 | 内部减小 `limit` 或 `per_page` 分批查询，无需向用户报错 |
| 权限不足（`forbidden`） | 当前连接未勾选相应权限或未开通 FBN 权益 | 告知用户当前连接缺少对应操作权限，需重新授权时勾选对应权限（如团队协作、上架或 FBN 送仓权限） |
