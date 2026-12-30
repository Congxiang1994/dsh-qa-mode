# 开发方式

## 快速开始

```sh
npm install
npm run check     # 声明校验：manifest、patch 行结构、preset 子插件、locale、icon、文档引用与提示词原文
npm test          # 运行时单元测试：location-context.js（12 个用例，不联网、不需要 DSH 运行时）
npm run verify    # 行为校验：读本机最近的问答模式会话，核对工具集、提示词与请求体积
npm run measure   # 数字来源：读真实会话，打印工具数 / schema 字节 / 提示词字符
npm run stats     # 使用量追踪：抓一次下载数并判断数字是真人还是镜像噪声
```

五个命令都非 0 退出失败。

## 四层校验，缺一不可

**`npm run check`（`scripts/validate.mjs`）** 证明声明是合式的。它校验 manifest、patch 结构、preset 的 order/插件列表、`tool-registry-native.allow` 恰好是 16 个约定工具名、locale、icon、`files` 与 `engines`，并逐字核对中文文档引用的系统提示词与 `cordis.patch.yml` 一致。但它证明不了声明真的产出了承诺的组合——预设按「活下来的行」装配，行写错了也照样装得上。

**`npm test`（`scripts/test-location-context.mjs`）** 管唯一的运行时模块 `location-context.js`：解析各家响应、源的回退顺序、把不可信文本限制在提示框架内、每会话只注入一次、手动位置不联网、全部失败不注入也不在冷却期内重试。`fetch` 用桩替代，不联网、不需要 DSH 运行时。

**`npm run verify`（`scripts/verify-session.mjs`）** 补这一段：读 `~/.dsh/sessions/` 里最近一次问答模式会话的**最后一条** `request/header` 与系统提示词，断言五件事：

- 该请求确实跑的是 `qa` 预设（按会话内最后一次 `agent-preset/selected` 判定，不是按会话创建时的预设）
- 只读工具在、任何写文件/执行/委派工具都不在，且工具集不超出 `allow` 白名单（宿主泄漏的 `create_worktree` 等直接算失败）
- 人格里的关键规则真的到了模型手上
- 两类运行时上下文都进了会话日志：`time-context`（当前时间）与 `location-context`（机器位置，每个会话一条），且单条分别不超过 340 / 150 字符
- 请求体积仍在预算内（系统提示词 ≤ 900 字符、工具 schema ≤ 14300 字节、工具数 ≤ 17）

`npm run verify -- --all` 检查全部历史问答会话。

预算不是拍脑袋定的：它们比 `npm run measure` 的实测值高约 10%，改了组合就要重新测量并同步挪动。self-test 会断言预算不低于实测值，否则预算涨过头就失去意义了。

当前实测基线（2026-12-30，DSH 0.4.0-rc.2 + `dsh-free-search` 1.7.4）：问答模式 16 工具 / 12995 schema 字节 / 672 字符系统提示词，时钟 299 / 位置 101 字符；标准模式 60 工具 / 54.00 KB / 11612 字符。

## 数字怎么来的

README 和 `docs/` 里出现的工具数、schema 字节、提示词字符，全部来自：

```sh
npm run measure
```

它读本机真实会话日志（不是静态估算），按预设归因后打印一张表，并列出问答模式两类运行时上下文（时钟、位置）的单条最大字符数。请求体积不是声明的固有属性，而是**宿主动态组装的结果**——宿主注册的工具、装了哪些检索插件、`{{model}}` 渲染出的模型名，都会改变它。所以手写在文档里的数字必然漂移；测量脚本让它可复现。

改完 `cordis.patch.yml` 后，重新跑 `npm run measure`，把新数字同步到 README 与 `docs/technical*.md`。

## 使用量怎么跟踪

```sh
npm run stats              # 抓一次快照，追加进历史，打印结论
npm run stats -- --report  # 只看历史趋势，不联网
npm run stats -- --json    # 机器可读
```

**不要直接相信 npm 的下载数。** 镜像站、包索引器、依赖分析服务会把每个
version 的 tarball 各拉一遍，每个版本记一次下载。结果是「每个版本等量下载」，
看起来数字漂亮，其实一个真用户都没有。

所以这个脚本除了记总数，还算版本分布的形态：

| 指标 | 含义 | 真人 | 镜像噪声 |
|---|---|---|---|
| 头部占比 | 参照版本占周下载的比例 | 高（≥35%） | 低（≤20%） |
| cv | 各版本下载量的变异系数 | 大（>0.35） | 小（<0.35） |

判定阈值来自 2026-12-02 的实测对照：

| 包 | 周下载 | 版本数 | cv | 头部占比 | 实际 |
|---|---|---|---|---|---|
| dsh-qa-mode | 2161 | 12 | **0.076** | **10%** | 镜像噪声 |
| dsh-nexttavern | 808 | 5 | 1.471 | 77% | 真人 |
| dsh-preset-enhance | 884 | 24 | 2.500 | 48% | 真人 |
| dsh-better-sidebar | 68414 | 46 | 4.661 | 69% | 真人 |

本插件的下载数曾经「每个版本都在 160~216 之间」，连只存在过 77 秒的
`0.0.0-stage` 都有 159 次下载——那是镜像遍历版本矩阵留下的痕迹，不是用户。

