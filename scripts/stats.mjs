#!/usr/bin/env node
/**
 * 跟踪这个插件的实际使用量。
 *
 * npm 的下载数**不能直接当使用人数**：镜像站、包索引器、依赖分析服务会把每个
 * version 的 tarball 都拉一遍，每个版本记一次下载。结果就是「每个版本等量下载」——
 * 看起来漂亮，其实一个真用户都没有。
 *
 * 判断真假的关键不是总数，而是**版本分布的形态**：
 *
 *   真实用户   → 绝大多数装最新版（npm i pkg 就取 latest），老版本只剩长尾
 *   镜像/爬虫  → 遍历整个版本矩阵，每个版本下载量几乎相等
 *
 * 所以本脚本除了记录总数，还算两个诊断量：
 *   - latestShare  最新版占周下载的比例
 *   - cv           各版本下载量的变异系数（标准差 / 均值）
 *
 * 用法：
 *   node scripts/stats.mjs              # 抓一次快照，追加进历史，打印结论
 *   node scripts/stats.mjs --report     # 只看历史趋势，不联网
 *   node scripts/stats.mjs --json       # 机器可读输出（仍是快照，不写历史）
 *   node scripts/stats.mjs --self-test  # 用合成数据证明判定逻辑真的会区分
 *
 * 历史默认写在 ~/.dsh/memory/projects/dsh-qa-mode-stats.jsonl——这是项目运营数据，
 * 和 AGENTS.md 一样属于「内部记录」，不进公开仓库，也不会让 release.sh 的
 * 干净工作区检查失败。可用 --history <path> 或 STATS_HISTORY 覆盖。
 *
 * 退出码：
 *   0 抓取成功（结论可信或不可信都会打印，不影响退出码）
 *   2 技术性失败：网络不可达 / npm 返回异常，快照未能证实
 *   1 --self-test 未通过
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const PKG = 'dsh-qa-mode'
const REPO = 'Congxiang1994/dsh-qa-mode'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 历史文件的默认位置：项目内部记录，不放公开仓库。 */
const defaultHistory = () => process.env.STATS_HISTORY
  ?? join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'memory', 'projects', `${PKG}-stats.jsonl`)

/**
 * 判定阈值。
 *
 * 这两个数字来自实测对照（2026-12-02）：
 *   dsh-qa-mode      2161/周  12 版本   cv 0.076   latestShare 0.086  ← 镜像噪声
 *   dsh-nexttavern    808/周   5 版本   cv 1.471   latestShare 0.772  ← 真人
 *   dsh-preset-enhance 884/周 24 版本   cv 2.500   latestShare 0.475  ← 真人
 *   dsh-better-sidebar 68414/周 46 版本 cv 4.661   latestShare 0.688  ← 真人
 *
 * 所以 latestShare 0.35 是真人/噪声的分水岭，cv 0.35 是辅证。阈值之间留了
 * 一段「说不准」的地带——宁可不给结论，也不要把噪声说成用户。
 */
const THRESHOLDS = {
  realLatestShare: 0.35,
  noiseLatestShare: 0.20,
  noiseCv: 0.35,
  /** 版本数少于这个值时，cv 没有统计意义。 */
  minVersionsForCv: 4,
}

/**
 * 从一次版本分布里判断这批下载像什么。
 *
 * 「最新版」指窗口内下载量最高的版本，不一定等于 registry 当前 latest：
 * npm 的统计窗口有滞后（周数据是上周一到周日的整数周），刚发版的版本往往
 * 根本不在窗口里。这种情况如果硬按 registry 的 latest 算，占比会是 0，
 * 反而被误判。用窗口内的头部版本作参照，并在结论里说清用的是哪个。
 *
 * @param snapshot - `{ week, versions: { [version]: count }, latestVersion }`
 * @returns 诊断量与结论。
 */
