// Speech recognition on the device: gets the model once, keeps it, and turns
// audio into words in a worker.

const FOLDER = new URL('../model/voice/', import.meta.url);

/** `size` is what is downloaded; `hash` is of the content, unpacked if it is packed. */
export const FILES = {
  program: { path: 'tinyasr.wasm', size: 885977, hash: 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7' },
  faster: { path: 'tinyasr-relaxed.wasm', size: 881201, hash: '02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d' },
  detector: { path: 'silero_vad.onnx.gz', size: 1936861, hash: 'f6f4407b41e05e277e7f5cfd9b9ae957b1dfe763c6076a934734c0b448e09b31' },
  voice: { path: 'bn.tzf.gz', size: 35834382, hash: '4ffebaba81f6b29ea4a17e36c7027469b582ef53bd813c640176db3418bb8d04' },
};

/** Not one of the names that sw.js cleans up: a new version of the app needs no new download. */
const CACHE = 'bangla-voice';

// The smallest program with an instruction of relaxed SIMD.
const RELAXED = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15,
  253, 128, 2, 11,
]);
// The same with plain SIMD, which it cannot do without.
const SIMD = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11,
]);

export const supported = () => Boolean(
  globalThis.WebAssembly?.validate(SIMD) && globalThis.Worker && globalThis.DecompressionStream
  && globalThis.crypto?.subtle && globalThis.AudioWorkletNode && navigator.mediaDevices?.getUserMedia,
);

/** The files this browser needs, by what they are for. */
const needed = () => ({
  program: WebAssembly.validate(RELAXED) ? FILES.faster : FILES.program,
  detector: FILES.detector,
  voice: FILES.voice,
});

export const downloadSize = () => Object.values(needed()).reduce((sum, { size }) => sum + size, 0);

const keyOf = ({ path, hash }) => new URL(`${path}?${hash.slice(0, 16)}`, FOLDER).href;

/** Whether everything is here already. */
export async function downloaded() {
  try {
    const cache = await caches.open(CACHE);
    const found = await Promise.all(Object.values(needed()).map(file => cache.match(keyOf(file))));
    return found.every(Boolean);
  } catch {
    return false; // private mode, or storage that is turned off
  }
}

/** Remove what an earlier version of the app has left. */
async function tidyUp(cache) {
  const wanted = new Set(Object.values(needed()).map(keyOf));
  for (const { url } of await cache.keys()) if (!wanted.has(url)) await cache.delete(url);
}

async function unpack(data) {
  // Some servers unpack by themselves.
  if (data[0] !== 0x1f || data[1] !== 0x8b) return data.buffer;
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

async function download(file, onBytes, signal) {
  const response = await fetch(new URL(file.path, FOLDER), { cache: 'no-store', signal });
  if (!response.ok) throw new Error(`${file.path}: ${response.status}`);
  const parts = [];
  for (const reader = response.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onBytes(value.length);
  }
  const content = await unpack(new Uint8Array(await new Blob(parts).arrayBuffer()));
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', content));
  if ([...digest].map(byte => byte.toString(16).padStart(2, '0')).join('') !== file.hash) {
    throw new Error(`${file.path} is not the file this version of the app was made for`);
  }
  return content;
}

/** Get the files, from the device or else from the site, and keep them there. */
async function getFiles(onProgress, signal) {
  const cache = await caches.open(CACHE).catch(() => null);
  const files = Object.entries(needed());
  const total = downloadSize();
  let got = 0;
  const contents = await Promise.all(files.map(async ([name, file]) => {
    const kept = await cache?.match(keyOf(file));
    if (kept) {
      got += file.size;
      return [name, await kept.arrayBuffer()];
    }
    const content = await download(file, bytes => {
      got += bytes;
      onProgress?.(Math.min(1, got / total));
    }, signal);
    await cache?.put(keyOf(file), new Response(content)).catch(() => {}); // no room: it is loaded again next time
    return [name, content];
  }));
  if (cache) await tidyUp(cache).catch(() => {});
  return Object.fromEntries(contents);
}

export class Speech {
  #worker = null;
  #ready;
  #stop = new AbortController();
  /** Words that are final. */
  #words = [];
  /** Words that may still change. */
  #open = [];
  #onWords = null;
  #finish = null;
  #fail = null;

  /** @param {(part: number) => void} [onProgress] called while something is downloaded */
  constructor(onProgress) {
    this.#ready = this.#load(onProgress);
    this.#ready.catch(() => {}); // for whoever asks for `ready`
  }

  /** Resolves when it can recognise; rejects if it never will. */
  get ready() {
    return this.#ready;
  }

  /** What has been heard since `start`. */
  get words() {
    return [...this.#words, ...this.#open];
  }

  async #load(onProgress) {
    const files = await getFiles(onProgress, this.#stop.signal);
    this.#stop.signal.throwIfAborted();
    this.#worker = new Worker(new URL('./speech-worker.js', import.meta.url));
    await new Promise((resolve, reject) => {
      this.#fail = reject;
      this.#worker.onerror = event => this.#fail(new Error(event.message || 'the worker did not start'));
      this.#worker.onmessage = ({ data }) => {
        if (data.type === 'loaded') resolve();
        else this.#receive(data);
      };
      this.#worker.postMessage({ type: 'load', ...files }, Object.values(files));
    });
  }

  #receive({ type, events, message }) {
    if (type === 'failed') return this.#fail(new Error(message));
    if (type === 'done') return this.#finish(this.words);
    for (const event of events) {
      if (event.type === 'commit') {
        this.#words.push(...event.words);
        this.#open = [];
      } else if (event.type === 'partial') {
        this.#open = [...event.open, ...event.tail];
      }
    }
    this.#onWords?.(this.words);
  }

  /**
   * Begin a recording. Audio may come before `ready`: it waits.
   * @param {(words: object[]) => void} onWords called with all words so far when they change
   * @returns {Promise<object[]>} all words, once `stop` was called and everything has been heard; rejects if it fails
   */
  start(onWords) {
    this.#words = [];
    this.#open = [];
    this.#onWords = onWords;
    const result = new Promise((resolve, reject) => {
      this.#finish = resolve;
      this.#ready.then(() => { this.#fail = reject; }, reject);
    });
    this.#send({ type: 'start' });
    return result;
  }

  /** @param {Float32Array} samples 16 000 a second; not to be used afterwards */
  hear(samples) {
    this.#send({ type: 'audio', samples }, [samples.buffer]);
  }

  stop() {
    this.#send({ type: 'stop' });
  }

  #send(message, transfer) {
    this.#ready.then(() => this.#worker?.postMessage(message, transfer), () => {});
  }

  /** Let go of the memory, or stop the download. */
  close() {
    this.#stop.abort();
    this.#worker?.terminate();
    this.#worker = null;
  }
}
