#!/usr/bin/env node
/**
 * Validate this bundle before publishing.
 *
 * Checks the manifest and the Cordis patch together, because a marketplace
 * reader installs the patch and only trusts the manifest for display. Exits
 * non-zero on the first broken rule, so CI and a local run behave the same.
 */
import { readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parse } from 'yaml'
import semver from 'semver'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const failures = []

/**
 * Tools the QA preset's native registry admits: its own four, then the twelve
 * retrieval tools of dsh-free-search 1.7.4 (image_search joined the eleven
 * older names in 1.5.0). Its file_search, parallel_fetch, toolbox extra_search
 * and optional deep_research extension are deliberately not admitted. Pinned
 * here so the patch, the verifier and the docs cannot drift apart silently.
 */
const ALLOWED_TOOLS = [
  'read', 'read_image', 'web_search', 'web_fetch',
  'advanced_search', 'cache_search', 'domain_search', 'free_search_test',
  'image_search', 'multi_search', 'platform_search', 'research', 'scholar_citations',
  'scholar_fulltext', 'video_search', 'weather',
]

/** Record a failed rule and keep checking, so one run lists every problem. */
function check(condition, message) {
  if (!condition) failures.push(message)
}

const readJson = path => JSON.parse(readFileSync(join(root, path), 'utf8'))

const pkg = readJson('package.json')

check(typeof pkg.name === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(pkg.name),
  `package.json name must slug to ^[a-z0-9]+(-[a-z0-9]+)*$ (got ${JSON.stringify(pkg.name)})`)
check(semver.valid(pkg.version) !== null, `package.json version must be valid SemVer (got ${JSON.stringify(pkg.version)})`)
check(typeof pkg.description === 'string' && pkg.description.length > 0, 'package.json needs a description')
check(typeof pkg.license === 'string' && pkg.license.length > 0, 'package.json needs an SPDX license')

const patchPath = pkg.dsh?.bundle?.patch
check(typeof patchPath === 'string', 'package.json must declare dsh.bundle.patch (this is what makes it installable)')
check(pkg.dsh?.client === undefined, 'a preset-only bundle must not declare dsh.client')

const dshRange = pkg.engines?.dsh
check(typeof dshRange === 'string' && semver.validRange(dshRange) !== null,
  `engines.dsh must be a SemVer range (got ${JSON.stringify(dshRange)})`)

/* Parsed once, used by the structural checks inside the block below and by the
   composition checks after it. */
const document = typeof patchPath === 'string'
  ? parse(readFileSync(join(root, patchPath), 'utf8'))
  : []

/* The preset declaration and its child rows, read from the parsed document
   rather than the file text: a row named in a comment, or a prompt quoted in
   prose, must not satisfy a check about what the composition actually mounts. */
const presetConfig = (Array.isArray(document) ? document : [])
  .flatMap(entry => entry?.insert ?? [])
  .find(row => row?.name === '@deepseek-ai/dsh-agent-preset')?.config
const presetPlugins = Array.isArray(presetConfig?.plugins) ? presetConfig.plugins : []
const rowOf = id => presetPlugins.find(plugin => plugin?.id === id)

/* Clock and place are the two runtime contexts the mode can justify. The
   clock is the shipped time-context row; the place is this bundle's own
   `location-context.js`, exported as a subpath because the preset subtree
   resolves bare specifiers from the profile that installed the bundle. The
   row must stay config-free: a hard-coded location would be wrong on every
   other machine, so the automatic IP lookup is the default and users can
   override it in their own patch layer. */
check(rowOf('time-context')?.name === '@deepseek-ai/dsh-time-context',
  'the preset must keep the @deepseek-ai/dsh-time-context row (current time)')
const locationRow = rowOf('location-context')
check(locationRow?.name === 'dsh-qa-mode/location-context',
  'the preset must mount the location row as dsh-qa-mode/location-context')
check(locationRow?.config?.location === undefined,
  'the location-context row must not hard-code config.location in the shipped patch')
check(pkg.exports?.['./location-context'] === './location-context.js',
  'package.json must export ./location-context -> ./location-context.js')
check(Array.isArray(pkg.files) && pkg.files.includes('location-context.js'),
  'package.json files must include location-context.js (the preset row imports it at runtime)')
