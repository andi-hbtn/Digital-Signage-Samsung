# Runbook: instalimi i player-it ABSignage në një panel Samsung (Custom App)

**Gjendja: DRAFT (2026-12-19), i pandjekur ende në asnjë panel.** Emrat e menyve vijnë nga raporte të treta për Tizen
8.0 (`docs/teknologjia-tizen.md`, «Instalimi dhe nisja») dhe mund të ndryshojnë sipas modelit. Pas provës së parë
shënohen modeli, firmware-i dhe forma e `sssp_config.xml` që u pranua (SAM-012).

Për një TV të zakonshme: `docs/runbook-instalimi-tv.md`.

## 1. Përpara se të nisesh

| Çfarë | Pse |
| --- | --- |
| `.wgt` e firmosur në nivel **Partner** | Samsung-u e ri-firmos përmes **TV Seller Office**, vetëm për shitësit partnerë. Kërkesën e bën pronari te Samsung Tech Sales (SAM-001) |
| E njëjta certifikatë autori në çdo version | një përditësim i firmosur me një tjetër nuk instalohet |
| Serveri me **TASK-903 të deploy-uar** | pa të, serveri e refuzon një pajisje `TIZEN_SIGNAGE` |
| Një dosje HTTP ose HTTPS që paneli e arrin | paneli e shkarkon vetë paketën |

## 2. Ndërto dhe publiko

```bash
API_BASE_URL=https://<serveri>/api/v1/ npm run build:signage
API_BASE_URL=https://<serveri>/api/v1/ npm run package:signage   # → build/wgt-signage/ABSignage.wgt
npm run sssp-config                                              # → sssp_config.xml në të njëjtën dosje
```

1. Ekzekuto `sssp-config` **pas** firmës së fundit. Ri-firmosja ndryshon madhësinë, dhe me `<size>` të gabuar paneli nuk
   instalon dhe nuk jep mesazh.
2. Ngarko `ABSignage.wgt` dhe `sssp_config.xml` në të njëjtën dosje.
3. Për një version të ri, rrite `version` te `package.json`. Me `<ver>` të njëjtë paneli nuk përditësohet.

## 3. Te paneli

| Cilësimi | Vlera |
| --- | --- |
| Player Selection | Custom App |
| URL-ja e Custom App | adresa e **dosjes**, jo e skedarit |
| Max Power Saving | Off |
| Auto Source Switching | Off |

Nga USB: të njëjtët dy skedarë te dosja `SSSP/` në rrënjë të USB-së, pastaj «Custom App Launcher» te paneli
([Samsung](https://developer.samsung.com/smarttv/develop/migrating-applications/migrating-sssp-to-tizen.html)).

## 4. Prova

| # | Hapi | Pritet | E matur |
| --- | --- | --- | --- |
| 1 | Instalimi nga URL-ja | ekran me kod çiftimi 6-shifror | |
| 2 | Çiftimi nga paneli ABSignage | `TIZEN_SIGNAGE`, versioni dhe modeli i saktë | |
| 3 | Një version më i ri në të njëjtën dosje | paneli përditësohet vetë; paneli ABSignage tregon versionin e ri | |
| 4 | Instalimi nga USB | njësoj si hapi 1 | |
| 5 | Tri ndërprerje rryme | player-i niset vetë dhe luan pa çiftim të ri | |

Versioni i çdo ekrani duket te paneli ABSignage, sepse çdo heartbeat e mban. Gjendja për çdo release («i instaluar»,
«dështoi») nuk raportohet ende: kërkon vendimin A/B te SAM-012.
