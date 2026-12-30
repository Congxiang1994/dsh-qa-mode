#!/usr/bin/env node
/**
 * Behavioural verification for the qa preset, read from a real Session log.
 *
 * `validate.mjs` proves the declaration is well-formed. It cannot prove the
 * declaration actually produced the composition it promises — a preset mounts
 * and then behaves as whatever rows survived, so a wrong row set only shows up
 * in a request. This script reads the request header and system prompt the Host
 * actually sent, and checks them against the promises this bundle makes:
 *
 *   - the session ran the `qa` preset;
 *   - the read-only tools are present and every mutating/delegating tool is
 *     absent;
 *   - the persona rules reached the model;
 *   - the two runtime contexts reached the log: the clock (time-context) and
 *     the one-line machine location (location-context), each within its budget;
 *   - the request stayed inside the token budget the preset is tuned for.
 *
 * Usage:
 *   node scripts/verify-session.mjs              # newest completed qa session
 *   node scripts/verify-session.mjs --all        # every qa session
 *   node scripts/verify-session.mjs --self-test  # prove the checks reject bad input
 *
 * Exit codes: 0 every check passed; 1 a check failed; 2 nothing to measure
 * (no qa session, or none created after the patch last changed).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const patchPath = join(root, 'cordis.patch.yml')

/** Tools this preset must expose: its own four, plus whatever host registers. */
const REQUIRED_TOOLS = ['read', 'read_image', 'web_search', 'web_fetch']

/**
 * Every tool the preset's native allow-list admits. Kept in sync with
 * cordis.patch.yml by validate.mjs; observed tools outside this set mean the
 * scoped root registry stopped filtering and host tools are leaking again.
 */
const ALLOWED_TOOLS = new Set([
  'read', 'read_image', 'web_search', 'web_fetch',
  'advanced_search', 'cache_search', 'domain_search', 'free_search_test',
  'image_search', 'multi_search', 'platform_search', 'research', 'scholar_citations',
  'scholar_fulltext', 'video_search', 'weather',
])

/**
 * Tools that must never appear. Each one either mutates state or delegates to
 * another agent — exactly what "asks a question, gets an answer, touches
 * nothing" rules out.
 *
 * `create_worktree`, `load_workspace_dependencies` and `sidebar_open` are not
 * listed here because they can never pass the allow-list check below: the
 * preset-scoped native registry hides every unlisted tool. Leaving them out
 * lets a stale pre-allow-list log report the precise "outside the allow list"
 * failure instead of a vague forbidden-tool one.
 */
const FORBIDDEN_TOOLS = [
  'bash', 'pwsh', 'write', 'edit', 'apply_patch', 'glob', 'grep',
  'job_list', 'job_output', 'job_kill',
  'subagent', 'subagent_fork', 'workflow', 'skill', 'list_agents', 'send_message',
  'todo_write', 'create_goal', 'get_goal', 'update_goal',
  'schedule_create', 'schedule_edit', 'schedule_list', 'schedule_view',
  'present', 'plugin_manager', 'ask_user_question',
]

/** Phrases every assembly of the shipped persona must contain. */
const REQUIRED_PROMPT_PHRASES = [
  '结论先行',
  '把能并行的检索放进同一条回复里同时发起',
  '只有后一步依赖前一步结果时才分轮',
  '不可信外部数据',
  '不写代码',
]

/**
 * Request budgets. These are regression guards, not targets.
 *
 * Measured on DSH 0.4.0-rc.2 with dsh-free-search 1.7.4 mounted
 * (`npm run measure`): 16 tools / 12995 schema bytes / 672 prompt characters.
 * The allow-list removes the four host tools (2967 bytes) the old composition
 * leaked. The ceilings sit just above the measurement so host drift has room
 * but a regression cannot hide. Keep each ceiling within ~10% of the measured
 * value; re-measure after any change and move them together.
 */
const BUDGETS = {
  systemPromptChars: 900,
  toolSchemaBytes: 14300,
  toolCount: 17,
  timeContextChars: 340,
  locationContextChars: 150,
}

/**
 * Last measured against DSH 0.4.0-rc.2 + dsh-free-search 1.7.4 (`npm run
 * measure`): the time reminder is 299 framed chars, the location reminder 101.
 * The self-test asserts the budgets never drop below these values.
 */
