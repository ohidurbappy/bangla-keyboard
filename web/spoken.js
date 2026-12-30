// What was said, as text: the words of the recogniser put the way this app
// writes Bangla, and where each of them is while the text goes on changing.

const ONE_PIECE = { 'ড': '\u09dc', 'ঢ': '\u09dd', 'য': '\u09df' };

/** More words than this replaced at once are another text, not a correction. */
const CORRECTED = 3;

/** A word of the recogniser as it should be written; may come out empty. */
export function tidy(word) {
  let text = word
    .replace(/([ডঢয])\u09bc/g, (_, letter) => ONE_PIECE[letter])
    .replace(/(\.{2,}|…)$/, '') // its way to say that you stopped in the middle of a sentence
    .replace(/।?\.$|।\.+$/, '।'); // it ends sentences with a full stop, even behind a danda
  if (!/[A-Za-z]/.test(text)) text = text.replace(/[0-9]/g, digit => String.fromCharCode(0x09e6 + Number(digit)));
  return text;
}

/**
 * The words as one text, and where they are in it.
 * @param {{text: string, start: number, end: number, join?: boolean}[]} words times in seconds
 * @returns {{text: string, places: {start: number, end: number, from: number}[]}} `from` is when the word is said
 */
export function write(words) {
  let text = '';
  const places = [];
  for (const word of words) {
    const written = tidy(word.text);
    if (!written) continue;
    if (text && !word.join && written !== '।') text += ' ';
    places.push({ start: text.length, end: text.length + written.length, from: word.start });
    text += written;
  }
  return { text, places };
}

/**
 * Carry places over a change of the text, so that a corrected word is still the one that was said.
 * @param {{at: number, removed: number, inserted: string}} change as `difference` of composer.js finds it
 */
export function follow(places, { at, removed, inserted }) {
  const end = at + removed;
  const delta = inserted.length - removed;
  const kept = [];
  let changed = null;
  let count = 0;
  for (const place of places) {
    if (place.end < at) {
      kept.push(place);
    } else if (place.end === at) {
      // An ending written on to the word belongs to it.
      const more = removed ? 0 : inserted.match(/^[^\s।]*/)[0].length;
      kept.push({ ...place, end: place.end + more });
    } else if (place.start >= end) {
      kept.push({ ...place, start: place.start + delta, end: place.end + delta });
    } else {
      count++;
      if (!changed) {
        changed = { ...place, start: Math.min(place.start, at), end: at + inserted.length };
        kept.push(changed);
      }
      if (place.end > end) changed.end = place.end + delta;
    }
  }
  return kept.filter(place => place !== changed || (count <= CORRECTED && place.end > place.start));
}

/** The word being said at a time, or null before the first. */
export function wordAt(places, time) {
  return places.findLast(place => place.from <= time + 0.02) ?? null;
}

/** The word that a position in the text is in or next to, or null. */
export function wordUnder(places, position) {
  return places.find(place => place.start <= position && position <= place.end) ?? null;
}
