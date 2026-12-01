// The only bridge between the page and the main process.
const { contextBridge, ipcRenderer } = require('electron');

const commandListeners = new Set();
ipcRenderer.on('app:command', (_e, msg) => commandListeners.forEach((fn) => fn(msg)));

contextBridge.exposeInMainWorld('api', {
  load: () => ipcRenderer.invoke('data:load'),
  save: (data) => ipcRenderer.invoke('data:save', data),
  info: () => ipcRenderer.invoke('app:info'),
  openDataDir: () => ipcRenderer.invoke('app:openDataDir'),
  setStrings: (dict) => ipcRenderer.invoke('app:strings', dict),
  notify: (msg) => ipcRenderer.invoke('app:notify', msg),
  pin: {
    has: () => ipcRenderer.invoke('pin:has'),
    verify: (value) => ipcRenderer.invoke('pin:verify', value),
    set: (next, current) => ipcRenderer.invoke('pin:set', next, current),
  },
  latestRelease: () => ipcRenderer.invoke('app:latestRelease'),
  openRelease: (url) => ipcRenderer.invoke('app:openRelease', url),
  /** Tray menu and notification clicks: { cmd: 'go', view } | { cmd: 'expense' } | { cmd: 'income' }. */
  onCommand: (fn) => {
    commandListeners.add(fn);
    return () => commandListeners.delete(fn);
  },
  secrets: {
    has: (name) => ipcRenderer.invoke('secret:has', name),
    set: (name, value) => ipcRenderer.invoke('secret:set', name, value),
  },
  wallet: {
    balances: (addresses) => ipcRenderer.invoke('wallet:balances', addresses),
  },
  mail: {
    fetch: (query) => ipcRenderer.invoke('mail:fetch', query),
  },
  jobs: {
    search: (query) => ipcRenderer.invoke('jobs:search', query),
  },
  mono: {
    clientInfo: () => ipcRenderer.invoke('mono:clientInfo'),
    statement: (account, from, to) => ipcRenderer.invoke('mono:statement', account, from, to),
  },
  quick: {
    add: (entry) => ipcRenderer.invoke('quick:add', entry),
    close: () => ipcRenderer.invoke('quick:close'),
    setKey: (accel) => ipcRenderer.invoke('quick:setKey', accel),
    open: () => ipcRenderer.invoke('quick:open'),
    status: () => ipcRenderer.invoke('quick:status'),
  },
  backups: {
    list: () => ipcRenderer.invoke('backups:list'),
    restore: (name) => ipcRenderer.invoke('backups:restore', name),
    open: () => ipcRenderer.invoke('backups:open'),
  },
  setTheme: (theme) => ipcRenderer.invoke('theme:set', theme),
  saveFile: (name, content) => ipcRenderer.invoke('file:save', { name, content }),
  tgFetch: (username, before) => ipcRenderer.invoke('tg:fetch', { username, before }),
  fetchRates: () => ipcRenderer.invoke('rates:fetch'),
  media: {
    choose: (kind) => ipcRenderer.invoke('media:choose', kind),
    remove: (kind) => ipcRenderer.invoke('media:remove', kind),
    list: () => ipcRenderer.invoke('media:list'),
  },
});