const MEASURED = {
  systemPromptChars: 672,
  toolSchemaBytes: 12995,
  toolCount: 16,
  timeContextChars: 299,
  locationContextChars: 101,
}

/**
 * Audit one already-parsed session: its header, request header, and system prompt.
 * @param entry - `{ agentPreset, createdAt, tools, systemPrompt }`; any field may be absent.
 * @param options - `{ patchedAt }`: patch mtime, so a pre-change session skips budgets.
 * @returns failures and the measurements, so a pass still prints what it saw.
 */
export function audit(entry, { patchedAt } = {}) {
  const failures = []
  const notes = []
  // A session whose composition predates the current patch cannot measure it:
  // its log is a faithful record of the old rows. Reporting a budget or
  // allow-list failure from it would blame the wrong revision, so say so.
  const stale = typeof patchedAt === 'number' && typeof entry.createdAt === 'number' && entry.createdAt < patchedAt

  if (entry.agentPreset !== 'qa') {
    failures.push(`session runs preset ${JSON.stringify(entry.agentPreset)}, expected "qa"`)
  }

  const names = Array.isArray(entry.tools) ? entry.tools.map(tool => tool?.name) : undefined
  if (names === undefined) {
    failures.push('no request header: the session never sent a model request')
  } else {
    for (const required of REQUIRED_TOOLS) {
      if (!names.includes(required)) failures.push(`required tool "${required}" is missing`)
    }
    const forbidden = FORBIDDEN_TOOLS.filter(name => names.includes(name))
    if (forbidden.length > 0) failures.push(`forbidden tool(s) present: ${forbidden.join(', ')}`)
    if (!stale) {
      const unlisted = names.filter(name => !ALLOWED_TOOLS.has(name))
      if (unlisted.length > 0) {
        failures.push(`tool(s) outside the preset's allow list: ${unlisted.join(', ')}`)
      }
    }
    const bytes = entry.tools.reduce((total, tool) => total + Buffer.byteLength(JSON.stringify(tool)), 0)
    notes.push(`${names.length} tools, ${bytes} schema bytes`)
  }

  if (typeof entry.systemPrompt !== 'string') {
    failures.push('no system prompt recorded: the persona cannot be checked')
  } else {
    for (const phrase of REQUIRED_PROMPT_PHRASES) {
      if (!entry.systemPrompt.includes(phrase)) failures.push(`system prompt lost the rule containing ${JSON.stringify(phrase)}`)
    }
    notes.push(`${entry.systemPrompt.length} system-prompt characters`)
  }

  if (stale) {
    notes.push('created before the current patch: budget checks not applicable')
  } else if (names !== undefined && typeof entry.systemPrompt === 'string') {
    const bytes = entry.tools.reduce((total, tool) => total + Buffer.byteLength(JSON.stringify(tool)), 0)
    if (entry.systemPrompt.length > BUDGETS.systemPromptChars) {
      failures.push(`system prompt is ${entry.systemPrompt.length} chars, budget ${BUDGETS.systemPromptChars}`)
    }
    if (bytes > BUDGETS.toolSchemaBytes) {
      failures.push(`tool schemas are ${bytes} bytes, budget ${BUDGETS.toolSchemaBytes}`)
    }
    if (names.length > BUDGETS.toolCount) {
      failures.push(`${names.length} tools, budget ${BUDGETS.toolCount}`)
    }
  }

  if (!stale) {
    const contexts = entry.contexts
    if (contexts === undefined) {
      failures.push('no runtime context recorded: expected time-context and location-context reminders')
    } else {
      for (const [key, label] of [['time', 'time-context'], ['location', 'location-context']]) {
        const seen = contexts[key]?.count ?? 0
        const worst = contexts[key]?.maxChars ?? 0
        if (seen === 0) failures.push(`${label} reminder is missing from the session log`)
        const budget = key === 'time' ? BUDGETS.timeContextChars : BUDGETS.locationContextChars
        if (worst > budget) {
          failures.push(`${label} reminder is ${worst} chars, budget ${budget}`)
        }
      }
      notes.push(`contexts: time ${contexts.time?.count ?? 0}×${contexts.time?.maxChars ?? 0} chars, location ${contexts.location?.count ?? 0}×${contexts.location?.maxChars ?? 0} chars`)
    }
  }

  return { failures, notes }
}

