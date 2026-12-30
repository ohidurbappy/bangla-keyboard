// web/zip.js against the zlib of Node, which is not the code that the browser runs.
// Run with: node --test "tests/js/*.test.mjs"

import assert from 'node:assert/strict';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { contentOf, crc32, readZip, writeZip, ZipError } from '../../web/zip.js';

const bytes = text => new TextEncoder().encode(text);
const LONG = bytes('আমার সোনার বাংলা, আমি তোমায় ভালোবাসি। '.repeat(400));
/** Looks like a picture: does not get smaller. */
let seed = 2463534242;
const NOISE = Uint8Array.from({ length: 5000 }, () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed & 0xff;
});

const fails = code => error => error instanceof ZipError && error.code === code;

/** A zip as other programs write them: sizes after the data, additions to the headers, a comment. */
function foreign(files, { comment = 'made elsewhere' } = {}) {
  const locals = [];
  const central = [];
  let at = 0;
  for (const { name, content, method = 8, flags = 0x0808 } of files) {
    const packed = method === 8 ? zlib.deflateRawSync(content) : Buffer.from(content);
    const extra = Buffer.from([0x55, 0x54, 5, 0, 1, 0, 0, 0, 0]); // a time
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(Buffer.byteLength(name), 26);
    local.writeUInt16LE(extra.length, 28); // crc and sizes are left 0: they follow
    const after = Buffer.alloc(16);
    after.writeUInt32LE(0x08074b50, 0);
    after.writeUInt32LE(zlib.crc32(content), 4);
    after.writeUInt32LE(packed.length, 8);
    after.writeUInt32LE(content.length, 12);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(0x031e, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(method, 10);
    entry.writeUInt16LE(0x6c20, 12);
    entry.writeUInt16LE(0x5b9c, 14);
    entry.writeUInt32LE(zlib.crc32(content), 16);
    entry.writeUInt32LE(packed.length, 20);
    entry.writeUInt32LE(content.length, 24);
    entry.writeUInt16LE(Buffer.byteLength(name), 28);
    entry.writeUInt16LE(extra.length, 30);
    entry.writeUInt16LE(2, 32);
    entry.writeUInt32LE(0x81a40000, 38);
    entry.writeUInt32LE(at, 42);
    locals.push(local, Buffer.from(name), extra, packed, after);
    central.push(entry, Buffer.from(name), extra, Buffer.from('hm'));
    at += 30 + Buffer.byteLength(name) + extra.length + packed.length + after.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(at, 16);
  end.writeUInt16LE(Buffer.byteLength(comment), 20);
  return new Uint8Array(Buffer.concat([...locals, directory, end, Buffer.from(comment)]));
}

test('the checksum is the one of zip', () => {
  assert.equal(crc32(bytes('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array()), 0);
  assert.equal(crc32(LONG), zlib.crc32(LONG));
});

test('what is written can be read', async () => {
  const files = [
    { name: '[Content_Types].xml', content: LONG },
    { name: 'word/media/image1.png', content: NOISE },
    { name: 'word/empty.xml', content: new Uint8Array() },
    { name: 'word/নাম.xml', content: bytes('<a/>') },
  ];
  const zip = await writeZip(files);
  const entries = readZip(zip);
  assert.deepEqual(entries.map(entry => entry.name), files.map(file => file.name));
  for (const [i, entry] of entries.entries()) assert.deepEqual(await contentOf(entry), files[i].content);
  // Compressed where that helps, and in a way that others read too.
  assert.deepEqual(entries.map(entry => entry.method), [8, 0, 0, 0]);
  assert.ok(entries[0].raw.length < LONG.length / 20);
  assert.deepEqual(new Uint8Array(zlib.inflateRawSync(entries[0].raw)), LONG);
  assert.deepEqual(entries.map(entry => entry.flags), [0, 0, 0, 0x0800]);
});

test('reads what other programs write', async () => {
  const zip = foreign([
    { name: 'a.xml', content: LONG },
    { name: 'folder/', content: new Uint8Array(), method: 0 },
    { name: 'b.bin', content: NOISE, method: 0 },
  ]);
  const entries = readZip(zip);
  assert.deepEqual(entries.map(entry => entry.name), ['a.xml', 'folder/', 'b.bin']);
  assert.deepEqual(await contentOf(entries[0]), LONG);
  assert.deepEqual(await contentOf(entries[2]), NOISE);
  // A comment may be as long as 65535 bytes, and the directory is still found.
  assert.equal(readZip(foreign([{ name: 'a.xml', content: LONG }], { comment: 'x'.repeat(0xffff) })).length, 1);
});

test('what is not changed is copied as it is', async () => {
  const before = readZip(foreign([
    { name: 'first.xml', content: LONG },
    { name: 'changed.xml', content: bytes('old') },
    { name: 'last.bin', content: NOISE },
  ]));
  const entries = before.map(entry => ({ ...entry }));
  entries[1].content = bytes('<new>নতুন</new>'.repeat(50));
  const after = readZip(await writeZip(entries));
  assert.deepEqual(after.map(entry => entry.name), ['first.xml', 'changed.xml', 'last.bin']);
  for (const i of [0, 2]) {
    assert.deepEqual(after[i].raw, before[i].raw);
    for (const kept of ['method', 'crc', 'size', 'time', 'date', 'madeBy', 'external']) assert.equal(after[i][kept], before[i][kept], kept);
    // The sizes are in front now.
    assert.equal(after[i].flags, 0x0800);
  }
  assert.deepEqual(await contentOf(after[0]), LONG);
  assert.deepEqual(await contentOf(after[1]), entries[1].content);
  assert.deepEqual(await contentOf(after[2]), NOISE);
});

test('refuses what it cannot read, and says which', async () => {
  const good = await writeZip([{ name: 'a.xml', content: LONG }]);
  const changed = change => {
    const copy = good.slice();
    change(new DataView(copy.buffer), copy.length - 22, copy);
    return copy;
  };
  const directory = good.length - 22 - 46 - 'a.xml'.length;

  assert.throws(() => readZip(bytes('This is a text and no zip at all, however long it may be.')), fails('notZip'));
  assert.throws(() => readZip(new Uint8Array()), fails('notZip'));
  assert.throws(() => readZip(good.subarray(0, good.length - 40)), fails('damaged'));
  assert.throws(() => readZip(changed(view => view.setUint32(directory, 0, true))), fails('damaged'));
  assert.throws(() => readZip(changed(view => view.setUint32(0, 0, true))), fails('damaged'));

  assert.throws(() => readZip(changed(view => view.setUint16(directory + 8, 1, true))), fails('unsupported')); // a password
  assert.throws(() => readZip(changed(view => view.setUint16(directory + 10, 14, true))), fails('unsupported')); // LZMA
  assert.throws(() => readZip(changed(view => view.setUint32(directory + 24, 0xffffffff, true))), fails('unsupported')); // zip64
  assert.throws(() => readZip(changed((view, end) => view.setUint16(end + 10, 0xffff, true))), fails('unsupported'));
  assert.throws(() => readZip(changed((view, end) => view.setUint16(end + 4, 1, true))), fails('unsupported'));

  // What is wrong inside a file shows when it is unpacked.
  const [entry] = readZip(good);
  await assert.rejects(contentOf({ ...entry, crc: entry.crc ^ 1 }), fails('damaged'));
  await assert.rejects(contentOf({ ...entry, raw: entry.raw.subarray(0, entry.raw.length - 9) }), fails('damaged'));
  await assert.rejects(contentOf({ ...entry, raw: NOISE }), fails('damaged'));
  // It says 10 bytes, and would be all of the text.
  await assert.rejects(contentOf({ ...entry, size: 10 }), fails('damaged'));
  await assert.rejects(contentOf(entry, LONG.length - 1), fails('tooLarge'));
  assert.deepEqual(await contentOf(entry, LONG.length), LONG);
});
