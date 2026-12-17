# ADR-018 (proposal): Samsung Tizen player on the LG player's core

## Status

**ACCEPTED** (2026-12-17), by the owner: «vashdo me taskun e radhës», then «mos ndalo derisa të
mbarojnë task-et… ideja është e qartë se çfarë do duhet të bëjmë». Read as acceptance of this proposal,
with `ABSignage1` as the package id. The owner can still reverse it; nothing here has been pushed.

Implemented so far: LG-038 and LG-039 in `Digital-Signage-LG`, and the skeleton here (SAM-003).
Refined during SAM-003: **one** Tizen adapter instead of two (decision 2).

This file sits in `Digital-Signage-Samsung` only while it is a proposal. Platform decisions live in
`../digital-signage/docs/adr/` (`docs/adr/README.md` here explains the two levels). Once the owner
accepts it, it moves there as `ADR-018-samsung-tizen-player.md`, and this file becomes a one-line
pointer. It was not written there directly because `digital-signage` had an unfinished branch
(`task-902-dhe-lg-037`) with uncommitted work on 2026-12-17.

Owner's request (2026-12-17): «Do të zhvillojmë të njëjtën gjë edhe për TV që kanë OS Tizen, që është
ajo e Samsung… e njëjta procedurë pune që kemi ndjekur për Android, LG.»

The facts this proposal rests on, with sources and the `UNRESOLVED` list, are in
`docs/teknologjia-tizen.md`.

## Context

"Samsung Tizen" names two products, exactly as "LG webOS" did in ADR-017:

