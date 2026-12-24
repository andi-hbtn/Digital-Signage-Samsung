# Teknologjia për player-in Samsung Tizen

Hulumtuar më 2026-12-17, para çdo rreshti kodi. Këtu shënohet çdo fakt me burimin e vet. Kur burimi
është vetë Samsung-u, shkruhet **[zyrtar]**. Kur është një shitës tjetër ose një shkrim personal,
shkruhet **[i tretë]**. Çdo gjë që nuk u verifikua mbahet si `UNRESOLVED` dhe ka një matje kundër saj
te `tasks/P0/SAM-002.md`.

## Përgjigja e shkurtër

| Shtresa | Zgjedhja | Pse |
| --- | --- | --- |
| Lloji i app-it | **Tizen Web Application**: HTML5 + JavaScript, e paketuar si `.wgt` | Punon në çdo TV dhe panel Samsung që nga 2017. Panelet e pranojnë një «Custom App» vetëm si web app (`webtype tizen`). Na lejon të ripërdorim bërthamën e LG-së. |
| Gjuha dhe ndërtimi | **TypeScript 5 + Vite + Vitest**, pa framework UI | E njëjta si LG-ja ([ADR-017](../../digital-signage/docs/adr/ADR-017-lg-webos-player.md)). Bërthama provohet në Node, me mijëra raste në sekonda. |
| Bërthama | **E përbashkët me `Digital-Signage-LG`**, jo kopje | Protokolli, manifesti v3, oraret, cache-i, zonat, buxheti i dekoderëve dhe outbox-et janë shkruar dhe provuar një herë. Vendimi: [ADR-018](../../digital-signage/docs/adr/ADR-018-samsung-tizen-player.md), pranuar më 2026-12-17. |
| Dyshemeja e shfletuesit | **Tizen 5.0 (modelet 2019), Chromium M63** për v1 | E sipër dyshemesë Chromium 53 të LG-së, ndaj e njëjta portë sintakse vlen. Nga 5.0 ka edhe një API të vetme skedarësh. Shih «Dyshemeja» më poshtë. |
| Video dhe imazhe | **`<video>` / `<img>` të HTML5** | Rruga që bërthama dhe UI-ja e LG-së përdorin tashmë. AVPlay mbetet rrugë rezervë, vetëm nëse një matje e kërkon. |
| Media lokale | **`tizen.filesystem` + `tizen.download`** te `wgt-private` | Të dyja janë privilegje **publike** **[zyrtar]**. Nëse matja e konfirmon, edhe TV-ja e zakonshme Samsung luan offline. Kjo është dallimi më i madh nga LG TV. |
| Veglat | **VS Code** + zgjerimi **Tizen** + **Tizen TV**, **Tizen CLI** (`tizen`) dhe **`sdb`** | Samsung e rekomandon VS Code-in. Tizen Studio po del nga përdorimi. |
| Firma | **Samsung Certificate Extension**: profil me certifikatë autori + distributori me DUID-in e çdo pajisjeje | Pa firmë, `.wgt`-ja refuzohet edhe në Developer Mode **[i tretë]**. |
| Backend-i | Platformat e reja **`TIZEN_SIGNAGE`**, **`TIZEN_TV`** dhe paketa **`WGT`** | Kolona `devices.platform` është ENUM me tri vlera. Pa migrim, serveri e refuzon pajisjen. Shih `tasks/completed/P0/SAM-004.md`. |

## Dy platforma Samsung, si te LG-ja

