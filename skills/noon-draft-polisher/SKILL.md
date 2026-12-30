---
name: noon-draft-polisher
description: 完善并优化本地商品采集草稿，补齐上架 Noon 所需的全部信息。自动撰写或翻译英文与阿拉伯文标题、描述和卖点，匹配准确的 Noon 类目与品牌，整理或上传本地商品图，并配置售价与 FBP 仓库存。当用户要求完善采集草稿、补齐类目和品牌、生成英文阿拉伯文文案、给草稿换图或设置价格库存时使用。
---

# Noon 采集草稿补全与多语优化

将本地采集的商品草稿补齐为可直接上架 Noon 的状态，确保类目、品牌、双语文案、图片、价格与履约库存均符合平台要求。

## 沟通方式

- 向用户询问缺失信息、展示修改前后对比和汇报结果时，只使用电商业务语言：商品标题、货号（SKU）、英文/阿拉伯文文案、类目名称、品牌名称、图片数量、售价与促销价、仓库与库存。
- 不要向用户提及工具名、内部字段名（如 `product_id`、`expected_revision`、`publication_patch`、`asset:<id>`、`is_approved`、`get_taxonomy`）、上传凭证、接口路径、OAuth 权限或底层错误码，除非用户主动询问。

## 前置条件

- 当前连接具备店铺读取与编辑权限（`store:read`、`store:write`）。
- 仅修改本地草稿数据，不会直接发布到 Noon 线上店铺。

## 执行步骤

### 1. 找到并读取目标草稿

1. 若用户未明确指定商品，调用 `nomu_draft_list`（`status: "draft"`, `search`, `limit: 20`）查出草稿列表，用商品标题、货号与图片数请用户确认要处理哪一款。
2. 调用 `nomu_draft_get`（传 `product_id` 或 `partner_sku`）获取完整草稿与已有店铺配置，内部记下当前 `product.revision`（及已有 `publication.revision`）用于后续写入防覆盖。
3. 调用 `nomu_store_status` 确认目标店铺的站点和履约方式（FBN 或 FBP）。

### 2. 两步匹配准确的 Noon 类目

不要凭空构造类目对象，务必分两步获取完整类目数据：

1. 调用 `nomu_taxonomy_and_brand` 找到最匹配的叶子类目编码 `product_fulltype_code`：
   - 优先使用 `operation: "search_categories"`（传英文关键词 `query`，`limit: 10`）或 `operation: "predict_category"`（传英文商品标题 `query`）；
   - 需要按层级查找时使用 `operation: "list_categories"`（首层不传 `parent_path`，逐级传 `>` 拼接路径）。
2. 选定类目后，必须再调用 `nomu_taxonomy_and_brand`（`operation: "get_taxonomy"`, `category_code: "<product_fulltype_code>"`），并将返回的完整类目对象原样写入 `publication_patch.category`。

### 3. 匹配品牌与履约仓库

1. **品牌**：调用 `nomu_taxonomy_and_brand`（`operation: "search_brands"`, `query: "<品牌名或 generic>"`）：
   - 优先选择已通过审核的品牌（`is_approved: 1`）；无品牌商品选通用品牌 `generic`。
   - 将完整品牌对象写入 `publication_patch.brand`，同时将品牌编码同步写入 `product_patch.brand`。
2. **履约与库存**：
   - **FBP 店铺**：调用 `nomu_taxonomy_and_brand`（`operation: "get_fbp_warehouses"`）获取可用仓库，结合用户意图填入 `warehouse_id` 与库存 `quantity`。
   - **FBN 店铺**：跳过仓库与库存设置（FBN 库存由送仓入库管理）。

### 4. 补全双语文案与整理图片

1. **英文与阿拉伯文文案**（写入 `product_patch.localized`）：
   - 英文 `en`：`title`（必填，简洁准确、避免违规促销词）、`description`（纯文本，不要手写 HTML 标签）、`bullets`（建议不超过 5 条，每条聚焦单一卖点）。
   - 阿拉伯文 `ar`：`title`、`description`、`bullets` 保持自然地道，避免机械直译。
2. **商品图片**（写入 `product_patch.images`，最多 20 张；**不改图时省略该字段**）：
   - 写入 `images` 为整表替换：保留草稿原有本地图片时，必须把 `nomu_draft_get` 返回的 `asset:<id>` 放回数组（`{ "ref": "asset:<id>" }` 或字符串 `"asset:<id>"`），否则原有图片会被移出。
   - **添加本地图片文件**：
     1. 调用 `nomu_asset_upload_ticket`（`max_files: N`，5 分钟内有效）。
     2. 用 `curl -sS -X POST -H 'X-Upload-Ticket: <ticket>' -F 'file=@/abs/path/img.jpg' '<upload_url>'` 上传（单张不超过 8 MB）。
     3. 将返回的 `https://` 链接填入 `product_patch.images`，可用 `is_primary: true` 指定主图。

### 5. 补齐价格并保存草稿

首次为草稿建立店铺上架配置时必须有售价 `price`；若用户未提供售价，先向用户询问，不要自行编造。

调用 `nomu_draft_patch` 写入（带上 `expected_revision`）：

```json
{
  "product_id": "<product_id>",
  "expected_revision": 3,
  "product_patch": {
    "localized": {
      "en": { "title": "...", "description": "...", "bullets": ["..."] },
      "ar": { "title": "...", "description": "...", "bullets": ["..."] }
    },
    "brand": "<brand_code>",
    "images": [
      { "url": "https://api.kanocifer.chat/uploads/mcp/hero.jpg", "is_primary": true },
      { "ref": "asset:<existing_id>" }
    ]
  },
  "publication_patch": {
    "price": 99,
    "brand": { "code": "<brand_code>", "name_en": "...", "is_approved": 1 },
    "category": { "...get_taxonomy 完整对象..." },
    "warranty_type": "no_warranty"
  }
}
```

### 6. 输出上架就绪检查表

保存完成后，用简明清单告知用户该草稿当前的准备情况：英文标题、阿拉伯文标题、商品图数量、已选类目、品牌、售价（及促销价）、FBP 仓库与库存（如适用），并提示缺项或告知可以直接安排上架。

## 异常处理

- 草稿版本冲突：内部重新拉取最新草稿核对内容后再提交；若期间有其他改动，向用户说明并确认是否覆盖。
- 品牌或类目校验不通过：内部重新查询合法品牌或完整类目对象后重试，不向用户抛原始校验报错。
- 缺少激活店铺：提示用户先在 Nomu 中选定要上架的 Noon 店铺后再保存配置。
- 本地图上传失败或超时：告知用户哪张本地图无法读取或上传超时（注意单张不超过 8 MB），建议更换图片后重试。
