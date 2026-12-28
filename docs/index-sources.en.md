# DSH Plugin Market Index Sources (Project Memory)

> This file is the standing memory of DeepSeek Harness (DSH) plugin market / index sources for this repository. On every release, work through the "On every release" section below and recheck with `node scripts/check-indexes.mjs`; record new sources and status changes here.
>
> Context: DSH ships no default index source; **Plugins → Discover → Add index source** reads a format 1 JSON file. This repository's GitHub topics already include `dsh-plugin`, which several auto-crawling sources depend on.
>
> **Full audit on 2026-12-28 (npm latest = 2.3.0)**: every one of the 17 active sources was checked against its live index JSON and its own build script / issue template. Below states *why* each source is absent. **Only dsh.so and xivie-a were our submission-method mistakes, and both were fixed and resubmitted on the same day**; KUN-NNN, Sher-ryKarl and the three personal indexes are not submission problems.

## 1. One upstream, many downstream mirrors

`awesome-dsh-plugin/awesome-dsh-plugin`'s `data/plugins/Congxiang1994__dsh-qa-mode.yml` is the data source for most downstream catalogs (PR #18920 merged). **One PR updating that YAML updates all of these**:

| Index / Market | URL | Scenario | Mechanism |
|---|---|---|---|
| awesome-dsh-plugin site | `https://awesome-dsh-plugin.com/index.json` (search feed: `plugins.json`) | Community curated catalog | Built from upstream YAML; re-pulls npm metadata and rebuilds automatically |
| dshmarket.com | `https://dshmarket.com/index.json` | Catalog for the in-app `dshmarket` visual market | Mirrors upstream |
| dsh.works | `https://dsh.works/awesome-dsh-plugins/market/index.json` | Third-party aggregator | Mirrors upstream; probes occasionally time out, which does not mean "not listed" |
| pyre-z/dsh-plugin-catalog | `https://cdn.jsdelivr.net/gh/pyre-z/dsh-plugin-catalog@main/index.json` | jsDelivr mirror | Mirrors upstream; jsDelivr resets connections intermittently, marked optional in the check script |
| dsh-plugin-catalog (npm) | `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json` | npm/CDN distribution (read by `dshmarket` in China) | Rebuilt when upstream publishes |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | Daily mirror (02:00 Beijing) | Mirrors upstream but applies **its own DSH version filter**; see section 3 |

**On every release**: the upstream catalog re-reads npm metadata on its own build. **Do not post "please refresh" comments on the merged PR every release.** Only open a PR on `awesome-dsh-plugin` (touching only `data/plugins/Congxiang1994__dsh-qa-mode.yml`; max 3 entries per PR) when the description, category, compatibility range or author info needs updating.

## 2. Mainstream sources needing active submission / registration (audited 2026-12-28)

