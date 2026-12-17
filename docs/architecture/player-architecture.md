# Player Architecture — Samsung Tizen

TypeScript 5 · Vite · Vitest · ES2015 bundle · no UI framework · Tizen Web Application (`.wgt`)

**Everything here is `TARGET`.** There is no code yet; `tasks/P0/SAM-003.md` creates the skeleton.
The decision this follows is `docs/adr/propozim-ADR-018-samsung-tizen-player.md` (a proposal until
the owner accepts it). The research behind every platform fact below is `docs/teknologjia-tizen.md`.

## What this repository owns and what it borrows

```text
../Digital-Signage-LG/            (sibling checkout, pinned by core.lock)
  src/core/                       protocol · manifest v3 · schedules · cache · playback · telemetry
  src/ui/                         activation · idle · fatal · playback surface · watermark
  src/platform/types.ts           the Platform interface — the only seam
  src/platform/http/              XHR / fetch transports
  src/platform/web/               in-memory adapter for dev and tests

Digital-Signage-Samsung/          (this repository)
├─ config/
│  ├─ signage.config.xml          Custom App for panels
│  └─ tv.config.xml               Developer Mode / Seller Office for consumer TVs
├─ src/
│  ├─ main.ts                     picks the adapter, wires core + ui
│  └─ platform/
│     ├─ tizen-common/            tizen.filesystem + tizen.download storage, identity, clock
│     ├─ tizen-signage/           + Samsung Product API (partner) when it is needed
│     └─ tizen-tv/                public APIs only
├─ tools/                         build · package (.wgt) · sssp_config.xml · install (sdb) · measure
├─ measure/                       the SAM-002 measurement app
├─ tests/                         adapter conformance against the shared suite
├─ core.lock                      the LG commit this repository is verified against
└─ certs/                         NOT in git — author.p12, distributor.p12, profile
```

Nothing from the LG tree is copied. Vite and `tsconfig` resolve `@core`, `@ui` and `@platform-shared`
to the sibling checkout. `npm run check:core` fails when those paths differ from the commit in
`core.lock`, so a Samsung build can never silently run an LG core nobody tested it against.

**The core must not import from `src/platform/tizen-*`.** This is the same ESLint rule and test as in
the LG repository. The Samsung adapters implement the shared `Platform` interface. They never extend
the core from this side.

## The two adapters

| Concern | `tizen-signage` | `tizen-tv` |
| --- | --- | --- |
| `kind` | `TIZEN_SIGNAGE` | `TIZEN_TV` |
| Files | `tizen.filesystem` under `wgt-private` (5.0 API: `openFile`, `createDirectory`, `listDirectory`, `moveFile`, `deleteFile`) | the same, **if SAM-002 proves it on a retail TV**, otherwise IndexedDB with no media store, as LG TV |
| Download | `tizen.download` with `httpHeader` carrying the bearer token, to a `.part` name, then `moveFile` | the same, or `fetch` → `Blob` if the Download API is refused |
| `mediaSrc` | the file's real path as a URL (exact form `UNRESOLVED`, SAM-002) | the same, or `blob:` |
| Free space | `tizen.systeminfo` storage property, else `null` → the configured budget | the same |
| Identity | `webapis.productinfo.getDuid()` if proven, else UUID v4 | the same |
| Secrets | plain file in `wgt-private`, mirrored in `localStorage` (ADR-005 amendment) | the same |
| Clock / timezone | `tizen.time` (`getCurrentDateTime`, `getLocalTimezone`) | the same |
| Auto-launch | the panel launches the Custom App | none known; "Autorun Last App" `UNRESOLVED` |
| Self-update | the panel re-fetches when `sssp_config.xml` `<ver>` rises | none |
| Power / reboot | Samsung Product API, partner certificate, later phase | none |

`capabilities.localMedia` stays the single flag the core branches on. If SAM-002 shows a retail TV can
store and play local files, `tizen-tv` reports `true` and plays offline exactly like a panel. If not,
it runs the declared degraded mode ADR-017 defines for LG TV, with the same screen and the same report.

## Core invariants

The invariants are unchanged. They are the LG core's and are tested there: atomic staging, boundary
commits, sha256 before play, quarantine over deletion, refcounted revisions, atomic writes, safe paths,
free space checked before staging, decoders budgeted. What this repository adds is the proof that each
invariant holds **through the Tizen adapter**. That is the job of the conformance suite against
`tizen-common` with a fake `tizen` global, and then the hardware checklist.

Two Tizen-specific risks get their own tests:

1. **Atomic write without `rename` semantics.** `tizen.filesystem.moveFile` must replace the target
   in one step, or the adapter must write-new-then-swap with a pointer file. Which one is decided by a
   measurement, not assumed.
2. **The download callback is not the end of the bytes.** A `oncompleted` callback is followed by a
   sha256 check over the file before it is named as a blob. A truncated file must never play.

## Packaging

```bash
npm run build:signage && npm run package:signage   # tizen package -t wgt -s <profile> → .wgt
npm run sssp-config                                # sssp_config.xml with <ver> and the exact <size>
npm run build:tv && npm run package:tv
npm run install:tv -- --target <ip>:26101          # sdb connect + tizen install + tizen run
```

- The package id is **10 alphanumeric characters**. The application id is `<package>.<Name>`. The value
  is chosen in SAM-003 and never changed afterwards: an installed app is updated only by a package
  with the same id **and** the same author certificate.
- `<access origin>` lists the API host. Whether the API must also answer CORS for a packaged app is
  `UNRESOLVED` (SAM-002, question 4). If it must, that is a backend task. It is not a reason to widen
  CORS by guessing.
- `package:*` verifies the produced `.wgt` the way LG verifies its IPK: unzip, parse the bundled JS
  at the floor, and check the signature files exist. A failure renames the file to `.wgt.rejected`.

## Testing

| Layer | Where | What it proves |
| --- | --- | --- |
| Core | the LG repository's Vitest suite | schedules, manifest, cache, outbox, playback |
| Adapter conformance | here, Vitest with a fake `tizen` / `webapis` global | `tizen-common` honours `Platform` the same way `web` does |
| Pin | `check:core` | this build runs the core that was tested |
| Bundle floor | the LG syntax gate, reused | no syntax or API newer than the floor reaches a TV |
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
| Credential sealed by hardware | ✓ | ✗ | ✗ | ✗ (Key Manager `UNRESOLVED`) | ✗ |
| ABSignage watermark | ✓ | ✓ | ✓ | ✓ shared UI | ✓ shared UI |
