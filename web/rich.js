// Turns rich text, an element with `contenteditable`, into a phonetic editor.
//
// As in a textarea, the word being typed sits in the text as roman letters
// until a Bangla word takes their place. But this text is not ours to keep
// track of: the editor around it (Lexical, ProseMirror, Draft and the rest)
// rebuilds its elements when it likes, and often a moment after the key. So
// all that is remembered is which letters were typed last, and before every
// use they are looked for again right before the caret. Whatever else happens
// there ends the word, and its letters stay as they are.

import { isWordChar } from './bangla.js';

const CHOICES = 7;
const PREDICTIONS = 5;
/** Only this much of the text to the left is read for the engine. */
const CONTEXT = 300;
const HUGS_WORD = /^[।॥,.?!;:)\]}…%]$/;
/** Elements that begin a line of their own, as far as the words before the caret go. */
const BLOCKS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'BR', 'DD', 'DIV', 'DL', 'DT', 'FIGURE', 'FOOTER', 'H1', 'H2',
  'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'OL', 'P', 'PRE', 'SECTION', 'TABLE', 'TD', 'TH', 'TR', 'UL',
]);
export const HIGHLIGHT = 'bangla-typing';
/** How long an editor may take to write what was typed, in milliseconds. */
const SETTLES = 100;

/** At the end of a line the browser writes a space that does not break. */
const spaced = text => text.replaceAll('\u00a0', ' ');

export class RichComposer {
  bangla = true;
  /** What to offer: null, a word in progress, or predictions (`next: true`). */
  view = null;

  #host;
  #engine;
  #hooks;
  /** The letters of the word in progress, which stand right before the caret. */
  #typed = '';
  /** Stands for that word as long as it is the same one. */
  #word = null;
  /** What `beforeinput` announced and the text does not show yet. */
  #pending = null;
  #composing = false;
  #editing = false;
  /** What was written last, while the caret is still right behind it. */
  #wrote = '';
  /** The Space commit that Backspace can take back. */
  #last = null;
  /** A commit not yet taught to the engine: it may still be taken back. */
  #habit = null;
  /** Whether `#wrote` ends with a space nobody typed. */
  #freeSpace = false;
  /** What was highlighted for the word in progress when the focus left it. */
  #left = null;
  /** Spellings committed here, to recognise them after an undo. */
  #spellings = new Set();
  #mark = null;

