# Publishing the browser extension

| | |
|---|---|
| [`../../extension/`](../../extension) | the extension's own files: manifest, pages, texts in English and Bangla |
| [`build.mjs`](build.mjs) | puts them together with the typing and the dictionary of the web app |
| [`draw-icons.mjs`](draw-icons.mjs) | draws `extension/icons`, with the Edge or Chrome that is installed |
| [`../../tests/browser/`](../../tests/browser) | tests that load it into a real browser |

## Building and trying it

```sh
cargo run -p xtask                      # web/bangla.wasm, if the engine has changed
node packaging/extension/build.mjs      # dist/extension and dist/bangla-keyboard-extension-<version>.zip
node --test tests/browser/              # with real keys, in the Edge or Chrome that is installed
node tests/browser/sites.mjs            # on the editors of the web as their makers show them; needs the internet
```

The version is the one in `Cargo.toml`. To try it by hand:

- **Edge, Chrome**: `edge://extensions` or `chrome://extensions`, turn on *Developer mode*, *Load unpacked*, choose
  `dist/extension`. After building again press the reload arrow there, and reload the pages that were open.
- **Firefox** (128 or later): `about:debugging#/runtime/this-firefox`, *Load Temporary Add-on…*, choose
  `dist/extension/manifest.json`. It has not been tried in Firefox yet: do that before the first submission.

What to try that the tests cannot: the toolbar button and its switch for one site, `Ctrl + Space` (browsers refuse a
shortcut that another extension has; the popup then says that none is set), and the sites you write on yourself,
signed in: Facebook, Messenger, WhatsApp Web, Gmail, X.

## What the stores ask

**Name** Bangla Keyboard · **Category** Productivity (Chrome: *Tools*) · **Language** English and Bangla; the texts are
in `extension/_locales`.

**Short description** (in the manifest)

> Type Bangla with English letters on any website: ami becomes আমি. Works offline and keeps everything on your device.

**Description**

> Write Bangla the way you would text it. Type `ami tomake bhalobashi` in any text field, on any website, and get
> আমি তোমাকে ভালোবাসি.
>
> • Suggestions that read the sentence: the words before the cursor decide close calls.
> • Casual spelling is fine: valo, bhalo and vlo all find ভালো.
> • It learns the words you pick, and suggests the next word.
> • Text shortcuts: a few letters of your own for an address or a signature.
> • Works in search boxes, comment fields and message editors.
> • Ctrl + Space switches to English; the toolbar button turns Bangla off for one site.
> • Private and offline: the dictionary is inside the extension. No account, no advertising, no analytics, and nothing
>   you type leaves your device.
>
> It does not work in Google Docs, in password fields, or on the browser's own pages. Free and open source (MIT).

**Single purpose** (Chrome): typing Bangla phonetically in the text fields of web pages.

**Permissions**, and why:

| | |
|---|---|
| content script on all sites | the typing has to be in the page whose text field is used. The script waits until a field is used with Bangla on, and only then loads the rest. It reads the keys typed there and up to 300 characters before the cursor |
| `storage` | settings, sites that are switched off, learned words and text shortcuts, in this browser only |
| `activeTab` | the popup shows the name of the site it was opened on, for the switch “On *site*” |
| `web_accessible_resources` | the page loads the typing, the engine (WebAssembly) and the dictionary from the extension itself |

**Remote code**: none. Everything runs from the package; `'wasm-unsafe-eval'` is for the engine, which is compiled from
`crates/` in this repository.

**Data use**: nothing is collected or sent. The privacy policy is
<https://ohidurbappy.github.io/bangla-keyboard/privacy.html>, which has a part on the extension: push it before
submitting. Support is the [issues of the project](https://github.com/ohidurbappy/bangla-keyboard/issues).

**Pictures**: the stores want at least one screenshot of 1280 × 800. There is none yet.

## Where to submit

The zip is the same for all three.

- **Microsoft Edge Add-ons**: <https://partner.microsoft.com/dashboard/microsoftedge>, with the Partner Center account
  that has the Windows app. Free.
- **Chrome Web Store**: <https://chrome.google.com/webstore/devconsole>. A developer account costs 5 US dollars once.
  An extension that runs on all sites gets a longer review.
- **Firefox Add-ons**: <https://addons.mozilla.org/developers/>. Free. The add-on's ID is in the manifest,
  `browser_specific_settings.gecko.id`, and must stay the same once it is published. Reviewers may ask for the source:
  it is this repository at the tag of the version.

For every later version: raise `version` in `Cargo.toml`, build, and upload the new zip. The release on GitHub has the
zip too.
