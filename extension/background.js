// Switches between Bangla and English by the shortcut, and shows on the
// toolbar button which of them is on. The pages follow the stored value.

const api = globalThis.browser ?? globalThis.chrome;

async function show() {
  const { bangla = true } = await api.storage.local.get('bangla');
  await api.action.setBadgeText({ text: bangla ? '' : 'EN' });
  await api.action.setBadgeBackgroundColor({ color: '#67625a' });
  await api.action.setTitle({ title: api.i18n.getMessage(bangla ? 'titleBangla' : 'titleEnglish') });
}

api.commands.onCommand.addListener(async command => {
  if (command !== 'toggle') return;
  const { bangla = true } = await api.storage.local.get('bangla');
  await api.storage.local.set({ bangla: !bangla });
});

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.bangla) show();
});

api.runtime.onStartup.addListener(show);
api.runtime.onInstalled.addListener(({ reason }) => {
  show();
  if (reason === 'install') api.tabs.create({ url: api.runtime.getURL('welcome.html') });
});
