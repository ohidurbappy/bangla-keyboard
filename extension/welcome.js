// The page that opens after installation, and from "How to type" in the popup.
// Content scripts stay out of the extension's own pages, so it starts the
// typing itself, the same way as they do.

import { start } from './main.js';

const api = globalThis.browser ?? globalThis.chrome;
const t = name => api.i18n.getMessage(name);

document.documentElement.lang = api.i18n.getUILanguage();
for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
for (const el of document.querySelectorAll('[data-placeholder]')) el.placeholder = t(el.dataset.placeholder);

const keys = (await api.commands.getAll()).find(command => command.name === 'toggle')?.shortcut;
if (keys) {
  const shown = document.getElementById('shortcut');
  shown.replaceChildren(...keys.split('+').map(key => Object.assign(document.createElement('kbd'), { textContent: key })));
  shown.hidden = document.getElementById('shortcut-does').hidden = false;
}

// ---- text shortcuts: stored as the engine takes them, one "letters, tab, text" a line ----

const form = document.getElementById('shortcut-add');
const list = document.getElementById('shortcut-list');
let shortcuts = new Map();

const read = lines => new Map(lines.split('\n').filter(line => line.includes('\t')).map(line => line.split('\t')));
const save = () => api.storage.local.set({ shortcuts: [...shortcuts].map(([letters, text]) => `${letters}\t${text}\n`).join('') });

function showShortcuts() {
  list.replaceChildren(...[...shortcuts].map(([letters, text]) => {
    const item = document.createElement('li');
    const remove = Object.assign(document.createElement('button'), { type: 'button', textContent: '×' });
    remove.title = api.i18n.getMessage('shortcutRemove', [letters]);
    remove.setAttribute('aria-label', remove.title);
    remove.addEventListener('click', () => {
      shortcuts.delete(letters);
      save();
    });
    item.append(
      Object.assign(document.createElement('code'), { textContent: letters }),
      Object.assign(document.createElement('span'), { textContent: text, title: text, lang: 'bn' }),
      remove,
    );
    return item;
  }));
}

form.elements.text.placeholder = t('shortcutExample');
form.elements.letters.setAttribute('aria-label', t('shortcutLetters'));
form.elements.text.setAttribute('aria-label', t('shortcutText'));
form.addEventListener('submit', e => {
  e.preventDefault();
  // One line: a line break in it would be a key in the page it is written into.
  const text = form.elements.text.value.replace(/\s+/g, ' ').trim();
  if (!text) return;
  shortcuts.set(form.elements.letters.value, text);
  shortcuts = new Map([...shortcuts].sort(([a], [b]) => (a < b ? -1 : 1)));
  save();
  form.reset();
  form.elements.letters.focus();
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.shortcuts) return;
  shortcuts = read(changes.shortcuts.newValue ?? '');
  showShortcuts();
});
shortcuts = read((await api.storage.local.get({ shortcuts: '' })).shortcuts);
showShortcuts();

// "Text shortcuts" in the popup leads to their part of the page.
if (location.hash === '#shortcuts') form.elements.letters.focus();
else document.getElementById('try').focus();
start(api);
