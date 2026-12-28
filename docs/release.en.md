# Releasing

> One command runs the whole chain. Any step that cannot be proven exits non-zero — "it ran" is not "it shipped". Downstream propagation (registry / npmmirror / indexes) is asynchronous: submit and return, never block waiting for it.

> Standing rule: after every code change, push to `origin`, bump/publish a new version on npm, **submit/sync through each index source's official, actually working channel (see [Index Sources](index-sources.en.md); never hand-roll private API payloads or spam dead threads)**, and update this machine's profile to that exact version without asking again.

## One-command release

```sh
./scripts/release.sh          # patch: 1.0.1 -> 1.0.2
./scripts/release.sh minor    # minor
./scripts/release.sh 1.2.0    # explicit version
```

The script:

1. checks for a clean tree
2. runs `npm run check`, `npm test` and `verify-session --self-test` — **before** touching the version
3. bumps the version (published versions are permanent and cannot be reused) and validates again; on failure it rolls `package.json` back
4. commits, tags `v<version>` and pushes
5. runs `npm publish` (`prepublishOnly` validates once more)
6. does one 8-second probe of the registry (downloadable / `dist-tags.latest`), **without polling**
7. sends one `PUT /-/package/<pkg>/syncs` request to npmmirror, **without waiting for the mirror**
8. runs `npm run submit-indexes` for the channels that actually work (npmmirror sync, dshopen #804), then runs `npm run submit-dshso` to drive dsh.so's official Submit page in headless Chrome (page-side checks + submit, never a direct `/api/submit` POST); dshfind/awesome auto-rebuild from topic/upstream. All non-blocking, never wait on rebuilds
9. prints the local-sync reminder and total elapsed time

Validation moved ahead of the bump for a concrete reason: it used to run after `npm version`, so a failing check left a tree with a changed version number — and the script's very first step rejects a dirty tree. The next run then blocked itself and needed a manual `git checkout`.

Three known traps are handled: npm's `+ package@version` line does not mean the version is immediately downloadable (one short probe, no long sleep loop), npmmirror counts independently rather than proxying (one `PUT /-/package/<pkg>/syncs`, no polling), and an E409 from `npm publish` is checked with a short probe rather than retried blindly (`|| publish_rc=$?` keeps the error output instead of dying silently under `set -e`).

Every npm call passes `--cache` under `$TMPDIR`, because a sandboxed `~/.npm` may be read-only. The token lives only in `~/.dsh/.secrets/npm_token` (mode 600) and is passed through a throwaway userconfig — never in argv or history. For npm-only publishing without commit or verification, use `./scripts/publish.sh`.

## All index sources: submit or follow each source's official channel

The complete memory of URLs, scenarios, submission entries and registration status lives in **[DSH Plugin Market Index Sources](index-sources.en.md)** (Chinese [index-sources.md](index-sources.md)). Groups:

- `awesome-dsh-plugin` upstream YAML (`data/plugins/Congxiang1994__dsh-qa-mode.yml`, PR #18920 merged): upstream re-pulls npm metadata automatically and drives awesome-dsh-plugin.com, dshmarket.com, dsh.works, the `dsh-plugin-catalog` npm/CDN package, pyre-z and other mirrors. Open another PR only when entry fields change; never post per-release nudges on the merged PR.
- dsh.so: the registry/search feed already has our record (L4 install passed, security low), but `market/index.json` lacks the entry. Our mistake: the script hand-built an entry and POSTed directly to `/api/submit`, bypassing the official checker and using a different id/schema; the registry record stayed at 2.1.0. **Official channels only: the [Submit a Plugin](https://www.dsh.so/submit/) page or the issue template in [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions)**; each release runs `npm run submit-dshso` to drive the official page (never a direct API POST), with manual submission through the page as fallback. 2.3.0 was resubmitted through the official page on 2026-12-28.
- dshopen (#804): manual per-version review; replying on the original issue works. dshfind: daily auto-sync from topic (old PR #96 is closed, no PR needed). dpharness and similar mirrors follow upstream.
- xivie-a/dsh-market: manual review; issue #1 is unanswered. The repo's actual path is a PR touching `plugins.txt` + `overrides.json` + `docs/review-log.md`; PR #3 was opened on 2026-12-28 and is awaiting review.
- KUN-NNN: the mirror's own `DSH_VERSIONS` contains only 0.2.x and drops plugins whose `engines.dsh` is `>=0.3.0-rc.4`; Issue #1 was opened on 2026-12-28 — not our submission problem. Sher-ryKarl keeps only the top 120 by popularity and has no submission entry. Three personal indexes are not open to submissions. Stale sources are listed separately.

```sh
npm run indexes                             # print every source's state (absent is a normal state)
node scripts/check-indexes.mjs --strict     # non-zero on any absent / outdated source
node scripts/check-indexes.mjs --self-test  # injected verification of the decision logic, offline
```

Each source reports `listed@<version>`, `outdated@<version>` or `absent`. For `absent`, use the root-cause table in [Index Sources](index-sources.en.md) to classify it as "wrong submission method", "manual review pending", "filtered by design", "indexer threshold/lag" or "personal index not open to submissions" — do not mistake a mirror's filter for our failed submission. **Release success is judged only by npm `dist-tags.latest`; index lag is not a failure.**

The script's exit code separates two outcomes that must not be conflated, and `release.sh` treats them differently:

| Exit | Meaning | What the release does |
|---|---|---|
| 0 | all sources answered | record the state |
| 1 | some source is absent or behind | **not a failure** (indexers rebuild on their own schedule); print the note and continue |
| 2 | a source was unreachable / bad JSON / npm latest unavailable | **exit non-zero**: the listing state is unproven and cannot pass as "shipped" |

Version comparison uses the **highest SemVer** in the `versions` array, not `versions[0]`. The ordering of that array is nowhere documented, and depending on it would turn "the index re-sorted its array" into a false "this version is behind".

`npm run submit-indexes` now performs only the two channels that actually work: npmmirror sync and dshopen #804; dsh.so is handled by `npm run submit-dshso`, which drives the official Submit page (requires schema valid + format Pass + security Pass before clicking submit); all other sources are printed as reminders. **Do not** put dsh.so `/api/submit` direct POSTs, xivie-a#1 nudges, dshfind#96 or awesome #18920 per-release comments back into the script — they either fail the official checker, sit in an unhandled thread, or have been superseded by automatic sync. Before adding any new channel, verify the maintainer's documented/template path and that it actually works; then add it to `scripts/submit-indexes.mjs` and the [project memory](index-sources.en.md).

## A release leaves this machine on the old version

The profile keeps whatever version it installed, so a green release can still leave the app composing the previous preset. After any behaviour-affecting change, replace the local install:

```
plugin_manager  remove_bundle   target: dsh-qa-mode
plugin_manager  install_bundle  target: dsh-qa-mode@<version>
```

The version is not optional: a local directory installs as a `link:` symlink, and a bare name hits `already-installed`. Removing first and then installing an exact version puts the registry's real directory in place. Then check:

- the profile's `package.json` names the version rather than `link:`
- the installed package's own version matches
- `preset-qa` reports `fiberPhase: active`

An open session does not hot-switch — start a new one to run the new preset.

## Wrap-up checklist

Report: version, measured `dist-tags.latest`, npmmirror state, every index source's state, the version installed in the local profile, and the commit hash. Clean up temporary files and background jobs.
