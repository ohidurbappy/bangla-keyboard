// Shortcuts of the user's own, tried in the real web app with real keys:
//
//   node tests/browser/shortcuts.mjs [folder for pictures]
//
// Needs Edge or Chrome (set BROWSER to its path if it is elsewhere), and
// `cargo run -p xtask` before it, as for anything that the page loads.

import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(import.meta.url), '../../..');
const pictures = process.argv[2] && resolve(process.argv[2]);
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.png': 'image/png',
};

const ADDRESS = 'আমার ঠিকানা';
let failed = 0;

function check(what, got, want) {
  const same = JSON.stringify(got) === JSON.stringify(want);
  if (!same) failed++;
  console.log(`${same ? 'ok  ' : 'FAIL'} ${what}${same ? '' : `\n     got  ${JSON.stringify(got)}\n     want ${JSON.stringify(want)}`}`);
}

// ---- the repository as a website ----

const server = createServer((request, response) => {
  let path = normalize(join(root, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  if (path.startsWith(root) && existsSync(path) && statSync(path).isDirectory()) path = join(path, 'index.html');
  if (!path.startsWith(root) || !existsSync(path)) return response.writeHead(404).end();
  response.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Content-Length': statSync(path).size });
  createReadStream(path).pipe(response);
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const site = `http://127.0.0.1:${server.address().port}`;

// ---- the browser ----

const exe = [
  process.env.BROWSER,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(path => path && existsSync(path));
if (!exe) throw new Error('Set BROWSER to the path of Edge or Chrome');
const profile = mkdtempSync(join(tmpdir(), 'bangla-test-'));
const browser = spawn(exe, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
  '--window-size=1000,760', 'about:blank',
], { stdio: 'ignore' });

async function until(get, what = 'the browser') {
  for (let left = 150; ; left--) {
    try {
      const got = await get();
      if (got && (got.length === undefined || got.length)) return got;
    } catch (error) {
      if (!left) throw error;
    }
    if (!left) throw new Error(`Waited in vain for ${what}`);
    await new Promise(done => setTimeout(done, 100));
  }
}

let socket;
try {
  const port = await until(() => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  const pages = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(p => p.type === 'page'));
  socket = new WebSocket(pages[0].webSocketDebuggerUrl);
  await new Promise((done, fail) => Object.assign(socket, { onopen: done, onerror: fail }));
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const [done, fail] = waiting.get(id) ?? [];
    waiting.delete(id);
    if (error) fail?.(new Error(error.message));
    else done?.(result);
  };
  let last = 0;
  const send = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++last, [done, fail]);
    socket.send(JSON.stringify({ id: last, method, params }));
  });

  /** The value of an expression in the page. */
  async function page(expression) {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(`${expression}: ${exceptionDetails.exception?.description ?? exceptionDetails.text}`);
    return result.value;
  }

  const KEYS = { ' ': ['Space', 32], '\n': ['Enter', 13], '\t': ['Tab', 9], '~': ['Escape', 27], '<': ['Backspace', 8] };

  /** Press keys one by one: letters, and space, Enter, Tab, `~` for Esc and `<` for Backspace. */
  async function type(keys) {
    for (const c of keys) {
      const [code, vk] = KEYS[c] ?? [/[a-z]/i.test(c) ? `Key${c.toUpperCase()}` : '', c.toUpperCase().charCodeAt(0)];
      const key = KEYS[c] && c !== ' ' ? code : c;
      const text = c === '\n' ? '\r' : KEYS[c] && c !== ' ' ? undefined : c;
      const event = { key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
      await send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', text, ...event });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
    }
    await page('new Promise(done => requestAnimationFrame(() => setTimeout(done, 30)))');
  }

  async function picture(name) {
    if (!pictures) return;
    mkdirSync(pictures, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(pictures, `${name}.png`), Buffer.from(data, 'base64'));
  }

  async function open(path) {
    await send('Page.navigate', { url: site + path });
    await until(() => page('document.readyState === "complete"'), 'the page');
  }

  const ready = () => until(() => page(`!document.getElementById('app').classList.contains('busy') && document.getElementById('status').textContent === ''`), 'the dictionary');
  const click = id => page(`document.getElementById('${id}').click()`);
  const options = `[...document.querySelectorAll('#candidates .option')].map(o => [o.querySelector('.word').textContent, o.classList.contains('shortcut')])`;
  const rows = `[...document.querySelectorAll('#shortcut-list li')].map(li => [li.querySelector('code').textContent, li.querySelector('span').textContent])`;
  const fields = `[document.getElementById('shortcut-letters').value, document.getElementById('shortcut-text').value]`;
  const stored = `localStorage.getItem('bangla-keyboard.shortcuts')`;
  const text = `document.getElementById('area').value`;

  await send('Page.enable');
  // Light whatever this computer prefers: the dark pictures come from the setting further down.
  await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });

  // ---- the dialog ----

  await open('/index.html');
  await ready();
  await click('settings-open');
  await click('shortcuts-open');
  check('the dialog opens over the settings, empty', await page(`[document.getElementById('shortcuts').open, document.getElementById('shortcuts-empty').hidden, ${rows}]`), [true, false, []]);

  await page(`document.getElementById('shortcut-letters').focus()`);
  await type('ad1\n');
  check('letters only', await page(`[document.getElementById('shortcut-problem').hidden, ${rows}]`), [false, []]);
  await type('<dr\tamar thikana');
  check('Bangla typing works in the field for the text', await page(`document.getElementById('shortcut-text').value`), 'আমার thikana');
  await picture('1-dialog-typing');
  await type('\n');
  check('Enter writes the word and adds the shortcut', await page(rows), [['addr', ADDRESS]]);
  check('it is kept', await page(stored), `addr\t${ADDRESS}\n`);
  check('the fields are empty again, and the problem is gone', await page(`[...${fields}, document.getElementById('shortcut-problem').hidden, document.activeElement.id]`), ['', '', true, 'shortcut-letters']);

  await type('Bd\tBangladesh~\n'); // Esc keeps the letters
  check('Esc is for the word, not for the dialog', await page(`document.getElementById('shortcuts').open`), true);
  await type('bd\tbangladesh \n');
  check('capitals count, and the list is in order', await page(rows), [['Bd', 'Bangladesh'], ['addr', ADDRESS], ['bd', 'বাংলাদেশ']]);
  await picture('2-dialog-list');

  await page(`document.querySelector('[data-letters="Bd"]').click()`);
  check('a row goes into the fields', await page(`[...${fields}, document.getElementById('shortcut-save').textContent, document.activeElement.id]`), ['Bd', 'Bangladesh', 'Change', 'shortcut-text']);
  await type(' ok~\n');
  check('and can be changed', (await page(rows))[0], ['Bd', 'Bangladesh ok']);

  await page(`document.querySelector('[data-remove="Bd"]').click()`);
  check('a removed one is gone, and in the fields to be added again', await page(`[${rows}.length, ...${fields}, document.getElementById('shortcut-save').textContent]`), [2, 'Bd', 'Bangladesh ok', 'Add']);
  check('storage follows', await page(stored), `addr\t${ADDRESS}\nbd\tবাংলাদেশ\n`);

  // ---- typing ----

  await page(`document.getElementById('shortcuts').close(); document.getElementById('settings').close(); document.getElementById('area').focus()`);
  await type('amar addr');
  const list = await page(options);
  check('the text is first in the list, and marked', list[0], [ADDRESS, true]);
  check('the words follow, unmarked', [list.length, list.slice(1).some(([, own]) => own)], [7, false]);
  check('the mark has a name', await page(`document.querySelector('#candidates .option').title`), 'Your shortcut');
  await picture('3-list');
  await type(' ');
  check('Space writes it', await page(text), `আমার ${ADDRESS} `);
  await type('<');
  check('Backspace brings the letters back', await page(`[${text}, ${options}[0][0]]`), ['আমার addr', ADDRESS]);
  await type('2');
  check('the second entry is the word', (await page(text)).startsWith('আমার ') && !(await page(text)).includes(ADDRESS), true);
  await type(' ad');
  const begun = await page(options);
  check('a shortcut that is only begun is offered, but not first', [begun[0][1], begun.some(([word, own]) => own && word === ADDRESS)], [false, true]);
  await type('~ bd. Bd ');
  check('the other one, and no shortcut for other capitals', (await page(text)).includes(' ad বাংলাদেশ। ') && !(await page(text)).endsWith('Bangladesh ok '), true);
  await new Promise(done => setTimeout(done, 1300)); // what was learned is saved a second later
  check('something was learned', (await page(`localStorage.getItem('bangla-keyboard.learned') ?? ''`)).includes('\tw\t'), true);
  // The second entry was a word of the engine, chosen for "addr": that is a habit like any other.
  check('a shortcut teaches no spelling, and a text of several words nothing', await page(`['ঠিকানা', 'p\\tbd\\t'].some(part => localStorage.getItem('bangla-keyboard.learned').includes(part))`), false);

  // ---- a long text, in the dark ----

  const long = 'বাড়ি ১২, রোড ৫, ধানমন্ডি আবাসিক এলাকা, ঢাকা ১২০৯, বাংলাদেশ। ফোন ০১৭০০০০০০০০, সকাল ৯টা থেকে বিকেল ৫টা';
  await page(`localStorage.setItem('bangla-keyboard.shortcuts', ${JSON.stringify(`addr\t${ADDRESS}\nbd\tবাংলাদেশ\nlong\t${long}\n`)});
    localStorage.setItem('bangla-keyboard.settings', JSON.stringify({ theme: 'dark' }))`);
  await open('/index.html');
  await ready();
  await page(`document.getElementById('area').focus(); document.getElementById('area').setSelectionRange(1e6, 1e6)`);
  await type('\nlong');
  const wide = await page(`(() => { const box = document.getElementById('picker').getBoundingClientRect(); const word = document.querySelector('#candidates .word');
    return [box.right <= innerWidth, box.width <= 420, word.scrollWidth > word.clientWidth, word.textContent]; })()`);
  check('after a reload a long text is there, cut short inside the list', wide, [true, true, true, long]);
  await picture('4-long-dark');
  await type(' ');
  check('and written whole', (await page(text)).endsWith(`\n${long} `), true);
  await click('settings-open');
  await click('shortcuts-open');
  check('the list of the dialog cuts it short too', await page(`(() => { const row = document.querySelector('[data-letters="long"] span'); return row.scrollWidth > row.clientWidth; })()`), true);
  await picture('5-dialog-dark');

  // ---- a narrow screen ----

  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 700, deviceScaleFactor: 1, mobile: false });
  await page('new Promise(done => requestAnimationFrame(() => setTimeout(done, 50)))');
  check('the dialog fits a phone', await page(`(() => { const d = document.getElementById('shortcuts'); return d.scrollWidth <= d.clientWidth && [...d.querySelectorAll('input, button')].every(e => e.getBoundingClientRect().right <= innerWidth); })()`), true);
  await picture('6-dialog-narrow');
  await page(`document.getElementById('shortcuts').close(); document.getElementById('settings').close(); document.getElementById('area').focus()`);
  await type('long');
  check('the strip of a phone keeps the other words in reach', await page(`document.querySelector('#candidates .word').getBoundingClientRect().width <= innerWidth * 0.61`), true);
  await picture('7-strip-narrow');
  await type('~');
  await send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 760, deviceScaleFactor: 1, mobile: false });

  // ---- backup ----

  const backup = join(profile, 'backup.json');
  const restore = async content => {
    writeFileSync(backup, JSON.stringify(content));
    const { root: { nodeId } } = await send('DOM.getDocument');
    const { nodeId: input } = await send('DOM.querySelector', { nodeId, selector: '#import-file' });
    await send('DOM.setFileInputFiles', { files: [backup], nodeId: input });
    await until(() => page(`document.querySelector('.toast') !== null`), 'the restore');
    await page(`document.querySelector('.toast').remove()`);
  };
  await restore({ app: 'bangla-keyboard', version: 1, drafts: [], learned: '', shortcuts: 'addr\tother\nzz\tজেড\nnot one\n' });
  check('a backup adds its shortcuts and changes none', await page(stored), `addr\t${ADDRESS}\nbd\tবাংলাদেশ\nlong\t${long}\nzz\tজেড\n`);
  await restore({ app: 'bangla-keyboard', version: 1, drafts: [], learned: '' });
  check('an older backup has none, and takes none away', (await page(stored)).split('\n').length, 5);
  await page(`document.getElementById('area').focus()`);
  await type(' zz'); // the letters that Esc kept are still before the caret
  check('what was restored works at once', (await page(options))[0], ['জেড', true]);
  await type('~');
  await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: profile });
  await click('settings-open');
  await click('export');
  const saved = await until(() => readdirSync(profile).filter(name => /^bangla-keyboard-.*\.json$/.test(name)), 'the backup');
  check('a backup has the shortcuts', JSON.parse(readFileSync(join(profile, saved[0]), 'utf8')).shortcuts, await page(stored));
  await page(`document.getElementById('settings').close()`);

  // ---- another tab ----

  const { targetId } = await send('Target.createTarget', { url: `${site}/web/tools.html` });
  const other = new WebSocket((await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter(p => p.id === targetId)))[0].webSocketDebuggerUrl);
  await new Promise((done, fail) => Object.assign(other, { onopen: done, onerror: fail }));
  const inOther = expression => new Promise(done => {
    other.onmessage = ({ data }) => done(JSON.parse(data).result?.result?.value);
    other.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, returnByValue: true } }));
  });
  await until(() => inOther(`location.origin === '${site}' && document.readyState === 'complete'`), 'the other tab');
  await inOther(`localStorage.setItem('bangla-keyboard.shortcuts', 'tab\\tঅন্য ট্যাব\\n')`);
  other.close();
  await send('Target.closeTarget', { targetId });
  await page(`document.getElementById('area').focus()`);
  await type(' tab');
  check('a change in another tab is followed', (await page(options))[0], ['অন্য ট্যাব', true]);
  await type('~ zz');
  check('and what it removed is gone', (await page(options)).some(([, own]) => own), false);

  // ---- a field of another website ----

  await open('/examples/web/');
  // The page has attached it already, so this is the same field.
  await page(`import('${site}/web/attach.js').then(async ({ attach }) => {
    const area = document.getElementById('message');
    const field = attach(area);
    await field.ready;
    field.engine.setShortcuts('sig\\tRahim <rahim@example.com>\\n');
    area.value = '';
    area.focus();
  })`);
  await type('sig');
  const host = `document.querySelector('bangla-typing').shadowRoot`;
  check('attach() shows the shortcut of its engine', await page(`(() => { const o = ${host}.querySelector('.option'); return [o.querySelector('.word').textContent, o.classList.contains('shortcut'), o.title, o.querySelector('use').getAttribute('href'), ${host}.querySelector('#i-shortcut') !== null]; })()`),
    ['Rahim <rahim@example.com>', true, 'Your shortcut', '#i-shortcut', true]);
  await picture('8-attach');
  await type(' ');
  check('and writes it', await page(`document.getElementById('message').value`), 'Rahim <rahim@example.com> ');

  await Promise.race([send('Browser.close').catch(() => {}), new Promise(done => setTimeout(done, 1000))]);
} finally {
  socket?.close();
  browser.kill();
  server.close();
  server.closeAllConnections();
  rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
