const { app, BrowserWindow, ipcMain, screen, session, shell } = require('electron');
const path = require('path'), fs = require('fs'), https = require('https'), os = require('os'), cp = require('child_process');
const UPDATE_BASE = process.env.MBG_UPDATE_BASE || 'https://raw.githubusercontent.com/basemmbgai-beep/mbg-tube-releases/main/windows/';
const VERSION = app.getVersion();
let win, yt, miniMode = false, saved = null;
const cfgPath = path.join(app.getPath('userData'), 'settings.json');
const cfg = Object.assign({ miniAnchor: 'icons', autoplay: 'related', lang: 'ar' }, safeRead());
function safeRead() { try { return JSON.parse(fs.readFileSync(cfgPath, 'utf8')); } catch { return {}; } }
function save() { try { fs.writeFileSync(cfgPath, JSON.stringify(cfg)); } catch {} }

async function innertube() {
  if (!yt) { const { Innertube } = await import('youtubei.js'); yt = await Innertube.create({ lang: cfg.lang === 'ar' ? 'ar' : 'en' }); }
  return yt;
}
function vid(n) {
  const id = n.id || n.video_id; if (!id) return null;
  return { id, title: n.title?.text || n.title?.toString?.() || '', channel: n.author?.name || '', thumb: (n.thumbnails || n.thumbnail || [])[0]?.url || `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, dur: n.duration?.text || '' };
}
ipcMain.handle('search', async (_e, q) => {
  const t = await innertube(); const r = await t.search(q, { type: 'video' });
  return (r.results || []).filter(x => x.type === 'Video').map(vid).filter(Boolean);
});
ipcMain.handle('home', async () => {
  const t = await innertube(); const r = await t.getHomeFeed();
  return (r.videos || []).map(vid).filter(Boolean);
});
ipcMain.handle('play', async (_e, id) => {
  const t = await innertube(); const info = await t.getInfo(id);
  const mpd = await info.toDash();
  const related = (info.watch_next_feed || []).filter(x => x.type === 'CompactVideo' || x.id).map(vid).filter(Boolean).slice(0, 15);
  return { mpd, title: info.basic_info.title, channel: info.basic_info.author, related };
});
ipcMain.handle('cfg:get', () => cfg);
ipcMain.handle('cfg:set', (_e, patch) => { Object.assign(cfg, patch); save(); return cfg; });
ipcMain.handle('mini', (_e, on) => setMini(on));
ipcMain.handle('version', () => VERSION);
ipcMain.handle('update:check', async () => {
  const j = await getJson(UPDATE_BASE + 'version.json');
  return { current: VERSION, latest: j.version, newer: cmp(j.version, VERSION) > 0, exe: j.exe || 'MBG-Tube-Windows.exe', size: j.size };
});
ipcMain.handle('update:install', async (_e, exe) => {
  const portable = process.env.PORTABLE_EXECUTABLE_FILE; if (!portable) { shell.openExternal(UPDATE_BASE + exe); return 'manual'; }
  const tmp = path.join(os.tmpdir(), 'MBG-Tube-new.exe'); await download(UPDATE_BASE + exe, tmp);
  const bat = path.join(os.tmpdir(), 'mbg-update.bat');
  fs.writeFileSync(bat, `@echo off\r\ntimeout /t 2 /nobreak >nul\r\nmove /y "${tmp}" "${portable}"\r\nstart "" "${portable}"\r\n`);
  cp.spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore' }).unref(); app.quit(); return 'ok';
});
function cmp(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; }
function getJson(u) { return new Promise((res, rej) => https.get(u, r => { let s = ''; r.on('data', c => s += c); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej)); }
function download(u, dest) { return new Promise((res, rej) => https.get(u, r => { if (r.statusCode >= 300 && r.headers.location) return download(r.headers.location, dest).then(res, rej); const f = fs.createWriteStream(dest); r.pipe(f); f.on('finish', () => f.close(res)); }).on('error', rej)); }

function setMini(on) {
  if (!win) return;
  if (on && !miniMode) {
    saved = win.getBounds(); miniMode = true;
    const wa = screen.getDisplayMatching(saved).workArea, w = 400, h = 226;
    const x = cfg.miniAnchor === 'clock' ? wa.x + wa.width - w - 8 : wa.x + Math.round((wa.width - w) / 2);
    win.setMinimumSize(300, 170); win.setBounds({ x, y: wa.y + wa.height - h - 8, width: w, height: h });
    win.setAlwaysOnTop(true, 'screen-saver'); win.setMenuBarVisibility(false);
  } else if (!on && miniMode) {
    miniMode = false; win.setAlwaysOnTop(false); win.setMinimumSize(800, 500); if (saved) win.setBounds(saved);
  }
  win.webContents.send('mini-state', miniMode); return miniMode;
}

function createWindow() {
  win = new BrowserWindow({ width: 1100, height: 720, minWidth: 800, minHeight: 500, title: 'MBG Tube', backgroundColor: '#0B1A2B', icon: path.join(__dirname, '..', 'build', 'icon.png'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.removeMenu(); win.loadFile(path.join(__dirname, 'index.html'));
}
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['*://*.googlevideo.com/*', '*://*.youtube.com/*'] }, (d, cb) => {
    d.requestHeaders['Origin'] = 'https://www.youtube.com'; d.requestHeaders['Referer'] = 'https://www.youtube.com/'; cb({ requestHeaders: d.requestHeaders });
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
