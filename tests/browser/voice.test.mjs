// Voice typing from the microphone to the marks in the text, in a real browser
// whose microphone is a recording:
//
//   node --test "tests/browser/*.test.mjs"

import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { after, afterEach, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { serve, withBrowser } from './browser.mjs';

const RECORDING = fileURLToPath(new URL('./audio/bangla.wav', import.meta.url));
const FAKE = ['--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${RECORDING}%noloop`];
/** Set PICTURES to a folder to see what it looks like. */
const { PICTURES } = process.env;

let page;
let server;
let done;
let closed;

before(async () => {
  server = await serve();
  await new Promise((started, failed) => {
    closed = withBrowser(p => {
      page = p;
      started();
      return new Promise(finish => { done = finish; });
    }, { args: FAKE }).catch(failed);
  });
});

afterEach(() => {
  const errors = page.log.splice(0).filter(line => line.startsWith('!'));
  assert.deepEqual(errors, [], 'the page had errors');
});

after(async () => {
  done?.();
  await closed;
  server?.close();
});

const state = () => page.eval(`document.getElementById('voice').dataset.state`);
const becomes = (wanted, ms) => page.until(`document.getElementById('voice').dataset.state === '${wanted}'`, ms);
const text = () => page.eval(`document.getElementById('area').value`);
const marked = () => page.eval(`document.getElementById('spoken').hidden ? null : document.querySelector('#spoken mark').textContent`);
const says = () => page.eval(`document.getElementById('voice-text').textContent`);
const permit = setting => page.send('Browser.setPermission', { permission: { name: 'microphone' }, setting, origin: new URL(server.url).origin });

async function press(id) {
  const [x, y] = await page.eval(`(() => {
    const box = document.getElementById('${id}').getBoundingClientRect();
    return [box.x + box.width / 2, box.y + box.height / 2];
  })()`);
  await page.click(x, y);
}

async function picture(name) {
  if (PICTURES) writeFileSync(`${PICTURES}/${name}.png`, await page.picture());
}

// The name at the start, Aerosmith, comes out in several spellings, whatever is done with the sound.
const SENTENCE = /^অ্যারো\S*( স্মিথ)? তাদের সফরের অবশিষ্ট কনসার্টগুলো বাতিল করেছেন।$/;

describe('voice typing', () => {
  test('asks before it downloads, and keeps what it got', async () => {
    await permit('granted');
    await page.goto(`${server.url}index.html`);
    await page.eval(`localStorage.setItem('bangla-keyboard.settings', '{"lang":"en"}')`);
    await page.goto(`${server.url}index.html`);
    await page.until(`!document.getElementById('app').classList.contains('busy')`);
    await press('mic');
    await becomes('offer');
    assert.match(await says(), /39 MB/);
    assert.equal(await page.eval(`caches.has('bangla-voice')`) && await page.eval(`caches.open('bangla-voice').then(c => c.keys()).then(k => k.length)`), 0);
    await picture('offer');

    await page.send('Network.enable');
    await page.send('Network.setBlockedURLs', { urls: ['*bn.tzf.gz'] });
    await press('voice-go');
    await page.until(`document.getElementById('voice-text').classList.contains('problem')`);
    assert.equal(await state(), 'offer');
    assert.match(await says(), /download did not work/);
    await page.send('Network.setBlockedURLs', { urls: [] });

    await press('voice-go');
    await becomes('ready');
    assert.equal(await page.eval(`caches.open('bangla-voice').then(c => c.keys()).then(k => k.length)`), 3);
  });

  test('a recording is written at the caret', async () => {
    await page.type('ami. ');
    await page.press('ArrowLeft');
    await page.press('Enter');
    await page.press('Enter');
    await page.press('ArrowLeft');
    assert.equal(await text(), 'আমি।\n\n ');
    await press('voice-go');
    await becomes('listening');
    await page.until(`document.getElementById('voice-live').textContent.includes('সফরের')`);
    await picture('listening');
    assert.equal(await text(), 'আমি।\n\n ', 'nothing is written before the end');
    await new Promise(wait => setTimeout(wait, 4500));
    await press('mic');
    await becomes('playing');
    const lines = (await text()).split('\n');
    assert.deepEqual([lines[0], lines[2]], ['আমি।', ' ']);
    assert.match(lines[1], SENTENCE);
    assert.ok(!/\u09bc/.test(lines[1]), 'letters in one piece');
  });

  test('playing marks the word being said', async () => {
    const words = (await text()).split('\n')[1].split(' ');
    await press('voice-play');
    const seen = [];
    let shot = false;
    for (const start = Date.now(); Date.now() - start < 12000;) {
      const word = await marked();
      if (word && word !== seen.at(-1)) seen.push(word);
      if (!shot && seen.length === 4) shot = !(await picture('playing'));
      if (seen.length && !word) break;
      await new Promise(wait => setTimeout(wait, 20));
    }
    assert.deepEqual(seen, words);
    assert.equal(await state(), 'playing', 'it can be played again');
  });

  test('a click on a word goes there, and a correction keeps the marks', async () => {
    const before = await text();
    const at = before.indexOf('অবশিষ্ট');
    const click = async position => {
      const [x, y] = await page.eval(`import('/web/caret.js').then(({ CaretMirror }) => {
        const copy = document.getElementById('mirror').cloneNode();
        document.getElementById('editor').prepend(copy);
        const box = new CaretMirror(copy).measure(document.getElementById('area'), ${position}, ${position} + 7);
        copy.remove();
        return [box.x + box.width / 2, box.y + box.height / 2];
      })`);
      await page.click(x, y);
    };
    await click(at);
    assert.equal(await marked(), 'অবশিষ্ট');
    assert.ok(await page.eval(`document.getElementById('voice-seek').value > 1`));

    await page.eval(`document.getElementById('area').setSelectionRange(${at}, ${at} + 7)`);
    await page.send('Input.insertText', { text: 'বাকি সব' });
    assert.equal(await marked(), 'বাকি সব');
    await click(before.indexOf('বাতিল'));
    assert.equal(await marked(), 'বাতিল');
    await page.press('z', { ctrl: true, commands: ['undo'] });
    assert.equal(await text(), before);
    assert.equal(await marked(), 'বাতিল');
  });

  test('one undo takes all of it back, and another draft closes the player', async () => {
    await page.press('z', { ctrl: true, commands: ['undo'] });
    assert.equal(await text(), 'আমি।\n\n ');
    assert.equal(await marked(), null);
    await press('new');
    assert.equal(await state(), 'closed');
  });

  test('without a download the second time, from the first word', async () => {
    await page.goto(`${server.url}index.html`);
    await page.eval(`window.fetched = []; const get = fetch; window.fetch = (...a) => { fetched.push(String(a[0])); return get(...a); }`);
    await press('new');
    await press('mic');
    await becomes('listening');
    await page.until(`document.getElementById('voice-live').textContent.includes('বাতিল')`);
    assert.deepEqual(await page.eval(`fetched.filter(url => url.includes('voice'))`), []);
    await new Promise(wait => setTimeout(wait, 1500));
    // The page goes before Stop was pressed: what was heard must not be lost.
    await page.goto(`${server.url}index.html`);
    assert.match(await text(), /^অ্যারো.* তাদের সফরের .*বাতিল/);
  });

  test('says so if the microphone is not allowed', async () => {
    await permit('denied');
    await press('mic');
    await becomes('ready');
    assert.match(await says(), /does not let this page use the microphone/);
    await press('voice-close');
    assert.equal(await state(), 'closed');
  });
});
