# Development

## Quick start

```sh
npm install
npm run check     # declaration checks: manifest, patch rows, preset plugins, locale, icon, doc references and verbatim prompt
npm test          # unit tests for the runtime module: location-context.js (12 cases, offline, no DSH runtime)
npm run verify    # behavioural check: reads the newest Q&A session for tools, prompt and request budgets
npm run measure   # where the numbers come from: prints tools, schema bytes and prompt characters from a real session
npm run stats     # usage tracking: captures download counts and judges whether they are real or mirror noise
```

All five exit non-zero on failure.

## Four layers of validation

**`npm run check` (`scripts/validate.mjs`)** proves the declaration is well-formed: manifest, patch structure, preset order/plugin list, that `tool-registry-native.allow` is exactly the agreed 16 tool names, locale, icon, `files` and `engines`, and a character-for-character check that the prompt quoted in the Chinese doc matches `cordis.patch.yml`. It cannot prove the declaration produced the promised composition — a preset assembles from whichever rows survived, so a wrong row still installs.

**`npm run verify` (`scripts/verify-session.mjs`)** closes that gap. It reads the **last** `request/header` and system prompt of the newest Q&A session under `~/.dsh/sessions/` and asserts:

- that request really ran the `qa` preset — decided from the last `agent-preset/selected` in the session, not from the preset the session was created with
- read-only tools are present, no write/execute/delegate tool is, and the tool set never exceeds the `allow` list (a host leak such as `create_worktree` fails the run)
- the persona's key rules actually reached the model
- both runtime contexts reached the session log — `time-context` (current time) and `location-context` (machine location, one per session) — and no single reminder exceeds 340 / 150 characters
- the request is inside budget (prompt <= 900 chars, schemas <= 14300 bytes, at most 17 tools)

`npm run verify -- --all` checks every historical Q&A session.

**`npm test` (`scripts/test-location-context.mjs`)** covers the one runtime module, `location-context.js`: provider response parsing, fallback order, keeping untrusted text inside the reminder frame, one injection per session, a manual location making no network call, and no injection and no retry during the cooldown when every provider fails. `fetch` is stubbed; the tests are offline and need no DSH runtime.

The budgets are not guesses: they sit about 10% above what `npm run measure` reports. Change the composition, re-measure, and move both together. The self-test asserts the budget is never below the measured value — a ceiling raised past the real request stops guarding anything. From DSH 0.3.0-rc.4 a system message is stored as one content block per prompt section; from DSH 0.4.0-rc.2 a section change can instead arrive as an incremental `system/message` carrying only the replaced section plus a notice (`source.sections` marks `active` / `retired` and indexes the content block). `measure.mjs` and `verify-session.mjs` rebuild the effective prompt from `source.sections` — honoring `reset` / `complete` and skipping notices — rather than reading the last message or only the first block. `dsh-free-search` 1.7.4 triggers such an incremental message when it refreshes `free-search:engines` in a running Standard session; the self-test carries a regression case for it.

The current measured baseline (2026-12-30, DSH 0.4.0-rc.2 + `dsh-free-search` 1.7.4): Q&A has 16 tools / 12995 schema bytes / 672 system-prompt chars, with a 299-char clock and 101-char location reminder; Standard has 60 tools / 54.00 KB / 11612 chars.

## Where the numbers come from

Every tool count, schema byte figure and prompt length in the README and `docs/` comes from:

```sh
npm run measure
```

It reads real local session logs (not static estimation), prints a table attributed by preset, and lists the largest message per runtime context (clock, location) in Q&A mode. Request size is not a property of the declaration — it is what the host assembled: host-registered tools, whichever search plugins are installed, and the model name interpolated into `{{model}}` all change it. A number typed into a document therefore drifts; a measurement script makes it reproducible.

After editing `cordis.patch.yml`, re-run `npm run measure` and copy the new figures into the README and `docs/technical*.md`.

## Tracking usage

```sh
npm run stats              # capture one snapshot, append to history, print the verdict
npm run stats -- --report  # read the trend from history, no network
npm run stats -- --json    # machine-readable
```

**Do not trust npm's download count directly.** Mirrors, package indexes and
dependency-analysis services fetch every version's tarball, and each fetch is
counted. The result is "every version downloaded about equally" — a healthy
looking number with no real users behind it.

So the script records the total *and* the shape of the version distribution:

| Metric | Meaning | Real users | Mirror noise |
|---|---|---|---|
| header share | share of the week's downloads held by the reference version | high (>=35%) | low (<=20%) |
| cv | coefficient of variation across versions | large (>0.35) | small (<0.35) |

The thresholds come from measurements on 2026-12-02:

