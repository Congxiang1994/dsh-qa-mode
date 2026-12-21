/**
 * Compact machine-location context for the Q&A preset.
 *
 * The session already gets the current clock from `@deepseek-ai/dsh-time-context`.
 * What a question like "今天天气怎么样" still lacks is where this machine is.
 * This plugin adds exactly one line per session with the country / region / city
 * derived from the machine's public IP, or from `config.location` when the user
 * prefers to state it explicitly (which skips the network entirely).
 *
 * Design constraints:
 *   - one line per session: the location rarely changes, so it is not repeated
 *     on every step like the clock; a `WeakSet` keyed by the session object
 *     keeps it to one injection per live session (a resumed session after a
 *     restart may receive it once more, which is harmless);
 *   - nothing is injected when geolocation fails: a wrong or empty line is
 *     worse than none, and a request must never fail because of this plugin;
 *   - third-party responses are untrusted data: every part is whitespace
 *     collapsed, control characters stripped and length capped before it is
 *     rendered into the reminder;
 *   - no runtime dependencies: the message shape is the plain value
 *     `createUserMessage()` would produce, built locally so the plugin loads
 *     and can be unit-tested without the DSH resolution hooks.
 */

import { randomUUID } from 'node:crypto'

/** Cordis plugin name used by loader diagnostics. */
export const name = 'location-context'

/** The agent registry is what dispatches `agent/pre-step`. */
export const inject = ['agents']

/** Per-provider network timeout. Prefetching at activation hides it in practice. */
export const PROVIDER_TIMEOUT_MS = 2000

/** How long a first request waits for an in-flight prefetch before going without. */
const FIRST_WAIT_MS = 1200

/** After every provider failed, wait this long before trying again (next pre-step). */
const RETRY_AFTER_MS = 60_000

/** Longest rendered location, in characters. */
const MAX_LOCATION_CHARS = 80

/**
 * Free, keyless, JSON geolocation endpoints in preference order.
 *
 * ipip.net is first because it is reachable from mainland China and returns
 * Chinese region names. ip-api is HTTP-only on its free tier but accurate;
 * ipinfo is the HTTPS fallback for networks where either of the first two is
 * blocked. They disagree at city level (an IP is registered where the carrier
 * assigned it), so the first answer is used and the reminder says "approximate".
 */
export const PROVIDERS = [
  {
    id: 'ipip.net',
    url: 'https://myip.ipip.net/json',
    parse(value) {
      if (value?.ret !== 'ok' || !Array.isArray(value?.data?.location)) return undefined
      // [country, province, city, district, isp] — the ISP is not location.
      return value.data.location.slice(0, 4)
    },
  },
  {
    id: 'ip-api.com',
    url: 'http://ip-api.com/json/?lang=zh-CN&fields=status,country,regionName,city',
    parse(value) {
      if (value?.status !== 'success') return undefined
      return [value.country, value.regionName, value.city]
    },
  },
  {
    id: 'ipinfo.io',
    url: 'https://ipinfo.io/json?fields=country,region,city',
    parse(value) {
      if (typeof value !== 'object' || value === null) return undefined
      return [value.country, value.region, value.city]
    },
  },
]

/** Turn untrusted location parts into one bounded, single-line string. */
export function sanitizeLocation(parts) {
  const kept = []
  for (const raw of Array.isArray(parts) ? parts : []) {
    if (typeof raw !== 'string') continue
    // Place names are letters, numbers, marks and a little punctuation. Drop
    // everything else — notably <, > and newlines, so a provider response can
    // never break out of the <system-reminder> frame.
    const cleaned = raw
      .replace(/[^\p{L}\p{N}\p{M}\s,.'’·()-]+/gu, ' ')
      .replace(/\s+/gu, ' ')
      .trim()
      .slice(0, 40)
    if (cleaned !== '' && kept[kept.length - 1] !== cleaned) kept.push(cleaned)
  }
  return kept.join(' ').slice(0, MAX_LOCATION_CHARS).trim()
}

/** Ask the providers in order and return the first usable location, or undefined. */
export async function resolveLocation({
  fetchImpl = globalThis.fetch,
  timeoutMs = PROVIDER_TIMEOUT_MS,
  providers = PROVIDERS,
} = {}) {
  if (typeof fetchImpl !== 'function') return undefined
  for (const provider of providers) {
    try {
      const response = await fetchImpl(provider.url, {
        headers: { accept: 'application/json', 'user-agent': 'dsh-qa-mode/location-context' },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!response?.ok) continue
      const place = sanitizeLocation(provider.parse(await response.json()))
      if (place !== '') return place
    } catch {
      // Timeout, DNS, TLS, malformed JSON: try the next provider.
    }
  }
  return undefined
}

/** The model-facing line, without the `<system-reminder>` frame. */
export function renderLocation(place, { manual = false } = {}) {
  return manual
    ? `Machine location: ${place}`
    : `Approximate machine location (IP geolocation, not GPS): ${place}`
}

/** Deep-freeze a plain value, matching the immutable message contract. */
function deepFreeze(value) {
  if (value !== null && typeof value === 'object') {
    Object.freeze(value)
    for (const key of Object.keys(value)) deepFreeze(value[key])
  }
  return value
}

/** Build the same durable user message `createUserMessage()` produces. */
export function locationMessage(body) {
  return deepFreeze({
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: `<system-reminder>\n${body}\n</system-reminder>` }],
    source: { kind: name, form: 'snapshot', sections: [{ name, text: body }] },
  })
}

/** Resolve with `promise` unless `ms` elapses first or `signal` aborts. */
function waitAtMost(promise, ms, signal) {
  return new Promise((resolve) => {
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const timer = setTimeout(() => finish(undefined), ms)
    const onAbort = () => finish(undefined)
    if (signal.aborted) return finish(undefined)
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(finish, () => finish(undefined))
  })
}

/**
 * Register the pre-step listener for the lifetime of `ctx`.
 * @param ctx - plugin context; the listener is disposed with it.
 * @param config - optional `{ location }` manual override; when set, no request is made.
 */
export function apply(ctx, config = {}) {
  const manual = sanitizeLocation([config?.location])
  const injected = new WeakSet()
  let resolved
  let inflight
  let failedAt = 0

  /** Start (or reuse) the one geolocation request this process needs. */
  const locate = () => {
    if (manual !== '') return Promise.resolve({ place: manual, manual: true })
    if (resolved !== undefined) return Promise.resolve({ place: resolved, manual: false })
    if (inflight !== undefined) return inflight
    if (failedAt !== 0 && Date.now() - failedAt < RETRY_AFTER_MS) return Promise.resolve(undefined)
    inflight = resolveLocation().then((place) => {
      if (place === undefined) {
        failedAt = Date.now()
        return undefined
      }
      resolved = place
      return { place, manual: false }
    }, () => {
      failedAt = Date.now()
      return undefined
    }).finally(() => { inflight = undefined })
    return inflight
  }

  // Start filling the cache when the preset mounts, so the first question does
  // not pay the DNS + TLS cost in the common case.
  void locate()

  ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    const decision = await next()
    if (decision.kind === 'reject' || signal.aborted) return decision
    if (injected.has(agent.session)) return decision
    const found = await waitAtMost(locate(), FIRST_WAIT_MS, signal)
    if (found === undefined || signal.aborted) return decision
    injected.add(agent.session)
    const body = renderLocation(found.place, { manual: found.manual })
    return { ...decision, messages: [...decision.messages, locationMessage(body)] }
  }, { prepend: true })
}
