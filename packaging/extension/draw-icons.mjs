// Draws the icons of the browser extension from those in assets/icons, with
// the Edge or Chrome that is installed. They are committed, so run this only
// after changing an icon: node packaging/extension/draw-icons.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withBrowser } from '../browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const icon = readFileSync(join(root, 'assets/icons/icon.svg'), 'utf8');
const small = readFileSync(join(root, 'assets/icons/icon-small.svg'), 'utf8');
const out = join(root, 'extension/icons');
mkdirSync(out, { recursive: true });

await withBrowser(async take => {
  // The stores ask for the large one to have a margin of an eighth around it.
  for (const [width, size, art] of [[16, 16, small], [32, 32, small], [48, 48, small], [128, 96, icon]]) {
    const at = (width - size) / 2;
    writeFileSync(join(out, `icon-${width}.png`), await take(`<!DOCTYPE html><style>html,body{margin:0;overflow:hidden}
      svg{position:absolute;left:${at}px;top:${at}px;width:${size}px;height:${size}px}</style>${art}`, width, width));
  }
});
