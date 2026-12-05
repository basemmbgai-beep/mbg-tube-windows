const { app, BrowserWindow, ipcMain, screen, session, shell } = require('electron');
const path = require('path'), fs = require('fs'), https = require('https'), os = require('os'), cp = require('child_process');
const UPDATE_BASE = process.env.MBG_UPDATE_BASE || 'https://raw.githubusercontent.com/basemmbgai-beep/mbg-tube-releases/main/windows/';
const VERSION = app.getVersion();
const ffmpegPath = require('ffmpeg-static').replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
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
  const id = n.video_id || n.id || n.content_id; if (!id || String(id).length !== 11) return null;
  const title = n.title?.text ?? (typeof n.title === 'string' ? n.title : '') ?? '';
  const channel = n.author?.name ?? n.metadata?.metadata?.metadata_rows?.[0]?.metadata_parts?.[0]?.text?.text ?? '';
  return { id, title: title || n.metadata?.title?.text || '', channel, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, dur: n.duration?.text || n.length_text?.text || '' };
}
ipcMain.handle('search', async (_e, q) => {
  const t = await innertube(); const r = await t.search(q, { type: 'video' });
  return (r.results || []).map(vid).filter(Boolean);
});
ipcMain.handle('suggest', async (_e, q) => {
  const t = await innertube();
  const [s, r] = await Promise.all([t.getSearchSuggestions(q).catch(() => []), t.search(q, { type: 'video' }).catch(() => null)]);
  return { texts: (s || []).slice(0, 6), videos: ((r && r.results) || []).map(vid).filter(Boolean).slice(0, 4) };
});
ipcMain.handle('home', async () => {
  const t = await innertube(); const out = [];
  for (const q of [cfg.lang === 'ar' ? 'أناشيد وكرتون' : 'trending music', 'news today', 'documentary']) {
    try { const r = await t.search(q); out.push(...(r.results || []).map(vid).filter(Boolean)); } catch {}
    if (out.length > 20) break;
  }
  return out;
});
const CLIENTS = ['WEB', 'ANDROID_VR', 'TV', 'IOS', 'WEB_EMBEDDED'];
let goodClient = null;
async function loadInfo(t, id) {
  const order = goodClient ? [goodClient, ...CLIENTS.filter(c => c !== goodClient)] : CLIENTS; const errs = [];
  for (const client of order) {
    try {
      const info = await t.getInfo(id, { client });
      const st = info.playability_status?.status;
      if (st && st !== 'OK') { errs.push(client + ': ' + (info.playability_status.reason || st)); continue; }
      if (!info.streaming_data) { errs.push(client + ': no streams'); continue; }
      let mpd = null, url = null;
      try { mpd = await info.toDash(); } catch (e) { errs.push(client + ' dash: ' + e.message); }
      try { const f = info.chooseFormat({ type: 'video+audio', quality: 'best', client }); url = await f.decipher(t.session.player); } catch (e) { errs.push(client + ' url: ' + e.message); }
      if (mpd || url) { goodClient = client; return { info, mpd, url, client }; }
    } catch (e) { errs.push(client + ': ' + String(e.message || e).slice(0, 80)); }
  }
  throw new Error(errs.join(' | ').slice(0, 400) || 'no playable client');
}
ipcMain.handle('play', async (_e, id) => {
  const t = await innertube(); const { info, mpd, url, client } = await loadInfo(t, id);
  const related = (info.watch_next_feed || []).map(vid).filter(Boolean).slice(0, 15);
  const cc = info.captions || {};
  const captions = { tracks: (cc.caption_tracks || []).map(x => ({ code: x.language_code, name: x.name?.text || x.language_code, url: x.base_url })), tl: (cc.translation_languages || []).map(l => ({ code: l.language_code, name: l.language_name?.text || l.language_code })) };
  return { id, mpd, url, client, title: info.basic_info.title, channel: info.basic_info.author, related, captions };
});
ipcMain.handle('cfg:get', () => cfg);
ipcMain.handle('cfg:set', (_e, patch) => { Object.assign(cfg, patch); save(); return cfg; });
ipcMain.handle('mini', (_e, on) => setMini(on));
ipcMain.handle('version', () => VERSION);
ipcMain.handle('update:check', async () => {
  const j = await getJson(UPDATE_BASE + 'version.json');
  return { current: VERSION, latest: j.version, newer: cmp(j.version, VERSION) > 0, exe: j.url || (UPDATE_BASE + (j.exe || 'MBG-Tube-Setup.exe')), size: j.size };
});
ipcMain.handle('update:install', async (_e, exe) => {
  const setup = path.join(os.tmpdir(), 'MBG-Tube-Setup.exe'); await download(exe, setup);
  const bat = path.join(os.tmpdir(), 'mbg-update.bat');
  if (process.env.PORTABLE_EXECUTABLE_FILE) { shell.openPath(setup); app.quit(); return 'setup'; }
  fs.writeFileSync(bat, `@echo off\r\ntimeout /t 2 /nobreak >nul\r\n"${setup}" /S\r\nstart "" "${process.execPath}"\r\n`);
  cp.spawn('cmd.exe', ['/c', bat], { detached: true, stdio: 'ignore' }).unref(); app.quit(); return 'ok';
});
function cmp(a, b) { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; }
function getJson(u) { return new Promise((res, rej) => https.get(u, r => { let s = ''; r.on('data', c => s += c); r.on('end', () => { try { res(JSON.parse(s)); } catch (e) { rej(e); } }); }).on('error', rej)); }
function download(u, dest) { return new Promise((res, rej) => https.get(u, r => { if (r.statusCode >= 300 && r.headers.location) return download(r.headers.location, dest).then(res, rej); const f = fs.createWriteStream(dest); r.pipe(f); f.on('finish', () => f.close(res)); }).on('error', rej)); }