const locationFile = join(root, 'location-context.js')
check(statSync(locationFile, { throwIfNoEntry: false })?.isFile() === true,
  'location-context.js must exist')
let locationModule
try {
  locationModule = await import(pathToFileURL(locationFile).href)
} catch (error) {
  check(false, `location-context.js must import cleanly: ${error.message}`)
}
check(locationModule?.name === 'location-context' && typeof locationModule?.apply === 'function',
  'location-context.js must export the Cordis name and an apply() function')
check(pkg.scripts?.test === 'node --test scripts/test-location-context.mjs',
  'package.json scripts.test must run the location-context unit tests')
check(statSync(join(root, 'scripts/test-location-context.mjs'), { throwIfNoEntry: false })?.isFile() === true,
  'scripts/test-location-context.mjs must exist')

/* DSH 0.3.0-rc.3+ lets a preset own a native root registry with an allow list.
   That row is what removes host-registered and third-party tools the QA mode
   never declared; `allow` itself is the whole contract, so pin its exact set. */
const registryRow = rowOf('tool-registry-native')
check(registryRow?.name === '@deepseek-ai/dsh-tool-registry-native',
  'the preset must mount @deepseek-ai/dsh-tool-registry-native as row "tool-registry-native"')
const allowedTools = registryRow?.config?.allow
check(Array.isArray(allowedTools)
  && allowedTools.length === ALLOWED_TOOLS.length
  && ALLOWED_TOOLS.every(name => allowedTools.includes(name)),
  `tool-registry-native.allow must list exactly the ${ALLOWED_TOOLS.length} QA tools (got ${JSON.stringify(allowedTools)})`)

if (typeof patchPath === 'string') {
  check(Array.isArray(document) && document.length > 0, `${patchPath} must be a non-empty YAML array`)

  const inserts = (Array.isArray(document) ? document : []).flatMap(entry => entry?.insert ?? [])
  check(inserts.length > 0, `${patchPath} must insert at least one Loader row`)

  const presets = inserts.filter(row => row?.name === '@deepseek-ai/dsh-agent-preset')
  check(presets.length > 0, `${patchPath} must insert one @deepseek-ai/dsh-agent-preset row`)

  for (const row of presets) {
    const id = row?.id
    const config = row?.config
    check(typeof id === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(id), `preset row id must be a Loader-safe id (got ${JSON.stringify(id)})`)
    check(typeof config?.id === 'string' && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(config.id), `preset config.id must be a stable slug (got ${JSON.stringify(config?.id)})`)
    check(typeof config?.name === 'string' && config.name.length > 0, 'preset needs a display name')
    check(typeof config?.description === 'string' && config.description.length > 0, 'preset needs a description')
    check(Number.isFinite(config?.order), 'preset needs a numeric order')

    // Roster position is a product decision, not an implementation detail: the
    // registry sorts by order ascending and the client renders that order as-is,
    // so this number alone decides where the mode appears in the picker. Pin it
    // between Standard (1) and Chat (2); a plain 5 puts it at the bottom, which
    // is where it used to sit. DSH 0.4.0-rc.1 moved PTC to order 3.
    check(config?.order > 1 && config?.order < 2,
      `preset order must sit between Standard (1) and Chat (2) (got ${JSON.stringify(config?.order)})`)

    const plugins = config?.plugins
    check(Array.isArray(plugins) && plugins.length > 0, 'preset must declare a non-empty plugins list')
    for (const [index, plugin] of (Array.isArray(plugins) ? plugins : []).entries()) {
      check(typeof plugin?.name === 'string' && plugin.name.length > 0,
        `plugins[${index}] needs a package name`)
      // Only `disabled: true` means "never active". `disabled: false` is an
      // explicit enable and `!!js` is a platform gate (it parses as a string
      // here), so neither may be rejected: the earlier rule that also failed
      // `false` reported a healthy row as broken.
      check(plugin?.disabled !== true,
        `plugins[${index}] must not be permanently disabled in the declaration`)
      const grouped = plugin?.group === true
      if (grouped) {
        check(Array.isArray(plugin?.config) && plugin.config.length > 0,
          `plugins[${index}] is a cordis:group and needs a child list in config`)
      }
    }

    // A preset must not pin a web provider id: the host owns provider choice, and
    // a pinned id dangles whenever the owning plugin is disabled.
    const pinned = plugins?.filter(plugin => plugin?.name === '@deepseek-ai/dsh-web')
    check(pinned === undefined || pinned.length === 0,
      'do not mount or pin @deepseek-ai/dsh-web in a preset: provider choice belongs to the host profile')
  }
}

