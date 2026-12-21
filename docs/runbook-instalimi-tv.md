# Runbook: instalimi i player-it ABSignage në një TV Samsung

**Gjendja: DRAFT (2026-12-17), i pandjekur ende në asnjë TV.** Ky udhëzues shkruhet nga ajo që ekziston
në këtë depo (komandat, mjetet, adapteri) dhe nga udhëzuesi i certifikatës. Çdo hap që varet nga sjellja
e TV-së është `UNRESOLVED` derisa pronari ta ndjekë një herë (SAM-010, kriteri 3). Pas asaj prove
shënohen modeli dhe firmware-i, dhe ky shënim hiqet.

Rruga këtu është **TV-ja e zakonshme, me Developer Mode**. Paneli komercial (Custom App nga
`sssp_config.xml`) ka rrugën e vet te SAM-012.

---

## 1. Përpara se të nisesh

| Çfarë | Ku | Pse |
| --- | --- | --- |
| Llogaria, Developer Mode, DUID-i, profili `absignage` | `docs/runbook-certifikata-developer-mode.md`, hapat 1–4 | pa certifikatën me DUID-in e kësaj TV-je, instalimi refuzohet |
| Tizen CLI dhe `sdb` | SAM-001, të instaluara te `~/tizen-studio` | `npm run package:tv` dhe `npm run install:tv` i thërrasin |
| `npm ci` këtu **dhe** te `../Digital-Signage-LG` | README | porta lexon mjetet e LG-së |
| Serveri me **TASK-903 të deploy-uar** | `../digital-signage` | pa të, serveri e refuzon një pajisje `TIZEN_TV` |
| Adresa HTTPS e API-së | p.sh. `https://<serveri>/api/v1/` | vuloset në paketë në kohë ndërtimi |
| Paneli ABSignage i hapur | shfletuesi | për të futur kodin e çiftimit |

TV-ja dhe laptopi duhet të jenë në të njëjtin rrjet, dhe IP-ja e laptopit duhet të jetë ajo e futur te
Developer Mode.

### Cilësimet e TV-së

Ku gjenden sipas vitit të modelit: `docs/teknologjia-tizen.md`, «Cilësimet e TV-së».

| Cilësimi | Vendose | Pse |
| --- | --- | --- |
| **Auto Power Off** | **Off**. Nëse «Off» mungon, vlera më e gjatë | nga fabrika TV-ja fiket pas 4 orësh pa telekomandë **[zyrtar]**, dhe nuk gjetëm API që player-i ta ndalë |
| **Autorun Last App** | **On** | e hap app-in e fundit kur ndizet TV-ja. A vlen për player-in: `UNRESOLVED` |
| **Auto Protection Time** (mbrojtësi i ekranit) | mos e prek | player-i e fik vetë mbrojtësin (SAM-015). Nëse del prapë, te një LCD vendose «Off» |

**Te një OLED**, shmang fushatat me një imazh të vetëm për orë të tëra. Mbrojtësi ekziston për ta ruajtur
panelin, dhe player-i e mban të fikur.

## 2. Ndërto, paketo, instalo

```bash
API_BASE_URL=https://<serveri>/api/v1/ npm run build:tv
API_BASE_URL=https://<serveri>/api/v1/ npm run package:tv     # → build/wgt-tv/ABSignage.wgt
npm run install:tv -- --target <ip-e-TV-së>                    # sdb connect → tizen install → tizen run
```

`package:tv` e verifikon `.wgt`-në që prodhoi, jo `dist-tv/`:
- firmat, dhe që autori është i yni (`config/author-certificate.sha256`);
- `config.xml` kundrejt `package.json`;
- dyshemenë Chromium 53;
- që adresa e API-së **nuk** është `localhost` (LG-023).

`install:tv` ndalet para instalimit kur TV-ja nuk përgjigjet, me listën e asaj që duhet kontrolluar dhe IP-të e laptopit
në rrjetin e TV-së: `sdb connect` kthen sukses edhe kur dështon.

Një paketë që nuk kalon riemërtohet `.wgt.rejected` dhe nuk instalohet. Gabimet e instalimit
(`-3`, `-4`, `1010`) janë te tabela e udhëzuesit të certifikatës.

## 3. Prova pas instalimit

Shëno orën e nisjes së hapit 2 dhe orën kur ekrani luan: kjo është «sa zgjat instalimi».

