// Turns speech into text, away from the page so that it stays responsive. This
// only hands audio to tinyasr (model/voice) and its answers back; see its
// include/tinyasr.h for the functions.

const BEAM = 1; // in our tests with Bangla the wider search wrote the same, and took longer
const SAVE_POWER = 1; // about as quick to show the words, with less work for a phone

let engine;
let models = 0;
let session = 0;

const bytes = () => new Uint8Array(engine.memory.buffer);

function put(data) {
  const at = engine.tinyasr_alloc(data.length);
  bytes().set(data, at);
  return at;
}

function read(at) {
  if (!at) return '';
  const memory = bytes();
  return new TextDecoder().decode(memory.slice(at, memory.indexOf(0, at)));
}

/** Calls `make` with room for the reason, should it fail. */
function made(make) {
  const size = 512;
  const reason = put(new Uint8Array(size));
  const result = make(reason, size);
  const text = read(reason);
  engine.tinyasr_dealloc(reason, size);
  if (!result) throw new Error(text || 'tinyasr failed');
  return result;
}

const tasks = {
  load({ program, voice, detector }) {
    const env = { now: () => performance.now() / 1000 };
    engine = new WebAssembly.Instance(new WebAssembly.Module(program), { env }).exports;
    const [a, b] = [voice, detector].map(data => new Uint8Array(data));
    const [atA, atB] = [put(a), put(b)];
    models = made((reason, size) => engine.tinyasr_load(atA, a.length, atB, b.length, reason, size));
    engine.tinyasr_dealloc(atA, a.length);
    engine.tinyasr_dealloc(atB, b.length);
    postMessage({ type: 'loaded' });
  },

  start() {
    engine.tinyasr_session_free(session);
    const language = new TextEncoder().encode('bn\0');
    const at = put(language);
    session = made((reason, size) =>
      engine.tinyasr_session_new(models, at, engine.tinyasr_clock(), BEAM, SAVE_POWER, reason, size));
    engine.tinyasr_dealloc(at, language.length);
  },

  audio({ samples }) {
    const size = samples.length * 4;
    const at = engine.tinyasr_alloc(size);
    new Float32Array(engine.memory.buffer, at, samples.length).set(samples);
    const events = JSON.parse(read(engine.tinyasr_session_push(session, at, samples.length)));
    engine.tinyasr_dealloc(at, size);
    if (events.length) postMessage({ type: 'heard', events });
  },

  stop() {
    postMessage({ type: 'heard', events: JSON.parse(read(engine.tinyasr_session_finish(session))) });
    engine.tinyasr_session_free(session);
    session = 0;
    postMessage({ type: 'done' });
  },
};

onmessage = ({ data }) => {
  try {
    tasks[data.type](data);
  } catch (error) {
    postMessage({ type: 'failed', message: String(error?.stack ?? error) });
  }
};
