// Shortcuts of the user's own, such as `addr` for an address: where they are
// kept, and the dialog that lists them. The engine puts their text first among
// the suggestions.

import { attach } from './attach.js';
import { t } from './i18n.js';
import { icon } from './picker.js';
import * as store from './store.js';

const byId = id => document.getElementById(id);

const KEY = 'shortcuts';
const MOST = 500;
const LETTERS = /^[A-Za-z]{1,20}$/;
const LONGEST = 500;

/**
 * The text by its letters, from lines of the letters, a tab and the text. The
 * rules are those of crates/bangla-core/src/shortcuts.rs, which has the last word.
 * @returns {Map<string, string>} in the order of the letters
 */
export function parse(lines) {
  const all = new Map();
  for (const line of lines.split('\n')) {
    const tab = line.indexOf('\t');
    const letters = line.slice(0, Math.max(tab, 0));
    const text = line.slice(tab + 1).trim();
    if (!LETTERS.test(letters) || !text || [...text].length > LONGEST || /\p{Cc}/u.test(text)) continue;
    if (all.size < MOST || all.has(letters)) all.set(letters, text);
  }
  return new Map([...all].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** @param {Map<string, string>} all */
export const format = all => [...all].map(([letters, text]) => `${letters}\t${text}\n`).join('');

/**
 * @param {import('./bangla.js').Bangla} engine
 * @returns {{load(): void, lines(): string, merge(lines: string): boolean, open(): void}}
 */
export function setUpShortcuts(engine) {
  const dialog = byId('shortcuts');
  const form = byId('shortcut-form');
  const letters = byId('shortcut-letters');
  const text = byId('shortcut-text');
  const list = byId('shortcut-list');
  const problem = byId('shortcut-problem');
  let all = parse(store.get(KEY) ?? '');
  /** Bangla typing in the field for the text, while the dialog is open. */
  let typing = null;

  function use() {
    if (engine.ready) engine.setShortcuts(format(all));
  }

  /** False if storage is full: they then last as long as the page. */
  function keep() {
    const kept = all.size ? store.set(KEY, format(all)) : (store.remove(KEY), true);
    use();
    show();
    return kept;
  }

  function show() {
    if (!dialog.open) return;
    list.replaceChildren(...[...all].map(row));
    byId('shortcuts-empty').hidden = all.size > 0;
    showButton();
  }

  function row([name, written]) {
    const item = document.createElement('li');
    const choose = Object.assign(document.createElement('button'), { className: 'shortcut', type: 'button' });
    choose.dataset.letters = name;
    choose.append(
      Object.assign(document.createElement('code'), { textContent: name }),
      Object.assign(document.createElement('span'), { textContent: written, lang: 'bn' }),
    );
    const remove = Object.assign(document.createElement('button'), {
      className: 'icon-button', type: 'button', title: t('removeShortcut', { letters: name }),
    });
    remove.setAttribute('aria-label', remove.title);
    remove.dataset.remove = name;
    remove.append(icon('i-delete'));
    item.append(choose, remove);
    return item;
  }

  function showButton() {
    byId('shortcut-save').textContent = t(all.has(letters.value) ? 'change' : 'add');
  }

  function say(message) {
    problem.hidden = !message;
    // Only on a change, because screen readers read it out.
    if (problem.textContent !== message) problem.textContent = message;
  }

  letters.addEventListener('input', () => {
    say('');
    showButton();
  });
  text.addEventListener('input', () => say(''));

  form.addEventListener('submit', e => {
    e.preventDefault();
    typing?.finish();
    const [name, written] = [letters.value.trim(), text.value.trim()];
    const read = parse(`${name}\t${written}`);
    if (!LETTERS.test(name)) {
      say(t('lettersOnly'));
      letters.focus();
    } else if (!read.size) {
      text.focus(); // empty, as nothing else can be typed that is no text
    } else if (all.size >= MOST && !all.has(name)) {
      say(t('shortcutsFull', { n: MOST }));
    } else {
      all = parse(format(all) + format(read));
      const kept = keep();
      form.reset();
      showButton();
      say(kept ? '' : t('shortcutsNotKept'));
      letters.focus();
      list.querySelector(`[data-letters="${name}"]`)?.scrollIntoView({ block: 'nearest' });
    }
  });

  list.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const name = button.dataset.letters ?? button.dataset.remove;
    const empty = !letters.value && !text.value;
    // What is removed goes back into the fields, from where it can be added again.
    if (button.dataset.letters || empty || letters.value === name) {
      letters.value = name;
      text.value = all.get(name);
    }
    say('');
    if (button.dataset.letters) {
      showButton();
      text.focus();
      return;
    }
    const next = button.closest('li').nextElementSibling?.querySelector('[data-remove]').dataset.remove;
    all.delete(name);
    if (!keep()) say(t('shortcutsNotKept'));
    (list.querySelector(`[data-remove="${next}"]`) ?? byId('shortcut-save')).focus();
  });

  dialog.addEventListener('close', () => {
    typing?.detach();
    typing = null;
    form.reset();
    say('');
  });

  return {
    /** Take what storage has: when the engine is ready, and when another tab has changed them. */
    load() {
      all = parse(store.get(KEY) ?? '');
      use();
      show();
    },

    lines: () => format(all),

    /** Add those of a backup. Where both have the letters, the text that is here stays. False if storage is full. */
    merge(lines) {
      const ours = format(all);
      all = parse(ours + lines + ours);
      return keep();
    },

    open() {
      dialog.showModal();
      show();
      const labels = Object.fromEntries(['candidates', 'next', 'keep', 'completion', 'shortcut'].map(name => [name, t(name)]));
      typing = attach(text, { engine, learning: false, predictions: false, labels });
    },
  };
}
