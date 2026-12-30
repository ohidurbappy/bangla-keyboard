// Serves the app from a cache, so it opens instantly and works offline.
//
// VERSION and FILES (path -> SHA-256) are written by `cargo run -p xtask`. A
// version is installed completely, every file checked against its hash, or not
// at all. Files that did not change are taken over from the previous version.

// <generated>
const VERSION = 'ce80fb2016f9';
const FILES = {
  'assets/icons/app-192.png': '884d4c2b501d73e11d03f087b8fde4f8ccc69add12bf4b503965c4336b87522b',
  'assets/icons/app-512.png': '390b9108d8640d0fb1add4c3bf2a1251e4b340341582c255c415e9d7a8fde6d6',
  'assets/icons/app-apple-180.png': '6098c0548fe1cb70523a4e5df088f13acc7430a29b5db69620f68e4daa5fcc45',
  'assets/icons/app-maskable-192.png': '35adb7cf9a48b40ad29e5d57c17af8ad8e63fd8fc02ac4748b9d6530b1bac62b',
  'assets/icons/app-maskable-512.png': '0d6b1fced56f22878a6a5d1cfef0c4364db8c39bb89658fb0960bda8dd36f3a2',
  'assets/icons/app-monochrome-512.png': 'dad9ea9e241f27ff3d0736be522e9d03986aaf86b7a3c393aabf52510bb5d2e0',
  'assets/icons/icon-32.png': 'd05b0ce96eabccfd048723e9b3bf50bff3af3d84a57d08dab9a36155f3e85d4c',
  'assets/icons/icon-small.svg': 'eab89c49a9e9c44f3c0d2ca0fecb439edd3202a24769652854efa3cf313fb214',
  'index.html': 'c947bc77e84bd9fb8f5bafeaf1a9c242d3ab3f4aa0ca363fcbbe57cfedf2507c',
  'manifest.json': '2deed5158bde6a33d95725e3feba5ffab4abac1b201734424c3eab5f9e729655',
  'model/bangla.model': '896ffc15c32b1ca9494d1ef28ef60562a1a98bb353e372c9b84f08105754189d',
  'web/app.css': 'a7d9e9623b6503feb8f6bfaaf7edfe7b920e0a664cdb595c981571d5ba5774b4',
  'web/app.js': '7ff821e4be5a700d69515cbbc4326b48f665c3b3e67bf6596641bfcd8bea2bc4',
  'web/attach.js': 'de349651fd0670f8f8a4fc2e3fac56b59efa7519d9443072152dcf659e8dce62',
  'web/bangla.js': 'c5ee753e071106644ebfe614c6774ca2f6fb15b6e6418c0adff54ac90945b1ed',
  'web/bangla.wasm': '3c06e8eb783dc46f04a44e926c3e8e51aeb3fd1e0573ddf7a9bbbb8e184dacb8',
  'web/bijoy.js': '6675f67c51e61d2844e46b8616f64b0b3daa284f9e73b84178fd9f786c89b0f0',
  'web/caret.js': '6e7cdcb00bb42d088810ce08d281635fc146c5fbb2c143bbf24f1089a90e423c',
  'web/composer.js': '325a32adc10b7fe672e4b832f2403c0f7e564d88bc62cd136ee5934810249c4e',
  'web/count.js': 'c9b68a2c08f69588d99f2c037cbec44a0ff4ec8d4a9ec952ba1b3f3497c21223',
  'web/dates.js': 'd857e7ccbe938b87ecc1a9b36e977fbb3808165676b7852e7c215cc9552884e5',
  'web/docx.js': 'fde36b945b307245f287af27345906bb673c8ad2f12afa96c755681432835fd6',
  'web/drafts.js': 'be060942e823b6fbdffaf1f6c9d1078ee8a37d6ade2274ccffeaaad3983cd092',
  'web/editor-tools.js': 'f268cd574fd8bd0fe02eb6df03e514fd777ba50184ad9671c521bf5f7293f227',
  'web/help.js': '18bbf3d0e0e530123f3998c3100b2eb9d554fd8dc17d1802cbd1efcd550d2b3f',
  'web/i18n.js': 'a53bd6043cff8440b434ef5bad1362ff6bf26dc7ca3f08a78f5b8126d112779d',
  'web/microphone-worklet.js': 'c5f2fd17f1f10c62b5eb93ac32b86ae8f1f9b9a4289ea350e2fa246834f326e9',
  'web/microphone.js': '23bb60cc547d7c22a06a1c6c714a79ba9c4715cbf5d1ad76e9535849e59d4bd7',
  'web/picker.js': '15ede995f39d4f1096c4aabae69f499874f794a1226fb53f25909b0e3d28eceb',
  'web/prose.js': 'fbe290c0b54459a16f3dbe84e31c8ff5e50910bfb3de61dd71c6df9f4b60850c',
  'web/recover.js': '8afd9f3fc26222712aa9a1fbfeba30dc914bcfac3d5cd61e8582f1d71a9618c4',
  'web/rich.js': '31686dbcd5bf83cb8092d08867999650149e517390dc71ae225b9893cb1194a3',
  'web/shortcuts.js': '916d689d2e0fb4196e7e504df152894793b4e70bab9d3882d5d874e44bae5afa',
  'web/speech-worker.js': '5cf9ad566c3ea5e96677645e1553b11e62d35223d3e10f322b782046cce52613',
  'web/speech.js': '535e092ab32fafd4a395e2cde54ea44ff94c272eceda39c9645b76b148392963',
  'web/spoken.js': 'c16830a069d3f8dce0a18aff19a64b384bd060c68c9d62ab625d98c91ffa4c10',
  'web/store.js': 'c153cf8964081e6ff468ac480a1e40416282c6305223d6c04d3e0dc1aaa559ef',
  'web/theme.js': '9df2dfaeee0d4c606ed86b2d0c242c98512eed0939c8c068efc6168e768a7c41',
  'web/tools.css': 'f362075242857173ebd70951044f581fbc83c6bb68cfcb2d11d26a0b7bbcb146',
  'web/tools.html': 'a2dc0593b21afc96de8f78abecb3a139f166c792a47cba3bf0e9edd4d5c18c15',
  'web/tools.js': 'fbd0594a22ce024585ead1e21db5b8e1b1231f01d5b909e91e8c22cb956d07ce',
  'web/ui.js': 'f48581c11bfbb4de8333293baf265c55572367fd054c54a93332e9cac9615c79',
  'web/updates.js': '7a9d08710614a83553393b707ab2d1b2b32c1d0618e014efb3dc6740fcdde9df',
  'web/voice.js': 'f67393c736c4306bb228101bb8f929c3b3e4b55d3e0abadc79084761a85cefdc',
  'web/word-html.js': '62de722646f0037a3374b84896394a84f0a0b6781f41f8fed83eb01cd807dab3',
  'web/zip.js': 'f2f723b5f2a3c09aa888910146f9d1caf6edd3c3f7545b3104972c88c6f772e3',
};
// </generated>

