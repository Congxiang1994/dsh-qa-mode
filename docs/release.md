# 发布方式

> 一行命令跑完整条链；任何一步证明不了就非 0 退出——「跑过了」不等于「发出去了」。下游传播（registry / npmmirror / 索引源）是异步的，提交即返回，不阻塞等待。

> 常驻规矩：每次代码修改完成后，同步 `origin`、bump 版本号发布到 npm、**主动向所有索引源重新发布一遍（不管它是否自动拉取 npm latest）**，并把本机 profile 的 `dsh-qa-mode` 更新到该精确版本，无需再次确认。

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
8. `npm run submit-indexes` 并行向全部有公开入口的索引源主动重新发布当前版本（**不因「它会自动拉取 npm latest」而跳过**），提交即返回，不阻塞等待重建
9. 打印本机同步提示与总耗时

校验放在 bump 之前是有原因的：原来先改版本号再校验，校验一失败就留下一个改过版本的脏工作区，而脚本第一步就是脏工作区检查——下一次运行会被自己挡住，只能人工 `git checkout`。

三个已知坑都写进脚本了：

- npm 打印的 `+ 包名@版本` 不代表能立刻下载，registry 可能短期保留；脚本只做一次短探针，追不上就记为异步 pending，不再 `sleep 5` 轮询几十轮。
- npmmirror 是独立计数的一路，不是代理，必须显式 `PUT /-/package/<pkg>/syncs` 才会同步；发一次请求即返回，不轮询它何时追上。
- `npm publish` 的 E409 不能盲目重试，脚本在捕到 E409 时用短探针确认版本是否真的可下载；`set -e` 下用 `|| publish_rc=$?` 保留错误输出，避免像 v2.1.1 那样静默失败。

npm 调用一律带 `--cache`（默认放 `$TMPDIR`），因为沙箱里 `~/.npm` 可能只读，npm 会在联网前就失败。npm token 只放在 `~/.dsh/.secrets/npm_token`（mode 600），通过一次性 userconfig 传入，不进 argv、不进 history。

只想发 npm（不提交、不验活）时用 `./scripts/publish.sh`。

## 全部索引源：每次发版都主动重新发布

完整清单、场景、提交入口与登记状态见 **[DSH 插件市场索引源清单（项目记忆）](index-sources.md)**（英文 [index-sources.en.md](index-sources.en.md)）。核心分组：

- `awesome-dsh-plugin` 上游 YAML（`data/plugins/Congxiang1994__dsh-qa-mode.yml`，PR #18920）：一处更新驱动 awesome-dsh-plugin.com、dshmarket.com、dsh.works、`dsh-plugin-catalog` npm/CDN、pyre-z、KUN-NNN 等镜像。
- 自动重建源：dsh.so 全量/榜单/检索 feed、dshopen（#804）、dshfind（PR #96）、dpharness、Sher-ryKarl 等，靠 npm 元数据与 GitHub `dsh-plugin` topic 跟随。
- 人工审核源：xivie-a/dsh-market（issue #1），每次发版都去评论新版本推动复核。
- 个人/手工索引与已停更源单列在清单中，不盲目投入。

复核脚本（覆盖清单中全部 17 个活跃源，其中 pyre-z 为 optional；**在索引源重建窗口之后手动跑，不放进 `release.sh`**）：

```sh
npm run indexes                             # 逐行打印全部源状态（absent 是正常可出现状态）
node scripts/check-indexes.mjs --strict     # 任一源 absent / 滞后即非 0
node scripts/check-indexes.mjs --self-test  # 注入式验证判定逻辑，不联网
```

判定标准：每个源逐一报出 `listed@<版本>`、`outdated@<版本>` 或 `absent`；`absent` 时按清单判断是「未登记/待审核」（去补 issue/PR 或催审核）还是「索引器阈值/延迟」（记录并等待重建）。**发布是否成功只看 npm `dist-tags.latest`，索引滞后不算失败。**

脚本退出码区分两种情况，`release.sh` 也据此区别对待：

| 退出码 | 含义 | 发版流程怎么处理 |
|---|---|---|
| 0 | 所有源都查到了 | 记账 |
| 1 | 有源 absent 或版本滞后 | **不算失败**（索引器按自己的节奏重建），打印提示继续 |
| 2 | 有源连不上 / JSON 解析失败 / npm latest 查不到 | **非 0 退出**：状态未能证实，不能当作"发出去了" |

版本比较取 `versions` 数组里 **SemVer 最大的那个**，不是 `versions[0]`。索引的排序方式没有文档约定，依赖它会让"数组顺序变了"被误报成"版本滞后了"。

发版时 `npm run submit-indexes` 会并行提交 dsh.so `/api/submit`、npmmirror sync、xivie-a#1、dshopen#804、dshfind#96、awesome-dsh-plugin#18920 全部六个频道；发现新的提交入口就补进 `scripts/submit-indexes.mjs` 和 [项目记忆](index-sources.md)。没有逐版本公开提交 API 的镜像靠上游重建或 npm / GitHub topic 跟随，按需用 `npm run indexes` 复核。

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
