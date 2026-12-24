# Project context — Samsung Tizen player

The operational index: what is done, what is measured, what is blocked. Newest first.

**SAM-002: mjetet gati, pa `sudo`** (2026-12-24, dega `sam-001-mjetet-pa-sudo`). **17/17 = 100 % e fushës, 17/22 e të
gjithave**, pa ndryshim.
- Tizen CLI 2.5.25 dhe `sdb` 4.2.36 u instaluan sërish, sepse mungonin.
- Certificate Manager-i 1.3.11 dhe zgjerimi i Samsung-ut 2.0.75 u instaluan nga paketat zyrtare, me gjurmën e
  verifikuar, **pa `sudo`**. As dritarja, as pjesa e saj e zgjerimit nuk kanë nevojë për bibliotekat KDE ose për WebKit-in.
  Shih SAM-001, «Instalimi i dytë, pa `sudo`».
- Certificate Manager-i niset me GTK3, sepse GTK2 mungon. Hyrja në llogarinë Samsung hapet te shfletuesi i jashtëm, me
  kthim te `localhost:4794`. Ai lë një server `sdb` të ndezur, ndaj pas seancës duhet `sdb kill-server`.
- Paketimi i player-it dhe i app-it të matjes u provua me një certifikatë prove. Gjurma e autorit nuk u shënua, dhe
  gjithçka u fshi.
- SAM-002 pret vetëm pronarin: llogarinë Samsung, profilin e certifikatës dhe TV-në në Developer Mode.
- Asnjë ndryshim kodi. Pin-i mbetet pa ndryshim (`bad125a`).

**Samsung-u i mbyllur me vendim të pronarit** (2026-12-23, dega `sam-mbyllja-me-vendim`). **17/17 = 100 % e fushës, 17/22 e të gjithave.**
- Vendimi: «vashdo me samsung mbylli te gjitha tasket!». I njëjti rregull si te LG-ja: ajo që nuk u provua shkruhet e
  paprovuar, jo e kryer.
- DONE me vendim, për pjesën që provohet pa TV: SAM-001, SAM-005, SAM-006, SAM-007, SAM-009, SAM-010, SAM-013, SAM-015,
  SAM-019. Secili nga 23 kriteret e tyre në TV mban shënimin «E paprovuar në TV; kalon te SAM-002».
- SHTYRË: SAM-002 (seanca e parë në TV, me 23 kriteret plus 5 të vetat), SAM-008 (AVPlay, nga rezultati i SAM-002),
  SAM-011 dhe SAM-012 (paneli dhe certifikata e partnerit, si LG-013), SAM-014 (Seller Office, vendim i pronarit).
- **Asnjë TV Samsung nuk e ka ekzekutuar ende kodin.** TV-ja deklaron `localMedia: false` derisa pyetja 1 e SAM-002 të
  thotë ndryshe.
- Para seancës në TV: migrimet e prodhimit (`DevicePlatformTizen` është njëri nga dy të paekzekutuarit), Certificate
  Manager-i me fjalëkalimin e pronarit, llogaria Samsung dhe TV-ja në Developer Mode.
- ADR-018 mori amendamentin e 2026-12-23 te `digital-signage`. Dy lidhje te `tasks/P0/SAM-004.md` (task-u ishte te
  `completed/`) u ndreqën; arkitektura thotë 19 prova simulatori, jo 17.
- Pin-i pa ndryshim (`bad125a`); asnjë ndryshim kodi.

**SAM-001: Certificate Manager-i kërkon pronarin** (2026-12-23, dega `sam-mbyllja-me-vendim`). **8/22 task-e, 36,4 %.**
- `package-manager-cli.bin install Certificate-Manager cert-add-on` fillimisht përditëson gjithçka pa pyetur (`sdb` 4.2.36;
  CLI mbetet 2.5.25), pastaj kërkon me `pkexec` tri biblioteka sistemi për `heaptrack`. U ndal aty; asgjë nuk u instalua në
  sistem. Pronari e ekzekuton vetë komandën, me fjalëkalimin (`docs/runbook-certifikata-developer-mode.md`, hapi 4).
