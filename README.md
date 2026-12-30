<div align="center">

# dsh-qa-mode

**问完就走，不碰代码。**

给 DeepSeek Harness 加一个「问答模式」：只留下联网检索和只读文件，
把开发用的工具链从上下文里整段拿掉。

<br>

<a href="https://www.npmjs.com/package/dsh-qa-mode"><img src="https://img.shields.io/npm/v/dsh-qa-mode?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="npm"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/Congxiang1994/dsh-qa-mode/checks.yml?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="checks"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4D6BFE?style=flat-square&labelColor=0B0F17" alt="license"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode"><img src="https://img.shields.io/github/stars/Congxiang1994/dsh-qa-mode?style=flat-square&color=FBBD16&labelColor=0B0F17" alt="stars"></a>

<a href="README.en.md">English</a> · <strong>简体中文</strong>

<br>

<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/mode-picker.png" alt="问答模式在模式下拉的第二格，被选中" width="880">

<sub>模式下拉的第二格。左边是真实的六个模式，右边是问答模式挂载与不挂载的东西。</sub>

</div>

## 问题

你只是想问个问题——查资料、核对事实、搞清楚一个概念。但标准模式下，终端、写文件、
子代理、工作流、技能、Office、待办、定时任务——六十个工具的全部 schema，
连同一整套「怎么写代码、怎么交付文件」的提示词，都跟着每一次请求一起发出去。

每问一句，都在为一个你用不到的工具链付钱。

## 做法

**问答模式**插在 DSH 模式下拉的第二格，紧跟在标准之后。选中它，`cordis.patch.yml`
里的一行声明把预设换掉：检索、抓取、只读文件留下，其余全部不挂。

<div align="center">
<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/request-anatomy.png" alt="标准模式与问答模式的请求体积对比" width="880">
<sub>同一句问题，两种模式实际发出去的体积。省下的每 KB 每一轮都再省一次。</sub>
</div>

宿主注册的工具和其它插件的未列名工具由原生注册表白名单挡在外面；关掉用不上的
检索工具还能降到 4 个工具 / 1.36 KB。

数字由 `npm run measure` 读真实会话生成，当前实测环境是 DSH 0.4.0-rc.2 + `dsh-free-search` 1.7.4；换一个 profile 就会变，所以它们可复现、不靠记忆。

## 为什么快

不靠更小的模型，靠更短的请求和三件具体的事：

- **更少的工具** — 十六个：十二个是 `dsh-free-search` 1.7.4 注册的检索工具（含 1.5.0 新增的 `image_search`），本插件自己只声明四个；
  `tool-registry-native` 的 `allow` 白名单把宿主注册的 `create_worktree`、`load_workspace_dependencies`、
  `sidebar_open`、`working_directory` 等未列名工具挡在请求之外。
- **更短的人格** — 完整替换系统提示词（`complete: true`），不继承编码 Agent 的交付物指引、
  文件引用规则。
- **并发检索** — 人格要求把互不依赖的检索放进同一条回复同时发起，一次调用可带多个 query；
  总耗时取决于最慢的一路，而不是各路相加。

## 上下文刚好够用

- **当前时间** — 官方 `@deepseek-ai/dsh-time-context`：时间戳、时区、距上一条消息的经过时间，
  默认最多每 10 分钟一条（299 字符）。
- **机器位置** — 本插件每个会话只注入一行：公网 IP 解析出的国家 / 省 / 城市，约 101 字符，
  拿不到就不写。想固定成准确地点，可给 `location-context` 行设 `config.location`，自动定位就不再联网。

两样都是运行时上下文，不改系统提示词（仍是 672 字符），也不占工具 schema。

## 安装

```sh
dsh plugin --profile <你的 profile> add dsh-qa-mode
```

新开一个会话，在模式下拉的第二格里选 **问答模式**。

> 会话的插件组合在创建时就固定了，已经开着的会话不会热切换。
> 卸载：`dsh plugin --profile <你的 profile> remove dsh-qa-mode`

## 检索走谁

本插件**不声明任何检索 provider**。`web_search` / `web_fetch` 由宿主装配，
真正执行检索的服务由你的 profile 决定：

| 你的 profile | 结果 |
|---|---|
| 装了 [`dsh-free-search`](https://github.com/DDDMUC/dsh-free-search) | 走免 key 引擎，**不消耗 DeepSeek 检索额度** |
| 有 DeepSeek 账号或 `DEEPSEEK_API_KEY` | 走 DSH 自带的 DeepSeek 检索 |
| 两者都没有 | 该步不提供 `web_search`，模式仍可用，只靠模型自身知识 |

写死 provider id 会在提供它的插件被禁用时悬空，所有检索报
`configured web provider is not registered`——所以这里刻意留空。

`tool-registry-native.allow` 白名单里已经列好 `dsh-free-search` 1.7.4 的 12 个检索工具；
没装这个插件时这些名字只是空位，不影响加载。

## 边界

- **不能改文件**。写文件、编辑、终端、子代理、工作流都不挂。要改代码请切回标准模式。
- **工具是白名单制的**。预设只放行自己声明的 4 个工具和 `dsh-free-search` 1.7.4 的
  12 个检索工具；宿主工具和其它插件注册的未列名工具不会出现在问答模式里。
  要用别的工具，把它加进 `tool-registry-native.allow` 或切回标准模式。
- **不读 AGENTS.md**。刻意不挂，省下每轮几千字符。
- **位置是 IP 级的近似值**。只到城市级，不是 GPS，可能偏到运营商注册地；三个免 key 源
  （ipip.net / ip-api.com / ipinfo.io）全部失败时不注入。自动定位会把公网 IP 发给其中一个源。
- **模式名不随界面语言变**。`问答模式` 是预设自带的字符串，英文界面下也这么显示。
- **统计栏是宿主的**。输入框下方的轮次、token、上下文圆环由 DSH 宿主渲染，
  与本模式无关；新会话在发出第一个请求前它们本来就是空的。

## 文档

| | |
|---|---|
| [架构设计](docs/architecture.md) | 挂了什么、没挂什么、提示词原文、检索来源 |
| [技术实现](docs/technical.md) | 请求体积怎么压下来、并发边界、还能怎么省 |
| [开发方式](docs/development.md) | 四层校验、数字怎么测量、注入式自检 |
| [发布方式](docs/release.md) | 一条命令发版、五个索引源、本机同步 |
| [代码仓架构](docs/repository.md) | 目录树与各文件职责 |

## 许可

[MIT](LICENSE) · 由 [Congxiang1994](https://github.com/Congxiang1994) 维护

---

如果这个模式确实帮你省下了上下文，[给项目点个 Star](https://github.com/Congxiang1994/dsh-qa-mode) 就好——能让更多 DSH 用户找到它。
