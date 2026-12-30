# Bangla Keyboard

Write Bangla the way you would text it: type `ami tomake bhalobashi`, get আমি তোমাকে ভালোবাসি.

**[Open the web app](https://ohidurbappy.github.io/bangla-keyboard/)** – installs as an app and works offline.

![The web app](docs/screenshot.png)

- **Suggestions that read the sentence.** Candidates are ranked by how people really spell Bangla in
  roman letters *and* by the words before the caret. `ta` is টা in `5 ta`, and তা in `ami ta`.
- **Casual spelling is fine.** `valo`, `bhalo` and `vlo` all find ভালো; `office` finds অফিস. For exact control
  there is a fixed scheme too, and its result is always in the list (`T` = ট, `N` = ণ, `^` = ঁ …).
- **It learns** the words you pick, on your device only.
- **Everywhere you write.** In the web app, in every program on [Windows](#windows), and with the
  [browser extension](#in-the-browser) in the text fields and editors of any website.
- **Private.** No server, no analytics, no network use beyond loading the app itself. See the
  [privacy policy](https://ohidurbappy.github.io/bangla-keyboard/privacy.html).

## Typing

| Key | Does |
|---|---|
| Space | takes the highlighted word and adds a space |
| 1 – 7, click or tap | takes that word |
| ↑ ↓ | move the highlight |
| Tab | takes the word without a space |
| Enter | takes the word, then a new line (or sends the message) |
| Esc | keeps the roman letters, for English words |
| Backspace right after Space (web) | reopens the word |
| Ctrl + Space | switches between Bangla and English |

`.` types `।`, digits become Bangla digits, and `$` becomes `৳`.

**Shortcuts.** Give a few English letters a text of your own, such as `addr` for your address: when you type them, the
text is first in the list and Space writes it. Capitals count, so `Bd` and `bd` can be two shortcuts. On the web they
are under *Settings → Shortcuts*, and the backup file has them. In the Windows program *Text shortcuts…* opens
`shortcuts.txt` in Notepad, one `letters = text` on a line; saving is enough. The browser extension keeps its own on
its page, under *Text shortcuts*.

## Voice typing

In the web app, press the microphone at the bottom right and speak Bangla. The words show as you speak, and when you stop
they go to where the cursor is, as one step to undo. Then the recording can be played: the word being said is marked in
the text, a click on a word goes there, and the text can be corrected meanwhile.

It runs on the device with [tinyasr](https://github.com/dkaraush/tinyasr). The first time it downloads 39 MB, after
asking; from then on it works offline, and neither the recording nor the text is sent anywhere. The recording is not
saved. Expect one word in seven to ten to be wrong, and no commas. It needs a browser from about 2023 or later.

## Tools for finished text

Under *Tools* in the web app. They work offline too, and nothing leaves the device.

| | |
|---|---|
| **Banglish to Bangla** | a whole text at once, shown for comparison before it replaces anything. Web addresses, mail addresses, @names and abbreviations in capitals stay as they are; other English words do not, so select around them |
| **Fix Bangla text** | repairs wrong characters, not spelling: ড় ঢ় য় stored in two pieces, ত্ for ৎ, দু:খ for দুঃখ, invisible characters. You see every change first |
| **Bijoy ↔ Unicode** | for SutonnyMJ and other fonts whose names end in MJ, of both the older and the newer kind. Text pasted from Word keeps its English, which plain text cannot |
| **Word file to Unicode** | a whole .docx written in SutonnyMJ or another Bijoy font, on the Bijoy page. Tables, pictures and formatting stay as they are, English in other fonts stays English, and you choose the font for Bangla. Page numbers and the numbers of lists stay in the Bijoy font; older .doc files have to be saved as .docx first |
| **Numbers** | 1234567.50 as ১২,৩৪,৫৬৭.৫০ and as বারো লক্ষ … টাকা পঞ্চাশ পয়সা মাত্র |
| **Date** | the Bangla date of today or another day since 14 April 2019, by the calendar of Bangladesh |

## Windows

`BanglaKeyboard.exe`, from the [releases](https://github.com/ohidurbappy/bangla-keyboard/releases), brings the same
engine to every program. It is one portable file that lives in the
notification area: no installation, no administrator rights. The letters show where you type until the word you choose
takes their place. Nothing ordinary can be drawn over the Start menu and Search, so there the suggestions are right above
the menu, or beside it. *Tools…* in its menu opens a window with the five tools
above, and *Convert clipboard* does the conversions without one: copy, choose, paste. Both take plain text, so English
in a Bijoy text from Word is kept apart only by the web app. Settings, learned words and shortcuts are in
`%APPDATA%\BanglaKeyboard`. Windows does not let it type into programs that run as administrator.

## In the browser

The extension in [`extension/`](extension) brings the same typing to the text fields of every website, for Chrome, Edge
and Firefox on a computer: search boxes, comment fields, and the rich editors that sites are built with (it is tried on
Lexical, ProseMirror and Tiptap, Slate, Draft.js, Quill, CKEditor, TinyMCE, Trix and CodeMirror). The dictionary is
inside the extension, so it works offline and sends nothing anywhere. `Ctrl + Space` switches to English, and the
toolbar button turns Bangla off for one site. It stays out of password fields and the like, out of Google Docs, which
draws its own text, and out of the pages that browsers keep extensions away from.

It is not in the stores yet. To use it now, build it (below) and choose *Load unpacked* on `edge://extensions` or
`chrome://extensions` with `dist/extension`; what the stores need is in
[`packaging/extension`](packaging/extension/README.md).

## In your own program

The same engine is there for websites and for other programs. Two lines give a text field on any page Bangla typing, or
an element with `contenteditable`:

```html
<script type="module">
  import { attach } from 'https://ohidurbappy.github.io/bangla-keyboard/web/attach.js';
  attach(document.querySelector('textarea'));
</script>
```

The **[API guide](docs/api.md)** covers this, converting text in JavaScript, and using the engine from Python, C, C++,
C#, Go, Java and Rust, or anything else that can call a C library. There is a
[live example](https://ohidurbappy.github.io/bangla-keyboard/examples/web/) too.

## Building

You need [Rust](https://rustup.rs), and [Node.js](https://nodejs.org) 22 or later for the extension and for the tests
of the web parts; there are no JavaScript packages.

```sh
cargo test --workspace                       # everything
cargo build --release -p bangla-windows      # target/release/BanglaKeyboard.exe (on Windows)

rustup target add wasm32-unknown-unknown
cargo run -p xtask                           # web/bangla.wasm, and the version stamp in sw.js
python -m http.server                        # then open http://localhost:8000

node packaging/extension/build.mjs           # dist/extension, and the zip for the stores
node --test "tests/js/*.test.mjs"            # Word files and voice typing, without a browser
node --test "tests/browser/*.test.mjs"       # typing with real keys, and speaking, in the Edge or Chrome that is installed
```

Run `xtask` after changing anything the web app loads, and commit the result: GitHub Pages serves this
repository as it is, and the service worker refuses files that do not match their stamp.

To release, set `version` in `Cargo.toml`, run `cargo check` so that `Cargo.lock` follows, commit, and push a tag with
the same version: `git tag v1.2.0 && git push origin v1.2.0`. GitHub Actions tests, builds and publishes it. The version in `package.json` should follow.

For the Microsoft Store there is a package of its own, `packaging/windows/build.ps1`. How to publish it, with everything
Partner Center asks for, is in [`packaging/store`](packaging/store/README.md).

| Path | |
|---|---|
| `crates/bangla-core` | the engine: plain Rust, no dependencies, no unsafe code |
| `crates/bangla-ffi` | its C interface, for other programming languages |
| `crates/bangla-wasm` | its WebAssembly interface |
| `crates/bangla-windows` | the Windows program |
| `index.html`, `sw.js`, `web/` | the web app: plain JavaScript modules, no libraries |
| `web/tools.html` | the page for Bijoy, Word files, numbers and dates |
| `web/voice.js` | voice typing, with `speech.js`, `microphone.js` and `spoken.js` beside it |
| `web/bangla.js`, `web/attach.js` | the parts of it that other sites can use |
| `extension/` | the browser extension, which is `web/attach.js` in every page |
| `privacy.html` | the privacy policy |
| `packaging/` | the package, the text and the pictures for the Microsoft Store, and the extension's for the stores of the browsers |
| `tests/` | tests of the web parts: `js` runs in Node, `browser` drives a real browser |
| `examples/` | the engine used from other languages; all but the web page run before every release |
| `model/voice/` | [the speech model and what runs it](model/voice/README.md), by others |
| `model/bangla.model` | lexicon and statistics, built by [`tools/modelgen`](tools/modelgen/README.md) |

## How good is it?

Measured on words and sentences kept out of training, typed the way other people romanised them:

| | right word first | in the first three |
|---|---|---|
| Single words, no context | 75% | 91% |
| Words in running text | 89% | 97% |
| Previous engine, single words | 24% | 26% |

The previous engine expected Avro's exact spelling, which these typists did not use, so the comparison
says as much about casual typing as about the engines. Many remaining misses are variant spellings
such as আলি and আলী.

## Licence

The code is MIT. The model is derived from openly available corpora; see
[their sources and terms](tools/modelgen/README.md#data). Voice typing uses tinyasr and its Bangla model (Apache 2.0) and
Silero VAD (MIT); see [`model/voice`](model/voice/README.md).