- Çdo kriter i hapur i Samsung-ut (30) kërkon TV-në, llogarinë Samsung, një panel ose vendimin e pronarit. Asnjë TV Samsung
  nuk u gjet në rrjet (portat 26101 dhe 8001).

**SAM-012: rruga A e verifikuar, rruga B e korrigjuar** (2026-12-22, dega `sam-012-versioni-i-raportuar`). **8/22 task-e, 36,4 %.**
- Versioni i `package.json` arrin te paneli i operatorit pa kod të ri: build-i, pastaj çiftimi, sesioni dhe heartbeat-i,
  pastaj serveri dhe karta e pajisjes. Çdo provë e simulatorit e kontrollon tani (19 nga 19); dy prova negative.
- Rruga B nuk kërkon amendim kontrate as kalim të ri te serveri. Heartbeat-i e kalon vetë gjendjen në `INSTALLED` kur
  ka objektiv, dhe objektivin e cakton `GET /player/update`. Mbetet pa `FAILED`, dhe kohortën e serverit paneli nuk e njeh.
- Rreshti «propozim, pa ID» i MASTER_PLAN-it u hoq: LG-041 dhe LG-042 i kishin mbyllur të dy kufijtë më 2026-12-19.
- Pin-i pa ndryshim (`bad125a`); asnjë ndryshim te bërthama.

**SAM-013 IN_PROGRESS: qëndrueshmëria, pjesa pa TV** (2026-12-21, dega `sam-013-qendrueshmeria`). **8/22 task-e, 36,4 %.**
- Simulatori: prova `kujtesa` (19 gjithsej). Gjykon DOM-in, dëgjuesit, elementet e medias dhe objektet e faqes pa kodin e
  përpiluar. 2 minuta, ~183 luajtje: +9 deri +11 KB objekte (52–61 B për luajtje), +0 nyje, +0 dëgjues. Kap dy rrjedhje
  të qëllimshme.
- Gjetja e parë, «kujtesa e JavaScript-it rritet ~450 B për luajtje», nuk ishte e player-it: ishte kodi i përpiluar (JIT)
  dhe konsola. E treguan dy fotografi të kujtesës; prova i lë te `build/simulate/kujtesa/` për çdo dështim.
- App-i i matjes 0.3.0: foto 12 MP pranë videos, hapi i fundit i suitës. Një mbyllje nga TV-ja e thotë nisja e radhës.
  Në Chromium-in e laptopit, një foto 12 MP në ekran i shtoi faqes ~117 MB: rrezik real për kufirin 120 MB të TV-së.
- Pin-i pa ndryshim (`bad125a`); asnjë ndryshim te bërthama.

**SAM-022 DONE: rishikimi i zgjidhjes dhe i kodit** (2026-12-21, dega `sam-022-rishikimi`). **8/22 task-e, 36,4 %.**
- Te bërthama, te LG-ja: **LG-056** (një lexim i dështuar në nisje fshinte çiftimin), **LG-057** (një lexim i dështuar
  zbrazte ekranin deri në 24 orë; radha harrohej kur disku heshte), **LG-055** (disku plot), **LG-054**, **LG-053**.
- Këtu: një sekret që as skedari, as `localStorage` nuk e japin, refuzon. «Nuk dihet» nuk është «nuk ka».
- Simulatori: 18 prova; `disku` nis pa rrjet me tri lexime të dështuara dhe bie mbi bërthamën e vjetër.
- Pin-i te `bad125a`. 354/354, porta ✓.

**SAM-021 DONE: rishikimi i plotë** (2026-12-20, dega `sam-021-rishikimi`). **7/21 task-e, 33,3 %.**
- Paketa: `use.network=false` (pa të, TV-ja nuk e hap player-in pa internet), ikona 512×423, pa shigjetë miu dhe pa menu
  lundruese. `wgt-checks.mjs` refuzon një paketë pa to; app-i i matjes duhet t'i ketë njësoj.
