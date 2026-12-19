import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  checkBundledAssets,
  checkConfigXml,
  checkSsspConfig,
  checkTizenVersion,
  readZip,
  ssspConfigXml,
  versionCode,
} from '../tools/wgt-checks.mjs';
import { makeZip } from './make-zip.mjs';

const template = readFileSync(new URL('../config/config.xml', import.meta.url), 'utf8');
const stamped = (version) => template.replace(/\{\{VERSION\}\}/g, version);

describe('config.xml', () => {
  it('shablloni i depos, i vulosur, kalon', () => {
    expect(checkConfigXml(stamped('0.1.0'), { expectedVersion: '0.1.0' })).toEqual([]);
  });

  it('versioni që ndryshon nga package.json kapet — cikli 426 i LG-së', () => {
    expect(checkConfigXml(stamped('0.1.0'), { expectedVersion: '0.2.0' }).join()).toMatch(/package\.json thotë 0\.2\.0/);
  });

  it('shablloni pa vulë kapet', () => {
    expect(checkConfigXml(template, { expectedVersion: '0.1.0' }).join()).toMatch(/VERSION/);
  });

  it('një ID tjetër paketë kapet — ajo nuk ndryshon pas instalimit të parë', () => {
    const xml = stamped('0.1.0').replace('package="ABSignage1"', 'package="ABSignage2"');
    expect(checkConfigXml(xml, { expectedVersion: '0.1.0' }).join()).toMatch(/ABSignage1/);
  });

  it('dyshemeja tjetër dhe mungesa e <access> kapen', () => {
    const xml = stamped('0.1.0').replace('required_version="5.0"', 'required_version="6.5"').replace(/<access [^>]*\/>/, '');
    const problems = checkConfigXml(xml, { expectedVersion: '0.1.0' }).join('\n');
    expect(problems).toMatch(/dyshemeja është 5\.0/);
    expect(problems).toMatch(/access origin/);
  });

  it('versioni jashtë formës së Tizen-it kapet', () => {
    expect(checkTizenVersion('1.2.3')).toEqual([]);
    expect(checkTizenVersion('256.0.0').join()).toMatch(/major 256/);
    expect(checkTizenVersion('1.2').join()).toMatch(/x\.y\.z/);
  });
});

describe('skedarët që player-i kërkon (SAM-020)', () => {
  const html = '<script src="$WEBAPIS/webapis/webapis.js" defer></script><script src="./player.js" defer></script>';
  const js = 'var e=document.createElement("img");e.src="./player-watermark.png";var f="https://x/y.png",g="../z.png"';
  const all = ['index.html', 'player.js', 'player-watermark.png'];

  it('një paketë e plotë kalon; `$WEBAPIS` e jep TV-ja dhe nuk kërkohet', () => {
    expect(checkBundledAssets(all, { 'index.html': html, 'player.js': js })).toEqual([]);
  });

  it('vula e markës që mungon kapet me emrin e saj dhe me skedarin që e kërkon', () => {
    const problems = checkBundledAssets(['index.html', 'player.js'], { 'index.html': html, 'player.js': js });
    expect(problems).toEqual(['player.js kërkon «./player-watermark.png», që nuk është në paketë']);
  });

  it('kap edhe skriptin që mungon te index.html, dhe një font te CSS-ja e bundle-it', () => {
    expect(checkBundledAssets(['index.html'], { 'index.html': html }).join()).toMatch(/index\.html kërkon «\.\/player\.js»/);
    const css = "var c='@font-face{src:url(./brand.woff2)}'";
    expect(checkBundledAssets(all, { 'player.js': css }).join()).toMatch(/brand\.woff2/);
  });
});

describe('sssp_config.xml', () => {
  it('kodi i versionit rritet me çdo release dhe nuk përplaset', () => {
    expect(versionCode('0.1.0')).toBe(100);
    expect(versionCode('1.2.3')).toBe(10203);
    expect(versionCode('0.2.0')).toBeGreaterThan(versionCode('0.1.99'));
    expect(() => versionCode('0.1.100')).toThrow(/< 100/);
  });

  it('XML-ja e prodhuar kalon kontrollin e vet', () => {
    const xml = ssspConfigXml({ ver: 100, size: 8337, widgetname: 'ABSignage' });
    expect(checkSsspConfig(xml, { wgtSize: 8337, wgtName: 'ABSignage', expectedVer: 100 })).toEqual([]);
  });

  it('një <size> e gabuar kapet para publikimit — paneli nuk do jepte mesazh', () => {
    const xml = ssspConfigXml({ ver: 100, size: 8337, widgetname: 'ABSignage' });
    expect(checkSsspConfig(xml, { wgtSize: 8338, wgtName: 'ABSignage', expectedVer: 100 }).join()).toMatch(/8338 bajt/);
  });

  it('refuzon vlera që nuk janë numra të plotë pozitivë', () => {
    expect(() => ssspConfigXml({ ver: 0, size: 1, widgetname: 'ABSignage' })).toThrow(/<ver>/);
    expect(() => ssspConfigXml({ ver: 1, size: 1.5, widgetname: 'ABSignage' })).toThrow(/<size>/);
    expect(() => ssspConfigXml({ ver: 1, size: 1, widgetname: 'AB Signage' })).toThrow(/widgetname/);
  });
});

describe('leximi i .wgt-së', () => {
  it('lexon hyrje stored dhe deflate', () => {
    const zip = readZip(makeZip([['config.xml', '<widget/>', 0], ['player.js', 'var a = 1;'.repeat(50), 8]]));
    expect(zip.ok).toBe(true);
    expect(zip.entries.get('config.xml').toString()).toBe('<widget/>');
    expect(zip.entries.get('player.js').toString()).toBe('var a = 1;'.repeat(50));
  });

  it('një CRC që nuk përputhet refuzohet, nuk lexohet përgjysmë', () => {
    const zip = readZip(makeZip([['player.js', 'var a = 1;', 8]], { corrupt: true }));
    expect(zip.ok).toBe(false);
    expect(zip.reason).toMatch(/CRC/);
  });

  it('një skedar që nuk është ZIP refuzohet me emër', () => {
    const zip = readZip(Buffer.from('jo zip '.repeat(20)));
    expect(zip.ok).toBe(false);
    expect(zip.reason).toMatch(/nuk është ZIP/);
  });
});
