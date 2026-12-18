# Digital-Signage-Samsung

Player-i Samsung **Tizen** i platformës Digital Signage. Ka skeletin (SAM-003): build, pin mbi bërthamën
e LG-së, portën dhe mjetet e paketimit. Ruajtja Tizen është shkruar (SAM-006, e provuar me `tizen` të
rremë), po ashtu identiteti dhe sekretet (SAM-005). Ç'bën TV-ja e vërtetë e mat SAM-002.

```bash
npm ci                        # edhe te ../Digital-Signage-LG: porta lexon mjetet e saj
npm run gate                  # check:core → lint → typecheck → test → dy build-et → check:syntax
```

## Ku është çfarë

| Çfarë | Ku |
| --- | --- |
| Çfarë teknologjie dhe pse, me burime | `docs/teknologjia-tizen.md` |
| **Vendimi (pranuar 2026-12-17)** | `../digital-signage/docs/adr/ADR-018-samsung-tizen-player.md` |
| Arkitektura e player-it | `docs/architecture/player-architecture.md` |
| Udhëzuesit për TV-në: certifikata, matjet, instalimi | `docs/runbook-*.md` |
| Rrugëtimi dhe 14 task-et | `tasks/MASTER_PLAN.md`, `tasks/P0/` … `tasks/P6/` |
| Gjendja, rregullat, cikli | `.claude/project-context.md`, `.claude/rules.md`, `.claude/workflow.md` |
| Kontratat që flet | `../digital-signage/docs/contracts/`: lexohen atje, nuk kopjohen |
| Bërthama që përdor | `../Digital-Signage-LG/src/`: e ndarë, jo e kopjuar |

## Dy produkte Samsung, një player

| | **Samsung Signage** (panel komercial) | **Samsung TV** (Smart TV i zakonshëm) |
| --- | --- | --- |
| Instalimi | Custom App nga URL ose USB (`sssp_config.xml`) | Developer Mode + `sdb` |
| Nisja vetë pas rrymës | ✓ | `UNRESOLVED` |
| Luajtja offline | ✓ (synimi) | `UNRESOLVED`: API-të janë publike, matet te SAM-002 |
| Përditësimi vetë | ✓ `<ver>` te `sssp_config.xml` | ✗ |
| Video njëkohësisht | 1 derisa të matet | 1 derisa të matet |
| Certifikata | Samsung, distributor **Partner** | Samsung, distributor me DUID-in e TV-së |

## Para commit-it të parë

- `certs/` dhe çdo `*.p12` **nuk commit-ohen**. Certifikata e autorit ruhet nga pronari si `keystore`-i
  i Android-it: pa të, asnjë pajisje nuk përditësohet më.
- Dyshemeja: **Tizen 5.0 (modelet 2019), Chromium M63**. Porta mban kufirin më të ulët të LG-së
  (Chromium 53), se bundle-i është kryesisht bërthama e përbashkët.
- Paketa: **`ABSignage1`**, app-i `ABSignage1.Player`. Nuk ndryshon më pas instalimit të parë.
