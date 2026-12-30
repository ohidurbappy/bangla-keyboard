// Voice typing: a bar above the foot that writes what is said, and afterwards
// plays the recording while the word being said is marked in the text itself.
// The text can be corrected meanwhile; the marks go along.

import { CaretMirror } from './caret.js';
import { difference } from './composer.js';
import { number, t } from './i18n.js';
import { openMicrophone, RATE, toShort, toWav } from './microphone.js';
import { downloaded, downloadSize, Speech, supported } from './speech.js';
import { follow, wordAt, wordUnder, write } from './spoken.js';
import { toast } from './ui.js';

const byId = id => document.getElementById(id);

/** What the button in the bar says, by state. Without one there is no button. */
const GO = { offer: 'voiceDownload', ready: 'voiceRecord', listening: 'voiceStop' };

/**
 * @param {object} page
 * @param {import('./composer.js').Composer} page.composer
 * @param {MediaQueryList} page.touch
 * @param {() => void} page.reveal scrolls to the caret
 */
export function setUpVoice({ composer, touch, reveal }) {
  const bar = byId('voice');
  const mic = byId('mic');
  const seek = byId('voice-seek');
  const editor = byId('editor');
  const marker = new CaretMirror(byId('spoken'));
  const player = new Audio();

  /** closed, offer, loading, ready, starting, listening, finishing or playing (which includes paused) */
  let state = 'closed';
  /** What to say instead of the usual text of the state, as a key. */
  let message = null;
  let part = 0; // of the download
  let speech = null;
  let microphone = null;
  let pieces = []; // of the recording
  let seconds = 0;
  /** Changes whenever what was going on is given up, so that its late answers can be told. */
  let turn = 0;

  let places = []; // of the words in the text
  let known = ''; // the text they are places in
  let marked = null;

  // ---- what is seen ----

  function clock(time) {
    const whole = Math.floor(time);
    return `${number(Math.floor(whole / 60))}:${number(whole % 60, { minimumIntegerDigits: 2 })}`;
  }

  const setText = (element, text) => {
    if (element.textContent !== text) element.textContent = text; // screen readers read out every change
  };

  function show() {
    const { activeElement } = document;
    bar.hidden = state === 'closed';
    bar.dataset.state = state;
    const texts = {
      offer: () => t('voiceOffer', { size: Math.round(downloadSize() / 1e6) }),
      // In tens, for the same reason.
      loading: () => t('voiceDownloading', { percent: number(Math.floor(part * 10) / 10, { style: 'percent' }) }),
      ready: () => t('voiceReady'),
      starting: () => t('voiceStarting'),
      listening: () => t('voiceListening'),
      finishing: () => t('voiceFinishing'),
    };
    setText(byId('voice-text'), message ? t(message) : texts[state]?.() ?? '');
    byId('voice-text').classList.toggle('problem', message !== null);
    byId('voice-text').hidden = state === 'playing' && !message;

    const go = byId('voice-go');
    go.hidden = !GO[state];
    if (GO[state]) go.textContent = t(message === 'voiceNotDownloaded' ? 'retry' : GO[state]);
    byId('voice-progress').hidden = state !== 'loading';
    byId('voice-progress').value = part;
    byId('voice-level').hidden = state !== 'listening';
    byId('voice-live').hidden = state !== 'listening' && state !== 'finishing';
    byId('voice-play').hidden = seek.hidden = state !== 'playing';
    byId('voice-time').hidden = state !== 'playing' && state !== 'listening';
    // What was said would be lost: there is only Stop, and then Undo.
    byId('voice-close').hidden = state === 'listening' || state === 'finishing';

    const listening = state === 'listening';
    mic.setAttribute('aria-pressed', String(listening));
    mic.title = t(listening ? 'voiceStop' : 'voiceStart');
    mic.setAttribute('aria-label', mic.title);
    mic.querySelector('use').setAttribute('href', listening ? '#i-stop' : '#i-mic');
    mic.disabled = state === 'loading' || state === 'starting' || state === 'finishing';
    showTime();
    // The focus must not get lost with the button that had it.
    if (bar.contains(activeElement) && !activeElement.checkVisibility()) {
      const next = [go, byId('voice-play'), byId('voice-close'), mic].find(button => !button.disabled && button.checkVisibility());
      next?.focus();
    }
  }

  function showTime() {
    const playing = state === 'playing';
    byId('voice-time').textContent = playing ? `${clock(player.currentTime)} / ${clock(seconds)}` : clock(seconds);
    if (!playing) return;
    seek.max = seconds;
    seek.value = player.currentTime;
    seek.setAttribute('aria-valuetext', clock(player.currentTime));
    const button = byId('voice-play');
    button.title = t(player.paused ? 'voicePlay' : 'voicePause');
    button.setAttribute('aria-label', button.title);
    button.querySelector('use').setAttribute('href', player.paused ? '#i-play' : '#i-pause');
  }

  function become(next, text = null) {
    state = next;
    message = text;
    show();
  }

  function showWords(words) {
    const live = byId('voice-live');
    live.textContent = write(words).text;
    live.scrollTop = live.scrollHeight;
  }

  // ---- getting ready ----

  /** Get the recogniser, which may already be there. */
  function prepare(onProgress) {
    speech ??= new Speech(onProgress);
    return speech.ready;
  }

  function dropSpeech() {
    speech?.close();
    speech = null;
  }

  async function download() {
    const mine = ++turn;
    part = 0;
    become('loading');
    try {
      await prepare(done => {
        part = done;
        if (mine === turn) show();
      });
      if (mine === turn) become('ready');
    } catch (error) {
      if (mine !== turn) return;
      console.warn('Getting the voice model failed:', error);
      dropSpeech();
      become('offer', 'voiceNotDownloaded');
    }
  }

  // ---- recording ----

  async function record() {
    const mine = ++turn;
    stopPlaying();
    become('starting');
    if (!speech && !(await downloaded())) {
      if (mine === turn) become('offer');
      return;
    }
    if (mine !== turn) return;
    // The microphone need not wait for the model: what is said until then is kept.
    prepare();
    pieces = [];
    seconds = 0;
    showWords([]);
    const result = speech.start(words => {
      if (mine === turn) showWords(words);
    });
    result.then(words => mine === turn && finish(words), error => mine === turn && fail(error));
    try {
      const opened = await openMicrophone({
        hear(samples) {
          if (mine !== turn || state === 'finishing') return;
          pieces.push(toShort(samples));
          seconds += samples.length / RATE;
          const loudness = Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
          byId('voice-level').style.setProperty('--level', Math.min(1, loudness * 8).toFixed(2));
          if (message === 'voiceSilent' && loudness > 0.01) become('listening');
          else if (state === 'listening') showTime();
          speech.hear(samples);
        },
        silent: () => mine === turn && state === 'listening' && become('listening', 'voiceSilent'),
        lost: () => mine === turn && stop(),
      });
      if (mine !== turn) return opened.close();
      microphone = opened;
      become('listening');
    } catch (error) {
      if (mine !== turn) return;
      turn++;
      console.warn('Opening the microphone failed:', error);
      const problems = { NotAllowedError: 'voiceDenied', NotFoundError: 'voiceNoMicrophone' };
      become('ready', problems[error.name] ?? 'voiceMicrophoneFailed');
    }
  }

  function closeMicrophone() {
    microphone?.close();
    microphone = null;
  }

  function stop() {
    if (state !== 'listening') return;
    closeMicrophone();
    speech.stop();
    become('finishing');
  }

  function finish(words) {
    turn++;
    if (!insert(words)) return become('ready', 'voiceNothing');
    player.src = URL.createObjectURL(toWav(pieces));
    pieces = [];
    become('playing');
  }

  /** The recogniser gave up: keep what it has heard. */
  function fail(error) {
    turn++;
    console.warn('Recognising speech failed:', error);
    closeMicrophone();
    insert(speech.words);
    dropSpeech();
    pieces = [];
    become('ready', 'voiceFailed');
  }

  /** Put what was said at the caret, as one step to undo. False if it was nothing. */
  function insert(words) {
    const { text, places: said } = write(words);
    if (!text) return false;
    const wasTyping = document.activeElement === composer.area;
    places = [];
    composer.area.focus({ preventScroll: true });
    composer.finish();
    const { area } = composer;
    const { value, selectionStart: start, selectionEnd: end } = area;
    const lead = /\S$/.test(value.slice(0, start)) ? ' ' : '';
    const tail = /^[\p{L}\p{N}(]/u.test(value.slice(end)) ? ' ' : '';
    composer.replace(start, end, lead + text + tail);
    reveal();
    known = area.value;
    const by = start + lead.length;
    places = said.map(place => ({ ...place, start: place.start + by, end: place.end + by }));
    if (touch.matches && !wasTyping) area.blur(); // or the soft keyboard would come up
    toast(t('voiceAdded'), {
      name: 'tool',
      label: t('undo'),
      action() {
        area.focus({ preventScroll: true });
        document.execCommand('undo');
      },
    });
    return true;
  }

  // ---- playing ----

  function stopPlaying() {
    player.pause();
    if (player.src) URL.revokeObjectURL(player.src);
    player.removeAttribute('src');
    places = [];
    mark(null);
  }

  /** Mark a word in the text. With `scroll`, go along if the last one was in view. */
  function mark(place, scroll = false) {
    const wasSeen = !marked || inView(measure(marked));
    marked = place;
    if (!place) return marker.clear();
    if (scroll && wasSeen && !inView(measure(place))) {
      const room = editor.getBoundingClientRect();
      composer.area.scrollTop += measure(place).top - room.top - room.height / 3;
    }
    measure(place);
  }

  const measure = ({ start, end }) => marker.measure(composer.area, start, end);

  function inView(line) {
    const room = editor.getBoundingClientRect();
    return line.top >= room.top && line.bottom + line.height <= room.bottom;
  }

  /** Bring the bar and the mark to where the sound is. */
  function keepUp() {
    if (state !== 'playing') return;
    showTime();
    const place = wordAt(places, player.currentTime);
    if (place !== marked) mark(place, !player.paused);
  }

  function goTo(time) {
    player.currentTime = time;
    keepUp();
  }

  function eachFrame() {
    keepUp();
    if (!player.paused && state === 'playing') requestAnimationFrame(eachFrame);
  }
  player.addEventListener('play', eachFrame);
  player.addEventListener('pause', keepUp);
  player.addEventListener('ended', () => {
    player.currentTime = 0;
    showTime();
    mark(null);
  });

  byId('voice-play').addEventListener('click', () => {
    if (player.paused) player.play().catch(error => console.warn('Playing failed:', error));
    else player.pause();
  });
  seek.addEventListener('input', () => goTo(Number(seek.value)));

  // A click on a word that was said goes there, also while it plays.
  editor.addEventListener('click', ({ target }) => {
    const { area } = composer;
    if (state !== 'playing' || target !== area || area.selectionStart !== area.selectionEnd) return;
    const place = wordUnder(places, area.selectionStart);
    if (place) goTo(place.from);
  });

  const markAgain = () => {
    if (marked) measure(marked);
  };
  editor.addEventListener('scroll', markAgain, { capture: true, passive: true });
  new ResizeObserver(markAgain).observe(editor);

  // ---- the controls ----

  function close() {
    const hadFocus = bar.contains(document.activeElement);
    turn++;
    closeMicrophone();
    stopPlaying();
    dropSpeech();
    pieces = [];
    become('closed');
    if (hadFocus) mic.focus();
  }

  mic.hidden = !supported();
  mic.addEventListener('click', () => {
    if (state === 'listening') stop();
    else record();
  });
  byId('voice-go').addEventListener('click', () => {
    if (state === 'offer') download();
    else if (state === 'listening') stop();
    else record();
  });
  byId('voice-close').addEventListener('click', close);
  bar.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !byId('voice-close').hidden) close();
  });

  return {
    /** Say everything again, as in another language. */
    show,

    /** The text has another content than before. */
    textChanged() {
      if (!places.length) return;
      const now = composer.area.value;
      const change = difference(known, now);
      known = now;
      places = follow(places, change);
      if (marked) mark(wordAt(places, player.currentTime));
    },

    /** Another text is about to be opened. A recording goes on, and is written there. */
    leave() {
      if (state === 'playing') close();
    },

    /** The page is about to go: write down what has been heard. */
    rescue() {
      if (state !== 'listening' && state !== 'finishing') return;
      const { words } = speech;
      close();
      insert(words);
    },
  };
}
