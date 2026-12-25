# Releasing

> One command runs the whole chain. Any step that cannot be proven exits non-zero — "it ran" is not "it shipped". Downstream propagation (registry / npmmirror / indexes) is asynchronous: submit and return, never block waiting for it.

> Standing rule: after every code change, push to `origin`, bump/publish a new version on npm, **actively re-publish to every index source (regardless of whether it auto-pulls npm latest)**, and update this machine's profile to that exact version without asking again.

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
8. runs `npm run submit-indexes` to actively re-publish the new version to every index source with a public entry (**never skipping a source because it auto-pulls npm latest**); submission is fire-and-forget and never blocks on rebuilds
9. prints the local-sync reminder and total elapsed time

Validation moved ahead of the bump for a concrete reason: it used to run after `npm version`, so a failing check left a tree with a changed version number — and the script's very first step rejects a dirty tree. The next run then blocked itself and needed a manual `git checkout`.

Three known traps are handled: npm's `+ package@version` line does not mean the version is immediately downloadable (one short probe, no long sleep loop), npmmirror counts independently rather than proxying (one `PUT /-/package/<pkg>/syncs`, no polling), and an E409 from `npm publish` is checked with a short probe rather than retried blindly (`|| publish_rc=$?` keeps the error output instead of dying silently under `set -e`).

Every npm call passes `--cache` under `$TMPDIR`, because a sandboxed `~/.npm` may be read-only. The token lives only in `~/.dsh/.secrets/npm_token` (mode 600) and is passed through a throwaway userconfig — never in argv or history. For npm-only publishing without commit or verification, use `./scripts/publish.sh`.

## All index sources: actively re-publish on every release

The complete memory of URLs, scenarios, submission entries and registration status lives in **[DSH Plugin Market Index Sources](index-sources.en.md)** (Chinese [index-sources.md](index-sources.md)). Groups:

- `awesome-dsh-plugin` upstream YAML (`data/plugins/Congxiang1994__dsh-qa-mode.yml`, PR #18920): one entry drives awesome-dsh-plugin.com, dshmarket.com, dsh.works, the `dsh-plugin-catalog` npm/CDN package, pyre-z, KUN-NNN and other mirrors.
- Auto-rebuilt sources: dsh.so full / top-rank / search feed, dshopen (#804), dshfind (PR #96), dpharness, Sher-ryKarl, following npm metadata and the GitHub `dsh-plugin` topic.
- Manual review: xivie-a/dsh-market (issue #1) — comment the new version on every release to nudge review.
- Personal / manual indexes and stale sources are listed separately in the memory file.

```sh
npm run indexes                             # print every source's state (absent is a normal state)
node scripts/check-indexes.mjs --strict     # non-zero on any absent / outdated source
node scripts/check-indexes.mjs --self-test  # injected verification of the decision logic, offline
```

Each source reports `listed@<version>`, `outdated@<version>` or `absent`. For `absent`, use the memory file to decide whether it means "not registered / awaiting review" (file or update the issue/PR) or "indexer threshold/lag" (record and wait for the rebuild). **Release success is judged only by npm `dist-tags.latest`; index lag is not a failure.**

The script's exit code separates two outcomes that must not be conflated, and `release.sh` treats them differently:

| Exit | Meaning | What the release does |
|---|---|---|
| 0 | all sources answered | record the state |
| 1 | some source is absent or behind | **not a failure** (indexers rebuild on their own schedule); print the note and continue |
| 2 | a source was unreachable / bad JSON / npm latest unavailable | **exit non-zero**: the listing state is unproven and cannot pass as "shipped" |

Version comparison uses the **highest SemVer** in the `versions` array, not `versions[0]`. The ordering of that array is nowhere documented, and depending on it would turn "the index re-sorted its array" into a false "this version is behind".

`npm run submit-indexes` submits in parallel to all six channels with a public entry: dsh.so `/api/submit`, npmmirror sync, xivie-a#1, dshopen#804, dshfind#96 and awesome-dsh-plugin#18920. Add any newly discovered submit channel to `scripts/submit-indexes.mjs` and the [project memory](index-sources.en.md). Mirrors without a per-version submit API follow upstream or npm / GitHub topic; recheck them on demand with `npm run indexes`.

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
