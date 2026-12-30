// The page of tools. All of them work without the dictionary, so it is not loaded.

import { Bangla } from './bangla.js';
import { insert, nameOf, setUpBijoy } from './bijoy.js';
import { datesOf, today } from './dates.js';
import { DocxError, docxToUnicode } from './docx.js';
import { defaultLanguage, t, translate } from './i18n.js';
import * as store from './store.js';
import { copyText, saveFile, toast } from './ui.js';
import { keepUpToDate } from './updates.js';

const byId = id => document.getElementById(id);
const engine = new Bangla();
let loaded = false;

// ---- results: a name, a text, and a button that copies it ----

/** @returns {(texts: Record<string, string>, missing?: Record<string, string>) => void} */
function results(list, names) {
  const template = byId('result');
  for (const name of names) {
    const row = template.content.cloneNode(true);
    row.querySelector('dt').id = `name-${name}`;
    row.querySelector('dt').dataset.t = name;
    row.querySelector('dd').id = `value-${name}`;
    const button = row.querySelector('button');
    button.id = `copy-${name}`;
    button.setAttribute('aria-labelledby', `${button.id} name-${name}`);
    button.addEventListener('click', () => copyText(byId(`value-${name}`).textContent));
    list.append(row);
  }
  return (texts, missing = {}) => {
    for (const name of names) {
      const value = byId(`value-${name}`);
      value.textContent = texts?.[name] || missing[name] || '–';
      value.classList.toggle('missing', !texts?.[name]);
      byId(`copy-${name}`).disabled = !texts?.[name];
    }
  };
}

// ---- numbers ----

const showNumbers = results(byId('number-results'), ['commasBangla', 'commasEnglish', 'inWords', 'inTaka']);

function refreshNumber() {
  if (!loaded) return;
  const text = byId('number').value.trim();
  const number = text ? engine.number(text, byId('lakh').checked) : null;
  byId('number-problem').hidden = !text || Boolean(number);
  showNumbers(
    number && { commasBangla: number.bangla, commasEnglish: number.english, inWords: number.words, inTaka: number.taka },
    number ? { inWords: t('noWords'), inTaka: t(number.words ? 'noTaka' : 'noWords') } : {},
  );
}
byId('number').addEventListener('input', refreshNumber);
for (const radio of document.querySelectorAll('[name=lakh]')) radio.addEventListener('change', refreshNumber);

function changeDigits(bangla) {
  const area = byId('digits');
  if (!loaded) return;
  const changed = engine.digits(area.value, bangla);
  if (changed === area.value) return toast(t(area.value.trim() ? 'noDigits' : 'nothing'), { name: 'digits' });
  const { scrollTop } = area;
  area.setSelectionRange(0, area.value.length);
  insert(area, changed);
  area.scrollTop = scrollTop;
}
byId('digits-bangla').addEventListener('click', () => changeDigits(true));
byId('digits-english').addEventListener('click', () => changeDigits(false));
byId('digits-copy').addEventListener('click', () => {
  const { value } = byId('digits');
  if (value.trim()) copyText(value);
  else toast(t('nothing'), { name: 'copy' });
});

// ---- dates ----

const showDates = results(byId('date-results'), ['banglaDate', 'gregorianDate', 'weekday', 'bothDates']);
/** Until a day is chosen it is today, even if the page stays open past midnight. */
let isToday = true;

const two = n => String(n).padStart(2, '0');

function isoToday() {
  const { year, month, day } = today();
  return `${year}-${two(month)}-${two(day)}`;
}

