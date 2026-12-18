# Raportet — matjet në pajisje

Këtu shkon çdo matje mbi një TV ose panel Samsung. Matja e parë është **SAM-002**; si bëhet seanca
është te `docs/runbook-matjet-sam002.md`. Raportet JSON të app-it mbeten te `build/measure-reports/`, jashtë
git-it. Këtu shkruhet përfundimi i tyre.

Çdo raport mban, pa përjashtim:

- **modelin** (p.sh. `QE55Q60D`, `QM55C`), **vitin**, **versionin e Tizen-it** dhe **firmware-in**;
- **Chromium-in** e raportuar nga `navigator.userAgent`;
- **datën** dhe **rrugën e instalimit**: Developer Mode me `sdb`, Custom App me URL ose USB;
- numrat e matur, me komandën ose ekranin që i prodhoi.

Një numër pa modelin dhe firmware-in pranë nuk është matje. Sjellja e Tizen-it ndryshon mes firmware-ve
të të njëjtit model, njësoj si te webOS.