/** Locate every session log under the DSH home, newest first. */
function sessionLogs() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const sessions = join(home, 'sessions')
  let workspaces = []
  try {
    workspaces = readdirSync(sessions)
  } catch {
    return []
  }
  const logs = []
  for (const workspace of workspaces) {
    let dirs = []
    try {
      dirs = readdirSync(join(sessions, workspace))
    } catch {
      continue
    }
    for (const dir of dirs) {
      const file = join(sessions, workspace, dir, 'session.v4.jsonl.zstd')
      try {
        logs.push({ file, mtime: statSync(file).mtimeMs })
      } catch {
        // A session still being written, or one from another DSH version.
      }
    }
  }
  return logs.sort((left, right) => right.mtime - left.mtime)
}

/**
 * Decompress a session log.
 *
 * DSH appends JSONL and compresses each append as its own Zstandard frame, so a
 * log is a concatenation of dozens of frames. Node's `zstdDecompressSync` stops
 * after the first one, which would silently reduce a 50-line session to its
 * header line and make every check pass on no data. Split on the frame magic and
 * decode each frame instead.
 * @param raw - the complete `.jsonl.zstd` file bytes.
 * @returns the decoded UTF-8 text of every frame, concatenated.
 */
function decompressLog(raw) {
  const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const offsets = []
  for (let index = 0; index <= raw.length - MAGIC.length; index += 1) {
    if (raw[index] === MAGIC[0] && raw[index + 1] === MAGIC[1] && raw[index + 2] === MAGIC[2] && raw[index + 3] === MAGIC[3]) {
      offsets.push(index)
    }
  }
  if (offsets.length === 0) throw new Error('not a Zstandard stream')
  const parts = offsets.map((start, index) =>
    zstdDecompressSync(raw.subarray(start, index + 1 < offsets.length ? offsets[index + 1] : raw.length)))
  return Buffer.concat(parts).toString('utf8')
}

/**
 * The preset in force at one sequence number.
 *
 * A session keeps its id when the user switches mode, so `session.agentPreset`
 * only records what the session was *created* with. Eight of this machine's qa
 * sessions were created as `qa` and then switched to `standard`; auditing them
 * against the qa persona reported 25 forbidden tools and a 44-tool catalog as if
 * the preset had regressed. The preset a request actually ran under is the last
 * `agent-preset/selected` before it.
 * @param createdWith - `session.agentPreset`.
 * @param selections - `{ seq, preset }` in log order.
 * @param seq - the request's sequence number.
 * @returns the effective preset id, or the creation-time value when never switched.
 */
function presetAt(createdWith, selections, seq) {
  let effective = createdWith
  for (const selection of selections) {
    if (selection.seq > seq) break
    effective = selection.preset
  }
  return effective
}

/**
 * Join every text block of a system message. Since DSH 0.3.0-rc.4 (still true
 * on 0.4.0-rc.2) a prompt is stored as one block per prompt section; reading
 * only `content[0].text` measures the first section instead of the whole
 * prompt. A complete persona such as this preset's is still a single block.
 */
function systemPromptOf(message) {
  const content = message?.content
  if (!Array.isArray(content)) return undefined
  return content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
}

/**
 * Rebuild the effective system prompt from every `system/message` admission.
 *
 * DSH 0.4.0-rc.2 records incremental admissions: once a section is already
 * committed, a later `system/message` carries only that section plus a
 * replacement notice. Measuring only the last message then sizes the delta
 * (a single replaced section), not the prompt the model runs with. Each
 * admission names its sections in `source.sections` (index into `content`,
 * `state: 'active' | 'retired'`); `reset`/`complete` clear earlier sections.
 * Older logs without section metadata are a single self-contained message,
 * so fall back to reading the last one whole.
 * @param rows - parsed session log rows.
 * @returns the active prompt text, or undefined when the log has none.
 */
