import * as V from './vision.js';

const N = window.Native, $ = (s, r = document) => r.querySelector(s), view = $('#view'), bar = $('#bar'), ask = $('#ask');
const media = p => '/media/' + p;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- archivio ---------- */
let db = { v: 1, friends: [], photos: [], phone: true };
try { const t = N.load(); if (t) db = { ...db, ...JSON.parse(t) }; } catch (e) { console.error(e); }
const utf64 = s => { const u = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < u.length; i += 4096) r += String.fromCharCode(...u.subarray(i, i + 4096)); return btoa(r); };
function persist() { const ok = N.save('data.json', utf64(JSON.stringify(db))); if (!ok) toast('Non riesco a salvare: controlla lo spazio libero'); return ok; }
const friend = id => db.friends.find(f => f.id === id);
const mine = id => db.photos.filter(p => p.tags.some(t => t.f === id)).sort((a, b) => b.taken - a.taken);
const all = () => [...db.photos].sort((a, b) => b.taken - a.taken);
let refs = null;
const references = () => refs || (refs = db.photos.flatMap(p => p.tags.filter(t => t.e).map(t => ({ friend: t.f, p: V.unpack(t) }))));

const RINGS = { rosso: ['#d43d3d', '#fff'], arancio: ['#e8842a', '#1d232d'], giallo: ['#ecc22f', '#1d232d'], verde: ['#2f8a53', '#fff'], azzurro: ['#3587c9', '#fff'], viola: ['#7c55b5', '#fff'], rosa: ['#e58db1', '#1d232d'], bianco: ['#fbfbf9', '#1d232d'] };
const ringVars = f => { const r = RINGS[f && f.ring] || ['var(--riga)', 'var(--ink)']; return `--r:${r[0]};--ri:${r[1]}`; };
const nextRing = () => { const k = Object.keys(RINGS), use = k.map(r => db.friends.filter(f => f.ring === r).length); return k[use.indexOf(Math.min(...use))]; };

/* ---------- date e parole ---------- */
const DAY = 864e5, day0 = t => new Date(t).setHours(0, 0, 0, 0);
function when(t) {
  const d = Math.round((day0(Date.now()) - day0(t)) / DAY);
  if (d <= 0) return 'oggi'; if (d === 1) return 'ieri'; if (d < 7) return `${d} giorni fa`;
  return new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
}
const full = t => new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const meets = id => new Set(mine(id).map(p => day0(p.taken))).size;

/* ---------- pezzi ---------- */
const I = {
  cam: '<svg viewBox="0 0 24 24"><path d="M3 8.500h4L9 5.500h6l2 3h4v11H3z"/><circle cx="12" cy="13.500" r="3.600"/></svg>', gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>', x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>', star: '<svg viewBox="0 0 24 24"><path d="M12 3.800l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/></svg>',
  pics: '<svg viewBox="0 0 24 24"><path d="M7 4h13v13H7zM4 8v12h12M8 15l4-4 3 3 2-2 3 3"/></svg>', pen: '<svg viewBox="0 0 24 24"><path d="M5 19l1-4L16 5l3 3L9 18z"/></svg>',
};
const ava = (f, src) => `<span class="ava ${f && f.ring === 'bianco' ? 'w' : ''}" style="${ringVars(f)}"><img src="${src || (f && f.cover ? media(f.cover) : 'pigeon.svg')}" alt=""></span>`;
const row = (f, act, near = '') => `<button class="row" data-do="${act}" data-id="${f.id}">${ava(f)}<span class="x"><b>${esc(f.name)}</b><span class="sub">${esc([f.place, mine(f.id).length ? 'visto ' + when(mine(f.id)[0].taken) : 'nessuna foto'].filter(Boolean).join(', '))}</span></span>${near ? `<span class="near">${near}</span>` : ''}</button>`;
let tt; function toast(s) { const t = $('#toast'); t.textContent = s; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2600); }

let answer = null;
function dialog(html) { closeAsk(); ask.innerHTML = html; ask.showModal(); return new Promise(ok => answer = ok); }
function closeAsk(v) { const a = answer; answer = null; if (ask.open) ask.close(); if (a) a(v); }
ask.addEventListener('cancel', e => { e.preventDefault(); closeAsk(); });
ask.addEventListener('click', e => { if (e.target === ask) closeAsk(); });
const confirmBox = (title, text, yes) => dialog(`<h2>${title}</h2><p>${text}</p><div class="stack"><button class="btn" data-do="yes">${yes}</button><button class="btn s" data-do="no">Annulla</button></div>`);
const choose = (title, list, extra = '') => dialog(`<h2>${title}</h2><div class="list">${list}</div>${extra}<button class="btn s" data-do="no">Annulla</button>`);

