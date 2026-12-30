// Drives the Edge or Chrome that is installed, unseen, with real key presses,
// and serves this repository to it. For the tests beside this file.

import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const TYPES = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json',
  '.mjs': 'text/javascript', '.png': 'image/png', '.svg': 'image/svg+xml', '.wasm': 'application/wasm',
};

/** Serves the repository, to any page: tests put the engine into pages of other sites. */
export async function serve() {
  const server = createServer((request, response) => {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Private-Network': 'true',
      'Cache-Control': 'no-store',
    };
    if (request.method === 'OPTIONS') return response.writeHead(204, headers).end();
    try {
      if (!path.startsWith(ROOT) || path.includes(`${sep}.`)) throw new Error('outside');
      const body = readFileSync(existsSync(path) && !extname(path) ? join(path, 'index.html') : path);
      response.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
    } catch {
      response.writeHead(404, headers).end();
    }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() };
}

const KEYS = {
  Enter: { code: 'Enter', vk: 13, text: '\r' },
  Tab: { code: 'Tab', vk: 9 },
  Backspace: { code: 'Backspace', vk: 8 },
  Delete: { code: 'Delete', vk: 46 },
  Escape: { code: 'Escape', vk: 27 },
  ArrowLeft: { code: 'ArrowLeft', vk: 37 },
  ArrowUp: { code: 'ArrowUp', vk: 38 },
  ArrowRight: { code: 'ArrowRight', vk: 39 },
  ArrowDown: { code: 'ArrowDown', vk: 40 },
  Home: { code: 'Home', vk: 36 },
  End: { code: 'End', vk: 35 },
  ' ': { code: 'Space', vk: 32, text: ' ' },
  '.': { code: 'Period', vk: 190, text: '.' },
  ',': { code: 'Comma', vk: 188, text: ',' },
  '?': { code: 'Slash', vk: 191, text: '?', shift: true },
  '!': { code: 'Digit1', vk: 49, text: '!', shift: true },
  '$': { code: 'Digit4', vk: 52, text: '$', shift: true },
  '^': { code: 'Digit6', vk: 54, text: '^', shift: true },
};

function keyOf(key) {
  if (KEYS[key]) return { key, ...KEYS[key] };
  if (/^[a-z]$/i.test(key)) {
    return { key, code: `Key${key.toUpperCase()}`, vk: key.toUpperCase().charCodeAt(0), text: key, shift: key !== key.toLowerCase() };
  }
  if (/^[0-9]$/.test(key)) return { key, code: `Digit${key}`, vk: key.charCodeAt(0), text: key };
  throw new Error(`no such key: ${key}`);
}

/**
 * Calls `use` with a page of a browser that is closed again afterwards.
 * @param {(page: Page, browser: {open(url: string): Promise<Page>, targets(): Promise<object[]>}) => Promise<void>} use
 *   `open` gives a page in another tab, and `targets` all there is in the browser
 * @param {{args?: string[], width?: number, height?: number}} [options]
 */
export async function withBrowser(use, { args = [], width = 1000, height = 700 } = {}) {
  const path = [
    process.env.BROWSER,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].find(path => path && existsSync(path));
  if (!path) throw new Error('Set BROWSER to the path of Edge or Chrome');
  const profile = mkdtempSync(join(tmpdir(), 'bangla-test-'));
  const browser = spawn(path, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0',
    `--user-data-dir=${profile}`, `--window-size=${width},${height}`, ...args, 'about:blank',
  ], { stdio: 'ignore' });
  const sockets = [];
  try {
    const port = await until(() => readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]);
    const targets = async () => (await fetch(`http://127.0.0.1:${port}/json`)).json();
    const pageOf = async target => {
      const socket = new WebSocket(target.webSocketDebuggerUrl);
      sockets.push(socket);
      await new Promise((done, failed) => Object.assign(socket, { onopen: done, onerror: failed }));
      const page = new Page(socket);
      await page.send('Page.enable');
      await page.send('Runtime.enable');
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      // A page without a window never has the focus by itself.
      await page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      return page;
    };
    const open = async url => {
      const page = await pageOf(await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json());
      await page.goto(url);
      return page;
    };
    const page = await pageOf((await until(async () => (await targets()).filter(p => p.type === 'page' && p.url === 'about:blank')))[0]);
    await use(page, { open, targets });
    await Promise.race([page.send('Browser.close').catch(() => {}), new Promise(done => setTimeout(done, 1000))]);
  } finally {
    for (const socket of sockets) socket.close();
    browser.kill();
    rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

export class Page {
  #socket;
  #waiting = new Map();
  #last = 0;
  #listeners = new Map();
  /** What the page wrote to its console, and its errors. */
  log = [];

  constructor(socket) {
    this.#socket = socket;
    socket.onmessage = ({ data }) => {
      const { id, result, error, method, params } = JSON.parse(data);
      if (method) {
        if (method === 'Runtime.consoleAPICalled') this.log.push(params.args.map(a => a.value ?? a.description).join(' '));
        if (method === 'Runtime.exceptionThrown') this.log.push(`! ${params.exceptionDetails.exception?.description ?? params.exceptionDetails.text}`);
        for (const listener of this.#listeners.get(method) ?? []) listener(params);
        return;
      }
      const [done, failed] = this.#waiting.get(id) ?? [];
      this.#waiting.delete(id);
      if (error) failed?.(new Error(error.message)); else done?.(result);
    };
  }

  send(method, params = {}) {
    return new Promise((done, failed) => {
      this.#waiting.set(++this.#last, [done, failed]);
      this.#socket.send(JSON.stringify({ id: this.#last, method, params }));
    });
  }

  once(method) {
    return new Promise(done => {
      const listener = params => {
        this.#listeners.set(method, this.#listeners.get(method).filter(l => l !== listener));
        done(params);
      };
      this.#listeners.set(method, [...this.#listeners.get(method) ?? [], listener]);
    });
  }

  async goto(url) {
    const loaded = this.once('Page.loadEventFired');
    const { errorText } = await this.send('Page.navigate', { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
    await loaded;
  }

  /** The value of an expression in the page; a promise is waited for. */
  async eval(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  /** Wait until an expression is true in the page. */
  async until(expression, ms = 15000) {
    const start = Date.now();
    while (!(await this.eval(expression))) {
      if (Date.now() - start > ms) throw new Error(`waited in vain for ${expression}`);
      await new Promise(done => setTimeout(done, 30));
    }
  }

  /** Press a key the way a keyboard does: a character, or a key by name. `commands` are what it means to an editor. */
  async press(key, { ctrl = false, shift = false, commands } = {}) {
    const k = keyOf(key);
    const modifiers = (ctrl ? 2 : 0) | (shift || k.shift ? 8 : 0);
    const event = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk, modifiers };
    const text = ctrl ? undefined : k.text;
    // A browser without a window does not know what Ctrl+Z is for unless told.
    await this.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', ...event, text, unmodifiedText: text, commands });
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  async type(text) {
    for (const c of text) await this.press(c);
  }

  async click(x, y) {
    const at = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
  }

  /** A picture of the page as a PNG. */
  async picture() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
}

async function until(get) {
  for (let left = 100; ; left--) {
    try {
      const got = await get();
      if (got?.length) return got;
    } catch (error) {
      if (!left) throw error;
    }
    if (!left) throw new Error('The browser did not start');
    await new Promise(done => setTimeout(done, 100));
  }
}
