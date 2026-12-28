# DSH 插件市场索引源清单（项目记忆）

> 这份清单是本仓库对 DeepSeek Harness（DSH）插件市场/索引源的**常驻记忆**。每次发布新版本都要按本文「发版时的动作」处理，再用 `node scripts/check-indexes.mjs` 复核；复核结果与新增源都更新回本文。
>
> 前提：DSH 官方不内置默认索引源；「插件 → 发现 → 添加索引源」读的是 format 1 JSON。本仓库 GitHub 已带 `dsh-plugin` topic，多个自动抓取源依赖它。
>
> **2026-12-28 全量核查（npm latest = 2.3.0）**：逐一对照了 17 个活跃源的索引 JSON 和各源的构建脚本/模板。下面逐条写明「为什么没收录」——**只有 dsh.so 和 xivie-a 属于我们提交方式的问题，已经改正并在当日重新提交**；KUN-NNN、Sher-ryKarl 和三个个人索引不是提交问题。

## 一、一次提交、多处分发（核心上游）

`awesome-dsh-plugin/awesome-dsh-plugin` 的 `data/plugins/Congxiang1994__dsh-qa-mode.yml` 是多数下游目录的数据源（PR #18920 已合并）。**改这一条 YAML 的 PR，等于同时更新下面所有镜像与由其生成的市场**：

| 索引 / 市场 | 地址 | 场景 | 机制 |
|---|---|---|---|
| awesome-dsh-plugin 官网 | `https://awesome-dsh-plugin.com/index.json`（检索 feed：`plugins.json`） | 社区精选目录 | 上游 YAML 构建；自动重抓 npm 元数据重建 |
| dshmarket.com | `https://dshmarket.com/index.json` | 应用内可视化市场 `dshmarket` 的目录 | 同步上游 |
| dsh.works | `https://dsh.works/awesome-dsh-plugins/market/index.json` | 第三方聚合市场 | 同步上游；探测偶发超时，不代表未收录 |
| pyre-z/dsh-plugin-catalog | `https://cdn.jsdelivr.net/gh/pyre-z/dsh-plugin-catalog@main/index.json` | jsDelivr 镜像 | 同步上游；jsDelivr 偶发连接重置，校验脚本中标记为 optional |
| dsh-plugin-catalog (npm) | `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json` | npm/CDN 分发（国内 dshmarket 读取） | 上游发 npm 包时重建 |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | 每日镜像（北京时间 02:00） | 同步上游，但**自带 DSH 版本过滤**，见第三节 |

**发版动作**：npm 新版本发布后，上游目录自动重抓 npm 元数据并重建；**不要在每个版本下到已合并的 PR 里刷评论**。只有当条目描述、分类、兼容范围或作者信息需要更新时，才向 `awesome-dsh-plugin` 提 PR 修改 `data/plugins/Congxiang1994__dsh-qa-mode.yml`（只改自己这一条，一个 PR 最多 3 条）。

## 二、需要主动提交/登记的源（含 2026-12-28 核查结论）

