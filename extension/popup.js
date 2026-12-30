// The popup of the toolbar button. It only changes stored settings; the pages
// and the background script follow those.

const api = globalThis.browser ?? globalThis.chrome;
const byId = id => document.getElementById(id);
const t = (name, ...values) => api.i18n.getMessage(name, values.map(String));

const DEFAULTS = { bangla: true, off: [], learning: true, predictions: true, learned: '' };
let settings = DEFAULTS;
/** The host name of the page the popup was opened on, if extensions can work there. */
let site = null;

for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
document.documentElement.lang = api.i18n.getUILanguage();

function show() {
  for (const input of document.querySelectorAll('input[name]')) input.checked = settings[input.name];
  byId('site').checked = !settings.off.includes(site);
  const words = settings.learned.match(/^\d+\t\d+\tw\t/gm)?.length ?? 0;
  byId('learned').textContent = t('learned', new Intl.NumberFormat(api.i18n.getUILanguage()).format(words));
  byId('forget').disabled = words === 0;
}

document.addEventListener('change', ({ target }) => {
  if (target.name) {
    api.storage.local.set({ [target.name]: target.checked });
  } else if (target.id === 'site') {
    const off = settings.off.filter(host => host !== site);
    if (!target.checked) off.push(site);
    api.storage.local.set({ off });
  }
});

byId('forget').addEventListener('click', () => {
  byId('confirm').hidden = false;
  byId('confirm-no').focus();
});
byId('confirm-no').addEventListener('click', () => {
  byId('confirm').hidden = true;
  byId('forget').focus();
});
byId('confirm-yes').addEventListener('click', () => {
  api.storage.local.set({ learned: '' });
  byId('confirm').hidden = true;
});

byId('shortcut-change').addEventListener('click', e => {
  e.preventDefault();
  // Firefox has a page of its own for this; the others only an address.
  if (api.commands.openShortcutSettings) api.commands.openShortcutSettings();
  else api.tabs.create({ url: 'chrome://extensions/shortcuts' });
});

api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  settings = { ...settings };
  for (const key of Object.keys(DEFAULTS)) if (changes[key]) settings[key] = changes[key].newValue ?? DEFAULTS[key];
  show();
});

const [stored, commands, [tab]] = await Promise.all([
  api.storage.local.get(DEFAULTS),
  api.commands.getAll(),
  api.tabs.query({ active: true, currentWindow: true }),
]);
settings = { ...DEFAULTS, ...stored };

const keys = commands.find(command => command.name === 'toggle')?.shortcut;
byId('shortcut').textContent = keys ? t('shortcutIs', keys) : t('shortcutNone');

try {
  const { protocol, hostname } = new URL(tab.url);
  if (/^(https?|file):$/.test(protocol)) site = hostname;
} catch { /* a page whose address the browser keeps to itself */ }
byId('site-row').hidden = site === null;
byId('no-site').hidden = site !== null;
byId('site-name').textContent = t('onSite', site || tab?.title || '');
show();