/* ---------- navigazione ---------- */
let stack = [{ s: 'friends' }];
const top = () => stack[stack.length - 1];
function go(s, a = {}) { top().y = $('.page')?.scrollTop; stack.push({ s, ...a }); draw(); }
function swap(s, a = {}) { stack[stack.length - 1] = { s, ...a }; draw(); }
function back() {
  if (ask.open) { closeAsk(); return true; }
  if (stack.length < 2) { if (top().s === 'friends') return false; tab('friends'); return true; }
  const w = stack.pop(); if (w.s === 'who') leaveWho(); draw(); return true;
}
function tab(s) { stack = [{ s }]; draw(); }
function draw() {
  const r = top(); if (r.s !== 'cam') camOff();
  const tabs = r.s === 'friends' || r.s === 'photos'; bar.hidden = !tabs;
  bar.innerHTML = tabs ? `<button class="tab" data-do="friends" ${r.s === 'friends' ? 'aria-current="page"' : ''}>Amici</button><button class="cam" data-do="cam" aria-label="Riconosci un piccione">${I.cam}</button><button class="tab" data-do="photos" ${r.s === 'photos' ? 'aria-current="page"' : ''}>Foto</button>` : '';
  screens[r.s](r); const p = $('.page'); if (p && r.y) p.scrollTop = r.y;
}

let query = '';
const byName = (a, b) => a.name.localeCompare(b.name, 'it');
const found = () => db.friends.filter(f => (f.name + ' ' + (f.place || '')).toLowerCase().includes(query.trim().toLowerCase())).sort(byName);
const photoCell = (p, i) => `<button class="cell" data-do="open" data-i="${i}" aria-label="Foto del ${full(p.taken)}"><img loading="lazy" src="${media('thumbs/' + p.id + '.jpg')}" alt=""><span class="dots">${p.tags.map(t => `<i style="${ringVars(friend(t.f))}"></i>`).join('')}</span></button>`;

