// Runs in every page and every frame, so it does next to nothing: it waits
// until a text field is used while Bangla is on, and only then loads the rest.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const DEFAULTS = { bangla: true, off: [] };
  let settings = DEFAULTS;
  let started = false;

  const isField = el => el instanceof Element
    && (el.isContentEditable || el.localName === 'textarea' || (el.localName === 'input' && /^(text|search)$/.test(el.type)));

  function focused() {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  /** `switched` if the user has just turned Bangla on, and is to see that it worked. */
  async function start(switched) {
    const wanted = settings.bangla && !settings.off.includes(location.hostname);
    if (started || !wanted || !isField(focused())) return;
    started = true;
    for (const type of USES) removeEventListener(type, onUse, true);
    try {
      api.storage.onChanged.removeListener(changed);
      (await import(api.runtime.getURL('main.js'))).start(api, switched);
    } catch (error) {
      // The extension was updated or removed while this page stayed open.
      console.debug('Bangla Keyboard did not start:', error);
    }
  }

  function changed(changes, area) {
    if (area !== 'local' || !(changes.bangla || changes.off)) return;
    settings = { ...settings };
    for (const key of Object.keys(DEFAULTS)) if (changes[key]) settings[key] = changes[key].newValue ?? DEFAULTS[key];
    start(Boolean(changes.bangla));
  }

  const onUse = () => start(false);
  /** A field that had the focus before its window did is not always announced, so its first key counts too. */
  const USES = ['focusin', 'keydown'];

  try {
    for (const type of USES) addEventListener(type, onUse, true);
    api.storage.onChanged.addListener(changed);
    api.storage.local.get(DEFAULTS).then(stored => {
      settings = { ...DEFAULTS, ...stored };
      start(false);
    });
  } catch { /* as above */ }
})();
