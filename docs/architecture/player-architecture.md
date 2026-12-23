# Player Architecture — Samsung Tizen

TypeScript 5 · Vite · Vitest · ES2015 bundle · no UI framework · Tizen Web Application (`.wgt`)

**State (2026-12-23):** build, pin, gate, packaging and installation tools, and one adapter: storage
(SAM-006, `src/platform/tizen/storage.ts`), identity, screen saver and clock. It passes LG's conformance
suite against a fake `tizen` global, and the built player passes 19 simulator scenarios (SAM-007,
SAM-021, SAM-022, SAM-013); what the real TV does is still SAM-002's to measure, and SAM-002 is deferred
(ADR-018 amendment of 2026-12-23). No Samsung TV has run the player yet. Identity and secrets are written
too (SAM-005, `src/platform/tizen/identity.ts`), and LG's real `ActivationController` pairs, restarts
and recovers from a `409` over them in the tests. The decision is ADR-018; the research behind
every platform fact below is `docs/teknologjia-tizen.md`.

## What this repository owns and what it borrows

```text
../Digital-Signage-LG/            (sibling checkout, pinned by core.lock)
  src/core/                       protocol · manifest v3 · schedules · cache · playback · telemetry
  src/ui/                         activation · idle · fatal · playback surface · watermark
  src/app/run-player.ts           the whole player wiring: startPlayer(createPlatform, config) (LG-039)
  src/platform/types.ts           the Platform interface — the only seam
  src/platform/http/              XHR / fetch transports
  src/platform/web/               in-memory adapter for `npm run dev` and tests
  tools/floor-checks.mjs          the engine gate (syntax, APIs, script tag, API address)

Digital-Signage-Samsung/          (this repository)
├─ config/config.xml              one template for both products; the build stamps `version`
├─ index.html                     #app + $WEBAPIS/webapis/webapis.js (defer)
├─ src/
│  ├─ main.ts                     screen saver off, then the adapter by track, then startPlayer
│  └─ platform/tizen/             one adapter; `kind` selects the capabilities
├─ tools/                         build · check-core · check-syntax · package (.wgt) · sssp-config · install
│                                 measure-server · measure-media · package-measure (SAM-002)
├─ measure/hello/                 SAM-001: proves the sign → install → launch chain (ES5, no build)
├─ measure/sam002/                SAM-002: the eleven questions, with the adapter's own Tizen calls (ES5, no build)
├─ tests/                         pin, boundary rule, .wgt checks, adapter
├─ core.lock                      the LG commit this repository is verified against
└─ certs/                         NOT in git — author.p12, distributor.p12, profile
```

Nothing from the LG tree is copied. Vite, Vitest and `tsconfig` resolve one alias, `@lg/*`, to
`../Digital-Signage-LG/src/*`; the tools load LG's `floor-checks.mjs` from the same checkout, which is
why LG must be installed (`npm ci` there). `npm run check:core` fails when any pinned path differs from
the commit in `core.lock` — committed, uncommitted or untracked — so a Samsung build can never silently
run an LG core nobody tested it against.

**Two imports are forbidden here**, by an ESLint rule that `tests/boundary-rule.test.ts` proves fails:
LG's webOS adapters (`@lg/platform/signage`, `@lg/platform/tv`), and any relative path into
`Digital-Signage-LG`, which would bypass the alias, the pin and the rule. The core's own rule (no
platform imports inside `src/core`) is LG's and runs there.

**One adapter, not three.** The first plan had `tizen-common`, `tizen-signage` and `tizen-tv`. Both
products expose the same public `tizen.*` APIs; what differs is a capability table and, later, the
partner-only Product API on panels. A `kind` argument carries that difference without a second module
that would have to be kept in step. If the Product API arrives (SAM-011), it goes behind an optional
`Platform` member, as `power` is on LG.

**One `config.xml`, not two.** The package id, privileges and floor are the same for both products.
Two copies would be two places for the version to drift.

**Engine floor.** The Samsung floor is Tizen 5.0 (Chromium M63). The build and the gate hold LG's
stricter Chromium 53 floor, because the bundle is mostly the shared core, which must hold it anyway;
the Tizen adapter has no reason to lower it.

## The adapter, by `kind`

