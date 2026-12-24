# Udhëzues: llogaria Samsung, Developer Mode dhe certifikata

Për pronarin. Këto hapa kërkojnë llogarinë tënde dhe TV-në tënde, ndaj nuk i bën dot askush tjetër.
Pa to, asnjë `.wgt` nuk instalohet. Task-u: `tasks/completed/P0/SAM-001.md`; seanca në TV: `tasks/P0/SAM-002.md`.

Shenjat: **[zyrtar]** = nga dokumentet e Samsung-ut; **[i tretë]** = nga raportet e zhvilluesve të
tjerë, që verifikohen këtu herën e parë.

## 1. Llogaria Samsung

Hap një llogari te [Samsung Developers](https://developer.samsung.com/), falas. E njëjta llogari
përdoret për certifikatën te hapi 4. **[zyrtar]**

## 2. Developer Mode në TV **[zyrtar]**

1. Përditëso firmware-in e TV-së.
2. Lidh TV-në dhe laptopin në të njëjtin rrjet.
3. Smart Hub → **Apps** → **App Settings**.
4. Shtyp **1 2 3 4 5** me telekomandë ose me tastierën në ekran.
5. **Developer mode → On**, dhe shkruaj IP-në e laptopit. Gjendet me `hostname -I`; është e para.
6. **Rindiz TV-në.** Lart te Apps duhet të shfaqet «Develop Mode».

## 3. ID-ja e TV-së

- Menyja e TV-së: **Menu → Support → Contact Samsung → Unique Device ID** **[zyrtar]**.
- Dy zhvillues raportojnë që Certificate Manager pret një ID tjetër, **EMUID**, që e merr vetë kur TV-ja
  lidhet me `sdb connect <ip-e-tv>:26101` **[i tretë]**. Cila nga të dyja vlen për TV-në tënde shënohet
  te SAM-001.

## 4. Certifikata **[zyrtar, me shënimet e të tretëve]**

Certificate Manager-i dhe zgjerimi i Samsung-ut janë të instaluar në laptop, pa fjalëkalim (2026-12-24; SAM-001,
«Instalimi i dytë, pa `sudo`»). Hapet nga menyja e aplikacioneve, **Certificate Manager**, ose nga terminali:

```bash
~/tizen-studio/tools/certificate-manager/certificate-manager
```

Dritarja del pas rreth 5 sekondash, ndonjëherë në monitorin tjetër.

1. **Create** → lloji **Samsung**, jo «Tizen». Me «Tizen», TV-ja e refuzon me «invalid certificate
   chain» **[i tretë]**. Për më tepër, certifikata «Tizen» e CLI-së skadon më 2027-01-01 (e matur te SAM-001).
2. Pajisja: **TV**.
3. **Certifikata e autorit:** emri, një fjalëkalim i fortë, dhe hyrja me llogarinë e hapit 1.
   - Hyrja hapet te shfletuesi yt i parazgjedhur, dhe ke **5 minuta**.
   - Kthimi vjen te `localhost:4794` i laptopit, ndaj mos e mbyll Certificate Manager-in gjatë hyrjes.
4. **Certifikata e distributorit:**
   - privilegji **Public** për TV-në;
   - privilegji **Partner** vetëm për panelet komerciale, dhe vetëm nëse llogaria jote e lejon;
   - shto ID-në e hapit 3.
5. Emri i profilit: `absignage`.

**Kopja rezervë është e detyrueshme, jo këshillë.** Çdo përditësim i player-it duhet firmosur me
**të njëjtën certifikatë autori** **[zyrtar]**. Nëse ajo humbet, çdo TV duhet riinstaluar me dorë.

- Ruaj dosjen e certifikatave (zakonisht `~/SamsungCertificate/absignage/`) dhe fjalëkalimin në dy
  vende jashtë këtij laptopi.
- **Kurrë në git.** `.gitignore` e kësaj depoje i refuzon `certs/` dhe `*.p12`.

**Pas seancës:** ndal serverin `sdb`. Certificate Manager-i e nis vetë dhe e lë ndezur, duke dëgjuar në rrjet:

```bash
~/tizen-studio/tools/sdb kill-server
```

**Shëno autorin një herë.** Paketimi i parë i player-it me certifikatën e vërtetë (`npm run package:tv`) e shkruan komandën:

```bash
echo <gjurma> > config/author-certificate.sha256
```

Gjurma është publike dhe bëhet commit. Pas saj, një paketë e firmosur me një certifikatë tjetër refuzohet para se të
arrijë te ndonjë ekran. Mos e shëno për një certifikatë prove.

## 5. Prova që gjithçka punon

Tizen CLI-ja është e instaluar që nga 2026-12-24. Pasi hapat 1–4 të jenë bërë, «hello Tizen» (`measure/hello/`)
shkon në TV me dy komanda:

```bash
npm run package:measure -- hello
npm run install:measure -- hello --target <ip-e-TV-së>
```

Ai shfaq në ekran:
- versionin e Tizen-it;
- Chromium-in;
- modelin;
- firmware-in;
- DUID-in.

Ky është kriteri i mbylljes së SAM-001. Hapi tjetër është seanca e matjeve:
`docs/runbook-matjet-sam002.md`.

## Gabimet e njohura **[i tretë]**

| Mesazhi | Shkaku |
| --- | --- |
| `invalid certificate chain` (-3) | certifikatë «Tizen» në vend të «Samsung», ose privilegj i gabuar |
| `invalid signature` (-4) | ID-ja e TV-së mungon te distributori, ose është e gabuar |
| `1010 : App install fail` | problem me certifikatat **[zyrtar]** |
| «Unable to start the app» në cikël | përmbajtje e gabuar e paketës |
