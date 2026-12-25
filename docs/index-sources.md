# DSH 插件市场索引源清单（项目记忆）

> 这份清单是本仓库对 DeepSeek Harness（DSH）插件市场/索引源的**常驻记忆**。每次发布新版本都要按本文「发版时的动作」逐一处理，再用 `node scripts/check-indexes.mjs` 复核；复核结果与新增源都更新回本文。
>
> 前提：DSH 官方不内置默认索引源；「插件 → 发现 → 添加索引源」读的是 format 1 JSON。本仓库 GitHub 已带 `dsh-plugin` topic，多个自动抓取源依赖它。

## 一、一次提交、多处分发（核心上游）

`awesome-dsh-plugin/awesome-dsh-plugin` 的 `data/plugins/Congxiang1994__dsh-qa-mode.yml` 是 most 下游目录的数据源（PR #18920 已合并）。**改这一条 YAML 的 PR，等于同时更新下面所有镜像与由其生成的市场**：

| 索引 / 市场 | 地址 | 场景 | 机制 |
|---|---|---|---|
| awesome-dsh-plugin 官网 | `https://awesome-dsh-plugin.com/index.json`（检索 feed：`plugins.json`） | 社区精选目录 | 上游 YAML 构建 |
| dshmarket.com | `https://dshmarket.com/index.json` | 应用内可视化市场 `dshmarket` 的目录 | 同步上游 |
| dsh.works | `https://dsh.works/awesome-dsh-plugins/market/index.json` | 第三方聚合市场 | 同步上游 |
| pyre-z/dsh-plugin-catalog | `https://cdn.jsdelivr.net/gh/pyre-z/dsh-plugin-catalog@main/index.json` | jsDelivr 镜像 | 同步上游；jsDelivr 偶发连接重置，校验脚本中标记为 optional |
| dsh-plugin-catalog (npm) | `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json` | npm/CDN 分发（国内 dshmarket 读取） | 上游发 npm 包时重建 |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | 每日镜像（北京时间 02:00） | 同步上游 |

**发版动作**：npm 新版本发布后，上游目录会自动重抓 npm 元数据并重建；只有当条目描述、分类、兼容范围或作者信息需要更新时，才向 `awesome-dsh-plugin` 提 PR 修改 `data/plugins/Congxiang1994__dsh-qa-mode.yml`（只改自己这一条，一个 PR 最多 3 条）。

## 二、需要主动提交/登记的主流源

| 源 | 地址 / 入口 | 场景 | 登记状态 | 发版动作 |
|---|---|---|---|---|
| dsh.so 全量市场 | `https://cdn.dsh.so/market/index.json` | 安装验证 + 安全审计，最主流 | 自动从 npm / GitHub topic 重建 | 等待重建并复核；无外部提交 API（`www.dsh.so/api/submit` 只收内部 schema） |
| dsh.so 精选榜单 | `https://cdn.dsh.so/market/top-rank.json` | 六榜各前 200 | 自动 | 复核即可，未进榜不代表失败 |
| dsh.so 检索 feed | `https://cdn.dsh.so/plugins-index.json` | 全站检索数据（非 format 1） | 自动 | 复核 `install` 里的版本号 |
| dshopen（开放插件市场） | `https://dshopen.org/index.json`；[polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | 中文社区市场，国内访问友好 | #804 已收录，自动跟随 npm | 复核版本；若长期不跟随，去 #804 评论催更新 |
| dshfind | `https://api.dshfind.com/market/dsh-index.json`；[hikariming/dshfind#96](https://github.com/hikariming/dshfind/pull/96) | 每日同步 `dsh-plugin` topic | PR #96 已把仓库加入 `MANUAL_REPOS` | 复核版本；topic 必须保留 |
| xivie-a/dsh-market | `https://xivie-a.github.io/dsh-market/index.json`；[xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) | 人工审核，每 6 小时重建 | issue #1 仍 open，待审核 | **每次发版在 #1 评论新版本号与变更**，推动人工复核 |

## 三、其它场景索引源（自动抓取 / 镜像）

| 源 | 地址 | 场景 | 机制 / 状态 |
|---|---|---|---|
| dpharness 严选 | `https://dpharness.com/market/index.json` | 严选目录、Desktop 来源面板 | 自动跟随上游；已收录 2.1.0，复核即可 |
| Sher-ryKarl/dsh-market-index | `https://gcore.jsdelivr.net/gh/Sher-ryKarl/dsh-market-index@main/market-index.json` | 抓 npm `dsh-plugin` 关键词按流行度排序 | 自动；须用 jsDelivr 直连（DSH 拒绝重定向） |
| 1024 Store / dsh 社区商店 | GitHub topic `dsh-plugin` 自动抓取 | 通用社区商店 | 已满足 topic，无需逐版提交 |
| gougou1993 个人索引 | `https://gougou1993.github.io/gougou1993-dsh-plugin-index-repo/index.json` | 个人精选（8 条） | 手工维护，未收录 |
| tacyzo/dsh-plugins | `https://raw.githubusercontent.com/tacyzo/dsh-plugins/main/index.json` | `dsh-market-seed` 预置的自建索引示例 | 手工维护，未收录 |
| 18620015382/dsh-plugin-index | `https://cdn.jsdelivr.net/gh/18620015382/dsh-plugin-index@main/index.json` | 11 个实测插件 | 手工维护，未收录 |

## 四、已停更 / 不建议投入的源

- `realoiyo/dsh-plugin-market`（`https://realoiyo.github.io/dsh-plugin-market/index.json`）：2026-11-06 起停止维护，内容冻结。
- `aaamechanic/dsh-plugin-market`：2026-10-31 后未再重建，且构建口径过滤新版 DSH 插件。
- `@chengze/dsh-plugins-market`：作者自家的插件 monorepo 索引，不是公共社区目录。
- `CHYMZXS/dsh-plugin-index`（`https://chymzxs.github.io/dsh-plugin-index/index.json`）：探测时返回 404，发布产物不可达，待维护者恢复后再加入复核。

## 五、发版时的动作（每次新版本）

1. `./scripts/release.sh <bump>`：校验、 bump、commit/tag/push、`npm publish`、registry / npmmirror 核对。
2. 主动提交/推动人工源：在 [xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) 评论新版本号；若条目描述或兼容范围变化，向 `awesome-dsh-plugin` 提 PR 更新 `data/plugins/Congxiang1994__dsh-qa-mode.yml`。
3. 跑 `node scripts/check-indexes.mjs`（脚本覆盖全部 17 个活跃源，其中 pyre-z 为 optional），记录每个源的 `listed@<版本>` / `outdated@<版本>` / `absent` / `unreachable`。自动重建源在发布后几分钟内滞后属正常，按各自周期（6 小时 / 每日 / 部署触发）复核。
4. 若有源长期（超过其重建周期）不跟随，向对应仓库提 issue/PR 催更新，并把新入口补进本文与 `scripts/check-indexes.mjs`。
5. 按 [发布方式](release.md#发完版还要同步本机) 把本机 profile 更新到该精确版本。

> 汇报口径：npm `dist-tags.latest` 是发布是否成功的唯一判据；索引滞后不算发布失败，但必须如实列出每个源的状态。
