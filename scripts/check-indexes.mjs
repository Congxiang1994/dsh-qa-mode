#!/usr/bin/env node
/**
 * 复核所有活跃 DSH 插件索引源是否收录 dsh-qa-mode，版本是否跟上 npm latest。
 * 完整源清单与提交入口见 docs/index-sources.md（英文 docs/index-sources.en.md）。
 *
 *   node scripts/check-indexes.mjs             # 查全部源，逐行打印状态
 *   node scripts/check-indexes.mjs --strict    # 任一源 absent / 版本滞后即非 0
 *   node scripts/check-indexes.mjs --self-test # 注入式验证判定逻辑（不联网）
 *
 * 退出码约定：
 *   0  = 所有源都查询成功并输出状态（absent 是允许状态，由人判断是未登记还是索引器阈值）
 *   1  = --strict 下有源未跟上（索引滞后，不是发布失败）
 *   2  = 技术性失败（网络 / JSON / npm latest 查不到）：状态未能证实
 */
const PKG = 'dsh-qa-mode';

/* semver is a devDependency of this repo and is present wherever `npm install`
   has run, which is every place this script is meant to run from (a checkout,
   CI, `release.sh`). It is loaded lazily so `--self-test` still works if it is
   somehow missing: the fallback then reports the first listed version instead
   of guessing. */
let semver;
try {
  semver = (await import('semver')).default;
} catch {
  semver = undefined;
}

const SOURCES = [
  { id: 1, name: 'cdn.dsh.so/market', url: 'https://cdn.dsh.so/market/index.json', kind: 'auto' },
  { id: 2, name: 'cdn.dsh.so/market/top-rank', url: 'https://cdn.dsh.so/market/top-rank.json', kind: 'auto' },
  { id: 3, name: 'cdn.dsh.so/plugins-index', url: 'https://cdn.dsh.so/plugins-index.json', kind: 'feed' },
  { id: 4, name: 'dshopen.org', url: 'https://dshopen.org/index.json', kind: 'manual-review' },
  { id: 5, name: 'api.dshfind.com', url: 'https://api.dshfind.com/market/dsh-index.json', kind: 'topic-auto' },
  { id: 6, name: 'xivie-a.github.io', url: 'https://xivie-a.github.io/dsh-market/index.json', kind: 'manual-pr' },
  { id: 7, name: 'awesome-dsh-plugin', url: 'https://awesome-dsh-plugin.com/index.json', kind: 'upstream' },
  { id: 8, name: 'dshmarket.com', url: 'https://dshmarket.com/index.json', kind: 'mirror' },
  { id: 9, name: 'dsh.works', url: 'https://dsh.works/awesome-dsh-plugins/market/index.json', kind: 'mirror' },
  { id: 10, name: 'pyre-z/dsh-plugin-catalog', url: 'https://cdn.jsdelivr.net/gh/pyre-z/dsh-plugin-catalog@main/index.json', kind: 'mirror', optional: true },
  { id: 11, name: 'dsh-plugin-catalog (npm)', url: 'https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json', kind: 'mirror' },
  { id: 12, name: 'KUN-NNN mirror', url: 'https://kun-nnn.github.io/dsh-plugin-market-index/index.json', kind: 'mirror-0.2only', optional: true },
  { id: 13, name: 'dpharness.com', url: 'https://dpharness.com/market/index.json', kind: 'mirror' },
  { id: 14, name: 'Sher-ryKarl/dsh-market-index', url: 'https://gcore.jsdelivr.net/gh/Sher-ryKarl/dsh-market-index@main/market-index.json', kind: 'top120-auto', optional: true },
  { id: 15, name: 'gougou1993', url: 'https://gougou1993.github.io/gougou1993-dsh-plugin-index-repo/index.json', kind: 'manual', optional: true },
  { id: 16, name: 'tacyzo/dsh-plugins', url: 'https://raw.githubusercontent.com/tacyzo/dsh-plugins/main/index.json', kind: 'manual', optional: true },
  { id: 17, name: '18620015382/dsh-plugin-index', url: 'https://cdn.jsdelivr.net/gh/18620015382/dsh-plugin-index@main/index.json', kind: 'manual', optional: true },
];

function pickVersion(entry) {
  const v = entry?.versions;
  if (v === undefined || v === null) return null;
  /* Highest SemVer, not `versions[0]`.
     Every index sampled on 2026-12-02 happened to list newest-first, but that
     ordering is nowhere documented and is not this project's contract: one
     index re-sorting its array would have reported "outdated" for a version
     that was in fact the newest listed. Comparing versions is the only form of
     the check that does not depend on someone else's sort order. */
  const values = Array.isArray(v)
    ? v.map((item) => (typeof item === 'string' ? item : item?.version)).filter(Boolean)
    : Object.keys(v);
  if (values.length === 0) return null;
  if (typeof semver === 'undefined' || !values.every((x) => semver.valid(x))) {
    // Unparseable tags (a date-based scheme, a prerelease oddity): fall back to
    // the first entry rather than silently claiming a version.
    return values[0] ?? null;
  }
  return values.reduce((best, x) => (semver.gt(x, best) ? x : best));
}

/** 不同源把版本放在 versions[]、install 命令或 version 字段里。 */
function versionOf(entry) {
  if (!entry) return null;
  const fromVersions = pickVersion(entry);
  if (fromVersions) return fromVersions;
  if (typeof entry.install === 'string') {
    const match = entry.install.match(new RegExp(`${PKG}@(\\d+\\.\\d+\\.\\d+[^\\s"']*)`));
    if (match) return match[1];
  }
  return typeof entry.version === 'string' ? entry.version : null;
}