- Adapteri: zona orare nga `tizen.time`; dy gara te ruajtja; afati i shkarkimit pas fundit; `appcommon` brenda `try`.
- `install:tv` ndalet me listën e kontrollit kur TV-ja nuk lidhet (`sdb connect` kthen 0 edhe kur dështon).
- App-i i matjes 0.2.0: pyetja 11 (hapja pa internet), Key Manager, kujtesa, historiku i paketës.
- Te bërthama, te LG-ja: **LG-049** (pa rrjet zona provonte 259 herë në sekondë), **LG-050** (imazhi faturohet kur duket),
  **LG-051**, **LG-052** (asnjë sfond mes dy imazheve). Pin-i te commit-i i ri.
- Simulatori: 17 prova; tri të reja (`mengjesi`, `format-i-panjohur`, `ekran-fhd`).
- Faktet e reja me burimin te `docs/teknologjia-tizen.md`: kujtesa 120 MB, ekrani 1920×1080 ose 1280×720, rrjeti pas zgjimit.
- Rruga e punës: degë → push → Pull Request → merge në GitHub → `git pull` (`.claude/workflow.md`).

**SAM-001: CLI-ja, paketa e parë dhe roja e autorit** (2026-12-20, dega `sam-016-puna-pa-tv`). 3 nga 5 kritere.
- Tizen CLI 2.5.25 dhe `sdb` 4.2.25 te `~/tizen-studio`. `tizen package` nuk i ndryshon skedarët tanë.
- `package.mjs` pranonte çdo autor. Tani krahason me `config/author-certificate.sha256`, që shënohet pas firmës së parë
  të vërtetë dhe ende nuk ekziston.
- Emulatori zyrtar Tizen 10 (1 GB) pret lejen e pronarit. Do provonte API-të e vërteta para se të ketë TV.

**Pin-i te `2b46a92` i LG-së; pesë prova të reja te simulatori** (2026-12-19, dega `sam-016-puna-pa-tv`).
- Simulatori ka 14 prova. Platforma e tij i kontrollon luajtjet si serveri i vërtetë dhe bie kur refuzohet një luajtje.
- Pesë të rejat (`orari`, `sesioni`, `pezullimi`, `leja`, `motor-i-vjeter`) dështojnë me bërthamën e vjetër dhe kalojnë me
  LG-044 … LG-048. Hollësitë: SAM-007.
- `motor-i-vjeter` heq nga faqja çdo funksion dhe stil më të ri se Chromium 53. Nuk është Tizen 5.0 i vërtetë.
- `TASK-904` te serveri (leja çdo ditë) duhet të jetë në prodhim para player-it të parë, bashkë me `TASK-903`.

**Pin-i te `b03fcf7` i LG-së; rruga e partnerit dhe udhëzuesi i panelit** (2026-12-19, dega `sam-016-puna-pa-tv`).
- LG-041 (orë monotonike) dhe LG-042 (karantinë me kufi) mbyllin të dyja gjetjet e bërthamës të bëra këtu. Prova e re
  `npm run simulate -- ora` bie me bërthamën e vjetër.
- Rruga e partnerit: ri-firmosje te TV Seller Office, vetëm për shitësit partnerë; kërkesën e bën pronari (SAM-001).
- `docs/runbook-instalimi-panel.md` (DRAFT) për panelin.

**SAM-007 simulatori, SAM-020 DONE, SAM-019 IN_PROGRESS** (2026-12-19, dega `sam-016-puna-pa-tv`).
- `npm run simulate`: player-i i ndërtuar në Chromium të vërtetë, me `tizen` të rremë mbi disk të vërtetë. Tetë
  prova: zona, pa rrjet, ndërprerje rryme, Home. Nuk provon asgjë për TV-në.
- Gjeti menjëherë SAM-020: vula e markës nuk ishte në paketë (`public/` i LG-së jashtë pin-it dhe build-it).
- SAM-019: pas Home, videoja që platforma e la të ndalur rinis vetë.
- Matësi i SAM-002 provonte vetëm `.mp4`; player-i ruan `<sha256>` pa prapashtesë. Tani provohet forma e player-it.