历史写在 `~/.dsh/memory/projects/dsh-qa-mode-stats.jsonl`（项目内部记录，
不进公开仓库，也不会让 `release.sh` 的干净工作区检查失败）。同一天重跑会覆盖
当天记录，不会堆两行。用 `--history <path>` 或 `STATS_HISTORY` 可以改位置。

**判定是启发式的，不是确证。** 单次结论参考价值有限，连续看两周以上的趋势才可靠：
如果头部占比一直很低、cv 一直是 0.0x，那批下载基本不是人；一旦出现头部集中在
最新版，说明真人开始装了。

## 注入式自检

`--self-test` 用故意构造的坏样本证明断言真的会失败——只看「全绿」看不出检查是否咬合：

```sh
node scripts/verify-session.mjs --self-test
node scripts/check-indexes.mjs --self-test   # 索引判定逻辑，不联网
```

自我验证包括：预设归因（会话中途切模式必须解析到最后一次请求用的预设）、预算下限（预算不得低于实测）、上下文缺失/膨胀（去掉时钟、去掉位置、把任一条撑破预算都必须报错）、索引版本比较（数组顺序颠倒不得改变结论）。

`npm test` 覆盖 `location-context.js` 的解析、兜底顺序、提示注入框架清理、每会话只注入一次、手动位置不联网、全部源失败不注入也不重试（冷却期内）。它不联网：`fetch` 用桩替代；单独验证真实定位可以跑 `node -e "import('./location-context.js').then(m => m.resolveLocation().then(console.log))"`。

`release.sh` 每次发版都会跑 verifier 的 self-test。DSH 0.3.0-rc.4 起系统消息按提示词段落存成多个 content block；DSH 0.4.0-rc.2 起，段变更后的 `system/message` 可能是只含替换段的增量消息（`source.sections` 标明 active / retired 与内容索引）。`measure.mjs` 与 `verify-session.mjs` 按 `source.sections` 重建当前有效提示词再量（尊重 `reset` / `complete`，跳过通知块），而不是只读最后一条消息或第一块。`dsh-free-search` 1.7.4 在运行中的标准会话里刷新 `free-search:engines` 段时就会产生这种增量消息，自检里已加入对应回归用例。

## 硬约束

- **默认声明式，只有一处受控运行时代码**：`location-context.js` 是唯一的运行时模块，也是唯一的打包运行时文件；它不 import 任何 npm 包（只用 `node:crypto`），由 preset 子行 `dsh-qa-mode/location-context` 挂载。加它的唯一理由是声明式手段拿不到机器位置；其余一律留在 `cordis.patch.yml` 的声明里，不要再新增运行时模块或依赖。改它必须跑 `npm test`。
- **不 pin `searchProvider`**：写死 provider id 会在该插件被禁用时悬空，所有检索报 `configured web provider is not registered`。
- 保留 `package.json` 的 `author` 字段，插件市场靠它显示作者。
- **`files` 里不放 `scripts/`**：开发脚本 import `yaml`、`semver` 这些 devDependencies，打进包里装完就跑不起来。validate 有断言禁止。
- npm 调用带 `--cache` 到 `$TMPDIR`；非交互脚本不依赖 `.bashrc`。
- **改完必须同步远端、发布、按各索引源官方渠道提交/跟随并更新本机**：每次完成代码修改后，把改动提交并推送到 `origin`，再 bump 一个比 npm 上已发布版本更高的版本号（已发布版本永久占位，不能复用），用 `./scripts/release.sh` 跑完整条链（commit + tag + push + `npm publish` + registry 短探针 + `npm run submit-indexes` + `npm run submit-dshso`）；**只走各源官方认可且实际有效的提交方式**——dsh.so 用无头 Chrome 驱动官方 [Submit a Plugin](https://www.dsh.so/submit/) 页面（`npm run submit-dshso`，失败时人工打开页面），或投稿模板（不要手拼 entry 直连 `/api/submit`），dshopen #804 逐版回复，xivie-a 走 PR，dshfind/awesome 靠 topic/上游自动重建（见[索引源清单（项目记忆）](index-sources.md)），提交即返回、不阻塞等待重建；按需跑 `npm run indexes` 复核清单中全部在册活跃源（当前 12 个），并按清单的根因表区分「重建滞后 / 正常未进榜 / 待人工审核 / 提交方式错误」；最后按[发完版还要同步本机](release.md#发完版还要同步本机)把本机 profile 的 `dsh-qa-mode` 从 `link:` / 旧版本换成刚发布的精确版本并核对 `preset-qa` 为 `active`。这四条是常驻授权，不必每次再问；任何一步失败（例如缺少 `~/.dsh/.secrets/npm_token`）要如实报告，不能把「跑过了」当成「发出去了」。流程见[发布方式](release.md)。

## 文档结构

主 README 只讲亮点；设计取舍按主题拆在 `docs/`：

| 文档 | 内容 |
|---|---|
| [架构设计](architecture.md) | 模式定位、挂载行、检索来源、提示词原文、边界 |
| [技术实现](technical.md) | 请求体积压缩、并发边界、工具精简 |
| [发布方式](release.md) | 发版脚本、索引源、本机同步 |
| [索引源清单](index-sources.md) | 在册的 DSH 插件市场索引源、场景、提交入口与登记状态（常驻记忆） |
| [开发方式](development.md) | 本文 |
| [代码仓架构](repository.md) | 目录树与各文件职责 |

中英文文档成对维护：中文提示词原文逐字校验，英文译文校验规则条数一一对应。