| Concern | `TIZEN_SIGNAGE` | `TIZEN_TV` |
| --- | --- | --- |
| `kind` | `TIZEN_SIGNAGE` | `TIZEN_TV` |
| Files | `tizen.filesystem` under `wgt-private` (5.0 API: `openFile`, `createDirectory`, `listDirectory`, `moveFile`, `rename`, `deleteFile`) | the same, **if SAM-002 proves it on a retail TV**, otherwise IndexedDB with no media store, as LG TV |
| Download | `tizen.download` with `httpHeader` carrying the bearer token, to a `.part` name, then `rename` | the same, or `fetch` → `Blob` if the Download API is refused |
| `mediaSrc` | the file's real path as a URL (exact form `UNRESOLVED`, SAM-002) | the same, or `blob:` |
| Free space | `tizen.systeminfo` storage property, else `null` → the configured budget | the same |
| Identity | `samsung-<UUID v4>`, file + `localStorage`; the DUID is **not read** until SAM-002 proves it stable. Model from `webapis.productinfo.getRealModel()`, version `Tizen <platform.version>` from `systeminfo`, ≤30 characters | the same |
| Secrets | plain file in `wgt-private/secrets`, mirrored in `localStorage` (ADR-005 amendment). A stale copy never wins a read: a failed file write deletes the old file, a failed `clear` rejects | the same |
| Verification | `digest`: SHA-256 in JavaScript over the file, in 64 KB reads, yielding after 8 ms of work (`sha256.ts`, SAM-017) | the same, unused while `localMedia` is `false` |
| Clock / timezone | `Date.now()`, and the zone from `tizen.time.getLocalTimezone()`, then `Intl`, then `UTC` (`timezone.ts`, SAM-021). The zone only labels the device record: each schedule carries its own in the manifest. SAM-002 records both values | the same |
| Auto-launch | the panel launches the Custom App | none known; "Autorun Last App" `UNRESOLVED` |
| Self-update | the panel re-fetches when `sssp_config.xml` `<ver>` rises | none |
| Power / reboot | Samsung Product API, partner certificate, later phase | none |
| Screen saver | `webapis.appcommon.setScreenSaver(OFF)` at launch and on every return to view (`screen-saver.ts`, SAM-015). Called from `main.ts`, not a `Platform` member: the core never has a reason to call it. Its effect on a TV is `UNRESOLVED` (SAM-002, question 10) | the same |

`capabilities.localMedia` stays the single flag the core branches on. Today the adapter declares
`true` for the panel and `false` for the TV. With `false`, `download` and `mediaSrc` reject with
`UnsupportedByPlatformError`, but state files (manifest, outboxes) are still written under
`wgt-private`. If SAM-002 shows a retail TV refuses even that, the TV row's IndexedDB fallback applies. If SAM-002 shows a retail TV can store and play local files,
`TIZEN_TV` reports `true` and plays offline exactly like a panel. If not,
it runs the declared degraded mode ADR-017 defines for LG TV, with the same screen and the same report.

## Core invariants

The invariants are unchanged. They are the LG core's and are tested there: atomic staging, boundary
commits, sha256 before play, quarantine over deletion, refcounted revisions, atomic writes, safe paths,
free space checked before staging, decoders budgeted. What this repository adds is the proof that each
invariant holds **through the Tizen adapter**. That is the job of LG's conformance suite run against
`src/platform/tizen` with a fake `tizen` global, and then the hardware checklist.

Two Tizen-specific risks get their own tests:

1. **Atomic write.** The reference does not say whether `moveFile` replaces the target in one step, so the
   adapter does not rely on it: a finished text waits in `staging/` until it is in place, and the next launch
   completes what a power cut interrupted (SAM-018).
2. **The download callback is not the end of the bytes.** A `oncompleted` callback is followed by a
   sha256 check over the file before it is named as a blob. A truncated or altered file must never play.

How the adapter meets them today (SAM-006, `tests/tizen-storage.test.ts`):

- `moveFile` takes the destination **directory** and keeps the file name; `rename` takes a new name and
  never overwrites (SAM-016). So a write goes to `staging/<path>.part` → `flush` (+ `sync` when present) →
  `close` → `rename` to `staging/<path>` → `moveFile(…, directory, overwrite)`. Writes run one at a time, in
  call order, and a read waits for a write to the same path.
- Before its first use, each launch finishes the texts left complete in `staging/`, and deletes unfinished
  ones together with unfinished downloads in `blobs/` (SAM-018). `remove` clears `staging/` first, so a
  deleted credential cannot come back. `tests/tizen-power-cut.test.ts` restarts from the disk as it was after
  every single step.
- `download` checks the path with `assertSafePath` before starting, cancels after 60 s without
  progress, and removes the target on failure. The download manager renames the file (`name(1)`)
  when the name is taken. The adapter renames it back to the requested name, and deletes it if that
  fails.
- `sha256File` hashes each blob once per launch: the core re-verifies every blob at every new revision, and
  the result follows the file through `move`. Any write, download or delete forgets it (SAM-017). A file that
  cannot be read counts as corrupt and is downloaded again. A device that refuses 64 KB reads falls back to
  the core's size-and-first-bytes check, with a log line.
