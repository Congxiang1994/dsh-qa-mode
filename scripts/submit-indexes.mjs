#!/usr/bin/env node
/**
 * 每次发版主动向全部有提交入口的 DSH 插件市场索引源重新发布当前版本。
 *
 * 规矩：不依赖索引源「自动拉取 npm latest」，每个新版本都主动提交/催更一遍；
 * 提交即返回（并行、短超时），不等待任何源重建。完整源清单见 docs/index-sources.md。
 *
 *   node scripts/submit-indexes.mjs            # 用 package.json 的 version
 *   node scripts/submit-indexes.mjs --dry-run  # 只打印将要提交的内容
 *
 * 用法：release.sh 在 npm publish 后调用本脚本；失败只汇报，不阻塞发版。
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
const REPO = pkg.repository?.url?.replace(/^git\+/, '').replace(/\.git$/, '') ?? 'https://github.com/Congxiang1994/dsh-qa-mode'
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
  } catch { /* no credentials — skip GitHub comments below */ }
  return null
}

async function githubComment(repo, number, body, auth) {
  if (!auth) return 'skipped (no GitHub credentials)'
  const res = await postJson(`https://api.github.com/repos/${repo}/issues/${number}/comments`,
    { body }, { Authorization: auth, Accept: 'application/vnd.github+json' })
  return `commented ${res.html_url ?? ''}`.trim()
}

const CHANNELS = [
  {
    name: 'dsh.so /api/submit',
    async run() {
      const repoRes = await fetch('https://api.github.com/repos/Congxiang1994/dsh-qa-mode', {
        signal: AbortSignal.timeout(TIMEOUT),
        headers: { Accept: 'application/vnd.github+json' },
      })
      const repo = repoRes.ok ? await repoRes.json() : {}
      const now = new Date().toISOString()
      const entry = {
        id: 'dsh-qa-mode-congxiang1994',
        name: '@Congxiang1994/dsh-qa-mode',
        description: pkg.description,
        author: { name: 'Congxiang1994', url: 'https://github.com/Congxiang1994' },
        license: pkg.license,
        category: 'tool',
        status: 'community',
        declaredCompatibility: pkg.engines?.dsh ?? '',
        verifiedVersions: [version],
        lastVerifiedAt: now,
        stars: repo.stargazers_count ?? 0,
        forks: repo.forks_count ?? 0,
        lastCommitAt: repo.pushed_at ?? now,
        indexedAt: now,
        updatedAt: now,
        source: 'manual-submission',
        repository: REPO,
        url: REPO,
        homepage: pkg.homepage ?? REPO,
      }
      const data = await postJson('https://www.dsh.so/api/submit', {
        entry, npmPackage: PKG, repository: REPO,
      })
      return `submitted id=${data.id ?? '?'}`
    },
  },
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
    name: 'xivie-a/dsh-market#1',
    run(auth) {
      return githubComment('xivie-a/dsh-market', 1,
        `发版同步：\`${PKG}@${version}\` 已发布（https://www.npmjs.com/package/${PKG}/v/${version}），\`engines.dsh\` 为 \`${pkg.engines?.dsh}\`。烦请按此版本复核收录，谢谢！`, auth)
    },
  },
  {
    name: 'polang233/dsh-plugin-index#804',
    run(auth) {
      return githubComment('polang233/dsh-plugin-index', 804,
        `发版同步：\`${PKG}@${version}\` 已发布（https://www.npmjs.com/package/${PKG}/v/${version}）。按维护约定在原 Issue 回复新版本，烦请复核，谢谢！`, auth)
    },
  },
  {
    name: 'hikariming/dshfind#96',
    run(auth) {
      return githubComment('hikariming/dshfind', 96,
        `发版同步：\`${PKG}@${version}\` 已发布（https://www.npmjs.com/package/${PKG}/v/${version}），\`dsh-plugin\` topic 保留，烦请复核，谢谢！`, auth)
    },
  },
  {
    name: 'awesome-dsh-plugin#18920',
    run(auth) {
      return githubComment('awesome-dsh-plugin/awesome-dsh-plugin', 18920,
        `发版同步：\`${PKG}@${version}\` 已发布；上游 YAML \`data/plugins/Congxiang1994__dsh-qa-mode.yml\` 无需改字段，烦请按最新 npm 元数据刷新目录，谢谢！`, auth)
    },
  },
]

console.log(`submit-indexes: ${PKG}@${version}${DRY ? ' (dry-run)' : ''}`)
if (DRY) {
  for (const c of CHANNELS) console.log(`  - ${c.name}`)
  process.exit(0)
}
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
/* Submission is fire-and-forget; a failed channel is reported, never blocks release. */
process.exit(0)
