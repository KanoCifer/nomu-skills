# nomu-skills

Nomu 配套 AI 技能仓库。安装后，可以直接让 AI 助手帮你给 Noon 在售商品换图、查看多店铺数据、认领团队共享商品、转发草稿、上架商品、创建 FBN 送仓单或预约 FBN 送仓。

## 使用前提

使用前，请在你的 AI 客户端中连接并授权 Nomu CloudMCP，并保持至少一台安装了 Nomu 扩展的浏览器处于在线状态。

## 安装

使用 `skills` CLI 安装全部技能或单个技能：

```bash
# 安装全部技能
npx skills add KanoCifer/nomu-skills

# 安装单个技能
npx skills add KanoCifer/nomu-skills --skill <skill-name>
```

也可以将 `skills/<skill-name>` 复制到对应 AI 客户端的技能目录（如 `.agents/skills/`、`.claude/skills/`）。

## 已有技能

| 技能 | 适用场景 |
| --- | --- |
| [`ask-nomu`](./skills/ask-nomu/SKILL.md) | 新手引导与能力导航：检查电脑与店铺连接状态，用通俗电商语言介绍 Nomu 各项能力与提问示例，并按目标衔接对应操作流程 |
| [`noon-store-briefing`](./skills/noon-store-briefing/SKILL.md) | 店铺日报与健康巡检：只读汇总销量走势、热销商品、账号健康风险、未在售异常商品与失败任务 |
| [`noon-finance-reconcile`](./skills/noon-finance-reconcile/SKILL.md) | 财务对账与订单核算：查看月度结余与费用占比、结算账单与打款周期、单笔订单扣费/税费拆分与销售订单明细 |
| [`noon-returns-reviews`](./skills/noon-returns-reviews/SKILL.md) | 退货归因、评价与合规排查：深挖高可控退货商品原因与买家留言、店铺/商品差评与履约扣分，以及政策违规详情与整改清单 |
| [`noon-draft-polisher`](./skills/noon-draft-polisher/SKILL.md) | 采集草稿补全：生成英文与阿拉伯文文案、匹配 Noon 类目与品牌、上传图片并配置售价与 FBP 库存 |
| [`noon-offer-doctor`](./skills/noon-offer-doctor/SKILL.md) | 在售商品排查与修复：查明下架与审核受阻原因，预览确认后改文案、调价促销、补条码或批量隐藏恢复 |
| [`noon-offer-images`](./skills/noon-offer-images/SKILL.md) | 更换、调整顺序或删减 Noon 在售商品图片，修改前先预览确认再保存 |
| [`noon-publish-ops`](./skills/noon-publish-ops/SKILL.md) | 安全上架与任务排障：核对店铺与草稿信息后提交上架，定位失败环节并协助修复、重试或取消 |
| [`noon-catalog-duplicate`](./skills/noon-catalog-duplicate/SKILL.md) | 合规复制与跟卖：评估源商品风险、按需替换品牌类目与条码，支持本机上架或转发给团队其他电脑 |
| [`noon-fbn-asn-create`](./skills/noon-fbn-asn-create/SKILL.md) | FBN 送仓建单：预检入仓商品与库容、补齐缺失包装尺寸与重量、按路由规则预览自动拆单方案，确认后创建送仓单（草稿或封单） |
| [`noon-fbn-asn-grabber`](./skills/noon-fbn-asn-grabber/SKILL.md) | FBN 送仓抢约：查看可约货件与仓库、演练目标日期仓位，并创建、修改、重试或取消自动抢约任务 |
| [`noon-team-sync`](./skills/noon-team-sync/SKILL.md) | 同步组协同：查看团队在线电脑、定向转发本地草稿，以及浏览并认领共享中转站里的采集商品 |
| [`nomu-cross-store`](./skills/nomu-cross-store/SKILL.md) | 多店铺与团队协作：跨店查数、认领共享采集商品、转发草稿、复制铺货、改商品、上架、创建与预约 FBN 送仓 |
| [`nomu-visual-report`](./skills/nomu-visual-report/SKILL.md) | 可视化 HTML 报告（需 Node.js 20+）：将店铺体检、多店对比、异常商品 Diff、换图预览、FBN 拆单或 AI 自编看板生成单页离线交互 HTML |

## 目录结构

```text
nomu-skills/
├── skills/
│   └── <skill-name>/
│       ├── SKILL.md        # 技能说明与执行指引
│       ├── references/     # 可选：按需读取的补充资料
│       └── scripts/        # 可选：辅助脚本
├── AGENTS.md               # 维护者规范与工具索引
├── LICENSE
└── README.md
```

## License

[MIT](./LICENSE)
