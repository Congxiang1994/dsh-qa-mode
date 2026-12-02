<h1 align="center">dsh-qa-mode</h1>

<p align="center">
  <strong>Ask a question, get an answer, don't touch the code.</strong><br>
  A fifth mode for DeepSeek Harness: fewer tools, a shorter context, faster answers.
</p>

<p align="center">
  <a href="https://github.com/Congxiang1994/dsh-qa-mode"><img src="https://img.shields.io/badge/dsh-%3E%3D0.2.2--rc.3%20%3C0.4.0--0-4D6BFE?style=flat-square" alt="dsh"></a>
  <a href="https://www.npmjs.com/package/dsh-qa-mode"><img src="https://img.shields.io/npm/v/dsh-qa-mode?style=flat-square" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-378ADD?style=flat-square" alt="license"></a>
  <a href="https://github.com/Congxiang1994/dsh-qa-mode/actions/workflows/checks.yml"><img src="https://img.shields.io/github/actions/workflow/status/Congxiang1994/dsh-qa-mode/checks.yml?style=flat-square" alt="checks"></a>
  <a href="https://github.com/Congxiang1994/dsh-qa-mode"><img src="https://img.shields.io/github/stars/Congxiang1994/dsh-qa-mode?style=flat-square&color=FBBD16" alt="stars"></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/Congxiang1994/dsh-qa-mode/main/docs/images/qa-mode-picker.png" alt="Pick 「问答模式」 in the mode dropdown" width="820">
</p>

<p align="center">
  <sub>The second entry in the mode dropdown is the Q&amp;A mode — pick it, ask, move on; your code stays untouched.</sub>
</p>

---

## 🤔 What is this

Sometimes you just want to **ask a question** — look something up, verify a fact, understand a concept — and you don't need the AI to edit code, run commands, or spin up subagents. In the default mode, though, all those development tools sit in the context anyway, making every request heavier and slower.

`dsh-qa-mode` adds a **Q&A mode** to DeepSeek Harness: it strips out the development tools and keeps only **web search, page fetching, and read-only file access**, so the AI focuses on answering. Pick it in the mode picker, ask your question, and move on — your code stays untouched.

<details>
<summary><strong>📌 In one line &amp; key numbers</strong> (expand for the technical summary and docs index)</summary>

> **In one line**: a Q&A mode for DSH — only web search, fetch and read-only file tools. The request drops from **44 tools / 39.7 KB of schemas** to **17 tools / 11.2 KB**, and the system prompt from **8286 to 653 characters**. Switch with one click in the mode picker; ask, then move on. Every figure comes from `npm run measure` against a real session.
>
> Want to dig deeper? Design trade-offs, implementation details and engineering workflows are split by topic — read what you need:
>
> | Want to know | Document |
> |---|---|
> | What the mode looks like, the rows it mounts, where search comes from, the prompt, limitations | [Architecture](docs/architecture.en.md) |
> | How request size is cut, how concurrency works, how to trim search tools further | [Technical design](docs/technical.en.md) |
> | One-command release, the five indexes, syncing this machine afterwards | [Releasing](docs/release.en.md) |
> | Validation, behavioural checks, development commands | [Development](docs/development.en.md) |
> | Directory tree and what each file does | [Repository layout](docs/repository.en.md) |

</details>

## ⚡ Highlights

| Highlight | What it does | Measured effect |
|---|---|---|
| **Fewer tools** | Search, fetch and read-only files only; no shell, file writes, subagents, workflows or skills | Tool count **44 → 17** (8 with the nine free-search tools off; that is the floor, since the host registers 4 more this plugin cannot exclude) |
| **A shorter context** | A complete Q&A persona replaces the coding-agent prompt; search/fetch bounds and output pruning | Schemas **39.7 KB → 11.2 KB** (down to 4.3 KB with the extra tools off), prompt **8286 → 653** chars — saved again on every turn |
| **Faster answers** | The persona tells the model to launch independent searches in one reply; one call can carry several queries | Total wait tracks the slowest leg, not their sum; fewer rounds, less tool hesitation |
| **Fast mode switching** | Slots into the picker at `order: 1.5` — second place, between Standard and PTC — without renumbering any built-in preset | Just pick 「问答模式」 in the dropdown; no config or code changes |
| **Zero runtime code** | Pure declarative bundle: one preset row inserted into the Loader, no `index.js` | Install and go; no extra dependencies or runtime overhead |
| **No search quota spent** | Declares no provider; search uses whichever service the host profile composes | With `dsh-free-search` installed, its keyless engines answer — no DeepSeek search quota |

In short: **fewer tools → shorter context → faster answers → smoother switching**, and your code stays untouched.

## 🚀 Quick start

```sh
dsh plugin --profile <your-profile> add dsh-qa-mode
```

Open a **new** session and pick 「问答模式」 in the mode picker.

> Sessions that are already open do not switch — a session's plugin composition is fixed when it starts. Remove with `dsh plugin --profile <your-profile> remove dsh-qa-mode`.

## ⭐ Find it useful? Give it a star

If this plugin saved you context and a few search rounds, drop a star on the **[GitHub repo](https://github.com/Congxiang1994/dsh-qa-mode)** — it helps more DSH users discover the project and keeps me motivated to maintain it.

[Star on GitHub ⭐](https://github.com/Congxiang1994/dsh-qa-mode)

## License

[MIT](LICENSE)
