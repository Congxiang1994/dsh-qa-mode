# DSH Plugin Market Index Sources (Project Memory)

> This file is the standing memory of DeepSeek Harness (DSH) plugin market / index sources for this repository. On every release, work through the "On every release" section below and recheck with `node scripts/check-indexes.mjs`; record new sources and status changes here.
>
> Context: DSH ships no default index source; **Plugins → Discover → Add index source** reads a format 1 JSON file. This repository's GitHub topics already include `dsh-plugin`, which several auto-crawling sources depend on.

## 1. One upstream, many downstream mirrors

`awesome-dsh-plugin/awesome-dsh-plugin`'s `data/plugins/Congxiang1994__dsh-qa-mode.yml` is the data source for most downstream catalogs (PR #18920 merged). **One PR updating that YAML updates all of these**:

| Index / Market | URL | Scenario | Mechanism |
|---|---|---|---|
| awesome-dsh-plugin site | `https://awesome-dsh-plugin.com/index.json` (search feed: `plugins.json`) | Community curated catalog | Built from upstream YAML |
| dshmarket.com | `https://dshmarket.com/index.json` | Catalog for the in-app `dshmarket` visual market | Mirrors upstream |
| dsh.works | `https://dsh.works/awesome-dsh-plugins/market/index.json` | Third-party aggregator | Mirrors upstream |
| pyre-z/dsh-plugin-catalog | `https://cdn.jsdelivr.net/gh/pyre-z/dsh-plugin-catalog@main/index.json` | jsDelivr mirror | Mirrors upstream; jsDelivr resets connections intermittently, marked optional in the check script |
| dsh-plugin-catalog (npm) | `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json` | npm/CDN distribution (read by `dshmarket` in China) | Rebuilt when upstream publishes |
| KUN-NNN/dsh-plugin-market-index | `https://kun-nnn.github.io/dsh-plugin-market-index/index.json` | Daily mirror (02:00 Beijing) | Mirrors upstream |

**On every release**: the upstream catalog re-reads npm metadata on its own build. Only open a PR on `awesome-dsh-plugin` (touching only `data/plugins/Congxiang1994__dsh-qa-mode.yml`; max 3 entries per PR) when the description, category, compatibility range or author info needs updating.

## 2. Mainstream sources needing active submission / registration