| Package | Weekly | Versions | cv | Header share | Actually |
|---|---|---|---|---|---|
| dsh-qa-mode | 2161 | 12 | **0.076** | **10%** | mirror noise |
| dsh-nexttavern | 808 | 5 | 1.471 | 77% | real users |
| dsh-preset-enhance | 884 | 24 | 2.500 | 48% | real users |
| dsh-better-sidebar | 68414 | 46 | 4.661 | 69% | real users |

This plugin's downloads once sat between 160 and 216 for *every* version,
including `0.0.0-stage` — a placeholder that existed for 77 seconds — which
recorded 159 downloads. That is a mirror walking the version matrix, not people.

History lives in `~/.dsh/memory/projects/dsh-qa-mode-stats.jsonl`: project
operational data, kept out of the public repo, and outside the working tree so
`release.sh`'s clean-tree gate still passes. Re-running on the same day replaces
that day's row rather than appending a duplicate. Override with
`--history <path>` or `STATS_HISTORY`.

**The verdict is a heuristic, not proof.** One snapshot is weak evidence; a
two-week trend is not. A persistently low header share with cv around 0.0x means
those downloads are not people; a header share that jumps toward the newest
version means real installs began.

## Injected self-tests

`--self-test` feeds deliberately broken samples to prove the assertions actually bite — an all-green run alone says nothing about whether a check works:

```sh
node scripts/verify-session.mjs --self-test
node scripts/check-indexes.mjs --self-test   # index decision logic, offline
```

The self-tests cover: preset attribution (a session switched mid-way must resolve to the preset its last request ran under), budget floors (a budget below the measured value fails), missing or bloated contexts (dropping the clock or the location, or pushing either past its budget, must fail), and index version comparison (reversing the array must not change the verdict).

`release.sh` runs the verifier's self-test on every release.

## Hard constraints

- **Declarative by default, with one controlled runtime module**: `location-context.js` is the only runtime module and the only runtime file shipped; it imports no npm package (only `node:crypto`) and is mounted by the preset child row `dsh-qa-mode/location-context`. It exists solely because no declarative mechanism can obtain the machine's location — everything else stays in `cordis.patch.yml`. Do not add further runtime modules or dependencies; changing this file requires `npm test`.
- **Do not pin `searchProvider`**: a pinned provider id dangles when that plugin is disabled, making every search fail with `configured web provider is not registered`.
- Keep the `author` field in `package.json` — the plugin market shows it.
- **Do not publish `scripts/` in `files`**: the development scripts import `yaml` and `semver` from devDependencies, so an installed copy would fail with `ERR_MODULE_NOT_FOUND`. Validate asserts this.
- Pass `--cache` under `$TMPDIR` to npm calls; non-interactive scripts must not depend on `.bashrc`.
- **Every code change must be pushed, published, submitted/followed through each index's official channel, and installed locally**: after finishing any code modification, commit and push to `origin`, bump to a version higher than the latest already on npm (published versions are permanent and cannot be reused), and run `./scripts/release.sh` for the full chain (commit + tag + push + `npm publish` + quick registry probe + `npm run submit-indexes` + `npm run submit-dshso`). **Use only each source's official, actually working path** — dsh.so via the official [Submit a Plugin](https://www.dsh.so/submit/) page driven by `npm run submit-dshso` (or manually through the page / submission template; never hand-roll an entry and POST `/api/submit`, and never a direct `/api/submit` POST), dshopen #804 by replying on the original issue, xivie-a via a PR, dshfind/awesome via topic/upstream auto-rebuild (see [Index Sources (project memory)](index-sources.en.md)); submissions are fire-and-forget and never block on rebuilds. Recheck all active sources on the list (currently 12) on demand with `npm run indexes`, and classify absences with the memory file's root-cause table (rebuild lag / expected absence from rankings / manual review pending / wrong submission). Finally follow [Sync the local machine after release](release.en.md#a-release-leaves-this-machine-on-the-old-version) to replace this machine's `dsh-qa-mode` with that exact published version (not `link:` or an older version) and confirm `preset-qa` is `active`. These are standing authorizations — no need to ask again each time. If any step fails (for example `~/.dsh/.secrets/npm_token` is missing), report it plainly; "it ran" is not "it shipped". See [Releasing](release.en.md).

## Documentation structure

The main README covers highlights only; the trade-offs are split by topic under `docs/`:

| Document | Content |
|---|---|
| [Architecture](architecture.en.md) | mode placement, mounted rows, search source, prompt, limitations |
| [Technical design](technical.en.md) | request-size compression, concurrency boundary, tool trimming |
| [Releasing](release.en.md) | release script, indexes, local sync |
| [Index sources](index-sources.en.md) | currently listed DSH market index sources, scenarios, submission entries and status (standing memory) |
| [Development](development.en.md) | this document |
| [Repository layout](repository.en.md) | directory tree and file roles |

Chinese and English docs are maintained in pairs: the Chinese prompt source is compared verbatim, and the English translation is checked for a matching number of rules.
