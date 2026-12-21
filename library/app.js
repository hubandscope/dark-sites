{
'use strict';

// ---------- constants ----------
const UK_LAT = 52.4;            // Warwickshire; used for "how high does it get from the UK"
const PAGE = 60;
const CATS = [
  ['M', 'Messier', /^M (\d+)$/], ['C', 'Caldwell', /^C (\d+)$/], ['NGC', 'NGC', /^NGC (\d+)$/],
  ['IC', 'IC', /^IC (\d+)$/], ['Sh2', 'Sharpless', /^Sh2-(\d+)$/], ['B', 'Barnard', /^B (\d+)$/],
  ['vdB', 'van den Bergh', /^vdB (\d+)$/], ['LDN', 'Lynds dark', /^LDN (\d+)$/], ['LBN', 'Lynds bright', /^LBN (\d+)$/],
  ['Cr', 'Collinder', /^Cr (\d+)$/], ['Mel', 'Melotte', /^Mel (\d+)$/], ['Arp', 'Arp', /^Arp (\d+)$/],
  ['HCG', 'Hickson', /^HCG (\d+)$/], ['RCW', 'RCW', /^RCW (\d+)$/], ['Tr', 'Trumpler', /^Tr (\d+)$/],
  ['St', 'Stock', /^St (\d+)$/], ['all', 'All catalogues', null],
];
const TYPES = {
  G: 'Galaxy', GI: 'Interacting galaxies', 'GC+': 'Galaxy cluster', GCl: 'Globular cluster', OCl: 'Open cluster',
  CN: 'Cluster with nebula', Ast: 'Star cloud or asterism', PN: 'Planetary nebula', DN: 'Dark nebula',
  RN: 'Reflection nebula', EN: 'Emission nebula', SNR: 'Supernova remnant', Star: 'Star', Other: 'Other',
};
const CONST = {And:'Andromeda',Ant:'Antlia',Aps:'Apus',Aqr:'Aquarius',Aql:'Aquila',Ara:'Ara',Ari:'Aries',Aur:'Auriga',Boo:'Boötes',Cae:'Caelum',Cam:'Camelopardalis',Cnc:'Cancer',CVn:'Canes Venatici',CMa:'Canis Major',CMi:'Canis Minor',Cap:'Capricornus',Car:'Carina',Cas:'Cassiopeia',Cen:'Centaurus',Cep:'Cepheus',Cet:'Cetus',Cha:'Chamaeleon',Cir:'Circinus',Col:'Columba',Com:'Coma Berenices',CrA:'Corona Australis',CrB:'Corona Borealis',Crv:'Corvus',Crt:'Crater',Cru:'Crux',Cyg:'Cygnus',Del:'Delphinus',Dor:'Dorado',Dra:'Draco',Equ:'Equuleus',Eri:'Eridanus',For:'Fornax',Gem:'Gemini',Gru:'Grus',Her:'Hercules',Hor:'Horologium',Hya:'Hydra',Hyi:'Hydrus',Ind:'Indus',Lac:'Lacerta',Leo:'Leo',LMi:'Leo Minor',Lep:'Lepus',Lib:'Libra',Lup:'Lupus',Lyn:'Lynx',Lyr:'Lyra',Men:'Mensa',Mic:'Microscopium',Mon:'Monoceros',Mus:'Musca',Nor:'Norma',Oct:'Octans',Oph:'Ophiuchus',Ori:'Orion',Pav:'Pavo',Peg:'Pegasus',Per:'Perseus',Phe:'Phoenix',Pic:'Pictor',Psc:'Pisces',PsA:'Piscis Austrinus',Pup:'Puppis',Pyx:'Pyxis',Ret:'Reticulum',Sge:'Sagitta',Sgr:'Sagittarius',Sco:'Scorpius',Scl:'Sculptor',Sct:'Scutum',Ser:'Serpens',Sex:'Sextans',Tau:'Taurus',Tel:'Telescopium',Tri:'Triangulum',TrA:'Triangulum Australe',Tuc:'Tucana',UMa:'Ursa Major',UMi:'Ursa Minor',Vel:'Vela',Vir:'Virgo',Vol:'Volans',Vul:'Vulpecula'};
// Common astro camera sensors: [label, width mm, height mm]
const SENSORS = [
  ['APS-C DSLR / mirrorless or IMX571 (23.5 × 15.6 mm)', 23.5, 15.6],
  ['Full frame (36 × 24 mm)', 36, 24],
  ['Four Thirds / IMX294 (19.1 × 13 mm)', 19.1, 13],
  ['IMX533 square (11.3 × 11.3 mm)', 11.3, 11.3],
  ['IMX585 / IMX485 (11.2 × 6.3 mm)', 11.2, 6.3],
  ['Smart scope size, Seestar S50 class (5.6 × 3.2 mm)', 5.6, 3.2],
];
const KIT = [
  [0, 135, 'a camera lens on a star tracker'],
  [135, 300, 'a camera lens or a small refractor such as a 50–60 mm'],
  [300, 600, 'a small refractor (70–80 mm) or a fast astrograph'],
  [600, 1100, 'a 100–130 mm refractor or a 150–200 mm Newtonian'],
  [1100, 2000, 'an 8 inch SCT or RC with a reducer, or a 200 mm+ Newtonian'],
  [2000, 1e9, 'an 8–11 inch SCT or RC at native focal length, with good seeing'],
];
const fovDeg = (mm, f) => 2 * Math.atan(mm / (2 * f)) * 180 / Math.PI;
const kitFor = f => KIT.find(([a, b]) => f >= a && f < b)[2];
const roundF = f => f < 100 ? Math.round(f / 5) * 5 : f < 1000 ? Math.round(f / 10) * 10 : Math.round(f / 50) * 50;
// Focal length that makes the object fill a share of the frame's long side, checking the short side too.
function focalFor(o, sensor, fill) {
  const [, w, h] = sensor, big = (o.s || 0) / 60, small = (o.s2 || o.s || 0) / 60;
  const fw = w * fill / (2 * Math.tan(big * Math.PI / 360));
  const fh = h * 0.9 / (2 * Math.tan(small * Math.PI / 360));
  return Math.min(fw, fh);
}
function focalHTML(o) {
  const si = Math.min(store.get('sensor', 0), SENSORS.length - 1), sensor = SENSORS[si];
  const opts = SENSORS.map((x, i) => `<option value="${i}" ${i === si ? 'selected' : ''}>${esc(x[0])}</option>`).join('');
  let body;
  if (!o.s) body = `<p>No size is listed for ${esc(o.id)}, so it's probably small: use the longest focal length you have.</p>`;
  else {
    const ideal = roundF(focalFor(o, sensor, 0.6)), lo = roundF(focalFor(o, sensor, 0.35)), hi = roundF(focalFor(o, sensor, 0.8));
    const fw = fovDeg(sensor[1], ideal), fh = fovDeg(sensor[2], ideal);
    const fmtF = d => d >= 1 ? d.toFixed(1) + '°' : Math.round(d * 60) + '′';
    if (ideal < 14) body = `<p><b>Too big for one frame</b> with most kit: ${esc(fmtSize(o))} across. Use a wide lens (14–35 mm) or plan a mosaic.</p>`;
    else if (ideal > 2800) body = `<p class="fl"><b>1,500–2,800 mm</b>: as long as you have.</p>
      <p>${esc(o.id)} is small (${esc(fmtSize(o))}). To fill the frame it would need about ${ideal.toLocaleString('en-GB')} mm, which UK seeing won't support. Use ${kitFor(2000)}, or the longest scope you own, and crop. At 2,000 mm the frame is ${fmtF(fovDeg(sensor[1], 2000))} × ${fmtF(fovDeg(sensor[2], 2000))}.</p>`;
    else body = `<p class="fl"><b>${ideal.toLocaleString('en-GB')} mm</b> is ideal, with a good range of ${lo.toLocaleString('en-GB')}–${hi.toLocaleString('en-GB')} mm.</p>
      <p>At ${ideal.toLocaleString('en-GB')} mm the frame is ${fmtF(fw)} × ${fmtF(fh)} and ${esc(o.id)} (${esc(fmtSize(o))}) fills about 60% of it, leaving room to crop. That suits ${kitFor(ideal)}.${ideal > 2000 ? ' Above about 2,000 mm, UK seeing often limits the detail you get.' : ''}</p>`;
  }
  return `<div class="focal"><h3>Recommended focal length</h3><label>Camera sensor <select id="fSensor">${opts}</select></label>${body}</div>`;
}
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const FIELDS = [
  ['title', 'Title', 'text', 'wide'], ['date', 'Date taken', 'date'], ['site', 'Where', 'text'],
  ['scope', 'Telescope or lens', 'text'], ['camera', 'Camera', 'text'], ['mount', 'Mount', 'text'],
  ['filters', 'Filters', 'text'], ['subs', 'Subs (e.g. 120 × 180s)', 'text'], ['total', 'Total integration (hours)', 'number'],
  ['gain', 'Gain / ISO', 'text'], ['bortle', 'Bortle / SQM', 'text'], ['processing', 'Processing (software)', 'text', 'wide'],
  ['notes', 'Notes', 'textarea', 'wide'],
];
const GEAR = ['site', 'scope', 'camera', 'mount', 'filters', 'gain', 'bortle', 'processing'];

// ---------- helpers ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug = id => id.replace(/ /g, '');
const store = {
  get(k, d) { try { const v = localStorage.getItem('al:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('al:' + k, JSON.stringify(v)); } catch {} },
};
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const fmtDate = s => { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('en-GB', {day:'numeric', month:'short', year:'numeric'}); };
const fmtRA = deg => { const h = deg / 15, hh = Math.floor(h), mm = Math.floor((h - hh) * 60), ss = Math.round(((h - hh) * 60 - mm) * 60); return `${hh}h ${String(mm).padStart(2,'0')}m ${String(ss % 60).padStart(2,'0')}s`; };
const fmtDec = deg => { const s = deg < 0 ? '−' : '+', a = Math.abs(deg), d = Math.floor(a), m = Math.round((a - d) * 60); return `${s}${d}° ${String(m % 60).padStart(2,'0')}′`; };
const fmtSize = o => !o.s ? '' : o.s >= 60 ? `${(o.s/60).toFixed(1)}°${o.s2 ? ' × ' + (o.s2/60).toFixed(1) + '°' : ''}` : `${o.s}′${o.s2 ? ' × ' + o.s2 + '′' : ''}`;
const maxAlt = o => 90 - Math.abs(UK_LAT - o.de);

// Reference image from the DSS2 colour survey, cut to fit the object's size.
const refURL = (o, px) => {
  const fov = Math.min(6, Math.max(0.2, ((o.s || 6) * 1.6) / 60));
  return `https://alasky.cds.unistra.fr/hips-image-services/hips2fits?hips=CDS%2FP%2FDSS2%2Fcolor&width=${px}&height=${px}&fov=${fov.toFixed(3)}&projection=TAN&coordsys=icrs&ra=${o.ra}&dec=${o.de}&format=jpg`;
};

// Month when the object is due south at midnight (sun's RA = object RA + 12h).
const bestMonth = o => {
  const sunRA = (o.ra + 180) % 360;            // degrees
  const days = (sunRA / 360) * 365.25;         // days after the March equinox
  const d = new Date(2026, 2, 20 + Math.round(days));
  return d.getMonth();
};

// ---------- IndexedDB ----------
let db = null;
const idb = () => new Promise((res, rej) => {
  const r = indexedDB.open('astro-library', 1);
  r.onupgradeneeded = () => {
    const d = r.result;
    const s = d.createObjectStore('images', { keyPath: 'id' });
    s.createIndex('obj', 'obj');
    d.createObjectStore('files');
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const tx = (stores, mode, fn) => new Promise((res, rej) => {
  const t = db.transaction(stores, mode); let out;
  t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  out = fn(t);
});
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

// ---------- state ----------
let OBJ = [], BY = new Map();       // all objects, slug -> object
let IMGS = [];                      // image records (no blobs)
const byObj = new Map();            // object id -> [records]
const thumbs = new Map();           // image id -> object URL
let cat = store.get('cat', 'M'), shown = PAGE, list = [];
let viewerList = [], viewerIdx = 0;

function indexImages() {
  byObj.clear();
  for (const r of IMGS) { if (!byObj.has(r.obj)) byObj.set(r.obj, []); byObj.get(r.obj).push(r); }
  for (const a of byObj.values()) a.sort((x, y) => (y.cover - x.cover) || (y.date || '').localeCompare(x.date || '') || y.added - x.added);
}
const coverOf = id => byObj.get(id)?.[0];
async function thumbURL(rec) {
  if (thumbs.has(rec.id)) return thumbs.get(rec.id);
  const f = await tx(['files'], 'readonly', t => req(t.objectStore('files').get(rec.id)));
  const u = f ? URL.createObjectURL(f.thumb || f.full) : '';
  thumbs.set(rec.id, u); return u;
}
async function fullBlob(id) {
  const f = await tx(['files'], 'readonly', t => req(t.objectStore('files').get(id)));
  return f?.full;
}

// ---------- load ----------
async function load() {
  try { db = await idb(); IMGS = await tx(['images'], 'readonly', t => req(t.objectStore('images').getAll())); }
  catch (e) { console.warn('No IndexedDB', e); $('stats').textContent = 'This browser is not letting the page save images.'; }
  indexImages();
  OBJ = window.OBJECTS || await (await fetch('data/objects.json')).json();
  for (const o of OBJ) {
    o.all = [o.id, ...o.x];
    o.cats = {};
    for (const d of o.all) for (const [k, , re] of CATS) { const m = re && d.match(re); if (m && !(k in o.cats)) o.cats[k] = +m[1]; }
    o.hay = (o.all.join(' ') + ' ' + o.all.map(d => d.replace(/[\s-]/g, '')).join(' ') + ' ' + (o.n || []).join(' ') + ' ' + (CONST[o.c] || '')).toLowerCase();
    for (const d of o.all) if (!BY.has(slug(d))) BY.set(slug(d), o);
  }
  buildFilters();
  try { navigator.storage?.persist?.(); } catch {}
  route();
}

function buildFilters() {
  $('fType').innerHTML = '<option value="">All types</option>' + Object.entries(TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  $('fConst').innerHTML = '<option value="">All</option>' + Object.entries(CONST).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
  for (const id of ['fType', 'fConst', 'fShow', 'fUK', 'fSort']) { $(id).value = store.get(id, ''); if ($(id).selectedIndex < 0) $(id).selectedIndex = 0; }
}

// ---------- browse ----------
function renderCats() {
  const imaged = new Set(byObj.keys());
  $('cats').innerHTML = CATS.map(([k, label]) => {
    const inCat = k === 'all' ? OBJ : OBJ.filter(o => k in o.cats);
    const done = inCat.filter(o => imaged.has(o.id)).length;
    const pct = inCat.length ? (done / inCat.length) * 100 : 0;
    return `<button type="button" data-cat="${k}" aria-pressed="${k === cat}"><b>${label}</b><small>${done} of ${inCat.length.toLocaleString('en-GB')} imaged</small><span class="meter"><i style="width:${pct.toFixed(1)}%"></i></span></button>`;
  }).join('');
  const n = IMGS.length, o = byObj.size;
  $('stats').textContent = `${OBJ.length.toLocaleString('en-GB')} objects across ${CATS.length - 1} catalogues · ${n} image${n === 1 ? '' : 's'} of ${o} object${o === 1 ? '' : 's'} in your library`;
  storageNote();
}

function filterList() {
  const q = $('fSearch').value.trim().toLowerCase(), qs = q.replace(/[\s-]/g, '');
  const t = $('fType').value, c = $('fConst').value, show = $('fShow').value, uk = +$('fUK').value, sort = $('fSort').value;
  // A search looks across every catalogue.
  let L = OBJ.filter(o => (q || cat === 'all' || cat in o.cats)
    && (!q || o.hay.includes(q) || (qs.length > 1 && o.hay.includes(qs)))
    && (!t || o.t === t) && (!c || o.c === c)
    && (!show || (show === 'done') === byObj.has(o.id))
    && (!uk || maxAlt(o) >= uk));
  const num = o => (cat !== 'all' && o.cats[cat]) || 1e9;
  if (q) {
    const exact = o => o.all.some(d => d.replace(/[\s-]/g, '').toLowerCase() === qs) ? 0 : 1;
    L.sort((a, b) => exact(a) - exact(b) || (a.m ?? 99) - (b.m ?? 99));
  } else if (sort === 'mag') L.sort((a, b) => (a.m ?? 99) - (b.m ?? 99));
  else if (sort === 'size') L.sort((a, b) => (b.s || 0) - (a.s || 0));
  else if (sort === 'recent') {
    const last = o => (byObj.get(o.id) || []).reduce((m, r) => Math.max(m, r.added), 0);
    L.sort((a, b) => last(b) - last(a) || num(a) - num(b));
  } else if (cat !== 'all') L.sort((a, b) => num(a) - num(b));
  return L;
}

function cardHTML(o, rec) {
  const mine = byObj.get(o.id)?.length || 0;
  const label = (cat !== 'all' && !rec && o.all.find(d => CATS.find(x => x[0] === cat)[2].test(d))) || o.id;
  const other = o.all.filter(d => d !== label).slice(0, 2).join(' · ');
  return `<li><a class="card" href="#${esc(slug(o.id))}" data-id="${esc(o.id)}">
    <div class="pic" data-ref="${mine || rec ? '' : '1'}">${mine || rec ? '' : `<span class="ph">${esc(label)}</span>`}</div>
    ${mine ? `<span class="mine">${mine} ✓</span>` : ''}
    <div class="txt"><span class="cid">${esc(label)}</span>
    <span class="cname">${esc(rec ? rec.title || (o.n || [])[0] || other : (o.n || [])[0] || other || '\u00a0')}</span>
    <span class="cmeta">${esc(rec ? fmtDate(rec.date) + (rec.total ? ` · ${rec.total} h` : '') : [TYPES[o.t], o.c, o.m ? 'mag ' + o.m : ''].filter(Boolean).join(' · '))}</span></div></a></li>`;
}

// Fill pictures as cards scroll into view: your own image first, otherwise a DSS reference.
const picObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting) { picObserver.unobserve(e.target); fillPic(e.target); }
}, { rootMargin: '400px' }) : null;
async function fillPic(el) {
  const a = el.closest('.card'), o = BY.get(slug(a.dataset.id)), recId = a.dataset.rec;
  const rec = recId ? IMGS.find(r => r.id === recId) : coverOf(o.id);
  const img = new Image(); img.alt = ''; img.loading = 'lazy'; img.decoding = 'async';
  if (rec) { img.src = await thumbURL(rec); el.replaceChildren(img); return; }
  if (!store.get('refs', true)) return;
  img.onload = () => { el.replaceChildren(img); el.insertAdjacentHTML('beforeend', '<span class="ref">reference</span>'); };
  img.src = refURL(o, 240);
}
function observePics(root) {
  root.querySelectorAll('.pic').forEach(el => picObserver ? picObserver.observe(el) : fillPic(el));
}

function renderGrid(reset) {
  if (reset) { shown = PAGE; list = filterList(); }
  const q = $('fSearch').value.trim();
  const catName = CATS.find(x => x[0] === cat)[1];
  $('count').textContent = `${list.length.toLocaleString('en-GB')} object${list.length === 1 ? '' : 's'}${q ? (list.length === 1 ? ' matches' : ' match') + ' “' + q + '” across all catalogues' : cat === 'all' ? '' : ' in ' + catName}`;
  $('grid').innerHTML = list.slice(0, shown).map(o => cardHTML(o)).join('');
  observePics($('grid'));
  $('btnMore').hidden = shown >= list.length;
  $('btnMore').textContent = `Show more (${(list.length - shown).toLocaleString('en-GB')} left)`;
}

// ---------- detail ----------
async function renderDetail(o) {
  const imgs = byObj.get(o.id) || [];
  const alt = Math.round(maxAlt(o)), bm = bestMonth(o);
  const ukLine = alt <= 0 ? 'Never rises from the UK.'
    : `From the UK it climbs to ${alt}° at best${alt < 20 ? ', very low in the south' : ''}. Due south at midnight around ${MONTHS[bm]}${o.de > 90 - UK_LAT ? ', and it never sets' : ''}.`;
  const q = encodeURIComponent(o.n?.[0] || o.id);
  $('detail').innerHTML = `
    <div class="dtop"><button type="button" id="back">← Back</button></div>
    <div class="dgrid">
      <div>
        <div class="hero" id="hero"><span class="ph">${esc(o.id)}</span></div>
      </div>
      <div>
        <h2>${esc(o.id)}${o.n ? ' · ' + esc(o.n[0]) : ''}</h2>
        <p class="names">${esc([...(o.n || []).slice(1)].join(' · '))}</p>
        <dl class="facts">
          <dt>Type</dt><dd>${esc(TYPES[o.t])}</dd>
          <dt>Constellation</dt><dd>${esc(CONST[o.c] || o.c)}</dd>
          ${o.m ? `<dt>Magnitude</dt><dd>${o.m}</dd>` : ''}
          ${o.s ? `<dt>Size</dt><dd>${fmtSize(o)}</dd>` : ''}
          <dt>RA / Dec</dt><dd>${fmtRA(o.ra)} / ${fmtDec(o.de)}</dd>
        </dl>
        ${o.x.length ? `<p class="names" style="margin-bottom:6px">Also catalogued as</p><ul class="chips">${o.x.map(d => `<li><span>${esc(d)}</span></li>`).join('')}</ul>` : ''}
        <p class="uk">${esc(ukLine)}</p>
        ${focalHTML(o)}
        <div class="links">
          <a href="https://www.astrobin.com/search/?q=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">Other people's shots on AstroBin</a>
          <a href="https://telescopius.com/deep-sky-objects/search?q=${encodeURIComponent(o.id)}" target="_blank" rel="noopener">Telescopius</a>
          <a href="https://en.wikipedia.org/w/index.php?search=${q}" target="_blank" rel="noopener">Wikipedia</a>
        </div>
      </div>
    </div>
    <h3 style="margin-top:22px">My images of ${esc(o.id)} (${imgs.length})</h3>
    <label class="drop" id="drop" for="fAdd"><b>Add images</b>: drop files here or tap to choose. JPEG, PNG or WebP; full size is kept.
      <input id="fAdd" type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden></label>
    <ul class="shots" id="shots"></ul>`;
  const hero = $('hero');
  const cover = imgs[0];
  const img = new Image(); img.alt = `${o.id} ${cover ? 'your image' : 'reference image'}`;
  if (cover) {
    const b = await fullBlob(cover.id); if (b) { img.src = URL.createObjectURL(b); hero.replaceChildren(img); hero.insertAdjacentHTML('beforeend', `<span class="cap">Your image${cover.date ? ', ' + esc(fmtDate(cover.date)) : ''}</span>`); img.onclick = () => openViewer(imgs, 0); }
  } else if (store.get('refs', true)) {
    img.onload = () => { hero.replaceChildren(img); hero.insertAdjacentHTML('beforeend', '<span class="cap">Reference: DSS2 colour survey</span>'); };
    img.src = refURL(o, 800);
  }
  const shots = $('shots');
  shots.innerHTML = imgs.map((r, i) => `<li><button type="button" data-i="${i}"><img alt="" data-rec="${esc(r.id)}"><span class="s"><b>${r.cover ? '<span class="star">★</span> ' : ''}${esc(r.title || fmtDate(r.date) || 'Untitled')}</b>${esc([r.title ? fmtDate(r.date) : '', r.total ? r.total + ' h' : '', r.scope].filter(Boolean).join(' · '))}</span></button></li>`).join('');
  shots.querySelectorAll('img[data-rec]').forEach(async el => { el.src = await thumbURL(IMGS.find(r => r.id === el.dataset.rec)); });
  shots.onclick = e => { const b = e.target.closest('button[data-i]'); if (b) openViewer(imgs, +b.dataset.i); };
  $('back').onclick = () => history.length > 1 ? history.back() : (location.hash = '');
  $('fSensor').onchange = e => { store.set('sensor', +e.target.value); renderDetail(o); };
  $('fAdd').onchange = e => addFiles(o, [...e.target.files]);
  const drop = $('drop');
  drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); addFiles(o, [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'))); };
}

// ---------- adding images ----------
async function makeThumb(file) {
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 480 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const w = bmp.width, h = bmp.height; bmp.close?.();
    return { thumb: await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85)), w, h };
  } catch { return { thumb: null }; }
}

async function addFiles(o, files) {
  if (!files.length || !db) return;
  const gear = store.get('gear', {});
  const vals = await editDialog(`Add ${files.length} image${files.length > 1 ? 's' : ''} to ${o.id}`,
    { ...gear, date: dateFromFile(files[0]), title: o.n?.[0] || '' },
    files.length > 1 ? 'These details go on every image you add now. You can change each one later.' : '');
  if (!vals) return;
  const g = {}; for (const k of GEAR) if (vals[k]) g[k] = vals[k]; store.set('gear', g);
  for (const f of files) {
    const { thumb, w, h } = await makeThumb(f);
    const rec = { ...vals, id: crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random(), obj: o.id, file: f.name, type: f.type, bytes: f.size, w, h, added: Date.now(), cover: 0 };
    await tx(['images', 'files'], 'readwrite', t => { t.objectStore('images').put(rec); t.objectStore('files').put({ full: f, thumb }, rec.id); });
    IMGS.push(rec);
  }
  indexImages(); renderCats(); renderDetail(o);
}
const dateFromFile = f => { const d = new Date(f.lastModified || Date.now()); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };

function editDialog(title, vals, note) {
  return new Promise(res => {
    $('dTitle').textContent = title;
    $('dBody').innerHTML = (note ? `<p class="wide">${esc(note)}</p>` : '') + FIELDS.map(([k, label, type, cls]) =>
      `<label class="${cls || ''}">${label}${type === 'textarea' ? `<textarea id="d_${k}" rows="3"></textarea>` : `<input id="d_${k}" type="${type}" ${type === 'number' ? 'step="0.1" min="0"' : ''} list="dl_${k}">`}</label>`).join('')
      + GEAR.map(k => `<datalist id="dl_${k}">${[...new Set(IMGS.map(r => r[k]).filter(Boolean))].slice(0, 30).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`).join('');
    for (const [k] of FIELDS) $('d_' + k).value = vals[k] ?? '';
    $('dialog').hidden = false; $('d_title').focus();
    const done = v => { $('dialog').hidden = true; $('dForm').onsubmit = $('dCancel').onclick = null; res(v); };
    $('dForm').onsubmit = e => { e.preventDefault(); const out = {}; for (const [k] of FIELDS) out[k] = $('d_' + k).value.trim(); done(out); };
    $('dCancel').onclick = () => done(null);
  });
}

function confirmDialog(text, okLabel) {
  return new Promise(res => {
    $('dTitle').textContent = text; $('dBody').innerHTML = ''; $('dOk').textContent = okLabel; $('dialog').hidden = false;
    const done = v => { $('dialog').hidden = true; $('dOk').textContent = 'Save'; $('dForm').onsubmit = $('dCancel').onclick = null; res(v); };
    $('dForm').onsubmit = e => { e.preventDefault(); done(true); };
    $('dCancel').onclick = () => done(false);
  });
}

// ---------- viewer ----------
let viewURL = '';
async function openViewer(listIn, i) {
  viewerList = listIn; viewerIdx = i; $('viewer').hidden = false; await showViewer();
}
async function showViewer() {
  const r = viewerList[viewerIdx]; if (!r) return closeViewer();
  if (viewURL) URL.revokeObjectURL(viewURL);
  const b = await fullBlob(r.id); viewURL = b ? URL.createObjectURL(b) : '';
  $('vImg').src = viewURL; $('vImg').alt = r.title || r.obj;
  $('vTitle').textContent = `${r.obj}${r.title ? ' · ' + r.title : ''} (${viewerIdx + 1} of ${viewerList.length})`;
  const bits = [fmtDate(r.date), r.site, r.scope, r.camera, r.mount, r.filters, r.subs, r.total ? r.total + ' h total' : '', r.gain ? 'gain ' + r.gain : '', r.bortle, r.processing, r.w ? `${r.w} × ${r.h}px` : ''].filter(Boolean);
  $('vInfo').innerHTML = `<span>${esc(bits.join(' · '))}</span>${r.notes ? `<span>${esc(r.notes)}</span>` : ''}
    <span class="acts"><button type="button" id="vCover">${r.cover ? '★ Cover image' : 'Make cover'}</button><button type="button" id="vEdit">Edit details</button>
    <a id="vDl" href="${viewURL}" download="${esc(r.file || r.obj + '.jpg')}">Download</a><a href="#${esc(slug(r.obj))}" id="vObj">Open ${esc(r.obj)}</a><button type="button" class="danger" id="vDel">Delete</button></span>`;
  $('vObj').onclick = closeViewer;
  $('vCover').onclick = async () => {
    for (const x of byObj.get(r.obj) || []) if (x.cover !== (x === r ? 1 : 0)) { x.cover = x === r ? 1 : 0; await tx(['images'], 'readwrite', t => t.objectStore('images').put(x)); }
    indexImages(); showViewer(); refresh();
  };
  $('vEdit').onclick = async () => {
    const v = await editDialog(`Edit ${r.obj} image`, r); if (!v) return;
    Object.assign(r, v); await tx(['images'], 'readwrite', t => t.objectStore('images').put(r));
    indexImages(); showViewer(); refresh();
  };
  $('vDel').onclick = async () => {
    if (!await confirmDialog(`Delete this image of ${r.obj} from your library?`, 'Delete')) return;
    await tx(['images', 'files'], 'readwrite', t => { t.objectStore('images').delete(r.id); t.objectStore('files').delete(r.id); });
    IMGS = IMGS.filter(x => x !== r); thumbs.delete(r.id); viewerList = viewerList.filter(x => x !== r);
    if (viewerIdx >= viewerList.length) viewerIdx = viewerList.length - 1;
    indexImages(); refresh(); viewerList.length ? showViewer() : closeViewer();
  };
}
function closeViewer() { $('viewer').hidden = true; }
const step = d => { if (!viewerList.length) return; viewerIdx = (viewerIdx + d + viewerList.length) % viewerList.length; showViewer(); };

// ---------- my images ----------
function renderMine() {
  const L = [...IMGS].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.added - a.added);
  const hours = L.reduce((s, r) => s + (+r.total || 0), 0);
  $('mineMeta').textContent = `${L.length} image${L.length === 1 ? '' : 's'} of ${byObj.size} object${byObj.size === 1 ? '' : 's'}${hours ? ` · ${hours.toFixed(1)} hours of integration logged` : ''}`;
  $('mineEmpty').hidden = L.length > 0;
  $('mineGrid').innerHTML = L.map(r => { const o = BY.get(slug(r.obj)); return o ? cardHTML(o, r).replace('<a class="card"', `<a class="card" data-rec="${esc(r.id)}"`) : ''; }).join('');
  observePics($('mineGrid'));
  $('mineGrid').onclick = e => { const a = e.target.closest('a[data-rec]'); if (!a) return; e.preventDefault(); openViewer(L, L.findIndex(r => r.id === a.dataset.rec)); };
}

// ---------- backup ----------
const toDataURL = b => new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); });
async function backup() {
  $('btnBackup').textContent = 'Preparing…';
  const out = { app: 'astro-library', version: 1, saved: new Date().toISOString(), images: [] };
  for (const r of IMGS) { const b = await fullBlob(r.id); out.images.push({ ...r, data: b ? await toDataURL(b) : null }); }
  const blob = new Blob([JSON.stringify(out)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `astro-library-backup-${today()}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  $('btnBackup').textContent = 'Back up';
}
async function restore(file) {
  let data; try { data = JSON.parse(await file.text()); } catch { return alertBox('That file is not an Astro Library backup.'); }
  if (data.app !== 'astro-library') return alertBox('That file is not an Astro Library backup.');
  const have = new Set(IMGS.map(r => r.id)); let n = 0;
  for (const x of data.images) {
    if (have.has(x.id) || !x.data) continue;
    const blob = await (await fetch(x.data)).blob(); const { thumb } = await makeThumb(blob);
    const { data: _, ...rec } = x;
    await tx(['images', 'files'], 'readwrite', t => { t.objectStore('images').put(rec); t.objectStore('files').put({ full: blob, thumb }, rec.id); });
    IMGS.push(rec); n++;
  }
  indexImages(); refresh(); alertBox(`Restored ${n} image${n === 1 ? '' : 's'}.`);
}
function alertBox(text) { $('dTitle').textContent = text; $('dBody').innerHTML = ''; $('dCancel').hidden = true; $('dOk').textContent = 'OK'; $('dialog').hidden = false;
  $('dForm').onsubmit = e => { e.preventDefault(); $('dialog').hidden = true; $('dCancel').hidden = false; $('dOk').textContent = 'Save'; }; }

async function storageNote() {
  try { const e = await navigator.storage.estimate(); $('storage').textContent = `Using ${(e.usage / 1048576).toFixed(0)} MB of about ${(e.quota / 1073741824).toFixed(0)} GB available`; } catch {}
}

// ---------- routing ----------
function show(view) { for (const v of ['browse', 'mine', 'detail']) $(v).hidden = v !== view; $('cats').hidden = view !== 'browse'; }
function route() {
  const h = decodeURIComponent(location.hash.slice(1));
  renderCats();
  if (h === 'mine') { show('mine'); renderMine(); }
  else if (h && BY.has(h)) { show('detail'); renderDetail(BY.get(h)); scrollTo(0, 0); }
  else { show('browse'); renderGrid(true); }
}
function refresh() { const h = location.hash.slice(1); if (h === 'mine') renderMine(); else if (BY.has(h)) renderDetail(BY.get(h)); else renderGrid(true); renderCats(); }

// ---------- events ----------
let st;
$('fSearch').addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => renderGrid(true), 150); });
for (const id of ['fType', 'fConst', 'fShow', 'fUK', 'fSort']) $(id).addEventListener('change', () => { store.set(id, $(id).value); renderGrid(true); });
$('cats').addEventListener('click', e => { const b = e.target.closest('button[data-cat]'); if (!b) return; cat = b.dataset.cat; store.set('cat', cat); $('fSearch').value = ''; renderCats(); renderGrid(true); });
$('btnMore').addEventListener('click', () => { shown += PAGE; renderGrid(false); });
$('btnMine').addEventListener('click', () => location.hash = 'mine');
$('btnBackup').addEventListener('click', backup);
$('fRestore').addEventListener('change', e => e.target.files[0] && restore(e.target.files[0]));
$('btnRed').addEventListener('click', () => { const on = document.body.classList.toggle('red'); $('btnRed').setAttribute('aria-pressed', on); store.set('red', on); });
if (store.get('red', false)) { document.body.classList.add('red'); $('btnRed').setAttribute('aria-pressed', 'true'); }
$('vClose').addEventListener('click', closeViewer);
$('vPrev').addEventListener('click', () => step(-1));
$('vNext').addEventListener('click', () => step(1));
addEventListener('keydown', e => {
  if (!$('dialog').hidden) { if (e.key === 'Escape') $('dCancel').click(); return; }
  if ($('viewer').hidden) return;
  if (e.key === 'Escape') closeViewer(); else if (e.key === 'ArrowLeft') step(-1); else if (e.key === 'ArrowRight') step(1);
});
addEventListener('hashchange', () => { closeViewer(); route(); });

load();
}
