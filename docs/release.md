# 发布方式

> 一行命令跑完整条链；任何一步证明不了就非 0 退出——「跑过了」不等于「发出去了」。下游传播（registry / npmmirror / 索引源）是异步的，提交即返回，不阻塞等待。

> 常驻规矩：每次代码修改完成后，同步 `origin`、bump 版本号发布到 npm、**按各索引源官方认可、且实际有效的渠道主动提交/同步（见[索引源清单](index-sources.md)，不手拼私有 API、不往失效 thread 刷评论）**，并把本机 profile 的 `dsh-qa-mode` 更新到该精确版本，无需再次确认。

## 一条命令发版

```sh
./scripts/release.sh          # 补丁版本：1.0.1 → 1.0.2
./scripts/release.sh minor    # 次版本
./scripts/release.sh 1.2.0    # 指定版本
```

脚本按顺序做完：

1. 检查工作区干净
2. `npm run check` + `npm test` + `verify-session --self-test`（**在改版本号之前**）
3. bump 版本号（已发布过的版本永久占位，不能复用），再校验一次；失败就回滚 `package.json`
4. `git commit` + `v<版本>` tag + `git push`
5. `npm publish`（`prepublishOnly` 会再跑一次 validate）
6. 对 registry 做一次 8 秒短探针（可下载 / `dist-tags.latest` 是否已跟上），**不轮询等待**
7. 向 npmmirror 发一次 `PUT /-/package/<pkg>/syncs` 同步请求，**不等待镜像追上**
8. `npm run submit-indexes` 向真实有效的公开频道（npmmirror sync、dshopen #804）提交当前版本，随后 `npm run submit-dshso` 用无头 Chrome 驱动 dsh.so 官方 Submit 页面（页面校验 + 提交，不直连 `/api/submit`）；dshfind/awesome 靠 topic/上游自动重建。全部非阻塞，不等待重建
9. 打印本机同步提示与总耗时

校验放在 bump 之前是有原因的：原来先改版本号再校验，校验一失败就留下一个改过版本的脏工作区，而脚本第一步就是脏工作区检查——下一次运行会被自己挡住，只能人工 `git checkout`。

三个已知坑都写进脚本了：

- npm 打印的 `+ 包名@版本` 不代表能立刻下载，registry 可能短期保留；脚本只做一次短探针，追不上就记为异步 pending，不再 `sleep 5` 轮询几十轮。
- npmmirror 是独立计数的一路，不是代理，必须显式 `PUT /-/package/<pkg>/syncs` 才会同步；发一次请求即返回，不轮询它何时追上。
- `npm publish` 的 E409 不能盲目重试，脚本在捕到 E409 时用短探针确认版本是否真的可下载；`set -e` 下用 `|| publish_rc=$?` 保留错误输出，避免像 v2.1.1 那样静默失败。

npm 调用一律带 `--cache`（默认放 `$TMPDIR`），因为沙箱里 `~/.npm` 可能只读，npm 会在联网前就失败。npm token 只放在 `~/.dsh/.secrets/npm_token`（mode 600），通过一次性 userconfig 传入，不进 argv、不进 history。

只想发 npm（不提交、不验活）时用 `./scripts/publish.sh`。

## 全部索引源：按各源官方渠道提交或跟随

完整清单、场景、提交入口与登记状态见 **[DSH 插件市场索引源清单（项目记忆）](index-sources.md)**（英文 [index-sources.en.md](index-sources.en.md)）。核心分组：