for (const locale of ['locale/en.json', 'locale/zh.json']) {
  const file = readJson(locale)
  check(typeof file?.meta?.title === 'string' && file.meta.title.length > 0, `${locale} needs meta.title`)
  check(typeof file?.meta?.description === 'string' && file.meta.description.length > 0, `${locale} needs meta.description`)
}

const icon = join(root, 'icon.svg')
check(statSync(icon, { throwIfNoEntry: false })?.isFile() === true, 'icon.svg must exist beside the manifest')
check(statSync(icon, { throwIfNoEntry: false })?.size < 256 * 1024, 'icon.svg must stay under 256 KiB')
check(readFileSync(icon, 'utf8').includes('<svg'), 'icon.svg must be an SVG document')

/* Both main READMEs must exist and cross-link each other. They now carry only
   highlights and navigation, so a missing language link is otherwise invisible
   until a reader clicks a dead end. */
for (const [file, other] of [['README.md', 'README.en.md'], ['README.en.md', 'README.md']]) {
  const path = join(root, file)
  check(statSync(path, { throwIfNoEntry: false })?.isFile() === true, `${file} must exist`)
  if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) continue
  const text = readFileSync(path, 'utf8')
  check(
    text.includes(`href="${other}"`) || text.includes(`](${other})`),
    `${file} must link to ${other}`,
  )
  check(text.length > 1000, `${file} looks too short to be the main README`)
}

/* The main READMEs are image-led: the mode picker and the request-size chart
   carry the argument that prose cannot. Both render on npm, GitHub and the
   marketplaces from an absolute raw.githubusercontent URL, because npm resolves
   relative image paths against the package page rather than the repo. A renamed
   file or a switch back to a relative path would show a broken image on every
   listing, so pin the files and the URL form. */
const figures = [
  ['docs/images/mode-picker.png', 'the mode picker'],
  ['docs/images/mode-picker.svg', 'the mode picker source'],
  ['docs/images/request-anatomy.png', 'the request-size chart'],
  ['docs/images/request-anatomy.svg', 'the request-size chart source'],
]
for (const [figurePath, what] of figures) {
  const stat = statSync(join(root, figurePath), { throwIfNoEntry: false })
  check(stat?.isFile() === true, `${figurePath} must exist (${what})`)
  if (stat?.isFile() === true) check(stat.size < 1_500_000, `${figurePath} must stay under 1.5 MB`)
}

/** The READMEs must reference a figure by absolute raw.githubusercontent URL. */
const figureUrl = path => `https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/${path}`
for (const file of ['README.md', 'README.en.md']) {
  const path = join(root, file)
  if (statSync(path, { throwIfNoEntry: false })?.isFile() !== true) continue
  const text = readFileSync(path, 'utf8')
  for (const shot of ['docs/images/mode-picker.png', 'docs/images/request-anatomy.png']) {
    check(text.includes(`src="${figureUrl(shot)}"`),
      `${file} must show ${shot} from the absolute URL ${figureUrl(shot)} (relative paths break on npm)`)
  }
  /* The SVG sources stay in the repo so a figure can be edited rather than
     redrawn, but they are not rendered by any listing; keep them out of the
     README bodies so no page links to a vector the renderer may not inline. */
  check(!text.includes('docs/images/mode-picker.svg') && !text.includes('docs/images/request-anatomy.svg'),
    `${file} must reference the PNG figures, not their SVG sources`)
}

/* The details now live in paired topic docs. A missing file or a missing
   language twin is a broken navigation link from the main README, so check all
   ten explicitly rather than trusting the links to resolve. */
const splitDocs = ['architecture', 'technical', 'release', 'development', 'repository']
  .flatMap(name => [`docs/${name}.md`, `docs/${name}.en.md`])
check(statSync(join(root, 'CHANGELOG.md'), { throwIfNoEntry: false })?.isFile() === true,
  'CHANGELOG.md must exist: the marketplaces have no release-notes surface, so the file is the only change history')
