// A Word file made here, converted as the page of tools does it, and looked into.
// Needs web/bangla.wasm: `cargo run -p xtask` builds it. Run with: node --test "tests/js/*.test.mjs"

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Bangla } from '../../web/bangla.js';
import { DocxError, docxToUnicode } from '../../web/docx.js';
import { contentOf, readZip, writeZip } from '../../web/zip.js';

const engine = new Bangla();
await engine.loadTools();

const bytes = text => new TextEncoder().encode(text);
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

const types = `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>
<Override PartName="/word/document.xml" ContentType="${TYPE}.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/>
<Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
<Override PartName="/word/header1.xml" ContentType="${TYPE}.header+xml"/>
<Override PartName="/word/footer1.xml" ContentType="${TYPE}.footer+xml"/>
<Override PartName="/word/footnotes.xml" ContentType="${TYPE}.footnotes+xml"/>
<Override PartName="/word/glossary/document.xml" ContentType="${TYPE}.document.glossary+xml"/>
<Override PartName="/word/glossary/styles.xml" ContentType="${TYPE}.styles+xml"/>
</Types>`;

// The font comes from the theme, as in a document of somebody who made SutonnyMJ the font of the text.
const theme = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme name="Office">
<a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
<a:minorFont><a:latin typeface="SutonnyMJ"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont>
</a:fontScheme></a:themeElements></a:theme>`;

const styles = `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr>
<w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi" w:cstheme="minorBidi"/><w:sz w:val="28"/><w:szCs w:val="22"/>
</w:rPr></w:rPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style>
<w:style w:type="character" w:styleId="English"><w:name w:val="English"/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr></w:style>
</w:styles>`;

const text = (bijoy, props = '') => `<w:r>${props}<w:t xml:space="preserve">${bijoy}</w:t></w:r>`;
const cell = bijoy => `<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr><w:p>${text(bijoy)}</w:p></w:tc>`;
const body = `<w:p w:rsidR="00A1"><w:pPr><w:pStyle w:val="Heading1"/></w:pPr>${text('evsjv‡`k')}</w:p>
<w:p>${text('Avgvi †mvbvi ')}<w:proofErr w:type="spellStart"/>${text('evs', '<w:rPr><w:b/><w:color w:val="C00000"/></w:rPr>')}${text('jv')}<w:proofErr w:type="spellEnd"/>${
  text(' (Bangladesh &amp; Co.)', '<w:rPr><w:rStyle w:val="English"/></w:rPr>')}</w:p>
<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/></w:tblPr><w:tr>${cell('XvKv')}${cell('KZ…©cÿ')}</w:tr></w:tbl>
<w:p><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="1" cy="1"/></wp:inline></w:drawing></w:r></w:p>
<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>`;
const document = `${HEAD}<w:document ${W}><w:body>${body}</w:body></w:document>`;

const field = (code, result) => '<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
  + `<w:r><w:instrText xml:space="preserve"> ${code} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`
  + `${text(result)}<w:r><w:fldChar w:fldCharType="end"/></w:r>`;
const footer = `${HEAD}<w:ftr ${W}><w:p><w:pPr><w:jc w:val="center"/></w:pPr>${text('c„ôv ')}${field('PAGE', '12')}</w:p></w:ftr>`;
const header = `${HEAD}<w:hdr ${W}><w:p>${text('cÖ¯‘Z')}</w:p></w:hdr>`;
const footnotes = `${HEAD}<w:footnotes ${W}><w:footnote w:id="1"><w:p>${text('AvšÍR©vwZK')}</w:p></w:footnote></w:footnotes>`;
const glossary = `${HEAD}<w:glossaryDocument ${W}><w:docParts><w:docPart><w:docPartBody><w:p>${text('Avgvi')}</w:p></w:docPartBody></w:docPart></w:docParts></w:glossaryDocument>`;

let seed = 88172645;
const picture = Uint8Array.from({ length: 3000 }, () => {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return seed & 0xff;
});

const FILES = {
  '[Content_Types].xml': types,
  '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>`,
  'word/document.xml': document,
  'word/styles.xml': styles,
  'word/theme/theme1.xml': theme,
  'word/header1.xml': header,
  'word/footer1.xml': footer,
  'word/footnotes.xml': footnotes,
  'word/media/image1.png': picture,
  'word/glossary/document.xml': glossary,
  'word/glossary/styles.xml': styles,
};

