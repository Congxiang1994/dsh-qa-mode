#!/usr/bin/env node
/**
 * Measure what a real session actually sends, so the README's numbers can be
 * quoted instead of remembered.
 *
 * The claims this project makes are about request size: how many tools a mode
 * exposes, how many bytes their schemas cost, how long the system prompt is.
 * Those are not properties of the declaration — they are what the Host sent to
 * the model, which depends on the installed profile (host-registered tools, a
 * search plugin adding its own, the model name interpolated into the persona).
 * A number typed into a document therefore drifts silently the moment anything
 * around it changes.
 *
 * This script reads the newest session of each agent preset from the local
 * session logs and prints the measurements in a table. Copy them into the docs
 * with the command and date, and a reader can re-run the same command.
 *
 * Usage:
 *   node scripts/measure.mjs            # newest session per preset
 *   node scripts/measure.mjs --all      # newest session per preset + every preset seen
 *
 * Exit codes: 0 measurements printed; 2 no auditable session found.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zstdDecompressSync } from 'node:zlib'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** Presets the docs quote numbers for, in the order the table prints them. */
const TRACKED = ['standard', 'qa']

/** Split a multi-frame Zstandard log into its frames and decode each one. */
function decompressLog(raw) {
  const MAGIC = Buffer.from([0x28, 0xb5, 0x2f, 0xfd])
  const offsets = []
  for (let index = 0; index <= raw.length - MAGIC.length; index += 1) {
    if (raw[index] === MAGIC[0] && raw[index + 1] === MAGIC[1]
      && raw[index + 2] === MAGIC[2] && raw[index + 3] === MAGIC[3]) offsets.push(index)
  }
  if (offsets.length === 0) return ''
  return Buffer.concat(offsets.map((start, index) =>
    zstdDecompressSync(raw.subarray(start, index + 1 < offsets.length ? offsets[index + 1] : raw.length))))
    .toString('utf8')
}

/** Every session log under the DSH home, newest first. */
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
 * The preset in force at one sequence number.
 *
 * A session keeps its id when the user switches mode, so `session.agentPreset`
 * only says what the session was *created* with. The preset a request actually
 * ran under is the last `agent-preset/selected` recorded before that request,
 * falling back to the creation-time value when the user never switched.
 * @param createdWith - `session.agentPreset`, the creation-time preset.
 * @param selections - `{ seq, preset }` in log order.
 * @param seq - the request's sequence number.
 * @returns the effective preset id, or undefined when the log is too thin.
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
 * Rebuild the effective system prompt from every `system/message` admission.
 *
 * DSH 0.4.0-rc.2 records incremental admissions: a later `system/message` may
 * carry only one replaced section plus a notice, so reading the last message
 * alone measures that delta instead of the prompt the model runs with. Each
 * admission names its sections in `source.sections` (index into `content`,
 * `state: 'active' | 'retired'`); `reset`/`complete` clear earlier sections.
 * Older logs without section metadata fall back to the last message whole.
 * @param rows - parsed session log rows.
 * @returns the active prompt text, or undefined when the log has none.
 */