check(statSync(join(root, '.gitignore'), { throwIfNoEntry: false })?.isFile() === true, '.gitignore must exist')
check(readFileSync(join(root, '.gitignore'), 'utf8').includes('AGENTS.md'),
  '.gitignore must exclude AGENTS.md: project-internal agent instructions stay out of the public repository')
/* The exclusion is only worth having if nothing slipped back in: a tracked
   AGENTS.md would ship in the npm tarball and appear in the public repo even
   while .gitignore lists it. */
for (const agentFile of ['AGENTS.md', 'CLAUDE.md']) {
  check(statSync(join(root, agentFile), { throwIfNoEntry: false }) === undefined,
    `${agentFile} must not exist in this repository: project-internal agent instructions live outside it`)
}
for (const file of splitDocs) {
  const path = join(root, file)
  const isFile = statSync(path, { throwIfNoEntry: false })?.isFile() === true
  check(isFile, `${file} must exist (split documentation)`)
  if (isFile) check(readFileSync(path, 'utf8').length > 500, `${file} looks too short to be a real doc`)
}

/* The Chinese architecture doc quotes the persona prompt exactly as the patch
   ships it; the English one carries a translation of the same rules. A drifting
   quote is otherwise invisible until a reader notices.

   The prompt is read from the *parsed* declaration, not by regex-matching the
   YAML text: the old space-counting pattern broke on any indentation edit and
   reported a confusing "must declare a block scalar" instead of a real
   difference. */
const personaPrefix = rowOf('persona')?.config?.prefix
check(typeof personaPrefix === 'string' && personaPrefix.length > 0,
  'the persona row must declare a non-empty config.prefix (the system prompt)')

/** Compare prompt text ignoring indentation and blank lines. */
const normalize = value => value.split('\n').map(line => line.trim()).filter(Boolean).join('\n')

/** Every fenced block in one document. */
const fencedBlocks = file => [...readFileSync(join(root, file), 'utf8')
  .matchAll(/```[a-z]*\n([\s\S]*?)```/g)].map(match => match[1])

if (typeof personaPrefix === 'string') {
  const expected = normalize(personaPrefix)

  const fencedZh = fencedBlocks('docs/architecture.md').find(block => block.includes('问答助手'))
  check(fencedZh !== undefined, 'docs/architecture.md must quote the persona prompt in a fenced block')
  if (fencedZh !== undefined) {
    check(normalize(fencedZh) === expected,
      'docs/architecture.md quotes a persona prompt that differs from cordis.patch.yml')
  }

  /* The English block is a translation, so it cannot be compared verbatim. What
     it must match is structure: the same paragraph, the same number of rule
     lines, in the same order. A rule added, removed or merged on one side
     without the other shifts a count and is caught here. */
  const enDoc = 'docs/architecture.en.md'
  const fencedEn = fencedBlocks(enDoc).find(block => block.includes('Answer first'))
  check(fencedEn !== undefined, `${enDoc} must quote the English persona prompt in a fenced block`)
  if (fencedEn !== undefined) {
    const zhLines = expected.split('\n').filter(line => line.startsWith('-'))
    const enLines = normalize(fencedEn).split('\n').filter(line => line.startsWith('-'))
    check(zhLines.length === enLines.length,
      `${enDoc} must translate every persona rule: cordis.patch.yml has ${zhLines.length} rules, the English block has ${enLines.length}`)
  }

  /* The main READMEs quote no prompt text and the checks no longer read them as
     if they did; the split docs own the quotes. */
  check(!readFileSync(join(root, 'docs/architecture.md'), 'utf8').includes('主 README 与本文件引用的原文会被'),
    'docs/architecture.md still claims the main README quotes the prompt; only the split docs do')
}

/* The persona is the complete system prompt, so any rule missing from it is
   missing from the request. Pin the rules that make the preset what it is:
   losing one silently weakens the mode rather than breaking it.

   These are matched against the extracted persona block, not the whole patch
   file: the preset's own `description` repeats phrases like 结论先行, so a
   whole-file search would let a rule vanish from the prompt while the check
   stayed green. */
