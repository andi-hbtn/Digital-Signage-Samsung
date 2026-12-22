/*
 * Shablloni i konfigurimit. `npm run package:measure -- sam002 --server http://<ip>:8099` e shkruan këtë
 * skedar **te paketa** (jo këtu) me adresën e laptopit dhe orën e paketimit. Pa `serverUrl`, pyetjet 2–6, 9 dhe prova
 * e fotos 12 MP (SAM-013) mbeten UNRESOLVED: app-i e thotë në ekran, nuk e fajëson TV-në.
 *
 * Asnjë token i vërtetë: header-i i provës është `matje-<runId>` (SAM-002, kriteri 5).
 */
window.SAM002_CONFIG = {
  serverUrl: '',
  apiUrl: '',
  downloadMB: 200,
  fillMaxMB: 2048,
  fillReserveMB: 1024,
  fillFallbackMB: 300,
  maxVideos: 4
};
