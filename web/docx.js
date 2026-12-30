// Word files (.docx) in Bijoy fonts, to Unicode: the file is unzipped here, and its text is
// converted by the engine (crates/bangla-core/src/docx.rs), which says what is kept and why.

import { contentOf, readZip, writeZip, ZipError } from './zip.js';

/**
 * `code` says why a file was not converted: 'notWord', 'oldWord' (a .doc, or a file with a password),
 * 'unsupported' (packed or written in a way not read here), 'damaged' or 'tooLarge'.
 */
export class DocxError extends Error {
  constructor(code) {
    super(`docx: ${code}`);
    this.name = 'DocxError';
    this.code = code;
  }
}

/** How Word files began before .docx. One with a password is a file of that kind around the real one. */
const OLD = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
/** No part of a document is as large as this unless it was made to be. */
const MOST = 64 * 2 ** 20;
const TYPES = '[Content_Types].xml';
/** The text itself, as a document, a template, or either with macros. */
const MAIN =
  /^application\/vnd\.(openxmlformats-officedocument\.wordprocessingml|ms-word)\.(document|template)\.(macroEnabled(Template)?\.)?main\+xml$/;
/** The other parts with text. Building blocks ("glossary") are no text of the document. */
const TEXT =
  /^application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.(header|footer|footnotes|endnotes|comments)\+xml$/;
const TEXT_NAME = /^(header\d*|footer\d*|footnotes|endnotes|comments)\.xml$/i;
const STYLES = 'application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml';
const THEME = 'application/vnd.openxmlformats-officedocument.theme+xml';

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }); // a mark at the start stays
const encoder = new TextEncoder();

/**
 * @param {import('./bangla.js').Bangla} engine with its tools loaded
 * @param {Uint8Array} bytes the file
 * @param {string} font for the Bangla text
 * @param {(done: number, of: number) => void} [onStep] told before each part, of which a large one takes a while
 * @returns {Promise<{file: Uint8Array?, paragraphs: number, fields: number, fonts: string[], unknown: string[]}>}
 *   as `Bangla.docxToUnicode`; `file` is null if there was nothing to convert
 */
export async function docxToUnicode(engine, bytes, font, onStep) {
  if (OLD.every((byte, i) => bytes[i] === byte)) throw new DocxError('oldWord');
  try {
    const entries = readZip(bytes);
    // Names of parts are the same in capitals.
    const byName = new Map(entries.map(entry => [entry.name.toLowerCase(), entry]));
    const textOf = async entry => {
      if (!entry) return '';
      try {
        return decoder.decode(await contentOf(entry, MOST));
      } catch (error) {
        throw error instanceof ZipError ? error : new DocxError('unsupported'); // UTF-16, which XML may be
      }
    };

    const types = byName.get(TYPES.toLowerCase());
    if (!types) throw new DocxError('notWord');
    /** @type {{name: string, type: string}[]} */
    const parts = [];
    for (const [tag] of (await textOf(types)).matchAll(/<(?:[\w.-]+:)?Override\s[^>]*>/g)) {
      const value = name => {
        const found = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
        return found?.[1] ?? found?.[2] ?? '';
      };
      let name = value('PartName').replace(/^\//, '');
      try {
        name = decodeURI(name);
      } catch { /* then it is as it stands */ }
      parts.push({ name: name.toLowerCase(), type: value('ContentType') });
    }
    const main = parts.find(part => MAIN.test(part.type) && byName.has(part.name))?.name
      ?? (byName.has('word/document.xml') ? 'word/document.xml' : null);
    if (!main) throw new DocxError('notWord');
    const folder = main.slice(0, main.lastIndexOf('/') + 1);
    const beside = name => name.startsWith(folder) && !name.slice(folder.length).includes('/');
    const ofType = (type, usual) =>
      byName.get(parts.find(part => part.type === type && part.name.startsWith(folder))?.name ?? folder + usual);

    const wanted = new Set([main]);
    for (const part of parts) if (TEXT.test(part.type) && beside(part.name)) wanted.add(part.name);
    for (const name of byName.keys()) if (beside(name) && TEXT_NAME.test(name.slice(folder.length))) wanted.add(name);
    const texts = entries.filter(entry => wanted.has(entry.name.toLowerCase()));
    const styles = await textOf(ofType(STYLES, 'styles.xml'));
    const theme = await textOf(ofType(THEME, 'theme/theme1.xml'));

    const all = { file: null, paragraphs: 0, fields: 0, fonts: [], unknown: [] };
    let changed = false;
    for (const [i, entry] of texts.entries()) {
      onStep?.(i, texts.length);
      await new Promise(resolve => setTimeout(resolve)); // so that the page can show it
      const xml = await textOf(entry);
      const result = engine.docxToUnicode(xml, styles, theme, font);
      all.paragraphs += result.paragraphs;
      all.fields += result.fields;
      for (const name of result.fonts) if (!all.fonts.includes(name)) all.fonts.push(name);
      for (const c of result.unknown) if (!all.unknown.includes(c)) all.unknown.push(c);
      if (result.xml === xml) continue;
      if (!wellFormed(result.xml, xml)) throw new DocxError('damaged');
      entry.content = encoder.encode(result.xml);
      changed = true;
    }
    // Only the marks at the ends of paragraphs: not worth a new file.
    if (changed && all.paragraphs) all.file = await writeZip(entries);
    return all;
  } catch (error) {
    if (error instanceof ZipError) throw new DocxError(error.code === 'notZip' ? 'notWord' : error.code);
    throw error;
  }
}

/**
 * False if the engine broke the XML, which it must not: better no file than one that Word cannot open.
 * Where the browser cannot tell, and for what takes it too long, true.
 */
function wellFormed(xml, original) {
  if (!globalThis.DOMParser || xml.length > MOST / 4) return true;
  const reads = text =>
    !new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml').querySelector('parsererror');
  // If it was not read before either, it is not for this to say.
  return reads(xml) || !reads(original);
}
