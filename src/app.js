const $ = id => document.getElementById(id); let player, cur = null, ccBlob = null, repeat = false, cfg = {};
const hist = [];
function show(items, keep) { if (!keep) hist.push({ t: 'l', items }); render(items); }
function render(items) { $('list').style.display = 'grid'; $('pl').style.display = 'none'; $('list').innerHTML = ''; items.forEach(v => { const d = document.createElement('div'); d.className = 'c'; d.innerHTML = `<img src="${v.thumb}"><div>${esc(v.title)}<br><small>${esc(v.channel)} ${esc(v.dur)}</small></div>`; d.onclick = () => play(v.id); $('list').appendChild(d); }); }
function esc(s) { return String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function nativePlay(r) {
  if (player) { try { player.reset(); } catch {} player = null; }
  const v = $('v'); v.src = r.url; v.play().catch(() => {}); $('ql').innerHTML = '<option>تلقائي</option>';
}
async function play(id) {
  if (!hist.length || hist[hist.length - 1].t !== 'p') hist.push({ t: 'p' });
  $('list').style.display = 'none'; $('pl').style.display = 'block'; $('ttl').textContent = 'جارٍ التحميل…';
  let r; try { r = await mbg.play(id); } catch (e) { $('ttl').textContent = 'تعذّر التشغيل: ' + String(e.message || e).replace(/^Error invoking remote method 'play': (Error: )?/, ''); return; }
  cur = r; $('ttl').textContent = r.title + ' — ' + r.channel + (r.client ? ' [' + r.client + ']' : '');
  setupCc(r);
  if (!r.mpd) { if (r.url) nativePlay(r); return; }
  const url = URL.createObjectURL(new Blob([r.mpd], { type: 'application/dash+xml' }));
  if (player) { try { player.reset(); } catch {} } player = dashjs.MediaPlayer().create(); player.initialize($('v'), url, true);
  player.on('error', ev => { const m = String(ev?.error?.message || ev?.error?.code || 'dash').slice(0, 120); if (r.url) { $('ttl').textContent += ' — تبديل لتشغيل بسيط (' + m + ')'; nativePlay(r); } else $('ttl').textContent = 'خطأ في التشغيل: ' + m; });
  player.on('streamInitialized', () => { const q = $('ql'); q.innerHTML = '<option value="-1">تلقائي</option>'; player.getBitrateInfoListFor('video').forEach((b, i) => q.innerHTML += `<option value="${i}">${b.height}p</option>`); });
}
$('ql').onchange = e => { if (!player) return; const i = +e.target.value; player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: i < 0 } } } }); if (i >= 0) player.setQualityFor('video', i); };
$('v').onerror = () => { const c = $('v').error; if (c && !player) $('ttl').textContent += ' — خطأ في المشغّل: ' + (c.message || c.code); };
$('v').onended = () => { if (repeat) { $('v').currentTime = 0; $('v').play(); } else if (cfg.autoplay === 'related' && cur?.related?.length) play(cur.related[0].id); };
$('rep').onclick = () => { repeat = !repeat; $('rep').classList.toggle('on', repeat); };
$('go').onclick = async () => show(await mbg.search($('q').value)); $('q').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
function goBack() {
  if (hist.length < 2 && hist[hist.length - 1]?.t !== 'p') return;
  const cur = hist.pop(); if (cur.t === 'p') { try { $('v').pause(); } catch {} }
  const prev = hist[hist.length - 1]; if (prev && prev.t === 'l') render(prev.items);
}
$('back').onclick = goBack; $('hb').onclick = goBack;
document.addEventListener('mouseup', e => { if (e.button === 3) { e.preventDefault(); goBack(); } });
document.addEventListener('keydown', e => { if (e.altKey && e.key === 'ArrowLeft') goBack(); });
$('mn').onclick = () => mbg.mini(true); $('mx').onclick = () => mbg.mini(false);
$('set').onclick = async () => {
  const a = confirm('نافذة مصغّرة فوق الساعة؟ (موافق = فوق الساعة، إلغاء = فوق أيقونات البرنامج)'); cfg = await mbg.setCfg({ miniAnchor: a ? 'clock' : 'icons' });
  const t = confirm('التشغيل التلقائي: موافق = فيديو مشابه، إلغاء = إعادة نفس الفيديو'); cfg = await mbg.setCfg({ autoplay: t ? 'related' : 'repeat' }); repeat = !t; $('rep').classList.toggle('on', repeat);
};
mbg.onMini(m => document.body.classList.toggle('mini', m));
(async () => { cfg = await mbg.getCfg(); repeat = cfg.autoplay === 'repeat'; try { show(await mbg.home()); } catch { show([]); }
  try { const u = await mbg.checkUpdate(); if (u.newer && confirm('يوجد تحديث ' + u.latest + '. تحديث الآن؟')) mbg.installUpdate(u.exe); } catch {} })();

