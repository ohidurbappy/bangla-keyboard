// The browser extension, loaded into a real browser from dist/extension:
//
//   node --test "tests/browser/*.test.mjs"
//
// It is built first, from the files as they are now.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { ROOT, serve, withBrowser } from './browser.mjs';

const extension = join(ROOT, 'dist/extension');
const SITE = 'tests/browser/pages/site.html';
const sleep = ms => new Promise(done => setTimeout(done, ms));

let page;
let own;
/** Where the extension's own pages are. */
let home;
let server;
let done;
let closed;

before(async () => {
  execFileSync(process.execPath, [join(ROOT, 'packaging/extension/build.mjs')]);
  server = await serve();
  await new Promise((started, failed) => {
    closed = withBrowser(async (first, browser) => {
      page = first;
      // The page that opens after the installation tells where the extension lives.
      let welcome;
      for (let left = 100; !welcome && left; left--) {
        welcome = (await browser.targets()).find(target => target.url.endsWith('/welcome.html'));
        if (!welcome) await sleep(100);
      }
      assert.ok(welcome, 'the first page did not open');
      // A page of the extension itself, to change the settings from as the popup does.
      home = welcome.url.replace('welcome.html', '');
      own = await browser.open(`${home}popup.html`);
      started();
      return new Promise(finish => { done = finish; });
    }, { args: [`--load-extension=${extension}`, `--disable-extensions-except=${extension}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'] }).catch(failed);
  });
});

beforeEach(async () => {
  await own.eval(`chrome.storage.local.clear()`);
  await page.goto(`${server.url}${SITE}`);
});

afterEach(() => {
  const errors = [...page.log.splice(0), ...own.log.splice(0)].filter(line => line.startsWith('!'));
  assert.deepEqual(errors, [], 'a page had errors');
});

after(async () => {
  done?.();
  await closed;
  server?.close();
});

const set = settings => own.eval(`chrome.storage.local.set(${JSON.stringify(settings)})`);
const stored = key => own.eval(`chrome.storage.local.get(${JSON.stringify(key)}).then(all => all[${JSON.stringify(key)}])`);
const text = id => page.eval(`(e => (e.setSelectionRange ? e.value : e.innerText).replaceAll('\\u00a0', ' ').trim())(document.getElementById('${id}'))`);

/** Type into a field, once the extension has woken up for it. */
async function type(id, keys) {
  await page.eval(`document.getElementById('${id}').focus()`);
  await sleep(400);
  await page.type(keys);
  await sleep(100);
  return text(id);
}

test('Bangla in the fields of a page', async () => {
  assert.equal(await type('area', 'ami tomake bhalobashi. '), 'আমি তোমাকে ভালোবাসি।');
  assert.equal(await type('search', 'bangla gan '), 'বাংলা গান');
  assert.equal(await type('rich', 'tumi kemon acho? '), 'তুমি কেমন আছো?');
});

test('fields that are not for words are left alone', async () => {
  assert.equal(await type('mail', 'ami '), 'ami');
  assert.equal(await type('password', 'ami '), 'ami');
  // This one says that the page has Bangla typing of its own.
  assert.equal(await type('own', 'ami '), 'ami');
});

test('a frame inside the page', async () => {
  const inner = expression => page.eval(`(document => ${expression})(document.getElementById('frame').contentDocument)`);
  await inner(`document.getElementById('inner').focus()`);
  await sleep(400);
  await page.type('ami bhalo');
  await sleep(100);
  // The list is in a closed shadow tree, so all that shows here is that the frame has one of its own.
  assert.ok(await inner(`document.querySelector('bangla-typing') !== null`), 'the frame has no list');
  await page.type(' ');
  assert.equal((await inner(`document.getElementById('inner').innerText`)).replaceAll('\u00a0', ' ').trim(), 'আমি ভালো');
});

test('English when it is switched off, and Bangla again', async () => {
  assert.equal(await type('area', 'ami '), 'আমি');
  await set({ bangla: false });
  await sleep(200);
  assert.equal(await page.eval(`document.querySelector('bangla-language')?.isConnected ?? false`), true, 'the language is not shown');
  await page.type('ami ');
  assert.equal(await text('area'), 'আমি ami');
  await set({ bangla: true });
  await sleep(200);
  await page.type('ami ');
  assert.equal(await text('area'), 'আমি ami আমি');
});

test('a website that is switched off', async () => {
  await set({ off: ['127.0.0.1'] });
  assert.equal(await type('area', 'ami '), 'ami');
  await set({ off: ['example.org'] });
  await sleep(200);
  await page.type('ami ');
  assert.equal(await text('area'), 'ami আমি');
});

test('text shortcuts', async () => {
  await set({ shortcuts: 'addr\tবাড়ি ১২, রোড ৫\n' });
  assert.equal(await type('area', 'amar addr '), 'আমার বাড়ি ১২, রোড ৫');
  assert.equal(await type('rich', 'addr '), 'বাড়ি ১২, রোড ৫');
  // One that is made while the page is open.
  await set({ shortcuts: 'addr\tবাড়ি ১২, রোড ৫\nsig\tRahim <rahim@example.com>\n' });
  await sleep(200);
  await page.type('sig ');
  assert.equal(await text('rich'), 'বাড়ি ১২, রোড ৫ Rahim <rahim@example.com>');
});

test('what was learned is kept, and forgotten when asked', async () => {
  await type('area', 'bhalo');
  await page.press('2');
  await page.press(' ');
  await sleep(1800);
  const learned = await stored('learned');
  assert.match(learned, /\tw\t/);
  // A page that is opened later knows it.
  await page.goto(`${server.url}${SITE}`);
  assert.equal(await type('area', 'bhalo ami '), 'ভল আমি');
  await set({ learned: '' });
  await sleep(200);
  await page.type('bhalo ');
  assert.equal(await text('area'), 'ভল আমি ভালো');
});

test('the first page: typing, and a shortcut made there', async () => {
  await own.goto(`${home}welcome.html`);
  await own.until(`document.getElementById('shortcut-list') !== null && document.querySelector('h1 span').textContent !== ''`);
  await sleep(300);
  await own.type('ami ');
  await sleep(300);
  await own.type('tomake ');
  assert.match(await own.eval(`document.getElementById('try').value`), /তোমাকে $/);
  await own.eval(`document.querySelector('[name=letters]').focus()`);
  await own.type('addr');
  await own.press('Tab');
  await sleep(300);
  await own.type('amar bari');
  await own.press('Enter');
  await sleep(300);
  // ড় can be written as one character or as two.
  assert.equal((await stored('shortcuts')).normalize(), 'addr\tআমার বাড়ি\n'.normalize());
  const shown = await own.eval(`document.querySelector('#shortcut-list code').textContent + '=' + document.querySelector('#shortcut-list span').textContent`);
  assert.equal(shown.normalize(), 'addr=আমার বাড়ি'.normalize());
  await own.eval(`document.querySelector('#shortcut-list button').click()`);
  await sleep(200);
  assert.equal(await stored('shortcuts'), '');
});

test('the popup: switches that are stored', async () => {
  await own.goto(`${home}popup.html`);
  await own.until(`document.getElementById('shortcut').textContent !== ''`);
  assert.equal(await own.eval(`document.querySelector('[name=bangla]').checked`), true);
  await own.eval(`document.querySelector('[name=bangla]').click()`);
  await sleep(200);
  assert.equal(await stored('bangla'), false);
  await own.eval(`document.querySelector('[name=predictions]').click()`);
  await sleep(200);
  assert.equal(await stored('predictions'), false);
});
