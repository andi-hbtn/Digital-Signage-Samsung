import { readFileSync } from 'node:fs';
import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  checkConfigXml,
  checkSsspConfig,
  checkTizenVersion,
  readZip,
  ssspConfigXml,
  versionCode,
} from '../tools/wgt-checks.mjs';

const template = readFileSync(new URL('../config/config.xml', import.meta.url), 'utf8');
const stamped = (version) => template.replace(/\{\{VERSION\}\}/g, version);

/** Një ZIP i vogël, i shkruar me dorë: `stored` dhe `deflate`, si ai që prodhon `tizen package`. */
function makeZip(files, { corrupt = false } = {}) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, text, method] of files) {
    const data = Buffer.from(text);
    const body = method === 8 ? deflateRawSync(data) : data;
    const nameBytes = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(corrupt ? 0 : crc32(data), 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, body);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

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
