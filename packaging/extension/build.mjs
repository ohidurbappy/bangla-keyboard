// Puts the browser extension together: node packaging/extension/build.mjs
//
// dist/extension is the extension as browsers load it ("Load unpacked"), and
// the zip beside it is what the stores of Chrome, Edge and Firefox take. The
// engine and the typing are the files of the web app, so build those first:
// cargo run -p xtask

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeZip } from '../../web/zip.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const out = join(root, 'dist/extension');

/** What attach.js is made of. */
const WEB = ['attach.js', 'bangla.js', 'bangla.wasm', 'caret.js', 'composer.js', 'picker.js', 'rich.js'];

const version = readFileSync(join(root, 'Cargo.toml'), 'utf8').match(/^version = "(.+)"$/m)[1];
// The stores have no pre-releases, and take numbers only.
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`${version} is no version for a store`);

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'web'), { recursive: true });
mkdirSync(join(out, 'model'));
cpSync(join(root, 'extension'), out, { recursive: true });
for (const file of WEB) cpSync(join(root, 'web', file), join(out, 'web', file));
cpSync(join(root, 'model/bangla.model'), join(out, 'model/bangla.model'));
cpSync(join(root, 'LICENSE'), join(out, 'LICENSE'));

const manifest = JSON.parse(readFileSync(join(out, 'manifest.json'), 'utf8'));
manifest.version = version;
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

// The stores want the manifest at the top of the zip, and forward slashes.
const names = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name).slice(out.length + 1).replaceAll('\\', '/'))
  .sort();
const zip = `dist/bangla-keyboard-extension-${version}.zip`;
writeFileSync(join(root, zip), await writeZip(names.map(name => ({ name, content: readFileSync(join(out, name)) }))));

console.log(`dist/extension and ${zip}`);
