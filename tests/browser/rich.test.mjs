// Typing in rich text, with real keys in a real browser:
//
//   node --test "tests/browser/*.test.mjs"
//
// Three editors: one the browser runs by itself, one that keeps line breaks,
// and one that writes the text itself a moment after the key, as Lexical does.

import assert from 'node:assert/strict';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { serve, withBrowser } from './browser.mjs';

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
    }).catch(failed);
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

const look = id => page.eval(`look('${id}')`);

async function open(id) {
  await page.goto(`${server.url}tests/browser/pages/rich.html`);
  await page.until('window.ready === true');
  await page.eval(`document.getElementById('${id}').focus()`);
}

for (const id of ['plain', 'pre', 'late']) {
  describe(`rich text: ${id}`, () => {
    beforeEach(() => open(id));

    test('a sentence', async () => {
      await page.type('ami tomake bhalobashi. tumi kemon acho? ');
      assert.equal((await look(id)).text.trim(), 'আমি তোমাকে ভালোবাসি। তুমি কেমন আছো?');
    });

    test('the list is at the word, which is underlined', async () => {
      await page.type('ami bhalo');
      const { list, active, keep, box, caret, underlined, text } = await look(id);
      assert.equal(text.trim(), 'আমি bhalo');
      assert.equal(list[0], 'ভালো');
      assert.equal(active, 0);
      assert.equal(keep, 'bhalo');
      assert.equal(underlined, 'bhalo');
      assert.ok(box.top >= caret.bottom && box.top < caret.bottom + 20, `the list is ${box.top - caret.bottom} below the line`);
      assert.ok(Math.abs(box.left - caret.left) < 120, 'and near the word');
    });

    test('a digit and the arrows choose', async () => {
      await page.type('bhalo');
      const { list } = await look(id);
      await page.press('2');
      assert.equal((await look(id)).text.trim(), list[1]);
      await page.type(' bhalo');
      await page.press('ArrowDown');
      await page.press('ArrowDown');
      const again = await look(id);
      assert.equal(again.active, 2);
      // What was chosen a moment ago has moved up.
      assert.equal(again.list[0], list[1]);
      await page.press('ArrowUp');
      await page.press(' ');
      assert.equal((await look(id)).text, `${list[1]} ${again.list[1]} `);
    });

    test('Esc keeps the letters, and Tab adds no space', async () => {
      await page.type('hello');
      await page.press('Escape');
      assert.deepEqual([(await look(id)).text.trim(), (await look(id)).list], ['hello', null]);
      await page.type(' ami');
      await page.press('Tab');
      assert.equal((await look(id)).text, 'hello আমি');
      assert.ok((await look(id)).next, 'with the next words on offer');
    });

    test('Backspace after Space brings the letters back', async () => {
      await page.type('bhalo');
      const { list } = await look(id);
      await page.press('2');
      await page.type(' bhalo ');
      // What was learned a moment ago is first now.
      assert.equal((await look(id)).text, `${list[1]} ${list[1]} `);
      await page.press('Backspace');
      const now = await look(id);
      assert.equal(now.text, `${list[1]} bhalo`);
      assert.equal(now.list[now.active], list[1]);
      await page.press('Backspace');
      assert.equal((await look(id)).text, `${list[1]} bhal`);
      await page.type('o ');
      assert.equal((await look(id)).text, `${list[1]} ${list[1]} `);
    });

    test('Enter writes the word and goes on', async () => {
      await page.type('ami');
      await page.press('Enter');
      await page.type('tumi ');
      assert.deepEqual((await look(id)).text.split('\n').map(line => line.trim()).filter(Boolean), ['আমি', 'তুমি']);
    });

    test('next words are offered and taken', async () => {
      await page.type('ami ');
      const { list, next, active } = await look(id);
      assert.ok(next && list.length > 1 && active === -1, 'a list of next words, none highlighted');
      await page.press('ArrowDown');
      await page.press('ArrowDown');
      await page.press('Enter');
      assert.equal((await look(id)).text, `আমি ${list[1]} `);
      // The space after it was not typed, so punctuation closes up to the word.
      await page.type('.');
      assert.equal((await look(id)).text, `আমি ${list[1]}।`);
    });

    test('digits and signs', async () => {
      await page.type('5 ta. 100$ ');
      assert.equal((await look(id)).text.trim(), '৫ টা। ১০০৳');
      await page.type('ami..');
      assert.match((await look(id)).text, /আমি\.\.$/);
    });

    test('English after Ctrl+Space', async () => {
      await page.type('ami ');
      await page.press(' ', { ctrl: true });
      await page.type('hello 5. ');
      await page.press(' ', { ctrl: true });
      await page.type('tumi ');
      assert.equal((await look(id)).text, 'আমি hello 5. তুমি ');
    });

    test('letters after English letters belong to them', async () => {
      await page.type('ok');
      await page.press('Escape');
      await page.type('ay ');
      assert.equal((await look(id)).text, 'okay ');
      assert.equal((await look(id)).list, null);
    });

    test('moving the caret ends the word', async () => {
      await page.type('ami tomake');
      await page.press('ArrowLeft');
      await page.until(`look('${id}').list === null`);
      await page.press('End');
      await page.type(' ');
      assert.equal((await look(id)).text, 'আমি tomake ');
    });

    test('what is chosen is learned', async () => {
      await page.type('bhalo');
      const { list } = await look(id);
      await page.press('3');
      await page.type(' ami ');
      assert.ok((await look(id)).learned.includes(`p\tbhalo\t${list[2]}`));
    });
  });
}

describe('rich text: the browser\'s own undo', () => {
  test('brings back the letters and goes on with them', async () => {
    await open('plain');
    await page.type('ami bhalo ');
    await page.press('z', { ctrl: true, commands: ['undo'] });
    await page.until(`look('plain').list !== null`);
    const { text, list } = await look('plain');
    assert.equal(text, 'আমি bhalo');
    assert.equal(list[0], 'ভালো');
    await page.type(' ');
    assert.equal((await look('plain')).text, 'আমি ভালো ');
  });
});

describe('a textarea, as before', () => {
  test('a sentence', async () => {
    await open('area');
    await page.type('ami tomake bhalobashi. ');
    assert.equal((await look('area')).text, 'আমি তোমাকে ভালোবাসি। ');
    await page.type('bhalo');
    await page.press('2');
    await page.press('Backspace');
    assert.match((await look('area')).text, /। \S+$/);
  });
});
