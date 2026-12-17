# Project Rules — Samsung Tizen player

These apply to every change in this repository, human or agent. They extend
`../digital-signage/.claude/rules.md` and `../Digital-Signage-LG/.claude/rules.md`. Where several
speak, all bind.

## Source of truth

The repository is the source of truth. Chat history is not.

**Three things are not in this repository and are never copied into it:**

| What | Where it lives |
| --- | --- |
| The contracts: `player-api.md`, `manifest-contract.md`, `telemetry-contract.md` | `../digital-signage/docs/contracts/` |
| Platform decisions (ADR-001 … ADR-018) | `../digital-signage/docs/adr/` (ADR-018 accepted 2026-12-17, moved there with SAM-004) |
| The player core and UI | `../Digital-Signage-LG/src/core`, `src/ui`, pinned by `core.lock` |

A copy is a second truth that drifts, and the drift shows up as two screens playing different
content.

## The shared core

- The core is changed **in the LG repository**, through an LG task, and passes LG's gate first. Then
  `core.lock` here moves to that commit and this gate must pass too.
- Never patch the core from this side: no monkey-patching, no wrapper that changes its behaviour, no
  file copied "just for Tizen".
- `check:core` failing is a stop. It means this build would ship a core nobody tested it with.

## The core↔platform boundary

The core's own rule (no platform import inside `src/core`) is LG's and runs in LG's gate. Here, ESLint
forbids two imports, and `tests/boundary-rule.test.ts` proves each one fails:
- LG's webOS adapters, `@lg/platform/signage` and `@lg/platform/tv`;
- any relative path into `Digital-Signage-LG`. Everything from LG goes through `@lg/…`, so the alias,
  the pin and this rule all see it.

New platform needs become a method on `Platform`, added to every adapter in the same change. That
covers LG's adapters and the `web` adapter too, because the interface is shared.

## Measurement over assumption

- An unmeasured platform number is `UNRESOLVED`. Not a vendor table, not a forum post, not a
  reasonable default.
- `maxConcurrentVideos` is **1** until a named model at a named firmware proves otherwise.
- Every measurement records model, model year, Tizen version, firmware and the install route
  (Developer Mode or Custom App).
- `docs/teknologjia-tizen.md` marks every fact as official or third-party. Keep that distinction when
  adding facts.

## Playback is the product

- Only a `403` from the server may stop playback (ADR-001).
- A skipped video is **never** recorded as played. Proof-of-play feeds billing.
- A corrupt manifest is quarantined, not deleted. Media is verified by sha256 before it plays.

## Signing material and secrets

- `certs/`, `*.p12`, certificate profiles and their passwords are **never committed**. The packaging
  step fails loudly without them.
- **The author certificate cannot be replaced.** Every update must carry the same one, so it is backed
  up by the owner outside this machine. Losing it means reinstalling every device by hand.
- Never quote a live secret, token, pairing code, DUID list or certificate password in a document, a
  task file or a test fixture.
- The player session JWT lives in memory only.

## Tasks

- Important work has a task file traceable to a source: an ADR, a contract, a measurement, or the
  owner's own words.
- Completed tasks move to `tasks/completed/P<phase>/` and are **never deleted**.
- `tasks/MASTER_PLAN.md` and `.claude/project-context.md` are updated in the same change that
  completes a task.

## Git hygiene

Files have repeatedly gone missing from the working tree while still committed, in the sibling
repositories. The cause is unknown.

- Never `git add -A` or `git add .`. Stage explicit paths.
- Run `git status --short | grep '^ D'` before every commit. Any hit stops the commit.
- **`main` is the default branch** (owner, 2026-12-17). Every task, bug or feature has its own branch from
  `main`. Branch, verify, then commit. `main` is not a workspace. Don't push unless asked.

## Reporting

Every finished task is reported with:
- the root cause;
- the evidence: a test that fails before and passes after, plus a negative proof;
- **% of the problem fixed**;
- the project's % developed and % remaining;
- the next step.

"It should work now" is not a report.
