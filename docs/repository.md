# 代码仓架构

## 目录树

```
dsh-qa-mode/
├── package.json              # 清单：dsh.bundle.patch 指向 patch；版本 /  engines / files
├── cordis.patch.yml          # 唯一的运行时声明：插入一个 preset 行（含完整人格提示词）
├── location-context.js       # 唯一的运行时模块：每会话注入一行机器位置（公网 IP 定位，失败不注入）
├── locale/
│   ├── zh.json               # 插件列表里的中文标题与描述
│   └── en.json
├── icon.svg                  # 插件图标
├── README.md                 # 主 README（简体中文）：亮点 + 入口
├── README.en.md              # 主 README（English）
├── LICENSE                   # MIT
├── docs/                     # 拆分文档：按主题按需阅读
│   ├── architecture.md / architecture.en.md   # 架构设计
│   ├── technical.md / technical.en.md         # 技术实现
│   ├── release.md / release.en.md             # 发布方式
│   ├── development.md / development.en.md     # 开发方式
│   ├── repository.md / repository.en.md       # 本文
│   └── images/
│       ├── mode-picker.svg / .png             # 主 README 首图：模式下拉里的「问答模式」
│       └── request-anatomy.svg / .png         # 主 README 第二图：两种模式的请求体积对比
├── scripts/                  # 全部只在本仓库内跑，不进 npm 包（见下）
│   ├── validate.mjs          # 校验 manifest + patch + locale + icon + files/engines + 文档引用 + 提示词原文
│   ├── test-location-context.mjs # location-context.js 的单元测试（node --test，不联网）
│   ├── verify-session.mjs    # 行为校验：读真实会话日志，验证工具集、提示词与请求预算
│   ├── measure.mjs           # 数字来源：读真实会话，打印工具数 / schema 字节 / 提示词字符
│   ├── stats.mjs             # 使用量追踪：抓下载数并判断是真人还是镜像噪声
│   ├── check-indexes.mjs     # 复核清单中全部在册插件索引源（当前 12 个）的收录与版本
│   ├── submit-indexes.mjs    # 每版向有效人工频道提交（npmmirror、dshopen #804）
│   ├── submit-dshso.mjs      # 驱动 dsh.so 官方 Submit 页面校验并提交（不直连 API）
│   ├── release.sh            # 一条命令发版：校验 → bump → 再校验 → 提交打 tag 推送 → npm 发布 → 验活 → 同步镜像 → 索引复核
│   └── publish.sh            # 只发 npm（不提交、不验活），日常手动用
├── CHANGELOG.md              # 版本变更记录，与 tag 同步维护
├── .editorconfig             # 缩进/换行/编码统一
└── .github/
    ├── workflows/checks.yml  # push / PR 自动跑 check + 两个 self-test
    └── ISSUE_TEMPLATE/       # bug / 功能请求模板
```

## 关键文件

**`package.json`**：`dsh.bundle.patch` 指向 `cordis.patch.yml`，这是它成为可安装 bundle 的根本。`engines.dsh` 只声明 DSH 最低版本、不设上限，避免 DSH 升级后插件被禁用；`files` 决定 npm 包里带哪些文件（主 README 与 docs 都随包发布）。

**`cordis.patch.yml`**：往 Loader 里插入 `@deepseek-ai/dsh-agent-preset`，工具约束、提示词、检索上限以及挂哪个位置插件都在这一个声明里。

**`location-context.js`**：唯一的运行时模块（约 200 行，零 npm 依赖）。preset 子行以 `dsh-qa-mode/location-context` 子路径导入它；它在 `agent/pre-step` 上每个会话追加一条来源为 `location-context` 的 `user` 消息，内容是国家 / 省 / 城市。定位走 `myip.ipip.net` → `ip-api.com` → `ipinfo.io`，全失败不注入；`config.location` 存在时不联网。它通过 package.json 的 `exports` 暴露，`files` 随包发布。

**`docs/images/`**：主 README 的两张图都有 `.svg` 源文件与渲染好的 `.png`。README 只引用 PNG（各市场对 SVG 的内联支持不一致），改图改 SVG 后用 headless Chrome 重新导出 PNG。validate 会检查四个文件都在、且 README 用的是绝对 raw 地址。

**`docs/`**：主 README 刻意只保留亮点和导航；架构、技术、发布、开发、仓库各自的细节拆成独立文档，中英成对。校验脚本会检查提示词原文在中英文文档里的一致性，避免拆分后漂移。

**`scripts/`**：`validate.mjs` 管「声明对不对」，`test-location-context.mjs` 管「唯一的运行时模块对不对」，`verify-session.mjs` 管「跑出来对不对」，`measure.mjs` 管「文档里的数字对不对」，`check-indexes.mjs` 管「发出去对不对」，`release.sh` 把它们串成一条发版链。

这些脚本**不随 npm 包发布**（`files` 里没有 `scripts/`）。它们 import `yaml`、`semver` 这些 devDependencies，装进用户 profile 后既用不上也跑不起来。validate 有断言防止有人把它们加回 `files`。

## 设计原则

1. **默认声明式，运行时代码只留一处**：能声明式解决就不写 JS；`location-context.js` 是唯一的例外，因为位置拿不到就真的拿不到——别的都别加运行时模块。
2. **宿主负责 provider**：本插件不消费任何搜索服务配置，检索能力随宿主 profile 自然变化。
3. **文档分层**：主文件扫一眼就懂亮点，细节按需点开；中英同步、提示词逐字校验。
4. **验证要能证伪**：自检用注入的坏样本，发布以 registry 的 `dist-tags.latest` 为唯一准绳。
5. **数字可复现**：文档里的体积数字由脚本从真实会话测出，不手写——手写的必然漂移。
6. **仓库只放产品本身**：项目内部的 agent 指令与流程记在本地（`~/.dsh/memory/projects/dsh-qa-mode.md`），不进公开仓库；`.gitignore` 挡掉 `AGENTS.md`、`CLAUDE.md`。