| | **Samsung Signage** (panel komercial) | **Samsung TV** (Smart TV i zakonshëm) |
| --- | --- | --- |
| API e platformës | Samsung Product API `webapis.js` (Tizen 6.5+), më parë SSSP `b2bapis.js`. **Të gjitha me privilegj partneri** **[zyrtar]** | Tizen Web Device API publike (`tizen.*`) dhe `webapis` publike |
| Skedarë lokalë | `tizen.filesystem` (publik) | `tizen.filesystem` (publik): **a lejohet vërtet në një TV shitjeje: `UNRESOLVED`** |
| Shkarkim në disk | `tizen.download` (publik), me `httpHeader` | i njëjti: `UNRESOLVED` në TV |
| Instalimi | «Custom App» nga URL Launcher / App Management me `sssp_config.xml`, ose USB te `SSSP/` **[i tretë]** | Developer Mode + `sdb` / `tizen install` **[zyrtar]** |
| Nisja vetë pas rrymës | **Po**, për app-in e instaluar si Custom App. **Jo** për atë të instaluar me `sdb` **[i tretë]** | Pa API. Cilësimi «Autorun Last App» i TV-së: `UNRESOLVED` |
| Përditësimi vetë | Rritet `<ver>` te `sssp_config.xml` dhe paneli e shkarkon **[i tretë]**. Kur kontrollon: `UNRESOLVED` | Pa rrugë pa ndërhyrje: riinstalim ose dyqani (Seller Office) |
| Certifikata | Distributor me privilegj **Partner** për Custom App **[i tretë, Tizen 8.0]** | Distributor me DUID-in e TV-së **[zyrtar]** |
| Video njëkohësisht | Dy ose tri, H.264 1920×1080 me 30 kuadro, me `<video>` ose AVPlay; me tri cilësia nuk garantohet **[zyrtar]**. Sa mban një model i caktuar: `UNRESOLVED` | Nuk ofrohet **[zyrtar]**: rruga është vetëm për Signage. Buxheti mbetet **1**, si te LG-ja |

Dallimi kryesor nga LG-ja: te LG TV platforma **e ndalon** ruajtjen e medias («Downloading files in a
web app to a TV device is not supported»). Te Samsung-u, API-të e skedarëve dhe të shkarkimit kanë
privilegj **publik**. Nëse matja në një TV të vërtetë e konfirmon, TV-ja e zakonshme Samsung nuk ka
nevojë për regjimin e degraduar që ka LG TV, dhe luan offline si Android-i.

## Motori web sipas vitit të modelit [zyrtar]

E njëjta tabelë vlen për TV dhe Signage (Samsung, «Web Engine Specifications»).

| Viti | Tizen | Motori |
| --- | --- | --- |
| 2026 | 10.0 | Chromium M130 |
| 2025 | 9.0 | Chromium M120 |
| 2024 | 8.0 | Chromium M108 |
| 2023 | 7.0 | Chromium M94 |
| 2022 | 6.5 | Chromium M85 |
| 2021 | 6.0 | Chromium M76 |
| 2020 | 5.5 | Chromium M69 |
| 2019 | 5.0 | Chromium M63 |
| 2018 | 4.0 | Chromium M56 |
| 2017 | 3.0 | Chromium M47 |
| 2016 | 2.4 | WebKit |

### Dyshemeja

- **Tizen 3.0 (M47) del jashtë.** Chromium 47 nuk ka destrukturim, parametra me vlerë fillestare apo
  `class` (të gjitha erdhën te 49). Do duhej një ndërtim ES5 vetëm për modelet e 2017-ës.
- **Tizen 4.0 (M56)** e kalon sintaksën ES2015 të LG-së. Por API-ja e re e skedarëve (`openFile`,
  `createDirectory`, `listDirectory`…) ekziston vetëm që nga 5.0. Para saj ka vetëm `resolve()`, që
  nga 5.0 është **deprecated** **[zyrtar]**. Mbështetja e 4.0 do dy rrugë skedarësh në adapter.
- **Rekomandimi:** v1 nis te **Tizen 5.0 (2019)**, pra tetë vite modelesh (2019–2026). Modelet e 2018-ës
  shtohen me një detyrë të veçantë vetëm nëse pronari ka në terren panele të asaj kohe.

## Veglat [zyrtar, përveç kur thuhet]