| Source | URL / entry | Scenario | Mechanism and current state | On every release |
|---|---|---|---|---|
| dsh.so full market | `https://cdn.dsh.so/market/index.json`; [Submit a Plugin](https://www.dsh.so/submit/); public tracker [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions) | Install-verified + security-audited, most popular | dsh.so's registry **does** contain us (old id `dsh-qa-mode-congxiang1994`, L4 install passed, security low, data as of 12-21 / 2.1.0), but `market/index.json` (a format 1 subset requiring install-verified + risk-low) **does not**. **Our mistake**: since 12-25 `submit-indexes.mjs` hand-built an entry and POSTed it to `https://www.dsh.so/api/submit`, bypassing the official Submit page checker. The checker's current entry uses id `congxiang1994-dsh-qa-mode`, requires `author.github`, `verifiedVersions` objects and a `scan/formatPass/headCommitSha` envelope — none of which our old payload matched. The API answered `ok:true` with a submission record id, yet `registry.updatedAt` stayed at 12-21 and the market index never showed the entry. Whether the old record was ever listed cannot be proven from here, but the direct POST is demonstrably not an official working path | **Official channels only**: open https://www.dsh.so/submit/, paste npm package `dsh-qa-mode`, let format validation + security scan finish, then click `Submit to dsh.so`; or open an issue with the plugin-submission template in ihuajiu/dsh-plugin-submissions. **Never** let a script POST `/api/submit` directly. Resubmitted 2.3.0 through the official page on 2026-12-28 (format Pass, security 0 findings, `✓ Submitted`); waiting for server re-check / rebuild. Keep topic `dsh-plugin`; the auto pipeline scans it every 2 hours |
| dsh.so top rank | `https://cdn.dsh.so/market/top-rank.json` | Top 200 of six boards | Auto; with 2 stars and a small download base, **absence from the ranking is expected**, not a submission failure | Recheck; absence is not a failure |
| dsh.so search feed | `https://cdn.dsh.so/plugins-index.json` | Full-site search data (not format 1) | **Listed** (id `dsh-qa-mode-congxiang1994`, verification L4, security audited/low), but `install` still says `dsh-qa-mode@2.1.0` — that is the last version dsh.so itself install-verified, not npm latest. It is dsh.so's verification pipeline lag, not a failed npm sync | Recheck `install`; never hand-edit their data |
| dshopen | `https://dshopen.org/index.json`; [polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | Chinese community market, friendly domestic access | **Manual per-version review**, not automatic npm following. The maintainer reviewed and listed 2.2.4 on 12-25; the 2.3.0 comment has been posted to #804 by this script and is awaiting review | Reply with the new version on the original (closed) #804 issue each release — the only manual channel proven to work |
| dshfind | `https://api.dshfind.com/market/dsh-index.json` | Daily sync of `dsh-plugin` topic | **Automatic**: topic discovery already listed 2.2.4; [hikariming/dshfind#96](https://github.com/hikariming/dshfind/pull/96) was never merged and was not needed. It was explained and closed on 2026-12-28 | Keep topic `dsh-plugin`; no per-version comments, no PR |
| xivie-a/dsh-market | `https://xivie-a.github.io/dsh-market/index.json`; [xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) | Manual review, 6-hour rebuild | **Manual review, and issue comments do nothing**: #1 has only our 6 comments since 11-26, no maintainer reply, and the repo has not pushed code since 11-13. Its `PULL_REQUEST_TEMPLATE.md` / `review-policy.md` require a PR that adds a line to `plugins.txt`, metadata to `overrides.json` and a row to `docs/review-log.md`. **PR [xivie-a/dsh-market#3](https://github.com/xivie-a/dsh-market/pull/3) was opened that way on 2026-12-28** and issue #1 was commented with the link | Awaiting review of PR #3; after merge it rebuilds from npm every 6 hours. Stop posting per-release comments on #1 |

## 3. Other scenario sources (auto-crawl / mirrors / personal picks)

| Source | URL | Scenario | Mechanism / state and root cause on 2026-12-28 |
|---|---|---|---|
| dpharness curated | `https://dpharness.com/market/index.json` | Curated catalog, Desktop source panel | Mirrors upstream; currently 2.1.0 — its own rebuild/follow lag, not a submission-entry problem; recheck |
| Sher-ryKarl/dsh-market-index | `https://gcore.jsdelivr.net/gh/Sher-ryKarl/dsh-market-index@main/market-index.json` | Crawls npm keyword `dsh-plugin` by popularity | **Automatic and truncated to the top 120** (`MAX = 120` in `build_index.py`, sorted by npm search `score.final` desc). We are outside the top 120, so absence is by design; **there is no submission entry** and no submission was missed. Use the direct jsDelivr URL (DSH rejects redirects); optional in the script |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | Daily mirror of upstream | Its `build.mjs` (line 15) defaults `DSH_VERSIONS = 0.2.1-rc.5,0.2.2-rc.1,0.2.2-rc.3`; `compatible()` filters each version with `semver.satisfies(dshVersion, range)` and drops the whole plugin when `versions.length === 0`. Every version of ours declares `engines.dsh >=0.3.0-rc.4`, which is false for all three 0.2.x versions, so we are filtered out — **not our submission problem**. Opened [KUN-NNN#1](https://github.com/KUN-NNN/dsh-plugin-market-index/issues/1) on 2026-12-28 with the root cause and a suggestion to include current DSH versions (0.3.0-rc.4 / 0.4.0-rc.1); marked optional until fixed |
| 1024 Store / dsh community store | Auto-crawls GitHub topic `dsh-plugin` | General community store | Topic present; no per-version submission |
| gougou1993 personal index | `https://gougou1993.github.io/gougou1993-dsh-plugin-index-repo/index.json` | Personal hand-picked list (8 entries) | Hand-maintained personal list, not open to submissions; **not a submission problem**, optional |
| tacyzo/dsh-plugins | `https://raw.githubusercontent.com/tacyzo/dsh-plugins/main/index.json` | Self-hosted index example seeded by `dsh-market-seed` | Its README says the plugins are all the author's own custom versions; third-party listing issues go unanswered; **not open to other plugins**, optional |
| 18620015382/dsh-plugin-index | `https://cdn.jsdelivr.net/gh/18620015382/dsh-plugin-index@main/index.json` | 11 plugins tested by the author | Personal tested picks with no submission route; repo untouched since 11-12; **not a submission problem**, optional |

## 4. Stale / not worth investing in

- `realoiyo/dsh-plugin-market` (`https://realoiyo.github.io/dsh-plugin-market/index.json`): maintenance stopped 2026-11-06, content frozen.
- `aaamechanic/dsh-plugin-market`: no rebuild since 2026-10-31, and its build filters out plugins requiring newer DSH.
- `@chengze/dsh-plugins-market`: the author's own plugin monorepo index, not a public community catalog.
- `CHYMZXS/dsh-plugin-index` (`https://chymzxs.github.io/dsh-plugin-index/index.json`): returned 404 during probing; re-add to the check script if its maintainer restores the published artifact.

## 5. On every release

**Standing rule: use only channels each source actually honours. Submit where a public, effective entry exists; do not fake submissions or spam threads for sources that have no entry or filter by design.** Submissions are fire-and-forget and never block on rebuilds.

`npm run submit-indexes` (`scripts/submit-indexes.mjs`) now only performs the two channels that really work; everything else is a printed reminder:

| Channel | Action |
|---|---|
| npmmirror | `PUT /-/package/dsh-qa-mode/syncs` to request a mirror sync |
| [polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | Reply with the new version on the original issue (maintainers accept replies even on closed issues; manual per-version review) |

**Sources deliberately no longer submitted by the script**:

- **dsh.so**: do not POST `/api/submit` directly. To actively submit, open https://www.dsh.so/submit/, paste `dsh-qa-mode`, wait for the official checker (format Pass + security scan 0 findings), then click `Submit to dsh.so`; or open an issue with the plugin-submission template in [ihuajiu/dsh-plugin-submissions](https://github.com/ihuajiu/dsh-plugin-submissions). The auto pipeline scans topic `dsh-plugin` every 2 hours, so new versions normally propagate automatically.
- **xivie-a/dsh-market**: manual review; submit a PR (`plugins.txt` + `overrides.json` + `docs/review-log.md`). PR #3 is open; after merge it rebuilds automatically.
- **dshfind**: keep topic `dsh-plugin`, daily auto-sync; old PR #96 is closed, no per-release comments.
- **awesome-dsh-plugin**: upstream auto rebuild; only PR the YAML when fields change, no per-release nudge on the merged PR.
- **KUN-NNN**: mirror's own 0.2.x version filter drops us; Issue #1 filed for the maintainer; not our submission action.
- **Sher-ryKarl / three personal indexes**: excluded by design or not open to submissions; no usable entry, do not invest.

Release steps:

1. `./scripts/release.sh <bump>`: validate, bump, commit/tag/push, `npm publish`, quick registry probe, npmmirror sync, `npm run submit-indexes` (real channels only, non-blocking).
2. When dsh.so needs an active refresh, go through the official Submit page manually (browser: `Run checks` → `Submit to dsh.so`) and record the result here. If description or compatibility changed, open a PR on `awesome-dsh-plugin` updating `data/plugins/Congxiang1994__dsh-qa-mode.yml`.
3. After rebuild windows pass, run `npm run indexes` on demand (covers all 17 active sources; optional sources print `[optional]` and do not fail the run) and record `listed@<version>` / `outdated@<version>` / `absent` / `unreachable` for each, classifying per the root-cause table above: rebuild lag, filtered by design, manual review pending, or wrong submission method.
4. Follow [Sync the local machine after release](release.md#a-release-leaves-this-machine-on-the-old-version) to update this machine's profile to that exact version.

> Reporting rule: npm `dist-tags.latest` is the sole criterion of a successful publish; index lag is not a publish failure, but every source's status must be reported honestly, with whether it is waiting for a rebuild, waiting for manual review, filtered by design, or caused by a wrong submission.

### 2026-12-28 verification summary (npm latest = 2.3.0)

| Source | Result | Classification |
|---|---|---|
| awesome / dshmarket / pyre-z / catalog npm / dshopen / dshfind | `outdated@2.2.4` | Upstream/daily rebuild or manual review lag; not a submission problem |
| dpharness / dsh.so search feed | `outdated@2.1.0` (feed = last install-verified version) | Their own verification/rebuild cycle lag |
| dsh.works | `unreachable` (timeout) | Probe timeout, retry later; not a submission verdict |
| dsh.so full market / top-rank | `absent` | Full market: old direct submission did not match the official schema; 2.3.0 resubmitted via the official page (awaiting review/rebuild). Top-rank: not ranked is expected |
| xivie-a | `absent` | Manual review stalled; PR #3 filed per repo template |
| KUN-NNN | `absent` | Mirror's 0.2.x version filter; Issue #1 filed |
| Sher-ryKarl | `absent` | Top-120 popularity truncation, no submission entry |
| gougou1993 / tacyzo / 18620015382 | `absent` | Personal/tested picks, not open to submissions, optional |