export function classify({ week, versions, latestVersion }) {
  const entries = Object.entries(versions ?? {})
  const counts = entries.map(([, count]) => count)
  const total = counts.reduce((sum, count) => sum + count, 0)

  if (entries.length === 0 || total === 0) {
    return { verdict: 'no-data', reason: '该窗口没有任何下载记录', cv: null, latestShare: null, topShare: null, versionCount: 0, referenceVersion: null }
  }

  const mean = total / counts.length
  const variance = counts.reduce((sum, count) => sum + (count - mean) ** 2, 0) / counts.length
  const cv = mean === 0 ? null : Math.sqrt(variance) / mean

  /* 参照版本：registry 的 latest 在窗口内就用它；不在（刚发版）就用窗口内
     下载最多的那个，并标记出来，免得把"还没数据"读成"没人装"。 */
  const sorted = [...entries].sort((left, right) => right[1] - left[1])
  const latestInWindow = latestVersion !== undefined && versions[latestVersion] !== undefined
  const referenceVersion = latestInWindow ? latestVersion : sorted[0][0]
  const latestShare = versions[referenceVersion] / total
  const topShare = Math.max(...counts) / total

  // 版本太少时 cv 不可信：两个版本各半也能算出 cv，但那不是形态证据。
  const cvUsable = entries.length >= THRESHOLDS.minVersionsForCv

  const header = latestInWindow
    ? `最新版 ${referenceVersion}`
    : `窗口内最高版本 ${referenceVersion}（registry 的 latest 不在本窗口）`

  if (latestShare >= THRESHOLDS.realLatestShare) {
    return {
      verdict: 'real-users',
      reason: `${header} 占 ${(latestShare * 100).toFixed(0)}%，是真人安装的典型形态`,
      cv, latestShare, topShare, versionCount: entries.length, referenceVersion,
    }
  }
  if (cvUsable && cv !== null && cv < THRESHOLDS.noiseCv && latestShare <= THRESHOLDS.noiseLatestShare) {
    return {
      verdict: 'mirror-noise',
      reason: `${entries.length} 个版本下载量几乎相等（cv ${cv.toFixed(3)}），${header} 只占 ${(latestShare * 100).toFixed(0)}%——这是镜像/爬虫遍历版本矩阵的形态`,
      cv, latestShare, topShare, versionCount: entries.length, referenceVersion,
    }
  }
  return {
    verdict: 'unclear',
    reason: `${header} 占 ${(latestShare * 100).toFixed(0)}%、cv ${cv === null ? '—' : cv.toFixed(3)}，落在两个典型形态之间`,
    cv, latestShare, topShare, versionCount: entries.length, referenceVersion,
  }
}

/** 带超时的 JSON 请求。 */
async function fetchJson(url, timeoutMs = 20_000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { 'user-agent': `${PKG}-stats` } })
  if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`)
  return response.json()
}

/** 抓一次快照。 */
async function capture() {
  const week = await fetchJson(`https://api.npmjs.org/downloads/point/last-week/${PKG}`)
  const day = await fetchJson(`https://api.npmjs.org/downloads/point/last-day/${PKG}`)
  const month = await fetchJson(`https://api.npmjs.org/downloads/point/last-month/${PKG}`)
  const perVersion = await fetchJson(`https://api.npmjs.org/versions/${PKG}/last-week`)
  const packument = await fetchJson(`https://registry.npmjs.org/${PKG}`)
  const latestVersion = packument['dist-tags']?.latest

  // GitHub star 是慢但干净的信号：镜像不会去点 star。
  let stars = null
  try {
    const repo = await fetchJson(`https://api.github.com/repos/${REPO}`)
    stars = repo.stargazers_count ?? null
  } catch {
    // 未认证时 GitHub 限流 60 次/小时；拿不到就不记，不影响其余指标。
  }

  const versions = perVersion.downloads ?? {}
  const diagnosis = classify({ week: week.downloads, versions, latestVersion })

  return {
    capturedAt: new Date().toISOString().slice(0, 10),
    week: { start: week.start, end: week.end, downloads: week.downloads },
    day: { start: day.start, end: day.end, downloads: day.downloads },
    month: { start: month.start, end: month.end, downloads: month.downloads },
    latestVersion: latestVersion ?? null,
    stars,
    versions,
    ...diagnosis,
  }
}

