// Bangla typing in the text fields of a page. Loaded by content.js into every
// frame where one is used, and by the extension's own first page.

import { attach, attachedTo, Bangla, canAttach } from './web/attach.js';

const DEFAULTS = { bangla: true, off: [], learning: true, predictions: true, learned: '', shortcuts: '' };
/** Fields that are for something other than words. */
const NOT_WORDS = /^(username|email|tel|url|one-time-code|current-password|new-password|postal-code|bday|cc-)/;
const NOT_WORD_KEYS = new Set(['numeric', 'decimal', 'tel', 'email', 'url']);
const LABELS = ['candidates', 'next', 'keep', 'completion', 'shortcut'];
/** How long the name of the language is shown after a switch, in milliseconds. */
const SHOWN = 1200;

const engine = new Bangla();
let api;
let settings = DEFAULTS;
/** Counts the changes of settings that a field cannot follow: it is attached anew. */
let version = 0;
const versions = new WeakMap();
/** What was learned as storage has it, as far as this page knows. */
let stored = '';
let saving = null;

/** `switched` if the user has just turned Bangla on, and is to see that it worked. */
export async function start(extension, switched = false) {
  api = extension;
  settings = { ...DEFAULTS, ...await api.storage.local.get(DEFAULTS) };
  stored = settings.learned;
  api.storage.onChanged.addListener(changed);
  // A field that had the focus before its window did is not always announced, so its keys count too.
  for (const type of ['focusin', 'keydown']) addEventListener(type, e => use(e.composedPath()[0]), true);
  addEventListener('pagehide', saveLearned);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) saveLearned();
  });
  const field = fieldOf(focused());
  if (use(field) && switched && document.hasFocus()) showLanguage(field);
}

function focused() {
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

/** The field that `target` is or is part of, if it is one for words. */
function fieldOf(target) {
  if (!(target instanceof Element)) return null;
  let field = target;
  while (field.parentElement?.isContentEditable) field = field.parentElement;
  if (!canAttach(field) || field.readOnly || field.disabled) return null;
  // The page has Bangla typing of its own there.
  if (field.hasAttribute('data-bangla-typing')) return null;
  if (field.localName === 'input') {
    if (NOT_WORD_KEYS.has(field.inputMode)) return null;
    if (field.autocomplete.split(/\s+/).some(token => NOT_WORDS.test(token))) return null;
  }
  return field;
}

const wanted = () => !settings.off.includes(location.hostname);

/** Make `target` ready for typing, in the language that is on. */
function use(target) {
  const field = fieldOf(target);
  if (!field) return null;
  let keyboard = attachedTo(field);
  if (keyboard && (!wanted() || versions.get(field) !== version)) {
    keyboard.detach();
    keyboard = null;
  }
  // The dictionary is loaded with the first field that needs it.
  if (!keyboard && wanted() && settings.bangla) {
    keyboard = attach(field, {
      engine,
      shortcut: false,
      attributes: false,
      keys: window,
      learning: settings.learning,
      predictions: settings.predictions,
      onLearn: saveLearnedSoon,
      labels: Object.fromEntries(LABELS.map(name => [name, api.i18n.getMessage(name)])),
    });
    versions.set(field, version);
    load();
  }
  if (keyboard) keyboard.enabled = settings.bangla;
  return keyboard;
}

let loading = null;

function load() {
  loading ??= engine.load().then(() => {
    engine.importLearned(stored);
    engine.setShortcuts(settings.shortcuts);
  }, error => {
    loading = null; // the next field tries again
    console.debug('Bangla Keyboard could not load its dictionary:', error);
  });
}

function saveLearnedSoon() {
  saving ??= setTimeout(saveLearned, 1500);
}

function saveLearned() {
  if (saving === null) return;
  clearTimeout(saving);
  saving = null;
  stored = engine.exportLearned();
  api.storage.local.set({ learned: stored }).catch(() => {});
}

function changed(changes, area) {
  if (area !== 'local') return;
  const before = settings;
  settings = { ...settings };
  for (const key of Object.keys(DEFAULTS)) if (changes[key]) settings[key] = changes[key].newValue ?? DEFAULTS[key];
  // Another tab has learned something, or all was forgotten.
  if (changes.learned && settings.learned !== stored) {
    stored = settings.learned;
    if (engine.ready) engine.importLearned(stored);
  }
  if (changes.shortcuts && engine.ready) engine.setShortcuts(settings.shortcuts);
  if (changes.learning || changes.predictions) version++;
  const field = fieldOf(focused());
  if (!field) return;
  use(field);
  if (before.bangla !== settings.bangla && wanted() && document.hasFocus()) showLanguage(field);
}

// ---- the name of the language, where the user is looking ----

let sign = null;
let hiding = null;

function showLanguage(field) {
  if (!sign) {
    sign = document.createElement('bangla-language');
    sign.popover = 'manual';
    const root = sign.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`:host { all: initial; position: fixed; margin: 0; padding: 5px 12px; border: 0; border-radius: 8px;
      background: light-dark(#0b6b52, #62c4a4); color: light-dark(#fff, #10201b); box-shadow: 0 6px 18px rgb(0 0 0 / 20%);
      font: 600 15px/1.5 "Noto Sans Bengali", "Nirmala UI", system-ui, sans-serif; pointer-events: none; }
      :host(:not(:popover-open)) { display: none; }`);
    root.adoptedStyleSheets = [sheet];
    root.append(document.createElement('span'));
    sign.text = root.firstChild;
  }
  sign.text.textContent = api.i18n.getMessage(settings.bangla ? 'bangla' : 'english');
  (field.closest('dialog') ?? document.body ?? document.documentElement).append(sign);
  const scheme = getComputedStyle(field).colorScheme;
  sign.style.colorScheme = scheme === 'normal' ? 'light' : scheme;
  sign.showPopover?.();
  const box = field.getBoundingClientRect();
  const height = sign.offsetHeight;
  const below = box.bottom + 6;
  sign.style.left = `${Math.max(6, Math.min(box.left, innerWidth - sign.offsetWidth - 6))}px`;
  sign.style.top = `${below + height < innerHeight ? below : Math.max(6, box.top - height - 6)}px`;
  clearTimeout(hiding);
  hiding = setTimeout(() => sign.remove(), SHOWN);
}
