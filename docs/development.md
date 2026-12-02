# 开发方式

## 快速开始

```sh
npm install
npm run check     # 声明校验：manifest、patch 行结构、preset 子插件、locale、icon、文档引用与提示词原文
npm run verify    # 行为校验：读本机最近的问答模式会话，核对工具集、提示词与请求体积
npm run measure   # 数字来源：读真实会话，打印工具数 / schema 字节 / 提示词字符
```

三个命令都非 0 退出失败。

## 三层校验，缺一不可

**`npm run check`（`scripts/validate.mjs`）** 证明声明是合式的。它校验 manifest、patch 结构、preset 的 order/插件列表、locale、icon、`files` 与 `engines`，并逐字核对中文文档引用的系统提示词与 `cordis.patch.yml` 一致。但它证明不了声明真的产出了承诺的组合——预设按「活下来的行」装配，行写错了也照样装得上。

**`npm run verify`（`scripts/verify-session.mjs`）** 补这一段：读 `~/.dsh/sessions/` 里最近一次问答模式会话的**最后一条** `request/header` 与系统提示词，断言四件事：

- 该请求确实跑的是 `qa` 预设（按会话内最后一次 `agent-preset/selected` 判定，不是按会话创建时的预设）
- 只读工具在、任何写文件/执行/委派工具都不在
- 人格里的关键规则真的到了模型手上
- 请求体积仍在预算内（系统提示词 ≤ 900 字符、工具 schema ≤ 12500 字节、工具数 ≤ 18）

`npm run verify -- --all` 检查全部历史问答会话。

预算不是拍脑袋定的：它们比 `npm run measure` 的实测值高约 10%，改了组合就要重新测量并同步挪动。self-test 会断言预算不低于实测值，否则预算涨过头就失去意义了。

## 数字怎么来的

README 和 `docs/` 里出现的工具数、schema 字节、提示词字符，全部来自：

```sh
npm run measure
```

它读本机真实会话日志（不是静态估算），按预设归因后打印一张表。请求体积不是声明的固有属性，而是**宿主动态组装的结果**——宿主注册的工具、装了哪些检索插件、`{{model}}` 渲染出的模型名，都会改变它。所以手写在文档里的数字必然漂移；测量脚本让它可复现。

改完 `cordis.patch.yml` 后，重新跑 `npm run measure`，把新数字同步到 README 与 `docs/technical*.md`。

## 注入式自检

`--self-test` 用故意构造的坏样本证明断言真的会失败——只看「全绿」看不出检查是否咬合：

```sh
node scripts/verify-session.mjs --self-test
node scripts/check-indexes.mjs --self-test   # 索引判定逻辑，不联网
```

自我验证包括：预设归因（会话中途切模式必须解析到最后一次请求用的预设）、预算下限（预算不得低于实测）、索引版本比较（数组顺序颠倒不得改变结论）。

`release.sh` 每次发版都会跑 verifier 的 self-test。

## 硬约束

- **纯声明式，零运行时代码**：不要加 `index.js` 或运行时依赖。唯一的运行时声明是 `cordis.patch.yml` 里那一行 `@deepseek-ai/dsh-agent-preset`。
- **不 pin `searchProvider`**：写死 provider id 会在该插件被禁用时悬空，所有检索报 `configured web provider is not registered`。
- 保留 `package.json` 的 `author` 字段，插件市场靠它显示作者。
- **`files` 里不放 `scripts/`**：开发脚本 import `yaml`、`semver` 这些 devDependencies，打进包里装完就跑不起来。validate 有断言禁止。
- npm 调用带 `--cache` 到 `$TMPDIR`；非交互脚本不依赖 `.bashrc`。
- 改完就发布，流程见[发布方式](release.md)。

## 文档结构

主 README 只讲亮点；设计取舍按主题拆在 `docs/`：

| 文档 | 内容 |
|---|---|
| [架构设计](architecture.md) | 模式定位、挂载行、检索来源、提示词原文、边界 |
| [技术实现](technical.md) | 请求体积压缩、并发边界、工具精简 |
| [发布方式](release.md) | 发版脚本、索引源、本机同步 |
| [开发方式](development.md) | 本文 |
| [代码仓架构](repository.md) | 目录树与各文件职责 |

中英文文档成对维护：中文提示词原文逐字校验，英文译文校验规则条数一一对应。