**SAM-018 DONE** (2026-12-18, dega `sam-016-puna-pa-tv`). Rryma që ikën nuk humb shkrime dhe nuk lë mbetje.
- Nisja mbyll çfarë mbeti te `staging/` dhe fshin shkarkimet e papërfunduara. Një lexim pret shkrimin në rrugë
  të të njëjtit skedar. Player-i nuk varet më nga fakti nëse `moveFile` është atomik.
- Prova e fotografon diskun pas çdo hapi dhe rindez nga secila foto; 18 prova negative.
- Gjetja për bërthamën, `cache.quarantine` pa kufi, u mbyll te LG-042.

**SAM-017 DONE** (2026-12-18, dega `sam-016-puna-pa-tv`). Një video e prishur në mes pranohej.
- Adapteri nuk jepte `digest`, ndaj bërthama kontrollonte vetëm madhësinë dhe 16 bajtët e parë. Tani sha256
  llogaritet në pajisje, me copa 64 KB dhe buxhet 8 ms për fillin kryesor; çdo blob një herë për nisje.
- 24 prova negative. Shpejtësia në TV → SAM-002.

**SAM-016 DONE** (2026-12-18, dega `sam-016-puna-pa-tv`). Defekt kritik, i gjetur nga referenca e Samsung-ut.
- `moveFile` merr **dosjen** e mbërritjes. Adapteri i jepte një skedar, ndaj asnjë shkrim nuk do kalonte në
  pajisje: në vend të kodit të çiftimit, «Nisja dështoi». `tizen`-i i rremë kishte të njëjtin keqlexim.
- Tani: `staging/` + `moveFile` te dosja, `rename` për blob-et, shkrime një nga një, afat për çdo callback.
- **Mësimi:** kur shkruhet një i remë për një API, çdo metodë krahasohet me referencën, jo me kodin që e
  përdor. Tabela e kurtheve: `docs/teknologjia-tizen.md`.

**SAM-015 IN_PROGRESS** (2026-12-18, dega `sam-015-mbrojtesi-ekranit`, mbi `sam-002-matesi`). Task i ri.
- TV-ja Samsung e nxjerr vetë mbrojtësin e ekranit (te OLED-et pas 2 minutash me të njëjtën pamje), dhe
  player-i nuk e fikte. Tani e fik te nisja dhe pas çdo kthimi: `src/platform/tizen/screen-saver.ts`, nga
  `main.ts` para `startPlayer`.
- 7 teste, 9 prova negative. **Mbetet:** vëzhgimi në TV, me kontrollin e SAM-002.
- Cilësimet që i vë vetëm instaluesi u shtuan te `docs/runbook-instalimi-tv.md`: «Auto Power Off» e fik
  TV-në pas 4 orësh nga fabrika.

**SAM-002 IN_PROGRESS** (2026-12-18, dega `sam-002-matesi`). Mjeti është gati, seanca në TV jo.
- `measure/sam002/` (paketa `ABSMatje02`): ES5 pa build, dhjetë pyetjet në ekran dhe në një raport JSON.
  `npm run measure:media`, `measure:server`, `package:measure`, `install:measure`.
- Pyetja 10 e re: mbrojtësi i ekranit. Samsung-u kërkon që app-i ta fikë vetë (SAM-015).
- 98 teste për mjetin, 25 prova negative, suita e plotë në një Chromium të vërtetë.
- **Mbetet:** SAM-001 (pronari), pastaj seanca sipas `docs/runbook-matjet-sam002.md`.

**SAM-012 gjetje** (2026-12-17, dega `sam-012-paneli`). Raportimi i përditësimit «si LG-ja» nuk ekziston
as te LG-ja: bërthama ka vetëm vendimin, pa `PlayerApi` dhe pa lidhje (pret LG-013). Te Samsung-u
paneli përditësohet vetë nga `sssp_config.xml`. **Vendim i pronarit:** A (versioni nga heartbeat-i,
pa kontratë të re; rekomanduar) ose B (raport pas nisjes; më 2026-12-22 doli që kërkon vetëm bërthamën e LG-së).