- `awesome-dsh-plugin` 上游 YAML（`data/plugins/Congxiang1994__dsh-qa-mode.yml`，PR #18920 已合并）：上游自动重抓 npm 元数据重建，驱动 awesome-dsh-plugin.com、dshmarket.com、dsh.works、`dsh-plugin-catalog` npm/CDN、pyre-z 等镜像；只有条目字段变化才需要另提 PR，不在合并的 PR 下逐版催更。
- dsh.so：注册表/检索 feed 已有记录（L4 安装通过、安全 low），但 `market/index.json` 缺条目。我们这边的错误是脚本手拼 entry 直连 `/api/submit`（绕过官方校验器、id/字段与官方当前 schema 不一致），记录停在 2.1.0。**正确方式只有官方 [Submit a Plugin](https://www.dsh.so/submit/) 页面或 [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions) 投稿模板**；发版时由 `npm run submit-dshso` 驱动官方页面（不直连 API），手动兜底则打开页面操作。2026-12-28 已用官方页面重提 2.3.0。
- dshopen（#804）：人工逐版复核，每次发版在已收录的原 Issue 回复新版本有效；dshfind：topic 每日自动同步（旧 PR #96 已关闭，无需再提）；dpharness 等镜像跟随上游。
- xivie-a/dsh-market：人工审核，Issue #1 长期无人处理；正确方式是按仓库 PR 模板改 `plugins.txt` + `overrides.json` + `docs/review-log.md`，2026-12-28 已提 PR #3，等待审核。
- KUN-NNN：镜像自身的 `DSH_VERSIONS` 只含 0.2.x，把 `engines.dsh >=0.3.0-rc.4` 的插件整条过滤；2026-12-28 已提 Issue #1，不是我们的提交问题。Sher-ryKarl 按流行度只取前 120，无提交入口。三个个人索引不对外收录。已停更源单列，不盲目投入。

复核脚本（覆盖清单中全部 17 个活跃源，其中 pyre-z、Sher-ryKarl、KUN-NNN、三个个人索引为 optional；**在索引源重建窗口之后手动跑，不放进 `release.sh`**）：

```sh
npm run indexes                             # 逐行打印全部源状态（absent 是正常可出现状态）
node scripts/check-indexes.mjs --strict     # 任一源 absent / 滞后即非 0
node scripts/check-indexes.mjs --self-test  # 注入式验证判定逻辑，不联网
```

判定标准：每个源逐一报出 `listed@<版本>`、`outdated@<版本>` 或 `absent`；`absent` 时按[索引源清单](index-sources.md)的根因表区分「提交方式错误」「待人工审核」「按设计过滤」「索引器阈值/延迟」「个人索引不对外」，不要把镜像的过滤当成自己的提交失败。**发布是否成功只看 npm `dist-tags.latest`，索引滞后不算失败。**

脚本退出码区分两种情况，`release.sh` 也据此区别对待：

| 退出码 | 含义 | 发版流程怎么处理 |
|---|---|---|
| 0 | 所有源都查到了 | 记账 |
| 1 | 有源 absent 或版本滞后 | **不算失败**（索引器按自己的节奏重建），打印提示继续 |
| 2 | 有源连不上 / JSON 解析失败 / npm latest 查不到 | **非 0 退出**：状态未能证实，不能当作"发出去了" |

版本比较取 `versions` 数组里 **SemVer 最大的那个**，不是 `versions[0]`。索引的排序方式没有文档约定，依赖它会让"数组顺序变了"被误报成"版本滞后了"。

发版时 `npm run submit-indexes` 只执行两个真实有效的频道：npmmirror sync 和 dshopen #804；dsh.so 另由 `npm run submit-dshso` 驱动官方 Submit 页面（先确认 schema valid + format Pass + security Pass，再点提交）；其余源只打印提醒。**不要**再往脚本里加 dsh.so `/api/submit` 直连、xivie-a#1 催更、dshfind#96 或 awesome #18920 的逐版评论——这些要么格式不被官方校验器接受，要么是无人处理的旧 thread，要么已被自动同步取代。发现新的提交入口时，先核对官方文档/模板并确认有效，再补进 `scripts/submit-indexes.mjs` 和 [项目记忆](index-sources.md)。

## 发完版还要同步本机

发布不等于本机在跑新代码：profile 会一直用**它安装的那个版本**，npm 上更新了也不会自己换。每次影响行为的改动，发完版都要把本机换成新版本，否则调试的是旧逻辑。

```
plugin_manager  remove_bundle   target: dsh-qa-mode
plugin_manager  install_bundle  target: dsh-qa-mode@<版本>
```

必须带版本号：`install_bundle` 指向本地目录会装成 `link:` 软链，指向裸包名会命中 `already-installed`；先 remove 再按精确版本装，才是 registry 上的真实目录。

装完核对三件事：

- `~/.dsh/profiles/desktop/package.json` 里是 `"dsh-qa-mode": "<版本>"`，不是 `link:`
- `node -e "console.log(require('.../node_modules/dsh-qa-mode/package.json').version)"` 等于新版本
- `plugin_manager` `list_plugins` 里 `preset-qa` 的 `fiberPhase` 是 `active`

已开着的会话不会热切换，要新开会话才会用上新 preset。

## 收尾汇报清单

版本号、`dist-tags.latest` 实测值、npmmirror 状态、全部索引源状态、本机 profile 装的版本、commit hash。清掉本轮临时文件与后台任务。
