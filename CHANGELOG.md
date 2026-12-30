# Changelog

All notable changes to this project. Versions follow [SemVer](https://semver.org/);
this is a plugin bundle, so the version tracks the declaration and the docs that ship with it.

## [2.5.1] — 2026-12-30

### Added

- **`dsh-free-search` 1.7.4 support.** The preset's native allow-list still admits the same twelve retrieval tools: 1.7.4 adds no tools and changes neither `TOOL_IDS`, the toolbox layout nor the default tool switches (`file_search` stays default on, `parallel_fetch` default `ask`, `toolbox` default off). Its changes are per-session engine/mute switching with one-shot runtime-context notices, prefix-stable prompt refresh, cache and fetch-quality fixes, so no patch row changes. A real QA request on DSH 0.4.0-rc.2 + `dsh-free-search` 1.7.4 stays at 16 tools / 12,995 schema bytes / 672 system-prompt characters, with the 299-char clock and 101-char location reminders; `npm run verify` passes.

### Fixed

- **Incremental `system/message` admissions are rebuilt, not read as the whole prompt.** DSH 0.4.0-rc.2 records a changed prompt section as a `system/message` carrying only that section plus a replacement notice (`source.sections` marks `active` / `retired` and indexes the content block). When `dsh-free-search` 1.7.4 refreshed `free-search:engines` in a running Standard session, `measure.mjs` and `verify-session.mjs` read that delta as the system prompt instead of the 11,612-char effective prompt. Both scripts now fold every admission by section name, honor `reset` / `complete`, skip notice blocks and join active sections in order; the verifier's self-test adds a regression case (24 → 25).

### Changed

- **`dsh-free-search` 1.7.4 baseline across docs and figures.** Re-measured on 2026-12-30: Standard 60 tools / 54.00 KB / 11,612 chars (the free-search prompt section shrank 2,459 → 2,365 chars); Q&A 16 tools / 12,995 bytes (12.69 KB) / 672 chars; clock 299 / location 101. `scripts/validate.mjs` keeps all 16 allowed names unchanged, and the README, architecture, technical and development docs, the request-size figure and the issue template now quote `dsh-free-search` 1.7.4 and plugin version 2.5.1.

## [2.5.0] — 2026-12-30

### Added

- **DSH 0.4.0-rc.2 support, verified against the running release.** A real QA request on DSH 0.4.0-rc.2 with `dsh-free-search` 1.7.0 carries the same 16 tools / 12,995 schema bytes / 672 system-prompt characters, with the 299-char clock and 101-char location reminders; `npm run verify` passes. `engines.dsh` stays `>=0.3.0-rc.4` with no upper bound: 0.4.0-rc.2 keeps every surface this bundle uses (preset row, `persona.complete`, native `allow`, read-only `tool-fs`, tuned `tool-web` bounds, the compaction group and the `agent/pre-step` location listener). The installed upgrade index has no `v0.4.0-rc.1` guide directory, and its `v0.4.0-rc.2` section lists only `new-text-file-permissions` (new `write` / `apply_patch` files request mode 0644); QA mode mounts neither tool, so no runtime change is needed.

### Changed

- **DSH 0.4.0-rc.2 baseline across docs and figures.** Re-measured on 2026-12-30: Standard 60 tools / 54.00 KB / 11,706 chars; Q&A 16 tools / 12,995 bytes (12.69 KB) / 672 chars; clock 299 / location 101. `scripts/validate.mjs` now asserts the range accepts 0.4.0-rc.2 alongside 0.3.0-rc.4 and 0.4.0-rc.1 plus future releases, `scripts/verify-session.mjs` keeps the same budgets under the rc.2 baseline, and the README, architecture, technical and development docs, the request-size figure and the issue template now quote DSH 0.4.0-rc.2 and plugin version 2.5.0.

## [2.4.0] — 2026-12-29

### Added

- **`dsh-free-search` 1.7.0 support.** The preset's native allow-list now admits `image_search`, the upstream image-search tool introduced in 1.5.0 and registered by default in 1.7.0. A real QA request on DSH 0.4.0-rc.1 + `dsh-free-search` 1.7.0 carries 16 tools / 12,995 schema bytes / 672 system-prompt characters, with the 299-char clock and 101-char location reminders. The bundle's own four tools account for 1,395 bytes; the twelve Free Search retrieval tools account for 11,600 bytes. `file_search` (default on), `parallel_fetch` (default `ask`), toolbox `extra_search` and the optional `deep_research` extension remain outside the allow-list because local file search, approval-driven fetches and unattended research are outside Q&A mode.

### Changed

- **`dsh-free-search` 1.7.0 baseline across docs and figures.** Re-measured on 2026-12-29: Standard 60 tools / 54.00 KB / 11,706 chars; Q&A 16 tools / 12,995 bytes (12.69 KB) / 672 chars; clock 299 / location 101. `scripts/verify-session.mjs` raises the schema budget to 14,300 bytes and the tool budget to 17; `scripts/validate.mjs` pins all 16 allowed names. All README, architecture, technical and development docs plus both figures now quote `dsh-free-search` 1.7.0.

## [2.3.0] — 2026-12-28

### Added

- **DSH 0.4.0-rc.1 support, verified against the running release.** A real QA request on DSH 0.4.0-rc.1 with `dsh-free-search` 1.4.10 carries 15 tools / 10,269 schema bytes / 672 system-prompt chars and injects the 299-char clock and 101-char location reminders; `npm run verify` passes. `engines.dsh` stays `>=0.3.0-rc.4` with no upper bound: 0.4.0-rc.1 keeps every surface this bundle uses (preset row, `persona.complete`, native `allow`, read-only `tool-fs`, tuned `tool-web` bounds, the compaction group and the `agent/pre-step` location listener), so the technical floor does not move and 0.3 users are not dropped. `validate.mjs` now asserts the range accepts 0.4.0-rc.1 and pins all read-only `tool-fs` keys, including an explicit `applyPatch: false` (the key still defaults to `edit`); the verifier's measured prompt baseline moves 673 → 672 chars.
- **Full DSH plugin market index memory**: `docs/index-sources.md` / `docs/index-sources.en.md` record every active index source, its scenario, submission entry, registration status and stale sources. `scripts/check-indexes.mjs` now checks every listed active source with parallel fetches, retries, and version extraction from `versions[]`, `install` commands and `version` fields; every release submits/updates manual sources and rechecks the full list.

### Changed

- **DSH 0.4.0-rc.1 baseline across docs and figures.** Measured values move from DSH 0.3.0-rc.4 / free-search 1.2.1 to DSH 0.4.0-rc.1 / free-search 1.4.10 (Standard 46 tools / 42.74 KB / 9,029 chars; Q&A 15 / 10.03 KB / 672 chars). The built-in roster order is Standard 1, Chat 2, PTC 3, Minimal 4, Creator 5, so Q&A at 1.5 still sits between Standard and Chat. 0.4's `latest-reminder` and `working-directory-context` rows used by the Chat preset are deliberately not mounted (`time-context` already covers date, time and zone; Q&A does no workspace work), and free-search's new `file_search` / `parallel_fetch` / toolbox `extra_search` stay outside the allow-list (local repository search and the ask-user approval path are outside the mode). The issue template now asks for 0.4.0-rc.1.
- **Index submissions corrected after a full audit**: `scripts/submit-indexes.mjs` no longer hand-crafts an entry and POSTs it to `dsh.so /api/submit` (the official Submit page validates format, runs the security scan and uses a different id/schema; the direct payload did not refresh the registry record or get the entry into the market index). It also stops per-release comments on xivie-a/dsh-market#1, hikariming/dshfind#96 and awesome-dsh-plugin#18920: xivie-a is manual-review PR-only (PR #3 opened with `plugins.txt` + `overrides.json` + `docs/review-log.md`), dshfind is already listed by daily topic sync (obsolete PR #96 closed), and awesome-dsh-plugin rebuilds from npm automatically. Only npmmirror sync and polang233/dsh-plugin-index#804 remain active channels; failures still do not block a release but now exit non-zero so they are visible. `docs/index-sources.md` / `.en.md` record each absent source's root cause. dsh.so was resubmitted through the official page on 2026-12-28 (format pass, 0 security findings). A new `scripts/submit-dshso.mjs` (`npm run submit-dshso`) drives that official page in headless Chrome — paste `dsh-qa-mode`, wait for schema valid + format Pass + security Pass, then click `Submit to dsh.so`; `--check`/`--dry-run` only validates. Wired into `release.sh` as a non-blocking step, with the page URL printed as fallback.
- **Index source list pruned**: five sources that were only probed, never real submission channels — a version-filtered mirror, a top-120 popularity mirror, and three personal indexes — were removed from `docs/index-sources.md` / `.en.md`, the release/development/repository docs, and `scripts/check-indexes.mjs`. The checker now tracks the remaining 12 active sources; removed sources are no longer checked, submitted, or followed. Active channels stay npmmirror sync, dshopen #804, and the official dsh.so Submit page helper.
- **Non-blocking release**: `scripts/release.sh` no longer polls npm `dist-tags.latest` (up to 36 × 20s + 5s), npmmirror (up to 24 × 20s + 5s), or the index sources. It does one 8-second registry probe, sends one npmmirror sync `PUT`, reports total elapsed time, and leaves index rechecks to `npm run indexes` on demand. Also fixed `set -e` swallowing `npm publish` error output on E409.

- **`engines.dsh` `>=0.3.0-rc.4 <0.4.0-0` → `>=0.3.0-rc.4`.** DSH disables a bundle whose version requirement rejects the running version; with `selectedDefault: qa` in the profile, that also removed the `qa` preset and made every new session fail with `agent-preset/not-found`. Only the technical floor (`tool-registry-native.allow`, added in 0.3.0-rc.3) remains, so DSH upgrades through 0.4 / 1.x keep Q&A mode loaded. `validate.mjs` now pins that floor and rejects any upper ceiling instead of pinning "0.4 untested".

## [2.1.0] — 2026-12-21

### Added

- **One-line machine location context.** The new runtime module
  `location-context.js` is exported as `dsh-qa-mode/location-context` and
  mounted inside the preset. It appends one `user` snapshot per session with
  the country / region / city resolved from the machine's public IP
  (`myip.ipip.net` → `ip-api.com` → `ipinfo.io`, 2 s timeout each, first hit
  wins). All three failing injects nothing; a failed lookup is not retried for
  60 s. `config.location` states a place manually and skips the network.
  Measured: 101 framed characters, injected once per session.
- The current time was already supplied by the shipped
  `@deepseek-ai/dsh-time-context` (299 framed characters per injection,
  refreshed no more than once every 10 minutes). It is unchanged; together the
  two contexts add 400 characters to the first request and nothing to the
  system prompt or tool schemas.
- `npm test` (`scripts/test-location-context.mjs`, 12 cases, offline): provider
  parsing, fallback order, frame-safe sanitising of untrusted provider text,
  one injection per session, manual override without network, and silence on
  failure.

### Changed

- `validate.mjs` pins the `time-context` and `location-context` rows, the
  subpath export, the shipped file and the unit-test entry.
- `verify-session.mjs` now asserts that updated Q&A sessions recorded both
  reminders and that no single reminder exceeds 340 (time) / 150 (location)
  characters; the self-test covers missing and bloated contexts.
- The repository is no longer "zero runtime code": the design rule is now
  declarative by default with `location-context.js` as the single, dependency-
  free runtime module (only `node:crypto`), because no declarative mechanism can
  obtain the machine's location. Docs in both languages were updated.

## [2.0.0] — 2026-12-21

### Breaking

- **Requires DSH `>=0.3.0-rc.4 <0.4.0-0`.** The preset now mounts
  `@deepseek-ai/dsh-tool-registry-native` with `config.allow`, a field added
  in DSH 0.3.0-rc.3; the 0.2 line and 0.3.0-rc.2 or older are no longer
  declared compatible.

### Added

- **Declarative tool allow-list.** The QA preset mounts its own native root
  registry and admits only its own four tools plus `dsh-free-search` 1.2.1's
  eleven retrieval tools (`advanced_search`, `cache_search`, `domain_search`,
  `free_search_test`, `multi_search`, `platform_search`, `research`,
  `scholar_citations`, `scholar_fulltext`, `video_search`, `weather`). Host
  tools that used to leak into every QA request (`create_worktree`,
  `load_workspace_dependencies`, `sidebar_open`, `working_directory`, 2,967
  schema bytes) and unlisted third-party tools are filtered out. Measured on
  DSH 0.3.0-rc.4 with `dsh-free-search` 1.2.1: 15 tools / 10,269 schema bytes;
  without `dsh-free-search` only the preset's 4 tools / 1,395 bytes remain.

### Fixed

- `npm run measure` and `npm run verify` join every text block of the rc.4
  `system/message`; reading only `content[0].text` measured 48 chars of a
  22-block standard prompt instead of the whole prompt.

## [1.3.0] — 2026-12-15

### Changed

- **`engines.dsh` now accepts DSH 0.3.0-rc.2.** The range becomes
  `>=0.2.2-rc.3 <0.3.0-0 || >=0.3.0-rc.2 <0.4.0-0`, keeping the 0.2 line and
  adding the tested 0.3 line. Every mounted package's config schema was
  rechecked against 0.3.0-rc.2: `agent-preset`, `persona`, `tool-fs`,
  `tool-web`, `time-context`, `compaction-basic`, `command-compact` and
  `tool-result-pruner` keep the fields this bundle uses. `tool-fs` now derives
  `applyPatch` from `edit`; this preset sets `edit: false`, so
  `apply_patch` stays absent as before.

## [1.2.0] — 2026-12-02

Adds usage tracking, and with it an honest answer to "is anyone actually using
this?" The npm download count cannot answer that on its own.

### Added

- **`npm run stats`** records download counts and judges whether they are real.
  Mirrors, package indexes and dependency-analysis services fetch every version's
  tarball, and npm counts each fetch; the tell is that downloads come out roughly
  equal across *all* versions, including ones nobody would deliberately install.
  The script measures two things that distinguish the two shapes — the header
  version's share of the week, and the coefficient of variation across versions —
  and says "unclear" when neither is conclusive rather than guessing.
- `--report` reads the accumulated trend without touching the network, `--json`
  emits one snapshot for scripting, `--self-test` proves the verdicts differ on
  synthetic real and mirror distributions (including a case where scaling every
  count by 100 must not change the verdict, since the judgement looks at shape,
  not volume).
- History is written to `~/.dsh/memory/projects/dsh-qa-mode-stats.jsonl`:
  operational data stays out of the public repo and outside the working tree, so
  `release.sh`'s clean-tree gate still passes. Same-day re-runs replace the row.
- GitHub star count is captured alongside, because stars are the one signal a
  mirror cannot inflate.

### Changed

- Documented in both development docs, with the measured comparison that sets the
  thresholds: this package measured cv 0.076 and a 10% header share (mirror
  noise), against 1.471/77%, 2.500/48% and 4.661/69% for three packages with real
  users.
- CI runs the stats self-test.

### Fixed

- **A successful publish could still be reported as a failed one.** `npm publish`
  exits non-zero with E409 for a duplicate version, and it does the same when an
  earlier attempt already staged the tarball — in which case the version really
  is live and only `dist-tags` trails it. 1.2.0 itself hit this: the publish
  printed `+ dsh-qa-mode@1.2.0`, a retry answered "Cannot publish over previously
  staged version", and the release read as failed while the tarball had been
  downloadable for minutes. The script now treats E409 as "check the registry"
  rather than "failed", and separates *downloadable but dist-tag lagging* from
  *not there at all*, because only the second is worth acting on.

## [1.1.2] — 2026-12-02

- Both READMEs close with one line pointing at the repository's star button.
  It sits below the license behind a rule, so it reads as a footnote rather
  than a call to action competing with the content.

## [1.1.1] — 2026-12-02

The README was rewritten as the project's front door: fewer words, two figures
that carry the argument, and no hand-drawn annotations.

### Changed

- **Both READMEs rebuilt around two figures.** The hero shows the mode picker
  (with what Q&A mode mounts and leaves out listed beside it); the second shows
  request size in both modes as bars. The five-row highlights table, the
  collapsible "key numbers" block, the emoji section headers and the star-ask
  section are gone — the figures say it faster.
- **Structure now answers three questions in order**: what the problem is, what
  the mode does about it, and why that is faster. Previously it opened with a
  list of features.
- **The screenshot no longer has a hand-drawn red box and arrow.** The old
  `qa-mode-picker.png` was a real capture with a red rectangle drawn across the
  selected row and an arrow pointing at the composer. Both figures are now
  vector sources (`docs/images/*.svg`) rendered to PNG, so they match the
  README's dark palette and can be edited rather than redrawn.
- **The picker figure quotes the app's real copy** for all five modes, so it
  shows what a user actually sees instead of a paraphrase.
- **The persona length changed 653 → 673 characters** after the time-window rule
  was made conditional in 1.1.0's follow-up; every document, figure and verifier
  budget now says 673.

### Added

- `docs/images/mode-picker.svg` and `docs/images/request-anatomy.svg`, with their
  rendered PNGs. validate checks all four exist, that the READMEs reference the
  PNGs by absolute URL, and that no README links to an SVG source.
- Captions under both figures, so each reads as a figure rather than a stray
  screenshot.

### Removed

- `docs/images/qa-mode-picker.png` (the annotated capture).

## [1.1.0] — 2026-12-02

Correctness and honesty release: the checks now bite, and the numbers in the
docs are measured rather than remembered.

### Fixed

- **`disabled: false` was reported as an error.** `validate.mjs` rejected an
  explicitly enabled plugin row, so a correct declaration could fail the gate.
  Only `disabled: true` is rejected now; `!!js` platform gates stay allowed.
- **`verify-session` audited sessions that had switched away from Q&A.** A
  session keeps its id when its preset changes, and the script read the session's
  creation-time preset together with its *first* request header. Eight sessions
  on the author's machine were created as `qa` and later switched to `standard`,
  and were then reported as 25 forbidden tools plus a bloated prompt. The
  effective preset is now resolved from the last `agent-preset/selected` before
  the request, and the last header and system message are the ones read.
- **The published package shipped scripts that could not run.** `files` included
  `scripts/*.mjs`, which import `yaml` and `semver` from devDependencies; an
  installed copy failed with `ERR_MODULE_NOT_FOUND`. The scripts are no longer
  published, and validate asserts they stay out.
- **A failed validation left a dirty tree.** `release.sh` bumped the version
  before validating, so a failing check left a modified `package.json` that the
  script's own clean-tree gate then rejected on the next run. Validation now runs
  first, and a post-bump failure rolls the version file back.
- **A successful publish could report itself as failed.** `release.sh` polled
  the per-version endpoint and then read `dist-tags.latest` once, with no window
  for the packument to catch up. v1.1.0 itself hit this: it published fine and
  the script still exited with "registry latest is 1.0.11, expected 1.1.0".
  Both conditions are now polled together for up to 180 s.
- **An unreachable index read as a lagging one.** `release.sh` swallowed the
  index checker's exit code entirely. It now distinguishes "unreachable, state
  unproven" (non-zero) from "not yet listed" (a note).
- **Index versions were compared positionally.** `check-indexes.mjs` used
  `versions[0]`, an undocumented ordering assumption; it now compares SemVer.

### Changed

- **`searchMaxResults` 5 → 8.** One call may carry ten queries and results are
  merged before the cap applies, so ten sub-questions shared five sources —
  under one per question. The multi-query guidance in the persona was
  self-defeating at 5.
- **The time-window rule no longer assumes a filtering tool exists.**
  `advanced_search` is only present when `dsh-free-search` is installed; the
  persona now says to prefer a filtering tool when available and otherwise use a
  plain search with an explicit year qualifier.
- **`engines.node` `>=20` → `>=22.15`.** The verifier uses
  `zlib.zstdDecompressSync`, which does not exist on 20.x.
- **`engines.dsh` `>=0.2.2-rc.3 <0.4.0-0` → `>=0.2.2-rc.3 <0.3.0-0`.** The 0.3
  line has never been tested; the old range claimed it anyway.
- **Verifier budgets tightened** to within ~10% of the measured request
  (prompt 3000 → 900 chars, schemas 14000 → 12500 bytes, tools 20 → 18). The old
  ceilings passed a request 3.4 KB heavier than the shipped one.
- **Documentation numbers replaced with measurements.** `44 tools / 42 KB → 8
  tools / 2 KB` and `6.1 K → 1.2 K characters` were all wrong. Measured on DSH
  0.2.2-rc.5: 44 / 39.66 KB / 8286 chars → 17 / 11.15 KB / 653 chars. The
  eight-tool floor is 4.26 KB, not 2.0 KB — the four host-registered tools alone
  cost 2.90 KB and cannot be excluded.
- **The English prompt quote is now checked structurally.** It was only checked
  for existence, so the two languages could drift rule by rule; the check now
  compares rule counts.
- **The prompt is read from the parsed YAML.** The verbatim check used a regex
  counting sixteen spaces, which broke on any indentation edit.
- **`npm publish` cannot skip validation** — `prepublishOnly` runs validate.
- **CI uses `npm ci`** instead of `npm install`.

### Added

- `scripts/measure.mjs` / `npm run measure`: prints tools, schema bytes and
  prompt characters from a real session, so the documented figures are
  reproducible instead of retyped.
- `CHANGELOG.md`, `.editorconfig`, and GitHub issue templates.
- Self-test coverage for preset attribution, budget floors, and index array
  ordering.

### Removed

- `AGENTS.md` is no longer part of the repository. Project-internal agent
  instructions live outside the public repo; `.gitignore` excludes `AGENTS.md`
  and `CLAUDE.md` so they cannot creep back in.

## [1.0.11] — 2026-12-01

- Docs: add the mode-picker screenshot to both main READMEs; validate the file
  exists and is referenced by absolute URL.

## [1.0.10] — 2026-11-27

- Docs: add a "what is this" introduction; fold the technical detail into a
  collapsible block.

## [1.0.9] — 2026-11-26

- Docs: add a GitHub star prompt.

## [1.0.8] — 2026-11-26

- Docs: restructure the README around highlights; split architecture, technical,
  release, development and repository docs into paired files.

## [1.0.7] — 2026-11-26

- Launch independent web searches concurrently in one reply; raise
  `searchMaxQueries` to 10.

## [1.0.6] — 2026-11-26

- Require all five plugin indexes on every release; add `check-indexes.mjs`.

## [1.0.5] — 2026-11-26

- Make local profile sync part of a release.

## [1.0.4] — 2026-11-26

- Place the Q&A mode between Standard and PTC (`order: 1.5`).

## [1.0.3] — 2026-11-26

- Use a complete persona prompt (`complete: true`) to bound the system prompt.

## [1.0.2] — 2026-11-26

- Add the behavioural session verifier.

## [1.0.1] — 2026-11-26

- Tighten search and fetch bounds; mount the tool-result pruner.

## [1.0.0] — 2026-11-26

- First release: a declarative Q&A agent preset for DeepSeek Harness.
