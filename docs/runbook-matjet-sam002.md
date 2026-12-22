# Udhëzues: matjet e SAM-002 në TV-në Samsung

**Gjendja: DRAFT (2026-12-21, app-i 0.3.0), i pandjekur ende në asnjë TV.** App-i i matjes dhe serveri i provës janë
provuar me një TV të rreme në teste dhe në një Chromium të vërtetë. Çfarë bën TV-ja e thotë vetëm kjo
seancë.

Puna me dorë zgjat rreth gjysmë ore. Mbrojtësi i ekranit (§ 4) dhe dita e 7-të (§ 3) presin vetë.

## 1. Para seancës

- SAM-001 i mbyllur: «hello Tizen» hapet në TV (`docs/runbook-certifikata-developer-mode.md`).
- Laptopi dhe TV-ja në të njëjtin rrjet.
- Te cilësimet e TV-së, shëno çfarë vlerash ofron **«Auto Power Off»** (General → Eco Solution, ose Power
  and Energy Saving), pastaj zgjidh **«Off»**. Nëse «Off» nuk është, zgjidh më të gjatën. Nga fabrika TV-ja
  fiket pas 4 orësh pa telekomandë **[zyrtar]**, dhe prova e § 4 zgjat më shumë te një LCD.
- `ffmpeg` në laptop, vetëm për krijimin e skedarëve të provës.

## 2. Nisja

```bash
npm run measure:media       # një herë: 11 skedarë prove, ~80 MB, te build/measure-media/
npm run measure:server      # lëre hapur gjithë seancën; shkruan vetë komandën me IP-në e laptopit
```

Në një terminal tjetër:

```bash
npm run package:measure -- sam002 --server http://<ip-e-laptopit>:8099
npm run install:measure -- sam002 --target <ip-e-TV-së>
```

Për ta provuar pyetjen 4 edhe kundrejt API-së së vërtetë, shto te paketimi
`--api-url https://<serveri>/api/v1/health`. Është rrugë publike; app-i nuk mban asnjë token të vërtetë.

App-i hapet dhe e nis vetë suitën, rreth 11 minuta (parashikim). **Mos e fik TV-në gjatë saj:** prova e
mbushjes shkruan deri në 2 GB në disk dhe pastron pas vetes. Nëse rryma ikën pikërisht atëherë, nisja tjetër e
fshin skedarin e mbetur.

Prova e fundit, **«Foto 12 MP pranë videos»** (SAM-013), mund ta mbyllë vetë app-in: dy foto 4000×3000 të
dekoduara zënë rreth 92 MB, dhe TV-ja e mbyll mbi 120 MB një app të instaluar me Developer Mode **[zyrtar]**. Kjo
mbyllje është vetë përgjigjja, jo një defekt i provës. Prandaj prova vjen e fundit, pasi çdo përgjigje tjetër është
dërguar.

| Ekrani thotë | Çfarë bën |
| --- | --- |
| «Serveri i provës … NUK arrihet» | kontrollo që të dy janë në të njëjtin rrjet dhe që firewall-i i laptopit lejon portën 8099; pastaj OK |
| «Mbaroi. Raporti: te laptopi» | fotografo ekranin; numrat janë te `build/measure-reports/` |
| «Mbaroi. Raporti: NUK u dërgua» | fotografo ekranin; ajo foto është raporti |
| App-i zhduket gjatë «Foto 12 MP pranë videos» | shëno orën dhe hape përsëri me dorë. Ekrani shkruan «JO: app-i u mbyll gjatë provës së fotos 12 MP», dhe terminali i serverit «u ndërpre». Mos e rinis suitën më shumë se një herë: një mbyllje e dytë vetëm e konfirmon të parën |

Tastet: **OK** = suita e plotë përsëri, **Poshtë** = mbrojtësi i ekranit (§ 4), **Back** = dil.

## 3. Çfarë bën me dorë

