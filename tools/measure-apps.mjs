/**
 * App-et e matjes: emri te komanda → dosja, emri i `.wgt`-së (`<name>` te `config.xml`) dhe ID-ja.
 *
 * Paketat janë të ndryshme nga ajo e player-it (`ABSignage1`) me qëllim: instalimi i një prove nuk e
 * prek kurrë player-in, dhe anasjelltas. Paketa e Tizen-it ka saktësisht 10 shenja alfanumerike.
 */
export const MEASURE_APPS = {
  /** SAM-001: zinxhiri ndërtim → firmë → instalim → nisje, dhe çfarë TV-je është. */
  hello: { dir: 'measure/hello', widget: 'ABSMatje', packageId: 'ABSMatje01', applicationId: 'ABSMatje01.Matje' },
  /** SAM-002: njëmbëdhjetë pyetjet. Kërkon serverin e matjeve (`npm run measure:server`). */
  sam002: {
    dir: 'measure/sam002',
    widget: 'ABSMatje2',
    packageId: 'ABSMatje02',
    applicationId: 'ABSMatje02.Matje',
    needsServer: true,
  },
};

export const stageDir = (app) => `build/measure-${app}`;
export const wgtDir = (app) => `build/wgt-measure-${app}`;
