# Project context — Samsung Tizen player

The operational index: what is done, what is measured, what is blocked. Newest first.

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