function setupCc(r) {
  const cc = $('cc'), tl = $('tl'); const t = r.captions || { tracks: [], tl: [] };
  cc.innerHTML = '<option value="off">ترجمة: إيقاف</option>' + t.tracks.map((x, i) => `<option value="${i}">${esc(x.name)}</option>`).join('') + (t.tl.length && t.tracks.length ? '<option value="tr">ترجمة تلقائية…</option>' : '');
  tl.innerHTML = t.tl.map(l => `<option value="${esc(l.code)}">${esc(l.name)}</option>`).join(''); tl.style.display = 'none';
  clearTrack();
}
function clearTrack() { const v = $('v'); [...v.querySelectorAll('track')].forEach(x => x.remove()); [...v.textTracks].forEach(x => x.mode = 'disabled'); }
async function applyCc() {
  const r = cur; if (!r) return; const sel = $('cc').value; clearTrack(); $('tl').style.display = sel === 'tr' ? '' : 'none';
  if (sel === 'off') return;
  const tr = r.captions.tracks[sel === 'tr' ? 0 : +sel]; if (!tr) return;
  const vtt = await mbg.getCc({ url: tr.url, tl: sel === 'tr' ? $('tl').value : '' });
  const el = document.createElement('track'); el.kind = 'subtitles'; el.default = true; el.src = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
  $('v').appendChild(el); el.track.mode = 'showing';
}
$('cc').onchange = applyCc; $('tl').onchange = applyCc;
async function dl(kind) {
  if (!cur) return; const i = +$('ql').value; const h = (player && i >= 0) ? player.getBitrateInfoListFor('video')[i]?.height : 0;
  try { const f = await mbg.download({ id: cur.id, kind, quality: h ? h + 'p' : 'best', title: cur.title }); window.lastFile = f; } catch {}
}
$('dlv').onclick = () => dl('video'); $('dla').onclick = () => dl('mp3');
mbg.onDl(v => { $('st').textContent = v.text; if (v.done && window.lastFile && v.text.startsWith('تم')) $('st').onclick = () => mbg.reveal(window.lastFile); });

let sgTimer = null, sgId = 0;
function hideSg() { $('sg').style.display = 'none'; }
$('q').addEventListener('input', () => {
  clearTimeout(sgTimer); const q = $('q').value.trim(); if (q.length < 2) return hideSg();
  sgTimer = setTimeout(async () => {
    const id = ++sgId; let r; try { r = await mbg.suggest(q); } catch { return; } if (id !== sgId) return;
    const box = $('sg'); box.innerHTML = '';
    r.texts.forEach(t => { const d = document.createElement('div'); d.className = 't'; d.textContent = '🔍 ' + t; d.onclick = () => { $('q').value = t; hideSg(); $('go').click(); }; box.appendChild(d); });
    if (r.texts.length && r.videos.length) box.appendChild(document.createElement('hr'));
    r.videos.forEach(v => { const d = document.createElement('div'); d.className = 'v'; d.innerHTML = `<img src="${v.thumb}"><div>${esc(v.title)}<br><small>${esc(v.channel)} ${esc(v.dur)}</small></div>`; d.onclick = () => { hideSg(); play(v.id); }; box.appendChild(d); });
    box.style.display = (r.texts.length || r.videos.length) ? 'block' : 'none';
  }, 250);
});
$('q').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') { sgId++; hideSg(); } });
document.addEventListener('click', e => { if (!e.target.closest('#sg') && e.target.id !== 'q') hideSg(); });
