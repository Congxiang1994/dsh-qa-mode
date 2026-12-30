<div align="center">

# dsh-qa-mode

**Ask, get an answer, leave. Your code stays untouched.**

A Q&A mode for DeepSeek Harness: keep web search and read-only files,
drop the whole development toolchain from the context.

<br>

<a href="https://www.npmjs.com/package/dsh-qa-mode"><img src="https://img.shields.io/npm/v/dsh-qa-mode?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="npm"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/Congxiang1994/dsh-qa-mode/checks.yml?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="checks"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4D6BFE?style=flat-square&labelColor=0B0F17" alt="license"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode"><img src="https://img.shields.io/github/stars/Congxiang1994/dsh-qa-mode?style=flat-square&color=FBBD16&labelColor=0B0F17" alt="stars"></a>

<strong>English</strong> · <a href="README.md">简体中文</a>

<br>

<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/mode-picker.png" alt="Q&A mode selected in the second entry of the mode picker" width="880">

<sub>The second entry of the mode picker. Left: the real six modes. Right: what Q&A mode mounts and what it leaves out.</sub>

</div>

## The problem

Sometimes you just want to ask a question — look something up, check a fact,
understand a concept. But in Standard mode, the terminal, file writes, subagents,
workflows, skills, Office, todo, schedules — the schemas for sixty tools,
plus a system prompt about how to write code and deliver files — go out with
every single request.

You pay for a toolchain you never use, on every question.

## What it does

**Q&A mode** sits in the second slot of DSH's mode picker, right after Standard.
Pick it and a single declaration in `cordis.patch.yml` swaps the preset: search,
fetch and read-only files stay; everything else is never mounted.

<div align="center">
<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/request-anatomy.png" alt="Request size in Standard mode versus Q&A mode" width="880">
<sub>The same question, as each mode actually sends it. Every kilobyte saved is saved again on every turn.</sub>
</div>

Host-registered tools and unlisted tools from other plugins are kept out by the
native registry's allow-list; turning off unused search tools drops it to 4
tools / 1.36 KB.

The figures come from `npm run measure` reading a real session, currently
DSH 0.4.0-rc.2 with `dsh-free-search` 1.7.4. They change with the profile,
which is exactly why they are measured rather than remembered.

## Why it is faster

Not a smaller model — a shorter request, plus three concrete things:

- **Fewer tools** — sixteen: twelve are retrieval tools registered by
  `dsh-free-search` 1.7.4 (including the `image_search` added in 1.5.0) and only four are declared by this bundle itself. The `allow` list on
  `tool-registry-native` keeps out unlisted host and third-party tools such as
  `create_worktree`, `load_workspace_dependencies`, `sidebar_open` and
  `working_directory`.
- **A shorter persona** — the system prompt is replaced wholesale
  (`complete: true`) rather than inheriting the coding agent's deliverable
  guidance and file-reference rules.
- **Concurrent search** — the persona tells the model to put independent searches
  in one reply, and one call can carry several queries. Total wait tracks the
  slowest leg, not their sum.

## Just enough context

- **Current time** — the shipped `@deepseek-ai/dsh-time-context`: timestamp, time
  zone and elapsed time since the previous message, at most once every 10
  minutes by default (299 chars).
- **Machine location** — this bundle injects one line per session: country /
  region / city from the public IP, about 101 chars, and nothing when the
  lookup fails. To pin an exact place, set `config.location` on the
  `location-context` row and automatic lookup stops making network calls.

Both are runtime contexts: the system prompt stays at 672 chars and the tool
schemas are unchanged.

## Install

```sh
dsh plugin --profile <your-profile> add dsh-qa-mode
```

Open a **new** session and pick **问答模式** — the second entry in the mode
picker.

> A session's plugin composition is fixed when it starts, so already-open
> sessions do not switch. Remove with
> `dsh plugin --profile <your-profile> remove dsh-qa-mode`

## Where search comes from

This bundle **declares no search provider**. `web_search` and `web_fetch` are
assembled by the host, and the service behind them is whatever your profile
composes:

| Your profile | Result |
|---|---|
| [`dsh-free-search`](https://github.com/DDDMUC/dsh-free-search) installed | its keyless engines answer — **no DeepSeek search quota spent** |
| A DeepSeek account or `DEEPSEEK_API_KEY` | DSH's own DeepSeek search provider |
| Neither | `web_search` is not offered for that step; the mode still works from the model's own knowledge |

Pinning a provider id would dangle the moment the plugin owning it is disabled,
and every search would fail with `configured web provider is not registered`.
That is why this is deliberately left open.

The `tool-registry-native.allow` list already names the twelve retrieval tools
of `dsh-free-search` 1.7.4; without that plugin those names are simply empty slots
and do not affect loading.

## Limits

- **It cannot change files.** No writes, edits, terminal, subagents or workflows.
  Switch back to Standard mode for that.
- **Tools are allow-listed.** The preset admits only its own four tools and the
  twelve retrieval tools of `dsh-free-search` 1.7.4; host tools and unlisted
  tools from other plugins do not appear in Q&A mode. Add a tool to
  `tool-registry-native.allow` or switch back to Standard to use it.
- **It does not read AGENTS.md.** Omitted on purpose, saving a few thousand
  characters per request.
- **Location is approximate.** It is city-level IP geolocation, not GPS, and may
  land on the carrier's registration city; when all three keyless providers
  (ipip.net / ip-api.com / ipinfo.io) fail, nothing is injected. Automatic
  geolocation sends the public IP to one of them.
- **The mode name does not follow the UI language.** `问答模式` is a plain string
  carried by the preset and reads the same under an English UI.
- **The stats strip is the host's.** The turn count, token total and context ring
  under the composer are rendered by DSH itself, not by this mode; a new session
  shows none of them until its first request completes.

## Documentation

| | |
|---|---|
| [Architecture](docs/architecture.en.md) | what is mounted, what is not, the prompt, where search comes from |
| [Technical design](docs/technical.en.md) | how request size comes down, the concurrency boundary, going further |
| [Development](docs/development.en.md) | four layers of validation, how the numbers are measured, injected self-tests |
| [Releasing](docs/release.en.md) | one-command release, the five indexes, local sync |
| [Repository layout](docs/repository.en.md) | directory tree and file roles |

## License

[MIT](LICENSE) · maintained by [Congxiang1994](https://github.com/Congxiang1994)

---

If this mode genuinely saves you some context, a [star on the repo](https://github.com/Congxiang1994/dsh-qa-mode) helps more DSH users find it.
