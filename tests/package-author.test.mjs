import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { authorOf, checkAuthor } from '../tools/wgt-checks.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

/** Certifikata prove, vetëm pjesa publike; çelësat u fshinë sapo u lëshuan. `A` dhe `B` vijnë nga i njëjti autoritet. */
const AUTHORITY = `MIIBkzCCATmgAwIBAgIUaNxjRFujVPFyqh2IVCgbSvv3wEAwCgYIKoZIzj0EAwIw
HjEcMBoGA1UEAwwTQXV0b3JpdGV0aSBpIHByb3ZlczAgFw0yNjEyMTkxODAyMjFa
GA8yMTI2MTEyNTE4MDIyMVowHjEcMBoGA1UEAwwTQXV0b3JpdGV0aSBpIHByb3Zl
czBZMBMGByqGSM49AgEGCCqGSM49AwEHA0IABA7FNGkm82rZQEcxkSE7Mi+jJMiO
FWOkgTmk4ES+CIgYsuo0qE7+dKax6wLCe4p9Bz7FiQWT4S/+oR4ceMPar1GjUzBR
MB0GA1UdDgQWBBTW3hofmo5TfTShG1LYVWv5d09CpDAfBgNVHSMEGDAWgBTW3hof
mo5TfTShG1LYVWv5d09CpDAPBgNVHRMBAf8EBTADAQH/MAoGCCqGSM49BAMCA0gA
MEUCICnuFhgPU/eRKcE4ya6dxPF9aTIMQWQX3Rn4qEloIe9TAiEA0TdcSZr+gTlb
nn0AuZ5vCr+YeUNjxRpNjFe6CRbSHbI=`;
const AUTHOR_A = `MIIBhTCCASugAwIBAgIUYJMVyyHTsLtxUQpvFLjyXvhDgc8wCgYIKoZIzj0EAwIw
HjEcMBoGA1UEAwwTQXV0b3JpdGV0aSBpIHByb3ZlczAgFw0yNjEyMTkxODAyMjFa
GA8yMTI2MTEyNTE4MDIyMVowEzERMA8GA1UEAwwIQXV0b3JpIGEwWTATBgcqhkjO
PQIBBggqhkjOPQMBBwNCAARAuBsvgswPihQVv9h8YWbwVAt5p+MzWw4k50qaVS+K
mTaP43SHTl8aWqJybw3RVptW3gqpJ3KxO/m6I9DJArKyo1AwTjAMBgNVHRMBAf8E
AjAAMB0GA1UdDgQWBBTW2nO6udd4A1f71Tiyi9SrFxxy+TAfBgNVHSMEGDAWgBTW
3hofmo5TfTShG1LYVWv5d09CpDAKBggqhkjOPQQDAgNIADBFAiB+CNZyhNB/QsJz
0V7YVdMPtOkI0rcEuzIQewYyF1w9AAIhAIRe+JBy45QgfIdmlQb27+hQH/Pj5Xj6
roGRUzoSQxHV`;
const AUTHOR_B = `MIIBhDCCASugAwIBAgIUYJMVyyHTsLtxUQpvFLjyXvhDgdAwCgYIKoZIzj0EAwIw
HjEcMBoGA1UEAwwTQXV0b3JpdGV0aSBpIHByb3ZlczAgFw0yNjEyMTkxODAyMjFa
GA8yMTI2MTEyNTE4MDIyMVowEzERMA8GA1UEAwwIQXV0b3JpIGIwWTATBgcqhkjO
PQIBBggqhkjOPQMBBwNCAAQ4CJ0Fk5Fsq9k8aNN92vfzT2kX+S1cVWwCKOJUQPNt
/3aZh/LabZVKUS5SXAzQ97pz+TtnSq2rnqx9ekEDn7Zto1AwTjAMBgNVHRMBAf8E
AjAAMB0GA1UdDgQWBBQxkz8syqF2++H70UQj4PCTTupDeTAfBgNVHSMEGDAWgBTW
3hofmo5TfTShG1LYVWv5d09CpDAKBggqhkjOPQQDAgNHADBEAh9yFJGK8KRtRNL+
5H2z+T8Bzura8owvVthY70qjICGnAiEAl80RaOl/9d+Ohe2/02lGqn0tTA0kHCSi
itJgIhKcSjs=`;
/** Nga `openssl x509 -fingerprint -sha256`, jo nga kodi që provohet. */
const PRINT_A = '5d9eb0bf04c3b746747a993df5e75eb53a5724bd8c3816c7daf9ba3beeb39412';
const PRINT_B = '52090c3a03987fef6284ff867a2fbdef9edf404105bdbd94636cf07ca7a76b83';

const signature = (...certs) =>
  `<Signature Id="AuthorSignature"><KeyInfo><X509Data>\n${certs.map((body) => `<X509Certificate>\n${body}\n</X509Certificate>`).join('\n')}\n</X509Data></KeyInfo></Signature>`;