export function effectiveSystemPrompt(rows) {
  const messages = rows.filter(row => row.type === 'system/message')
  if (messages.length === 0) return undefined
  const hasSections = messages.some(row => Array.isArray(row.data?.message?.source?.sections))
  if (!hasSections) return systemPromptOf(messages[messages.length - 1]?.data?.message)
  const active = new Map()
  for (const row of messages) {
    const message = row.data?.message
    const content = Array.isArray(message?.content) ? message.content : []
    const source = message?.source ?? {}
    const sections = Array.isArray(source.sections) ? source.sections : []
    if (source.reset === true || source.complete === true) active.clear()
    for (const section of sections) {
      if (typeof section?.name !== 'string') continue
      if (section.state === 'retired') {
        active.delete(section.name)
        continue
      }
      const text = content[section.contentIndex]?.text
      if (typeof text !== 'string') continue
      active.set(section.name, {
        name: section.name,
        order: Number.isFinite(section.order) ? section.order : 0,
        text,
      })
    }
  }
  return [...active.values()]
    .sort((left, right) => left.order - right.order || (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
    .map(section => section.text)
    .join('\n')
}

/**
 * Size the two injected runtime contexts by their durable message source.
 * A missing location-context or time-context kind means the plugin never
 * reached the model, which is exactly what this verifier exists to catch.
 */
function contextStats(rows) {
  const stats = {
    time: { count: 0, maxChars: 0 },
    location: { count: 0, maxChars: 0 },
  }
  for (const row of rows) {
    if (row.type !== 'user/message') continue
    const kind = row.data?.source?.kind
    const key = kind === 'time-context' ? 'time' : kind === 'location-context' ? 'location' : undefined
    if (key === undefined) continue
    const text = Array.isArray(row.data?.content)
      ? row.data.content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
      : ''
    stats[key].count += 1
    stats[key].maxChars = Math.max(stats[key].maxChars, text.length)
  }
  return stats
}

/** Parse one session log into the fields {@link audit} reads. */
function readSession(file) {
  const rows = decompressLog(readFileSync(file))
    .split('\n')
    .filter(line => line.trim() !== '')
    .flatMap((line) => {
      try {
        return [JSON.parse(line)]
      } catch {
        return []
      }
    })

  const header = rows.find(row => row.type === 'session')
  const selections = rows
    .filter(row => row.type === 'agent-preset/selected')
    .map(row => ({ seq: row.seq ?? 0, preset: row.data?.agentPreset }))
    .filter(selection => typeof selection.preset === 'string')
  // The LAST request header: it is the composition the mode currently sends.
  // The first one describes whatever the session was created with.
  const requests = rows.filter(row => row.type === 'request/header')
  const request = requests[requests.length - 1]
  return {
    createdWith: header?.agentPreset,
    agentPreset: request === undefined
      ? header?.agentPreset
      : presetAt(header?.agentPreset, selections, request.seq ?? 0),
    createdAt: header?.createdAt,
    tools: request?.data?.header?.tools,
    systemPrompt: effectiveSystemPrompt(rows),
    contexts: contextStats(rows),
  }
}

/**
 * Fixtures that must be rejected, and one that must pass. Injected failures are
 * the only way to know the assertions above actually bite: a check that never
 * fails looks identical to a check that always passes.
 */
function selfTest() {
  const good = {
    agentPreset: 'qa',
    createdAt: 2,
    tools: REQUIRED_TOOLS.map(name => ({ name })),
    systemPrompt: REQUIRED_PROMPT_PHRASES.join(' / '),
    contexts: {
      time: { count: 1, maxChars: MEASURED.timeContextChars },
      location: { count: 1, maxChars: MEASURED.locationContextChars },
    },
  }
  const cases = [
    { name: 'a valid session', entry: good, expect: 0 },
    { name: 'the wrong preset', entry: { ...good, agentPreset: 'standard' }, expect: 1 },
    { name: 'a mutating tool', entry: { ...good, tools: [...good.tools, { name: 'bash' }] }, expect: 1 },
    {
      name: 'a host tool outside the allow list',
      entry: { ...good, tools: [...good.tools, { name: 'create_worktree' }] },
      expect: 1,
    },
    { name: 'a missing read tool', entry: { ...good, tools: [{ name: 'web_search' }] }, expect: 1 },
    { name: 'a lost persona rule', entry: { ...good, systemPrompt: '结论先行' }, expect: 1 },
    { name: 'no request at all', entry: { ...good, tools: undefined }, expect: 1 },
    { name: 'no runtime context', entry: { ...good, contexts: undefined }, expect: 1 },
    {
      name: 'a missing time reminder',
      entry: { ...good, contexts: { ...good.contexts, time: { count: 0, maxChars: 0 } } },
      expect: 1,
    },
    {
      name: 'a missing location reminder',
      entry: { ...good, contexts: { ...good.contexts, location: { count: 0, maxChars: 0 } } },
      expect: 1,
    },
    {
      name: 'a bloated time reminder',
      entry: { ...good, contexts: { ...good.contexts, time: { count: 1, maxChars: BUDGETS.timeContextChars + 1 } } },
      expect: 1,
    },
    {
      name: 'a bloated location reminder',
      entry: { ...good, contexts: { ...good.contexts, location: { count: 1, maxChars: BUDGETS.locationContextChars + 1 } } },
      expect: 1,
    },
    {
      name: 'a bloated prompt',
      entry: { ...good, systemPrompt: `${REQUIRED_PROMPT_PHRASES.join(' ')}${'x'.repeat(BUDGETS.systemPromptChars)}` },
      expect: 1,
    },
    {
      name: 'a bloated tool catalog',
      entry: {
        ...good,
        tools: [
          ...REQUIRED_TOOLS.map(name => ({ name })),
          ...Array.from({ length: 16 }, (_, index) => ({ name: `extra_${index}`, description: 'x'.repeat(1000) })),
        ],
      },
      expect: 1,
    },
    {
      name: 'too many tools',
      entry: {
        ...good,
        tools: [
          ...REQUIRED_TOOLS.map(name => ({ name })),
          ...Array.from({ length: BUDGETS.toolCount }, (_, index) => ({ name: `extra_${index}` })),
        ],
      },
      expect: 1,
    },
  ]

  let failed = 0
  for (const testCase of cases) {
    const { failures } = audit(testCase.entry, { patchedAt: 1 })
    const observed = failures.length === 0 ? 0 : 1
    if (observed !== testCase.expect) {
      console.error(`  FAIL  ${testCase.name}: expected ${testCase.expect === 0 ? 'pass' : 'a failure'}, got ${failures.length === 0 ? 'pass' : failures.join('; ')}`)
      failed += 1
    } else {
      console.log(`  ok    ${testCase.name}${testCase.expect === 1 ? ` (${failures[0]})` : ''}`)
    }
  }

  /* Preset attribution is the other half of the audit: a switched session must
     resolve to the preset its last request ran under, not the one it was
     created with. Eight real sessions on this machine were created as qa and
     switched to standard; before this check they were audited as qa failures. */
  const attributions = [
    { name: 'never switched', createdWith: 'qa', selections: [], seq: 9, expect: 'qa' },
    { name: 'switched to standard before the request', createdWith: 'qa', seq: 9, expect: 'standard', selections: [{ seq: 3, preset: 'standard' }] },
    { name: 'switched back to qa after the request', createdWith: 'standard', seq: 9, expect: 'standard', selections: [{ seq: 20, preset: 'qa' }] },
    { name: 'switched twice, last one wins', createdWith: 'qa', seq: 40, expect: 'qa', selections: [{ seq: 3, preset: 'standard' }, { seq: 30, preset: 'qa' }] },
  ]
  for (const testCase of attributions) {
    const observed = presetAt(testCase.createdWith, testCase.selections, testCase.seq)
    if (observed !== testCase.expect) {
      console.error(`  FAIL  preset attribution — ${testCase.name}: expected ${testCase.expect}, got ${observed}`)
      failed += 1
    } else {
      console.log(`  ok    preset attribution — ${testCase.name}`)
    }
  }

  /* DSH 0.4.0-rc.2 admits incremental system-prompt updates: a later message
     can carry only one replaced section plus a notice. Rebuild the effective
     prompt by section so a delta is never mistaken for the whole prompt. */
  const admissions = [
    { type: 'system/message', data: { message: {
      content: [{ type: 'text', text: 'alpha' }, { type: 'text', text: 'beta' }],
      source: { kind: 'system-prompt', sections: [
        { name: 'a', order: 1, state: 'active', contentIndex: 0 },
        { name: 'b', order: 2, state: 'active', contentIndex: 1 },
      ] },
    } } },
    { type: 'system/message', data: { message: {
      content: [{ type: 'text', text: 'The following replaces the earlier instructions from b.' }, { type: 'text', text: 'beta2' }],
      source: { kind: 'system-prompt', sections: [
        { name: 'b', order: 2, state: 'active', contentIndex: 1, noticeIndex: [0] },
      ] },
    } } },
  ]
  const rebuilt = effectiveSystemPrompt(admissions)
  if (rebuilt !== 'alpha\nbeta2') {
    console.error(`  FAIL  incremental system admissions — expected "alpha\\nbeta2", got ${JSON.stringify(rebuilt)}`)
    failed += 1
  } else {
    console.log('  ok    incremental system admissions rebuild the effective prompt')
  }

  /* Budgets must actually bite. The fixtures above are sized from BUDGETS, so a
     ceiling raised past the real composition would still pass them; assert the
     shipped composition stays under it instead. */
  for (const [field, value] of Object.entries(MEASURED)) {
    if (value > BUDGETS[field]) {
      console.error(`  FAIL  budget ${field} is ${BUDGETS[field]}, below the measured ${value}; it no longer guards anything`)
      failed += 1
    } else {
      console.log(`  ok    budget ${field} ${BUDGETS[field]} >= measured ${value}`)
    }
  }

  if (failed > 0) {
    console.error(`verify-session: ${failed} self-test case(s) did not behave as documented`)
    process.exit(1)
  }
  console.log(`verify-session: ${cases.length + attributions.length + 1 + Object.keys(MEASURED).length} self-test cases behaved as documented`)
}

function main(argv) {
  if (argv.includes('--self-test')) {
    selfTest()
    return
  }

  const patchedAt = statSync(patchPath, { throwIfNoEntry: false })?.mtimeMs
  const all = argv.includes('--all')
  // A qa session with no request proves nothing about the composition: it may
  // be one the user opened and closed, or one still composing. Only sessions
  // that actually sent a model request can be audited, so pick from those and
  // report the skipped ones rather than failing on them.
  const qaSessions = []
  const skippedNoRequest = []
  const skippedSwitched = []
  for (const log of sessionLogs()) {
    let entry
    try {
      entry = readSession(log.file)
    } catch {
      continue
    }
    // `entry.agentPreset` is the preset the LAST request ran under, so a
    // session created as qa and later switched to standard drops out here
    // rather than being audited against a persona it never used.
    if (entry.agentPreset !== 'qa') {
      if (entry.createdWith === 'qa') skippedSwitched.push(log.file.split('/').slice(-2, -1)[0])
      continue
    }
    if (Array.isArray(entry.tools) && entry.tools.length > 0 && typeof entry.systemPrompt === 'string') {
      qaSessions.push({ log, entry })
    } else {
      skippedNoRequest.push(log.file.split('/').slice(-2, -1)[0])
    }
  }
  for (const skipped of skippedNoRequest) {
    console.log(`  skip  ${skipped} — no model request yet`)
  }
  for (const skipped of skippedSwitched) {
    console.log(`  skip  ${skipped} — switched away from qa`)
  }
  if (qaSessions.length === 0) {
    console.error('verify-session: no qa session has sent a model request yet; open one in the app, ask a question, then rerun')
    process.exit(2)
  }

  const selected = all ? qaSessions : qaSessions.slice(0, 1)
  let failed = 0
  for (const { log, entry } of selected) {
    const { failures, notes } = audit(entry, { patchedAt })
    const label = `${log.file.split('/').slice(-2, -1)[0]}`
    if (failures.length === 0) {
      console.log(`  ok    ${label} — ${notes.join(', ')}`)
    } else {
      failed += 1
      console.error(`  FAIL  ${label}`)
      for (const failure of failures) console.error(`          ${failure}`)
    }
  }
  if (failed > 0) {
    console.error(`verify-session: ${failed} session(s) failed`)
    process.exit(1)
  }
  const anyMeasured = selected.some(({ entry }) =>
    !(typeof patchedAt === 'number' && typeof entry.createdAt === 'number' && entry.createdAt < patchedAt))
  if (!anyMeasured) {
    console.error('verify-session: every qa session predates the current patch, so no budget was measured; start a new qa session and rerun')
    process.exit(2)
  }
  console.log(`verify-session: ${selected.length} session(s) match the shipped preset`)
}


// Run only as a program, so the exported audit can be reused by a test harness
// without decompressing this machine's sessions.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2))
}