**SAM-010 IN_PROGRESS** (2026-12-17, dega `sam-010-tv`, mbi `sam-009-telemetria`).
- `docs/runbook-instalimi-tv.md`, DRAFT: parakushtet (TASK-903 i deploy-uar), `build:tv` →
  `package:tv` → `install:tv`, dhe tabela e matjeve. Tabela mban tri ndërprerjet e rrymës dhe ditën
  e 7-të të Developer Mode.
- Mbetet: pronari e ndjek një herë; të tria kriteret janë matje në TV.

**SAM-009 IN_PROGRESS** (2026-12-17, dega `sam-009-telemetria`, mbi `sam-005-identiteti`).
- Pa kod të ri. `ProofOfPlayQueue`, `PlaybackErrorQueue` dhe `HeartbeatRunner` të LG-së mbi ruajtjen
  Tizen: rrjet i rënë → rindezje → rrjet i rikthyer, çdo event një herë dhe në rend; heartbeat-i me
  aftësitë e adapterit.
- 2 prova negative. Porta ✓, **106/106**. Mbeten tri matjet në TV.

**SAM-005 IN_PROGRESS** (2026-12-17, dega `sam-005-identiteti`, mbi `sam-006-ruajtja`). **2/14 DONE.**
- `src/platform/tizen/identity.ts`: identiteti `samsung-<UUID v4>` dhe sekretet, secila në dy kopje
  (skedar nën `wgt-private` + `localStorage`). Rregulli: një vlerë e vjetër nuk fiton kurrë leximin.
- DUID-i nuk lexohet derisa SAM-002 ta provojë. Modeli nga `getRealModel`, versioni nga `systeminfo`.
- `ActivationController` e vërtetë e LG-së mbi adapterin: çiftim → `TIZEN_TV`; rindezje → `ACTIVATED`
  me zero kërkesa; `409` → id tjetër, pa cikël; asnjë token në log.
- 6 prova negative. Porta ✓, **101/101**. `core.lock` shton `tests/fake-transport.ts` (12 shtigje).
- **Mbetet:** kriteret 1–3 në TV, pas SAM-001/002 dhe deploy-it të TASK-903.

**SAM-006 IN_PROGRESS** (2026-12-17, dega `sam-006-ruajtja`). **2/14 DONE, 14,3 %.**
- `TizenStorage` (`src/platform/tizen/storage.ts`) mbi API-në 5.0 të skedarëve, `tizen.download` dhe
  `systeminfo`. Gjithçka nën `wgt-private`.
- Suita e konformitetit e LG-së ekzekutohet këtu për të dy produktet, me `tizen` të rremë
  (`tests/fake-tizen.ts`). `ContentCache` e vërtetë mbi adapterin: shkarkimi i cunguar nuk bëhet
  blob; revizioni që nuk nxë refuzohet pa asnjë shkarkim.
- 4 prova negative. Porta ✓, **77/77**.
- **LG-040** te LG-ja (`92e9533`): suita linte «Unhandled Rejection» kur një refuzim zgjat një
  makrodetyrë. `core.lock` → `92e9533`, 11 shtigje (`tests/platform-conformance.ts` i ri, nën alias-in
  `@lg-tests/*`).
- **Mbetet:** 24 orë pa rrjet dhe raporti i pajisjes (SAM-002). Atomiciteti i `moveFile` dhe `file://`
  te `<video>` mbeten `UNRESOLVED`.

**SAM-004 DONE** (2026-12-17). **2/14 task-e, 14,3 %.** Backend-i: TASK-903 te `digital-signage`, dega
`task-903-platformat-tizen`.
- `devices.platform` pranon `TIZEN_SIGNAGE` dhe `TIZEN_TV`; release `WGT` me `PLAYER_UPDATE_TIZEN_*`;
  minimumi `MIN_PLAYER_APP_VERSION_TIZEN`.