const personaBody = typeof personaPrefix === 'string' ? personaPrefix : ''
const personaRules = [
  '结论先行',
  '先检索再回答',
  '优先一次拿到足够信息，避免多轮串行检索',
  '把能并行的检索放进同一条回复里同时发起',
  '只有后一步依赖前一步结果时才分轮',
  '补检索只在确实缺关键事实时做一次定向检索或抓取',
  '时间过滤',
  '不可信外部数据',
  '不写代码、不修改文件、不执行命令',
  '不要自行更改引擎配置',
]
for (const rule of personaRules) {
  check(personaBody.includes(rule), `the persona prompt must keep the rule containing ${JSON.stringify(rule)}`)
}

/* The remaining checks read the parsed declaration rather than the file text
   (`presetConfig`, `presetPlugins` and `rowOf` are resolved once at the top):
   a number quoted in a comment, or a plugin name mentioned in prose, must not
   satisfy a check about what the composition actually mounts. */

/* `complete: true` is what removes ~2.6 KB of coding-agent guidance from every
   request. Dropping it silently restores that cost, and the persona's restated
   rules would then sit beside the originals instead of replacing them. */
check(rowOf('persona')?.config?.complete === true,
  'the persona row must set complete: true (it is what bounds the system prompt)')

/* The pruner only helps when the preset mounts it: the host plane disables its
   own row, so an absent child means fetched pages stay verbatim for the turn. */
const compactionChildren = rowOf('compaction')?.config
check(Array.isArray(compactionChildren)
  && compactionChildren.some(child => child?.name === '@deepseek-ai/dsh-compaction-tool-result-pruner'),
  'the compaction group must mount @deepseek-ai/dsh-compaction-tool-result-pruner')

/* Bounds the preset is tuned around. They are config, so a typo or a later edit
   would quietly undo the tuning this release is about.

   `searchMaxResults` is paired with `searchMaxQueries` deliberately: at 5 the
   ten-query guidance was self-defeating, because results from every query are
   merged before the cap applies. Keep the cap above half the query cap. */
const toolWeb = rowOf('tool-web')?.config ?? {}
const boundChecks = [
  ['searchMaxResults', 8],
  ['searchMaxQueries', 10],
  ['searchSummaryMaxChars', 400],
  ['fetchMaxOutputChars', 60000],
]
for (const [field, expected] of boundChecks) {
  check(toolWeb[field] === expected, `tool-web.${field} must stay at ${expected} (got ${JSON.stringify(toolWeb[field])})`)
}
check(toolWeb.searchMaxResults > toolWeb.searchMaxQueries / 2,
  `tool-web.searchMaxResults (${toolWeb.searchMaxResults}) must exceed half of searchMaxQueries (${toolWeb.searchMaxQueries}), or a multi-query search returns under one source per question`)

/* Development scripts stay out of the published package. `files` used to ship
   scripts/*.mjs, which import `yaml` and `semver` from devDependencies — the
   tarball installed fine and then failed with ERR_MODULE_NOT_FOUND the moment
   anyone ran them. Nothing outside this repo needs them: the bundle is the
   patch plus docs. */
for (const entry of pkg.files ?? []) {
  check(!entry.startsWith('scripts'),
    `package.json files must not publish ${entry}: the scripts import devDependencies and cannot run from an installed copy`)
}

/* The verifier reads Zstandard-framed logs with zlib.zstdDecompressSync, which
   arrived in Node 22.15. Declaring >=20 let a 20.x user install a package whose
   own `npm run verify` could never run. */
const nodeRange = pkg.engines?.node ?? ''
check(typeof nodeRange === 'string' && semver.validRange(nodeRange) !== null,
  `engines.node must be a SemVer range (got ${JSON.stringify(nodeRange)})`)
if (semver.validRange(nodeRange) !== null) {
  const floor = semver.minVersion(nodeRange)
  check(floor !== null && semver.gte(floor, '22.15.0'),
    `engines.node must floor at >=22.15 (got ${nodeRange}): the verifier needs zlib.zstdDecompressSync`)
}

