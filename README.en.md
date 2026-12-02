<div align="center">

# dsh-qa-mode

**Ask, get an answer, leave. Your code stays untouched.**

A fifth mode for DeepSeek Harness: keep web search and read-only files,
drop the whole development toolchain from the context.

<br>

<a href="https://www.npmjs.com/package/dsh-qa-mode"><img src="https://img.shields.io/npm/v/dsh-qa-mode?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="npm"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/Congxiang1994/dsh-qa-mode/checks.yml?style=flat-square&color=4D6BFE&labelColor=0B0F17" alt="checks"></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-4D6BFE?style=flat-square&labelColor=0B0F17" alt="license"></a>
<a href="https://github.com/Congxiang1994/dsh-qa-mode"><img src="https://img.shields.io/github/stars/Congxiang1994/dsh-qa-mode?style=flat-square&color=FBBD16&labelColor=0B0F17" alt="stars"></a>

<strong>English</strong> · <a href="README.md">简体中文</a>

<br>

<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/mode-picker.png" alt="Q&A mode selected in the second entry of the mode picker" width="880">

<sub>The second entry of the mode picker. Left: the real five modes. Right: what Q&A mode mounts and what it leaves out.</sub>

</div>

## The problem

Sometimes you just want to ask a question — look something up, check a fact,
understand a concept. But in Standard mode, the terminal, file writes, subagents,
workflows, skills, Office, todo, schedules — the schemas for forty-odd tools,
plus a system prompt about how to write code and deliver files — go out with
every single request.

You pay for a toolchain you never use, on every question.

## What it does

**Q&A mode** is the fifth mode in DSH, sitting between Standard and PTC. Pick it
and a single declaration in `cordis.patch.yml` swaps the preset: search, fetch and
read-only files stay; everything else is never mounted.

<div align="center">
<img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/request-anatomy.png" alt="Request size in Standard mode versus Q&A mode" width="880">
<sub>The same question, as each mode actually sends it. Every kilobyte saved is saved again on every turn.</sub>
</div>

Turn off the search tools you do not use and it drops to 8 tools / 4.26 KB — that
is the floor, since the host registers four more that a preset cannot exclude.

The figures come from `npm run measure` reading a real session. They change with
the profile, which is exactly why they are measured rather than remembered.

## Why it is faster

Not a smaller model — a shorter request, plus three concrete things:

- **Fewer tools** — seventeen: nine of them search tools registered by
  `dsh-free-search`, and only four declared by this bundle itself.
- **A shorter persona** — the system prompt is replaced wholesale
  (`complete: true`) rather than inheriting the coding agent's deliverable
  guidance, file-reference rules, checkout path and GUI URL.
- **Concurrent search** — the persona tells the model to put independent searches
  in one reply, and one call can carry several queries. Total wait tracks the
  slowest leg, not their sum.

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

## Limits

- **It cannot change files.** No writes, edits, terminal, subagents or workflows.
  Switch back to Standard mode for that.
- **It does not read AGENTS.md.** Omitted on purpose, saving a few thousand
  characters per request.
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
| [Development](docs/development.en.md) | three layers of validation, how the numbers are measured, injected self-tests |
| [Releasing](docs/release.en.md) | one-command release, the five indexes, local sync |
| [Repository layout](docs/repository.en.md) | directory tree and file roles |

## License

[MIT](LICENSE) · maintained by [Congxiang1994](https://github.com/Congxiang1994)

---

If this mode genuinely saves you some context, a [star on the repo](https://github.com/Congxiang1994/dsh-qa-mode) helps more DSH users find it.
