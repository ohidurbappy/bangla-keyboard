// What voice typing makes of the words of the recogniser, and the files it downloads.
// Run with: node --test "tests/js/*.test.mjs"

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { difference } from '../../web/composer.js';
import { FILES } from '../../web/speech.js';
import { follow, tidy, wordAt, wordUnder, write } from '../../web/spoken.js';

test('the files are the ones the app asks for', () => {
  for (const [name, { path, size, hash }] of Object.entries(FILES)) {
    const data = readFileSync(new URL(`../../model/voice/${path}`, import.meta.url));
    const content = path.endsWith('.gz') ? gunzipSync(data) : data;
    const found = { size: data.length, hash: createHash('sha256').update(content).digest('hex') };
    assert.deepEqual(found, { size, hash }, name);
  }
});

test('words are written as in the rest of the app', () => {
  for (const [heard, written] of [
    ['হয়েছে', 'হ\u09dfেছে'],
    ['বড়', 'ব\u09dc'],
    ['গাঢ়।', 'গা\u09dd।'],
    ['হবে।.', 'হবে।'],
    ['হবে.', 'হবে।'],
    ['হবে...', 'হবে'],
    ['হবে।...', 'হবে।'],
    ['...', ''],
    ['কি?', 'কি?'],
    ['2009', '২০০৯'],
    ['3.5', '৩.৫'],
    ['MP3', 'MP3'],
    ['UNESCO-র', 'UNESCO-র'],
  ]) assert.equal(tidy(heard), written, heard);
});

const said = (...words) => words.map((text, i) => ({ text, start: i, end: i + 0.8 }));

test('the text and the places of the words in it', () => {
  const { text, places } = write([...said('আমি', '...', 'ভাত'), { text: 'টা', start: 3, end: 3.5, join: true }, { text: '.', start: 4, end: 4 }]);
  assert.equal(text, 'আমি ভাতটা।');
  assert.deepEqual(places.map(p => [text.slice(p.start, p.end), p.from]), [['আমি', 0], ['ভাত', 2], ['টা', 3], ['।', 4]]);
  assert.deepEqual(write([]), { text: '', places: [] });
});

test('the word at a time, and under the caret', () => {
  const { places } = write(said('এক', 'দুই', 'তিন').map(w => ({ ...w, start: w.start + 1 })));
  assert.equal(wordAt(places, 0.5), null);
  assert.equal(wordAt(places, 1), places[0]);
  assert.equal(wordAt(places, 2.9), places[1]); // the pause belongs to the word before it
  assert.equal(wordAt(places, 99), places[2]);
  assert.equal(wordUnder(places, 1), places[0]);
  assert.equal(wordUnder(places, 4), places[1]);
  assert.equal(wordUnder(places, 50), null);
});

test('places go along with corrections', () => {
  const { text, places } = write(said('one', 'two', 'three', 'four', 'five'));
  const after = now => follow(places, difference(text, now)).map(p => `${now.slice(p.start, p.end)}@${p.from}`).join(' ');
  assert.equal(after('Zero one two three four five'), 'one@0 two@1 three@2 four@3 five@4');
  assert.equal(after('one 2 three four five'), 'one@0 2@1 three@2 four@3 five@4');
  assert.equal(after('one twos three four five'), 'one@0 twos@1 three@2 four@3 five@4');
  assert.equal(after('one two x three four five'), 'one@0 two@1 three@2 four@3 five@4');
  assert.equal(after('one three four five'), 'one@0 three@2 four@3 five@4');
  assert.equal(after('one twothree four five'), 'one@0 two@1 three@2 four@3 five@4');
  assert.equal(after('one TWO THREE four five'), 'one@0 TWO THREE@1 four@3 five@4');
  assert.equal(after('one two three four five six'), 'one@0 two@1 three@2 four@3 five@4');
  assert.equal(after(''), '');
  assert.equal(after('something else'), '', 'another text');
});