const screens = {
  friends() {
    const n = db.friends.length, fav = db.friends.filter(f => f.fav).sort(byName);
    if (!n) return view.innerHTML = `<div class="page"><div class="head"><h1>Amici</h1><button class="ic" data-do="settings" aria-label="Impostazioni">${I.gear}</button></div><div class="empty"><img src="pigeon.svg" alt=""><button class="btn" data-do="cam">${I.cam}Fotografa il primo piccione</button><p>Dagli un nome e l'app lo riconoscerà quando lo rivedi. Con tre o quattro foto da lati diversi sbaglia meno.</p><button class="link" data-do="import">Ho già delle foto nel telefono</button></div></div>`;
    view.innerHTML = `<div class="page"><div class="head"><h1>Amici</h1><button class="ic" data-do="settings" aria-label="Impostazioni">${I.gear}</button></div>
      ${n > 7 ? `<input class="search" id="q" type="search" placeholder="Cerca fra ${n} amici" aria-label="Cerca" value="${esc(query)}">` : ''}
      ${fav.length ? `<div class="favs">${fav.map(f => `<button data-do="friend" data-id="${f.id}">${ava(f)}${esc(f.name)}</button>`).join('')}</div>` : ''}
      <div class="list" id="people">${(n > 7 ? found() : [...db.friends].sort(byName)).map(f => row(f, 'friend')).join('')}</div></div>`;
  },
  photos() {
    const ps = all(); let m = '', h = '';
    ps.forEach((p, i) => { const k = new Date(p.taken).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); if (k !== m) { h += `${m ? '</div>' : ''}<h2 class="month">${k[0].toUpperCase() + k.slice(1)}</h2><div class="grid">`; m = k; } h += photoCell(p, i); });
    view.innerHTML = `<div class="page"><div class="head"><h1>Foto</h1><button class="ic" data-do="import" aria-label="Aggiungi foto dal telefono">${I.pics}</button></div>${ps.length ? h + '</div>' : '<p>Qui trovi tutte le foto dei tuoi amici. Scatta la prima con il pulsante rosso, oppure scegline alcune dal telefono.</p>'}</div>`;
  },
  friend({ id }) {
    const f = friend(id); if (!f) return tab('friends');
    const ps = mine(id), m = meets(id), last = ps[0];
    view.innerHTML = `<div class="page solo" style="${ringVars(f)}"><div class="cover"><img src="${f.cover ? media(coverPhoto(f)) : 'pigeon.svg'}" alt="${esc(f.name)}" style="object-position:${coverPos(f)}"><button class="ic l" data-do="back" aria-label="Indietro">${I.back}</button><button class="ic r ${f.fav ? 'on' : ''}" data-do="fav" aria-pressed="${!!f.fav}" aria-label="Preferito">${I.star}</button></div>
      <p class="band">Amici dal ${full(f.since)}</p>
      <div class="head"><h1>${esc(f.name)}</h1><button class="ic" data-do="edit" data-id="${id}" aria-label="Modifica">${I.pen}</button></div>
      <dl class="facts">${f.place ? `<div><dt>Lo trovi qui</dt><dd>${esc(f.place)}</dd></div>` : ''}${f.marks ? `<div><dt>Segni particolari</dt><dd>${esc(f.marks)}</dd></div>` : ''}${last ? `<div><dt>Ultimo incontro</dt><dd>${when(last.taken)[0].toUpperCase() + when(last.taken).slice(1)}${m > 1 ? `, vi siete visti in ${m} giorni diversi` : ''}</dd></div>` : ''}</dl>
      ${ps.length < 3 ? `<p class="hint">${ps.length ? `Ho ${pl(ps.length, 'foto', 'foto')} di ${esc(f.name)}. Aggiungine di altre, da lati diversi, per riconoscerlo meglio.` : `Senza foto non posso riconoscere ${esc(f.name)}.`}</p>` : ''}
      <div class="between"><h2>${pl(ps.length, 'foto', 'foto')}</h2><button class="link" data-do="addto" data-id="${id}">Aggiungi foto</button></div>
      <div class="grid full">${ps.map(photoCell).join('')}</div></div>`;
  },
  edit(r) {
    const f = r.id ? friend(r.id) : { ring: nextRing() };
    view.innerHTML = `<form class="page solo" id="form"><div class="head"><button type="button" class="ic" data-do="back" aria-label="Indietro">${I.back}</button></div>
      <div class="found">${ava(f, r.thumb)}<h1>${r.id ? 'Modifica' : 'Nuovo amico'}</h1></div>
      <div class="field"><label for="n">Nome</label><input class="name" id="n" type="text" maxlength="40" autocomplete="off" autocapitalize="words" value="${esc(f.name)}"></div>
      <fieldset class="field"><legend>Colore dell'anellino</legend><div class="rings">${Object.entries(RINGS).map(([k, v]) => `<label style="--r:${v[0]}"><input type="radio" name="ring" value="${k}" ${k === f.ring ? 'checked' : ''} aria-label="${k}"><i></i></label>`).join('')}</div></fieldset>
      <div class="field"><label for="p">Dove lo incontri</label><input id="p" type="text" maxlength="80" autocomplete="off" placeholder="Il parco, la stazione…" value="${esc(f.place)}"></div>
      <div class="field"><label for="m">Segni particolari</label><textarea id="m" maxlength="400" placeholder="Zoppica, ha una penna bianca…">${esc(f.marks)}</textarea></div>
      <div class="stack"><button class="btn">${r.id ? 'Salva le modifiche' : 'Salva il nuovo amico'}</button>${r.id ? '<button type="button" class="btn t del" data-do="delfriend">Elimina questo amico</button>' : ''}</div></form>`;
    const ring = () => { $('.found .ava').style = ringVars({ ring: $('#form').ring.value }); };
    $('#form').addEventListener('change', ring); if (!r.id) $('#n').focus();
    $('#form').addEventListener('submit', e => {
      e.preventDefault(); const name = $('#n').value.trim(); if (!name) { $('#n').focus(); return toast('Scrivi prima il nome'); }
      const v = { name, ring: $('#form').ring.value, place: $('#p').value.trim(), marks: $('#m').value.trim() };
      if (r.id) { Object.assign(f, v); persist(); back(); return toast('Modifiche salvate'); }
      const nf = { id: uid(), since: Date.now(), fav: false, ...v }; db.friends.push(nf); stack.pop(); assign(r.tag, nf.id, true);
    });
  },
  settings() {
    view.innerHTML = `<div class="page solo"><div class="head"><button class="ic" data-do="back" aria-label="Indietro">${I.back}</button></div><h1 style="margin-bottom:18px">Impostazioni</h1>
      <div class="list" ${N.hasGallery() ? '' : 'hidden'}><label class="sw"><span>Metti le foto che scatti anche nella galleria del telefono, nell'album PidgeonFriends</span><input type="checkbox" id="ph" ${db.phone ? 'checked' : ''}></label></div>
      <h2 style="margin:26px 0 8px">Copia di sicurezza</h2><p style="margin-bottom:14px">Un solo file con amici e foto. Conservalo fuori dal telefono: se disinstalli l'app, il suo archivio si cancella.</p>
      <div class="stack"><button class="btn s" data-do="export">Salva una copia</button><button class="btn s" data-do="restore">Ripristina da una copia</button></div>
      <h2 style="margin:30px 0 8px">Come riconosce</h2><p>Confronta il disegno delle penne e i colori con le foto che hai già salvato. Due piccioni grigi quasi uguali può confonderli: ogni volta che confermi o correggi, impara. Tutto succede sul telefono, l'app non usa internet.</p></div>`;
    $('#ph').addEventListener('change', e => { db.phone = e.target.checked; persist(); });
  },
  cam: () => camOn(),
  who: () => drawWho(),
  view(r) {
    const ps = r.id ? mine(r.id) : all(); if (!ps.length) return back(); r.i = Math.min(r.i, ps.length - 1);
    view.innerHTML = `<div class="view"><button class="ic" data-do="back" aria-label="Indietro">${I.back}</button><div class="roll">${ps.map(p => `<div><img loading="lazy" src="${media('photos/' + p.id + '.jpg')}" alt="${esc(p.tags.map(t => friend(t.f)?.name).join(', '))}"></div>`).join('')}</div><div class="under"></div></div>`;
    const roll = $('.roll'), under = () => { const p = ps[r.i]; $('.under').innerHTML = `<p>${full(p.taken)}</p><div class="chips">${p.tags.map((t, k) => `<button class="chip" data-do="retag" data-p="${p.id}" data-k="${k}">${ava(friend(t.f), media(t.thumb))}${esc(friend(t.f)?.name)}</button>`).join('')}</div><div class="acts">${r.id ? `<button class="btn s" data-do="cover" data-p="${p.id}">Usa come ritratto</button>` : ''}<button class="btn s" data-do="delphoto" data-p="${p.id}">Elimina foto</button></div>`; };
    roll.scrollLeft = r.i * roll.clientWidth; under();
    roll.addEventListener('scroll', () => { const i = Math.round(roll.scrollLeft / roll.clientWidth); if (i !== r.i && ps[i]) { r.i = i; under(); } }, { passive: true });
  },
};
const coverTag = f => { for (const p of db.photos) for (const t of p.tags) if (t.thumb === f.cover) return [p, t]; return []; };
const coverPhoto = f => { const [p] = coverTag(f); return p ? 'photos/' + p.id + '.jpg' : f.cover; };
const coverPos = f => { const [, t] = coverTag(f); if (!t) return 'center'; const q = (a, l) => Math.round(Math.max(0, Math.min(1, l < 1 ? (a + l / 2 - .2) / .6 : .5)) * 100); return `${q(t.box[0], t.box[2])}% ${q(t.box[1], t.box[3])}%`; };

