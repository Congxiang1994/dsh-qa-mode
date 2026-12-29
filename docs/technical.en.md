# Technical design

> The main README says "faster"; this document says how, and how to go further.

## How request size comes down

Every Q&A request carries the full tool schemas and system prompt, so each kilobyte saved is saved again on **every turn**. Six things make the difference:

| Measure | What it does | Effect |
|---|---|---|
| Complete persona | `persona.complete: true` stops inheriting the coding agent's deliverable guidance and file-reference rules | system prompt **11706 → 672** chars (measured on DSH 0.4.0-rc.1 + `dsh-free-search` 1.7.0) |
| Concurrent search | the persona tells the model to put independent searches in one reply; `searchMaxQueries: 10` lets one call cover several sub-facts | total wait tracks the slowest leg, not their sum |
| Tighter search | 8 sources per search, 400 chars of summary each | one search's output bounded near 3 K chars (the default is 10 x 800) |
| Tighter fetch | `fetchMaxOutputChars: 60000`, `fetchTimeoutMs: 45000` | one page capped at ~15 K tokens instead of ~50 K |
| Result pruning | mounts `tool-result-pruner` (8 KB threshold, head and tail kept) | an oversized page body no longer sits verbatim and gets resent every step |
| Native allow-list | the preset mounts its own `tool-registry-native` whose `allow` names only the bundle's 4 tools and `dsh-free-search` 1.7.0's 12 retrieval tools | unlisted host tools and tools from other plugins never reach the request |

## The concurrency boundary

DSH's tool executor already runs a batch of calls in a rolling pool (default 10 in flight), and `web_search` already fetches multiple queries concurrently before merging them. What a preset can control is whether the model **actually** groups those independent calls into one reply — the old persona's "search once, then add one more" wording was what produced the serial feel.

So the change touches the persona prompt and the query cap, plus one small runtime plugin that only supplies the location context; engine configuration is untouched. A later step that depends on an earlier result (search for a URL, then fetch it) still needs separate rounds; that is a boundary, not a defect.

## Why result pruning matters

The host plane disables its own `tool-result-pruner`, so a preset that does not mount one keeps every fetched page verbatim for the rest of the turn. Pruning is model-free and replay-safe: it keeps the head and tail of an oversized result and marks the omission.

## `complete: true` in detail

It leaves tool schemas and runtime contexts alone — working directory, sandbox and approval policy, current time and machine location are still injected; only the prompt sections are replaced. The cost is that the auto-injected engine section goes away, so the persona restates the one rule that mattered there: do not change the engine configuration yourself.

## How heavy the runtime contexts are

There are two: the first request adds 400 characters (~100 tokens), and after that at most one 299-character clock every 10 minutes; the location is injected once per session. Neither touches the system prompt or the tool schemas:

| Source | When it is injected | Size per message (`npm run measure`, including the `<system-reminder>` frame) |
|---|---|---|
| `@deepseek-ai/dsh-time-context` | The first request, then only 10 minutes after the last injection | 299 chars |
| `dsh-qa-mode/location-context` | Once per session, at the first admitted step after a lookup succeeds | 101 chars; a manual location stays within 150 |

The location is not written into the system prompt and adds no persona rule: it enters the session log as a `user` message with a `location-context` source, runtime context like the clock. The system prompt therefore stays at 672 characters and the tool schemas are unchanged. `verify-session` asserts that an updated Q&A session carries both kinds of reminder and that no single one exceeds 340 / 150 characters.

## Measured toolsets

Produced by `npm run measure` from a real local session, not estimated. See [Development](development.md) for how to reproduce it.

| Scenario | Tools | Tool schemas | System prompt |
|---|---|---|---|
| Standard mode | 60 | 54.00 KB | 11706 chars |
| Q&A with `dsh-free-search` 1.7.0 installed (default) | 16 | 12.69 KB | 672 chars |
| Q&A with all 12 free-search tools turned off | 4 | 1.36 KB | 672 chars |
| Q&A keeping only `advanced_search`/`research`/`weather` | 7 | 3.35 KB | 672 chars |

Of the 16, this plugin declares only 4 (`read`, `read_image`, `web_search`, `web_fetch` — 1.36 KB together); 12 come from `dsh-free-search` 1.7.0 (11.33 KB, including the `image_search` added in 1.5.0 at 2.66 KB). Unlisted host tools that used to leak in are filtered out by `tool-registry-native.allow` and never reach the request. `dsh-free-search` 1.7.0 also ships `file_search` (registered by default, 1.09 KB), `parallel_fetch` (default `ask`, requires user approval, 0.38 KB), the toolbox's `extra_search` and the optional `deep_research` extension; they are deliberately not admitted because local repository search, the ask-user approval path and unattended deep research are outside Q&A mode's boundaries, so their schemas never enter the request either.

**The 4-tool row is the floor.** The allow-list is a native registry the preset mounts itself, so unlisted host tools no longer appear; switching off all 12 Free Search tools leaves only the plugin's own four (1.36 KB). Without `dsh-free-search` installed those four are also the default. Older DSH could not exclude those host tools declaratively; the `allow` list in 0.3.0-rc.3+ fixes that.

## Going further: turn off search tools you never use

With `dsh-free-search` 1.7.0 installed, it registers twelve retrieval tools into the host plane; all of them are on this plugin's `allow` list and therefore keep working in Q&A mode. Turn the unused ones off in **Settings → Plugins → Free Search → tool toggles**; their schemas then leave the context entirely:

| Tool | Suggestion | Why |
|---|---|---|
| `web_search` / `web_fetch` | keep | the basics |
| `advanced_search` | keep | the only search with a time filter |
| `research` | keep | one call for a multi-source evidence pack |
| `image_search` | as needed | only for image search or reverse-image questions; the largest schema (2.66 KB) and easy to turn off |
| `platform_search` | as needed | only for in-site content (GitHub, Bilibili, Zhihu…) |
| `weather` | as needed | a dedicated source answers weather better |
| `scholar_citations` / `scholar_fulltext` | as needed | only for citation graphs or open-access full text |
| `multi_search` | optional | overlaps `advanced_search` |
| `cache_search` | optional | pays off only when re-reading the same pages |
| `free_search_test` | optional | a diagnostic, not an answer path |
| `video_search` | optional | answers rarely need video results |
| `domain_search` | optional | vertical lookups, for specialist questions |

Turning off all twelve leaves 4 tools and 1.36 KB — 89% below the default 16 tools and 12.69 KB. Keeping just `advanced_search`, `research` and `weather` gives 7 tools and 3.35 KB, 74% below default, which is usually the sweet spot.