  /**
   * @param {HTMLElement} host the element that is `contenteditable`
   * @param {import('./bangla.js').Bangla} engine may still be loading: call `engineReady` when it is done
   * @param {{changed(), show(view), moved?(), learned(), learning(): boolean, predicting(): boolean, touch(): boolean,
   *   keys?: EventTarget}} hooks `keys` is where to listen for keys, if the host itself is too late for the page
   * @param {AbortSignal} [signal] lets go of the page when aborted
   */
  constructor(host, engine, hooks, signal) {
    this.#host = host;
    this.#engine = engine;
    this.#hooks = hooks;
    const on = (type, listener, target = host) => target.addEventListener(type, listener, { capture: true, signal });
    // Ahead of the page's own listeners, which may send the text off on Enter.
    on('keydown', e => this.#onKey(e), hooks.keys ?? host);
    on('beforeinput', e => this.#onBeforeInput(e));
    on('input', () => this.#onChange(false));
    on('compositionstart', () => { this.#composing = true; });
    on('compositionend', e => {
      this.#composing = false;
      this.#drop();
      // A soft keyboard that composed a whole word: it is the word in progress now.
      this.#announce('insertText', e.data);
      this.#pending.was = null;
      this.#onChange(false);
    });
    on('focus', () => this.refresh());
    on('blur', () => {
      const { view } = this;
      this.#left = view?.typed ? { typed: view.typed, choice: view.items[view.active].text } : null;
      this.teach();
      this.#show(null);
    });
    host.ownerDocument.addEventListener('selectionchange', () => this.#onSelect(), { signal });
    // Editors that write the text themselves send no `input`.
    const watcher = new MutationObserver(() => this.#onChange(false));
    watcher.observe(host, { characterData: true, childList: true, subtree: true });
    signal?.addEventListener('abort', () => {
      watcher.disconnect();
      this.#underline(null);
    });
  }

  // ---- the same interface as the composer for a textarea ----

  /** The element being written in. */
  get area() {
    return this.#host;
  }

  engineReady() {
    this.refresh();
  }

  /** Write out the word in progress, for when the text is about to leave the editor. */
  finish() {
    this.#catchUp();
    if (this.view?.typed) this.#commit(this.view.items[this.view.active].text);
    this.#show(null);
  }

  toggleLanguage() {
    this.#catchUp();
    if (this.view?.typed) this.#commit(this.view.items[this.view.active].text);
    this.bangla = !this.bangla;
    this.#drop();
  }

  /** Learn the latest commit now that it has stood. */
  teach() {
    if (!this.#habit) return;
    const { before, typed, word } = this.#habit;
    this.#habit = null;
    if (!this.#hooks.learning()) return;
    this.#engine.learn(before, typed, word);
    this.#hooks.learned();
  }

  /** Commit candidate `i`, by click or tap. */
  pick(i) {
    if (this.view?.next) {
      this.#commitNext(i);
    } else if (this.view) {
      // On a phone a tapped word is usually finished, and Space is far away.
      const tail = this.#hooks.touch() ? ' ' : '';
      this.#commit(this.view.items[i].text, tail);
      this.#freeSpace = Boolean(tail) && Boolean(this.#wrote);
    }
  }

  /** Leave the roman letters as they are. */
  keep() {
    this.#drop();
    this.#hooks.changed();
  }

  /** Where the word in progress is, or the caret: a box in viewport coordinates. */
  box() {
    const caret = this.#caret();
    const range = this.#host.ownerDocument.createRange();
    if (caret) {
      const n = this.view?.typed && this.#holds() ? this.#typed.length : 0;
      range.setStart(caret.node, Math.max(0, caret.offset - n));
      range.setEnd(caret.node, caret.offset);
    }
    const line = caret && ([...range.getClientRects()].at(-1) ?? range.getBoundingClientRect());
    // An empty line has no box of its own.
    return line && (line.width || line.height) ? line : this.#lineBox();
  }

  #lineBox() {
    const { focusNode } = this.#selection() ?? {};
    const element = focusNode?.nodeType === Node.ELEMENT_NODE ? focusNode : focusNode?.parentElement;
    const { left, top, bottom } = (element && this.#host.contains(element) ? element : this.#host).getBoundingClientRect();
    return { left, top, bottom, height: bottom - top };
  }

  // ---- reading the text ----

  #focused() {
    const root = this.#host.getRootNode();
    return root.activeElement === this.#host || this.#host.contains(root.activeElement);
  }

  #selection() {
    const root = this.#host.getRootNode();
    return root.getSelection?.() ?? this.#host.ownerDocument.getSelection();
  }

  /** The text node the caret is in and its place there, if the caret is in or right behind text of ours. */
  #caret() {
    const selection = this.#selection();
    if (!selection?.isCollapsed || !selection.focusNode || !this.#host.contains(selection.focusNode)) return null;
    let { focusNode: node, focusOffset: offset } = selection;
    // Between two elements: what counts is the end of the text before.
    while (node.nodeType === Node.ELEMENT_NODE && offset > 0) {
      node = node.childNodes[offset - 1];
      offset = node.nodeType === Node.TEXT_NODE ? node.length : node.childNodes.length;
    }
    return node.nodeType === Node.TEXT_NODE ? { node, offset } : null;
  }

  /** The text of the caret's node up to the caret, or null if the caret is not in text. */
  #line() {
    const caret = this.#caret();
    return caret ? spaced(caret.node.data.slice(0, caret.offset)) : null;
  }

  /** Whether `text` stands right before the caret. */
  #behind(text) {
    return !text || Boolean(this.#line()?.endsWith(text));
  }

  /** Whether the letters of the word in progress are still where they were typed. */
  #holds() {
    return Boolean(this.#typed) && this.#behind(this.#typed);
  }

  /** The text to the left of the caret without its last `skip` characters, as far as the engine cares. */
  #before(skip) {
    const caret = this.#caret();
    if (!caret) return '';
    let text = caret.node.data.slice(0, Math.max(0, caret.offset - skip));
    const walker = this.#host.ownerDocument.createTreeWalker(this.#host, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    walker.currentNode = caret.node;
    while (text.length < CONTEXT) {
      const node = walker.previousNode();
      if (!node || node === this.#host) break;
      if (node.nodeType === Node.TEXT_NODE) {
        text = node.data + text;
      } else if (BLOCKS.has(node.nodeName)) {
        text = `\n${text}`;
        break;
      }
    }
    return spaced(text).slice(-CONTEXT);
  }

  // ---- candidates ----

  /** Show what fits the word before the caret. Safe to call at any time. */
  refresh() {
    if (!this.bangla || !this.#engine.ready || !this.#focused() || !this.#holds()) {
      if (this.view?.next) this.#hooks.moved?.();
      else this.#show(null);
      return;
    }
    const typed = this.#typed;
    const before = this.#before(typed.length);
    // Rebuilding an unchanged list would swallow a click that is just being made.
    if (this.view?.typed === typed && this.view.word === this.#word && this.view.before === before) {
      this.#hooks.moved?.();
      return;
    }
    const items = this.#engine.suggest(before, typed, CHOICES);
    const left = this.#left;
    this.#left = null;
    const active = left?.typed === typed ? Math.max(0, items.findIndex(item => item.text === left.choice)) : 0;
    this.#show({ word: this.#word, before, typed, items, active });
  }

  #show(view) {
    this.view = view;
    this.#underline(view?.typed ? view.typed.length : 0);
    this.#hooks.show(view);
  }

  /** Mark the letters that a word is about to replace, where the browser can. */
  #underline(length) {
    const highlights = globalThis.CSS?.highlights;
    if (!highlights || typeof Highlight !== 'function') return;
    const caret = length ? this.#caret() : null;
    if (!caret || caret.offset < length) {
      if (this.#mark && highlights.get(HIGHLIGHT) === this.#mark) highlights.delete(HIGHLIGHT);
      this.#mark = null;
      return;
    }
    const range = this.#host.ownerDocument.createRange();
    range.setStart(caret.node, caret.offset - length);
    range.setEnd(caret.node, caret.offset);
    this.#mark = new Highlight(range);
    highlights.set(HIGHLIGHT, this.#mark);
  }

  #predict(before) {
    const caret = this.#caret();
    // The popup would cover text that follows; the strip of a phone has its own place.
    const lineIsDone = !caret || !caret.node.data.slice(caret.offset).trim();
    if (!this.#hooks.predicting() || !(lineIsDone || this.#hooks.touch())) return this.#show(null);
    const items = this.#engine.predict(before, PREDICTIONS).map(text => ({ text }));
    this.#show(items.length ? { next: true, at: {}, before, items, active: -1 } : null);
  }

  /** End the word in progress and everything that depends on where the caret was. */
  #drop() {
    this.#typed = '';
    this.#pending = null;
    this.#wrote = '';
    this.#last = null;
    this.#freeSpace = false;
    this.#show(null);
  }

  // ---- changing the text ----

  /**
   * Put `text` in place of the `behind` characters before the caret, or of the
   * selection, the way typing would: the editor hears of it and can undo it.
   */
  #put(behind, text) {
    const selection = this.#selection();
    const caret = this.#caret();
    if (behind && !caret) return false;
    const document = this.#host.ownerDocument;
    this.#editing = true;
    try {
      if (behind) {
        if (caret.offset >= behind) {
          selection.setBaseAndExtent(caret.node, caret.offset - behind, caret.node, caret.offset);
        } else {
          for (let i = 0; i < behind; i++) selection.modify('extend', 'backward', 'character');
        }
        // Editors that keep a selection of their own would hear of this one too late.
        document.dispatchEvent(new Event('selectionchange'));
      }
      // Editors that write the text themselves (Slate, CKEditor) only hear of
      // it this way, and say so. For the others the browser writes it, whose
      // answer says nothing: some of them turn it down and write all the same.
      const range = selection.rangeCount ? selection.getRangeAt(0) : null;
      const asked = new InputEvent('beforeinput', {
        inputType: 'insertText', data: text, targetRanges: range ? [new StaticRange(range)] : [],
        bubbles: true, cancelable: true, composed: true,
      });
      if (this.#host.dispatchEvent(asked)) document.execCommand('insertText', false, text);
      // It may be drawn a moment later: see `#onChange`.
      this.#pending = { wrote: text, at: performance.now() };
      return true;
    } finally {
      this.#editing = false;
    }
  }

  /** Write `word` for the word in progress, then `tail`. */
  #commit(word, tail = '') {
    const { before, typed } = this.view;
    this.teach();
    this.#pending = null;
    const done = this.#holds() && this.#put(typed.length, word + tail);
    this.#typed = '';
    this.#last = null;
    this.#freeSpace = false;
    if (!done) {
      this.#wrote = '';
      return this.#show(null);
    }
    this.#wrote = word + tail;
    this.#spellings.add(typed);
    this.#habit = { before, typed, word };
    if (tail === ' ') this.#last = { typed, word };
    this.#hooks.changed();
    if (tail.trim() || tail === '\n') this.#show(null);
    else this.#predict(before + word + tail);
  }

  #commitNext(i) {
    const { before, items } = this.view;
    const word = items[i].text;
    const lead = /\S$/.test(before) ? ' ' : '';
    this.teach();
    this.#last = null;
    if (!this.#put(0, `${lead}${word} `)) return this.#drop();
    this.#wrote = `${lead}${word} `;
    this.#habit = { before: before + lead, typed: '', word };
    this.#freeSpace = true;
    this.#hooks.changed();
    this.#predict(`${before}${lead}${word} `);
  }

  /** Turn the word just committed with Space back into its letters. */
  #reopen({ typed, word }) {
    this.#habit = null;
    this.#last = null;
    if (!this.#put(this.#wrote.length, typed)) return this.#drop();
    this.#wrote = '';
    this.#typed = typed;
    this.#word = {};
    this.#left = { typed, choice: word };
    this.#onChange(false);
  }

  // ---- what the user does ----

  /** A character that is not part of a word. True if it has been dealt with. */
  #type(c) {
    if (!this.bangla || !this.#engine.ready) return false;
    const { view } = this;
    if (view?.typed) {
      const picked = /^[1-9]$/.test(c) && view.items[c - 1];
      if (picked) {
        this.#commit(picked.text);
      } else {
        const word = view.items[view.active].text;
        this.#commit(word, this.#engine.punctuation(word.at(-1), c));
      }
      return true;
    }
    if (/\s/.test(c) && view?.active >= 0) {
      this.#commitNext(view.active);
      return true;
    }
    const collapsed = this.#selection()?.isCollapsed;
    const afterFreeSpace = collapsed && this.#freeSpace && this.#behind(this.#wrote);
    if (c === ' ' && afterFreeSpace) {
      this.#freeSpace = false;
      return true;
    }
    const behind = (collapsed && this.#line()) || '';
    if (c === '.' && behind.endsWith('।')) {
      // Not the end of a sentence after all, but the start of "...".
      return this.#write(1, '..');
    }
    const hug = afterFreeSpace && HUGS_WORD.test(c) ? 1 : 0;
    const written = this.#engine.punctuation(behind.at(-1 - hug) ?? '', c);
    if (written === c && !hug) return false;
    return this.#write(hug, written);
  }

  /** Punctuation in place of the `behind` characters before the caret. */
  #write(behind, text) {
    this.teach();
    this.#drop();
    const done = this.#put(behind, text);
    if (done) this.#hooks.changed();
    return done;
  }

  #backspace() {
    const last = this.#last;
    if (!last || !this.#selection()?.isCollapsed || !this.#behind(this.#wrote)) return false;
    this.#reopen(last);
    return true;
  }

  #move(step) {
    const { view } = this;
    if (view?.typed) {
      view.active = (view.active + step + view.items.length) % view.items.length;
    } else if (view?.next && (view.active >= 0 || step > 0)) {
      view.active = Math.min(view.active + step, view.items.length - 1);
    } else {
      return false;
    }
    this.#show(view);
    return true;
  }

  #onKey(e) {
    if (e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey || e.altKey || !this.#focused()) return;
    this.#catchUp();
    const { view } = this;
    const highlighted = view?.active >= 0;
    let done = false;
    if (e.key === 'ArrowDown') done = this.#move(1);
    else if (e.key === 'ArrowUp') done = this.#move(-1);
    else if (e.key === 'ArrowRight') done = Boolean(view?.next && highlighted && this.#move(1));
    else if (e.key === 'ArrowLeft') done = Boolean(view?.next && highlighted && this.#move(-1));
    else if (e.key === 'Backspace') done = this.#backspace();
    else if (e.key === 'Escape' && view) {
      this.keep();
      done = true;
    } else if (e.key === 'Enter' && view?.typed) {
      // The key itself then adds the line, or sends the message.
      this.#commit(view.items[view.active].text);
      this.#show(null);
    } else if ((e.key === 'Enter' || (e.key === 'Tab' && !e.shiftKey)) && highlighted) {
      if (view.next) this.#commitNext(view.active);
      else this.#commit(view.items[view.active].text);
      done = true;
    } else if (e.key === 'Delete' && e.shiftKey && highlighted && view.typed) {
      this.#engine.forget(view.items[view.active].text);
      this.#hooks.learned();
      this.view = null;
      this.refresh();
      done = true;
    } else if (e.key.length === 1 && !isWordChar(e.key)) {
      done = this.#type(e.key);
    }
    if (done) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  /** Hears of everything that is about to be typed, also where the editor then writes it itself. */
  #onBeforeInput(e) {
    if (this.#editing || e.isComposing || this.#composing) return;
    this.#catchUp();
    const { inputType: type, data } = e;
    // Keyboards whose keydown does not say what was pressed.
    if (e.cancelable && type === 'insertText' && data?.length === 1 && !isWordChar(data) && this.#type(data)) {
      return e.preventDefault();
    }
    if (e.cancelable && type === 'deleteContentBackward' && this.#backspace()) return e.preventDefault();
    const ends = type === 'insertParagraph' || type === 'insertLineBreak';
    if (ends && this.view?.next && this.view.active >= 0 && e.cancelable) {
      this.#commitNext(this.view.active);
      return e.preventDefault();
    }
    // The line break itself then goes its way.
    if (ends && this.view?.typed) this.#commit(this.view.items[this.view.active].text);
    this.#announce(type, data);
  }

  /** Remember what is about to happen to the text, to look for it there afterwards. */
  #announce(type, data) {
    const letters = this.bangla && type === 'insertText' && data && [...data].every(isWordChar);
    const pending = { was: this.#line(), at: performance.now() };
    if (letters) pending.add = data;
    else if (type === 'deleteContentBackward' && this.#typed) pending.remove = 1;
    else if (type.startsWith('history')) pending.history = true;
    this.#pending = pending;
    this.teach();
    if (this.view?.next) this.#show(null);
    this.#last = null;
    this.#freeSpace = false;
  }

  /**
   * The text has changed, or may have. `late` is for when the editor has had
   * all the time it gets: what was announced and is not there now will not come.
   */
  #onChange(late) {
    if (this.#editing || this.#composing) return;
    const pending = this.#pending;
    // Nothing has been written yet: the editor does that in its own time.
    if (pending && 'was' in pending && !late && pending.was === this.#line()) return;
    if (pending?.add) {
      const grown = this.#typed + pending.add;
      // A letter right behind others that are not ours extends an English word.
      const fresh = () => !isWordChar(this.#before(pending.add.length).at(-1) ?? ' ');
      if (this.#typed && this.#behind(grown)) {
        this.#typed = grown;
      } else if (this.#behind(pending.add) && fresh() && !(this.#typed && this.#behind(this.#typed))) {
        this.#typed = pending.add;
        this.#word = {};
      } else if (!late) {
        return; // not written yet
      }
    } else if (pending?.remove) {
      const shorter = this.#typed.slice(0, -pending.remove);
      if (!this.#behind(this.#typed)) this.#typed = this.#behind(shorter) ? shorter : '';
      else if (!late) return;
    } else if (pending && 'wrote' in pending) {
      // What we wrote ourselves, which the editor draws in its own time.
      if (!this.#behind(pending.wrote) && !late) return;
    } else if (pending?.history) {
      this.#habit = null;
      this.#resume();
    } else if (pending) {
      this.#typed = '';
    }
    if (pending) {
      this.#pending = null;
      this.#hooks.changed();
    }
    if (this.#typed && !this.#holds()) {
      // Editors that take Backspace for themselves announce nothing.
      const shorter = this.#typed.slice(0, -1);
      this.#typed = !pending && shorter && this.#behind(shorter) ? shorter : '';
    }
    this.refresh();
  }

  /** Before acting on a key: nothing more will come of what was announced. */
  #catchUp() {
    if (this.#pending) this.#onChange(true);
  }

  /** Undo brought back the letters of a word: carry on with it. */
  #resume() {
    // The browser selects them, as they were when the word took their place.
    const selection = this.#selection();
    if (selection && !selection.isCollapsed && this.#spellings.has(selection.toString())) selection.collapseToEnd();
    const caret = this.#caret();
    const letters = caret ? spaced(caret.node.data.slice(0, caret.offset)).match(/[A-Za-z^`]*$/)[0] : '';
    this.#typed = this.#spellings.has(letters) ? letters : '';
    if (this.#typed) this.#word = {};
  }

  #onSelect() {
    if (this.#editing || this.#composing || !this.#focused()) return;
    if (this.#pending) {
      // The caret also moves when the editor writes what was typed, which may be a moment away.
      if (performance.now() - this.#pending.at < SETTLES) return;
      this.#onChange(true);
    }
    if (this.#wrote && !this.#behind(this.#wrote)) {
      this.#wrote = '';
      this.#last = null;
      this.#freeSpace = false;
      if (this.view?.next) this.#show(null);
    }
    if (this.#typed && !this.#holds()) this.#typed = '';
    if (this.view?.next) this.#hooks.moved?.();
    else this.refresh();
  }
}