function refreshDate() {
  if (isToday) byId('date').value = isoToday();
  byId('date-today').disabled = isToday;
  if (!loaded) return;
  const [year, month, day] = byId('date').value.split('-').map(Number);
  const dates = day ? datesOf(engine, { year, month, day }) : null;
  byId('date-problem').hidden = Boolean(dates);
  byId('date-early').hidden = !dates || Boolean(dates.bangla);
  showDates(dates && {
    banglaDate: dates.bangla, gregorianDate: dates.gregorian, weekday: dates.weekday, bothDates: dates.bangla && dates.both,
  });
}
byId('date').addEventListener('input', () => {
  isToday = false;
  refreshDate();
});
byId('date-today').addEventListener('click', () => {
  isToday = true;
  byId('date').focus();
  refreshDate();
});

function followToday() {
  if (isToday && byId('date').value !== isoToday()) refreshDate();
}
function waitForMidnight() {
  const now = new Date();
  setTimeout(() => {
    followToday();
    waitForMidnight();
  }, new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) - now);
}
waitForMidnight();
// Timers stand still while the computer sleeps.
document.addEventListener('visibilitychange', followToday);
addEventListener('focus', followToday);
byId('date-results').addEventListener('click', followToday, { capture: true }); // before it is copied

// ---- Word files ----

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Not more than the memory of a page holds twice, with what the file unpacks to. */
const LARGEST_DOCX = 400 * 2 ** 20;
const DOCX_PROBLEMS = {
  notWord: 'docxNotWord',
  oldWord: 'docxOld',
  unsupported: 'docxUnsupported',
  damaged: 'docxDamaged',
  tooLarge: 'docxTooLarge',
};
/** The file last chosen: its `name`, the `file`, the `font` asked for, and then a `result` or a `problem`. */
let docx = null;

function docxFont() {
  return (byId('docx-font').value || byId('docx-other').value).trim() || 'Nikosh';
}

function showDocx() {
  const say = (id, message) => {
    byId(id).hidden = !message;
    // Only on a change, because screen readers read it out.
    if (message && byId(id).textContent !== message) byId(id).textContent = message;
  };
  const { name, font, result, problem } = docx ?? {};
  const made = result?.file ? result : null;
  let state = '';
  if (made) state = t('docxDone', { name, n: made.paragraphs, from: made.fonts.join(', '), font });
  else if (result) state = t('docxNone', { name });
  else if (docx && !problem) state = t('docxWorking', { name });
  say('docx-state', state);
  byId('docx-result').hidden = !state;
  byId('docx-result').classList.toggle('working', Boolean(state) && !result);
  byId('docx-save').hidden = !made;
  say('docx-kept', made?.fields ? t('docxFields', { n: made.fields }) : '');
  const unknown = made?.unknown.slice(0, 40).map(nameOf).join('  ');
  say('docx-unknown', unknown ? t('unknown', { list: unknown }) : '');
  say('docx-problem', problem ? t(problem) : '');
}

/** Convert `file`, or without one the file last chosen again, which is for another font. */
async function convertDocx(file = docx?.file) {
  if (!file) return;
  const mine = { name: file.name, file, font: docxFont(), bytes: file === docx?.file ? docx.bytes : null };
  docx = mine;
  showDocx();
  if (!loaded) return; // `refresh` comes back to it
  try {
    if (file.size > LARGEST_DOCX) throw new DocxError('tooLarge');
    mine.bytes ??= new Uint8Array(await file.arrayBuffer());
    mine.result = await docxToUnicode(engine, mine.bytes, mine.font);
  } catch (error) {
    if (!(error instanceof DocxError)) console.warn('Converting the Word file failed:', error);
    mine.problem = DOCX_PROBLEMS[error.code] ?? 'docxFailed';
  }
  // Unless another file was chosen in the meantime.
  if (docx === mine) showDocx();
}

byId('docx-choose').addEventListener('click', () => byId('docx-file').click());
byId('docx-file').addEventListener('change', e => {
  const [file] = e.target.files;
  e.target.value = ''; // or the same file could not be chosen again
  convertDocx(file);
});
byId('docx-save').addEventListener('click', () => {
  if (!docx?.result?.file) return;
  const [, name, ending = '.docx'] = docx.name.match(/^(.*?)(\.\w+)?$/s);
  // Templates and files with macros have types of their own, which the ending tells well enough.
  const type = ending.toLowerCase() === '.docx' ? DOCX_TYPE : 'application/octet-stream';
  saveFile(`${name} (Unicode)${ending}`, docx.result.file, type);
});

