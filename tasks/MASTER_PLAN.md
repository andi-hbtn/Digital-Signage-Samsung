# Master Plan — Samsung Tizen player

The roadmap for this repository. It must reflect **actual repository state**, not intent. If it
disagrees with the filesystem, the filesystem is right and this file is stale.

Last updated: 2026-12-22 (SAM-012: rruga A e verifikuar nga paketa te paneli i operatorit, dhe çdo provë e simulatorit kontrollon që çiftimi, sesioni dhe heartbeat-i raportojnë versionin e paketës; rruga B e korrigjuar: pa kalim të ri te serveri dhe pa amendim kontrate; rreshti «propozim, pa ID» u hoq, sepse LG-041 dhe LG-042 i kishin mbyllur të dy kufijtë; 8/22 = 36,4 %). Para kësaj: 2026-12-21 (SAM-013 IN_PROGRESS: prova e kujtesës te simulatori, `kujtesa` — objektet e faqes nuk rriten, dhe rritja e kujtesës së JavaScript-it ishte kodi që përpilon motori; app-i i matjes 0.3.0 me foton 12 MP pranë videos, që seanca e parë në TV ta përgjigjet; simulatori me 19 prova; 8/22 = 36,4 %). Para kësaj: 2026-12-21 (SAM-022 DONE: rishikimi i zgjidhjes dhe i kodit — çiftimi që humbiste nga një lexim i dështuar, ekrani që zbrazej deri në 24 orë, radha e luajtjeve; te bërthama LG-053 … LG-057, pin-i te `bad125a`; simulatori me 18 prova; 8/22 = 36,4 %). Para kësaj: 2026-12-20 (SAM-021 DONE: rishikimi i plotë — player-i hapet pa internet, ikona, miu dhe menuja lundruese, zona orare nga TV-ja, instaluesi pa TV, app-i i matjes 0.2.0 me pyetjen 11; te bërthama LG-049 … LG-052, pin-i i ngritur; simulatori me 17 prova). Para kësaj: 2026-12-20 (SAM-001: Tizen CLI 2.5.25 i instaluar, paketa e parë e vërtetë, roja e autorit; 3 nga 5 kritere). Para kësaj: 2026-12-19 (pin-i te LG-044 … LG-048: luajtjet pas 8 ditësh, oraret pa rrjet, radha 20 000, sesioni i refuzuar, dyshemeja Chromium 53; simulatori me 14 prova). Para kësaj: 2026-12-19 (pin-i te LG-041/042/043; rruga e partnerit te SAM-001; udhëzuesi i panelit te SAM-012; simulatori i player-it, SAM-007; SAM-020 DONE: vula e markës mungonte në paketë; SAM-019: videoja rinis pas Home). Para kësaj: 2026-12-18 (SAM-018 DONE: nisja mbyll shkrimet që rryma i la përgjysmë dhe fshin shkarkimet e papërfunduara). Para kësaj: 2026-12-18 (SAM-017 DONE: sha256 llogaritet në pajisje; më parë një video me madhësinë e duhur dhe e prishur në mes pranohej). Para kësaj: 2026-12-18 (SAM-016 DONE, defekt kritik: asnjë shkrim në disk nuk do kalonte në pajisje, sepse `moveFile` merr dosjen e mbërritjes dhe jo skedarin). Para kësaj: 2026-12-18 (SAM-015 i ri, IN_PROGRESS: player-i e fik vetë mbrojtësin e ekranit; mbetet vëzhgimi në TV). Para kësaj: 2026-12-18 (SAM-002 IN_PROGRESS: app-i i matjes, serveri i provës dhe udhëzuesi i seancës gati; pyetja 10, mbrojtësi i ekranit, u shtua; seanca në TV pret SAM-001). Para kësaj: 2026-12-17 (SAM-012: gjetje — raportimi i përditësimit nuk ka rrugë as te LG-ja; dy rrugë për vendim të pronarit). Para kësaj: 2026-12-17 (SAM-010 IN_PROGRESS: udhëzuesi i instalimit në TV si DRAFT, me tabelën e matjeve për rrymën dhe Developer Mode). Para kësaj: 2026-12-17 (SAM-009 IN_PROGRESS: outbox-et, gabimet dhe heartbeat-i i bërthamës provuar përmes ruajtjes Tizen, me rindezje dhe rikthim rrjeti; pa kod të ri). Para kësaj: 2026-12-17 (SAM-005 IN_PROGRESS: identiteti `samsung-<UUID>` dhe sekretet në dy kopje, skedar + `localStorage`; aktivizimi i vërtetë i LG-së kalon mbi adapterin Tizen; mbeten provat në TV). Para kësaj: 2026-12-17 (SAM-006 IN_PROGRESS: ruajtja Tizen e shkruar dhe e provuar me `tizen` të rremë, suita e konformitetit e LG-së kalon; mbeten 24 orët offline dhe raporti i pajisjes, që presin SAM-002; LG-040 te LG-ja). Para kësaj: 2026-12-17 (SAM-004 DONE: backend-i njeh `TIZEN_*` dhe `WGT`, TASK-903 te `digital-signage`; ADR-018 u zhvendos atje). Para kësaj: 2026-12-17 (SAM-003 DONE: skeleti mbi bërthamën e LG-së, porta jeshile, ADR-018 i pranuar,
LG-038 dhe LG-039 te depoja e LG-së). Para kësaj: 2026-12-17 (SAM-001 IN_PROGRESS: «hello Tizen», udhëzuesi i certifikatës, instaluesi zyrtar
i CLI-së i gjetur dhe i lexuar; instalimi pret lejen. `main` është dega default). Para kësaj: 2026-12-17
(plani i parë: 14 task-e).