| # | Hapi | Pritet | E matur |
| --- | --- | --- | --- |
| 1 | App-i hapet pas `install:tv` | ekran me **kod çiftimi 6-shifror** | |
| 2 | Fut kodin te paneli | ekrani kalon te luajtja | |
| 3 | Shiko pajisjen te paneli | `TIZEN_TV`, versioni i paketës, modeli, `Tizen <version>` | |
| 4 | Mbyll app-in dhe hape nga lista e app-eve | luan pa kod të ri | |
| 5 | Shkëput rrjetin 2 minuta | TV-ja deklaron `localMedia: false` derisa SAM-002 ta provojë: mbetet imazhi i fundit i ngarkuar, ose sfondi i markës, pa asnjë mesazh. Nëse SAM-002 e kthen `localMedia` në `true`, **luajtja vazhdon** | |
| 6 | Fik nga rryma dhe ndize, **tri herë** | `UNRESOLVED`: a niset app-i vetë. Shëno çfarë ndodh çdo herë | |
| 7 | Lëre natën një fushatë me një imazh, pa prekur telekomandën | TV-ja rri ndezur dhe imazhi duket: as «Auto Power Off», as mbrojtësi i ekranit | |
| 8 | Fik router-in dhe TV-në nga rryma. Ndiz TV-në, dhe pas dy minutash router-in | player-i hapet edhe pa internet (`use.network=false`), tregon sfondin e markës pa asnjë mesazh, dhe luan vetë kur vjen rrjeti. `UNRESOLVED` në TV (SAM-002, pyetja 11) | |
| 9 | Ditën e 7-të | `UNRESOLVED`: a është app-i ende i instaluar. Te LG-ja, Developer Mode skadon pas 1000 orësh dhe fshin app-in; për Samsung-un nuk dihet | |

Hapi 6 është ai që vendos premtimin ndaj klientit. Nëse app-i nuk niset vetë, kjo shkruhet te raporti
dhe te ky udhëzues si hap manual pas çdo ndërprerjeje rryme. Nuk fshihet.

## 4. Çfarë shënohet te raporti

Te `docs/reports/tizen-tv-measurements.md` (SAM-002):
- modeli, firmware-i dhe versioni i Tizen-it, nga «hello Tizen» ose nga rreshti i pajisjes në ekran;
- koha e instalimit (hapi 2 → luajtja);
- sjellja në secilën nga tri ndërprerjet e rrymës;
- gjendja e app-it ditën e 7-të.

## 5. Kur nuk punon

Ekranet e player-it janë ato të bërthamës së përbashkët, ndaj kuptimi i tyre është ai i
`../Digital-Signage-LG/docs/runbook-instalimi.md`, § 7: «Serveri e refuzoi regjistrimin», «Pezulluar»,
«Kërkohet çiftim i ri», «Duhet përditësim».

Këto janë të veçanta për Samsung-un:

| Simptoma | Shkaku i mundshëm | Çfarë bën |
| --- | --- | --- |
| Serveri e refuzon regjistrimin menjëherë | serveri nuk ka TASK-903 (nuk e njeh `TIZEN_TV`) | deploy-o serverin |
| TV-ja fiket pas 4 orësh | «Auto Power Off» ndezur, si nga fabrika | § 1, «Cilësimet e TV-së» |
| Një pamje tjetër e mbulon përmbajtjen kur askush nuk prek telekomandën | mbrojtësi i ekranit: thirrja u refuzua ose nuk mjafton te ky model | shëno modelin dhe kohën te raporti; te një LCD vendos «Auto Protection Time» te «Off» |
| Një zonë tregon vetëm sfondin e markës | skedari nuk hapet: rrjeti, ose një format që ky TV nuk e njeh (AVIF te modelet 2019–2021). Arsyeja nuk shkruhet në ekran; shkon te paneli si gabim luajtjeje | kontrollo rrjetin; ngarko imazhin si JPEG. Zona provon vetë, gjithnjë e më rrallë deri në 5 minuta |
| App-i mbyllet vetë pas pak orësh | një app i Developer Mode mban më së shumti 120 MB kujtesë **[zyrtar]** | imazhe 1920×1080, jo fotografi të mëdha; shëno modelin te raporti (SAM-013) |
| Kodi i çiftimit del pas çdo nisjeje | `wgt-private` dhe `localStorage` nuk mbajnë të dhëna në këtë TV | shëno modelin dhe firmware-in te raporti; kjo është pyetja 1 e SAM-002 |

## 6. Çfarë nuk është verifikuar

Asgjë nga § 3 nuk është provuar ende në një TV Samsung. Kodi pas tyre është provuar vetëm me një
`tizen` të rremë (SAM-005, SAM-006, SAM-009).
