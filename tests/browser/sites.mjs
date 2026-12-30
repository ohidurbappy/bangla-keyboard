// Tries the extension on the editors that websites are built with, as their
// makers show them. It needs the internet and the sites change, so this is
// not one of the tests: run it by hand after changing web/rich.js.
//
//   node packaging/extension/build.mjs && node tests/browser/sites.mjs [folder for pictures] [name ...]

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serve, withBrowser } from './browser.mjs';

const [pictures, ...only] = process.argv.slice(2);
const extension = join(ROOT, 'dist/extension');
const server = await serve();
const EDITORS = `${server.url}tests/browser/pages/editors.html`;

/** `field` finds the editor; `frame` the iframe it is in, if any. */
const SITES = [
  { name: 'lexical', url: 'https://playground.lexical.dev/', field: '.ContentEditable__root' },
  { name: 'prosemirror', url: 'https://prosemirror.net/examples/basic/', field: '.ProseMirror' },
  { name: 'draft', url: 'https://draftjs.org/', field: '.public-DraftEditor-content' },
  { name: 'slate', url: 'https://www.slatejs.org/examples/richtext', field: '[data-slate-editor]' },
  { name: 'quill', url: EDITORS, field: '.ql-editor' },
  { name: 'ckeditor', url: EDITORS, field: '.ck-editor__editable' },
  { name: 'trix', url: EDITORS, field: 'trix-editor' },
  { name: 'tinymce', url: EDITORS, frame: 'iframe.tox-edit-area__iframe', field: 'body' },
  { name: 'tiptap', url: EDITORS, field: '.tiptap' },
  { name: 'codemirror', url: 'https://codemirror.net/', field: '.cm-content' },
  { name: 'github', url: 'https://github.com/search', field: 'input[type=text], input[name=q], textarea', plain: true },
  { name: 'youtube', url: 'https://www.youtube.com/', field: 'input[name=search_query]', plain: true },
  { name: 'bing', url: 'https://www.bing.com/', field: '#sb_form_q', plain: true },
];

const sleep = ms => new Promise(done => setTimeout(done, ms));
/**
 * Milliseconds between two keys. Nobody types this fast, but PACE=0 is no test: Trix draws once a frame, and keys
 * that come faster than frames find text that is not drawn yet.
 */
const PACE = Number(process.env.PACE ?? 30);

async function tryOut(page, site) {
  if (PACE) {
    const press = page.press.bind(page);
    page.press = async (...args) => {
      await press(...args);
      await sleep(PACE);
    };
  }
  const doc = site.frame ? `document.querySelector(${JSON.stringify(site.frame)}).contentDocument` : 'document';
  const field = `${doc}.querySelector(${JSON.stringify(site.field)})`;
  const text = () => page.eval(`(e => (e.setSelectionRange ? e.value : e.innerText).replaceAll('\\u00a0', ' '))(${field})`);
  await page.goto(site.url).catch(() => {}); // some never finish loading
  await page.until(`(() => { try { return Boolean(${field}); } catch { return false; } })()`, 30000);
  await sleep(1500);
  // The extension's first page has opened in front of this one, and a tab at the back draws nothing.
  await page.send('Page.bringToFront');
  // The caret to the end of what is there, and a line of our own.
  await page.eval(`(field => {
    field.scrollIntoView({ block: 'end' });
    field.focus();
    if (field.setSelectionRange) return field.setSelectionRange(field.value.length, field.value.length);
    const selection = field.ownerDocument.getSelection();
    selection.selectAllChildren(field);
    selection.collapseToEnd();
  })(${field})`);
  await sleep(300);
  if (!site.plain) await page.press('Enter');
  await sleep(200);
  const before = await text();
  const results = {};
  const typed = async () => {
    await sleep(400);
    return (await text()).slice(site.plain ? 0 : before.trimEnd().length).trim();
  };

  await page.type('ami tomake bhalobashi. ');
  results.sentence = await typed();
  await page.type('bhalo');
  await sleep(200);
  if (pictures) writeFileSync(join(pictures, `${site.name}.png`), await page.picture());
  await page.press('2');
  await page.press(' ');
  await page.type('kemon ');
  await page.press('Backspace');
  await page.press('Backspace');
  await page.type('n ');
  results.more = (await typed()).slice(results.sentence.length).trim();
  if (!site.plain) {
    await page.type('tumi');
    await page.press('Enter');
    await page.type('ami');
    await page.press('Tab');
    results.lines = (await typed()).split('\n').map(line => line.trim()).filter(Boolean).slice(-2).join(' / ');
  }
  return results;
}

if (pictures) mkdirSync(pictures, { recursive: true });
const args = [`--load-extension=${extension}`, `--disable-extensions-except=${extension}`, '--disable-features=DisableLoadExtensionCommandLineSwitch'];
for (const site of SITES.filter(site => !only.length || only.includes(site.name))) {
  await withBrowser(async page => {
    try {
      const { sentence, more, lines } = await tryOut(page, site);
      const good = sentence === 'আমি তোমাকে ভালোবাসি।' && /^\S+ কেমন$/.test(more) && (lines === undefined || /তুমি \/ আমি$/.test(lines));
      console.log(`${good ? 'ok  ' : 'FAIL'} ${site.name}: ${JSON.stringify(sentence)} ${JSON.stringify(more)} ${JSON.stringify(lines ?? '')}`);
    } catch (error) {
      console.log(`??   ${site.name}: ${error.message.split('\n')[0]}`);
    }
    const lines = page.log.filter(line => /bangla|^BT/i.test(line));
    if (lines.length) console.log(`     ${lines.join('\n     ')}`);
  }, { args, width: 1200, height: 900 }).catch(error => console.log(`??   ${site.name}: ${error.message}`));
}
server.close();