ipcMain.handle('cc:get', async (_e, { url, tl }) => {
  const u = new URL(url); u.searchParams.set('fmt', 'vtt'); if (tl) u.searchParams.set('tlang', tl);
  const r = await fetch(u); return await r.text();
});
function runFfmpeg(args) { return new Promise((res, rej) => { const p = cp.spawn(ffmpegPath, ['-y', '-hide_banner', '-loglevel', 'error', ...args]); let err = ''; p.stderr.on('data', d => err += d); p.on('error', rej); p.on('close', c => c === 0 ? res() : rej(new Error(err || 'ffmpeg ' + c))); }); }
async function saveStream(stream, file, onBytes) {
  const { Utils } = await import('youtubei.js'); const ws = fs.createWriteStream(file); let n = 0;
  for await (const c of Utils.streamToIterable(stream)) { ws.write(c); n += c.length; onBytes(n); }
  await new Promise(r => ws.end(r));
}
ipcMain.handle('download', async (e, { id, kind, quality, title }) => {
  const t = await innertube(); const send = (text, done) => e.sender.send('dl-progress', { id, text, done: !!done });
  const dir = app.getPath('downloads'), tmp = os.tmpdir();
  const safe = (title || id).replace(/[\\/:*?"<>|]/g, '_').slice(0, 80).trim() || id;
  const mb = n => (n / 1048576).toFixed(1) + ' MB';
  const a = path.join(tmp, `mbg-${id}-a.m4a`), v = path.join(tmp, `mbg-${id}-v.mp4`);
  try {
    send('تحميل الصوت…');
    await saveStream(await t.download(id, { type: 'audio', quality: 'best', format: 'mp4', client: goodClient || 'WEB' }), a, n => send('تحميل الصوت ' + mb(n)));
    let out;
    if (kind === 'mp3') {
      out = path.join(dir, safe + '.mp3'); send('تحويل إلى MP3…');
      await runFfmpeg(['-i', a, '-vn', '-codec:a', 'libmp3lame', '-b:a', '192k', out]);
    } else {
      let s; try { s = await t.download(id, { type: 'video', quality: quality || 'best', format: 'mp4', client: goodClient || 'WEB' }); } catch { s = await t.download(id, { type: 'video', quality: 'best', format: 'mp4', client: goodClient || 'WEB' }); }
      await saveStream(s, v, n => send('تحميل الفيديو ' + mb(n)));
      out = path.join(dir, safe + '.mp4'); send('دمج الصوت والصورة…');
      await runFfmpeg(['-i', v, '-i', a, '-c', 'copy', '-movflags', '+faststart', out]);
    }
    send('تم الحفظ في التنزيلات', true); return out;
  } catch (err) { send('فشل التحميل: ' + (err.message || err).toString().slice(0, 120), true); throw err; }
  finally { for (const f of [a, v]) fs.unlink(f, () => {}); }
});
ipcMain.handle('reveal', (_e, f) => shell.showItemInFolder(f));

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
  win = new BrowserWindow({ width: 1100, height: 720, minWidth: 800, minHeight: 500, title: 'MBG Tube', backgroundColor: '#0B1A2B', icon: path.join(__dirname, '..', 'build', 'icon.ico'), webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true } });
  win.removeMenu(); win.loadFile(path.join(__dirname, 'index.html'));
}
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['*://*.googlevideo.com/*', '*://*.youtube.com/*'] }, (d, cb) => {
    d.requestHeaders['Origin'] = 'https://www.youtube.com'; d.requestHeaders['Referer'] = 'https://www.youtube.com/'; cb({ requestHeaders: d.requestHeaders });
  });
  createWindow();
});
app.on('window-all-closed', () => app.quit());
