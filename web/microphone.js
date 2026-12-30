// The microphone as pieces of sound for speech.js, and recordings as files to play.

export const RATE = 16000;

/** Some devices give nothing but zeros at first; after this many samples it is not going to change. */
const SILENT_FOR = 2 * RATE;
const SILENCE = 0.001;

/** How long to wait for the sound system, in ms. */
const START_WITHIN = 1000;

/**
 * Asks for the microphone and opens it.
 * @param {{hear(samples: Float32Array): void, silent(): void, lost(): void}} on `silent` when no sound at all comes,
 *   `lost` when the microphone was unplugged or taken away
 * @returns {Promise<{close(): void}>}
 */
export async function openMicrophone(on) {
  let closed = false;
  let input;
  let awake = null;
  let samples = 0;
  let loud = false;
  // The recogniser was made for sound that is left alone, but some devices are only heard with it cleaned up.
  let plain = true;

  const hear = sound => {
    if (closed) return;
    samples += sound.length;
    loud ||= sound.some(x => Math.abs(x) > SILENCE);
    if (!loud && samples >= SILENT_FOR && plain) {
      plain = false;
      samples = 0;
      const silent = input;
      open(false, hear, on.lost).then(other => {
        silent.close();
        if (closed) other.close();
        else input = other;
      }, on.silent);
    } else if (!loud && samples >= SILENT_FOR) {
      samples = -Infinity; // say it once
      on.silent();
    }
    on.hear(sound);
  };

  input = await open(true, hear, on.lost);
  // A phone that goes to sleep stops listening.
  navigator.wakeLock?.request('screen').then(lock => {
    if (closed) lock.release();
    else awake = lock;
  }, () => {});
  return {
    close() {
      closed = true;
      input.close();
      awake?.release();
    },
  };
}

async function open(plain, hear, lost) {
  // Nobody listens along, so it may take its time: with the usual short buffers, bits of words get lost.
  const context = new AudioContext({ latencyHint: 'playback' });
  let stream;
  const close = () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    context.close().catch(() => {});
  };
  try {
    // All of this before the microphone is on, or the first moments would be lost.
    await context.audioWorklet.addModule(new URL('./microphone-worklet.js', import.meta.url));
    const node = new AudioWorkletNode(context, 'microphone', { numberOfOutputs: 0 });
    node.port.onmessage = ({ data }) => hear(data);
    // Some browsers only let it run once they have allowed the microphone.
    await Promise.race([context.resume(), new Promise(done => setTimeout(done, START_WITHIN))]);
    const audio = plain ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : true;
    stream = await navigator.mediaDevices.getUserMedia({ audio });
    context.createMediaStreamSource(stream).connect(node);
    stream.getAudioTracks()[0].addEventListener('ended', lost); // not fired by `stop`
    if (context.state === 'suspended') await context.resume();
  } catch (error) {
    close();
    throw error;
  }
  return { close };
}

/** Sound in 16 bits, which is half the memory of what the recogniser takes. */
export const toShort = samples => Int16Array.from(samples, x => Math.max(-1, Math.min(1, x)) * 32767);

/** @param {Int16Array[]} pieces @returns {Blob} a WAV file */
export function toWav(pieces) {
  const size = pieces.reduce((sum, piece) => sum + piece.byteLength, 0);
  const head = new DataView(new ArrayBuffer(44));
  const text = (at, letters) => [...letters].forEach((c, i) => head.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  head.setUint32(4, 36 + size, true);
  text(8, 'WAVEfmt ');
  head.setUint32(16, 16, true);
  head.setUint16(20, 1, true); // not compressed
  head.setUint16(22, 1, true); // one channel
  head.setUint32(24, RATE, true);
  head.setUint32(28, RATE * 2, true);
  head.setUint16(32, 2, true);
  head.setUint16(34, 16, true);
  text(36, 'data');
  head.setUint32(40, size, true);
  return new Blob([head, ...pieces], { type: 'audio/wav' });
}
