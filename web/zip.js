// Zip files, read and written: as much as a Word file needs, and no more.
//
// A file that is not changed is copied as it lies in the zip, still compressed. So nothing of
// it can get lost, and a large file with pictures takes no longer than its text does.

/** `code` says why: 'notZip', 'unsupported' (a kind of zip not read here), 'damaged' or 'tooLarge'. */
export class ZipError extends Error {
  constructor(code) {
    super(`zip: ${code}`);
    this.name = 'ZipError';
    this.code = code;
  }
}

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const END_64 = 0x07064b50;
const [STORED, DEFLATED] = [0, 8];
/** Flags: encrypted in one of three ways; the name is in UTF-8. */
const [ENCRYPTED, UTF_8] = [0x2041, 0x0800];
/** Where a 32-bit number is too small, zip64 puts this and the number elsewhere. */
const ELSEWHERE = 0xffffffff;
/** 1 January 1980, the first day a zip can name. */
const NO_DATE = 0x21;

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

/** @param {Uint8Array} bytes */
export function crc32(bytes) {
  let crc = ~0;
  for (let i = 0; i < bytes.length; i++) crc = TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return ~crc >>> 0;
}

/**
 * The files of a zip, in the order of its directory.
 * @param {Uint8Array} bytes
 * @returns {{name: string, raw: Uint8Array, method: number, crc: number, size: number}[]} and more, for `writeZip`
 */
export function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fail = code => {
    throw new ZipError(code);
  };
  // The directory is at the end, with nothing but a comment after it.
  let end = bytes.length - 22;
  const first = Math.max(0, end - 0xffff);
  const ends = at => view.getUint32(at, true) === END && at + 22 + view.getUint16(at + 20, true) <= bytes.length;
  while (end >= first && !ends(end)) end--;
  if (end < first) fail(bytes.length >= 4 && view.getUint32(0, true) === LOCAL ? 'damaged' : 'notZip');

  const count = view.getUint16(end + 10, true);
  const length = view.getUint32(end + 12, true);
  let at = view.getUint32(end + 16, true);
  const large = count === 0xffff || length === ELSEWHERE || at === ELSEWHERE;
  if (large || (end >= 20 && view.getUint32(end - 20, true) === END_64)) fail('unsupported');
  if (view.getUint16(end + 4, true) || view.getUint16(end + 6, true)) fail('unsupported'); // in several files
  if (at + length > end) fail('damaged');

  const entries = [];
  for (let i = 0; i < count; i++) {
    if (at + 46 > end || view.getUint32(at, true) !== CENTRAL) fail('damaged');
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const lengths = [28, 30, 32].map(place => view.getUint16(at + place, true));
    const local = view.getUint32(at + 42, true);
    if (flags & ENCRYPTED || (method !== STORED && method !== DEFLATED)) fail('unsupported');
    if (packed === ELSEWHERE || size === ELSEWHERE || local === ELSEWHERE) fail('unsupported');
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL) fail('damaged');
    // The local header says the name again, and may have other additions than the directory.
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    if (start + packed > bytes.length) fail('damaged');
    const nameBytes = bytes.subarray(at + 46, at + 46 + lengths[0]);
    entries.push({
      // Names of other encodings are not looked for by anyone, and are written back as they are.
      name: new TextDecoder().decode(nameBytes),
      nameBytes,
      flags,
      method,
      time: view.getUint16(at + 12, true),
      date: view.getUint16(at + 14, true),
      crc: view.getUint32(at + 16, true),
      size,
      madeBy: view.getUint16(at + 4, true),
      internal: view.getUint16(at + 36, true),
      external: view.getUint32(at + 38, true),
      raw: bytes.subarray(start, start + packed),
    });
    at += 46 + lengths[0] + lengths[1] + lengths[2];
  }
  return entries;
}

/**
 * What is in a file of the zip. Fails with 'tooLarge' if that is more than `most` bytes.
 * @returns {Promise<Uint8Array>}
 */