const pct = value => value === null || value === undefined ? '—' : `${(value * 100).toFixed(0)}%`
const num = value => value === null || value === undefined ? '—' : value

/** 打印一次快照。 */
function printSnapshot(snapshot) {
  console.log(`${PKG} — ${snapshot.capturedAt}`)
  console.log('')
  console.log(`  周下载   ${num(snapshot.week.downloads)}   (${snapshot.week.start} → ${snapshot.week.end})`)
  console.log(`  月下载   ${num(snapshot.month.downloads)}`)
  console.log(`  最近一日 ${num(snapshot.day.downloads)}   (${snapshot.day.start})`)
  console.log(`  star     ${num(snapshot.stars)}`)
  console.log('')
  console.log(`  版本数         ${snapshot.versionCount}`)
  console.log(`  registry latest ${snapshot.latestVersion ?? '—'}`)
  /* 占比是按参照版本算的，可能不是 registry 的 latest——窗口没覆盖刚发的
     版本时，把它说清楚，别让人以为"最新版只有 10% 的人装"。 */
  const reference = snapshot.referenceVersion
  const shareLine = reference !== undefined && reference !== snapshot.latestVersion
    ? `参照版本占比   ${pct(snapshot.latestShare)}  (${reference}，窗口内最高)`
    : `参照版本占比   ${pct(snapshot.latestShare)}  (${reference ?? '—'})`
  console.log(`  ${shareLine}`)
  console.log(`  版本分布 cv    ${snapshot.cv === null ? '—' : snapshot.cv.toFixed(3)}`)
  console.log('')
  const label = {
    'real-users': '看起来是真人',
    'mirror-noise': '看起来是镜像噪声',
    'unclear': '说不准',
    'no-data': '无数据',
  }[snapshot.verdict] ?? snapshot.verdict
  console.log(`  判断：${label}`)
  console.log(`  ${snapshot.reason}`)
  console.log('')
  console.log('  注意：这是启发式判断，不是确证。镜像只要开始缓存 tarball，形态也会变；')
  console.log('        持续看两周以上的趋势比看单次结论可靠。')
}

/** 从历史里打印趋势。 */
function printReport(historyPath) {
  if (!existsSync(historyPath)) {
    console.error(`stats: 还没有历史记录（${historyPath}）\n       先跑一次 \`node scripts/stats.mjs\` 建立基线`)
    process.exit(2)
  }
  const rows = readFileSync(historyPath, 'utf8')
    .split('\n')
    .filter(line => line.trim() !== '')
    .flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })

  if (rows.length === 0) {
    console.error(`stats: 历史文件是空的（${historyPath}）`)
    process.exit(2)
  }

  console.log(`${PKG} — ${rows.length} 次快照，${rows[0].capturedAt} 起`)
  console.log('')
  console.log('  日期         周下载   月下载   star   头部占比    cv      判断')
  console.log('  ----------  -------  -------  -----  ---------  ------  ----------------')
  let previousWeek = null
  for (const row of rows) {
    const delta = previousWeek === null || row.week?.downloads === undefined
      ? ''
      : ` (${row.week.downloads - previousWeek >= 0 ? '+' : ''}${row.week.downloads - previousWeek})`
    console.log([
      String(row.capturedAt).padEnd(12),
      `${String(num(row.week?.downloads)).padStart(7)}${delta}`.padEnd(9),
      String(num(row.month?.downloads)).padStart(7),
      String(num(row.stars)).padStart(5),
      pct(row.latestShare).padStart(10),
      (row.cv === null || row.cv === undefined ? '—' : row.cv.toFixed(3)).padStart(6),
      ` ${row.verdict}`,
    ].join('  '))
    if (row.week?.downloads !== undefined) previousWeek = row.week.downloads
  }
  console.log('')

  /* 趋势判断比单次结论可靠：连续多次都是噪声形态，才敢说"确实没人用"；
     一旦出现最新版占大头，说明真人开始安装了。 */
  const recent = rows.slice(-4)
  const real = recent.filter(row => row.verdict === 'real-users').length
  const noise = recent.filter(row => row.verdict === 'mirror-noise').length
  if (real > 0) {
    console.log(`  趋势：最近 ${recent.length} 次里有 ${real} 次呈现真人形态。`)
  } else if (noise === recent.length && recent.length >= 2) {
    console.log(`  趋势：最近 ${recent.length} 次都是镜像形态，数字大概不能当使用人数。`)
  } else {
    console.log('  趋势：样本还不够，再攒几次。')
  }
  console.log(`  历史文件：${historyPath}`)
}

