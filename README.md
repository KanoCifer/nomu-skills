# nomu-skills

Nomu CloudMCP 配套 Agent Skills 仓库，遵循 [Agent Skills](https://agentskills.io) 规范，用于指导 AI Agent 通过 Nomu CloudMCP 完成 Noon 店铺诊断、草稿编辑、商品上架、FBN ASN 管理与团队协作流程。

## 前置条件

使用本仓库中的技能前，需在客户端配置并授权 Nomu CloudMCP 服务，并保持至少一台安装 Nomu 扩展的浏览器在线。

## 安装

使用 `skills` CLI 安装全部技能或指定技能：

```bash
# 安装全部技能
npx skills add KanoCifer/nomu-skills

# 安装单个技能
npx skills add KanoCifer/nomu-skills --skill <skill-name>
```

也可以将 `skills/<skill-name>` 复制到对应客户端的技能目录（如 `.agents/skills/`、`.claude/skills/`）。

## 目录结构

```text
nomu-skills/
├── skills/
│   └── <skill-name>/
│       ├── SKILL.md        # 必需：技能元数据与执行指令
│       ├── references/     # 可选：按需加载的参考文档
│       └── scripts/        # 可选：辅助脚本
├── AGENTS.md               # 技能编写规范与 CloudMCP 工具参考
├── LICENSE
└── README.md
```

## 技能列表

| 技能 | 说明 | 所需 Scope |
| --- | --- | --- |
| [`nomu-cross-store`](./skills/nomu-cross-store/SKILL.md) | 同步组（Group）内跨店铺、多设备节点安全读写、云端池认领、草稿投递、复制转发、上架与 ASN 调度 | `group:read`, `group:write`, `store:*`（按操作） |
| [`noon-offer-images`](./skills/noon-offer-images/SKILL.md) | 更换、重排或精简 Noon 线上在售商品图片（支持本地图上传与 Noon CDN 自动归一化） | `store:read`, `store:write` |

## License

[MIT](./LICENSE)
