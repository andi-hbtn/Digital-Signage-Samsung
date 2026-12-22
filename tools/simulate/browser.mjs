/** Chromium pa kokë, i drejtuar me DevTools mbi `WebSocket`-in e Node-it: pa asnjë paketë të re. */
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** `CHROME`, ose Chromium-i që Playwright-i ka instaluar, ose ai i sistemit. */
export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  const installed = existsSync(cache)
    ? readdirSync(cache).filter((name) => /^chromium-\d+$/.test(name)).sort().reverse().flatMap((name) =>
        ['chrome-linux64', 'chrome-linux'].map((folder) => join(cache, name, folder, 'chrome')))
    : [];
  return [...installed, '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((path) => existsSync(path));
}

const FLAGS = [
  '--headless=new', '--remote-debugging-port=0', '--no-first-run', '--window-size=1920,1080', '--hide-scrollbars',
  '--autoplay-policy=no-user-gesture-required',
  // App-i hapet nga paketa, jo nga një server, dhe `<access origin="*">` e lejon të lexojë çdo adresë.
  '--disable-web-security', '--allow-file-access-from-files',
  // Faqja e simulatorit nuk fle kur dritarja s'ka fokus; gjumin e vë prova e kthimit vetë.
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
];

/**
 * Hap `page` me `script` të ekzekutuar para çdo skripti të saj. `profile` mban `localStorage`-in mes nisjeve.
 * `size`: ekrani që i jepet faqes; pa të vlen dritarja.
 */
export async function openPage({ chrome, page, script, profile, log, size }) {
  rmSync(join(profile, 'DevToolsActivePort'), { force: true });
  // Pas një vrasjeje Chromium-i rihap skedat e vjetra. Pa `tizen`-in e injektuar, ato do çiftoheshin si një
  // pajisje e dytë.
  rmSync(join(profile, 'Default', 'Sessions'), { recursive: true, force: true });
  const child = spawn(chrome, [...FLAGS, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  const exited = new Promise((done) => child.once('exit', done));
  const portFile = join(profile, 'DevToolsActivePort');
  for (let wait = 0; wait < 100 && !existsSync(portFile); wait += 1) await new Promise((done) => setTimeout(done, 50));
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((target) => target.type === 'page');
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done, failed) => {
    socket.onopen = done;
    socket.onerror = failed;
  });
  const waiting = new Map();
  const listeners = new Map();
  let next = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.method) listeners.get(message.method)?.(message.params);
    if (message.method === 'Runtime.consoleAPICalled') log(message.params.args.map((arg) => arg.value ?? arg.description).join(' '));
    if (message.method === 'Runtime.exceptionThrown') log(`GABIM NË FAQE: ${message.params.exceptionDetails.exception?.description}`);
    const call = waiting.get(message.id);
    waiting.delete(message.id);
    if (message.error) call?.failed(new Error(message.error.message));
    else call?.done(message.result);
  };
  socket.onclose = () => waiting.forEach((call) => call.failed(new Error('shfletuesi u mbyll')));
  const send = (method, params = {}) =>
    new Promise((done, failed) => {
      next += 1;
      waiting.set(next, { done, failed });
      socket.send(JSON.stringify({ id: next, method, params }));
    });
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  if (size) await send('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: script });
  await send('Page.navigate', { url: `file://${page}` });
  return {
    send,
    evaluate,
    tab: tab.id,
    /** Procesi i shfletuesit: proceset që vizatojnë faqen janë pasardhësit e tij. */
    pid: child.pid,
    /** Një ngjarje e DevTools-it, p.sh. copat e një fotografie të kujtesës. `null` e heq dëgjuesin. */
    on: (method, handler) => (handler ? listeners.set(method, handler) : listeners.delete(method)),
    /** Rryma ikën: asnjë `unload`, asnjë shkrim i fundit. */
    kill: () => {
      child.kill('SIGKILL');
      return exited;
    },
  };
}
