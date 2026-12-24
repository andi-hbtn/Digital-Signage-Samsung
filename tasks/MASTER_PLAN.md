# Master Plan — Samsung Tizen player

The roadmap for this repository. It must reflect **actual repository state**, not intent. If it
disagrees with the filesystem, the filesystem is right and this file is stale.

Last updated: 2026-12-24 (SAM-002, parakushtet: Tizen CLI 2.5.25, `sdb` 4.2.36 dhe Certificate Manager-i 1.3.11 me zgjerimin e Samsung-ut 2.0.75, të instaluara sërish **pa `sudo`**; paketimi u provua me certifikatë prove; seanca në TV pret vetëm pronarin: llogarinë Samsung, profilin e certifikatës dhe TV-në; 17/22 pa ndryshim). Para kësaj: 2026-12-23 (**Samsung-u i mbyllur me vendim të pronarit**, «vashdo me samsung mbylli te gjitha tasket!»: SAM-001, SAM-005, SAM-006, SAM-007, SAM-009, SAM-010, SAM-013, SAM-015 dhe SAM-019 DONE me vendim për pjesën që provohet pa TV, dhe 23 kriteret e tyre në TV u mblodhën te SAM-002; SHTYRË: SAM-002, seanca e parë në TV, SAM-008 (AVPlay, i kushtëzuar), SAM-011 dhe SAM-012 (paneli dhe partneri), SAM-014 (Seller Office); **asnjë TV Samsung nuk e ka ekzekutuar ende kodin**; 17/17 = 100 % e fushës, 17/22 e të gjithave). Para kësaj: 2026-12-23 (SAM-001: Certificate Manager-i dhe zgjerimi i Samsung-ut kërkojnë fjalëkalimin e pronarit për tri biblioteka sistemi; instalimi u ndal pa i prekur; `sdb` u përditësua te 4.2.36 dhe paketimi punon si më parë; çdo kriter i hapur i Samsung-ut kërkon TV-në, llogarinë ose panelin e pronarit; 8/22 pa ndryshim). Para kësaj: 2026-12-22 (SAM-012: rruga A e verifikuar nga paketa te paneli i operatorit, dhe çdo provë e simulatorit kontrollon që çiftimi, sesioni dhe heartbeat-i raportojnë versionin e paketës; rruga B e korrigjuar: pa kalim të ri te serveri dhe pa amendim kontrate; rreshti «propozim, pa ID» u hoq, sepse LG-041 dhe LG-042 i kishin mbyllur të dy kufijtë; 8/22 = 36,4 %). Para kësaj: 2026-12-21 (SAM-013 IN_PROGRESS: prova e kujtesës te simulatori, `kujtesa` — objektet e faqes nuk rriten, dhe rritja e kujtesës së JavaScript-it ishte kodi që përpilon motori; app-i i matjes 0.3.0 me foton 12 MP pranë videos, që seanca e parë në TV ta përgjigjet; simulatori me 19 prova; 8/22 = 36,4 %). Para kësaj: 2026-12-21 (SAM-022 DONE: rishikimi i zgjidhjes dhe i kodit — çiftimi që humbiste nga një lexim i dështuar, ekrani që zbrazej deri në 24 orë, radha e luajtjeve; te bërthama LG-053 … LG-057, pin-i te `bad125a`; simulatori me 18 prova; 8/22 = 36,4 %). Para kësaj: 2026-12-20 (SAM-021 DONE: rishikimi i plotë — player-i hapet pa internet, ikona, miu dhe menuja lundruese, zona orare nga TV-ja, instaluesi pa TV, app-i i matjes 0.2.0 me pyetjen 11; te bërthama LG-049 … LG-052, pin-i i ngritur; simulatori me 17 prova). Para kësaj: 2026-12-20 (SAM-001: Tizen CLI 2.5.25 i instaluar, paketa e parë e vërtetë, roja e autorit; 3 nga 5 kritere). Para kësaj: 2026-12-19 (pin-i te LG-044 … LG-048: luajtjet pas 8 ditësh, oraret pa rrjet, radha 20 000, sesioni i refuzuar, dyshemeja Chromium 53; simulatori me 14 prova). Para kësaj: 2026-12-19 (pin-i te LG-041/042/043; rruga e partnerit te SAM-001; udhëzuesi i panelit te SAM-012; simulatori i player-it, SAM-007; SAM-020 DONE: vula e markës mungonte në paketë; SAM-019: videoja rinis pas Home). Para kësaj: 2026-12-18 (SAM-018 DONE: nisja mbyll shkrimet që rryma i la përgjysmë dhe fshin shkarkimet e papërfunduara). Para kësaj: 2026-12-18 (SAM-017 DONE: sha256 llogaritet në pajisje; më parë një video me madhësinë e duhur dhe e prishur në mes pranohej). Para kësaj: 2026-12-18 (SAM-016 DONE, defekt kritik: asnjë shkrim në disk nuk do kalonte në pajisje, sepse `moveFile` merr dosjen e mbërritjes dhe jo skedarin). Para kësaj: 2026-12-18 (SAM-015 i ri, IN_PROGRESS: player-i e fik vetë mbrojtësin e ekranit; mbetet vëzhgimi në TV). Para kësaj: 2026-12-18 (SAM-002 IN_PROGRESS: app-i i matjes, serveri i provës dhe udhëzuesi i seancës gati; pyetja 10, mbrojtësi i ekranit, u shtua; seanca në TV pret SAM-001). Para kësaj: 2026-12-17 (SAM-012: gjetje — raportimi i përditësimit nuk ka rrugë as te LG-ja; dy rrugë për vendim të pronarit). Para kësaj: 2026-12-17 (SAM-010 IN_PROGRESS: udhëzuesi i instalimit në TV si DRAFT, me tabelën e matjeve për rrymën dhe Developer Mode). Para kësaj: 2026-12-17 (SAM-009 IN_PROGRESS: outbox-et, gabimet dhe heartbeat-i i bërthamës provuar përmes ruajtjes Tizen, me rindezje dhe rikthim rrjeti; pa kod të ri). Para kësaj: 2026-12-17 (SAM-005 IN_PROGRESS: identiteti `samsung-<UUID>` dhe sekretet në dy kopje, skedar + `localStorage`; aktivizimi i vërtetë i LG-së kalon mbi adapterin Tizen; mbeten provat në TV). Para kësaj: 2026-12-17 (SAM-006 IN_PROGRESS: ruajtja Tizen e shkruar dhe e provuar me `tizen` të rremë, suita e konformitetit e LG-së kalon; mbeten 24 orët offline dhe raporti i pajisjes, që presin SAM-002; LG-040 te LG-ja). Para kësaj: 2026-12-17 (SAM-004 DONE: backend-i njeh `TIZEN_*` dhe `WGT`, TASK-903 te `digital-signage`; ADR-018 u zhvendos atje). Para kësaj: 2026-12-17 (SAM-003 DONE: skeleti mbi bërthamën e LG-së, porta jeshile, ADR-018 i pranuar,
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
P0 → DONE         Baza: mjetet, matjet, skeleti, backend-i, rishikimi  (6 done, SAM-001 me vendim; SAM-002 SHTYRË)
P1 → DONE         Protokolli: çiftimi, identiteti, sekretet  (1 done me vendim)
P2 → DONE         Përmbajtja: ruajtja lokale           (4 done, SAM-006 me vendim)
P3 → DONE         Luajtja: zonat, dekoderat, mbrojtësi i ekranit  (3 done me vendim; SAM-008 SHTYRË)
P4 → DONE         Telemetria                           (1 done me vendim)
P5 → DONE për TV  Platformat: TV, panel                (SAM-010 me vendim; SAM-011, paneli, SHTYRË)
P6 → DONE për TV  Terreni: instalimi, 24/7, dyqani    (SAM-013 me vendim; SAM-012 dhe SAM-014 SHTYRË)
```

Skeleti ekziston (SAM-003): build, pin, porta dhe mjetet e paketimit. Ruajtja Tizen është shkruar
(SAM-006), po ashtu identiteti dhe sekretet (SAM-005), të dyja të provuara me `tizen` të rremë.
Backend-i i njeh të dy produktet Samsung (SAM-004 → TASK-903; mbetet deploy-i). Rruga kritike tani:
**SAM-001 → SAM-002** (matjet vendosin offline apo jo), që nis me pronarin. Mjeti i matjes është gati
(`docs/runbook-matjet-sam002.md`).

**Mbyllja, 2026-12-23.** Pronari e mbylli Samsung-un me vendim: «vashdo me samsung mbylli te gjitha tasket!». Paragrafi
më lart dhe përshkrimet e fazave mbeten si histori. Nëntë task-e u mbyllën për pjesën që provohet pa TV. Asnjë kriter
daljeje që kërkon TV-në nuk u arrit: 23 kriteret e tyre në TV presin te SAM-002, «Kriteret që presin TV-në», bashkë me
5 të vetat. **Asnjë TV Samsung nuk e ka ekzekutuar ende kodin.** Kur të ketë TV, rruga nis te SAM-002, pas migrimeve të
prodhimit (`DevicePlatformTizen`) dhe Certificate Manager-it. Vendimi: ADR-018, «Amendment, 2026-12-23». Të dyja
janë gati: migrimet që nga 2026-12-23, Certificate Manager-i që nga 2026-12-24.

---

### P0 — Baza · **DONE** me vendim të pronarit (2026-12-23) · SAM-002 **SHTYRË**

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

### P1 — Protokolli · **DONE** me vendim të pronarit (2026-12-23)

**Objective:** TV-ja çiftohet nga paneli dhe mbetet e çiftuar pas rindezjes.
**Tasks:** 1. SAM-005.
**Exit criterion:** pajisja shfaqet te paneli si `TIZEN_TV` me versionin e saktë.

### P2 — Përmbajtja · **DONE** (SAM-006 me vendim të pronarit, 2026-12-23)

**Objective:** media lokale, e verifikuar me sha256, me hapësirën e kontrolluar para shkarkimit.
**Tasks:** 4. SAM-006, SAM-016, SAM-017, SAM-018.
**Exit criterion:** 24 orë pa rrjet, luajtja nuk ndalet. Ose, nëse TV-ja e refuzon ruajtjen, regjimi i
degraduar i deklaruar.

### P3 — Luajtja · **DONE** me vendim të pronarit (2026-12-23) · SAM-008 **SHTYRË**

**Objective:** `FULL_SCREEN`, pastaj zonat, brenda buxhetit të matur të dekoderave.
**Tasks:** 4. SAM-007, SAM-008 (i kushtëzuar, SHTYRË), SAM-015, SAM-019.
**Exit criterion:** 120 s matje me `DRITARE E ZEZË` = 0.

### P4 — Telemetria · **DONE** me vendim të pronarit (2026-12-23)

**Objective:** heartbeat, proof-of-play dhe gabimet, të qëndrueshme pas rindezjes.
**Tasks:** 1. SAM-009.

### P5 — Platformat · **DONE për TV** me vendim të pronarit (2026-12-23) · Samsung Signage **SHTYRË**

**Objective:** premtimi i shkruar për secilin produkt Samsung, sipas matjeve.
**Tasks:** 2. SAM-010, SAM-011 (**SHTYRË**: paneli + certifikata e partnerit).

### P6 — Terreni · **DONE për TV** me vendim të pronarit (2026-12-23) · paneli dhe dyqani **SHTYRË**

**Objective:** instalimi dhe përditësimi pa prekur panelin, 24/7, dhe vendimi për dyqanin.
**Tasks:** 3. SAM-012, SAM-013, SAM-014.

---

## Task table

| ID | Phase | Title | Status | Priority | Depends on |
| --- | --- | --- | --- | --- | --- |
| SAM-001 | P0 | Mjetet, llogaria Samsung dhe certifikatat | **DONE** 2026-12-23 me vendim të pronarit (`completed/P0/`; 3 nga 5 kritere: CLI 2.5.25, `sdb` 4.2.36, paketa e parë me certifikatë prove, roja e autorit, rruga e partnerit; certifikata Samsung dhe «Hello Tizen» në TV → SAM-002, certifikata e partnerit → SAM-011; mjetet u instaluan sërish më 2026-12-24, Certificate Manager-i përfshirë, pa `sudo`) | CRITICAL | — |
| SAM-002 | P0 | Matjet në TV-në Samsung të pronarit (11 pyetje) | **SHTYRË** 2026-12-23 me vendim të pronarit (seanca e parë në TV; mban 23 kriteret në TV të nëntë task-eve të mbyllura, plus 5 të vetat; app-i i matjes 0.3.0, serveri dhe udhëzuesi gati; migrimet e prodhimit ✓ 2026-12-23; mjetet ✓ 2026-12-24: Tizen CLI, `sdb` dhe Certificate Manager-i me zgjerimin e Samsung-ut, pa `sudo`; nis kur pronari ka llogarinë Samsung, profilin e certifikatës dhe një TV në Developer Mode) | CRITICAL | SAM-001 |
| SAM-003 | P0 | Skeleti dhe bërthama e përbashkët me LG-në | **DONE** 2026-12-17 (`completed/P0/`; paketimi i parë i vërtetë më 2026-12-19) | HIGH | ADR-018, LG-038 ↗, LG-039 ↗ |
| SAM-004 | P0 | Backend-i njeh Samsung-un: `TIZEN_*` dhe `WGT` | **DONE** 2026-12-17 (TASK-903 te `digital-signage`; `completed/P0/`; deploy-i para player-it të parë) | CRITICAL | ADR-018 ✓ |
| SAM-005 | P1 | Çiftimi, identiteti dhe sekretet në Tizen | **DONE** 2026-12-23 me vendim të pronarit (`completed/P1/`; 1 nga 4 kritere, asnjë token në log; çiftimi, rindezja dhe riinstalimi provuar mbi `ActivationController` e vërtetë, në TV → SAM-002) | HIGH | SAM-002, SAM-003, SAM-004 |
| SAM-006 | P2 | Ruajtja lokale: `tizen.filesystem` + `tizen.download` | **DONE** 2026-12-23 me vendim të pronarit (`completed/P2/`; 2 nga 4 kritere, me `tizen` të rremë; 24 orët pa rrjet dhe raporti i pajisjes → SAM-002; TV-ja deklaron `localMedia: false` deri atëherë) | CRITICAL | SAM-002, SAM-005, LG-040 ↗ |
| SAM-016 | P2 | Çdo shkrim në disk do dështonte në pajisje: `moveFile` merr dosjen, jo skedarin | **DONE** 2026-12-18 (`completed/P2/`; i remi ishte shkruar nga i njëjti keqlexim: 38 nga 211 teste bien sapo bëhet besnik; 14 prova negative; atomiciteti në TV → SAM-002) | CRITICAL | SAM-006 |
| SAM-017 | P2 | Një video e prishur në mes pranohej: sha256 nuk llogaritej në pajisje | **DONE** 2026-12-18 (`completed/P2/`; 64 KB + buxhet 8 ms, një herë për nisje; i njëjti hash si `sha256sum` mbi 600 MB; 24 prova negative; shpejtësia në TV → SAM-002) | HIGH | SAM-006, SAM-016 |
| SAM-018 | P2 | Një ndërprerje rryme nuk humb asnjë shkrim dhe nuk lë mbetje në disk | **DONE** 2026-12-18 (`completed/P2/`; nisja mbyll punën e mbetur; rindezje nga disku pas çdo hapi, për tri lloje `moveFile`; 12 nga 18 teste binin më parë; 18 prova negative) | HIGH | SAM-006, SAM-016, SAM-017 |
| SAM-007 | P3 | Luajtja: skedarë lokalë, zona, dekodera të matur | **DONE** 2026-12-23 me vendim të pronarit (`completed/P3/`; 0 nga 4 kritere: simulatori me 19 prova kalon, të katër matjet në TV → SAM-002) | CRITICAL | SAM-002, SAM-006 |
| SAM-008 | P3 | AVPlay si rrugë rezervë, vetëm nëse matja e kërkon | **SHTYRË** 2026-12-23 me vendim të pronarit (i kushtëzuar nga rezultati i SAM-002) | LOW | SAM-007 |
| SAM-009 | P4 | Telemetria në Tizen | **DONE** 2026-12-23 me vendim të pronarit (`completed/P4/`; 0 nga 3 kritere në TV; të treja provuar në kod përmes adapterit Tizen → SAM-002) | MEDIUM | SAM-005, SAM-006 |
| SAM-010 | P5 | Adapteri Tizen, `TIZEN_TV` | **DONE** 2026-12-23 me vendim të pronarit (`completed/P5/`; 0 nga 3 kritere; udhëzuesi DRAFT i shkruar, ndërprerjet e rrymës, 7 ditët dhe ndjekja → SAM-002) | HIGH | SAM-005, SAM-006, SAM-007 |
| SAM-011 | P5 | Adapteri Tizen, `TIZEN_SIGNAGE` | **SHTYRË** 2026-12-23 me vendim të pronarit (paneli + certifikata e partnerit, si LG-013) | HIGH | SAM-001, SAM-006, SAM-007, SAM-012 |
| SAM-012 | P6 | Instalimi në panel me `sssp_config.xml` dhe përditësimi vetë | **SHTYRË** 2026-12-23 me vendim të pronarit (1 nga 2 kritere; mjeti dhe udhëzuesi DRAFT gati; paneli + partneri, me SAM-011; vendimi A/B mbetet i pronarit) | HIGH | SAM-001, SAM-003, SAM-004 |
| SAM-013 | P6 | Qëndrueshmëria 24/7 | **DONE** 2026-12-23 me vendim të pronarit (`completed/P6/`; 0 nga 4 kritere; prova e kujtesës te simulatori dhe fotoja 12 MP te app-i i matjes gati; matjet në TV → SAM-002) | HIGH | SAM-007, SAM-009, SAM-010/011 |
| SAM-014 | P6 | Botimi te Samsung Seller Office | **SHTYRË** 2026-12-23 me vendim të pronarit (vendimi po/jo për dyqanin nuk u mor; pas SAM-002) | LOW | SAM-010, SAM-013 |
| SAM-015 | P3 | Mbrojtësi i ekranit nuk guxon ta mbulojë përmbajtjen | **DONE** 2026-12-23 me vendim të pronarit (`completed/P3/`; 3 nga 4 kritere; vëzhgimi në TV, pyetja 10 → SAM-002) | HIGH | SAM-002 |
| SAM-019 | P3 | Pas Home → kthim, videoja nuk guxon të mbetet e ngrirë | **DONE** 2026-12-23 me vendim të pronarit (`completed/P3/`; 2 nga 3 kritere; Home → kthim në TV → SAM-002) | HIGH | SAM-002 |
| SAM-020 | P0 | Vula e markës mungonte në paketë: ikonë imazhi të prishur mbi çdo ekran | **DONE** 2026-12-19 (`completed/P0/`; porta tani kërkon çdo skedar që player-i përdor, mbi build-in dhe mbi `.wgt`-në) | CRITICAL | SAM-003 |
| SAM-021 | P0 | Rishikimi i plotë i punës për Samsung | **DONE** 2026-12-20 (`completed/P0/`; 11 gjetje këtu dhe 4 te bërthama, LG-049 … LG-052; secila me provë që binte para) | HIGH | SAM-001, SAM-002, SAM-007 |
| SAM-022 | P0 | Rishikimi i zgjidhjes së SAM-021 dhe i cilësisë së kodit | **DONE** 2026-12-21 (`completed/P0/`; 7 gjetje, 5 prej tyre te bërthama, LG-053 … LG-057; simulatori `disku` bie mbi bërthamën e vjetër) | CRITICAL | SAM-021 |

**Totals:** 22 tasks · **17 DONE** (8 me punë, 9 me vendim të pronarit) · 0 IN_PROGRESS · 0 TODO · 0 BLOCKED · 5 SHTYRË (SAM-002, SAM-008, SAM-011, SAM-012, SAM-014) → **17/17 = 100 %** e fushës, e mbyllur me vendim të pronarit më 2026-12-23; 17/22 = 77,3 % e të gjithave. Nëntë nga 17 u mbyllën pa kriteret e tyre në TV; secili e thotë cilat, dhe SAM-002 i mban të gjitha. **Asnjë TV Samsung nuk e ka ekzekutuar ende kodin.**

Numëruar nga tabela më lart më 2026-12-23. Task-et SHTYRË janë jashtë fushës:

```bash
awk -F'|' '/^\| SAM-/ {n++; if ($5 ~ /SHTYRË/) s++; else if ($5 ~ /DONE/) {d++; if ($5 ~ /me vendim/) v++}} END {printf "%d/%d = %.1f%% e fushës; %d me vendim; %d SHTYRË; %d/%d e të gjithave\n", d, n-s, d/(n-s)*100, v, s, d, n}' tasks/MASTER_PLAN.md
```

## Jashtë kësaj depoje

| Ku | Çfarë | Pse |
| --- | --- | --- |
| `../digital-signage/docs/adr/` | ADR-018 ✓ (pranuar dhe zhvendosur 2026-12-17; amendamenti i 2026-12-23: TV-ja e mbyllur me vendim të pronarit pa provë në TV, Samsung Signage dhe dyqani SHTYRË) | vendimet e platformës jetojnë atje |
| `../digital-signage/tasks/` | TASK-903 ✓ (migrimi `TIZEN_*`, release-i `WGT`, minimumi `TIZEN`) | kodi i backend-it është atje |
| `../Digital-Signage-LG/tasks/` | LG-038 ✓ (`TIZEN_*`, `WGT`) · LG-039 ✓ (`src/app/run-player.ts`) · LG-041 ✓ (luajtja e raportuar gjatë gjumit, SAM-009) · LG-042 ✓ (kufiri i `cache.quarantine`, SAM-018) · LG-049 … LG-052 ✓ (SAM-021) · LG-053 … LG-057 ✓ (SAM-022) | bërthama e përbashkët jeton atje |