const zipOf = (files = FILES) =>
  writeZip(Object.entries(files).map(([name, content]) => ({ name, content: typeof content === 'string' ? bytes(content) : content })));

async function unzip(zip) {
  const files = {};
  for (const entry of readZip(zip)) files[entry.name] = await contentOf(entry);
  return files;
}
const read = content => new TextDecoder().decode(content);
/** What somebody reads: the text of each paragraph. */
const paragraphs = xml => [...xml.matchAll(/<w:p[ >].*?<\/w:p>/gs)]
  .map(([p]) => [...p.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(t => t[1]).join(''))
  .filter(Boolean);

/** Fails unless every tag is closed by its own. */
function assertWellFormed(xml) {
  const open = [];
  for (const [tag, closing, name, empty] of xml.matchAll(/<(\/?)([\w:.-]+)(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(\/?)>/g)) {
    if (closing) assert.equal(open.pop(), name, tag);
    else if (!empty) open.push(name);
  }
  assert.deepEqual(open, []);
  assert.equal(xml.replace(/<\?xml[^>]*\?>/, '').replace(/<\/?[\w:.-]+(?:\s+[\w:.-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*\/?>/g, '').includes('<'), false);
}

const fails = code => error => error instanceof DocxError && error.code === code;

test('a Word file comes out in Unicode, and the same in all else', async () => {
  const zip = await zipOf();
  const steps = [];
  const result = await docxToUnicode(engine, zip, 'Nikosh', (done, of) => steps.push(`${done}/${of}`));
  assert.deepEqual({ ...result, file: null }, { file: null, paragraphs: 7, fields: 1, fonts: ['SutonnyMJ'], unknown: [] });
  assert.deepEqual(steps, ['0/4', '1/4', '2/4', '3/4']);

  const [before, after] = [readZip(zip), readZip(result.file)];
  assert.deepEqual(after.map(entry => entry.name), Object.keys(FILES));
  const changed = ['word/document.xml', 'word/header1.xml', 'word/footer1.xml', 'word/footnotes.xml'];
  for (const [i, entry] of after.entries()) {
    // Not unpacked and packed again, but the very bytes.
    if (!changed.includes(entry.name)) assert.deepEqual(entry.raw, before[i].raw, entry.name);
  }
  const files = await unzip(result.file);
  for (const name of changed) assertWellFormed(read(files[name]));

  const out = read(files['word/document.xml']);
  assert.deepEqual(paragraphs(out), ['বাংলাদেশ', 'আমার সোনার বাংলা (Bangladesh &amp; Co.)', 'ঢাকা', 'কর্তৃপক্ষ']);
  const nikosh = '<w:rFonts w:ascii="Nikosh" w:hAnsi="Nikosh" w:cs="Nikosh"/>';
  // The heading is bold and 18 points by its style, the text 14 points, and both stay so.
  assert.ok(out.includes(`<w:p w:rsidR="00A1"><w:pPr><w:pStyle w:val="Heading1"/><w:rPr>${nikosh}<w:bCs/><w:szCs w:val="36"/></w:rPr></w:pPr>`
    + `<w:r><w:rPr>${nikosh}<w:bCs/><w:szCs w:val="36"/></w:rPr><w:t xml:space="preserve">বাংলাদেশ</w:t></w:r></w:p>`));
  // Word had cut the word in two for its spelling, and the first half is bold and red.
  assert.ok(out.includes(`<w:r><w:rPr>${nikosh}<w:b/><w:bCs/><w:color w:val="C00000"/><w:szCs w:val="28"/></w:rPr><w:t xml:space="preserve">বাং</w:t></w:r>`
    + `<w:r><w:rPr>${nikosh}<w:szCs w:val="28"/></w:rPr><w:t xml:space="preserve">লা</w:t></w:r><w:proofErr w:type="spellEnd"/>`
    + '<w:r><w:rPr><w:rStyle w:val="English"/></w:rPr><w:t xml:space="preserve"> (Bangladesh &amp; Co.)</w:t></w:r>'));
  // All that is no text is where it was.
  const strip = xml => xml.replace(/<w:rPr>.*?<\/w:rPr>/g, '').replace(/<w:pPr><\/w:pPr>/g, '').replace(/>[^<]+</g, '><');
  assert.equal(strip(out), strip(document));
  assert.ok(out.startsWith(HEAD) && out.endsWith('<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>'));

  assert.deepEqual(paragraphs(read(files['word/header1.xml'])), ['প্রস্তুত']);
  assert.deepEqual(paragraphs(read(files['word/footnotes.xml'])), ['আন্তর্জাতিক']);
  // The number of the page is Word's to write, and its font makes the digits Bangla.
  const foot = read(files['word/footer1.xml']);
  assert.deepEqual(paragraphs(foot), ['পৃষ্ঠা 12']);
  assert.ok(foot.includes('<w:instrText xml:space="preserve"> PAGE </w:instrText>'));
  assert.ok(foot.includes('<w:r><w:t xml:space="preserve">12</w:t></w:r>'));

  // Done once more, there is nothing left to do.
  const again = await docxToUnicode(engine, result.file, 'Nikosh');
  assert.deepEqual(again, { file: null, paragraphs: 0, fields: 1, fonts: [], unknown: [] });
});

test('the font is the one asked for', async () => {
  const result = await docxToUnicode(engine, await zipOf(), 'Kalpurush & "Co" <1>');
  const out = read((await unzip(result.file))['word/header1.xml']);
  const name = 'Kalpurush &amp; &quot;Co&quot; &lt;1&gt;';
  assert.ok(out.includes(`<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:cs="${name}"/>`));
  assertWellFormed(out);
});

test('a file without Bijoy is left alone', async () => {
  const english = { ...FILES, 'word/theme/theme1.xml': theme.replace('SutonnyMJ', 'Calibri') };
  const result = await docxToUnicode(engine, await zipOf(english), 'Nikosh');
  assert.deepEqual(result, { file: null, paragraphs: 0, fields: 0, fonts: [], unknown: [] });
  // Nor one that is Unicode already.
  const unicode = { ...FILES, 'word/document.xml': document.replaceAll('evsjv', 'বাংলা') };
  const out = read((await unzip((await docxToUnicode(engine, await zipOf(unicode), 'Nikosh')).file))['word/document.xml']);
  assert.ok(out.includes('<w:r><w:t xml:space="preserve">বাংলা‡`k</w:t></w:r>'));
});

test('finds the document where the file says it is', async () => {
  const { 'word/document.xml': _, ...rest } = FILES;
  const moved = { ...rest, '[Content_Types].xml': types.replace('/word/document.xml', '/word/Document2.xml'), 'word/document2.xml': document };
  const result = await docxToUnicode(engine, await zipOf(moved), 'Nikosh');
  assert.equal(result.paragraphs, 7);
  assert.deepEqual(paragraphs(read((await unzip(result.file))['word/document2.xml'])).slice(0, 1), ['বাংলাদেশ']);
  // Without a list of what is what, the usual names are tried.
  const bare = { ...FILES, '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>` };
  assert.equal((await docxToUnicode(engine, await zipOf(bare), 'Nikosh')).paragraphs, 7);
});

test('says why a file cannot be converted', async () => {
  const old = Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0);
  await assert.rejects(docxToUnicode(engine, old, 'Nikosh'), fails('oldWord'));
  await assert.rejects(docxToUnicode(engine, bytes('{\\rtf1 Avgvi}'), 'Nikosh'), fails('notWord'));
  await assert.rejects(docxToUnicode(engine, new Uint8Array(), 'Nikosh'), fails('notWord'));
  await assert.rejects(docxToUnicode(engine, await zipOf({ 'mimetype': 'application/epub+zip' }), 'Nikosh'), fails('notWord'));
  const sheet = { '[Content_Types].xml': types.replaceAll('/word/', '/xl/'), 'xl/workbook.xml': '<workbook/>' };
  await assert.rejects(docxToUnicode(engine, await zipOf(sheet), 'Nikosh'), fails('notWord'));

  const zip = await zipOf();
  await assert.rejects(docxToUnicode(engine, zip.subarray(0, zip.length - 100), 'Nikosh'), fails('damaged'));
  const utf16 = new Uint8Array(new Uint16Array([0xfeff, ...[...document].map(c => c.charCodeAt(0))]).buffer);
  await assert.rejects(docxToUnicode(engine, await zipOf({ ...FILES, 'word/document.xml': utf16 }), 'Nikosh'), fails('unsupported'));
});