/* ---------- fotocamera ---------- */
let cam = null;
async function camOn() {
  const me = cam = { zoom: 1, dig: 1, tracks: [] };
  view.innerHTML = `<div id="cam"><video autoplay playsinline muted></video><div class="boxes"></div><div class="top"><button class="ic" data-do="back" aria-label="Chiudi">${I.x}</button><span class="say" role="status">Accendo la fotocamera…</span></div>
    <div class="low"><div class="zoom">${[1, 2, 4].map(z => `<button data-do="zoom" data-z="${z}" aria-pressed="${z === 1}">${z}×</button>`).join('')}</div><button class="ic" data-do="import" aria-label="Scegli foto dal telefono">${I.pics}</button><button class="shut" data-do="shoot" aria-label="Scatta"></button><span></span></div></div>`;
  const v = me.v = $('video');
  try {
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (cam !== me) return st.getTracks().forEach(t => t.stop());
    me.st = st; N.awake(true); v.srcObject = st; await v.play().catch(() => { });
  } catch (e) {
    if (cam !== me) return;
    const no = e.name === 'NotAllowedError' || e.name === 'SecurityError';
    $('#cam').insertAdjacentHTML('beforeend', `<div class="msg"><h2>${no ? 'La fotocamera è bloccata' : 'La fotocamera non parte'}</h2><p>${no ? 'Consenti la fotocamera a PidgeonFriends nelle impostazioni del telefono, poi torna qui.' : 'Forse la sta usando un\'altra app. Chiudila e riprova.'}</p><button class="btn" data-do="${no ? 'phoneset' : 'recam'}">${no ? 'Apri le impostazioni' : 'Riprova'}</button><button class="btn s" style="color:#fff" data-do="import">Scegli una foto dal telefono</button><button class="btn t" style="color:#fff" data-do="back">Indietro</button></div>`);
    return;
  }
  me.track = me.st.getVideoTracks()[0];
  pinch($('#cam')); say('Preparo il riconoscimento…');
  try { await V.start(); } catch (e) { console.error(e); return cam === me && say('Posso scattare, ma non riconoscere'); }
  if (cam === me) look(me);
}
function camOff() { if (cam) { cam.st?.getTracks().forEach(t => t.stop()); cam = null; N.awake(false); } }
const say = s => { const e = $('#cam .say'); if (e && e.textContent !== s) e.textContent = s; };
/** Parte del fotogramma che si vede davvero sullo schermo, zoom digitale compreso. */
function seen(c) {
  const { videoWidth: w, videoHeight: h } = c.v, W = c.v.clientWidth, H = c.v.clientHeight, k = Math.max(W / w, H / h) * c.dig;
  return { x: (w - W / k) / 2, y: (h - H / k) / 2, w: W / k, h: H / k };
}
function setZoom(z) {
  const c = cam; if (!c || !c.st) return; c.zoom = Math.max(1, Math.min(8, z));
  let hw = 1; if (!c.caps && !c.soft) try { c.caps = c.track.getCapabilities().zoom; } catch (e) { }
  if (c.caps && c.caps.max > 1) { hw = Math.max(1, c.caps.min, Math.min(c.zoom, c.caps.max)); c.track.applyConstraints({ advanced: [{ zoom: hw }] }).catch(() => { c.caps = null; c.soft = true; setZoom(c.zoom); }); }
  c.dig = c.zoom / hw; c.v.style.transform = c.dig > 1.01 ? `scale(${c.dig})` : '';
  document.querySelectorAll('.zoom button').forEach(b => b.setAttribute('aria-pressed', Math.abs(+b.dataset.z - c.zoom) < .15));
}
function pinch(el) {
  const p = new Map(); let d0, z0; const dist = () => { const [a, b] = [...p.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  el.addEventListener('pointerdown', e => { p.set(e.pointerId, [e.clientX, e.clientY]); if (p.size === 2) { d0 = dist(); z0 = cam?.zoom || 1; } });
  el.addEventListener('pointermove', e => { if (p.has(e.pointerId)) { p.set(e.pointerId, [e.clientX, e.clientY]); if (p.size === 2) setZoom(z0 * dist() / d0); } });
  for (const k of ['pointerup', 'pointercancel']) el.addEventListener(k, e => p.delete(e.pointerId));
}
const over = (a, b) => { const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)); return w * h / (a.w * a.h + b.w * b.h - w * h); };
async function look(me) {
  for (let turn = 0; cam === me; turn++) {
    if (me.v.readyState < 2 || document.hidden || ask.open) { await new Promise(r => setTimeout(r, 250)); continue; }
    let boxes; try { const r = seen(me), k = Math.min(1, 1280 / Math.max(r.w, r.h)); boxes = await V.live(await createImageBitmap(me.v, r.x, r.y, r.w, r.h, { resizeWidth: Math.round(r.w * k), resizeHeight: Math.round(r.h * k) }), turn); }
    catch (e) { console.error(e); await new Promise(r => setTimeout(r, 600)); continue; }
    if (cam !== me) return;
    // Lo stesso piccione in più fotogrammi: la media dei punteggi traballa meno
    me.tracks = boxes.map(b => {
      const o = me.tracks.filter(t => over(t.b, b) > .3).sort((x, y) => over(y.b, b) - over(x.b, b))[0], sc = new Map(o ? o.sc : []);
      if (b.e) { const l = V.rank(b, references()); for (const s of l) sc.set(s.friend, sc.has(s.friend) ? .55 * sc.get(s.friend) + .45 * s.score : s.score); }
      return { b, sc, seen: !!b.e || !!(o && o.seen), miss: 0 };
    // Un piccione perso per un attimo resta segnato per un paio di fotogrammi
    }).concat(me.tracks.filter(t => ++t.miss < 3 && !boxes.some(b => over(t.b, b) > .3)));
    $('.boxes').innerHTML = me.tracks.map(t => {
      const l = [...t.sc].map(([friend, score]) => ({ friend, score })).sort((a, b) => b.score - a.score), v = V.verdict(l), f = v !== 'no' && friend(l[0].friend);
      return `<div class="box" style="left:${t.b.x * 100}%;top:${t.b.y * 100}%;width:${t.b.w * 100}%;height:${t.b.h * 100}%;${f ? ringVars(f) : ''}">${f ? `<b>${v === 'sure' ? '' : 'Forse '}${esc(f.name)}</b>` : t.seen && db.friends.length ? '<b>Mai visto</b>' : ''}</div>`;
    }).join('');
    say(me.tracks.length ? `Vedo ${pl(me.tracks.length, 'piccione', 'piccioni')}` : 'Cerco un piccione…');
    await new Promise(r => setTimeout(r, 50));
  }
}
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w); c.height = Math.round(h); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; return [c, x]; };
function shoot() {
  const c = cam; if (!c || !c.v || c.v.readyState < 2) return;
  const r = seen(c), [cv, x] = canvas(r.w, r.h); x.drawImage(c.v, r.x, r.y, r.w, r.h, 0, 0, cv.width, cv.height);
  swap('who', {}); identify([{ cv, taken: Date.now(), own: true }]);
}