/** 纯判定函数，供联网复核与 self-test 共用。 */
function classify(entry, latest) {
  if (!entry) return { state: 'absent', ok: false };
  const version = versionOf(entry);
  if (!version) return { state: 'listed@?', ok: false };
  if (version !== latest) return { state: `outdated@${version}`, ok: false };
  return { state: `listed@${version}`, ok: true };
}

/** 从任意索引 JSON（format 1 或 dsh.so 检索 feed）里定位本插件条目。 */
function findEntry(data) {
  const list = Array.isArray(data) ? data : (data?.plugins ?? data?.items ?? data?.entries ?? []);
  if (!Array.isArray(list)) return undefined;
  return list.find((p) => {
    const names = [p?.name, p?.alias, p?.id, p?.title]
      .filter((x) => typeof x === 'string')
      .map((x) => x.toLowerCase());
    return names.some((n) => n === PKG
      || n.endsWith(`/${PKG}`)
      || n.startsWith(`${PKG}-congxiang1994`));
  });
}

function selfTest() {
  const latest = '1.0.6';
  const cases = [
    [{ versions: [{ version: '1.0.6' }] }, 'listed@1.0.6', true, 'single version'],
    [{ versions: [{ version: '1.0.5' }] }, 'outdated@1.0.5', false, 'one behind'],
    [null, 'absent', false, 'not listed'],
    /* The ordering cases: the same content must classify identically whether
       the index lists it newest-first, oldest-first or unordered. */
    [{ versions: [{ version: '1.0.6' }, { version: '1.0.5' }] }, 'listed@1.0.6', true, 'newest first'],
    [{ versions: [{ version: '1.0.5' }, { version: '1.0.6' }] }, 'listed@1.0.6', true, 'oldest first'],
    [{ versions: [{ version: '1.0.4' }, { version: '1.0.6' }, { version: '1.0.5' }] }, 'listed@1.0.6', true, 'unordered'],
    [{ versions: ['1.0.5', '1.0.6'] }, 'listed@1.0.6', true, 'bare strings'],
    [{ versions: { '1.0.6': {} } }, 'listed@1.0.6', true, 'object map'],
    [{ versions: [] }, 'listed@?', false, 'empty list'],
    [{ install: 'dsh plugin --profile web add dsh-qa-mode@1.0.6' }, 'listed@1.0.6', true, 'dsh.so install feed'],
    [{ version: '1.0.5' }, 'outdated@1.0.5', false, 'single version field'],
  ];
  let failed = 0;
  for (const [entry, expectState, expectOk, label] of cases) {
    const r = classify(entry, latest);
    if (r.state !== expectState || r.ok !== expectOk) {
      console.error(`self-test FAIL (${label}): expected ${expectState}/${expectOk}, got ${r.state}/${r.ok}`);
      failed += 1;
    }
  }
  // 注入式：strict 必须能抓到 absent 与 outdated
  const results = cases.map(([entry]) => classify(entry, latest));
  if (!results.some((r) => !r.ok)) {
    console.error('self-test FAIL: injected failures not detected');
    failed += 1;
  }
  // 注入式：判定必须对一份"顺序颠倒但内容正确"的索引给出相同结论。
  const ordered = classify({ versions: [{ version: '1.0.6' }, { version: '1.0.5' }] }, latest);
  const reversed = classify({ versions: [{ version: '1.0.5' }, { version: '1.0.6' }] }, latest);
  if (ordered.state !== reversed.state) {
    console.error(`self-test FAIL: ordering changed the verdict (${ordered.state} vs ${reversed.state})`);
    failed += 1;
  }
  if (failed > 0) {
    console.error(`self-test: ${failed} case(s) failed`);
    process.exit(1);
  }
  console.log(`self-test: ${cases.length} classify cases + 2 injection checks passed`);
  process.exit(0);
}

async function getJson(url) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(25_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastError = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1000));
    }
  }
  throw lastError;
}

async function main() {
  if (process.argv.includes('--self-test')) selfTest();
  const strict = process.argv.includes('--strict');

  let latest;
  try {
    const reg = await getJson(`https://registry.npmjs.org/${PKG}`);
    latest = reg['dist-tags']?.latest;
  } catch (e) {
    console.error(`npm registry unreachable: ${e.message}`);
    process.exit(2);
  }
  if (!latest) {
    console.error('npm registry returned no dist-tags.latest');
    process.exit(2);
  }
  console.log(`npm latest = ${latest}`);

  const results = await Promise.all(SOURCES.map(async (s) => {
    try {
      const data = await getJson(s.url);
      return { s, r: classify(findEntry(data), latest) };
    } catch (e) {
      return { s, error: e.message };
    }
  }));

  let technicalFailures = 0;
  const notOk = [];
  for (const { s, r, error } of results) {
    if (error !== undefined) {
      console.log(`${s.id}. ${s.name.padEnd(28)} unreachable (${error})${s.optional ? ' [optional]' : ''}`);
      if (!s.optional) technicalFailures += 1;
      continue;
    }
    console.log(`${s.id}. ${s.name.padEnd(28)} ${r.state.padEnd(16)} [${s.kind}]`);
    if (!r.ok) notOk.push(`${s.id}:${r.state}`);
  }

  if (technicalFailures > 0) {
    console.error(`${technicalFailures} index(es) unreachable — cannot prove listing state`);
    process.exit(2);
  }
  if (notOk.length > 0) {
    console.log(`not-listed-or-outdated: ${notOk.join(', ')}`);
    if (strict) process.exit(1);
  }
  console.log('index check complete');
}

main().catch((e) => {
  console.error(`fatal: ${e.stack || e.message}`);
  process.exit(2);
});