| # | Hapi | Pyetja | Çfarë shënon ti |
| --- | --- | --- | --- |
| 1 | Suita e plotë | 1–7, 9; Key Manager-i te 7; foto 12 MP (SAM-013) | asgjë; raporti vjen vetë. Vetëm nëse app-i zhduket te prova e fotos: shih tabelën e § 2 |
| 2 | Ndiz «Autorun Last App» (ku gjendet sipas vitit: `docs/teknologjia-tizen.md`). Shkëput TV-në nga priza, prit 10 s, ndize. **Tri herë** | 8; mbijetesa e skedarëve (1, 2) | a u hap app-i **vetë**, çdo herë. Nëse jo, hape me dorë: mbijetesën e mat vetë |
| 3 | Instalo edhe «hello Tizen» (`npm run package:measure -- hello`, pastaj `install:measure -- hello --target …`). Shkëput TV-në nga rrjeti te cilësimet e saj. Hap «hello Tizen», pastaj app-in e matjes | 11 | a u hap secili, dhe çfarë shkruante një dritare nëse doli. «Hello Tizen» mban vlerën e fabrikës, app-i i matjes atë të player-it (`use.network=false`): dallimi është përgjigjja. Rilidhe rrjetin pas hapit |
| 4 | Rindërto app-in e matjes dhe instaloje **pa e çinstaluar** (`package:measure`, pastaj `install:measure`) | 8 | asgjë; ekrani tregon nëse historiku i nisjeve mbijetoi (`q8_nisja.paketa`). Samsung-u thotë që versioni i vjetër çinstalohet vetë: ky hap tregon nëse të dhënat shkojnë me të |
| 5 | Çinstalo app-in nga TV-ja, pastaj `npm run install:measure …` përsëri | 7 | asgjë; ekrani tregon sa raporte kanë të njëjtin DUID |
| 6 | Mbrojtësi i ekranit (§ 4) | 10 | kur doli, dhe nëse doli |
| 7 | Fik Developer Mode, rindiz TV-në, hap app-in | 8 | a hapet |
| 8 | Pas 7 ditësh, hape përsëri | 8 | a është ende i instaluar |

Çdo nisje pas së parës është e shkurtër: regjistrohet, kontrollon skedarët e mbetur dhe ndalet.

## 4. Mbrojtësi i ekranit

Hapi 6 i § 3. Pyetja: a e ndal `setScreenSaver(SCREEN_SAVER_OFF)` mbrojtësin ndërsa në ekran rri **e njëjta pamje**?
Kjo është gjendja e një fushate me një imazh.

**Koha e pritjes varet nga TV-ja:**
- te OLED-et del pas 2 minutash dhe cilësimet nuk e fikin **[zyrtar]**;
- te LCD-të e vendos «Auto Protection Time». Te KU6470 parazgjedhja është 2 orë **[zyrtar]**. Zgjidh
  vlerën më të shkurtër që ofron menyja, por **jo «Off»**: me «Off», thirrja nuk ka efekt **[zyrtar]**
  dhe prova nuk mat gjë.

1. Pasi ekrani thotë «Mbaroi», shtyp **Poshtë**. Shfaqet «KONTROLLI: mbrojtësi i NDEZUR nga …».
   Mos e prek telekomandën derisa të dalë, dhe shëno orën.
2. Hiqe me shigjetën **Lart**, pastaj shtyp **Poshtë**. Shfaqet «PROVA: mbrojtësi i FIKUR nga …».
   Prit dy herë më gjatë se te hapi 1. Më mirë lëre gjatë natës: në mëngjes shihet edhe nëse TV-ja rri
   ndezur me «Auto Power Off» të fikur (pyetja 8).

| Kontrolli (ndezur) | Prova (fikur) | Përfundimi |
| --- | --- | --- |
| del | nuk del | thirrja mjafton; kriteri i pajisjes te SAM-015 mbyllet |
| del | del | te ky model thirrja nuk mjafton; SAM-015 do rrugë tjetër |
| nuk del | — | prova nuk vlen: pritja ishte e shkurtër ose cilësimi është «Off» |

Nëse app-i merr ndonjë shenjë kur humbet ekranin, ajo shfaqet te terminali i serverit dhe te
`events.jsonl`, me sekondat nga prekja e fundit. Nëse nuk merr asnjë, vlen vetëm ora që shënove.

## 5. Pas seancës

- Ndale serverin me Ctrl+C. `build/measure-reports/` nuk hyn në git; prej saj shkruhet
  `docs/reports/tizen-tv-measurements.md`, me modelin, vitin, Tizen-in dhe firmware-in.
- DUID-i nuk del nga TV-ja: raporti mban vetëm gjatësinë, llojin e shenjave dhe një gjurmë.
- Kthe «Auto Protection Time» dhe «Auto Power Off» siç i gjete.
- Çinstalo app-in pas ditës së 7-të. Deri atëherë mban rreth 220 MB skedarë prove në TV.