/* ---------- chi è? ---------- */
let W = null; // { list, i, cv, tags, sel, busy, to }, un tag è { box, p, wait, list, v, f, thumb }
async function identify(list, to) {
  W = { list, i: -1, to, tags: [], sel: 0, busy: true }; if (top().s !== 'who') go('who'); await nextShot();
}
async function nextShot() {
  const w = W; w.i++; if (w.i >= w.list.length) return doneWho();
  Object.assign(w, { cv: null, tags: [], sel: 0, busy: true, id: null, err: null, draw: false }); drawWho();
  const s = w.list[w.i];
  try {
    if (s.cv) w.cv = s.cv;
    else { const im = new Image(); im.src = s.url; await im.decode(); const k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight)); const [cv, x] = canvas(im.naturalWidth * k, im.naturalHeight * k); x.drawImage(im, 0, 0, cv.width, cv.height); w.cv = cv; }
    w.src = URL.createObjectURL(await new Promise(r => w.cv.toBlob(r, 'image/jpeg', .85)));
  } catch (e) { console.error(e); if (W !== w) return; toast('Non riesco ad aprire questa foto'); return nextShot(); }
  if (W !== w) return; drawWho();
  try { await V.start(); w.tags = (await V.find(await createImageBitmap(w.cv))).map(box => ({ box, wait: true })); } catch (e) { console.error(e); w.err = e; }
  if (W !== w) return;
  const score = t => t.box.w * t.box.h * (1 - .6 * Math.hypot(t.box.x + t.box.w / 2 - .5, t.box.y + t.box.h / 2 - .5));
  w.sel = w.tags.reduce((m, t, i) => score(t) > score(w.tags[m]) ? i : m, 0); w.busy = false; drawWho();
  // Prima il piccione scelto, poi gli altri mentre si guarda il risultato
  for (const tags = w.tags; ;) {
    const t = tags[w.sel]?.wait ? tags[w.sel] : tags.find(t => t.wait); if (!t) return;
    try { t.p = await V.printOf(await createImageBitmap(w.cv), t.box); } catch (e) { console.error(e); }
    if (W !== w || w.tags !== tags) return;
    t.wait = false; judge(t); if (tags[w.sel] === t && !w.draw) drawWho();
  }
}
function judge(t) { t.list = V.rank(t.p, references()); t.v = V.verdict(t.list); }
function thumb(box, size = 360) {
  const { cv } = W, s = Math.min(Math.max(box.w * cv.width, box.h * cv.height) * 1.2, Math.min(cv.width, cv.height)), cx = (box.x + box.w / 2) * cv.width, cy = (box.y + box.h / 2) * cv.height;
  const x0 = Math.max(0, Math.min(cv.width - s, cx - s / 2)), y0 = Math.max(0, Math.min(cv.height - s, cy - s / 2)), [c, x] = canvas(size, size); x.drawImage(cv, x0, y0, s, s, 0, 0, size, size); return c.toDataURL('image/jpeg', .88);
}
function drawWho() {
  const w = W; if (!w || top().s !== 'who') return;
  const t = w.tags[w.sel], many = w.list.length > 1, left = w.tags.filter(t => !t.f).length;
  let h = '';
  const tail = `<div class="between" style="margin:6px 0 0"><button class="link" data-do="byhand">${w.tags.length ? 'Manca un piccione?' : 'Lo indico io'}</button><button class="link" data-do="next">${w.tags.some(t => t.f) ? 'Fine' : many ? 'Salta la foto' : 'Lascia stare'}</button></div>`;
  if (w.draw) h = `<h1 style="font-size:28px">Traccia un riquadro intorno al piccione</h1><p style="margin:8px 0 16px">Trascina il dito da un angolo all'altro, stretto intorno al corpo.</p><button class="btn s" data-do="nodraw">Annulla</button>`;
  else if (w.busy || t?.wait) h = `<div class="found"><span class="spin"></span><h1 style="font-size:28px">Guardo le penne…</h1></div>`;
  else if (!t) h = `<h1 style="font-size:28px">${w.err ? 'Il riconoscimento non parte' : 'Non vedo piccioni qui'}</h1><p style="margin:8px 0 16px">${w.err ? 'Aggiorna “Android System WebView” dal Play Store. Intanto puoi indicare tu il piccione e salvarlo.' : 'Se c\'è, indicalo tu con il dito.'}</p><button class="btn" data-do="byhand">Lo indico io</button><button class="btn t" data-do="next">${many ? 'Salta la foto' : 'Lascia stare'}</button>`;
  else {
    t.thumb ||= thumb(t.box);
    if (t.f) { const f = friend(t.f); h = `<div class="found">${ava(f, t.thumb)}<div><h1>${esc(f.name)}</h1><p>Foto salvata</p></div></div><div class="stack">${left ? '<p>Tocca un altro piccione nella foto per dirmi chi è.</p>' : ''}<button class="btn" data-do="next">${w.i + 1 < w.list.length ? 'Prossima foto' : 'Fine'}</button><button class="btn t" data-do="other">Ho sbagliato, non è lui</button></div>`; }
    else if (w.to && friend(w.to)) { const f = friend(w.to), o = t.v === 'sure' && t.list[0].friend !== w.to && friend(t.list[0].friend); h = `<div class="found">${ava(f, t.thumb)}<div><h1>È ${esc(f.name)}?</h1>${o ? `<p>A me sembra ${esc(o.name)}.</p>` : ''}</div></div><div class="stack"><button class="btn" data-do="is" data-id="${f.id}">Sì, aggiungi la foto</button><button class="btn s" data-do="other">No, è un altro</button></div>${tail}`; }
    else if (t.v === 'sure') { const f = friend(t.list[0].friend); h = `<div class="found sure">${ava(f, t.thumb)}<div><h1>È ${esc(f.name)}!</h1><p class="sub">Visto ${when((mine(f.id)[0] || { taken: Date.now() }).taken)}${f.place ? ', ' + esc(f.place) : ''}</p></div></div><div class="stack"><button class="btn" data-do="is" data-id="${f.id}">Sì, è ${esc(f.name)}</button><button class="btn s" data-do="other">No, è un altro</button></div>${tail}`; }
    else if (t.v === 'maybe') { h = `<h1 style="font-size:28px;margin-bottom:10px">Forse lo conosco. È uno di loro?</h1><div class="list">${t.list.filter(s => s.score >= V.MAYBE - .04).slice(0, 3).map(s => row(friend(s.friend), 'is', s.score >= V.SURE ? 'molto simile' : s.score >= (V.SURE + V.MAYBE) / 2 ? 'simile' : 'un po\' simile')).join('')}</div><div class="stack"><button class="btn s" data-do="new">No, è un nuovo amico</button>${db.friends.length > 1 ? '<button class="btn t" data-do="other">È un altro amico</button>' : ''}</div>${tail}`; }
    else h = `<div class="found">${ava(null, t.thumb)}<h1>${db.friends.length ? 'Questo non lo conosco' : 'Piacere di conoscerlo'}</h1></div><div class="stack"><button class="btn" data-do="new">Aggiungi ai miei amici</button>${db.friends.length ? '<button class="btn s" data-do="other">È un amico che ho già</button>' : ''}</div>${tail}`;
  }
  const ratio = w.cv ? w.cv.width / w.cv.height : 1;
  view.innerHTML = `<div class="who"><div class="shot"><button class="ic" data-do="back" aria-label="Chiudi">${I.x}</button>${many ? `<span class="count">${w.i + 1} di ${w.list.length}</span>` : ''}${w.src && w.cv ? `<div class="fit" style="aspect-ratio:${ratio}"><img src="${w.src}" alt="">${w.draw ? '' : w.tags.map((t, i) => `<button class="mark ${i === w.sel ? 'sel' : ''} ${t.f ? 'done' : ''}" data-do="sel" data-i="${i}" aria-label="Piccione ${i + 1}" style="left:${t.box.x * 100}%;top:${t.box.y * 100}%;width:${t.box.w * 100}%;height:${t.box.h * 100}%;${t.f ? ringVars(friend(t.f)) : ''}"></button>`).join('')}</div>` : ''}</div><div class="panel">${h}</div></div>`;
  const fit = $('.fit'); if (!fit) return;
  const s = $('.shot'), size = () => { const k = s.clientWidth / s.clientHeight > ratio; fit.style.width = k ? s.clientHeight * ratio + 'px' : '100%'; fit.style.height = k ? '100%' : s.clientWidth / ratio + 'px'; }; size();
  if (w.draw) handDraw(fit);
}
function handDraw(fit) {
  let a, m; const at = e => { const r = fit.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
  const box = b => ({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) });
  fit.onpointerdown = e => { a = at(e); fit.setPointerCapture(e.pointerId); m?.remove(); m = document.createElement('div'); m.className = 'mark sel'; fit.append(m); };
  fit.onpointermove = e => { if (!a) return; const b = box(at(e)); for (const [k, v] of [['left', b.x], ['top', b.y], ['width', b.w], ['height', b.h]]) m.style[k] = v * 100 + '%'; };
  fit.onpointerup = async e => {
    if (!a) return; const b = box(at(e)), w = W; a = null; if (b.w * w.cv.width < 40 || b.h * w.cv.height < 40) { m.remove(); return toast('Riquadro troppo piccolo, riprova'); }
    w.draw = false; w.busy = true; drawWho(); let p = null; try { await V.start(); p = await V.printOf(await createImageBitmap(w.cv), b); } catch (x) { console.error(x); }
    if (W !== w) return; const t = { box: b, p }; judge(t); w.tags.push(t); w.sel = w.tags.length - 1; w.busy = false; drawWho();
  };
  fit.onpointercancel = () => { a = null; m?.remove(); };
}
const cut = u => u.slice(u.indexOf(',') + 1);
/** Salva la foto (una volta sola) e collega questo piccione all'amico. */
function assign(t, id, fresh) {
  const w = W, f = friend(id), s = w.list[w.i]; let p = w.id && db.photos.find(p => p.id === w.id);
  if (!p) {
    const nid = uid(), cs = Math.min(w.cv.width, w.cv.height), [c, x] = canvas(360, 360), q = (v, l) => Math.max(0, Math.min(l - cs, v * l - cs / 2));
    x.drawImage(w.cv, q(t.box.x + t.box.w / 2, w.cv.width), q(t.box.y + t.box.h / 2, w.cv.height), cs, cs, 0, 0, 360, 360);
    if (!N.save(`photos/${nid}.jpg`, cut(w.cv.toDataURL('image/jpeg', .9))) || !N.save(`thumbs/${nid}.jpg`, cut(c.toDataURL('image/jpeg', .85)))) { if (fresh) db.friends = db.friends.filter(x => x !== f); drawWho(); return toast('Non riesco a salvare: controlla lo spazio libero'); }
    p = { id: nid, taken: s.taken || Date.now(), tags: [] }; db.photos.push(p); w.id = nid;
    if (s.own && db.phone) N.toGallery(`photos/${nid}.jpg`, `${f.name} ${new Date(p.taken).toLocaleString('sv-SE').replace(/:/g, '.')}`);
  }
  if (t.tag) { unlink(p, t.tag, true); }
  t.thumb ||= thumb(t.box); const th = `thumbs/${p.id}-${uid()}.jpg`; N.save(th, cut(t.thumb));
  const r4 = v => Math.round(v * 1e4) / 1e4; t.tag = { f: id, box: [t.box.x, t.box.y, t.box.w, t.box.h].map(r4), thumb: th, ...V.pack(t.p) }; p.tags.push(t.tag); t.f = id; if (!f.cover) f.cover = th; f.since = Math.min(f.since, p.taken);
  refs = null; persist(); w.tags.forEach(o => { if (!o.f && !o.wait) judge(o); });
  const l = w.tags.findIndex(o => !o.f); toast(fresh ? `${f.name} è fra i tuoi amici` : `Foto aggiunta a ${f.name}`);
  if (l < 0) return nextShot(); w.sel = w.tags.indexOf(t); if (top().s !== 'who') draw(); else drawWho();
}
function unlink(p, tag, keep) {
  p.tags = p.tags.filter(t => t !== tag); N.remove(tag.thumb); const f = friend(tag.f); refs = null;
  if (f && f.cover === tag.thumb) { const n = mine(f.id)[0]; f.cover = n ? n.tags.find(t => t.f === f.id).thumb : null; }
  if (!p.tags.length && !keep) { db.photos = db.photos.filter(x => x !== p); N.remove(`photos/${p.id}.jpg`); N.remove(`thumbs/${p.id}.jpg`); }
}
function leaveWho() { if (W?.src) URL.revokeObjectURL(W.src); W = null; N.clearInbox(); }
function doneWho() { const p = W.id, to = W.to, last = p && db.photos.find(x => x.id === p); leaveWho(); if (top().s === 'who') stack.pop(); const f = last && last.tags[last.tags.length - 1]?.f; if (!stack.length) stack = [{ s: 'friends' }]; if (f && !to && top().s !== 'friend') return go('friend', { id: f }); draw(); }