export async function contentOf(entry, most = Infinity) {
  if (entry.content) return entry.content;
  if (entry.size > most) throw new ZipError('tooLarge');
  const stream = () => new DecompressionStream('deflate-raw');
  const content = entry.method === STORED ? entry.raw : await through(stream(), entry.raw, entry.size);
  if (content.length !== entry.size || crc32(content) !== entry.crc) throw new ZipError('damaged');
  return content;
}

/** `bytes` as the stream makes them. Stops at more than `most`: a zip may claim to be small and unpack without end. */
async function through(stream, bytes, most = Infinity) {
  const writer = stream.writable.getWriter();
  // What goes wrong is told to the reader as well.
  writer.write(bytes).catch(() => {});
  writer.close().catch(() => {});
  const reader = stream.readable.getReader();
  const chunks = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > most) throw new Error('longer than it says');
      chunks.push(value);
    }
  } catch {
    reader.cancel().catch(() => {});
    throw new ZipError('damaged');
  }
  const all = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/**
 * A zip of `entries`, in their order. One with `content` (a Uint8Array) is compressed anew, and needs only
 * a `name` besides. The others are copied as `readZip` found them.
 * @returns {Promise<Uint8Array>}
 */
export async function writeZip(entries) {
  const files = [];
  let at = 0;
  let directory = 0;
  for (const entry of entries) {
    const nameBytes = entry.nameBytes ?? new TextEncoder().encode(entry.name);
    const file = {
      nameBytes,
      // The only flag that is kept says that the name is in UTF-8. Sizes stand before the data here.
      flags: entry.nameBytes ? entry.flags & UTF_8 : nameBytes.length === entry.name.length ? 0 : UTF_8,
      method: entry.method,
      time: entry.time ?? 0,
      date: entry.date ?? NO_DATE,
      crc: entry.crc,
      size: entry.size,
      madeBy: entry.madeBy ?? 20,
      internal: entry.internal ?? 0,
      external: entry.external ?? 0,
      raw: entry.raw,
      at,
    };
    if (entry.content) {
      const packed = await through(new CompressionStream('deflate-raw'), entry.content);
      const smaller = packed.length < entry.content.length;
      Object.assign(file, {
        method: smaller ? DEFLATED : STORED,
        crc: crc32(entry.content),
        size: entry.content.length,
        raw: smaller ? packed : entry.content,
      });
    }
    files.push(file);
    at += 30 + nameBytes.length + file.raw.length;
    directory += 46 + nameBytes.length;
  }
  if (files.length >= 0xffff || at + directory >= ELSEWHERE) throw new ZipError('tooLarge');

  const out = new Uint8Array(at + directory + 22);
  const view = new DataView(out.buffer);
  /** What both headers of a file say, from the version that can read it to the lengths of name and additions. */
  const describe = (place, file) => {
    const fields = [20, file.flags, file.method, file.time, file.date];
    fields.forEach((value, i) => view.setUint16(place + 2 * i, value, true));
    [file.crc, file.raw.length, file.size].forEach((value, i) => view.setUint32(place + 10 + 4 * i, value, true));
    view.setUint16(place + 22, file.nameBytes.length, true);
  };
  for (const file of files) {
    view.setUint32(file.at, LOCAL, true);
    describe(file.at + 4, file);
    out.set(file.nameBytes, file.at + 30);
    out.set(file.raw, file.at + 30 + file.nameBytes.length);

    view.setUint32(at, CENTRAL, true);
    view.setUint16(at + 4, file.madeBy, true);
    describe(at + 6, file);
    view.setUint16(at + 36, file.internal, true);
    view.setUint32(at + 38, file.external, true);
    view.setUint32(at + 42, file.at, true);
    out.set(file.nameBytes, at + 46);
    at += 46 + file.nameBytes.length;
  }
  view.setUint32(at, END, true);
  view.setUint16(at + 8, files.length, true);
  view.setUint16(at + 10, files.length, true);
  view.setUint32(at + 12, directory, true);
  view.setUint32(at + 16, at - directory, true);
  return out;
}
