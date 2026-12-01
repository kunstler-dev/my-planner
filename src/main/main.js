// Electron main process: window, tray, data store with daily backups, named secrets, Windows notifications,
// Telegram page fetch, Gmail, Monobank, Trust Wallet, the user's background/banner media, file export.
const { app, BrowserWindow, ipcMain, dialog, nativeTheme, shell, protocol, net, Tray, Menu, Notification, globalShortcut } = require('electron');
const { pathToFileURL } = require('url');
const fs = require('fs');
const path = require('path');
const { createStore } = require('./store');
const { createSecrets } = require('./secrets');
const { validAddress, walletBalances } = require('./wallet');
const { createMono } = require('./mono');
const { createPin } = require('./pin');
const { fetchMail, validEmail, validDomain } = require('./mail');

if (process.env.PLANNER_DATA_DIR) app.setPath('userData', process.env.PLANNER_DATA_DIR);
// Keeps WebGL (pet corner) working on machines without a usable GPU.
app.commandLine.appendSwitch('enable-unsafe-swiftshader');

if (!app.requestSingleInstanceLock()) app.quit();

// The user's own background picture and banner video live in userData/media and are served as planner-media://media/<file>
// (never bundled with the app). Must be registered before the app is ready.
protocol.registerSchemesAsPrivileged([{ scheme: 'planner-media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);
const MEDIA_TYPES = {
  background: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
  banner: ['mp4', 'webm', 'gif', 'png', 'jpg', 'jpeg', 'webp'],
};
const mediaDir = () => path.join(app.getPath('userData'), 'media');

let win;
let quickWin = null;
let quickKey = null;
let tray = null;
let store;
let secrets;
let quitting = false;
// Interface strings for the tray menu and system dialogs; sent by the renderer in the chosen language.
let strings = {};
const str = (key, fallback = '') => (typeof strings[key] === 'string' && strings[key]) || fallback;
// Started by Windows at login: stay in the tray.
const startHidden = process.argv.includes('--hidden');
// Notifications are kept referenced until closed, otherwise their click handler may be collected.
const shown = new Set();


function createWindow() {
  const data = store.load();
  nativeTheme.themeSource = data.settings.theme === 'dark' ? 'dark' : 'light';
  win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    title: 'Planner',
    backgroundColor: data.settings.theme === 'dark' ? '#0e0e0e' : '#fafafa',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '../renderer/assets/icon.png'),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Timers of a window hidden in the tray must keep running (background checks, notifications).
      backgroundThrottling: false,
    },
  });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.once('ready-to-show', () => !startHidden && win.show());
  win.on('close', (e) => {
    if (quitting || !store.load().settings.closeToTray) return;
    e.preventDefault();
    win.hide();
  });
  if (process.argv.includes('--dev')) win.webContents.openDevTools({ mode: 'detach' });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}