const PREFIX = 'bangla-keyboard-';
const CACHE = PREFIX + VERSION;
const PREVIOUS_APP = 'bangla-type-cache-v1';

self.addEventListener('install', event => event.waitUntil(install()));
self.addEventListener('activate', event => event.waitUntil(activate()));
self.addEventListener('message', event => {
  if (event.data === 'activate') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const path = pathOf(event.request);
  if (path) event.respondWith(respond(path, event.request));
});

/** The precached file a request is for, if any. */
function pathOf({ method, url }) {
  const scope = self.registration.scope;
  if (method !== 'GET' || !url.startsWith(scope)) return null;
  const path = url.slice(scope.length).replace(/[?#].*/, '') || 'index.html';
  return Object.hasOwn(FILES, path) ? path : null;
}

async function respond(path, request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(path)) ?? fetch(request);
}

async function install() {
  const names = await caches.keys();
  const older = names.filter(name => name.startsWith(PREFIX));
  const cache = await caches.open(CACHE);
  await Promise.all(Object.entries(FILES).map(async ([path, hash]) => {
    for (const name of older) {
      if (await keep(cache, path, hash, await (await caches.open(name)).match(path))) return;
    }
    // Revalidate, so the browser's own cache cannot slip in an old file.
    if (await keep(cache, path, hash, await fetch(path, { cache: 'no-cache' }))) return;
    throw new Error(`${path} is not the version this release was built with`);
  }));
  // The app this one replaced cannot offer an update, so do not wait for it.
  if (names.includes(PREVIOUS_APP)) self.skipWaiting();
}

/** Store `response` if its content is what we expect. */
async function keep(cache, path, hash, response) {
  if (!response?.ok) return false;
  const body = await response.arrayBuffer();
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', body));
  if (digest.reduce((hex, byte) => hex + byte.toString(16).padStart(2, '0'), '') !== hash) return false;
  // A fresh response, because one that was redirected may not answer a navigation.
  const type = response.headers.get('Content-Type') ?? 'application/octet-stream';
  await cache.put(path, new Response(body, { headers: { 'Content-Type': type } }));
  return true;
}

async function activate() {
  const names = await caches.keys();
  const stale = names.filter(name => name === PREVIOUS_APP || (name.startsWith(PREFIX) && name !== CACHE));
  await Promise.all(stale.map(name => caches.delete(name)));
  await self.clients.claim();
}