- **VS Code + zgjerimi «Tizen»** (bazë, i detyrueshëm) **+ «Tizen TV»**. Samsung-u e quan VS Code-in
  mjedisin e rekomanduar. Zgjerimi ndërton, firmos me profil certifikate, paketon `.wgt` dhe nis app-in
  në simulator, emulator ose TV. Dy faqet e Samsung-ut japin ID të ndryshme për zgjerimin
  (`samsungtvsdk` dhe `tizensdk.tizentv`); cili është aktual verifikohet te SAM-001.
- **TV Extension Image 10.0.0** (2026-02-26): emulatori Tizen 10.0, imazh 64-bit, Chromium M130.
- **Tizen CLI**: `tizen package -t wgt -s <profil> -- <dosja>`, `tizen install -n <app.wgt> -s <ip>:26101`,
  `tizen run -p <appId> -s <ip>:26101`. Instalohet nga VS Code me komandën «Tizen: Install Tizen CLI».
  Në Linux instalohet edhe pa VS Code dhe pa `sudo`: CLI 2.5.25, `sdb` 4.2.25 (SAM-001, 2026-12-19). `tizen package` nuk i
  ndryshon skedarët e paketës.
- **Certificate Manager** 1.3.11 dhe **Samsung Certificate Extension** 2.0.75. Në Ubuntu 26.04 instalohen pa `sudo`, nga
  paketat zyrtare `certificate-manager-product` dhe `cert-add-on`, pjesa `tools/certificate-manager`. Meta-paketa e
  menaxherit kërkon `sudo` për bibliotekat e `heaptrack`, ndërsa Certificate Manager-i nuk i përdor. Ai niset me GTK3,
  sepse GTK2 mungon (SAM-001, 2026-12-24).
- **`sdb`**: lidhja me TV-në te porta **26101**.
- **Tizen Studio**: sipas një blogu të gushtit 2026 **[i tretë]** është «deprecated» nga Platform 10 /
  SDK 6.5. Faqja e CLI-së te Samsung-u ende supozon Tizen Studio. Nuk ndërtojmë mbi të.
- **Simulatori** nuk ka motorin e TV-së. Samsung-u vetë paralajmëron që prova e fundit bëhet në emulator
  dhe në TV.

## Certifikatat

- Një **profil** = një certifikatë **autori** + një ose më shumë certifikata **distributori**
  **[zyrtar]**.
- Distributori mban **DUID-et** e pajisjeve ku lejohet instalimi. Në TV: «Menu > Support > Contact
  Samsung > Unique Device ID» **[zyrtar]**. Sipas dy shkrimeve për panelin OH46DX, Certificate Manager
  pret **EMUID**-in që zbulon vetë kur pajisja lidhet me `sdb`, jo «Unique Device ID»-në e menysë
  **[i tretë]**.
- Çdo përditësim firmoset me **të njëjtën certifikatë autori** si origjinali. Ndryshe instalimi
  dështon **[zyrtar]**. Prandaj certifikata e autorit ruhet si `keystore`-i i Android-it: jashtë git-it,
  me kopje rezervë.
- Lloji i pajisjes te profili: **Samsung**, jo «Tizen». Privilegji i distributorit për Custom App në
  panel: **Partner** **[i tretë]**. Niveli Partner jepet
  me ri-firmosje te TV Seller Office, vetëm për shitësit partnerë **[zyrtar]**: hapat te SAM-001.
- Sa DUID mban një certifikatë distributori dhe sa zgjat ajo: `UNRESOLVED`.
- Zgjerimi 2.0.75 e hap hyrjen në llogarinë Samsung te shfletuesi i jashtëm (`xdg-open` në Linux). Kthimi vjen te
  `http://localhost:4794/signin/callback`, me 5 minuta afat, dhe WebKit-i nuk duhet. Kërkesat për certifikatë shkojnë te
  `svdca.samsungqbe.com`. Këto u lexuan nga kodi i paketës zyrtare (SAM-001, 2026-12-24).

## Instalimi dhe nisja