/** 把快照追加进历史。同一天重复抓取用最新一次覆盖当天记录。 */
function appendHistory(historyPath, snapshot) {
  mkdirSync(dirname(historyPath), { recursive: true })
  let rows = []
  if (existsSync(historyPath)) {
    rows = readFileSync(historyPath, 'utf8')
      .split('\n')
      .filter(line => line.trim() !== '')
      .flatMap((line) => {
        try {
          return [JSON.parse(line)]
        } catch {
          return []
        }
      })
      .filter(row => row.capturedAt !== snapshot.capturedAt)
  }
  rows.push(snapshot)
  rows.sort((left, right) => String(left.capturedAt).localeCompare(String(right.capturedAt)))
  // 重写整个文件而不是追加：同一天重跑要覆盖，不是堆两行。
  writeFileSync(historyPath, rows.map(row => JSON.stringify(row)).join('\n') + '\n', 'utf8')
}

/**
 * 用合成分布证明判定逻辑真的会区分，而不是永远给出同一个答案。
 * 两组数据的区别只有「形态」，总数可以故意做成一样——如果两者结论相同，
 * 说明脚本其实没在看形态。
 */
function selfTest() {
  const cases = [
    {
      name: '镜像形态：12 个版本等量',
      input: {
        week: 2161,
        latestVersion: '1.0.10',
        versions: { '1.0.10': 216, '1.0.9': 191, '1.0.8': 186, '1.0.0': 185, '1.0.5': 182, '1.0.7': 180, '1.0.6': 177, '1.0.3': 174, '1.0.2': 171, '1.0.4': 171, '1.0.1': 169, '0.0.0-stage': 159 },
      },
      expect: 'mirror-noise',
    },
    {
      name: '真人形态：最新版占 77%',
      input: { week: 808, latestVersion: '0.3.0-rc.2', versions: { '0.3.0-rc.2': 624, '0.3.0-rc.1': 152, '0.2.9-rc.4': 22, '0.2.9': 8, '0.2.8': 2 } },
      expect: 'real-users',
    },
    {
      name: '真人形态：最新版占 48%',
      input: { week: 884, latestVersion: '0.3.7-rc.2', versions: { '0.3.7-rc.2': 420, '0.3.8-alpha.2': 157, '0.3.8-alpha.1': 137, '0.3.7-rc.1': 90, '0.3.6': 40, '0.3.5': 40 } },
      expect: 'real-users',
    },
    {
      name: '中间地带：既不完全均匀也不集中',
      input: { week: 500, latestVersion: '2.0.0', versions: { '2.0.0': 150, '1.9.0': 140, '1.8.0': 130, '1.7.0': 80 } },
      expect: 'unclear',
    },
    {
      name: '版本太少时 cv 不可信，但仍按占比判断',
      input: { week: 100, latestVersion: '1.1.0', versions: { '1.1.0': 90, '1.0.0': 10 } },
      expect: 'real-users',
    },
    {
      name: '无数据',
      input: { week: 0, latestVersion: '1.0.0', versions: {} },
      expect: 'no-data',
    },
    {
      /* 刚发版时 registry 的 latest 不在统计窗口里。若硬按 latest 算，
         占比为 0，均匀分布会被误判成噪声；实际应回落到窗口内头部版本。 */
      name: 'registry latest 不在窗口内时回落到窗口内头部版本',
      input: {
        week: 500,
        latestVersion: '9.9.9',
        versions: { '1.0.0': 300, '0.9.0': 120, '0.8.0': 80 },
      },
      expect: 'real-users',
      expectReference: '1.0.0',
    },
  ]

  let failed = 0
  for (const testCase of cases) {
    const result = classify(testCase.input)
    if (result.verdict !== testCase.expect) {
      console.error(`  FAIL  ${testCase.name}: 期望 ${testCase.expect}，得到 ${result.verdict}（${result.reason}）`)
      failed += 1
      continue
    }
    if (testCase.expectReference !== undefined && result.referenceVersion !== testCase.expectReference) {
      console.error(`  FAIL  ${testCase.name}: 期望参照版本 ${testCase.expectReference}，得到 ${result.referenceVersion}`)
      failed += 1
      continue
    }
    console.log(`  ok    ${testCase.name} → ${result.verdict}`)
  }

  /* 注入式：把镜像数据的每个版本都乘 100，总数变了但形态没变，
     结论必须仍然是 mirror-noise。如果判据偷看总量，这里就会暴露。 */
  const scaled = {
    week: 216100,
    latestVersion: '1.0.10',
    versions: Object.fromEntries(Object.entries(cases[0].input.versions).map(([version, count]) => [version, count * 100])),
  }
  const scaledResult = classify(scaled)
  if (scaledResult.verdict !== 'mirror-noise') {
    console.error(`  FAIL  数量放大后形态判定改变：${scaledResult.verdict}`)
    failed += 1
  } else {
    console.log('  ok    数量放大 100 倍后结论不变（判定只看形态，不看总量）')
  }

  /* 注入式：真人数据与镜像数据的结论必须不同，否则判定等于没判。 */
  const realVerdict = classify(cases[1].input).verdict
  const noiseVerdict = classify(cases[0].input).verdict
  if (realVerdict === noiseVerdict) {
    console.error(`  FAIL  真人样本与噪声样本给出相同结论（${realVerdict}），判定失去区分力`)
    failed += 1
  } else {
    console.log('  ok    真人样本与噪声样本结论不同（判定有区分力）')
  }

  if (failed > 0) {
    console.error(`stats: ${failed} 个 self-test 用例未按预期工作`)
    process.exit(1)
  }
  console.log(`stats: ${cases.length + 2} 个 self-test 用例按预期工作`)
}

async function main(argv) {
  if (argv.includes('--self-test')) {
    selfTest()
    return
  }

  const historyIndex = argv.indexOf('--history')
  const historyPath = historyIndex >= 0 && argv[historyIndex + 1] !== undefined
    ? resolve(argv[historyIndex + 1])
    : defaultHistory()

  if (argv.includes('--report')) {
    printReport(historyPath)
    return
  }

  const json = argv.includes('--json')
  let snapshot
  try {
    snapshot = await capture()
  } catch (error) {
    console.error(`stats: 抓取失败，本次无法证实任何指标——${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }

  if (json) {
    console.log(JSON.stringify(snapshot, null, 2))
    return
  }

  printSnapshot(snapshot)
  try {
    appendHistory(historyPath, snapshot)
    console.log(`  已记入历史：${historyPath}`)
  } catch (error) {
    // 写不进去不影响这次读数，但必须说出来，否则用户以为在攒趋势。
    console.error(`  ⚠ 历史写入失败（${error instanceof Error ? error.message : String(error)}）；本次读数有效，但趋势不会累积`)
    process.exitCode = 0
  }
}

main(process.argv.slice(2)).catch((error) => {
  console.error(`stats: 未预期的失败——${error?.stack ?? error}`)
  process.exit(2)
})