- U gjet dhe u mbyll një defekt i fshehur: pa tabelën e re, një Samsung do lexohej si Android (APK + `426`).
- ADR-018 jeton tani te `../digital-signage/docs/adr/`; skedari këtu është tregues.
- **Mbetet:** deploy-i i serverit para player-it të parë Samsung.

**SAM-003 DONE** (2026-12-17, dega `sam-003-skeleti`). **1/14 task-e, 7,1 %.**
- ADR-018 u pranua nga pronari («vashdo…», «ideja është e qartë»). Paketa: `ABSignage1`.
- Te LG-ja: **LG-038** (`TIZEN_*`, `WGT`, vetë-përditësimi sipas familjes) dhe **LG-039**
  (`src/app/run-player.ts`). Porta e LG-së 656/656.
- Këtu: alias `@lg/*`, `core.lock` (`9fb19a9`, 10 shtigje) + `check:core`, një adapter `src/platform/tizen`
  që refuzon me emrin e task-ut, një `config.xml`, mjetet e paketimit (`.wgt`, `sssp_config.xml`,
  `sdb`). Porta: 33/33 teste, dy build-et, Chromium 53 + `config.xml`.
- Provat negative: pin-i rrëzohet nga një ndryshim i bërthamës; rregulli i kufirit i hequr rrëzon 3 teste.
- Gabim i kapur nga testet: `{{VERSION}}` te komenti i `config.xml` bënte që atributi të mbetej pa vulë.
- Paketimi i parë i vërtetë u bë më 2026-12-19 (SAM-001).

**SAM-001 IN_PROGRESS** (2026-12-17).
- `main` është dega default, me vendim të pronarit. Çdo task merr degën e vet.
- «Hello Tizen» (`measure/hello/`, paketa `ABSMatje01`) shfaq Tizen-in, Chromium-in, modelin,
  firmware-in dhe DUID-in. Çdo API që mungon shfaqet si gabim në ekran.
- Udhëzuesi për pjesën e pronarit: `docs/runbook-certifikata-developer-mode.md`.
- Instaluesi zyrtar `web-cli_Tizen_Studio_6.1_ubuntu-64.bin` u shkarkua dhe u lexua. Instalimi pret
  lejen e pronarit.

**Plani i parë** (2026-12-17). **0/14 task-e, 0 %.** Asnjë rresht kodi.

- **Teknologjia:** `docs/teknologjia-tizen.md`, ku çdo fakt ka burimin e vet.
  - Tizen Web Application (`.wgt`), TypeScript + Vite + Vitest, `<video>`/`<img>`.
  - Veglat: VS Code + zgjerimet Tizen, Tizen CLI, `sdb` te porta 26101, Samsung Certificate Extension.
  - Dyshemeja e propozuar: Tizen 5.0 (2019, Chromium M63).
- **Vendimi:** ADR-018, **propozim**, te `docs/adr/`. Pika kryesore: bërthama e LG-së ndahet, nuk
  kopjohet. Lidhja e saj me webOS u mat: 3 skedarë te `src/core`, 0 te `src/ui`.
- **Dallimi më i madh nga LG-ja:** `tizen.filesystem` dhe `tizen.download` kanë privilegj publik. Nëse
  SAM-002 e konfirmon në një TV shitjeje, TV-ja Samsung luan **offline**, ndryshe nga LG TV.
- **Pret pronarin:**
  - miratimin e ADR-018 dhe të ndryshimit LG-038 te depoja e LG-së;
  - llogarinë Samsung, Developer Mode dhe certifikatën (SAM-001);
  - një TV Samsung për matjet (SAM-002);
  - një panel dhe partnerin Samsung (SAM-011).
- **Jashtë kësaj depoje, ende pa u krijuar:**
  - task-u i backend-it te `digital-signage` (SAM-004);
  - LG-038 te `Digital-Signage-LG`.

  Atje kishte punë të pa-commit-uar më 2026-12-17.