| Source | URL / entry | Scenario | Registration | On every release |
|---|---|---|---|---|
| dsh.so full market | `https://cdn.dsh.so/market/index.json`; submit API `POST https://www.dsh.so/api/submit` ([Submit a Plugin](https://www.dsh.so/submit/)) | Install-verified + security-audited, most popular | Auto rebuild from npm / GitHub topic, **and active submission supported** | Every release submits a schema-valid entry via `npm run submit-indexes`; do not rely on auto-pull |
| dsh.so top rank | `https://cdn.dsh.so/market/top-rank.json` | Top 200 of six boards | Auto | Recheck; absence from the ranking is not a failure |
| dsh.so search feed | `https://cdn.dsh.so/plugins-index.json` | Full-site search data (not format 1) | Auto | Recheck the version in `install` |
| dshopen | `https://dshopen.org/index.json`; [polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | Chinese community market, friendly domestic access | #804 listed, follows npm | Recheck; if stale past its cycle, comment on #804 |
| dshfind | `https://api.dshfind.com/market/dsh-index.json`; [hikariming/dshfind#96](https://github.com/hikariming/dshfind/pull/96) | Daily sync of `dsh-plugin` topic | PR #96 added the repo to `MANUAL_REPOS` | Recheck; keep the `dsh-plugin` topic |
| xivie-a/dsh-market | `https://xivie-a.github.io/dsh-market/index.json`; [xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) | Manual review, 6-hour rebuild | issue #1 still open, awaiting review | **Comment the new version on #1 every release** to nudge manual review |

## 3. Other scenario sources (auto-crawl / mirrors)

| Source | URL | Scenario | Mechanism / status |
|---|---|---|---|
| dpharness curated | `https://dpharness.com/market/index.json` | Curated catalog, Desktop source panel | Follows upstream; 2.1.0 listed, recheck |
| Sher-ryKarl/dsh-market-index | `https://gcore.jsdelivr.net/gh/Sher-ryKarl/dsh-market-index@main/market-index.json` | Crawls npm `dsh-plugin` keyword by popularity | Auto; use the direct jsDelivr URL (DSH rejects redirects) |
| 1024 Store / dsh community store | Auto-crawls GitHub topic `dsh-plugin` | General community store | Topic present; no per-version submission |
| gougou1993 personal index | `https://gougou1993.github.io/gougou1993-dsh-plugin-index-repo/index.json` | Small hand-picked list (8 entries) | Manual, not listed |
| tacyzo/dsh-plugins | `https://raw.githubusercontent.com/tacyzo/dsh-plugins/main/index.json` | Example self-hosted index seeded by `dsh-market-seed` | Manual, not listed |
| 18620015382/dsh-plugin-index | `https://cdn.jsdelivr.net/gh/18620015382/dsh-plugin-index@main/index.json` | 11 hands-on tested plugins | Manual, not listed |

## 4. Stale / not worth investing in

- `realoiyo/dsh-plugin-market` (`https://realoiyo.github.io/dsh-plugin-market/index.json`): maintenance stopped 2026-11-06, content frozen.
- `aaamechanic/dsh-plugin-market`: no rebuild since 2026-10-31, and its build filters out plugins requiring newer DSH.
- `@chengze/dsh-plugins-market`: the author's own plugin monorepo index, not a public community catalog.
- `CHYMZXS/dsh-plugin-index` (`https://chymzxs.github.io/dsh-plugin-index/index.json`): returned 404 during probing; re-add to the check script if its maintainer restores the published artifact.

## 5. On every release

**Standing rule: actively re-publish to every index source on every release, whether or not it auto-pulls npm `latest`.** Auto-pull is a fallback, not a reason to skip submission; submissions are fire-and-forget and never block on rebuilds.

`npm run submit-indexes` (`scripts/submit-indexes.mjs`) submits in parallel to every channel with a public entry:

| Channel | Action |
|---|---|
| dsh.so `/api/submit` | POST schema-valid entry + npm package name |
| npmmirror | `PUT /-/package/dsh-qa-mode/syncs` |
| [xivie-a/dsh-market#1](https://github.com/xivie-a/dsh-market/issues/1) | Comment the new version to nudge manual review |
| [polang233/dsh-plugin-index#804](https://github.com/polang233/dsh-plugin-index/issues/804) | Reply with the new version on the original issue (maintainers accept replies even on closed issues) |
| [hikariming/dshfind#96](https://github.com/hikariming/dshfind/pull/96) | Reply with the new version on the original PR |
| [awesome-dsh-plugin#18920](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/18920) | Comment to nudge a catalog refresh; open a PR touching only our own YAML if description/compatibility changed |

Sources without a per-version public submit API (dsh.so top-rank/feed, awesome mirrors, dpharness, Sher-ryKarl, 1024 Store, personal indexes) follow upstream or npm / GitHub topic. Recheck them on demand with `npm run indexes`; if one stays stale past its cycle, file/update an issue or PR and add the new entry point here and to the scripts.

1. `./scripts/release.sh <bump>`: validate, bump, commit/tag/push, `npm publish`, quick registry probe, `npm run submit-indexes` (non-blocking).
2. If description or compatibility changed, open a PR on `awesome-dsh-plugin` updating `data/plugins/Congxiang1994__dsh-qa-mode.yml`; add any newly discovered submit channel to `scripts/submit-indexes.mjs` and this file.
3. After rebuild windows pass, run `npm run indexes` (covers all 17 active sources, pyre-z optional) and record `listed@<version>` / `outdated@<version>` / `absent` / `unreachable` for each.
4. Follow [Sync the local machine after release](release.md#a-release-leaves-this-machine-on-the-old-version) to update this machine's profile to that exact version.

> Reporting rule: npm `dist-tags.latest` is the sole criterion of a successful publish; index lag is not a publish failure, but every source's status must be reported honestly.
