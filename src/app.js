const $ = id => document.getElementById(id); let player, cur = null, repeat = false, cfg = {};
function show(items) { $('list').style.display = 'grid'; $('pl').style.display = 'none'; $('list').innerHTML = ''; items.forEach(v => { const d = document.createElement('div'); d.className = 'c'; d.innerHTML = `<img src="${v.thumb}"><div>${esc(v.title)}<br><small>${esc(v.channel)} ${esc(v.dur)}</small></div>`; d.onclick = () => play(v.id); $('list').appendChild(d); }); }
function esc(s) { return String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
async function play(id) {
  $('list').style.display = 'none'; $('pl').style.display = 'block';
  const r = await mbg.play(id); cur = r; $('ttl').textContent = r.title + ' — ' + r.channel;
  const url = URL.createObjectURL(new Blob([r.mpd], { type: 'application/dash+xml' }));
  if (player) player.reset(); player = dashjs.MediaPlayer().create(); player.initialize($('v'), url, true);
  player.on('streamInitialized', () => { const q = $('ql'); q.innerHTML = '<option value="-1">تلقائي</option>'; player.getBitrateInfoListFor('video').forEach((b, i) => q.innerHTML += `<option value="${i}">${b.height}p</option>`); });
}
$('ql').onchange = e => { const i = +e.target.value; player.updateSettings({ streaming: { abr: { autoSwitchBitrate: { video: i < 0 } } } }); if (i >= 0) player.setQualityFor('video', i); };
$('v').onended = () => { if (repeat) { $('v').currentTime = 0; $('v').play(); } else if (cfg.autoplay === 'related' && cur?.related?.length) play(cur.related[0].id); };
$('rep').onclick = () => { repeat = !repeat; $('rep').classList.toggle('on', repeat); };
$('go').onclick = async () => show(await mbg.search($('q').value)); $('q').onkeydown = e => { if (e.key === 'Enter') $('go').click(); };
$('back').onclick = () => { $('v').pause(); $('list').style.display = 'grid'; $('pl').style.display = 'none'; };
$('mn').onclick = () => mbg.mini(true); $('mx').onclick = () => mbg.mini(false);
$('set').onclick = async () => {
  const a = confirm('نافذة مصغّرة فوق الساعة؟ (موافق = فوق الساعة، إلغاء = فوق أيقونات البرنامج)'); cfg = await mbg.setCfg({ miniAnchor: a ? 'clock' : 'icons' });
  const t = confirm('التشغيل التلقائي: موافق = فيديو مشابه، إلغاء = إعادة نفس الفيديو'); cfg = await mbg.setCfg({ autoplay: t ? 'related' : 'repeat' }); repeat = !t; $('rep').classList.toggle('on', repeat);
};
mbg.onMini(m => document.body.classList.toggle('mini', m));
(async () => { cfg = await mbg.getCfg(); repeat = cfg.autoplay === 'repeat'; try { show(await mbg.home()); } catch { show([]); }
  try { const u = await mbg.checkUpdate(); if (u.newer && confirm('يوجد تحديث ' + u.latest + '. تحديث الآن؟')) mbg.installUpdate(u.exe); } catch {} })();
