# nomu-skills

Nomu CloudMCP 配套 Agent Skills 仓库。

## 技能目录规范

每个技能位于 `skills/<skill-name>/`，遵循 Agent Skills 规范：

- 目录名与 frontmatter `name` 一致：小写字母、数字与短横线（kebab-case），不超过 64 字符。
- 必需文件：`SKILL.md`，顶部包含 YAML frontmatter：

```yaml
---
name: <skill-name>
description: <清晰说明技能做什么、何时触发，以及依赖的 Nomu CloudMCP 能力>
---
```

- 渐进式披露：`SKILL.md` 保持精炼（建议不超过 500 行），详细字段映射、错误码、枚举表放到 `references/` 下按需读取。
- 写操作保护：涉及修改线上 Offer、发布商品、取消/重试任务、操作 ASN、跨设备派发或认领云端池的技能，必须在执行写操作前明确预览差异或要求用户确认。
- 面向卖家表达：frontmatter `description`、`README.md` 以及面向用户的预览、确认、结果汇报和错误提示，一律使用通俗的电商业务语言，不暴露工具名、内部字段、风险分级代码、OAuth scope、接口路径或原始错误码。

## Nomu CloudMCP 工具与权限索引

工具名称与权限定义与 `Server-Go/internal/service/mcpserver/tools.go` 保持同步：

| 领域 | 工具 | 所需 Scope | 写操作 |
| --- | --- | --- | --- |
| 节点与店铺 | `nomu_list_nodes` | `store:read` | 否 |
| 节点与店铺 | `nomu_store_status` | `store:read` | 否 |
| 节点与店铺 | `nomu_sales_report` | `store:read` | 否 |
| 节点与店铺 | `nomu_store_reputation` | `store:read` | 否 |
| 财务与经营分析 | `nomu_finance_soa` | `store:read` | 否 |
| 财务与经营分析 | `nomu_finance_transactions` | `store:read` | 否 |
| 财务与经营分析 | `nomu_sales_orders` | `store:read` | 否 |
| 财务与经营分析 | `nomu_compliance_violations` | `store:read` | 否 |
| 财务与经营分析 | `nomu_returns_analysis` | `store:read` | 否 |
| 财务与经营分析 | `nomu_store_reviews` | `store:read` | 否 |
| 商品目录与 Offer | `nomu_catalog_search` | `store:read` | 否 |
| 商品目录与 Offer | `nomu_offer_diagnose` | `store:read` | 否 |
| 商品目录与 Offer | `nomu_offer_edit_preview` | `store:read` | 否 |
| 商品目录与 Offer | `nomu_offer_update` | `store:write` | 是 |
| 商品目录与 Offer | `nomu_offer_toggle_plp` | `store:write` | 是 |
| 采集草稿与素材 | `nomu_draft_list` | `store:read` | 否 |
| 采集草稿与素材 | `nomu_draft_get` | `store:read` | 否 |
| 采集草稿与素材 | `nomu_draft_patch` | `store:write` | 是 |
| 采集草稿与素材 | `nomu_taxonomy_and_brand` | `store:read` | 否 |
| 采集草稿与素材 | `nomu_asset_upload_ticket` | `store:write` | 否（本地签发） |
| 任务与上架 | `nomu_task_status` | `store:read` | 否 |
| 任务与上架 | `nomu_task_action` | `store:write` | 是 |
| 任务与上架 | `nomu_publish_enqueue` | `store:publish` | 是 |
| 任务与上架 | `nomu_duplicate_enqueue` | `store:write` | 是 |
| FBN ASN | `nomu_asn_overview` | `store:read` 或 `store:asn`（需 `fbn_asn` 权益） | 否 |
| FBN ASN | `nomu_asn_create_preview` | `store:read` 或 `store:asn`（需 `fbn_asn` 权益） | 否 |
| FBN ASN | `nomu_asn_create` | `store:asn`（需 `fbn_asn` 权益） | 是 |
| FBN ASN | `nomu_asn_manage` | `store:asn`（需 `fbn_asn` 权益） | 是 |
| 同步组与云端池 | `nomu_draft_deliver` | `group:write` | 是 |
| 同步组与云端池 | `nomu_cloud_pool_list` | `group:read` | 否 |
| 同步组与云端池 | `nomu_cloud_pool_claim` | `group:write` | 是 |

### Resources

- `nomu://store/active`：当前在线节点绑定的 Noon 店铺与登录状态（`store:read`）
- `nomu://nodes/group`：当前授权可见的同步节点列表（`store:read`；含 `group:read` 时返回全组）
- `nomu://tasks/recent`：近期商品发布任务（`store:read`）

## 关联仓库

- Chrome 扩展：`/Users/liudetao/Code/NoonToolv1`
- 后端与 CloudMCP 服务：`/Users/liudetao/Code/Server-Go`
- 文档站：`/Users/liudetao/Code/NomuDocs`