## Project Objective

I njëjti player që luajnë TV-të Android dhe LG, edhe në ekranet Samsung. Edhe këtu janë **dy**
platforma, sepse Samsung-u, si LG-ja, ka dy produkte:

- **Samsung Signage**: panelet komerciale. Kanë Custom App që niset vetë dhe përditësohet nga
  `sssp_config.xml`, dhe API partneri për rrymën dhe rindezjen. Këtu premtimi i plotë i produktit
  mbijeton.
- **Samsung TV**: Smart TV-të e zakonshme. Instalohen me Developer Mode. API-të e skedarëve janë
  publike, ndaj **mund** të luajnë offline. Kjo mbetet `UNRESOLVED` derisa ta provojë SAM-002.

Një player web (`.wgt`), mbi **bërthamën TypeScript të LG-së**, të ndarë dhe jo të kopjuar (ADR-018,
pranuar më 2026-12-17). Ky depo shton vetëm adapterët Tizen, paketimin dhe matjet. Besueshmëria para veçorive: një
ekran që luan gabim është bug; një ekran që nuk luan asgjë është katastrofë.

## Terminology

`tasks/P0/` … `tasks/P6/` janë dosje **fazash**. Fusha `## Priority` (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`)
nuk varet nga dosja. ID-të janë `SAM-0xx`, të dallueshme nga `TASK-0xx` (`digital-signage`) dhe
`LG-0xx` (`Digital-Signage-LG`), që një referencë mes depove të mos jetë kurrë e paqartë.

## Phase Overview

```text
P0 → IN_PROGRESS  Baza: mjetet, matjet, skeleti, backend-i, rishikimi  (4 done, 2 in progress)
P1 → IN_PROGRESS  Protokolli: çiftimi, identiteti, sekretet  (1 in progress: kodi gati, pret TV-në)
P2 → IN_PROGRESS  Përmbajtja: ruajtja lokale           (3 done, 1 in progress: kodi gati, pret TV-në)
P3 → IN_PROGRESS  Luajtja: zonat, dekoderat, mbrojtësi i ekranit  (3 in progress: kodi gati, pret TV-në; 1 TODO)
P4 → IN_PROGRESS  Telemetria                           (1 in progress: provuar në kod, pret TV-në)
P5 → IN_PROGRESS  Platformat: TV, panel                (1 in progress, 1 blocked)
P6 → IN_PROGRESS   Terreni: instalimi, 24/7, dyqani    (1 IN_PROGRESS, 2 TODO)
```

Skeleti ekziston (SAM-003): build, pin, porta dhe mjetet e paketimit. Ruajtja Tizen është shkruar
(SAM-006), po ashtu identiteti dhe sekretet (SAM-005), të dyja të provuara me `tizen` të rremë.
Backend-i i njeh të dy produktet Samsung (SAM-004 → TASK-903; mbetet deploy-i). Rruga kritike tani:
**SAM-001 → SAM-002** (matjet vendosin offline apo jo), që nis me pronarin. Mjeti i matjes është gati
(`docs/runbook-matjet-sam002.md`).

---

### P0 — Baza · **IN_PROGRESS**

**Objective:** mjetet, certifikatat dhe faktet, para se çdo vendim të mbështetet në tabelën e një
shitësi.

**Deliverables:**
- Tizen CLI + `sdb` + certifikata që TV-ja e pranon;
- njëmbëdhjetë matje në TV-në e pronarit;
- një skelet mbi bërthamën e LG-së me portën jeshile;
- backend-i që njeh `TIZEN_*`.

**Tasks:** 7. SAM-001, SAM-002, SAM-003, SAM-004, SAM-020, SAM-021, SAM-022.
**Depends on:** pronari (llogaria Samsung, TV në Developer Mode). ADR-018 u pranua më 2026-12-17.
**Exit criterion:** një `.wgt` i ndërtuar këtu hapet në TV-në e pronarit, dhe
`docs/reports/tizen-tv-measurements.md` u përgjigjet njëmbëdhjetë pyetjeve.

### P1 — Protokolli · **IN_PROGRESS**

**Objective:** TV-ja çiftohet nga paneli dhe mbetet e çiftuar pas rindezjes.
**Tasks:** 1. SAM-005.
**Exit criterion:** pajisja shfaqet te paneli si `TIZEN_TV` me versionin e saktë.

### P2 — Përmbajtja · **IN_PROGRESS**

**Objective:** media lokale, e verifikuar me sha256, me hapësirën e kontrolluar para shkarkimit.
**Tasks:** 4. SAM-006, SAM-016, SAM-017, SAM-018.
**Exit criterion:** 24 orë pa rrjet, luajtja nuk ndalet. Ose, nëse TV-ja e refuzon ruajtjen, regjimi i
degraduar i deklaruar.

### P3 — Luajtja · **IN_PROGRESS**

**Objective:** `FULL_SCREEN`, pastaj zonat, brenda buxhetit të matur të dekoderave.
**Tasks:** 4. SAM-007, SAM-008 (i kushtëzuar), SAM-015, SAM-019.
**Exit criterion:** 120 s matje me `DRITARE E ZEZË` = 0.

### P4 — Telemetria · **IN_PROGRESS**

**Objective:** heartbeat, proof-of-play dhe gabimet, të qëndrueshme pas rindezjes.
**Tasks:** 1. SAM-009.

### P5 — Platformat · **IN_PROGRESS**

**Objective:** premtimi i shkruar për secilin produkt Samsung, sipas matjeve.
**Tasks:** 2. SAM-010, SAM-011 (**BLOCKED**: paneli + certifikata e partnerit).

### P6 — Terreni · **IN_PROGRESS**

**Objective:** instalimi dhe përditësimi pa prekur panelin, 24/7, dhe vendimi për dyqanin.
**Tasks:** 3. SAM-012, SAM-013, SAM-014.

---

## Task table

| ID | Phase | Title | Status | Priority | Depends on |
| --- | --- | --- | --- | --- | --- |
| SAM-001 | P0 | Mjetet, llogaria Samsung dhe certifikatat | **IN_PROGRESS** 2026-12-20 (3 nga 5 kritere; CLI 2.5.25 dhe `sdb` 4.2.25 të instaluara, paketa e parë e vërtetë me certifikatë prove, një autor tjetër refuzohet; pronari: llogaria, Developer Mode, certifikata) | CRITICAL | — |
| SAM-002 | P0 | Matjet në TV-në Samsung të pronarit (11 pyetje) | **IN_PROGRESS** 2026-12-21 (app-i i matjes 0.3.0, me foton 12 MP të SAM-013 si hapin e fundit; serveri dhe udhëzuesi gati: 125 teste, 25 + 9 prova negative, një Chromium i vërtetë; 1 nga 6 kritere; seanca në TV pret SAM-001) | CRITICAL | SAM-001 |
| SAM-003 | P0 | Skeleti dhe bërthama e përbashkët me LG-në | **DONE** 2026-12-17 (`completed/P0/`; paketimi i parë i vërtetë më 2026-12-19) | HIGH | ADR-018, LG-038 ↗, LG-039 ↗ |
| SAM-004 | P0 | Backend-i njeh Samsung-un: `TIZEN_*` dhe `WGT` | **DONE** 2026-12-17 (TASK-903 te `digital-signage`; `completed/P0/`; deploy-i para player-it të parë) | CRITICAL | ADR-018 ✓ |
| SAM-005 | P1 | Çiftimi, identiteti dhe sekretet në Tizen | **IN_PROGRESS** 2026-12-17 (`samsung-<UUID>`, DUID-i pa u lexuar; sekretet në dy kopje ku asnjë vlerë e vjetër nuk fiton; aktivizimi, rindezja dhe 409-a provuar mbi `ActivationController` e vërtetë; 1 nga 4 kritere, 6 prova negative; të tjerat në TV) | HIGH | SAM-002, SAM-003, SAM-004 |
| SAM-006 | P2 | Ruajtja lokale: `tizen.filesystem` + `tizen.download` | **IN_PROGRESS** 2026-12-17 (`TizenStorage` + suita e konformitetit e LG-së me `tizen` të rremë, 2 nga 4 kritere; 4 prova negative; mbeten 24 orët offline dhe raporti i pajisjes → SAM-002) | CRITICAL | SAM-002, SAM-005, LG-040 ↗ |
| SAM-016 | P2 | Çdo shkrim në disk do dështonte në pajisje: `moveFile` merr dosjen, jo skedarin | **DONE** 2026-12-18 (`completed/P2/`; i remi ishte shkruar nga i njëjti keqlexim: 38 nga 211 teste bien sapo bëhet besnik; 14 prova negative; atomiciteti në TV → SAM-002) | CRITICAL | SAM-006 |
| SAM-017 | P2 | Një video e prishur në mes pranohej: sha256 nuk llogaritej në pajisje | **DONE** 2026-12-18 (`completed/P2/`; 64 KB + buxhet 8 ms, një herë për nisje; i njëjti hash si `sha256sum` mbi 600 MB; 24 prova negative; shpejtësia në TV → SAM-002) | HIGH | SAM-006, SAM-016 |
| SAM-018 | P2 | Një ndërprerje rryme nuk humb asnjë shkrim dhe nuk lë mbetje në disk | **DONE** 2026-12-18 (`completed/P2/`; nisja mbyll punën e mbetur; rindezje nga disku pas çdo hapi, për tri lloje `moveFile`; 12 nga 18 teste binin më parë; 18 prova negative) | HIGH | SAM-006, SAM-016, SAM-017 |
| SAM-007 | P3 | Luajtja: skedarë lokalë, zona, dekodera të matur | **IN_PROGRESS** 2026-12-21 (`npm run simulate`: 19 prova në Chromium të vërtetë kalojnë — zona, pa rrjet, ndërprerje rryme, Home, ora e korrigjuar, oraret, pezullimi, leja e luajtjeve, motor i vjetër, TV-ja para router-it, format i panjohur, ekran FHD, disku që hesht, kujtesa; 0 nga 4 kritere, të gjitha në TV) | CRITICAL | SAM-002, SAM-006 |
| SAM-008 | P3 | AVPlay si rrugë rezervë, vetëm nëse matja e kërkon | TODO (i kushtëzuar) | LOW | SAM-007 |
| SAM-009 | P4 | Telemetria në Tizen | **IN_PROGRESS** 2026-12-17 (pa kod të ri: radhët dhe heartbeat-i i LG-së mbi ruajtjen Tizen — offline → rindezje → online pa humbje e pa dyfishime; 2 prova negative; 0 nga 3 kritere, të treja në TV) | MEDIUM | SAM-005, SAM-006 |
| SAM-010 | P5 | Adapteri Tizen, `TIZEN_TV` | **IN_PROGRESS** 2026-12-17 (`docs/runbook-instalimi-tv.md` DRAFT; 0 nga 3 kritere, të treja në TV) | HIGH | SAM-005, SAM-006, SAM-007 |
| SAM-011 | P5 | Adapteri Tizen, `TIZEN_SIGNAGE` | **BLOCKED** (paneli + partneri) | HIGH | SAM-001, SAM-006, SAM-007, SAM-012 |
| SAM-012 | P6 | Instalimi në panel me `sssp_config.xml` dhe përditësimi vetë | TODO (mjeti dhe udhëzuesi DRAFT gati, 1 nga 2 kritere; raportimi i përditësimit kërkon vendim A/B te task-u; rruga A e verifikuar më 2026-12-22 dhe e provuar nga simulatori, rruga B pa amendim kontrate) | HIGH | SAM-001, SAM-003, SAM-004 |
| SAM-013 | P6 | Qëndrueshmëria 24/7 | **IN_PROGRESS** 2026-12-21 (pa TV: `npm run simulate -- kujtesa` gjykon DOM-in, dëgjuesit, elementet e medias dhe objektet e faqes pa kodin e JIT-it; app-i i matjes mat foton 12 MP pranë videos dhe e zbulon mbylljen nga TV-ja; 0 nga 4 kritere, të gjitha në TV) | HIGH | SAM-007, SAM-009, SAM-010/011 |
| SAM-014 | P6 | Botimi te Samsung Seller Office | TODO (vendim i pronarit) | LOW | SAM-010, SAM-013 |
| SAM-015 | P3 | Mbrojtësi i ekranit nuk guxon ta mbulojë përmbajtjen | **IN_PROGRESS** 2026-12-18 (fiket te nisja dhe pas çdo kthimi, për të dy produktet; 3 nga 4 kritere, 9 prova negative, `dist-tv` i provuar te Chromium-i; mbetet vëzhgimi në TV) | HIGH | SAM-002 |
| SAM-019 | P3 | Pas Home → kthim, videoja nuk guxon të mbetet e ngrirë | **IN_PROGRESS** 2026-12-19 (rinis 258 ms pas kthimit te simulatori; 2 nga 3 kritere, 11 prova negative; mbetet shikimi në TV) | HIGH | SAM-002 |
| SAM-020 | P0 | Vula e markës mungonte në paketë: ikonë imazhi të prishur mbi çdo ekran | **DONE** 2026-12-19 (`completed/P0/`; porta tani kërkon çdo skedar që player-i përdor, mbi build-in dhe mbi `.wgt`-në) | CRITICAL | SAM-003 |
| SAM-021 | P0 | Rishikimi i plotë i punës për Samsung | **DONE** 2026-12-20 (`completed/P0/`; 11 gjetje këtu dhe 4 te bërthama, LG-049 … LG-052; secila me provë që binte para) | HIGH | SAM-001, SAM-002, SAM-007 |
| SAM-022 | P0 | Rishikimi i zgjidhjes së SAM-021 dhe i cilësisë së kodit | **DONE** 2026-12-21 (`completed/P0/`; 7 gjetje, 5 prej tyre te bërthama, LG-053 … LG-057; simulatori `disku` bie mbi bërthamën e vjetër) | CRITICAL | SAM-021 |

**Totals:** 22 tasks · 8 DONE · 10 IN_PROGRESS · 3 TODO · 1 BLOCKED → **36,4 %**.

Numëruar nga tabela më lart më 2026-12-22:

```bash
awk -F'|' '/^\| SAM-/ {n++; if ($5 ~ /DONE/) d++} END {printf "%d/%d = %.1f%%\n", d, n, d/n*100}' tasks/MASTER_PLAN.md
```

## Jashtë kësaj depoje

| Ku | Çfarë | Pse |
| --- | --- | --- |
| `../digital-signage/docs/adr/` | ADR-018 ✓ (pranuar dhe zhvendosur 2026-12-17) | vendimet e platformës jetojnë atje |
| `../digital-signage/tasks/` | TASK-903 ✓ (migrimi `TIZEN_*`, release-i `WGT`, minimumi `TIZEN`) | kodi i backend-it është atje |
| `../Digital-Signage-LG/tasks/` | LG-038 ✓ (`TIZEN_*`, `WGT`) · LG-039 ✓ (`src/app/run-player.ts`) · LG-041 ✓ (luajtja e raportuar gjatë gjumit, SAM-009) · LG-042 ✓ (kufiri i `cache.quarantine`, SAM-018) · LG-049 … LG-052 ✓ (SAM-021) · LG-053 … LG-057 ✓ (SAM-022) | bërthama e përbashkët jeton atje |