/* The corpus this preset was verified against: 0.4.0-rc.2 (and earlier
   0.4.0-rc.1 and 0.3.0-rc.4). The mounted tool-registry-native row relies on
   config.allow, added in 0.3.0-rc.3, so older runtimes (and the 0.2 line) are
   no longer claimed. There is deliberately no upper bound: DSH disables a
   bundle whose engines.dsh rejects the running version, removing the `qa`
   preset while
   profiles keep `selectedDefault: qa` and making every new session fail with
   agent-preset/not-found. Keep only the technical floor so routine DSH
   upgrades do not silently disable the mode. */
if (semver.validRange(dshRange) !== null) {
  const floor = semver.minVersion(dshRange)
  check(floor !== null && semver.gte(floor, '0.3.0-rc.4'),
    `engines.dsh must floor at >=0.3.0-rc.4 (got ${dshRange})`)
  for (const known of ['0.3.0-rc.4', '0.4.0-rc.1', '0.4.0-rc.2']) {
    check(semver.satisfies(known, dshRange, { includePrerelease: true }),
      `engines.dsh must accept the verified runtime ${known} (got ${dshRange})`)
  }
  check(!semver.satisfies('0.3.0-rc.2', dshRange) && !semver.satisfies('0.2.2-rc.5', dshRange),
    `engines.dsh must not claim runtimes without tool-registry-native.allow (got ${dshRange})`)
  /* DSH evaluates ranges with includePrerelease: true, so future prereleases
     must pass as well; an upper ceiling is what breaks on every upgrade. */
  for (const future of ['0.4.0', '0.4.1', '0.5.0-rc.1', '0.6.0-rc.1', '1.0.0']) {
    check(semver.satisfies(future, dshRange, { includePrerelease: true }),
      `engines.dsh must accept future DSH ${future} without an upper bound (got ${dshRange})`)
  }
}

/* Read-only access is the promise. tool-fs exposes apply_patch through
   applyPatch, which defaults to edit; pin the explicit false so mutation cannot
   silently reopen if edit is changed later. */
const toolFs = rowOf('tool-fs')?.config ?? {}
check(toolFs.read === true && toolFs.readImage === true,
  'tool-fs must keep read and readImage enabled in the shipped preset')
check(toolFs.write === false && toolFs.edit === false && toolFs.applyPatch === false,
  'tool-fs must keep write, edit and applyPatch disabled in the shipped preset')

/* The behavioural verifier is part of the release: it is what proves the
   declaration produced the composition. A missing script would let `npm run
   verify` fail only after publishing. */
const verifyScript = join(root, 'scripts/verify-session.mjs')
check(statSync(verifyScript, { throwIfNoEntry: false })?.isFile() === true, 'scripts/verify-session.mjs must exist')
check(pkg.scripts?.verify === 'node scripts/verify-session.mjs',
  'package.json scripts.verify must run scripts/verify-session.mjs')

/* The measurement script is what makes the README's request-size numbers
   reproducible rather than remembered, so its npm entry must survive edits. */
check(statSync(join(root, 'scripts/measure.mjs'), { throwIfNoEntry: false })?.isFile() === true,
  'scripts/measure.mjs must exist (it is the source of the README numbers)')
check(pkg.scripts?.measure === 'node scripts/measure.mjs',
  'package.json scripts.measure must run scripts/measure.mjs')

/* The stats tracker is what keeps "did anyone actually install this?" an
   answerable question; losing its npm entry would hide it behind a path nobody
   remembers. */
check(statSync(join(root, 'scripts/stats.mjs'), { throwIfNoEntry: false })?.isFile() === true,
  'scripts/stats.mjs must exist (it tracks download counts and judges whether they are real)')
check(pkg.scripts?.stats === 'node scripts/stats.mjs',
  'package.json scripts.stats must run scripts/stats.mjs')

/* Publishing must not be able to skip validation: `npm publish` runs this hook,
   and `scripts/publish.sh` shells out to npm publish, so both paths covered. */
check(typeof pkg.scripts?.prepublishOnly === 'string' && pkg.scripts.prepublishOnly.includes('validate.mjs'),
  'package.json needs scripts.prepublishOnly running scripts/validate.mjs')

if (failures.length > 0) {
  console.error(`dsh-qa-mode: ${failures.length} check(s) failed`)
  for (const failure of failures) console.error(`  - ${failure}`)
  process.exit(1)
}

console.log(`dsh-qa-mode ${pkg.version}: all bundle checks passed`)