| 源 | 地址 / 入口 | 场景 | 机制与现状 | 发版动作 |
|---|---|---|---|---|
| dsh.so 全量市场 | `https://cdn.dsh.so/market/index.json`；[Submit a Plugin](https://www.dsh.so/submit/)；公开投稿仓库 [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions) | 安装验证 + 安全审计，最主流 | dsh.so 注册表里**有**我们的记录（旧 id `dsh-qa-mode-congxiang1994`，L4 安装通过，安全 low，数据截至 12-21 / 2.1.0），但 `market/index.json`（要求 install-verified + risk-low 的 format 1 子集）**没有**我们。**我们这边的错误**：12-25 起 `submit-indexes.mjs` 手拼 entry 直接 `POST https://www.dsh.so/api/submit`，绕过了官方 `Submit a Plugin` 页的校验器（官方当前生成的 id 是 `congxiang1994-dsh-qa-mode`，entry 的 `author.github`、`verifiedVersions` 对象数组、`scan/formatPass/headCommitSha` 等字段我们的旧 payload 都不符合）；接口虽回 `ok:true` 并给了投稿记录 id，但 `registry.updatedAt` 仍停在 12-21，market index 里也始终没有条目。无法确认旧记录是否曾被收录过，但可以确定直连 POST 不是官方有效路径 | **只能走官方渠道**：每次发版跑 `npm run submit-dshso`（无头 Chrome 驱动 https://www.dsh.so/submit/，让页面自身完成格式校验 + 安全扫描后点 `Submit to dsh.so`，entry id 由页面生成）；失败或需人工时按页面步骤手动提交，也可在 dsh-plugin-submissions 用插件投稿模板开 Issue。**禁止**直接 POST `/api/submit`。2026-12-28 已用官方页面对 2.3.0 重新提交成功（格式 Pass、安全 0 发现、`✓ Submitted`），等待服务端复检/重建；topic `dsh-plugin` 保留，自动流水线每 2 小时扫一次 |
| dsh.so 精选榜单 | `https://cdn.dsh.so/market/top-rank.json` | 六榜各前 200 | 自动；我们只有 2 stars / 小体量下载，**未进榜是正常结果**，不是提交失败 | 复核即可，未进榜不代表失败 |
| dsh.so 检索 feed | `https://cdn.dsh.so/plugins-index.json` | 全站检索数据（非 format 1） | **已收录**（id `dsh-qa-mode-congxiang1994`，verification L4，security audited/low），但 `install` 里的版本是 `dsh-qa-mode@2.1.0`——这是 dsh.so 自己最后做安装验证的版本，不是 npm latest；属于它验证流水线滞后，不是 npm 没同步 | 复核 `install` 里的版本号；不要手改其数据 |
| dshopen（开放插件市场） | `https://dshopen.org/index.json`；[polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | 中文社区市场，国内访问友好 | **人工逐版复核**，不是自动跟随 npm。维护者 12-25 已复核收录 2.2.4；2.3.0 的评论已由本脚本发到 #804，等待复核 | 每次发版在已收录的 #804 回复新版本号；这是目前验证有效的人工提交入口 |
| dshfind | `https://api.dshfind.com/market/dsh-index.json` | 每日同步 `dsh-plugin` topic | **自动**：topic 扫到了，索引已列出 2.2.4；[hikariming/dshfind#96](https://github.com/hikariming/dshfind/pull/96) 从未合并也不需要，2026-12-28 已评论说明并关闭 | 只保留 topic `dsh-plugin`，不发逐版评论、不再提 PR |
| xivie-a/dsh-market | `https://xivie-a.github.io/dsh-market/index.json`；[xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) | 人工审核，每 6 小时重建 | **人工审核，且只刷 Issue 没有用**：#1 自 11-26 只有我们自己的 6 条评论，维护者从未回复，仓库 11-13 后没再推代码。其 `PULL_REQUEST_TEMPLATE.md` / `review-policy.md` 的正确流程是向 `plugins.txt` 加一行 + `overrides.json` 补标题/分类 + `docs/review-log.md` 记一条，提 PR。**2026-12-28 已按此提 [PR #3](https://github.com/xivie-a/dsh-market/pull/3)** 并在 #1 留言 | 等待 PR #3 人工审核；合并后每 6 小时自动从 npm 重建。不再每版在 #1 评论催更（维护者不处理 Issue） |

## 三、其它场景索引源（自动抓取 / 镜像 / 个人精选）

| 源 | 地址 | 场景 | 机制 / 2026-12-28 状态与根因 |
|---|---|---|---|
| dpharness 严选 | `https://dpharness.com/market/index.json` | 严选目录、Desktop 来源面板 | 同步上游；目前显示 2.1.0，属于它自己的重建/跟随滞后，不是提交入口问题；复核即可 |
| Sher-ryKarl/dsh-market-index | `https://gcore.jsdelivr.net/gh/Sher-ryKarl/dsh-market-index@main/market-index.json` | 抓 npm `dsh-plugin` 关键词按流行度排序 | **自动且只取前 120 名**（`build_index.py` 的 `MAX = 120`，按 npm search `score.final` 倒序截断）。我们不在前 120，所以 absent 是按设计截断，**没有提交入口**，不是我们漏交。须用 jsDelivr 直连（DSH 拒绝重定向）；脚本标记为 optional |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | 上游的每日镜像 | 它的 `build.mjs`（第 15 行）默认 `DSH_VERSIONS = 0.2.1-rc.5,0.2.2-rc.1,0.2.2-rc.3`，`compatible()` 用 `semver.satisfies(dshVersion, range)` 逐版本过滤，`versions.length === 0` 时把整个插件丢掉。我们所有版本的 `engines.dsh` 都是 `>=0.3.0-rc.4`，对 0.2.x 三个版本全是 false，于是被整条过滤——**不是我们的提交问题**。**2026-12-28 已提 [KUN-NNN#1](https://github.com/KUN-NNN/dsh-plugin-market-index/issues/1)** 说明根因并建议把 `DSH_VERSIONS` 加入当前 DSH 版本（0.3.0-rc.4 / 0.4.0-rc.1）；修复前脚本标记为 optional |
| 1024 Store / dsh 社区商店 | GitHub topic `dsh-plugin` 自动抓取 | 通用社区商店 | 已满足 topic，无需逐版提交 |
| gougou1993 个人索引 | `https://gougou1993.github.io/gougou1993-dsh-plugin-index-repo/index.json` | 个人精选（8 条） | 个人手工维护，不对外征集；**不是提交问题**，optional |
| tacyzo/dsh-plugins | `https://raw.githubusercontent.com/tacyzo/dsh-plugins/main/index.json` | `dsh-market-seed` 预置的自建索引示例 | README 写明「里面的插件都是我自己的定制版本」，他人的收录 Issue 无人处理；**不对外收录**，optional |
| 18620015382/dsh-plugin-index | `https://cdn.jsdelivr.net/gh/18620015382/dsh-plugin-index@main/index.json` | 11 个经作者实测的插件 | 作者个人精选、无投稿入口，仓库 11-12 后未更新；**不是提交问题**，optional |

## 四、已停更 / 不建议投入的源

- `realoiyo/dsh-plugin-market`（`https://realoiyo.github.io/dsh-plugin-market/index.json`）：2026-11-06 起停止维护，内容冻结。
- `aaamechanic/dsh-plugin-market`：2026-10-31 后未再重建，且构建口径过滤新版 DSH 插件。
- `@chengze/dsh-plugins-market`：作者自家的插件 monorepo 索引，不是公共社区目录。
- `CHYMZXS/dsh-plugin-index`（`https://chymzxs.github.io/dsh-plugin-index/index.json`）：探测时返回 404，发布产物不可达，待维护者恢复后再加入复核。

## 五、发版时的动作（每次新版本）

**核心规矩：只走各源官方认可、且实际有效的提交方式；有公开提交入口的源要主动提交，没有入口或按设计过滤的源不要假装提交、也不要刷评论。** 提交即返回，不阻塞等待各源重建（异步）。

`npm run submit-indexes`（`scripts/submit-indexes.mjs`）只做下面两个真实有效的频道，其余只打印提醒；dsh.so 另由官方页面驱动脚本提交：

| 频道 | 动作 |
|---|---|
| npmmirror | `PUT /-/package/dsh-qa-mode/syncs` 请求镜像同步 |
| [polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | 在原 Issue 回复新版本（维护约定：关闭的 Issue 也可回复，人工逐版复核） |
| `npm run submit-dshso`（`scripts/submit-dshso.mjs`） | 无头 Chrome 打开官方 https://www.dsh.so/submit/ → 粘贴 `dsh-qa-mode` → 等页面校验器通过（schema valid + format Pass + security Pass）→ 点 `Submit to dsh.so`；**不直连 `/api/submit`**；`--check`/`--dry-run` 只校验不提交 |

**不再由脚本提交的源（重要）**：

- **dsh.so**：不直接 POST `/api/submit`。每次发版由 `npm run submit-dshso` 走官方 Submit 页面（release.sh 已接入为非阻塞步骤）；脚本失败或需要人工时，打开 https://www.dsh.so/submit/ 粘贴 `dsh-qa-mode`，等官方校验器跑完（格式校验 Pass + 安全扫描 0 发现），再点 `Submit to dsh.so`；也可在 [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions) 按插件投稿模板开 Issue。自动流水线每 2 小时扫描 topic `dsh-plugin`。
- **xivie-a/dsh-market**：人工审核；提 PR（`plugins.txt` + `overrides.json` + `docs/review-log.md`），已提 PR #3，等待审核；合并后自动重建。
- **dshfind**：保留 topic `dsh-plugin`，每日自动同步；旧 PR #96 已关闭，不逐版评论。
- **awesome-dsh-plugin**：上游自动重建；只有条目字段变化才提 PR 改自己的 YAML，不在合并的 PR 下逐版催更。
- **KUN-NNN**：镜像自身的 0.2.x 版本过滤导致 absent，已提 Issue #1 等维护者修；不应作为我们的提交动作。
- **Sher-ryKarl / 三个个人索引**：按设计不下发/不对外征集，没有可用的提交入口，不投入。

发版步骤：

1. `./scripts/release.sh <bump>`：校验、bump、commit/tag/push、`npm publish`、registry 短探针、npmmirror sync、`npm run submit-indexes`（真实频道，非阻塞）。
2. dsh.so：`release.sh` 已自动调用 `npm run submit-dshso`（官方 Submit 页面：`Run checks` → `Submit to dsh.so`，失败非阻塞）；若失败则按页面人工重试，结果记回本文件。若条目描述或兼容范围变化，向 `awesome-dsh-plugin` 提 PR 更新 `data/plugins/Congxiang1994__dsh-qa-mode.yml`。
3. 索引源重建窗口过后按需跑 `npm run indexes`（覆盖全部 17 个活跃源；optional 的记 `[optional]`，不参与失败判定），记录每个源的 `listed@<版本>` / `outdated@<版本>` / `absent` / `unreachable`，并按上面的根因表区分「重建滞后」「按设计过滤」「人工待审」。
4. 按 [发布方式](release.md#发完版还要同步本机) 把本机 profile 更新到该精确版本。

> 汇报口径：npm `dist-tags.latest` 是发布是否成功的唯一判据；索引滞后不算发布失败，但必须如实列出每个源的状态，并说明是「待重建」「待人工审核」「按设计过滤」还是「提交方式错误」。

### 2026-12-28 复核结果速查（npm latest = 2.3.0）

| 源 | 结果 | 归类 |
|---|---|---|
| awesome / dshmarket / pyre-z / catalog npm / dshopen / dshfind | `outdated@2.2.4` | 上游/每日重建与人工复核滞后，非提交问题 |
| dpharness / dsh.so 检索 feed | `outdated@2.1.0`（feed 是最后安装验证版本） | 对方验证/重建周期滞后 |
| dsh.works | `unreachable`（超时） | 探测超时，待重试；非提交判定 |
| dsh.so 全量市场 / top-rank | `absent` | 全量市场：旧脚本直连提交不合官方 schema，已改官方页面重提 2.3.0（待审核/重建）；top-rank：未进榜属正常 |
| xivie-a | `absent` | 人工审核停滞；已按仓库 PR 流程提 PR #3 |
| KUN-NNN | `absent` | 镜像 0.2.x 版本过滤；已提 Issue #1 |
| Sher-ryKarl | `absent` | 流行度前 120 截断，无提交入口 |
| gougou1993 / tacyzo / 18620015382 | `absent` | 个人/实测精选，不对外收录，optional |