function chooseDocxFont() {
  byId('docx-other').hidden = byId('docx-font').value !== '';
  store.set('docxFont', docxFont());
  if (docx && docx.font !== docxFont()) convertDocx();
}
byId('docx-font').addEventListener('change', () => {
  chooseDocxFont();
  if (!byId('docx-other').hidden) byId('docx-other').focus();
});
byId('docx-other').addEventListener('change', chooseDocxFont);
{
  const font = store.get('docxFont');
  const listed = [...byId('docx-font').options].some(option => option.value === font);
  if (font) byId('docx-font').value = listed ? font : '';
  if (font && !listed) byId('docx-other').value = font;
  byId('docx-other').hidden = byId('docx-font').value !== '';
}

// A file dropped anywhere on the converter is meant for it, and is not to be opened in place of the page.
{
  const section = byId('section-bijoy');
  const withFile = e => byId('to-unicode').checked && e.dataTransfer?.types.includes('Files');
  const over = on => byId('docx').classList.toggle('over', on);
  for (const type of ['dragenter', 'dragover']) {
    section.addEventListener(type, e => {
      if (!withFile(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      over(true);
    }, { capture: true });
  }
  section.addEventListener('dragleave', e => {
    if (!section.contains(e.relatedTarget)) over(false);
  });
  section.addEventListener('drop', e => {
    over(false);
    if (!withFile(e)) return;
    e.preventDefault();
    e.stopPropagation(); // the box for text would look for text in it
    byId('docx').scrollIntoView({ block: 'nearest' });
    convertDocx(e.dataTransfer.files[0]);
  }, { capture: true });
}

// ---- sections ----

const SECTIONS = ['bijoy', 'numbers', 'date'];

function showSection() {
  const wanted = location.hash.slice(1);
  const current = SECTIONS.includes(wanted) ? wanted : SECTIONS[0];
  for (const name of SECTIONS) {
    byId(`section-${name}`).hidden = name !== current;
    const link = document.querySelector(`.sections [href="#${name}"]`);
    if (name === current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  scrollTo(0, 0);
}
addEventListener('hashchange', showSection);

// ---- settings, which are made in the editor ----

const refreshBijoy = setUpBijoy(engine, () => loaded);

function refresh() {
  refreshBijoy();
  // Chosen before the engine was there, or shown in the language of before.
  if (loaded && docx && !docx.result && !docx.problem && !docx.bytes) convertDocx();
  else showDocx();
  refreshNumber();
  refreshDate();
}

function applySettings() {
  const { theme, lang, size } = { theme: 'system', lang: defaultLanguage(), size: 22, ...store.getJson('settings') };
  window.applyTheme(theme);
  translate(lang);
  document.documentElement.style.setProperty('--text-size', `${size / 16}rem`);
  refresh();
}
store.onForeignChange(key => {
  if (key === 'settings') applySettings();
});
addEventListener('pageshow', e => {
  if (e.persisted) applySettings(); // brought back as it was left
});

async function load() {
  byId('load-problem').hidden = true;
  try {
    await engine.loadTools();
    loaded = true;
    refresh();
  } catch (error) {
    console.warn('Loading the engine failed:', error);
    byId('load-problem').hidden = false;
  }
}
byId('load-again').addEventListener('click', load);

showSection();
applySettings();
window.toolsStarted = true; // for recover.js
// The worker fetches everything for working offline, the dictionary too, so it comes last.
load().then(() => keepUpToDate(apply => {
  toast(t('update'), { name: 'update', label: t('reload'), action: apply, sticky: true });
}));
