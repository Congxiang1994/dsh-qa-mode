# Repository layout

## Directory tree

```
dsh-qa-mode/
├── package.json              # manifest: dsh.bundle.patch points to the patch; version / engines / files
├── cordis.patch.yml          # the only runtime declaration: one inserted preset row (with the full persona prompt)
├── location-context.js       # the only runtime module: one machine-location line per session (public-IP geolocation; nothing on failure)
├── locale/
│   ├── zh.json               # Chinese title and description in the plugin list
│   └── en.json
├── icon.svg                  # plugin icon
├── README.md                 # main README (Simplified Chinese): highlights + entry points
├── README.en.md              # main README (English)
├── LICENSE                   # MIT
├── docs/                     # topic docs, read as needed
│   ├── architecture.md / architecture.en.md   # architecture
│   ├── technical.md / technical.en.md         # technical design
│   ├── release.md / release.en.md             # releasing
│   ├── development.md / development.en.md     # development
│   ├── repository.md / repository.en.md       # this document
│   └── images/
│       ├── mode-picker.svg / .png             # README hero: Q&A mode in the picker
│       └── request-anatomy.svg / .png         # second README figure: request size, both modes
├── scripts/                  # repository-only; never published to npm (see below)
│   ├── validate.mjs          # manifest + patch + locale + icon + files/engines + doc references + verbatim prompt
│   ├── test-location-context.mjs # unit tests for location-context.js (node --test, offline)
│   ├── verify-session.mjs    # behavioural check against a real session log
│   ├── measure.mjs           # the source of the numbers: tools, schema bytes, prompt chars
│   ├── stats.mjs             # usage tracking: download counts, judged real vs mirror noise
│   ├── check-indexes.mjs     # recheck all active plugin index sources on the list (currently 12) and their versions
│   ├── submit-indexes.mjs    # per-release submission to working manual channels (npmmirror, dshopen #804)
│   ├── submit-dshso.mjs      # drives the official dsh.so Submit page to validate and submit (no direct API POST)
│   ├── release.sh            # full release: check -> bump -> check -> commit/tag/push -> npm -> verify -> mirror -> indexes
│   └── publish.sh            # npm only (no commit, no verification)
├── CHANGELOG.md              # release history, kept in step with the tags
├── .editorconfig             # shared indentation / newline / encoding
└── .github/
    ├── workflows/checks.yml  # run check + both self-tests on push and PR
    └── ISSUE_TEMPLATE/       # bug and feature-request forms
```

## Key files

**`package.json`**: `dsh.bundle.patch` points at `cordis.patch.yml` — what makes it an installable bundle. `engines.dsh` declares a minimum DSH version with no upper bound so upgrades do not disable the bundle; `files` decides what ships to npm (both main READMEs and `docs/` are included).

**`cordis.patch.yml`**: inserts `@deepseek-ai/dsh-agent-preset` into the Loader. Every tool constraint, the prompt, the search/fetch bounds and which location plugin to mount live in that one declaration.

**`location-context.js`**: the only runtime module (~200 lines, no npm dependencies). A preset child row imports it through the `dsh-qa-mode/location-context` subpath export; on `agent/pre-step` it appends one `user` message per session with source `location-context`, carrying country / region / city. Lookups go `myip.ipip.net` → `ip-api.com` → `ipinfo.io`; all failing means no injection, and `config.location` skips the network entirely.

**`docs/images/`**: both README figures have an `.svg` source and a rendered `.png`. The READMEs reference the PNG (marketplaces do not reliably inline SVG); edit the SVG and re-export the PNG with headless Chrome. validate checks all four files exist and that the READMEs use absolute raw URLs.

**`docs/`**: the main README deliberately keeps only highlights and navigation; architecture, technical, release, development and repository details are split into paired Chinese/English documents. validate checks verbatim prompt consistency across them so the split cannot drift.

**`scripts/`**: `validate.mjs` answers "is the declaration right?", `test-location-context.mjs` "is the one runtime module right?", `verify-session.mjs` "does the running composition match?", `measure.mjs` "are the numbers in the docs right?", `check-indexes.mjs` "did it actually ship?", and `release.sh` chains them into one release path.

These scripts **do not ship in the npm package** (`files` contains no `scripts/`). They import `yaml` and `semver` from devDependencies, so an installed copy could neither run them nor need them. validate asserts they never get added back to `files`.

## Design principles

1. **Declarative by default, exactly one runtime module**: prefer declarations over JS; `location-context.js` is the one exception because nothing declarative can obtain the machine's location. Add no other runtime modules.
2. **The host owns the provider**: this bundle consumes no search-service configuration; retrieval quality follows the host profile naturally.
3. **Layered docs**: the main file is scannable at a glance, details are one click away; Chinese and English stay in sync with verbatim prompt checks.
4. **Falsifiable verification**: self-tests use injected bad samples, and release success is judged solely by the registry's `dist-tags.latest`.
5. **Reproducible numbers**: request-size figures in the docs are measured from a real session by a script, never typed by hand — typed numbers drift.
6. **The repo holds the product only**: internal agent instructions and workflows live locally in `~/.dsh/memory/projects/dsh-qa-mode.md`, not in the public repository; `.gitignore` excludes `AGENTS.md` and `CLAUDE.md`.