/* ---------- azioni ---------- */
let pickFor = null;
const act = {
  friends: () => tab('friends'), photos: () => tab('photos'), back, settings: () => go('settings'),
  cam: () => go('cam'), recam: () => draw(), shoot, zoom: d => setZoom(+d.z), phoneset: () => N.openSettings(),
  import: () => { pickFor = null; N.pick(); }, addto: d => { pickFor = d.id; N.pick(); },
  friend: d => go('friend', { id: d.id }), edit: d => go('edit', { id: d.id }),
  fav: () => { const f = friend(top().id); f.fav = !f.fav; persist(); top().y = $('.page').scrollTop; draw(); toast(f.fav ? `${f.name} è fra i preferiti` : `${f.name} non è più fra i preferiti`); },
  open: d => go('view', { i: +d.i, id: top().s === 'friend' ? top().id : null }),
  yes: () => closeAsk(true), no: () => closeAsk(), picked: d => closeAsk(d.id), brandnew: () => closeAsk('new'),
  sel: d => { W.sel = +d.i; drawWho(); }, is: d => assign(W.tags[W.sel], d.id), new: () => { const t = W.tags[W.sel]; t.thumb ||= thumb(t.box); go('edit', { tag: t, thumb: t.thumb }); },
  next: () => nextShot(), byhand: () => { W.draw = true; drawWho(); }, nodraw: () => { W.draw = false; drawWho(); },
  async other() {
    const t = W.tags[W.sel], sc = new Map((t.list || []).map(s => [s.friend, s.score])), l = db.friends.filter(f => f.id !== t.f).sort((a, b) => (sc.get(b.id) ?? 0) - (sc.get(a.id) ?? 0));
    const id = await choose('Chi è?', l.map(f => row(f, 'picked')).join(''), '<button class="btn" data-do="brandnew" style="margin-bottom:10px">Un nuovo amico</button>'); if (id === 'new') act.new(); else if (id) assign(t, id);
  },
  async retag(d) {
    const p = db.photos.find(p => p.id === d.p), t = p.tags[+d.k], f = friend(t.f), l = db.friends.filter(x => x.id !== f.id).sort(byName);
    const id = await choose(`${esc(f.name)} in questa foto`, `<button class="row" data-do="picked" data-id="see">${ava(f)}<span class="x"><b>Apri la sua scheda</b></span></button>`, `${l.length ? '<button class="btn s" data-do="picked" data-id="move" style="margin-bottom:10px">Non è lui: scegli un altro amico</button>' : ''}`);
    if (id === 'see') { stack = stack.filter(r => r.s !== 'view'); return top().id === f.id ? draw() : go('friend', { id: f.id }); }
    if (id !== 'move') return; const to = await choose('Chi è?', l.map(x => row(x, 'picked')).join('')); if (!to) return;
    if (f.cover === t.thumb) { t.f = to; const n = mine(f.id)[0]; f.cover = n ? n.tags.find(x => x.f === f.id).thumb : null; } else t.f = to;
    const g = friend(to); if (!g.cover) g.cover = t.thumb; refs = null; persist(); draw(); toast(`Foto spostata a ${g.name}`);
  },
  cover: d => { const f = friend(top().id); f.cover = db.photos.find(p => p.id === d.p).tags.find(t => t.f === f.id).thumb; persist(); toast('Ritratto cambiato'); },
  async delphoto(d) { if (!await confirmBox('Eliminare questa foto?', 'Sparisce dall\'app. Se l\'avevi scattata qui, la copia nella galleria del telefono resta.', 'Elimina la foto')) return; const p = db.photos.find(p => p.id === d.p); [...p.tags].forEach(t => unlink(p, t)); persist(); draw(); toast('Foto eliminata'); },
  async delfriend() {
    const f = friend(top().id), n = mine(f.id).length; if (!await confirmBox(`Eliminare ${esc(f.name)}?`, n ? `Dall'app spariscono anche le foto in cui c'è solo ${esc(f.name)}. Non si può annullare.` : 'Non si può annullare.', 'Elimina')) return;
    db.photos.slice().forEach(p => p.tags.filter(t => t.f === f.id).forEach(t => unlink(p, t))); db.friends = db.friends.filter(x => x !== f); refs = null; persist(); tab('friends'); toast(`${f.name} eliminato`);
  },
  export: () => N.exportBackup(`PidgeonFriends ${new Date().toLocaleDateString('sv-SE')}.zip`),
  async restore() { if (!db.friends.length || await confirmBox('Sostituire l\'archivio?', 'Gli amici e le foto di adesso vengono sostituiti da quelli della copia.', 'Scegli la copia')) N.importBackup(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) act[b.dataset.do]?.(b.dataset); });
document.addEventListener('input', e => { if (e.target.id === 'q') { query = e.target.value; const l = found(); $('#people').innerHTML = l.map(f => row(f, 'friend')).join('') || '<p style="padding:20px">Nessun amico con questo nome.</p>'; } });
document.addEventListener('visibilitychange', () => { if (top().s !== 'cam') return; if (document.hidden) camOff(); else draw(); });
addEventListener('resize', () => { if (top().s === 'who' && !W?.draw && document.activeElement?.tagName !== 'INPUT') drawWho(); });

/** Chiamate che arrivano da Android. */
window.app = {
  back: () => back(),
  opening: n => toast(n > 1 ? `Apro ${n} foto…` : 'Apro la foto…'),
  picked: list => { if (!list.length) return toast('Nessuna foto aperta'); const to = pickFor; pickFor = null; if (top().s === 'cam') stack.pop(); identify(list, to); },
  backup: (kind, ok) => { if (kind === 'import' && ok) return location.reload(); toast(ok ? 'Copia salvata' : kind === 'import' ? 'Questo file non è una copia di PidgeonFriends' : 'Copia non salvata'); },
};
draw();
