// Brings the sound of the microphone to 16 000 samples a second, in pieces of
// 40 ms. As in the web demo of tinyasr (Apache License 2.0), on whose sound the
// recogniser is known to work.

const RATE = 16000;
const PIECE = RATE / 25;

class Microphone extends AudioWorkletProcessor {
  #step = sampleRate / RATE;
  /** Where the next sample is, counted from the start of the coming block. */
  #at = 0;
  /** The last sample of the block before, as it came and smoothed. */
  #last = 0;
  #lastSmooth = 0;
  #out = [];

  process([[sound]]) {
    if (!sound) return true;
    const n = sound.length;
    // Without smoothing, sounds too high for the new rate would come back as low ones.
    const smooth = this.#step < 2 ? sound
      : sound.map((x, i) => ((i ? sound[i - 1] : this.#last) + x + (sound[i + 1] ?? x)) / 3);
    for (; this.#at < n - 1; this.#at += this.#step) {
      const i = Math.floor(this.#at);
      const before = i < 0 ? this.#lastSmooth : smooth[i];
      this.#out.push(before + (smooth[i + 1] - before) * (this.#at - i));
    }
    this.#at -= n;
    this.#last = sound[n - 1];
    this.#lastSmooth = smooth[n - 1];
    if (this.#out.length >= PIECE) {
      const piece = Float32Array.from(this.#out);
      this.#out = [];
      this.port.postMessage(piece, [piece.buffer]);
    }
    return true;
  }
}

registerProcessor('microphone', Microphone);