- The real `ContentCache` runs over the adapter in the tests:
  - a truncated download ends as `failed`, with no blob and no `.part`, and so does one altered byte;
  - a revision that does not fit is refused with `INSUFFICIENT_SPACE` before any download starts.
- Free space is the `INTERNAL` storage unit's, never a removable one's.

## Packaging

```bash
npm run gate                                       # check:core → lint → typecheck → test → both builds → check:syntax
API_BASE_URL=https://… npm run build:signage && npm run package:signage   # → build/wgt-signage/ABSignage.wgt
npm run sssp-config                                # sssp_config.xml next to it: <ver>, exact <size>, sha256
API_BASE_URL=https://… npm run build:tv && npm run package:tv              # → build/wgt-tv/ABSignage.wgt
npm run install:tv -- --target <ip>[:26101]        # sdb connect + tizen install + tizen run
```

- `config.xml` sets `use.network=false`, `floating.navigation=false`, `devel.api.version=5.0`,
  `pointing-device-support="disable"` and an `<icon>`; `tools/wgt-checks.mjs` refuses a package without
  them (SAM-021, sources in `docs/teknologjia-tizen.md`).
- The package id is **`ABSignage1`** (10 alphanumeric characters), the application id
  `ABSignage1.Player`. It is never changed afterwards: an installed app is updated only by a package
  with the same id **and** the same author certificate.
- `<access origin>` lists the API host. Whether the API must also answer CORS for a packaged app is
  `UNRESOLVED` (SAM-002, question 4). If it must, that is a backend task. It is not a reason to widen
  CORS by guessing.
- `package:*` verifies the produced `.wgt` the way LG verifies its IPK, with a ZIP reader in
  `tools/wgt-checks.mjs` (no external `unzip`, CRC checked): `config.xml` against `package.json`, the
  entry tag, every `.js` at the floor, no local API address, and both signature files present. A
  failure renames the file to `.wgt.rejected`.
- `<ver>` in `sssp_config.xml` is `major·10000 + minor·100 + patch` from `package.json`. How a panel
  compares it (number, string, or "different") is `UNRESOLVED` until SAM-012; an always-rising integer
  is correct under all three.

## Testing

| Layer | Where | What it proves |
| --- | --- | --- |
| Core | the LG repository's Vitest suite | schedules, manifest, cache, outbox, playback |
| Adapter | here, Vitest with a fake `tizen` / `webapis` global | the adapter honours `Platform` the same way `web` does (today: the stub refuses honestly) |
| Boundary | `tests/boundary-rule.test.ts` | no webOS adapter and no relative path into LG |
| Package | `tests/wgt-checks.test.mjs`, then `package:*` on the real `.wgt` | `config.xml`, `sssp_config.xml`, ZIP integrity |
| Measurement tool | `tests/measure-*.test.mjs` | the SAM-002 app reads a permissive, a strict and an offline platform correctly; it proves the tool, never the TV |
| Pin | `check:core` | this build runs the core that was tested |
| Bundle floor | `check:syntax`, LG's `floor-checks.mjs` loaded from the sibling | no syntax or API newer than the floor reaches a TV |
| Device | `docs/reports/`, model + firmware + Tizen version | what only hardware answers |

## Parity

| Capability | Android | LG Signage | LG TV | Samsung Signage | Samsung TV |
| --- | --- | --- | --- | --- | --- |
| Offline playback | ✓ | ✓ | ✗ | ✓ (target) | `UNRESOLVED` (SAM-002) |
| Multi-zone video | ✓ | within budget | 1 | within budget | within budget |
| Pairing, manifest v3, schedules | ✓ | ✓ | ✓ | ✓ shared core | ✓ shared core |
| Proof-of-play, errors, heartbeat | ✓ | ✓ | ✓ | ✓ shared core | ✓ shared core |
| Self-update | ✓ | ✓ IPK | ✗ | ✓ `sssp_config` `<ver>` | ✗ |
| Auto-start after power cut | ✓ | ✓ | ✗ | ✓ Custom App | `UNRESOLVED` |
| Screen saver kept off | ✓ by the app | TV setting | TV setting, no API | ✓ by the app (effect `UNRESOLVED`) | ✓ by the app (effect `UNRESOLVED`) |
| Credential sealed by hardware | ✓ | ✗ | ✗ | ✗ (Key Manager `UNRESOLVED`) | ✗ |
| ABSignage watermark | ✓ | ✓ | ✓ | ✓ shared UI | ✓ shared UI |
