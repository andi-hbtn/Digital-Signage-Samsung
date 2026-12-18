import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MAX_DATA_MB, byteAt, compareDuid, createMeasureServer, describeEvent, parseRange, patternChunk } from '../tools/measure-server.mjs';

/**
 * Serveri i provës i SAM-002. Këtu provohet kundrejt HTTP-së së vërtetë, mbi një portë të rastit: çdo
 * përgjigje e matjes («Authorization mbërriti», «CORS zbatohet») mbështetet mbi atë që ky server
 * regjistron, ndaj një gabim këtu do bëhej një përgjigje e rreme për TV-në.
 */
const MB = 1048576;
let dir;
let server;
let base;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'sam002-'));
  const media = join(dir, 'media');
  mkdirSync(media);
  writeFileSync(join(media, 'h264-1080p.mp4'), Buffer.from(Array.from({ length: 1000 }, (_, i) => i & 255)));
  writeFileSync(join(dir, 'sekret.txt'), 'jashtë dosjes së mediave');
  server = createMeasureServer({ mediaDir: media, reportsDir: join(dir, 'raporte') });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => {
  server?.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Shteg i papërpunuar: `fetch` e normalizon `%2e%2e`, dhe atëherë do testohej klienti, jo serveri. */
function rawGet(path) {
  return new Promise((resolve, reject) => {
    const { port } = server.address();
    const req = httpRequest({ host: '127.0.0.1', port, path, method: 'GET' }, (res) => {
      let body = '';
      res.on('data', (chunk) => (body += chunk));
      res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

describe('modeli i bajtave', () => {
  it('nuk përsëritet: blloqe të zhvendosura me 256 ose 65536 bajt nuk përputhen', () => {
    const block = patternChunk(0, 4096);
    expect([...patternChunk(256, 4096)]).not.toEqual([...block]);
    expect([...patternChunk(65536, 4096)]).not.toEqual([...block]);
  });

  it('`patternChunk` jep të njëjtat bajta si `byteAt`, edhe pas kufirit 2^16 dhe afër 200 MB', () => {
    for (const start of [0, 65530, 200 * MB - 8]) {
      expect([...patternChunk(start, 8)]).toEqual(Array.from({ length: 8 }, (_, k) => byteAt(start + k)));
    }
  });
});

describe('parseRange', () => {
  it.each([
    [undefined, null],
    ['', null],
    ['bytes=0-9', { start: 0, end: 9 }],
    ['bytes=90-', { start: 90, end: 99 }],
    ['bytes=-10', { start: 90, end: 99 }],
    ['bytes=95-200', { start: 95, end: 99 }],
    ['bytes=100-', 'invalid'],
    ['bytes=9-1', 'invalid'],
    ['bytes=-0', 'invalid'],
    ['bytes=-', 'invalid'],
    ['bytes=0-1,5-6', 'invalid'],
    ['items=0-1', 'invalid'],
  ])('%s → %o', (header, expected) => {
    expect(parseRange(header, 100)).toEqual(expected);
  });
});

describe('/data dhe /headers (pyetjet 2 dhe 3)', () => {
  it('jep saktësisht modelin, dhe e pranon `Range`', async () => {
    const full = await fetch(`${base}/data/1?id=plote`);
    expect(full.status).toBe(200);
    expect(full.headers.get('content-length')).toBe(String(MB));
    const bytes = Buffer.from(await full.arrayBuffer());
    expect(bytes.length).toBe(MB);
    expect(bytes.equals(patternChunk(0, MB))).toBe(true);

    const part = await fetch(`${base}/data/1?id=pjese`, { headers: { Range: 'bytes=65530-65545' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-range')).toBe(`bytes 65530-65545/${MB}`);
    expect(Buffer.from(await part.arrayBuffer()).equals(patternChunk(65530, 16))).toBe(true);
  });

  it('refuzon një madhësi të pavlefshme dhe një `Range` jashtë skedarit', async () => {
    expect((await fetch(`${base}/data/0`)).status).toBe(400);
    expect((await fetch(`${base}/data/${MAX_DATA_MB + 1}`)).status).toBe(400);
    expect((await fetch(`${base}/data/1`, { headers: { Range: `bytes=${MB}-` } })).status).toBe(416);
  });

  it('`HEAD` jep madhësinë pa trup', async () => {
    const head = await fetch(`${base}/data/1`, { method: 'HEAD' });
    expect(head.headers.get('content-length')).toBe(String(MB));
    expect((await head.arrayBuffer()).byteLength).toBe(0);
  });

  it('kthen `Authorization` e kërkesës që shkarkoi, sipas `id`', async () => {
    const response = await fetch(`${base}/data/1?id=r1-d`, { headers: { Authorization: 'Bearer matje-r1' } });
    await response.arrayBuffer();
    const seen = await (await fetch(`${base}/headers/r1-d`)).json();
    expect(seen).toHaveLength(1);
    expect(seen[0].authorization).toBe('Bearer matje-r1');
    expect(seen[0].headerNames).toContain('authorization');
    expect(await (await fetch(`${base}/headers/nuk-ekziston`)).json()).toEqual([]);
  });
});

describe('/cors (pyetja 4)', () => {
  it('`none` nuk kthen asnjë header CORS, as te parapyetja: ashtu si API-ja jonë', async () => {
    for (const method of ['GET', 'POST', 'OPTIONS']) {
      const response = await fetch(`${base}/cors/none?id=c1`, { method });
      expect(response.headers.get('access-control-allow-origin'), method).toBeNull();
    }
  });

  it('`open` lejon çdo origjinë: kontrolli që e dallon CORS-in nga rrjeti i rënë', async () => {
    const response = await fetch(`${base}/cors/open?id=c2`);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(await response.text()).toBe('ok-open');
  });

  it('regjistron metodën, origjinën, parapyetjen dhe praninë e Authorization-it', async () => {
    await fetch(`${base}/cors/none?id=c3`, {
      method: 'OPTIONS',
      headers: { Origin: 'file://', 'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization' },
    });
    await fetch(`${base}/cors/none?id=c3`, { method: 'POST', headers: { Authorization: 'Bearer matje-c3' }, body: '{}' });
    const log = await (await fetch(`${base}/cors/log?id=c3,tjeter`)).json();
    expect(log.tjeter).toEqual([]);
    expect(log.c3.map((entry) => entry.method)).toEqual(['OPTIONS', 'POST']);
    expect(log.c3[0]).toMatchObject({ origin: 'file://', preflightMethod: 'POST', preflightHeaders: 'authorization' });
    expect(log.c3[1].authorization).toBe('po');
  });
});

describe('/media (pyetjet 5, 6, 9)', () => {
  it('shërben skedarin me `Range`, si e kërkon `<video>`', async () => {
    const part = await fetch(`${base}/media/h264-1080p.mp4`, { headers: { Range: 'bytes=10-19' } });
    expect(part.status).toBe(206);
    expect(part.headers.get('content-type')).toBe('video/mp4');
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
  });

  it('nuk del nga dosja e mediave, dhe një emër i keqformuar është 404, jo 500', async () => {
    for (const path of ['/media/..%2Fsekret.txt', '/media/%2e%2e%2fsekret.txt', '/media/../sekret.txt', '/media/.env', '/media/%zz']) {
      const response = await rawGet(path);
      expect(response.status, path).toBe(404);
      expect(response.body, path).not.toContain('jashtë dosjes');
    }
  });

  it('një skedar që mungon e thotë si prodhohet', async () => {
    const response = await fetch(`${base}/media/hevc-1080p.mp4`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain('npm run measure:media');
  });
});

describe('/report dhe /event (pyetjet 7, 8 dhe 10)', () => {
  const report = (runId, fingerprint, startedAt) => ({
    runId,
    startedAt,
    mode: 'shpejte',
    results: { q7_identiteti: { duid: { ok: true, vlera: { gjatesia: 14, shenjat: 'A-Z 0-9', fingerprint } } } },
  });
  const post = (path, body, type = 'text/plain') => fetch(`${base}${path}`, { method: 'POST', headers: { 'Content-Type': type }, body });

  it('ruan raportin dhe krahason gjurmën e DUID-it me raportet e mëparshme (pas riinstalimit)', async () => {
    expect((await (await post('/report', JSON.stringify(report('r1', 'aa', '2026-12-18T10:00:00Z')))).json()).duid.earlier).toEqual([]);
    const second = await (await post('/report', JSON.stringify(report('r2', 'aa', '2026-12-18T11:00:00Z')))).json();
    expect(second.duid.earlier).toMatchObject([{ runId: 'r1', fingerprint: 'aa', same: true }]);
    const third = await (await post('/report', JSON.stringify(report('r3', 'bb', '2026-12-18T12:00:00Z')))).json();
    expect(third.duid.earlier.map((one) => one.same)).toEqual([false, false]);
    expect(JSON.parse(readFileSync(join(dir, 'raporte', 'r2.json'), 'utf8')).runId).toBe('r2');
    // Një raport i dëmtuar në dosje kapërcehet, nuk e rrëzon krahasimin.
    writeFileSync(join(dir, 'raporte', 'i-prishur.json'), '{');
    expect(compareDuid(report('r4', 'aa', '2026-12-18T13:00:00Z'), join(dir, 'raporte')).earlier).toHaveLength(3);
  });

  it('refuzon një raport që nuk mund të ruhet: JSON i prishur, `runId` që del nga dosja, trup i madh', async () => {
    expect((await post('/report', '{')).status).toBe(400);
    for (const runId of ['../jashte', '', 'a/b', 'x'.repeat(65)]) {
      expect((await post('/report', JSON.stringify({ runId, results: {} }))).status, runId).toBe(400);
    }
    expect(existsSync(join(dir, 'jashte.json'))).toBe(false);
    const big = await post('/report', JSON.stringify({ runId: 'i-madh', results: {}, log: ['x'.repeat(5 * MB)] }));
    expect(big.status).toBe(413);
    expect(existsSync(join(dir, 'raporte', 'i-madh.json'))).toBe(false);
  });

  it('shton çdo ngjarje nisjeje si një rresht, me orën e serverit', async () => {
    expect((await post('/event', JSON.stringify({ lloji: 'nisja', nisja: 2, runId: 'r2' }))).status).toBe(204);
    expect((await post('/event', 'jo json')).status).toBe(204);
    const lines = readFileSync(join(dir, 'raporte', 'events.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
    expect(lines[0].event).toMatchObject({ lloji: 'nisja', nisja: 2 });
    expect(Number.isNaN(Date.parse(lines[0].at))).toBe(false);
    expect(lines[1].event).toEqual({ raw: 'jo json' });
  });

  it('terminali e thotë ngjarjen si fjali, dhe një klient i rrjetit nuk shkruan dot sekuenca ANSI në të', () => {
    expect(describeEvent({ lloji: 'nisja', nisja: 2 })).toBe('«nisja», nisja #2');
    expect(describeEvent({ lloji: 'ekrani', ndodhi: 'u fsheh', mbrojtesi: 'ndezur', sekondaNgaPrekja: 121 }))
      .toBe('«ekrani», u fsheh, 121 s pa prekur telekomandën, mbrojtësi: ndezur');
    expect(describeEvent({ lloji: '\u001b[2Jx\r\n\u009b1m', ndodhi: 'y'.repeat(500) })).toBe(`« [2Jx   1m», ${'y'.repeat(120)}`);
    expect(describeEvent(null)).toBe('«?»');
  });
});
