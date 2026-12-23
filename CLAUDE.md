# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this
repository.

## Project

Samsung **Tizen** player for the Digital Signage platform: a Tizen Web Application (`.wgt`), built
twice from one source, for two products:
- commercial **Samsung Signage** displays, installed as a Custom App;
- consumer **Samsung TV** sets, installed through Developer Mode.

**State (2026-12-23):** closed by the owner's decision («vashdo me samsung mbylli te gjitha tasket!»): 17 tasks
DONE, 5 deferred. **No Samsung TV has run this code yet.** The player is complete as far as a computer can prove it:
build, pin, gate, packaging and installation tools, one Tizen adapter (storage, identity, secrets, screen saver, clock),
and a simulator that runs the built player in real Chromium over a disk-backed fake `tizen`. SAM-021
reviewed all of it against Samsung's own pages; SAM-022 reviewed that review, and its rule stands: a read
that failed is never «nothing there» (pairing, content and the play queue all depended on it). Nine tasks were closed
for the part a computer proves; their 23 on-TV criteria wait in SAM-002, the first TV session, deferred with its
measurement app (`measure/sam002/`, plain ES5, eleven questions, plus SAM-013's 12 MP photo next to a video). Samsung
Signage (SAM-011, SAM-012), AVPlay (SAM-008) and the Seller Office (SAM-014) are deferred too (ADR-018 amendment of
2026-12-23). Until SAM-002 measures it, a Samsung TV declares `localMedia: false`.
The technology choice and its sources are `docs/teknologjia-tizen.md`. The decision is ADR-018, **accepted** on
2026-12-17, now at `../digital-signage/docs/adr/ADR-018-samsung-tizen-player.md`.
`tasks/MASTER_PLAN.md` holds the live state; this paragraph does not.

**The player core is not written here.** It is the LG player's TypeScript core (`src/core`, `src/ui`, `src/app`,
`src/platform/types.ts`, `src/platform/http`, `src/platform/web`, and the `public/` assets), read from the sibling
`../Digital-Signage-LG` checkout through path aliases and pinned by `core.lock`. This repository adds
three things:
- one Tizen adapter, `src/platform/tizen`, whose `kind` selects the capabilities;
- `main.ts` (turns the TV's screen saver off, restarts videos after Home, picks the adapter, calls LG's `startPlayer`) and one
  `config/config.xml` template;
- packaging, installation and measurement tools.

**What it does not own, and must never copy:**

| Topic | Path |
| --- | --- |
| Player API, manifest v3, telemetry contracts | `../digital-signage/docs/contracts/` |
| Platform decisions | `../digital-signage/docs/adr/` (ADR-017 is LG's; ADR-018 is this player's) |
| The core, the UI, the `Platform` interface | `../Digital-Signage-LG/src/` |
| Backend work this player depends on | `tasks/completed/P0/SAM-004.md` → a task in `../digital-signage/tasks/` |

If a change here reveals that a contract, an ADR or the core is wrong, **stop and fix it at its home
first**.

## Start here, in order

1. `../digital-signage/docs/adr/ADR-018-samsung-tizen-player.md`, and `ADR-017-lg-webos-player.md` beside it
2. `docs/teknologjia-tizen.md`: what Tizen offers, with sources, and what is still `UNRESOLVED`
3. `docs/architecture/player-architecture.md`: the structure and the one adapter
4. `.claude/project-context.md`, `.claude/rules.md`, `.claude/workflow.md`
5. `tasks/MASTER_PLAN.md`: the phases and the next task

## Commands

`npm ci` here **and** in `../Digital-Signage-LG`: the gate loads LG's `tools/floor-checks.mjs`, which
reads `acorn` from LG's `node_modules`.

```bash
npm run gate              # check:core → lint → typecheck → test → both builds → check:syntax
npm run check:core        # fails when the pinned LG paths differ from core.lock (committed or not)
npm run test              # Vitest: pin, boundary rule, .wgt checks, adapter + LG conformance suite
npm run dev               # Vite on :5175, LG's in-memory `web` adapter
npm run build:signage     # → dist-signage/ (player.js, index.html, config.xml with the version)
npm run build:tv          # → dist-tv/
npm run check:syntax      # LG's Chromium 53 gate + config.xml + every file the player asks for is packaged
npm run simulate          # the built player in real Chromium over a disk-backed fake Tizen: zones, offline,
                          # power cuts, Home, the clock, schedules, suspension, an engine without
                          # post-Chromium-53 features, a TV that boots before the router, an unknown image format,
                          # a 1280×720 screen, a disk that does not answer, memory over hundreds of item changes.
                          # Every scenario also checks that pairing, session and heartbeat report the package's version.
                          # 19 scenarios, ~4 min, needs ffmpeg + Chromium; not in the gate, proves no TV
API_BASE_URL=https://… npm run package:tv   # tizen package -t wgt -s absignage, then verify the .wgt and its author
npm run sssp-config       # sssp_config.xml next to build/wgt-signage/ABSignage.wgt: <ver>, <size>, sha256
npm run install:tv -- --target <ip>[:26101]  # sdb connect + tizen install + tizen run; stops with a checklist
                                             # when the TV does not answer

# The measurement apps (SAM-001 hello, SAM-002 sam002): their own packages, never the player's
npm run measure:media     # test clips → build/measure-media/ (needs ffmpeg)
npm run measure:server    # LAN test server on :8099; reports → build/measure-reports/
npm run package:measure -- sam002 --server http://<laptop-ip>:8099   # or: -- hello
npm run install:measure -- sam002 --target <ip>
```

Imports from LG go through `@lg/*` only; tests may also use `@lg-tests/*`, for LG's conformance
suite. ESLint forbids LG's webOS adapters and relative paths into `Digital-Signage-LG`;
`tests/boundary-rule.test.ts` proves both rules fire.

Tooling:
- VS Code with the **Tizen** extension (required base) and **Tizen TV**;
- the **Tizen CLI** (`tizen`) and `sdb`;
- the **Samsung Certificate Extension**.

Tizen Studio is being phased out, so don't build on it.

## Critical rules

The full list is `.claude/rules.md`.

- **Never `git add -A` or `git add .`.** Stage explicit paths. Run `git status --short | grep '^ D'`
  before every commit.
- **`certs/` and `*.p12` are never committed.** The author certificate cannot be replaced: every update
  must be signed with it. Its public fingerprint goes in `config/author-certificate.sha256` after the first
  real signing; `package.mjs` then refuses any other author. Never record a throwaway certificate there.
- The core is changed only in the LG repository, behind LG's gate. Never copy or patch it here.
- An unmeasured platform number is `UNRESOLVED`. `maxConcurrentVideos` stays at 1 until a named model
  and firmware prove otherwise.
- **`main` is the default branch, here and on GitHub.** Every task, bug or feature gets its own branch from
  `main` (owner, 2026-12-17). Never work on `main` directly. Commit only once the gate passes. Don't push
  unless asked. The owner pushes the branch, opens a Pull Request, merges it on GitHub, then runs
  `git pull` on `main` (owner, 2026-12-20). An LG branch this repository pins is merged with
  «Create a merge commit», never squash or rebase: those rewrite the commit `core.lock` names.
- **`config/config.xml` keeps `use.network=false`.** Without it the TV refuses to open the player
  without internet, which is exactly when a screen must keep playing from disk (SAM-021).
- Never quote a live secret, token, DUID list or certificate password in a document or task file.
