# Development Workflow — Samsung Tizen player

The same cycle as `digital-signage` and `Digital-Signage-LG`, with the gates this platform adds.

```text
READ → UNDERSTAND → PLAN → TASK → IMPLEMENT
  → TEST          Vitest: adapter conformance here, core in the LG repo
  → PIN           check:core — this build runs the core that was tested      ★
  → MEASURE       on a real Samsung TV or panel, whenever the task touches the device
  → DOCUMENT → VALIDATE → COMPLETE TASK → UPDATE MASTER PLAN → UPDATE PROJECT CONTEXT
```

## Before implementation

1. Read the ADR, then `docs/architecture/player-architecture.md`, then the task file:
   - `docs/adr/propozim-ADR-018-samsung-tizen-player.md` while ADR-018 is a proposal;
   - `../digital-signage/docs/adr/ADR-018-…` once it is accepted.
2. Read the contract you are about to speak, in `../digital-signage/docs/contracts/`.
3. Check `.claude/project-context.md` and `docs/reports/` for what has been measured.
4. If the change belongs to the core, stop. It is an LG task first.
5. Write the task file first if it does not exist.

## After implementation

Every one of these, every time (from SAM-003 on):

```bash
npm run gate      # lint → typecheck → test → both builds → syntax floor → check:core
```

Then, if the task touches the device:

```bash
npm run package:tv && npm run install:tv -- --target <ip>:26101
```

and watch it run. **A Tizen task is not done because the tests pass.** The tests prove the adapter
against a fake `tizen`. Only the TV proves the platform.

## Verification on hardware

| What you changed | What proves it |
| --- | --- |
| Storage, downloads | pull the network for 24 h; playback must not stop |
| Playback, zones, decoders | 120 s instrumented, then an hour watched; count black windows |
| Memory, long-running state | 72 h unattended; memory flat at the end |
| Install, update, boot | three power cuts; record what the device does by itself |
| Anything on a device | model, year, Tizen, firmware and install route in the report |

## Documenting

- A platform fact that cost an hour goes into `docs/teknologjia-tizen.md` (marked official or
  third-party) or a report under `docs/reports/`, not into a commit message.
- A player-internal decision gets `docs/adr/ADR-SAM-00x`. A core decision goes to the LG repository. A
  platform decision goes to `../digital-signage/docs/adr/`.

## Completing a task

1. Validate each acceptance criterion with evidence.
2. Move the task file to `tasks/completed/P<phase>/`.
3. Update `tasks/MASTER_PLAN.md` (status, counts, phase state) and `.claude/project-context.md`.
4. Report: root cause, evidence, **% fixed**, project % developed / % remaining, next step.

Steps 2–3 happen in the **same change** as the code.

## Git

- `main` is the default branch. Each task, bug or feature works on its own branch from `main`, named
  `sam-0xx-<fjalë>`. Stage explicit paths, never `git add -A` / `git add .`.
- `git status --short | grep '^ D'` before every commit.
- Commit only after the gate passes. Don't push unless asked.