describe('autori i paketës (SAM-001)', () => {
  it('lexohet nga zinxhiri në çdo rend: autori është ai që nuk lëshoi asnjë tjetër', () => {
    expect(authorOf(signature(AUTHOR_A, AUTHORITY))).toMatchObject({ sha256: PRINT_A, subject: 'CN=Autori a' });
    expect(authorOf(signature(AUTHORITY, AUTHOR_A))).toMatchObject({ sha256: PRINT_A, subject: 'CN=Autori a' });
  });

  it('i njëjti autor kalon, me gjurmën siç e shkruan ky mjet ose siç e jep `openssl`', () => {
    const openssl = `SHA256 Fingerprint=${PRINT_A.toUpperCase().match(/../g).join(':')}\n`;
    for (const recorded of [PRINT_A, `${PRINT_A}\n`, openssl]) expect(checkAuthor(signature(AUTHOR_A, AUTHORITY), recorded)).toEqual([]);
  });

  it('një autor tjetër refuzohet, edhe kur vjen nga i njëjti autoritet', () => {
    const problems = checkAuthor(signature(AUTHOR_B, AUTHORITY), PRINT_A);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(PRINT_A);
    expect(problems[0]).toContain(PRINT_B);
    expect(problems[0]).toContain('CN=Autori b');
  });

  it('para firmës së parë nuk ka me çfarë të krahasohet, ndaj kalon', () => {
    expect(checkAuthor(signature(AUTHOR_A, AUTHORITY), null)).toEqual([]);
  });

  it('një gjurmë e dëmtuar nuk e fik kontrollin', () => {
    for (const recorded of ['', '\n', PRINT_A.slice(1), `${PRINT_A}0`, 'më vonë']) {
      expect(checkAuthor(signature(AUTHOR_A, AUTHORITY), recorded).join()).toContain('nuk mban një gjurmë sha256');
    }
  });

  it('një firmë pa certifikatë, ose me një të palexueshme, refuzohet', () => {
    for (const xml of ['<Signature/>', signature('jo certifikatë'), signature()]) {
      expect(checkAuthor(xml, PRINT_A).join()).toContain('author-signature.xml');
      expect(checkAuthor(xml, null).join()).toContain('author-signature.xml');
    }
  });
});

describe('`npm run package:tv` si proces', () => {
  let dir;
  let fakeTizen;
  const wgt = () => join(dir, 'build/wgt-tv/ABSignage.wgt');
  const recorded = () => join(dir, 'config/author-certificate.sha256');
  const icon = () => join(dir, 'dist-tv/icon.png');

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sam001-autori-'));
    mkdirSync(join(dir, 'dist-tv'));
    mkdirSync(join(dir, 'config'));
    writeFileSync(join(dir, 'package.json'), '{"type":"module","version":"0.1.0"}');
    const config = readFileSync(join(root, 'config/config.xml'), 'utf8').replace(/\{\{VERSION\}\}/g, '0.1.0');
    writeFileSync(join(dir, 'dist-tv/config.xml'), config);
    writeFileSync(join(dir, 'dist-tv/index.html'), '<!DOCTYPE html><html><head><script src="./player.js" defer></script></head><body></body></html>');
    writeFileSync(join(dir, 'dist-tv/player.js'), 'var api = "https://prove.example/api/v1/";');
    writeFileSync(icon(), 'png');
    fakeTizen = join(dir, 'tizen');
    writeFileSync(fakeTizen, `#!/usr/bin/env node
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { makeZip } from ${JSON.stringify(new URL('./make-zip.mjs', import.meta.url).href)};
const args = process.argv.slice(2);
const stage = args[args.length - 1];
const files = readdirSync(stage).map((file) => [file, readFileSync(join(stage, file)), 8]);
files.push(['author-signature.xml', process.env.FIRMA, 8], ['signature1.xml', '<s/>', 0]);
writeFileSync(join(args[args.indexOf('-o') + 1], 'ABSignage.wgt'), makeZip(files));
`);
    chmodSync(fakeTizen, 0o755);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  beforeEach(() => rmSync(recorded(), { force: true }));

  const pack = (author) => {
    const result = spawnSync(process.execPath, [join(root, 'tools/package.mjs'), 'tv'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, TIZEN_CLI: fakeTizen, LG_DIR: join(root, '../Digital-Signage-LG'), FIRMA: signature(author, AUTHORITY), APP_VERSION: '0.1.0' },
    });
    return { status: result.status, output: result.stdout + result.stderr };
  };

  it('firma e parë kalon, dhe thotë saktësisht si shënohet autori', () => {
    const { status, output } = pack(AUTHOR_A);
    expect(output).toContain(`echo ${PRINT_A} > config/author-certificate.sha256`);
    expect(status).toBe(0);
    expect(existsSync(wgt())).toBe(true);
  });

  it('një paketë pa ikonën që përmend `config.xml` riemërtohet `.rejected` (SAM-021)', () => {
    rmSync(icon());
    const { status, output } = pack(AUTHOR_A);
    writeFileSync(icon(), 'png');
    expect(output).toContain('config.xml kërkon «./icon.png»');
    expect(status).toBe(1);
    expect(existsSync(wgt())).toBe(false);
  });

  it('pasi autori shënohet, i njëjti kalon dhe një tjetër riemërtohet `.rejected`', () => {
    writeFileSync(recorded(), `${PRINT_A}\n`);
    const same = pack(AUTHOR_A);
    expect(same.status).toBe(0);
    expect(same.output).not.toContain('echo ');

    const other = pack(AUTHOR_B);
    expect(other.status).toBe(1);
    expect(other.output).toContain(PRINT_B);
    expect(existsSync(wgt())).toBe(false);
    expect(existsSync(`${wgt()}.rejected`)).toBe(true);
  });
});