function effectiveSystemPrompt(rows) {
  const messages = rows.filter(row => row.type === 'system/message')
  if (messages.length === 0) return undefined
  const hasSections = messages.some(row => Array.isArray(row.data?.message?.source?.sections))
  const blocksOf = message => Array.isArray(message?.content)
    ? message.content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
    : undefined
  if (!hasSections) return blocksOf(messages[messages.length - 1]?.data?.message)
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
 * The last request a session sent, attributed to the preset it ran under.
 *
 * The *last* header, not the first: the newest header is the only one that
 * describes what the mode currently sends. Reading the first would report the
 * composition the session was created with, which is exactly what a switched
 * session no longer runs.
 */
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
  const requests = rows.filter(row => row.type === 'request/header')
  const request = requests[requests.length - 1]
  const contexts = { time: { count: 0, maxChars: 0 }, location: { count: 0, maxChars: 0 } }
  for (const row of rows) {
    if (row.type !== 'user/message') continue
    const kind = row.data?.source?.kind
    const slot = kind === 'time-context' ? contexts.time : kind === 'location-context' ? contexts.location : undefined
    if (slot === undefined) continue
    const text = Array.isArray(row.data?.content)
      ? row.data.content.map(block => typeof block?.text === 'string' ? block.text : '').join('\n')
      : ''
    slot.count += 1
    slot.maxChars = Math.max(slot.maxChars, text.length)
  }
  return {
    createdWith: header?.agentPreset,
    agentPreset: request === undefined
      ? header?.agentPreset
      : presetAt(header?.agentPreset, selections, request.seq ?? 0),
    createdAt: header?.createdAt,
    steps: rows.filter(row => row.type === 'step/start').length,
    tools: request?.data?.header?.tools,
    // Rebuild the active sections: since 0.4.0-rc.2 a later system/message may
    // be an incremental section replacement, not a self-contained prompt.
    systemPrompt: effectiveSystemPrompt(rows),
    contexts,
  }
}

/** Bytes of `JSON.stringify` for one tool declaration, as the adapter sends it. */
const toolBytes = tool => Buffer.byteLength(JSON.stringify(tool))

const kb = bytes => `${(bytes / 1024).toFixed(2)} KB`

function main(argv) {
  const all = argv.includes('--all')
  const byPreset = new Map()
  for (const log of sessionLogs()) {
    let entry
    try {
      entry = readSession(log.file)
    } catch {
      continue
    }
    if (typeof entry.agentPreset !== 'string') continue
    // Only sessions that sent a request can be measured.
    if (!Array.isArray(entry.tools) || entry.tools.length === 0) continue
    if (typeof entry.systemPrompt !== 'string') continue
    const bucket = byPreset.get(entry.agentPreset) ?? []
    bucket.push({ log, entry })
    byPreset.set(entry.agentPreset, bucket)
  }

  if (byPreset.size === 0) {
    console.error('measure: no session with a model request found under the DSH home; open a session, ask something, then rerun')
    process.exit(2)
  }

  const presets = all
    ? [...byPreset.keys()].sort()
    : TRACKED.filter(name => byPreset.has(name))
  const missing = TRACKED.filter(name => !byPreset.has(name))

  console.log(`dsh-qa-mode ${JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version} — measured from local sessions`)
  console.log('')
  console.log('| preset | tools | tool schema | system prompt | steps | session |')
  console.log('|---|---|---|---|---|---|')
  for (const preset of presets) {
    const { log, entry } = byPreset.get(preset)[0]
    const bytes = entry.tools.reduce((total, tool) => total + toolBytes(tool), 0)
    console.log(`| ${preset} | ${entry.tools.length} | ${kb(bytes)} | ${entry.systemPrompt.length} chars | ${entry.steps} | ${log.file.split('/').slice(-2, -1)[0].slice(0, 20)} |`)
  }
  console.log('')
  const qa = byPreset.get('qa')?.[0]
  if (qa !== undefined) {
    const sorted = [...qa.entry.tools].sort((left, right) => toolBytes(right) - toolBytes(left))
    console.log('qa tool schema, largest first:')
    for (const tool of sorted) console.log(`  ${String(toolBytes(tool)).padStart(6)}  ${tool.name}`)
    console.log('')
    console.log('qa runtime contexts (largest message per source, including the <system-reminder> frame):')
    for (const [slot, label] of [['time', 'time-context'], ['location', 'location-context']]) {
      const stat = qa.entry.contexts?.[slot]
      console.log(`  ${label.padEnd(16)} ${stat?.count ?? 0}× ${stat?.maxChars ?? 0} chars`)
    }
    console.log('')
  }
  for (const preset of missing) console.error(`measure: no auditable ${preset} session yet; open one and ask a question`)
  if (missing.length > 0) process.exitCode = 0
}

main(process.argv.slice(2))