- **Samsung Signage**: commercial displays. Install a "Custom App" from a URL or USB, launch it
  after power-on, and expose the Samsung Product API (`webapis.js`, formerly SSSP's `b2bapis.js`).
  That API is partner-privileged.
- **Samsung TV**: consumer Smart TVs. Developer Mode installs, no documented auto-launch, public APIs
  only.

Three facts differ from LG and shape this decision:

1. **The file and download APIs are public.** `tizen.filesystem` and `tizen.download` carry public
   privileges, with a `wgt-private` root and a header map on the download request. On LG TV the
   platform forbids a web app from storing media. On a Samsung TV it may not. If SAM-002 measures
   that it works on a retail set, the ADR-001 amendment that ADR-017 needed for LG TV does **not**
   apply to Samsung TV.
2. **The web engine is newer at the floor.** Tizen 5.0 (2019) ships Chromium M63, and the LG core's
   bundle is already gated at Chromium 53. The same build output fits without a new syntax gate.
3. **The LG core is nearly platform-free already.** On 2026-12-17 a search of
   `Digital-Signage-LG/src/core` for webOS coupling found three places:
   - `api/contract.ts`: `PlatformName`;
   - `state/activation.ts`: the kind-to-platform mapping;
   - `update/self-update.ts`: `APK | IPK` and `isWebOs`.

   `src/ui` has none, and the rest are comments. The core imports only `platform/types.ts` across the
   boundary, and ESLint enforces that.

## Decision

**1. A Tizen Web Application (`.wgt`), not Tizen .NET.**

Panels accept a Custom App only as a web app (`webtype tizen`). Web apps run on every model year since
2017. A web app also lets us reuse the core in point 2. Tizen .NET would mean rewriting a player that
already exists and is proven.

**2. One core for both web players: the LG core, shared, not copied.**

`Digital-Signage-Samsung` holds three things:

- one Tizen adapter, `src/platform/tizen`, whose `kind` (`TIZEN_SIGNAGE` or `TIZEN_TV`) selects the
  capabilities. Both products expose the same public `tizen.*` APIs, so two modules would only be two
  places to keep in step. The partner-only Product API, when it comes (SAM-011), sits behind an
  optional `Platform` member, as `power` does on LG;
- its own `main.ts`, one `config.xml` template and packaging tools;
- its plan and docs.

It takes `src/core`, `src/ui`, `src/app` (the player wiring), `src/platform/types.ts`,
`src/platform/http`, the in-memory `web` adapter and the engine gate `tools/floor-checks.mjs` from the
sibling `../Digital-Signage-LG` checkout. Sharing works like this:

- **Path aliases in Vite and `tsconfig`.** No files are copied.
- **A pin.** `core.lock` holds the LG commit this repository was last verified against. The gate
  fails when those paths in the sibling differ from that commit. This is the same "one copy, read from
  the sibling" rule the project already uses for `schedule-vectors.json` (TASK-886).
- **Two small tasks in the LG repository**, behaviour-neutral for LG and proven by LG's own gate:
  - **LG-038** widens the three coupled places from Context: `PlatformKind` and `PlatformName` gain
    `TIZEN_SIGNAGE` and `TIZEN_TV`, `UpdatePackageKind` gains `WGT`, the activation mapping becomes a
    lookup, and self-update accepts only its own family's package;
  - **LG-039** moves the whole wiring out of LG's `main.ts` into `src/app/run-player.ts`
    (`startPlayer(createPlatform, config)`), so Samsung's `main.ts` picks an adapter and nothing else.

A copy was rejected. `ScheduleEvaluator.kt` and `schedule.ts` already show what two copies cost:
every fix twice, or two screens choosing different campaigns.

**3. TypeScript, no UI framework, the same ES2015 bundle gate as LG.**

The v1 floor is **Tizen 5.0 (2019, Chromium M63)**, for two reasons:

- Tizen 3.0 (Chromium M47) cannot run ES2015 and would need its own ES5 build.
- Tizen 4.0 has only the filesystem API that 5.0 deprecates, so supporting it doubles the storage
  adapter.

2018 models are added by a separate task only if they exist in the field.

**4. HTML5 `<video>` / `<img>`, as on LG. AVPlay only on evidence.**

The LG playback surface and decoder queue are reused unchanged. AVPlay is a hardware plane positioned
with `setDisplayRect` in 1920×1080 coordinates. It enters only if SAM-002 shows `<video>` failing for a
case we need, such as a local file, HEVC or 4K.

**5. `maxConcurrentVideos` is 1 until measured,** on a named model and firmware. This is the same rule
and the same `DecoderArbiter` as ADR-017.

**6. Credentials as on LG (ADR-005 amendment of ADR-017).**

The enrollment token is stored without a hardware seal, and revocation is the control. Whether Tizen's
Key Manager API is available to a TV web app is `UNRESOLVED`. If SAM-002 proves it, it is adopted.
Until then there is no obfuscation dressed up as encryption.

**7. Device identity.** Use `webapis.productinfo.getDuid()` if SAM-002 proves it stable and reachable
with our certificate. Otherwise use a UUID v4 persisted in `wgt-private` and mirrored in
`localStorage`, as on LG TV. Both satisfy the contract's `^[A-Za-z0-9._:-]+$`, ≤100.

**8. Install and update follow each product's route.**

- **Signage:** a Custom App from `sssp_config.xml` + `.wgt` over HTTPS. The release server bumps
  `<ver>`, and the panel's own update mechanism is the first update path. App-managed update comes
  later and reports to `POST /player/update/:enrollmentId/status`.
- **TV:** Developer Mode with `sdb` for demonstration and small installations. A Seller Office
  publication is a separate owner decision.

**9. Signing material is never committed.** The author certificate (`author.p12`), the distributor
certificates and their passwords are treated like Android's keystore. They are required by the
packaging step, absent from git, and backed up by the owner. **An update must be signed with the same
author certificate as the original install**, so losing it means losing the fleet's update path.

## Consequences

- **The backend learns two more platforms (SAM-004 → a `digital-signage` task, as TASK-880 was for
  LG).** `devices.platform` is a MySQL `ENUM('ANDROID','WEBOS_SIGNAGE','WEBOS_TV')`, so this needs a
  migration. `PLAYER_UPDATE_*` gains a Tizen release that describes a `WGT`, and an Android or LG
  device must never be handed one. `ValidationPipe` runs with `forbidNonWhitelisted: true`, so **the
  server deploys before any Samsung player ships**.
- **The LG repository becomes the home of the shared web core.** A core change for Samsung is made and
  gated there first. Samsung's gate then proves it against the new pin. If a third web platform ever
  arrives, extracting the core into its own package is the next step, not a second copy.
- **Media formats.** H.264 in MP4 is the common ground. HEVC, VP9 and AV1 vary by model year
  (`UNRESOLVED` per model). Images stay JPEG and PNG (TASK-857).
- **A partner relationship with Samsung is needed for panels.** Custom App install reportedly needs a
  partner-level distributor certificate. Until one exists, the Signage adapter can be built but not
  installed, the same position LG-013 is in.

## Alternatives considered

- **Copy the LG core into this repository.** Rejected: two copies of the cache and playback logic.
- **Extract the core into a new shared package now.** It is the clean long-term shape. It was deferred
  because it would refactor the LG repository during LG-008's soak, for a benefit the sibling pin
  delivers today.
- **Git submodule of the LG repository.** It pins natively, but nests a second checkout that the owner
  would have to keep in step by hand. The sibling checkout already exists on every machine that builds
  these players.
- **Tizen .NET.** Rejected, see Decision 1.
- **A hosted web page through the URL Launcher.** Rejected: there are no Tizen device APIs, so there is
  no local media and no offline playback. On Tizen 8.0, `<type>url</type>` is reported to be ignored
  silently.
- **Middleware such as signageOS.** Rejected for the reasons ADR-017 gives.

## Related documents

- `docs/teknologjia-tizen.md`: the research, with sources
- `docs/architecture/player-architecture.md`: the player's structure
- `../digital-signage/docs/adr/ADR-017-lg-webos-player.md`: the LG decision this one follows
- `../digital-signage/docs/contracts/`: unchanged by this proposal
- `tasks/MASTER_PLAN.md`: SAM-001 … SAM-014