**TV (Developer Mode) [zyrtar]:** Smart Hub → Apps → App Settings → shtyp `12345` → Developer mode
**On** → IP-ja e kompjuterit → rindiz. Pas kësaj: `sdb connect <ip>:26101`, pastaj `tizen install`.
Instalimi i app-eve nga USB në Developer Mode nuk mbështetet më. Nëse app-i i instaluar kështu skadon
(si 1000 orët e LG-së): `UNRESOLVED`.

**Panel (Custom App) [i tretë, Tizen 8.0]:** `.wgt` dhe `sssp_config.xml` vendosen në të njëjtën
dosje HTTP, dhe paneli merr URL-në e dosjes, jo të faqes:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<widget>
  <ver>1</ver>                       <!-- rritet në çdo përditësim -->
  <size>8337</size>                  <!-- madhësia e saktë e .wgt në bajt -->
  <widgetname>ABSignage</widgetname> <!-- = <name> te config.xml -->
  <webtype>tizen</webtype>
</widget>
```

Formati ndryshon sipas firmware-it. Një burim shton edhe `<source>`. Forma `<type>url</type>` injorohet
në heshtje në Tizen 8.0. Paneli duhet edhe: Player Selection = Custom App, Max Power Saving = Off,
Auto Source Switching = Off.

## `config.xml`: çfarë kërkon paketa

- `<tizen:application id="XXXXXXXXXX.Emri" package="XXXXXXXXXX" required_version="…"/>`. Paketa ka
  **saktësisht 10 karaktere alfanumerike** (rregull i Tizen-it).
- `<access origin="…" subdomains="true"/>` **i detyrueshëm**. Pa të, kërkesat drejt serverit
  bllokohen në heshtje **[i tretë]**. Nëse API-ja do edhe CORS nga një app i paketuar: `UNRESOLVED`.
  LG-ja e anashkalon, sepse Web App Manager-i i webOS-it nuk zbaton CORS. Serveri ynë e ka CORS-in të
  mbyllur.
- Privilegjet: `internet`, `filesystem.read`, `filesystem.write`, `download`, `productinfo`, dhe `mediastorage`, që e kërkon
  referenca e `tizen.download`. Të gjitha janë të nivelit publik **[zyrtar]**. A nxjerr TV-ja një dritare leje për
  `mediastorage`: `UNRESOLVED` (SAM-002, pyetja 2).

### Cilësimet që ndryshojnë sjelljen e TV-së (SAM-021)

Këto nuk i kërkon askush në ndërtim, dhe vlera e fabrikës është e gabuar për një ekran reklamash.

| Cilësimi | Vlera jonë | Pa të |
| --- | --- | --- |
| `use.network` | `false` | nga fabrika është `true` **[zyrtar]**. Pa rrjet, TV-ja nxjerr një dritare dhe nuk e hap app-in **[i tretë]**: pra pas një rryme të ikur, kur router-i nis më vonë se TV-ja, ekrani mbetet pa player. `false` e lejon hapjen. `UNRESOLVED` në TV (SAM-002, pyetja 11) |
| `floating.navigation` | `false` | nga 2024 TV-ja shfaq një menu lundruese mbi app-in, e ndezur nga fabrika **[zyrtar]** |
| `pointing-device-support` | `disable` | te modelet 2015–2020 shigjeta e miut është e ndezur nga fabrika **[zyrtar]** |
| `devel.api.version` | `5.0` | versioni i API-së me të cilin u shkrua app-i, që sjellja e vjetër të ruhet te modelet e reja **[zyrtar]** |
| `background-support` | `disable` | e detyrueshme për app-et e zakonshme **[zyrtar]** |
| `<icon>` | `icon.png`, 512×423 | lista e app-eve tregon një ikonë të përgjithshme. Masa është ajo e dyqanit **[zyrtar]**; masa për listën e TV-së nuk dokumentohet |

`tools/wgt-checks.mjs` e refuzon një paketë të player-it pa këto.

## Ekrani dhe kujtesa [zyrtar]

- TV-të UHD i japin app-it 1920×1080, TV-të FHD 1280×720. Pamja zmadhohet nga TV-ja. Player-i i vendos zonat në përqindje,
  ndaj nuk ka nevojë për `viewport` (provuar te simulatori, `ekran-fhd`).
- Një app i instaluar me mjetet e zhvilluesit mban **më së shumti 120 MB kujtesë**; mbi kufi TV-ja e mbyll. Një imazh 4K i
  dekoduar zë rreth 33 MB, pra përmbajtja duhet të jetë 1920×1080. Matet te SAM-013.
- `<video>` dhe AVPlay nuk luajnë njëkohësisht. `getVideoPlaybackQuality()` dhe imazhet SVG nuk mbështeten; nuk i përdorim.

## Nisja, gjumi dhe mbyllja [zyrtar]

- Pas zgjimit, rrjeti **nuk kthehet menjëherë**. Player-i pret dhe provon vetë (LG-049).
- Nisja e parakohshme (prelaunch) nuk ekziston që nga modelet 2019.
- Me «Samsung Instant On», fikja e fsheh app-in në vend që ta mbyllë. Kthimin e mbulon SAM-019.
- Mbajtja e gjatë e tastit Return/Exit e mbyll gjithmonë app-in.
- TV-të nga 2023 marrin përditësim të sistemit çdo vit. Pas një të tilli përsëriten provat e udhëzuesit.

## Sekretet: Key Manager

`tizen.keymanager` është i detyrueshëm në TV që nga 2.4 **[zyrtar]**. Sot sekretet ruhen të hapura (ADR-005). SAM-002,
pyetja 7, provon nëse punon me certifikatë publike dhe a mbijeton një rindezje; ADR-018, vendimi 6, e vendos pas saj.

## Video

- **`<video>` i HTML5** luan formatet e zakonshme **[zyrtar]**. **AVPlay**
  (`<object type="application/avplayer">`) shton streaming adaptiv dhe 4K. Pranon **rrugë lokale
  absolute** dhe URI rrjeti. Pozicioni vendoset me `setDisplayRect` në koordinata 1920×1080 **[zyrtar]**.
- Bërthama e LG-së e drejton luajtjen me `<video>`. AVPlay hyn vetëm nëse SAM-002 tregon që `<video>`
  dështon për një rast që na duhet.
- Sa video njëkohësisht: `UNRESOLVED`. Si te LG-ja, `maxConcurrentVideos` nis te **1** dhe rritet vetëm
  me matje mbi një model dhe firmware të emërtuar.

## Skedarët dhe shkarkimi: ku API-ja nuk sillet si pritet (2026-12-18, [zyrtar])

Krahasuar rresht për rresht me referencat e Filesystem-it dhe të Download-it. E para nga këto na kushtoi
një adapter që nuk do shkruante asgjë (SAM-016).

| Thirrja | Çfarë thotë referenca |
| --- | --- |
| `moveFile(burimi, destinacioni, overwrite)` | `destinacioni` është **dosja**, e cila duhet të ekzistojë; emri nuk ndryshon. Atomiciteti nuk përmendet |
| `copyFile(burimi, destinacioni, overwrite)` | këtu `destinacioni` është **skedari** |
| `rename(shtegu, emri)` | emër i thjeshtë, në të njëjtën dosje; një emër i zënë jep `IOError` |
| `isFile`, `isDirectory` | hedhin `NotFoundError` për një shteg që nuk ekziston; `pathExists` kthen `false` |
| `readData(sa)` | `InvalidValuesError` mbi një kufi që nuk jepet; çfarë kthen përtej fundit nuk thuhet |
| `flush` | nuk garanton shkrimin në disk; `sync` dhe `close` e garantojnë |
| metodat me callback, dhe ato `…NonBlocking` | kryhen në sfond, në rendin e thirrjes |
| `download.start` | `-1` kur nuk ka rrjet; emri mund të ndryshojë «according to the platform policy» |
| një HTTP 404 te shkarkimi | nuk thuhet: mund të mbërrijë si skedar i plotë me faqen e gabimit |

## Mbrojtësi i ekranit (hulumtuar më 2026-12-18)

- Del vetë pas një kohe pa aktivitet, dhe **app-i duhet ta fikë vetë** gjatë videos dhe imazheve
  **[zyrtar]**. Thirrja është `webapis.appcommon.setScreenSaver(…SCREEN_SAVER_OFF, ok, fail)`, për TV dhe
  B2B.
- Koha ndryshon sipas panelit:
  - te OLED-et, 2 minuta me të njëjtën pamje, dhe cilësimet e TV-së nuk e fikin **[zyrtar]**;
  - te LCD-të e vendos «Auto Protection Time»; te KU6470 parazgjedhja është 2 orë **[zyrtar]**.
- Me «Auto Protection Time» të fikur, thirrja nuk ka efekt **[zyrtar]**.
- Dokumentet nuk thonë cili privilegj duhet, a mbijeton gjendja pas daljes dhe kthimit, dhe a e ndal vetë
  një `<video>`. Matet te SAM-002, pyetja 10.

## Cilësimet e TV-së që vendosin nëse ekrani rri ndezur (hulumtuar më 2026-12-18)

Këto i vë instaluesi. Nuk gjetëm API që t'i ndryshojë nga app-i.

- **«Auto Power Off»** është i ndezur nga fabrika: TV-ja fiket pas 4 orësh pa prekur telekomandën, me një
  numërim 300 sekondash në ekran **[zyrtar]**. Faqja thotë vetëm që koha zgjidhet; a ofron menyja «Off» te
  çdo model mbetet `UNRESOLVED` (SAM-002, pyetja 8).
- **«Autorun Last App»** e hap app-in e fundit kur ndizet TV-ja, por «may not be supported depending on the
  app» **[zyrtar]**. Ku gjendet:

| Viti i modelit | Menyja |
| --- | --- |
| 2017–2021 | Settings → General → Smart Features |
| 2022–2024 | Settings → All Settings → General & Privacy → Start Screen Options |
| 2025 e tutje | Settings → All Settings → Advanced Features → Start Screen Options |

## Çfarë mbetet `UNRESOLVED`, dhe ku matet

Numrat janë ata të pyetjeve te `tasks/P0/SAM-002.md`:

1. A shkruan një app me certifikatë publike te `wgt-private` në një TV shitjeje, dhe sa hapësirë ka?
2. A shkarkon `tizen.download` atje?
3. A kalon `Authorization: Bearer` te `httpHeader`?
4. A do API-ja jonë CORS për një kërkesë nga `.wgt`?
5. A luan `<video>` një skedar nga `wgt-private`, dhe me çfarë URL-je?
6. Sa `<video>` luajnë njëkohësisht?
7. A jep `getDuid()` një ID të qëndrueshme? A punon Key Manager-i?
8. A rinis TV-ja app-in vetë pas rrymës, dhe a mbijeton ai javë të tëra, ose pas fikjes së Developer Mode? A i ruan të
   dhënat një instalim mbi të vjetrin? Samsung-u thotë se versioni i mëparshëm «will uninstall automatically».
9. Cilat veçori JS dhe formate (HEVC, VP9, AV1, WebP, AVIF) i ka modeli i provës?
10. A e ndal `setScreenSaver` mbrojtësin e ekranit, me privilegjet e player-it?
11. A hapet app-i pa internet?

## Burimet

Zyrtare (Samsung Developers):
[Web Engine Specifications, TV](https://developer.samsung.com/smarttv/develop/specifications/web-engine-specifications.html) ·
[Web Engine Specifications, Signage](https://developer.samsung.com/signage/develop/specifications/web-engine-specifications.html) ·
[Migrating SSSP to Tizen](https://developer.samsung.com/signage/develop/guides/migrating-applications/migrating-sssp-to-tizen.html) ·
[Filesystem API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/filesystem-api.html) ·
[Download API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references/download-api.html) ·
[Using AVPlay](https://developer.samsung.com/smarttv/develop/guides/multimedia/media-playback/using-avplay.html) ·
[TV Device / Developer Mode](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/tv-device.html) ·
[Creating Certificates](https://developer.samsung.com/smarttv/develop/getting-started/setting-up-sdk/creating-certificates.html) ·
[Command Line Interface](https://developer.samsung.com/smarttv/develop/getting-started/using-sdk/command-line-interface.html) ·
[VS Code extension (TV)](https://developer.samsung.com/smarttv/develop/tools/additional-tools/vscode-extension-new.html) ·
[VS Code extension (Signage)](https://developer.samsung.com/signage/develop/extension-libraries/vscode-extension.html) ·
[TV Extension release history](https://developer.samsung.com/smarttv/develop/tools/tv-extension/release-history.html) ·
[Setting Screensaver, TV](https://developer.samsung.com/smarttv/develop/guides/fundamentals/setting-screensaver.html) ·
[Setting Screensaver, Signage](https://developer.samsung.com/signage/develop/guides/fundamentals/setting-screensaver.html) ·
[AppCommon API](https://developer.samsung.com/smarttv/develop/api-references/samsung-product-api-references/appcommon-api.html) ·
[Configuring TV Applications](https://developer.samsung.com/smarttv/develop/guides/fundamentals/configuring-tv-applications.html) (`use.network`) ·
[Mouse](https://developer.samsung.com/smarttv/develop/guides/user-interaction/mouse.html) (menuja lundruese, shigjeta) ·
[Managing Screen Resolution](https://developer.samsung.com/smarttv/develop/guides/fundamentals/managing-screen-resolution.html) ·
[Simultaneous Video Playback](https://developer.samsung.com/smarttv/develop/guides/multimedia/simultaneous-video-playback.html?device=signage) ·
[FAQ, Other Features](https://developer.samsung.com/smarttv/develop/faq/other-features.html) (kujtesa, `background-support`) ·
[FAQ, Specifications](https://developer.samsung.com/smarttv/develop/faq/specifications-and-feature-support.html) (`devel.api.version`) ·
[FAQ, Networking](https://developer.samsung.com/smarttv/develop/faq/networking-and-connectivity.html) ·
[App Icons](https://developer.samsung.com/smarttv/design/app-icons-and-screenshots.html) ·
[Tizen Web Device API](https://developer.samsung.com/smarttv/develop/api-references/tizen-web-device-api-references.html) (Key Manager) ·
[Retrieving Platform Information](https://developer.samsung.com/smarttv/develop/guides/fundamentals/retrieving-platform-information.html)

Zyrtare (Samsung Support):
[mbrojtësi i ekranit te OLED-et](https://www.samsung.com/ie/support/tv-audio-video/how-samsung-oled-tv-displays-are-protected-with-logo-detection-and-screen-saver) ·
[«Auto Protection Time» te KU6470](https://www.samsung.com/in/support/tv-audio-video/how-to-prevent-screen-burn-in-series-6-4k-uhd-tv) ·
[«Auto Power Off»](https://www.samsung.com/uk/support/tv-audio-video/my-tv-switches-itself-off/) ·
[«Autorun Last App» sipas vitit](https://www.samsung.com/au/support/tv-audio-video/use-autorun-start-screen-options-on-your-samsung-tv/)

Të treta:
[Tizen web app network requirement](https://samsungtizenos.com/knowledge-hub/tizen-web-app-network-requirement-9837) (dritarja pa rrjet) ·
[Custom App Deployment Guide, OH46DX Tizen 8.0](https://gist.github.com/aweussom/28c7e9f06fee0eb7db91476d800cbfa0) ·
[10 hours deploying Hello World to a Samsung commercial display](https://dev.to/tommy_leonhardsen_81d1f4e/i-spent-10-hours-deploying-hello-world-to-a-samsung-commercial-display-samsung-oh46dx-n0c) ·
[Tizen Studio is deprecated](https://webdevstream.com/tizen-development/tizen-studio-is-deprecated-what-samsung-tv-developers-need-to-know/) ·
[Appspace: SSSP Tizen devices](https://docs.appspace.com/latest/devices-app/configure-samsung-smart-signage-platform-sssp-tizen/)