function showWindow() {
  if (!win) return;
  // Opening from the tray: the page locks itself if it was idle long enough.
  win.webContents.send('app:command', { cmd: 'shown' });
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** Asks the renderer to open a section or run a command (tray menu, notification click). */
function command(cmd) {
  showWindow();
  win?.webContents.send('app:command', cmd);
}

// Quick entry: a small frameless window on top of everything (same preload and CSP as the main window).
function openQuick() {
  if (!quickWin || quickWin.isDestroyed()) {
    const dark = store.load().settings.theme === 'dark';
    quickWin = new BrowserWindow({
      width: 420,
      height: 220,
      frame: false,
      resizable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      show: false,
      backgroundColor: dark ? '#161616' : '#ffffff',
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    quickWin.loadFile(path.join(__dirname, '../renderer/index.html'), { query: { quick: '1' } });
    quickWin.webContents.on('will-navigate', (e) => e.preventDefault());
    quickWin.on('blur', () => quickWin?.hide());
    quickWin.once('ready-to-show', () => (quickWin.center(), quickWin.show(), quickWin.focus()));
    return;
  }
  quickWin.center();
  quickWin.show();
  quickWin.focus();
  quickWin.webContents.send('app:command', { cmd: 'quick-reset' });
}

/** Registers the global quick-entry shortcut; false when the combination is invalid or taken by another program. */
function setQuickKey(accel) {
  const next = String(accel || '').trim().slice(0, 40);
  if (quickKey === next && globalShortcut.isRegistered(next)) return true;
  let ok = false;
  try {
    ok = !!next && globalShortcut.register(next, openQuick);
  } catch {
    ok = false;
  }
  if (!ok) return false;
  if (quickKey && quickKey !== next) globalShortcut.unregister(quickKey);
  quickKey = next;
  return true;
}

function buildTray() {
  const menu = Menu.buildFromTemplate([
    { label: str('main.tray.open', 'Planner'), click: showWindow },
    { type: 'separator' },
    { label: str('main.tray.quick', 'Quick'), click: openQuick },
    { label: str('main.tray.expense', '+'), click: () => command({ cmd: 'expense' }) },
    { label: str('main.tray.income', '+'), click: () => command({ cmd: 'income' }) },
    { type: 'separator' },
    {
      label: str('main.tray.quit', 'Quit'),
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  if (!tray) {
    tray = new Tray(path.join(__dirname, '../renderer/assets/icon.png'));
    tray.on('click', showWindow);
  }
  tray.setToolTip('Planner');
  tray.setContextMenu(menu);
}

// Start with Windows: the portable build runs from a temporary unpack folder, so the login item has to point at
// the portable .exe itself (PORTABLE_EXECUTABLE_FILE), not at process.execPath.
let autoStartApplied = null;
function applyAutoStart(on) {
  if (!app.isPackaged || autoStartApplied === on) return;
  autoStartApplied = on;
  const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  app.setLoginItemSettings({ openAtLogin: !!on, path: exe, args: ['--hidden'] });
}

const NOTIFY_VIEWS = ['home', 'finance', 'accounts', 'career', 'channel', 'tasks', 'notes', 'review', 'settings', 'inbox'];
const clip = (v, max) => String(v ?? '').slice(0, max);

app.on('second-instance', showWindow);
app.on('before-quit', () => {
  quitting = true;
});
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  const dir = app.getPath('userData');
  store = createStore(dir);
  secrets = createSecrets(dir);
  // Grok was removed in v2: the stored xAI key (secret.bin) is deleted instead of being left on disk.
  if (secrets.has('xai')) secrets.set('xai', '');

  protocol.handle('planner-media', (req) => {
    const name = path.basename(decodeURIComponent(new URL(req.url).pathname));
    const file = path.join(mediaDir(), name);
    if (!name || !fs.existsSync(file)) return new Response('not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  // Picks a file and copies it into userData/media; returns the stored file name.
  ipcMain.handle('media:choose', async (_e, kind) => {
    const exts = MEDIA_TYPES[kind];
    if (!exts) return null;
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: kind === 'banner' ? str('main.dialog.bannerTitle') : str('main.dialog.backgroundTitle'),
      properties: ['openFile'],
      filters: [{ name: kind === 'banner' ? str('main.dialog.videoAndImages', 'Media') : str('main.dialog.images', 'Images'), extensions: exts }],
    });
    if (canceled || !filePaths[0]) return null;
    const ext = path.extname(filePaths[0]).slice(1).toLowerCase();
    if (!exts.includes(ext)) return null;
    fs.mkdirSync(mediaDir(), { recursive: true });
    for (const old of fs.readdirSync(mediaDir())) if (old.startsWith(`${kind}-`)) fs.unlinkSync(path.join(mediaDir(), old));
    const name = `${kind}-${Date.now()}.${ext}`;
    fs.copyFileSync(filePaths[0], path.join(mediaDir(), name));
    return name;
  });
  ipcMain.handle('media:remove', (_e, kind) => {
    if (!MEDIA_TYPES[kind] || !fs.existsSync(mediaDir())) return true;
    for (const old of fs.readdirSync(mediaDir())) if (old.startsWith(`${kind}-`)) fs.unlinkSync(path.join(mediaDir(), old));
    return true;
  });
  /** Finds a stored media file left from before (e.g. copied in by hand) so settings can pick it up. */
  ipcMain.handle('media:list', () => (fs.existsSync(mediaDir()) ? fs.readdirSync(mediaDir()) : []));


  ipcMain.handle('data:load', () => store.load());
  ipcMain.handle('data:save', (_e, data) => {
    store.save(data);
    applyAutoStart(!!data?.settings?.autoStart);
    return true;
  });
  // demo: dev runs on demo data (PLANNER_SILENT) skip notifications and background bank/wallet updates.
  ipcMain.handle('app:info', () => ({ version: app.getVersion(), dataDir: dir, packaged: app.isPackaged, demo: !!process.env.PLANNER_SILENT }));
  ipcMain.handle('app:openDataDir', () => shell.openPath(dir));
  // Translated strings for the main process (tray, dialogs); the tray appears once they arrive.
  ipcMain.handle('app:strings', (_e, dict) => {
    if (!dict || typeof dict !== 'object') return false;
    strings = Object.fromEntries(
      Object.entries(dict)
        .filter(([k, v]) => k.startsWith('main.') && typeof v === 'string')
        .map(([k, v]) => [k, v.slice(0, 200)]),
    );
    buildTray();
    return true;
  });

  // Quick entry: the small window hands a parsed entry to the main window, which is the only one writing data.
  ipcMain.handle('quick:add', (_e, entry) => {
    const type = entry?.type === 'income' ? 'income' : 'expense';
    const amount = Number(entry?.amount);
    const date = String(entry?.date || '');
    if (!(amount > 0 && amount < 1e9) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const clean = { type, amount: Math.round(amount * 100) / 100, date, category: String(entry?.category || '').slice(0, 60), note: String(entry?.note || '').slice(0, 200) };
    win?.webContents.send('app:command', { cmd: 'add-entry', entry: clean });
    quickWin?.hide();
    return true;
  });
  ipcMain.handle('quick:close', () => quickWin?.hide());
  ipcMain.handle('quick:setKey', (_e, accel) => setQuickKey(accel));
  // Whether the saved shortcut is active (another program may own it).
  ipcMain.handle('quick:status', () => ({ key: quickKey, ok: !!quickKey && globalShortcut.isRegistered(quickKey) }));
  ipcMain.handle('quick:open', () => openQuick());

  // Daily backups: list, restore (current data is kept as data-before-restore-<time>.json first), open the folder.
  ipcMain.handle('backups:list', () => store.backups.list());
  ipcMain.handle('backups:restore', (_e, name) => {
    const raw = store.backups.read(name);
    if (!raw) return { ok: false };
    store.save(raw);
    return { ok: true, data: store.load() };
  });
  ipcMain.handle('backups:open', () => {
    fs.mkdirSync(store.backups.folder, { recursive: true });
    return shell.openPath(store.backups.folder);
  });

  // Windows notification; a click opens the window on the given section.
  ipcMain.handle('app:notify', (_e, msg) => {
    // PLANNER_SILENT: dev runs on demo data (screenshots) must not show real notifications.
    if (process.env.PLANNER_SILENT || !Notification.isSupported() || !msg || typeof msg !== 'object') return false;
    const view = NOTIFY_VIEWS.includes(msg.view) ? msg.view : 'home';
    const n = new Notification({ title: clip(msg.title, 120) || 'Planner', body: clip(msg.body, 300), icon: path.join(__dirname, '../renderer/assets/icon.png') });
    shown.add(n);
    n.on('click', () => command({ cmd: 'go', view }));
    n.on('close', () => shown.delete(n));
    n.show();
    setTimeout(() => shown.delete(n), 10 * 60 * 1000);
    return true;
  });
  ipcMain.handle('theme:set', (_e, theme) => {
    nativeTheme.themeSource = theme === 'dark' ? 'dark' : 'light';
  });

  ipcMain.handle('file:save', async (_e, { name, content }) => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { defaultPath: name });
    if (canceled || !filePath) return false;
    // BOM so Excel opens Cyrillic CSV correctly.
    fs.writeFileSync(filePath, '﻿' + content, 'utf8');
    return true;
  });

  // Official NBU exchange rates (UAH per EUR / USD) for converting account balances.
  ipcMain.handle('rates:fetch', async () => {
    try {
      const res = await fetch('https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?json');
      if (!res.ok) return { ok: false, error: 'http' };
      const list = await res.json();
      return { ok: true, list: list.filter((x) => x.cc === 'EUR' || x.cc === 'USD').map((x) => ({ cc: x.cc, rate: x.rate, date: x.exchangedate })) };
    } catch (err) {
      return { ok: false, error: 'network', message: err.message };
    }
  });

  // Public channel preview page t.me/s/<name>; parsed in the renderer.
  ipcMain.handle('tg:fetch', async (_e, { username, before }) => {
    const name = String(username || '').replace(/[^A-Za-z0-9_]/g, '');
    if (!name) return { ok: false, error: 'bad_name' };
    const url = `https://t.me/s/${name}${before ? `?before=${Number(before)}` : ''}`;
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'ru' },
        redirect: 'manual',
      });
      if (res.status !== 200) return { ok: false, error: 'not_public' };
      return { ok: true, html: await res.text() };
    } catch (err) {
      return { ok: false, error: 'network', message: err.message };
    }
  });

  // Trust Wallet: public addresses only, checked here again.
  ipcMain.handle('wallet:balances', async (_e, list) => {
    const addresses = (Array.isArray(list) ? list : [])
      .slice(0, 20)
      .map((x) => ({ network: String(x?.network || ''), address: String(x?.address || '').trim() }))
      .filter((x) => validAddress(x.network, x.address));
    if (!addresses.length) return { ok: false, error: 'no_addresses' };
    try {
      return { ok: true, ...(await walletBalances(addresses)) };
    } catch (err) {
      return { ok: false, error: err.code || 'network', message: err.message };
    }
  });

  // Monobank: the token stays here; only the fields the planner needs go to the page (no name, ids for
  // send.monobank.ua, webhook or full card numbers).
  const mono = createMono(() => secrets.get('mono'));
  ipcMain.handle('mono:clientInfo', async () => {
    const res = await mono.clientInfo();
    if (!res.ok) return res;
    const d = res.data || {};
    return {
      ok: true,
      accounts: (d.accounts || []).map((a) => ({
        id: String(a.id),
        currencyCode: Number(a.currencyCode),
        balance: Number(a.balance) || 0,
        creditLimit: Number(a.creditLimit) || 0,
        type: String(a.type || ''),
        pan: String((a.maskedPan || [])[0] || '').slice(-4),
      })),
      jars: (d.jars || []).map((j) => ({ id: String(j.id), title: String(j.title || '').slice(0, 80), currencyCode: Number(j.currencyCode), balance: Number(j.balance) || 0, goal: Number(j.goal) || 0 })),
    };
  });
  // Gmail (read only). The app password stays here; letter texts go to the page in memory for parsing only.
  let mailBusy = false;
  ipcMain.handle('mail:fetch', async (_e, q) => {
    const user = String(q?.user || '').trim();
    if (!validEmail(user)) return { ok: false, error: 'bad_address' };
    const pass = secrets.get('imap');
    if (!pass) return { ok: false, error: 'no_password' };
    if (mailBusy) return { ok: false, error: 'busy' };
    mailBusy = true;
    try {
      return await fetchMail({
        user,
        pass: pass.replace(/\s+/g, ''),
        lastUid: Number.isInteger(q?.lastUid) && q.lastUid >= 0 ? q.lastUid : 0,
        uidValidity: String(q?.uidValidity || ''),
        senders: (Array.isArray(q?.senders) ? q.senders : []).filter(validDomain).slice(0, 50),
      });
    } finally {
      mailBusy = false;
    }
  });
  // Job search at the Bundesagentur für Arbeit (jobsuche API v6, public client id). Only the fields the planner
  // keeps are returned.
  ipcMain.handle('jobs:search', async (_e, q) => {
    const str = (v, n) => String(v ?? '').slice(0, n);
    const params = new URLSearchParams({
      was: str(q?.was, 100),
      wo: str(q?.wo, 100),
      umkreis: String(Math.min(200, Math.max(0, Number(q?.umkreis) || 25))),
      angebotsart: String([1, 4, 34].includes(Number(q?.angebotsart)) ? Number(q.angebotsart) : 4),
      veroeffentlichtseit: String(Math.min(100, Math.max(0, Number(q?.veroeffentlichtseit) || 7))),
      page: '1',
      size: String(Math.min(100, Math.max(1, Number(q?.size) || 50))),
    });
    try {
      const res = await fetch(`https://rest.arbeitsagentur.de/jobboerse/jobsuche-service/pc/v6/jobs?${params}`, { headers: { 'X-API-Key': 'jobboerse-jobsuche' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) return { ok: false, error: 'http', status: res.status };
      const json = await res.json();
      const jobs = (json.ergebnisliste || []).map((j) => ({
        refnr: str(j.referenznummer, 60),
        title: str(j.stellenangebotsTitel || j.hauptberuf, 200),
        profession: str(j.hauptberuf, 120),
        company: str(j.firma, 120),
        city: str(j.stellenlokationen?.[0]?.adresse?.ort, 80),
        published: str(j.datumErsteVeroeffentlichung || j.veroeffentlichungszeitraum?.von, 10),
        start: str(j.eintrittszeitraum?.von, 10),
      }));
      return { ok: true, jobs };
    } catch (err) {
      return { ok: false, error: 'network', message: err.message };
    }
  });

  ipcMain.handle('mono:statement', (_e, account, from, to) => mono.statement(account, from, to));

  // PIN: hashed and checked here; the page only learns ok / wait.
  const pin = createPin(dir, secrets);
  ipcMain.handle('pin:has', () => pin.has());
  ipcMain.handle('pin:verify', (_e, value) => pin.verify(String(value ?? '').slice(0, 8)));
  ipcMain.handle('pin:set', (_e, next, current) => pin.set(next == null ? null : String(next).slice(0, 8), current == null ? null : String(current).slice(0, 8)));

  // Update check: the latest GitHub release of this repository (the portable build only reports it).
  ipcMain.handle('app:latestRelease', async () => {
    try {
      const res = await fetch('https://api.github.com/repos/kunstler-dev/my-planner/releases/latest', { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Planner' }, signal: AbortSignal.timeout(15000) });
      if (res.status === 404) return { ok: true, none: true };
      if (!res.ok) return { ok: false, error: 'http' };
      const j = await res.json();
      return { ok: true, tag: String(j.tag_name || '').slice(0, 40), url: String(j.html_url || '').slice(0, 300), name: String(j.name || '').slice(0, 120) };
    } catch (err) {
      return { ok: false, error: 'network', message: err.message };
    }
  });
  ipcMain.handle('app:openRelease', (_e, url) => (/^https:\/\/github\.com\/kunstler-dev\/my-planner\/releases\//.test(String(url)) ? shell.openExternal(url) : false));

  // The renderer may only ask whether a secret exists and replace it; values never leave the main process.
  // The PIN will get its own handler (stored as a hash), so it is not settable here.
  const RENDERER_SECRETS = ['mono', 'imap'];
  ipcMain.handle('secret:has', (_e, name) => (RENDERER_SECRETS.includes(name) || name === 'pin' ? secrets.has(name) : false));
  ipcMain.handle('secret:set', (_e, name, value) => {
    if (!RENDERER_SECRETS.includes(name) || (value != null && typeof value !== 'string') || String(value ?? '').length > 4096) return false;
    secrets.set(name, value);
    return secrets.has(name);
  });

  createWindow();
  setQuickKey(store.load().settings.quickKey);
});

app.on('window-all-closed', () => app.quit());
