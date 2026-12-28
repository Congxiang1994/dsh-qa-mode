#!/usr/bin/env node
/**
 * 每次发版主动向「有公开提交入口且提交有效」的频道同步当前版本。
 *
 * 规矩：只走各索引源官方认可的提交方式；不要手拼别人的私有 API payload，
 * 也不要往已被替代或无人处理的旧 thread 里刷评论。提交即返回（并行、短超时），
 * 不等待任何源重建。完整的源清单、根因与正确做法见 docs/index-sources.md。
 *
 *   node scripts/submit-indexes.mjs            # 用 package.json 的 version
 *   node scripts/submit-indexes.mjs --dry-run  # 只打印将要提交的内容
 *
 * 当前真实频道（2026-12-28 核对）：
 *   - npmmirror sync：PUT 请求镜像同步
 *   - polang233/dsh-plugin-index#804：维护约定，在已收录的原 Issue 回复新版本，人工复核
 *
 * 不再放进本脚本的频道（原因见 docs/index-sources.md）：
 *   - dsh.so：不要直接 POST https://www.dsh.so/api/submit。官方提交是
 *     https://www.dsh.so/submit/ 页面（先跑格式校验 + 安全扫描，再由服务端复检），
 *     由 scripts/submit-dshso.mjs（`npm run submit-dshso`）驱动该页面，也可用
 *     ihuajiu/dsh-plugin-submissions 仓库的投稿 Issue 模板；dsh.so 自动流水线
 *     每 2 小时扫描 GitHub topic `dsh-plugin`。
 *   - xivie-a/dsh-market：人工审核；已按仓库 PR 模板提交 PR #3，合并后每 6 小时自动重建。
 *   - hikariming/dshfind：按 `dsh-plugin` topic 每日自动同步；旧 PR #96 已关闭。
 *   - awesome-dsh-plugin：上游自动重建；仅当条目字段（描述/分类/兼容范围/作者）需要变化时
 *     才向 data/plugins/Congxiang1994__dsh-qa-mode.yml 提 PR，不在每个版本下催更。
 *
 * GitHub 评论通过本机 git credential helper（https://github.com）鉴权，
 * 不额外读写任何 token 文件。
 */
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const version = pkg.version
const PKG = pkg.name
const DRY = process.argv.includes('--dry-run')
const TIMEOUT = 15_000

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let data
  try { data = JSON.parse(text) } catch { data = { raw: text.slice(0, 200) } }
  if (!res.ok || data?.ok === false) throw new Error(`HTTP ${res.status} ${data?.error ?? data?.raw ?? ''}`.trim())
  return data
}

/** 从本机 macOS keychain / git credential helper 读取 github.com 凭据。 */
function githubAuth() {
  try {
    const out = execFileSync('git', ['credential', 'fill'], {
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore'],
      timeout: 5000,
    })
    const user = out.match(/^username=(.*)$/m)?.[1]
    const pass = out.match(/^password=(.*)$/m)?.[1]
    if (user && pass) return `Basic ${Buffer.from(`${user}:${pass}`).toString('base64')}`
  } catch { /* no credentials — skip GitHub comment below */ }
  return null
}

async function githubComment(repo, number, body, auth) {
  if (!auth) return 'skipped (no GitHub credentials)'
  const res = await postJson(`https://api.github.com/repos/${repo}/issues/${number}/comments`,
    { body }, { Authorization: auth, Accept: 'application/vnd.github+json' })
  return `commented ${res.html_url ?? ''}`.trim()
}

/** 只有真正被对端官方渠道受理的动作才放在这里。 */
const CHANNELS = [
  {
    name: 'npmmirror sync',
    async run() {
      const res = await fetch(`https://registry.npmmirror.com/-/package/${PKG}/syncs`, {
        method: 'PUT', signal: AbortSignal.timeout(TIMEOUT),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return 'sync requested'
    },
  },
  {
    name: 'polang233/dsh-plugin-index#804',
    run(auth) {
      return githubComment('polang233/dsh-plugin-index', 804,
        `发版同步：\`${PKG}@${version}\` 已发布（https://www.npmjs.com/package/${PKG}/v/${version}）。按维护约定在原 Issue 回复新版本，烦请复核，谢谢！`, auth)
    },
  },
]

/** 没有「逐版本自动化提交」入口、或必须走官方页面的源，仅打印提醒，不发请求。 */
const REMINDERS = [
  'dsh.so: 由 npm run submit-dshso 驱动官方 https://www.dsh.so/submit/ （格式校验 + 安全扫描 + 服务端复检）；不要直接 POST /api/submit',
  'xivie-a/dsh-market: 人工审核；已按 PR 流程提交 #3，合并后每 6 小时自动重建',
  'hikariming/dshfind: 保留 topic dsh-plugin，每日自动同步（旧 PR #96 已关闭）',
  'awesome-dsh-plugin: 上游自动重建；仅字段变化时 PR 自己的 YAML',
]

console.log(`submit-indexes: ${PKG}@${version}${DRY ? ' (dry-run)' : ''}`)
console.log('  channels with a working per-release submit entry:')
for (const c of CHANNELS) console.log(`  - ${c.name}`)
console.log('  manual / automatic sources (not submitted by this script):')
for (const r of REMINDERS) console.log(`  - ${r}`)
if (DRY) process.exit(0)

const auth = githubAuth()
const results = await Promise.all(CHANNELS.map(async (c) => {
  try {
    return { name: c.name, status: await c.run(auth), ok: true }
  } catch (e) {
    return { name: c.name, status: e.message, ok: false }
  }
}))
let failed = 0
for (const r of results) {
  if (!r.ok) failed += 1
  console.log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${r.name.padEnd(34)} ${r.status}`)
}
console.log(`submit-indexes: ${results.length - failed}/${results.length} channels submitted`)
/* Submission is fire-and-forget; a failed channel is reported, never blocks release.
   Exit non-zero only so a failure is visible to the caller/release log. */
process.exit(failed ? 1 : 0)
