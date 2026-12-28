#!/usr/bin/env node
/**
 * 通过 dsh.so 官方「Submit a Plugin」页面提交当前 npm 包。
 *
 * 只做官方页面允许的事：填 npm 包名 → 让页面自带的校验器跑格式校验和安全扫描
 * → 读取页面生成的 registry entry → 点「Submit to dsh.so」由服务端复检。
 * 不直接 POST https://www.dsh.so/api/submit，不手拼 entry。
 *
 *   node scripts/submit-dshso.mjs            # 校验后提交
 *   node scripts/submit-dshso.mjs --check    # 只跑官方校验，不点提交
 *   node scripts/submit-dshso.mjs --dry-run  # 同 --check
 *
 * 依赖本机 Google Chrome / Chromium（可用 CHROME_PATH 指定）。通过 CDP 驱动无头浏览器，
 * 使用临时 user-data-dir 和随机调试端口，结束后关闭并清理。
 */
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import net from 'node:net'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const PKG = pkg.name
const CHECK_ONLY = process.argv.includes('--check') || process.argv.includes('--dry-run')
const SUBMIT_URL = 'https://www.dsh.so/submit/'
const OVERALL_TIMEOUT = 150_000

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean)
  return candidates.find((p) => existsSync(p))
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const srv = net.createServer()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address()
      srv.close(() => resolvePort(port))
    })
  })
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function main() {
  const chromePath = findChrome()
  if (!chromePath) {
    console.error('submit-dshso: Chrome/Chromium not found (set CHROME_PATH). Use https://www.dsh.so/submit/ manually.')
    process.exit(2)
  }
  const port = await freePort()
  const profileDir = mkdtempSync(join(tmpdir(), 'dshso-submit-'))
  const chrome = spawn(chromePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, 'about:blank',
  ], { stdio: 'ignore' })

  let ws
  let exitCode = 1
  const cleanup = () => {
    try { ws?.close() } catch { /* ignore */ }
    try { chrome.kill('SIGTERM') } catch { /* ignore */ }
    try { rmSync(profileDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
  const timer = setTimeout(() => {
    console.error('submit-dshso: timed out')
    cleanup()
    process.exit(2)
  }, OVERALL_TIMEOUT)

  try {
    // wait for the debugging endpoint and a page target
    let target
    for (let i = 0; i < 40 && !target; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()
        target = list.find((t) => t.type === 'page')
      } catch { /* not up yet */ }
      if (!target) await sleep(500)
    }
    if (!target) throw new Error('Chrome debugging endpoint did not come up')

    ws = new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP WebSocket error')) })
    let seq = 0
    const pending = new Map()
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)(msg)
        pending.delete(msg.id)
      }
    }
    const send = (method, params = {}) => new Promise((res) => {
      const id = ++seq
      pending.set(id, res)
      ws.send(JSON.stringify({ id, method, params }))
    })
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.error) throw new Error(JSON.stringify(r.error))
      if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails))
      return r.result?.result?.value
    }
    const waitFor = async (expr, timeout = 90_000) => {
      const t0 = Date.now()
      while (Date.now() - t0 < timeout) {
        try { if (await evaluate(expr)) return true } catch { /* navigation in progress */ }
        await sleep(500)
      }
      return false
    }

    await send('Page.enable')
    await send('Runtime.enable')
    await send('Page.navigate', { url: SUBMIT_URL })
    await waitFor('document.readyState === "complete" && !!document.querySelector("[data-ps-form]")', 60_000)

    // Fill the npm package name and run the page's own checker.
    await evaluate(`(() => {
      const inp = document.querySelector('[data-ps-input]');
      inp.value = ${JSON.stringify(PKG)};
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-ps-form]').requestSubmit();
      return true;
    })()`)

    const ready = await waitFor(`(() => {
      const result = document.querySelector('[data-ps-result]');
      const entry = document.querySelector('[data-ps-entry]');
      const submit = document.querySelector('[data-ps-submit]');
      return result && !result.classList.contains('hidden') && entry && entry.value.trim().length > 0 && submit && !submit.disabled;
    })()`, 120_000)
    if (!ready) throw new Error('official checker did not produce a registry entry')

    const info = await evaluate(`(() => {
      const text = document.querySelector('[data-ps-result]')?.innerText ?? '';
      const errors = document.querySelector('[data-ps-entry-errors]')?.innerText?.trim() ?? '';
      const entry = JSON.parse(document.querySelector('[data-ps-entry]').value);
      return {
        entryId: entry.id, entryName: entry.name, entryErrors: errors,
        formatPass: /FORMAT VALIDATION\\s+Pass/i.test(text.replace(/\\s+/g, ' ')) || /validates against plugin\\.schema\\.json/i.test(text),
        schemaValid: /Validates against plugin\\.schema\\.json/i.test(text),
        securityPass: /SECURITY SCAN\\s+Pass/i.test(text.replace(/\\s+/g, ' ')),
        resultHead: text.slice(0, 400),
      };
    })()`)
    console.log(`submit-dshso: ${PKG}@${pkg.version}`)
    console.log(`  official entry id: ${info.entryId} (name: ${info.entryName})`)
    console.log(`  schema valid: ${info.schemaValid} | format pass: ${info.formatPass} | security pass: ${info.securityPass} | entry errors: ${info.entryErrors || 'none'}`)
    if (info.entryErrors || !info.schemaValid || !info.formatPass || !info.securityPass) {
      console.error('submit-dshso: official checker did not pass; not submitting')
      exitCode = 1
    } else if (CHECK_ONLY) {
      console.log('submit-dshso: check only (--check/--dry-run); not submitting')
      exitCode = 0
    } else {
      await evaluate(`document.querySelector('[data-ps-submit]').click()`)
      let status = ''
      const t0 = Date.now()
      while (Date.now() - t0 < 120_000) {
        await sleep(1500)
        status = (await evaluate(`document.querySelector('[data-ps-submit-status]')?.innerText ?? ''`)).trim()
        if (status && !status.includes('Submitting')) break
      }
      console.log(`  submit status: ${status || '(empty)'}`)
      if (/^✓|Submitted|success/i.test(status)) {
        exitCode = 0
      } else {
        console.error('submit-dshso: submission did not report success; use the official page manually')
        exitCode = 1
      }
    }
  } catch (e) {
    console.error(`submit-dshso: ${e.message}`)
    exitCode = 2
  } finally {
    clearTimeout(timer)
    cleanup()
  }
  process.exit(exitCode)
}

main()
