const BUILD = '2026-12-31 12:20'; // shown in the footer, so it's easy to tell which version is running
// Dark Sites: personal directory of dark-sky observing sites with a tonight score.
// Sites come from sites.json (curated) plus sites added on this device (localStorage).
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
const DIRS = ['N','NE','E','SE','S','SW','W','NW'];
const ACCESS = { open:'Open after dark', permit:'Permit or permission needed', members:'Members only', closed:'Closed after dusk', guests:'Guests only', unknown:'Unknown' };
const STATUS = { candidate:'Candidate', verified:'Verified by visit', rejected:'Rejected' };
const RAD = 180 / Math.PI;

let curated = [];
let local = store.get('ds.sites', []);          // added or edited on this device
let home = store.get('ds.home', { lat: 52.282, lon: -1.584 }); // default: Warwick; tap Set home to change
let forecasts = store.get('ds.fc', {});         // key -> {at, hours:[...]}
let markers = {}, homeMarker, map, adding = false, editingId = null;

// The merged list is cached and only rebuilt when a source changes; duplicates are found with a coarse grid, not by comparing every pair.
// Favourites: kept on this device as small copies of each site, so a favourite shows even before its area's data has loaded.
let favs = store.get('ds.favs', {});
const isFav = id => !!favs[id];
function toggleFav(id) {
  if (favs[id]) delete favs[id];
  else { const s = allSites().find(x => x.id === id); if (!s) return; favs[id] = { ...s }; }
  store.set('ds.favs', favs);
  render(); const d = detailSite(); if (d && d.id === id) showDetail(d);
  document.querySelectorAll(`[data-fav="${CSS.escape(id)}"]`).forEach(b => { b.setAttribute('aria-pressed', isFav(id)); b.textContent = isFav(id) ? '★' : '☆'; });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-fav]'); if (b) { e.preventDefault(); e.stopPropagation(); toggleFav(b.dataset.fav); } }, true); // capture: map popups stop clicks from bubbling
const favBtn = (s, cls = 'fav') => `<button type="button" class="${cls}" data-fav="${esc(s.id)}" aria-pressed="${isFav(s.id)}" aria-label="Favourite" title="Add to or remove from favourites">${isFav(s.id) ? '★' : '☆'}</button>`;
let baseKey = '', baseSites = [];
const CAMP_WORDS = new Set(['the', 'and', 'camp', 'camping', 'campsite', 'campground', 'caravan', 'caravans', 'caravanning', 'park', 'club', 'site', 'touring', 'holiday', 'holidays', 'glamping', 'motorhome', 'certificated', 'pitches', 'leisure']);
const allSites = () => {
  const key = [curated.length, dsd.length, nnr.length, nt.length, heritage.length, cparks.length, resv.length, stays.length, hotels.length, airf.length, wild.length, ovc.length, osm.size].join('|');
  if (key !== baseKey || baseSites.src !== curated) {
    const grid = new Map(), cell = (la, lo) => Math.round(la * 100) + ':' + Math.round(lo * 100);
    const taken = p => { const r = Math.round(p.lat * 100), c = Math.round(p.lon * 100);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get((r + i) + ':' + (c + j)) || []) if (near(q, p)) return true; return false; };
    const put = p => { const k = cell(p.lat, p.lon); (grid.get(k) || grid.set(k, []).get(k)).push(p); };
    const byId = new Map();
    for (const x of curated) { byId.set(x.id, x); put(x); }
    // Campsites from two sources often sit a little apart (office vs field), so also match them by name within ~2 km.
    const campKey = n => (n.toLowerCase().replace(/[^a-z ]/g, ' ').split(' ').filter(w => w.length > 2 && !CAMP_WORDS.has(w))[0] || '');
    const camps = new Map();
    for (const list of [dsd, nnr, nt, cparks, heritage, resv, wild, ovc, [...osm.values()]]) {
      const add = list.filter(x => !byId.has(x.id) && !taken(x) &&
        // National Trust land already hand-picked (its car park pin can be a mile from the middle of the land)
        !(x.source === 'National Trust' && curated.some(c => /National Trust/.test((c.owner || '') + (c.type || '')) && Math.abs(c.lat - x.lat) < 0.02 && Math.abs(c.lon - x.lon) < 0.03)) &&
        !(x.source === 'Campsites' && (camps.get(campKey(x.name)) || []).some(o => Math.abs(o.lat - x.lat) < 0.02 && Math.abs(o.lon - x.lon) < 0.03)));
      for (const x of add) if (x.source === 'Campsites') { const k = campKey(x.name); if (k) (camps.get(k) || camps.set(k, []).get(k)).push(x); }
      for (const x of add) byId.set(x.id, x);
      for (const x of add) put(x); // a source's own entries are not deduped against each other
    }
    for (const x of hotels) if (!byId.has(x.id)) byId.set(x.id, x);
    for (const x of airf) if (!byId.has(x.id)) byId.set(x.id, x);
    for (const x of stays) if (!byId.has(x.id)) byId.set(x.id, x); // stays have their own Type, so they neither hide nor are hidden by nearby sites
    baseSites = [...byId.values()]; baseSites.src = curated; baseKey = key;
  }
  const missing = Object.values(favs).filter(f => !baseSites.some(x => x.id === f.id));
  if (!local.length && !missing.length) return baseSites;
  const byId = new Map(baseSites.map(x => [x.id, x]));
  for (const f of missing) byId.set(f.id, f);
  for (const x of local) byId.set(x.id, x.deleted ? null : x);
  return [...byId.values()].filter(Boolean);
};

// ---------- sky maths ----------
function darkWindow(lat, lon, now = new Date()) {
  // Tonight = the night still in progress, otherwise the next one starting this evening.
  const night = (start, lim) => {
    let from = null, to = null;
    for (let t = +start; t < +start + 864e5; t += 5 * 6e4) {
      const alt = SunCalc.getPosition(new Date(t), lat, lon).altitude * RAD;
      if (alt < lim && !from) from = new Date(t);
      if (alt >= lim && from && !to) to = new Date(t);
    }
    return from ? { from, to: to || new Date(+start + 864e5), lim } : null;
  };
  const noon = new Date(now); noon.setHours(12, 0, 0, 0);
  const starts = now < noon ? [new Date(+noon - 864e5), noon] : [noon];
  for (const st of starts) {
    const w = night(st, -18) || night(st, -12); // no astronomical darkness in midsummer: fall back to nautical
    if (w && w.to > now) return w;
  }
  return null;
}
const moonAt = (d, lat, lon) => ({
  up: SunCalc.getMoonPosition(d, lat, lon).altitude > 0,
  illum: SunCalc.getMoonIllumination(d).fraction
});
const hhmm = d => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// ---------- forecast ----------
// Open-Meteo takes many locations in one request, so forecasts are fetched in batches,
// only for the sites being shown (nearest first) plus any site page that is open.
// Sites share one forecast per 0.1° square (about 7 by 11 km) and keep it for two hours, to stay inside Open-Meteo's free daily allowance.
const fcKey = s => `${s.lat.toFixed(1)},${s.lon.toFixed(1)}`;
const fcFresh = s => { const h = forecasts[fcKey(s)]; return !!h && h.v === 2 && Date.now() - h.at < 72e5; };
let fcBlocked = store.get('ds.fcBlocked', 0); // set when Open-Meteo says the allowance is used up; no retries for 15 minutes
const fcLimited = () => Date.now() - fcBlocked < 9e5;
const getFc = s => { const h = forecasts[fcKey(s)]; return h ? (fcFresh(s) ? h : { ...h, stale: true }) : null; };
const HOURLY = '&hourly=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,temperature_2m,dew_point_2m,relative_humidity_2m,precipitation_probability' +
  '&wind_speed_unit=mph&timeformat=unixtime&forecast_days=2&past_hours=12';
// Cloud is the hard part of a forecast, and one model on its own can show a clear gap that no other model agrees with
// (the 2 km Met Office model is jumpy hour to hour). So total cloud is the middle value of four models: the default
// (Met Office in the UK), ECMWF, DWD ICON and NOAA GFS. The clearest and cloudiest of them are kept to show how far they disagree.
const CLOUD_MODELS = ['ecmwf_ifs025', 'icon_seamless', 'gfs_seamless'];
const HOURLY_MODELS = '&hourly=cloud_cover&models=' + CLOUD_MODELS.join(',') + '&timeformat=unixtime&forecast_days=2&past_hours=12';
const median = a => { const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
function blendCloud(hours, x) {
  if (!x?.time) return hours;
  const at = new Map(x.time.map((t, i) => [t * 1000, i]));
  for (const h of hours) {
    const i = at.get(h.t); if (i == null || h.cloud == null) continue;
    const vals = [h.cloud, ...CLOUD_MODELS.map(m => x['cloud_cover_' + m]?.[i]).filter(v => typeof v === 'number')];
    if (vals.length < 3) continue; // too few to out-vote one model
    h.own = h.cloud; h.cloud = Math.round(median(vals)); h.cmin = Math.min(...vals); h.cmax = Math.max(...vals); h.models = vals.length;
  }
  return hours;
}
const toHours = h => h.time.map((t, j) => ({ t: t * 1000, cloud: h.cloud_cover[j], low: h.cloud_cover_low[j], mid: h.cloud_cover_mid[j],
  high: h.cloud_cover_high[j], wind: h.wind_speed_10m[j], temp: h.temperature_2m[j], dew: h.dew_point_2m[j],
  rh: h.relative_humidity_2m?.[j], rain: h.precipitation_probability?.[j], seeing: null, transp: null }));
const fcBusy = new Map(); // square -> the request already fetching it
async function fetchForecasts(sites) {
  if (fcLimited()) return;
  const waiting = [...new Set(sites.map(s => fcBusy.get(fcKey(s))).filter(Boolean))];
  const mine = fetchFresh(sites);
  await Promise.all([mine, ...waiting]);
}
async function fetchFresh(sites) {
  let done; const flag = new Promise(r => done = r);
  // Skip squares that are already being fetched, so overlapping refreshes don't ask twice.
  const need = [...new Map(sites.filter(s => !fcFresh(s) && !fcBusy.has(fcKey(s))).map(s => [fcKey(s), s])).values()];
  need.forEach(s => fcBusy.set(fcKey(s), flag));
  for (let i = 0; i < need.length; i += 50) {
    const batch = need.slice(i, i + 50);
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${batch.map(s => s.lat.toFixed(1)).join(',')}` +
        `&longitude=${batch.map(s => s.lon.toFixed(1)).join(',')}` + HOURLY;
      const more = fetch(url.split('&hourly=')[0] + HOURLY_MODELS).then(r => r.ok ? r.json() : null).catch(() => null); // the other models, in step
      let j = await fetch(url).then(r => r.ok ? r.json() : Promise.reject(r.status));
      if (!Array.isArray(j)) j = [j];
      let x = await more; if (x && !Array.isArray(x)) x = [x];
      j.forEach((d, n) => { if (d?.hourly) forecasts[fcKey(batch[n])] = { at: Date.now(), v: 2, hours: blendCloud(toHours(d.hourly), x?.[n]?.hourly) }; });
    } catch (e) { if (e === 429) { fcBlocked = Date.now(); store.set('ds.fcBlocked', fcBlocked); break; } /* otherwise offline: keep whatever we had */ }
  }
  need.forEach(s => fcBusy.delete(fcKey(s))); done();
  for (const k in forecasts) if (Date.now() - forecasts[k].at > 2 * 864e5) delete forecasts[k];
  store.set('ds.fc', forecasts);
}

// ---------- UK-wide sites: the Dark Sky Discovery network ----------
// Published Google Sheets behind darkskydiscovery.org.uk's site map, loaded live and cached for a week.
const DSD = [
  ['Dark Sky Discovery Site (Milky Way class)', '2PACX-1vRz6S2NsrwmRRtlqzRKQnZ1cHbJZPh2nPCP7V4p1bMYgLAcgyPksXm8fzzal-fx1_z-aSkhdNG5aXf5'],
  ['Dark Sky Discovery Site (Milky Way class)', '2PACX-1vRLgR21XJhxrqFkJ-F1DoX2dATulcANmh_RcFlQD4eqpJ7pkP1fpGx1PCYVJy-ycoPfZNOIQXaIpUUS'],
  ['Dark Sky Discovery Site (Orion class)', '2PACX-1vSjO4bE1nZA6SVHVSsMkroIr3BO1Y_eGHQIMGuP9w5EHhCV_jzGDkjy9P1Ds9TuJpp8ryfbBVifL3c6'],
  ['Dark Sky Discovery Site (Orion class)', '2PACX-1vQyG9X5pdy5lHqjmZgApE0XndeDeCo1jeUYcg7QjBI-6CV31gKA0F8og6uOpkERSO6fkazCKrG8T04Y'],
  ['International Dark Sky Place or Reserve', '2PACX-1vT5uheFaury_IaAFeBvfp_ycHvwQoRYwktqOd6Q8abnLb_HyKNqiGkrNollfyJ9B9LRXsVhAilNLRPj'],
  ['Dark Sky Discovery associated site', '2PACX-1vSKDOxHdduixmqMuU4rJwnnC6B78sKYCZkMSkjQ9RFwGyYfPbif_v6LoAgmNvpK0d7a96-efjRT7JVs']
];
let dsd = store.get('ds.dsd', { at: 0, sites: [] }).sites;
function parseCsv(t) {
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  const h = (rows.shift() || []).map(x => x.trim());
  return rows.map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()])));
}
const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
function dsdSite(o, type) {
  const lat = parseFloat(o.lat), lon = parseFloat(o.lon);
  if (!o.location || !isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90) return null;
  const acc = (o.access || '').toLowerCase();
  const access = /dusk|closed|not open|no access/.test(acc) ? 'closed'
    : /call|book|arrange|contact|permission|notify|groups/.test(acc) ? 'permit'
    : /no restriction|^yes|open|free|public|anytime|any time/.test(acc) ? 'open' : 'unknown';
  const m = (o.sqm || '').match(/(\d{2}(?:\.\d+)?)/), sqm = m && +m[1] >= 17 && +m[1] <= 22.5 ? +m[1] : null;
  const w = (o.website || '').split(/\s/)[0];
  const url = /^https?:\/\//i.test(w) ? w.replace(/^http:/i, 'https:') : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(w) ? 'https://' + w : '';
  return { id: `dsd-${slug(o.location)}-${lat.toFixed(3)}`, name: o.location, lat, lon, sqm, bortle: null,
    owner: (o.organisation || '').replace(/\s*-?\s*https?:\/\/\S*/g, '').trim() || 'Dark Sky Discovery', type,
    access, accessNote: o.access, parking: '', safety: o.safety,
    notes: [o.description, o.directions && 'Getting there: ' + o.directions, o.wheelchair && 'Wheelchair access: ' + o.wheelchair].filter(Boolean).join(' '),
    status: 'candidate', source: 'Dark Sky Discovery', url };
}
async function loadDsd(force) {
  const cached = store.get('ds.dsd', { at: 0, sites: [] });
  if (!force && cached.sites.length && Date.now() - cached.at < 7 * 864e5) return;
  try {
    const parts = await Promise.all(DSD.map(([type, id]) =>
      fetch(`https://docs.google.com/spreadsheets/d/e/${id}/pub?output=csv`).then(r => r.ok ? r.text() : Promise.reject(r.status))
        .then(t => parseCsv(t).map(o => dsdSite(o, type)).filter(Boolean))));
    dsd = [...new Map(parts.flat().map(s => [s.id, s])).values()];
    store.set('ds.dsd', { at: Date.now(), sites: dsd });
  } catch { /* offline or sheet moved: keep the cached copy */ }
}
// ---------- UK National Nature Reserves (official open data, loaded live, cached a week) ----------
const NNR = [
  { country: 'England', owner: 'Natural England', url: 'https://services.arcgis.com/JJzESW51TqeY9uat/arcgis/rest/services/National_Nature_Reserves_England/FeatureServer/0',
    key: a => a.NAME, name: a => (a.LABEL || a.NAME).replace(/\s*\(NNR\)\s*$/i, ''), link: a => a.HYPERLINK },
  { country: 'Scotland', owner: 'NatureScot', url: 'https://services1.arcgis.com/LM9GyVFsughzHdbO/arcgis/rest/services/National_Nature_Reserves/FeatureServer/0',
    key: a => a.PA_CODE, name: a => a.NAME, link: a => a.LINK, size: a => a.FEATURE_HA },
  { country: 'Wales', owner: 'Natural Resources Wales', url: 'https://gisportal.cyfoethnaturiolcymru.gov.uk/portal/sharing/servers/f0aa6fdfe2eb44488866743df6826328/rest/services/Designations/Protected_sites_Open_Data/FeatureServer/7',
    key: a => a.NNR_Code, name: a => a.NNR_Name.split('/')[0], link: () => '', note: a => a.Notes }
];
const titleCase = t => t.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (m, p, c) => p + c.toUpperCase()).replace(/\b(And|Of|The|On|In|At)\b/g, w => w.toLowerCase()).replace(/^./, c => c.toUpperCase());
let nnr = store.get('ds.nnr', { at: 0, sites: [] }).sites;
// UK campsites from Overture Maps open data (built into data/campsites-uk.json; the PC copy has it embedded).
let ovc = [];
const OV_TYPE = { c: 'Campsite', r: 'Caravan park', h: 'Holiday park', g: 'Glamping' };
const campRow = ([id, name, lat, lon, kind, url]) => ({ id: 'ov-' + id, name, lat, lon, type: OV_TYPE[kind] || 'Campsite', owner: '',
    access: 'open', accessNote: 'Open overnight if you book a pitch. Ask about site lighting and late arrivals.',
    notes: 'From Overture Maps open data. Pin may be the office or entrance rather than the pitches.', status: 'candidate', source: 'Campsites', url });
async function loadCamps() {
  let doc = window.EMBEDDED_CAMPS;
  if (!doc) try { doc = await fetch('data/campsites-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  ovc = ovc.concat((doc?.sites || []).map(campRow)); // concat: a country file may have arrived first
}
// Stone circles, ruins and castles as foregrounds for wide-field photos, from OpenStreetMap (built into data/heritage-uk.json).
let heritage = [];
const HT_TYPE = { s: 'Stone circle', c: 'Castle', a: 'Abbey or priory', r: 'Ruins', n: 'Ancient site' };
const HT_OWNER = { e: 'English Heritage', c: 'Cadw', h: 'Historic Environment Scotland' };
async function loadHeritage() {
  let doc = window.EMBEDDED_HERITAGE;
  if (!doc) try { doc = await fetch('data/heritage-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  heritage = (doc?.sites || []).map(([id, name, lat, lon, kind, op, url]) => ({ id: 'ht-' + id, name, lat, lon, type: HT_TYPE[kind] || 'Historic site', owner: HT_OWNER[op] || '',
    access: 'unknown', source: 'Heritage', status: 'candidate', url,
    accessNote: kind === 's' || kind === 'n' ? 'Often on open ground, but some are on private farmland. Free heritage sites are usually signed as open in daylight only, so check locally before a night visit.'
      : 'May be fenced, gated or charge entry, and free heritage sites are usually signed as open in daylight only. Often it can still be photographed from outside.',
    notes: 'A foreground for wide-field and Milky Way photos. From OpenStreetMap, not checked by visit.' }));
}
// Places to stay under dark skies (Bortle 3 or darker), from Overture Maps open data (built into data/stays-uk.json). Shown only under their own Type.
let stays = [];
const ST_TYPE = { h: 'Hotel', i: 'Inn', b: 'B&B or guest house', l: 'Holiday let', c: 'Holiday cottage', o: 'Lodge', k: 'Cabin', s: 'Hostel', x: 'Place to stay' };
const stayRow = ([id, name, lat, lon, kind, url]) => ({ id: 'st-' + id, name, lat, lon, type: ST_TYPE[kind] || 'Place to stay', owner: '',
    access: 'guests', source: 'Stays', status: 'candidate', url,
    accessNote: 'For guests only, so book first. Ask the owner whether outside lights can be switched off and whether there is open ground with a clear view of the sky.',
    notes: 'Listed only because the sky here is dark (Bortle 3 or darker). It has not been checked as stargazer-friendly. From Overture Maps open data, so details may be out of date.' });
async function loadStays() {
  let doc = window.EMBEDDED_STAYS;
  if (!doc) try { doc = await fetch('data/stays-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  stays = stays.concat((doc?.sites || []).map(stayRow)); // concat: a country file may have arrived first
}
// Named reservoirs (wide open water, low horizons), pinned on a car park beside them where the map data has one (built into data/reservoirs-uk.json).
let resv = [];
const resvRow = ([id, name, lat, lon, park, parkName, url]) => ({ id: 'rv-' + id, name, lat, lon, type: 'Reservoir', owner: '', url: url || '',
    access: 'unknown', source: 'Reservoirs', status: 'candidate',
    parking: park ? (parkName ? `${parkName} (pin is here)` : 'Car park beside the water (pin is here)') : 'No car park in the map data. The pin is the middle of the water, so look for a lay-by or shore road.',
    accessNote: 'Water company car parks often have barriers locked at dusk, and some are for anglers or sailing club members only. Check the signs before relying on it at night.',
    notes: 'Open water gives a low, clear horizon, but expect dew and mist on still nights. From OpenStreetMap data, not checked by visit.' });
async function loadResv() {
  let doc = window.EMBEDDED_RESV;
  if (!doc) try { doc = await fetch('data/reservoirs-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  resv = resv.concat((doc?.sites || []).map(resvRow)); // concat: a country file may have arrived first
}
// Darksite Hotels: hotels under Bortle 6 or darker that stand apart from other premises, so likely have their own grounds (built into data/hotels-uk.json). Shown only under their own Type.
let hotels = [];
const hotelRow = ([id, name, lat, lon, url]) => ({ id: 'ho-' + id, name, lat, lon, type: 'Hotel', owner: '',
    access: 'guests', source: 'Hotels', status: 'candidate', url,
    accessNote: 'For guests only, so book first. Ask the hotel whether you can set up in the grounds after dark and whether outside lights can be switched off.',
    notes: 'Listed because the sky here is Bortle 6 or darker and the hotel stands apart from other buildings, so it probably has its own grounds. That is worked out from open map data and not checked by visit. From Overture Maps open data, so details may be out of date.' });
async function loadHotels() {
  let doc = window.EMBEDDED_HOTELS;
  if (!doc) try { doc = await fetch('data/hotels-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  hotels = hotels.concat((doc?.sites || []).map(hotelRow)); // concat: a country file may have arrived first
}
// Country parks, pinned on a car park in or beside the park where the map data has one (built into data/countryparks-uk.json).
let cparks = [];
async function loadCparks() {
  let doc = window.EMBEDDED_CPARKS;
  if (!doc) try { doc = await fetch('data/countryparks-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  cparks = (doc?.sites || []).map(([id, name, lat, lon, park, parkName, url]) => ({ id: 'cp-' + id, name, lat, lon, type: 'Country park', owner: '', url: url || '',
    access: 'unknown', source: 'Country parks', status: 'candidate',
    parking: park ? (parkName ? `${parkName} (pin is here)` : 'Car park in or beside the park (pin is here)') : 'No car park in the map data. The pin is the middle of the park.',
    accessNote: 'Many country park car parks have gates or barriers locked at dusk, and some charge. Check the signs or the council website before relying on it at night.',
    notes: 'From OpenStreetMap data, not checked by visit.' }));
}
// Airfields and motorsport circuits: flat, open, hard standing, but nearly all private, so "ask first" (built into data/airfields-uk.json). Shown only under their own Type.
let airf = [];
const AF_TYPE = { a: 'Airfield', d: 'Disused airfield', c: 'Motorsport circuit' };
const airfRow = ([id, name, lat, lon, kind, url, wiki]) => ({ id: 'af-' + id, name, lat, lon, type: AF_TYPE[kind] || 'Airfield', owner: '',
    access: 'permit', source: 'Airfields', status: 'candidate', url: url || '', wiki: wiki || '',
    accessNote: kind === 'c' ? 'Private venue, usually gated. Ask the circuit or club before visiting, and never go onto the track.'
      : kind === 'd' ? 'Old airfields are nearly always private now: farmland, industrial estates, solar farms or motorsport venues. Ask the owner first, and keep to public roads and footpaths otherwise.'
      : 'Private land, and often a working farm strip, flying club or business. Ask the owner or club first. Never go onto a runway, and expect lights and security at active airfields.',
    notes: 'Flat ground and wide horizons, but you need permission to be here. From open map data, not checked by visit, and the pin is the middle of the site.' });
async function loadAirf() {
  let doc = window.EMBEDDED_AIRF;
  if (!doc) try { doc = await fetch('data/airfields-uk.json').then(r => r.ok ? r.json() : null); } catch { doc = null; }
  airf = airf.concat((doc?.sites || []).map(airfRow)); // concat: a country file may have arrived first
}
async function loadNnr(force) {
  const cached = store.get('ds.nnr', { at: 0, sites: [] });
  if (!force && cached.sites.length && Date.now() - cached.at < 7 * 864e5) return;
  try {
    const parts = await Promise.all(NNR.map(async src => {
      const feats = [];
      for (let off = 0; off < 5000; off += 1000) {
        const j = await fetch(`${src.url}/query?where=1%3D1&outFields=*&returnGeometry=false&returnCentroid=true&outSR=4326&f=json&resultRecordCount=1000&resultOffset=${off}`).then(r => r.json());
        if (j.error) throw j.error;
        feats.push(...(j.features || []));
        if (!j.exceededTransferLimit && (j.features || []).length < 1000) break;
      }
      const best = new Map(); // a reserve can be several polygons: keep the largest part
      for (const f of feats) {
        if (!f.centroid) continue;
        const k = src.key(f.attributes), size = src.size ? src.size(f.attributes) : f.attributes.Shape__Area || 0;
        if (!best.has(k) || size > best.get(k).size) best.set(k, { f, size });
      }
      return [...best.values()].map(({ f }) => {
        const a = f.attributes, raw = src.name(a) || '', name = raw === raw.toUpperCase() ? titleCase(raw) : raw;
        const link = (src.link(a) || '').trim();
        return { id: `nnr-${slug(src.country + '-' + name)}`, name: name + ' NNR', lat: +f.centroid.y.toFixed(5), lon: +f.centroid.x.toFixed(5),
          owner: src.owner, type: 'National Nature Reserve', country: src.country, access: 'unknown',
          accessNote: 'Many reserves are open access, but some car parks close at dusk. Check the reserve page before going at night.',
          notes: [src.note && src.note(a), 'Pin is the middle of the reserve, not the car park.'].filter(Boolean).join('. '),
          status: 'candidate', source: 'National Nature Reserves', bortle: null, sqm: null,
          url: /^https?:\/\//i.test(link) ? link.replace(/^http:/i, 'https:') : '' };
      });
    }));
    nnr = parts.flat();
    store.set('ds.nnr', { at: Date.now(), sites: nnr });
  } catch { /* offline: keep cached copy */ }
}
// ---------- sky darkness for any point (Lorenz 2025 atlas grid, see skygrid.js) ----------
const skyGrids = []; // the UK grid first, then the wider one for Ireland, France and Spain
function loadSky() {
  const one = g => new Promise(res => {
    if (!g) return res();
    const img = new Image();
    img.onload = () => {
      try {
        const c = document.createElement('canvas'); c.width = g.cols; c.height = g.rows;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, g.cols, g.rows).data, v = new Uint8Array(g.cols * g.rows);
        for (let i = 0; i < v.length; i++) v[i] = d[i * 4];
        skyGrids.push({ g, v }); skyGrids.sort((a, b) => (a.g === window.UK_SKY ? 0 : 1) - (b.g === window.UK_SKY ? 0 : 1));
        window.dispatchEvent(new Event('ds-sky'));
        if (g !== window.UK_SKY) { baseKey = ''; try { render(); } catch { /* not drawn yet */ } } // a grid that arrives late: redraw with its estimates
      } catch { /* canvas blocked: no estimates */ }
      res();
    };
    img.onerror = () => res();
    setTimeout(res, 4000); // never hold the app up waiting for the darkness grid
    img.src = g.png;
  });
  return Promise.all([one(window.UK_SKY), one(window.EU_SKY)]);
}
// Ireland, France and Spain: each country's campsites, stays, hotels, reservoirs and airfields are one file (data/eu/<cc>.json),
// fetched the first time the map looks at that country. The outlines are rough (about 15 km generous) and only decide when to load.
const EU_OUTLINE = {"es":[[[4.36,39.7],[3.78,39.84],[3.73,40.15],[4.31,40.15],[4.47,39.92],[4.36,39.7]],[[3.22,39.2],[2.32,39.41],[2.22,39.63],[2.72,39.99],[3.19,40.12],[3.59,39.82],[3.22,39.2]],[[-8.94,42.4],[-9.38,42.95],[-9.27,43.29],[-7.69,43.91],[-7.06,43.71],[-5.84,43.79],[-4.51,43.57],[-1.78,43.56],[-0.54,42.95],[0.51,42.84],[0.78,42.99],[2.04,42.52],[3.24,42.58],[3.46,42.28],[3.23,41.74],[2.14,41.15],[1.1,40.92],[0.97,40.59],[0.15,39.91],[-0.18,39.44],[0.34,38.71],[-0.39,38.23],[-0.64,37.51],[-1.55,37.27],[-2.14,36.6],[-4.34,36.57],[-5.63,35.88],[-6.14,36.08],[-6.59,36.84],[-6.94,37.05],[-7.5,37.06],[-7.64,37.51],[-7.26,38.13],[-7.49,38.47],[-7.18,38.98],[-7.68,39.7],[-7.11,39.87],[-7.07,41.07],[-6.47,41.51],[-6.8,41.81],[-8.16,41.66],[-8.36,41.95],[-8.91,41.79],[-8.94,42.4]],[[1.17,39.09],[1.72,39.19],[1.7,38.57],[1.3,38.57],[1.08,38.87],[1.17,39.09]]],"ie":[[[-10.45,51.69],[-10.47,52.3],[-10.05,52.43],[-10.04,52.66],[-9.53,53.09],[-10.22,53.34],[-10.25,53.61],[-10.05,53.76],[-10.42,53.99],[-10.16,54.36],[-8.76,54.42],[-8.9,54.75],[-8.32,55.29],[-7.31,55.52],[-6.86,55.34],[-6.86,55.13],[-7.81,54.41],[-7.38,54.28],[-6.99,54.56],[-6.05,54.14],[-5.88,52.91],[-6.22,52.14],[-9.74,51.32],[-10.45,51.69]]],"fr":[[[8.43,42.29],[8.6,42.65],[9.18,42.88],[9.28,43.14],[9.59,43.06],[9.7,42.13],[9.28,41.26],[8.69,41.5],[8.43,42.29]],[[-4.71,48.21],[-4.91,48.49],[-4.56,48.77],[-3.23,48.99],[-2.68,48.71],[-1.71,48.78],[-2.02,49.56],[-1.94,49.81],[-1.34,49.86],[-1.08,49.54],[-0.06,49.47],[0.12,49.84],[1.31,50.21],[1.59,51.01],[2.57,51.24],[2.83,50.88],[3.16,50.92],[3.39,50.65],[4.26,50.37],[4.34,50.1],[4.86,50.3],[4.99,49.93],[5.54,49.67],[6.28,49.64],[6.78,49.33],[8.25,49.07],[8.27,48.81],[7.74,48.07],[7.74,47.5],[7.15,47.29],[6.4,46.58],[6.87,46.53],[7.16,45.97],[7.02,45.74],[7.3,45.39],[6.92,45.01],[7.18,44.75],[7.04,44.41],[7.71,44.3],[7.82,44.04],[7.58,43.64],[6.14,42.92],[3.98,43.43],[3.2,42.86],[3.32,42.33],[2.67,42.19],[1.94,42.22],[0.79,42.68],[-0.05,42.54],[-1.48,42.89],[-1.94,43.42],[-1.62,43.65],[-1.49,44.06],[-1.23,45.55],[-1.53,45.99],[-1.41,46.2],[-1.88,46.4],[-2.68,47.37],[-4.38,47.69],[-4.81,47.96],[-4.71,48.21]]]};
const EU_NAME = { ie: 'Ireland', fr: 'France', es: 'Spain' }, euState = {};
const inRing = (lat, lon, ring) => { let ins = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) ins = !ins; }
  return ins; };
const euAt = (lat, lon) => Object.keys(EU_OUTLINE).find(cc => EU_OUTLINE[cc].some(r => inRing(lat, lon, r)));
async function loadCountry(cc) {
  if (!cc || euState[cc]) return;
  euState[cc] = 'loading';
  let doc = null;
  try { doc = await fetch(`data/eu/${cc}.json`).then(r => r.ok ? r.json() : null); } catch { doc = null; }
  if (!doc) { euState[cc] = location.protocol === 'file:' ? 'none' : ''; return; } // the single-file PC copy has no country files; online, try again on the next move
  ovc = ovc.concat((doc.camps || []).map(campRow)); stays = stays.concat((doc.stays || []).map(stayRow)); hotels = hotels.concat((doc.hotels || []).map(hotelRow));
  resv = resv.concat((doc.resv || []).map(resvRow)); airf = airf.concat((doc.airf || []).map(airfRow));
  euState[cc] = 'done'; render(); route(); refreshSoon();
}
function loadCountriesInView() {
  if (!map) return;
  const b = map.getBounds(), c = map.getCenter(), pts = [[c.lat, c.lng]];
  if (map.getZoom() >= 6) pts.push([b.getNorth(), b.getWest()], [b.getNorth(), b.getEast()], [b.getSouth(), b.getWest()], [b.getSouth(), b.getEast()]);
  for (const cc of new Set(pts.map(([la, lo]) => euAt(la, lo)).filter(Boolean))) loadCountry(cc);
}
// Usual SQM to Bortle bands (as on lightpollutionmap.info)
const bortleOf = q => q >= 21.99 ? 1 : q >= 21.89 ? 2 : q >= 21.69 ? 3 : q >= 20.49 ? 4 : q >= 19.5 ? 5 : q >= 18.94 ? 6 : q >= 18.38 ? 7 : q >= 17.8 ? 8 : 9;
function skyAt(lat, lon) {
  for (const { g, v } of skyGrids) {
    const r = Math.floor((g.lat0 + g.rows * g.step - lat) / g.step), c = Math.floor((lon - g.lon0) / g.step);
    if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) continue;
    const sqm = 16 + v[r * g.cols + c] / 10;
    return { sqm: +sqm.toFixed(1), bortle: bortleOf(sqm) };
  }
  return null;
}
// Bortle used for filtering and display: the site's own value, else the atlas estimate.
const siteBortle = s => s.bortle || (s.sqm && bortleOf(s.sqm)) || skyAt(s.lat, s.lon)?.bortle || null;
const siteSqm = s => s.sqm || skyAt(s.lat, s.lon)?.sqm || null;

// ---------- parks and open ground (OpenStreetMap, loaded for the map view when zoomed in) ----------
let osm = new Map(), osmBusy = false, osmDone = new Set();
const OSM_TYPES = { country_park: 'Country park', park: 'Park', common: 'Common', nature_reserve: 'Nature reserve', heath: 'Heath', moor: 'Moorland',
  fell: 'Fell', viewpoint: 'Viewpoint', recreation_ground: 'Recreation ground', camp_site: 'Campsite', caravan_site: 'Caravan and camping site' };
// Overpass servers, best first. One that fails or is slow drops to the back for the rest of the visit.
const OVERPASS = store.get('ds.overpass', ['https://overpass.openstreetmap.fr/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter']);
// Tiles are kept on the device for 30 days (IndexedDB), so an area loads instantly after the first time.
const OSM_DAYS = 30;
const idb = (() => { let p; return () => p ||= new Promise(res => { try { const r = indexedDB.open('dark-sites', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('osm'); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } }); })();
async function tileGet(k) { const db = await idb(); if (!db) return null;
  return new Promise(res => { try { const q = db.transaction('osm').objectStore('osm').get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); } catch { res(null); } }); }
async function tilePut(k, v) { const db = await idb(); if (!db) return; try { db.transaction('osm', 'readwrite').objectStore('osm').put(v, k); } catch {} }
// National Trust land in England and Wales that is open on foot at any time ("Always Open" in the Trust's open data, CC BY 4.0). Kept for 30 days.
let nt = [];
const NT_URL = 'https://services-eu1.arcgis.com/NPIbx47lsIiu2pqz/arcgis/rest/services/National_Trust_Open_Data_Land_Always_Open/FeatureServer/0';
async function loadNt() {
  const saved = await tileGet('nt:v1');
  if (saved && Date.now() - saved.at < 30 * 864e5) { nt = saved.sites; return; }
  try {
    const feats = [];
    for (let off = 0; off < 6000; off += 1000) {
      const j = await fetch(`${NT_URL}/query?where=1%3D1&outFields=ID,Name,Shape__Area_2&returnGeometry=false&returnCentroid=true&outSR=4326&f=json&resultRecordCount=1000&resultOffset=${off}`).then(r => r.json());
      if (j.error) throw j.error;
      feats.push(...(j.features || []));
      if (!j.exceededTransferLimit && (j.features || []).length < 1000) break;
    }
    const best = new Map(); // one pin per named place: its largest piece, and nothing under 5 hectares
    for (const f of feats) {
      const a = f.attributes, size = a.Shape__Area_2 || 0, name = (a.Name || '').trim();
      if (!f.centroid || !name || size < 5e4) continue;
      if (!best.has(name) || size > best.get(name).size) best.set(name, { f, size });
    }
    nt = [...best.entries()].map(([name, { f, size }]) => ({ id: 'nt-' + f.attributes.ID, name, lat: +f.centroid.y.toFixed(5), lon: +f.centroid.x.toFixed(5),
      owner: 'National Trust', type: 'National Trust open land', access: 'open', source: 'National Trust', status: 'candidate',
      accessNote: 'Open to walk onto at any time. Car parks can have their own hours, charges or locked gates, and camping is not allowed.',
      notes: `About ${size >= 1e6 ? (size / 1e6).toFixed(1) + ' km²' : Math.round(size / 1e4) + ' hectares'} of open-access land. The pin is the middle of the land, not the car park. Houses, gardens and farmed fields inside it are not included.` }));
    tilePut('nt:v1', { at: Date.now(), sites: nt });
  } catch { if (saved) nt = saved.sites; /* offline: keep the old copy */ }
}
// Bothies and backcountry camping spots for the whole UK from OpenStreetMap: one small request, kept for 30 days.
let wild = [];
async function loadWild() {
  const saved = await tileGet('wild:v1');
  if (saved && Date.now() - saved.at < 30 * 864e5) { wild = saved.sites; return; }
  const q = '[out:json][timeout:40];area["ISO3166-1"="GB"][admin_level=2]->.uk;(nwr["tourism"="wilderness_hut"](area.uk);nwr["tourism"="camp_site"]["backcountry"="yes"](area.uk););out center tags;';
  let j = null;
  for (const ep of [...OVERPASS]) {
    try { const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(40000) }); if (r.ok) j = JSON.parse(await r.text()); } catch { /* try the next one */ }
    if (j) break;
  }
  if (!j) { if (saved) wild = saved.sites; return; } // keep an old copy rather than nothing
  const got = [];
  for (const e of j.elements || []) {
    const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
    if (lat == null || /^(private|no)$/.test(t.access || '')) continue;
    const hut = t.tourism === 'wilderness_hut', web = t.website || t['contact:website'] || '';
    got.push({ id: 'wild-' + e.type[0] + e.id, name: t.name || (hut ? 'Bothy or shelter (unnamed)' : 'Wild camping spot (unnamed)'), lat, lon,
      type: hut ? 'Bothy' : 'Wild camping spot', owner: t.operator || '', access: 'open', source: 'Wild camping', status: 'candidate', url: web,
      accessNote: hut ? 'A simple unlocked shelter, usually free and first come, first served. Some are locked or need booking, so check before you rely on it.'
        : 'An informal pitch with few or no facilities. Check locally that camping is still allowed.',
      notes: 'From OpenStreetMap, not checked by visit. Often a long walk from the nearest road, so the drive time is only to the general area.' });
  }
  wild = got; tilePut('wild:v1', { at: Date.now(), sites: got });
}
// Where wild camping is generally allowed: Scotland (access code) and parts of Dartmoor (National Park map). Rough outlines, so the wording stays cautious.
function wildRule(s) {
  const { lat, lon } = s;
  const ni = lon < -5.42 && lat < 55.32;
  const scot = !ni && (lon > -3.1 ? lat > 55.0 + (lon + 3.1) * 0.76 : lon > -3.7 ? lat > 54.93 : lat > 54.6);
  if (scot) return 'Scotland: wild camping is generally allowed on unenclosed land if you follow the <a href="https://www.outdooraccess-scotland.scot/practical-guide-all/camping" target="_blank" rel="noopener">Scottish Outdoor Access Code</a>. Parts of Loch Lomond and the Trossachs need a <a href="https://www.lochlomond-trossachs.org/things-to-do/camping/campingbyelaws/" target="_blank" rel="noopener">permit</a> in season.';
  if (lat > 50.42 && lat < 50.75 && lon > -4.15 && lon < -3.72) return 'Dartmoor: backpack camping for a night or two is allowed in some areas of open moor. Check the National Park\'s <a href="https://www.dartmoor.gov.uk/about-us/about-us-maps/camping-map" target="_blank" rel="noopener">camping map</a> first.';
  return s.source === 'Wild camping' ? 'Outside Scotland and parts of Dartmoor, wild camping needs the landowner\'s permission.' : '';
}

// Parks and campsites load in 0.5° tiles: around home for a drive-time filter (up to an hour), else for the map view when zoomed in.
const OSM_TILE = 0.5;
let osmAgain = false;
function osmTiles() {
  let s, w, n, e;
  const d = $('fDrive').value;
  if (d && d !== 'map') {
    const m = Math.min(+d, 60), road = m <= 40 ? m : 40 + (m - 40) * 95 / 60, dl = road / 1.3 / 111, o = origin(), dn = dl / Math.cos(o.lat / RAD);
    [s, w, n, e] = [o.lat - dl, o.lon - dn, o.lat + dl, o.lon + dn];
  } else {
    if (!map || map.getZoom() < 9) return [];
    const b = map.getBounds(); [s, w, n, e] = [b.getSouth(), b.getWest(), b.getNorth(), b.getEast()];
  }
  const out = [];
  for (let y = Math.floor(s / OSM_TILE); y <= Math.floor(n / OSM_TILE); y++)
    for (let x = Math.floor(w / OSM_TILE); x <= Math.floor(e / OSM_TILE); x++) out.push([y, x]);
  return out.length > 24 ? [] : out;
}
const wantOsm = () => ['', 'OpenStreetMap', 'Campsites'].includes($('fType').value);
async function loadOsm() {
  if (!wantOsm()) { $('osmNote').textContent = ''; return; }
  if (osmBusy) { osmAgain = true; return; }
  const tiles = osmTiles(), todo = tiles.filter(t => !osmDone.has(t.join(',')));
  if (!tiles.length) { $('osmNote').textContent = $('fType').value ? 'Zoom the map in (or pick a drive time up to an hour) to load parks and campsites.' : ''; return; }
  if (!todo.length) { $('osmNote').textContent = ''; return; }
  osmBusy = true; osmAgain = false;
  let failed = false, done = 0, next = 0, shown = 0;
  const note = () => { $('osmNote').textContent = todo.length > 1 ? `Loading parks, open ground and campsites… (${done} of ${todo.length})` : 'Loading parks, open ground and campsites…'; };
  const paint = () => { if (Date.now() - shown > 700) { shown = Date.now(); render(); refreshSoon(); } };
  note();
  // Tiles saved on the device first, then three downloads at a time.
  const worker = async () => { while (next < todo.length) { const t = todo[next++]; if (await loadOsmTile(t)) { done++; note(); paint(); } else failed = true; } };
  await Promise.all([worker(), worker(), worker()]);
  render(); refreshSoon();
  if (/^#site-osm-/.test(location.hash) && $('detail').hidden) route();
  $('osmNote').textContent = failed ? 'Some parks and campsites could not load just now. Change a filter or move the map to try again.' : '';
  osmBusy = false;
  if (osmAgain) loadOsm();
}
async function loadOsmTile([ty, tx]) {
  const k = ty + ',' + tx, dbKey = 'v2:' + k; // v2: tiles now include recreation grounds
  const saved = await tileGet(dbKey);
  if (saved && Date.now() - saved.at < OSM_DAYS * 864e5) { for (const x of saved.sites) osm.set(x.id, x); osmDone.add(k); return true; }
  const got = [];
  const bb = `(${(ty * OSM_TILE).toFixed(2)},${(tx * OSM_TILE).toFixed(2)},${((ty + 1) * OSM_TILE).toFixed(2)},${((tx + 1) * OSM_TILE).toFixed(2)})`;
  const q = `[out:json][timeout:25];(nwr["leisure"~"^(park|common|nature_reserve)$"]["name"]${bb};nwr["designation"="country_park"]${bb};` +
    `nwr["natural"~"^(heath|moor|fell)$"]["name"]${bb};node["tourism"="viewpoint"]["name"]${bb};nwr["landuse"="recreation_ground"]["name"]${bb};` +
    `nwr["tourism"~"^(camp_site|caravan_site)$"]["name"]${bb};);out center tags 3000;`;
  try {
    let j = null;
    for (const ep of [...OVERPASS]) {
      const t0 = Date.now();
      try { const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), signal: AbortSignal.timeout(9000) }); if (r.ok) j = JSON.parse(await r.text()); } catch { /* try the next one */ }
      if (!j || Date.now() - t0 > 5000) { OVERPASS.push(...OVERPASS.splice(OVERPASS.indexOf(ep), 1)); store.set('ds.overpass', OVERPASS); }
      if (j) break;
    }
    if (!j) throw new Error('no Overpass server answered');
    for (const e of j.elements || []) {
      const t = e.tags || {}, lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon;
      if (!t.name || lat == null || /^(private|no)$/.test(t.access || '')) continue;
      const camp = /^(camp_site|caravan_site)$/.test(t.tourism || '');
      const kind = camp ? t.tourism : t.designation === 'country_park' ? 'country_park' : t.leisure || t.natural || t.landuse || (t.tourism === 'viewpoint' ? 'viewpoint' : '');
      const url = (t.website || t['contact:website'] || '').trim();
      got.push({ id: 'osm-' + e.type[0] + e.id, name: t.name, lat: +lat.toFixed(5), lon: +lon.toFixed(5),
        type: OSM_TYPES[kind] || 'Open ground', owner: t.operator || '', access: camp ? 'open' : t.opening_hours && /dusk|sunset/i.test(t.opening_hours) ? 'closed' : 'unknown',
        accessNote: camp ? 'Open overnight if you book a pitch. ' + (t.phone ? 'Phone ' + t.phone + '. ' : '') + 'Ask about site lighting and late arrivals.'
          : t.opening_hours ? 'Opening hours: ' + t.opening_hours : 'Not recorded. Check before going at night.',
        notes: 'From OpenStreetMap. Pin is ' + (e.type === 'node' ? 'the mapped point.' : 'the middle of the area, not the car park.'),
        status: 'candidate', source: camp ? 'Campsites' : 'OpenStreetMap', bortle: null, sqm: null, url: /^https?:\/\//i.test(url) ? url.replace(/^http:/i, 'https:') : '' });
    }
    for (const x of got) osm.set(x.id, x);
    tilePut(dbKey, { at: Date.now(), sites: got });
    osmDone.add(k);
    return true;
  } catch { return false; }
}

const near = (a, b) => Math.abs(a.lat - b.lat) < 0.004 && Math.abs(a.lon - b.lon) < 0.006;

function scoreNight(s, fc) {
  const win = darkWindow(s.lat, s.lon);
  if (!fc || !win) return { win, hours: [], score: null };
  const hours = fc.hours.filter(h => h.t >= +win.from - 18e5 && h.t <= +win.to).map(h => {
    const d = new Date(h.t), m = moonAt(d, s.lat, s.lon);
    let v = 1 - h.cloud / 100;
    if (m.up) v *= 1 - 0.7 * m.illum;
    if (h.transp) v *= 1 - (h.transp - 1) / 7 * 0.5;
    if (h.seeing) v *= 1 - (h.seeing - 1) / 7 * 0.2;
    if (h.wind > 20) v *= 0.7; else if (h.wind > 12) v *= 0.9;
    return { ...h, moon: m, score: Math.round(Math.min(1, Math.max(0, v)) * 100) };
  });
  // Site score = best two-hour stretch, the realistic length of a session.
  let best = null, bestAt = null;
  for (let i = 0; i < hours.length; i++) {
    const pair = hours.slice(i, i + 2), avg = pair.reduce((a, h) => a + h.score, 0) / pair.length;
    if (best === null || avg > best) { best = avg; bestAt = hours[i]; }
  }
  return { win, hours, score: best === null ? null : Math.round(best), bestAt };
}
const colour = v => v == null ? 'var(--line)' : v >= 65 ? 'var(--good)' : v >= 35 ? 'var(--ok)' : 'var(--bad)';

// ---------- distance ----------
function driveMins(s) {
  if (s.driveMin && !centre && !store.get('ds.homeMoved', false)) return s.driveMin; // researched drive time from the default home
  const o = origin(), R = 6371, dLat = (s.lat - o.lat) / RAD, dLon = (s.lon - o.lon) / RAD;
  const a = Math.sin(dLat/2)**2 + Math.cos(o.lat/RAD) * Math.cos(s.lat/RAD) * Math.sin(dLon/2)**2;
  const km = 2 * R * Math.asin(Math.sqrt(a));
  const road = km * 1.3; // straight line to road distance
  return Math.round(road <= 40 ? road : 40 + (road - 40) / 95 * 60); // ~60 km/h locally, ~95 km/h on main roads beyond
}

const fmtDrive = m => m < 90 ? m + ' min' : (m / 60).toFixed(1).replace('.0', '') + ' h';

// ---------- rendering ----------
// Forgiving name search: ignores case, accents, hyphens and punctuation, treats "upon" as "on" and "&" as "and", and matches the words in any order.
const searchNorm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/\bupon\b/g, 'on').replace(/\bsaint\b/g, 'st').trim();
const hay = s => s._hay ?? (s._hay = ' ' + searchNorm(s.name + ' ' + (s.owner || '') + ' ' + (s.type || '')));
// The site's own website, where one is on record. Lists drawn from map data call it "Website"; curated and official lists link to a page about the site.
const webUrl = s => s.url && /^https?:\/\/[^\s"<>]+$/.test(s.url) ? s.url : '';
const webLabel = s => /wikipedia\.org/.test(s.url) ? 'Wikipedia' : 'Website';
const webLink = (s, cls) => webUrl(s) ? `<a ${cls ? `class="${cls}" ` : ''}href="${esc(webUrl(s))}" target="_blank" rel="noopener" title="${esc(webUrl(s).replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}">${webLabel(s)}</a>` : '';
function filtered() {
  const view = $('fDrive').value === 'map' && map ? map.getBounds().pad(0.02) : null;
  const ty = $('fType').value;
  const mb = +$('fBortle').value;
  const st = $('fStatus').value, dr = view ? 0 : +$('fDrive').value, night = $('fNight').checked, q = PC.test($('fSearch').value) ? '' : $('fSearch').value.trim().toLowerCase();
  const qWords = searchNorm(q).split(' ').filter(w => w && w !== 'and' && w !== 'the');
  if (ty === 'fav') return allSites().filter(s => isFav(s.id)); // favourites ignore the other filters
  // A name search under "All sites" also looks through hotels and stays, and if nothing matches in the map view (or drive time) it looks everywhere.
  const pick = (view, dr) => allSites().filter(s => (!view || view.contains([s.lat, s.lon])) && (ty ? (ty === 'local' ? !s.source : s.source === ty) : q.length >= 3 || (s.source !== 'Stays' && s.source !== 'Airfields')) && (!mb || !siteBortle(s) || siteBortle(s) <= mb) && (!st || s.status === st) && (!dr || driveMins(s) <= dr) &&
    (!q || qWords.every(w => hay(s).includes(w))) &&
    (!night || s.access !== 'closed'));
  const got = pick(view, dr);
  return got.length || q.length < 3 || (!view && !dr) ? got : pick(null, 0);
}

const scores = {};
const LIST_STEP = 200, PIN_MAX = 400;
let listMax = LIST_STEP;
async function render() {
  const sites = filtered();
  $('empty').hidden = allSites().length > 0;
  const rows = sites.map(s => ({ s, sc: scores[s.id] }))
    // Weather first (in bands of 10, as nearby sites share the forecast), then darker sky, then shorter drive.
    .sort((a, b) => Math.round((b.sc?.score ?? -10) / 10) - Math.round((a.sc?.score ?? -10) / 10) || (b.s.sqm || 0) - (a.s.sqm || 0) || driveMins(a.s) - driveMins(b.s));
  // A long list is slow to draw, so show the best LIST_STEP rows at a time.
  if (rows.length <= LIST_STEP) listMax = LIST_STEP;
  $('list').innerHTML = rows.slice(0, listMax).map(({ s, sc }) => `<li><button type="button" data-id="${esc(s.id)}">
      <span class="score b${siteBortle(s) || 0}" style="--sc:${colour(sc?.score)}" title="Left: tonight ${sc?.score ?? 'no forecast'}. Right: sky Bortle ${siteBortle(s) || 'unknown'}">${sc?.score ?? '–'}</span>
      <span class="sname">${isFav(s.id) ? '<span class="star" aria-label="Favourite">★</span> ' : ''}${esc(s.name)}</span>
      <span class="smeta">${esc(STATUS[s.status] || 'Candidate')} · about ${fmtDrive(driveMins(s))} · ${siteBortle(s) ? 'Bortle ' + esc(siteBortle(s)) : 'Bortle ?'} · ${esc((s.type || 'My site').replace(/ \(.*\)/, ''))} · ${esc(ACCESS[s.access] || 'Access unknown')}</span>
    </button>${favBtn(s)}<a class="dlink" href="#site-${encodeURIComponent(s.id)}" aria-label="Details for ${esc(s.name)}">Details</a></li>`).join('') +
    (rows.length > listMax ? `<li class="nomatch">Showing the best ${listMax} of ${rows.length} sites. <button type="button" id="listMore">Show ${Math.min(LIST_STEP, rows.length - listMax)} more</button></li>` : '') ||
    (allSites().length ? `<li class="nomatch">${$('fType').value === 'fav' ? 'No favourites yet. Tap ☆ next to a site to add it.' : 'No sites match these filters. Try another Type, a longer drive, or Darkness set to Bortle 6 or Any.'}</li>` : '');
  $('tabCount').textContent = rows.length ? `(${rows.length})` : '';
  // Tonight's pick: the top of the list (best weather band, then darkest sky, then shortest drive), if it is at least "patchy".
  const top = rows.find(r => r.sc?.score != null && r.s.status !== 'rejected' && r.s.source !== 'Hotels' && r.s.source !== 'Stays' && r.s.source !== 'Airfields'), pk = $('pick');
  pk.hidden = !top || $('fType').value === 'fav' || $('fType').value === 'Stays' || ['Hotels', 'Airfields'].includes($('fType').value);
  if (top) pk.innerHTML = top.sc.score >= 35
    ? `Tonight's pick: <button type="button" data-pick="${esc(top.s.id)}">${esc(top.s.name)} · ${top.sc.score}/100 · ${siteBortle(top.s) ? 'Bortle ' + esc(siteBortle(top.s)) + ' · ' : ''}about ${fmtDrive(driveMins(top.s))}</button>`
    : 'Tonight\'s pick: none of the sites shown looks good tonight.';
  // Pins: only for sites inside the map view, and at most PIN_MAX of them (best first), so a wide view stays quick.
  const box = map.getBounds().pad(0.1), inBox = rows.filter(r => box.contains([r.s.lat, r.s.lon]));
  let pins = inBox;
  if (inBox.length > PIN_MAX) {
    // Too many to draw: spread the pins across the view (best site in each square of a 24 x 16 grid first, then the next best) so a wide view isn't one clump near home.
    const w = box.getEast() - box.getWest(), h = box.getNorth() - box.getSouth(), cells = new Map();
    for (const r of inBox) { const k = Math.min(23, Math.floor((r.s.lon - box.getWest()) / w * 24)) + 24 * Math.min(15, Math.floor((r.s.lat - box.getSouth()) / h * 16)); (cells.get(k) || cells.set(k, []).get(k)).push(r); }
    pins = [];
    for (let depth = 0; pins.length < PIN_MAX; depth++) { let any = false;
      for (const list of cells.values()) if (list[depth]) { any = true; pins.push(list[depth]); if (pins.length >= PIN_MAX) break; }
      if (!any) break; }
  }
  const keep = new Set(pins.map(r => r.s.id));
  for (const id in markers) if (!keep.has(id)) { markers[id].remove(); delete markers[id]; }
  const inView = inBox.length;
  const far = map.getZoom() < 9 && wantOsm(); // local parks and open ground only load from zoom 9
  $('pinNote').hidden = inView <= PIN_MAX && !far;
  $('pinNote').textContent = inView > PIN_MAX ? `Zoomed out: showing ${PIN_MAX} of the ${inView} sites here, the best in each area. Zoom in or search for a place to see them all.`
    : 'Zoomed out: local parks and open ground appear when you zoom in.';
  for (const { s, sc } of pins) {
    const look = (siteBortle(s) || 0) + colour(sc?.score), old = markers[s.id];
    if (old && old._look === look) continue;
    const icon = L.divIcon({ className: '', html: `<div class="pin b${siteBortle(s) || 0}" style="--sc:${colour(sc?.score)}"></div>`, iconSize: [22, 22] });
    if (old) { old.setIcon(icon); old._look = look; }
    else (markers[s.id] = L.marker([s.lat, s.lon], { icon, title: s.name }).addTo(map)
      .bindPopup(() => `<b>${esc(s.name)}</b><br>${scores[s.id]?.score ?? '–'} tonight · about ${fmtDrive(driveMins(s))}<br>
        <span class="key b${siteBortle(s) || 0}"><i></i></span> ${siteBortle(s) ? `Bortle ${siteBortle(s)}${siteSqm(s) ? ` (SQM ${(+siteSqm(s)).toFixed(1)})` : ''}` : 'Bortle unknown'}${s.type ? ' · ' + esc(s.type.replace(/ \(.*\)/, '')) : ''}<br>
        ${elevText(s) ? `Elevation ${elevText(s)}<br>` : ''}
        <span class="pwx">${popupWx(s)}</span>
        <span class="pbtns">${favBtn(s, 'pbtn pfav')}<a class="pbtn" href="#site-${encodeURIComponent(s.id)}">Details ›</a><a class="pbtn" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener">Directions</a><a class="pbtn" href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat},${s.lon}" target="_blank" rel="noopener" title="Open Google Street View here to see the landscape">Street View</a>${geographHere(s) ? `<a class="pbtn" href="https://www.geograph.org.uk/near/${s.lat},${s.lon}" target="_blank" rel="noopener" title="Photos taken on the ground near here, from Geograph">Photos</a>` : ''}${webLink(s, 'pbtn pwide3')}<a class="pbtn pwide3" href="https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lon}" target="_blank" rel="noopener">Open in Google Maps</a></span>`, { minWidth: 250 })
      .on('popupopen', e => { if (!fcFresh(s)) fetchForecasts([s]).then(() => e.popup.isOpen() && e.popup.update()); loadElev(s).then(got => got && e.popup.isOpen() && e.popup.update()); }))._look = look;
  }
}
// Weather for a site's popup: tonight's dark hours at that spot.
function popupWx(s) {
  const w = darkWindow(s.lat, s.lon); if (!w) return '';
  if (!getFc(s)) return fcLimited() ? 'Weather unavailable: today\'s free forecast allowance is used up<br>' : 'Weather loading…<br>';
  const t = wxSummary(s, w);
  return t ? `<span class="pwx-t">Tonight: ${esc(t)}</span><br>` : '';
}

async function refreshScores() {
  const c = $('fDrive').value === 'map' && map ? map.getCenter() : null;
  const dist = s => c ? (s.lat - c.lat) ** 2 + ((s.lon - c.lng) * 0.6) ** 2 : driveMins(s);
  const want = filtered().sort((a, b) => dist(a) - dist(b)).slice(0, 80);
  const open = detailSite(); if (open) want.push(open);
  await fetchForecasts(want);
  for (const s of allSites()) { const fc = getFc(s); if (fc) { scores[s.id] = scoreNight(s, fc); scores[s.id].fc = fc; } }
  render();
  if (!$('detail').hidden) route();
}
let refreshTimer;
const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refreshScores, 400); };

function headerLine() {
  const o = origin(), w = darkWindow(o.lat, o.lon), now = new Date(), m = SunCalc.getMoonIllumination(now);
  const t = SunCalc.getMoonTimes(now, o.lat, o.lon);
  const kind = w?.lim === -18 ? 'Astronomical darkness' : 'Nautical darkness (no full darkness this time of year)';
  $('tonight').textContent = w
    ? `${kind} ${hhmm(w.from)} to ${hhmm(w.to)} · Moon ${Math.round(m.fraction * 100)}% lit` +
      (t.rise ? `, rises ${hhmm(t.rise)}` : '') + (t.set ? `, sets ${hhmm(t.set)}` : '')
    : 'No darkness tonight at this latitude';
  weatherLine(o, w);
}
// Tonight's weather at home (or the search point) over the darkness window: cloud, wind, temperature, dew point, rain.
async function weatherLine(o, w) {
  const el = $('weather'); if (!w) { el.textContent = ''; $('slots').textContent = ''; return; }
  const spot = { lat: o.lat, lon: o.lon };
  if (!fcFresh(spot)) { el.textContent = 'Weather loading…'; $('slots').textContent = ''; await fetchForecasts([spot]); if (origin() !== o) return; }
  const txt = getFc(spot) ? wxSummary(spot, w) : '';
  if (!txt && fcLimited()) { el.textContent = 'Weather unavailable: today\'s free forecast allowance is used up. It resets overnight.'; return; }
  $('slots').innerHTML = txt ? bestSlots(spot) : '';
  // The line opens the full Clear Outside forecast for the same spot.
  el.innerHTML = txt ? `<a href="https://clearoutside.com/forecast/${o.lat.toFixed(2)}/${o.lon.toFixed(2)}" target="_blank" rel="noopener" title="Open the full Clear Outside forecast for this spot">Tonight${centre ? ' here' : ''}: ${esc(txt)} <span class="more">Full forecast ›</span></a>` : '';
}
// The best times to be out tonight at this spot: runs of hours whose score (cloud across four models, moon, wind) is good,
// or failing that the best patchy run. Each hour's figure covers the hour that follows it.
function bestSlots(spot) {
  const hrs = scoreNight(spot, getFc(spot)).hours.filter(h => h.t + 36e5 > Date.now());
  if (!hrs.length) return '';
  const runs = min => { const out = []; let cur = null;
    for (const h of hrs) { if (h.score >= min) { (cur ??= (out.push([]), out.at(-1))).push(h); } else cur = null; }
    return out.map(r => ({ from: r[0].t, to: r.at(-1).t + 36e5, n: r.length, cloud: Math.round(r.reduce((a, h) => a + h.cloud, 0) / r.length), score: r.reduce((a, h) => a + h.score, 0) / r.length }))
      .sort((a, b) => b.n * b.score - a.n * a.score); };
  const say = r => `${hhmm(new Date(r.from))} to ${hhmm(new Date(r.to))} (cloud about ${r.cloud}%)`;
  const good = runs(65);
  if (good.length) return `<b class="good">Best time to go out tonight:</b> ${good.slice(0, 2).sort((a, b) => a.from - b.from).map(say).join(' and ')}`;
  const ok = runs(35);
  if (ok.length) return `<b class="ok">Patchy tonight.</b> Best chance ${say(ok[0])}`;
  const moony = hrs.every(h => h.cloud < 50) ? ' The sky is fairly clear but the Moon is bright.' : '';
  return `<b class="bad">No good slot tonight.</b> Cloud is ${Math.round(Math.min(...hrs.map(h => h.cloud)))}% or more all night.${moony}`;
}
function wxSummary(spot, w) {
  const hs = (getFc(spot)?.hours || []).filter(h => h.t >= +w.from && h.t <= +w.to);
  if (!hs.length) return '';
  const avg = k => Math.round(hs.reduce((a, h) => a + (h[k] ?? 0), 0) / hs.length);
  const min = k => Math.round(Math.min(...hs.map(h => h[k])));
  const maxOf = k => Math.round(Math.max(...hs.map(h => h[k] ?? 0)));
  const clearest = Math.min(...hs.map(h => h.cloud)), dewGap = Math.min(...hs.map(h => h.temp - h.dew));
  return `cloud ${avg('cloud')}% (low ${avg('low')}%, lowest ${Math.round(clearest)}%) · wind up to ${maxOf('wind')} mph · ` +
    `${min('temp')}°C, dew point ${min('dew')}°C${dewGap < 2 ? ' (dew likely)' : ''} · rain chance up to ${maxOf('rain')}%`;
}

function openDetail(id) { location.hash = 'site-' + id; }
function closeDetail() { if (location.hash) history.pushState('', '', location.pathname + location.search); route(); }
function detailSite() {
  const id = location.hash.startsWith('#site-') ? decodeURIComponent(location.hash.slice(6)) : null;
  return id ? allSites().find(x => x.id === id) : null;
}
function route() {
  const s = detailSite();
  if (s && !fcFresh(s)) fetchForecasts([s]).then(() => { const fc = getFc(s); if (fc) { scores[s.id] = scoreNight(s, fc); scores[s.id].fc = fc; if (detailSite() === s) showDetail(s); } });
  document.body.classList.toggle('detail-open', !!s);
  $('detail').hidden = !s;
  if (s) { showDetail(s); scrollTo(0, 0); } else map?.invalidateSize();
}
const geographHere = s => s.lat > 49.8 && s.lat < 61 && s.lon > -10.8 && s.lon < 2; // Geograph covers Britain and Ireland only
// Airbnb search over a box about 8 km around the site (Airbnb has no open listings data, so this is a search link).
const staysUrl = s => { const dl = 0.07, dn = 0.11;
  return `https://www.airbnb.co.uk/s/homes?search_by_map=true&ne_lat=${(s.lat + dl).toFixed(3)}&ne_lng=${(s.lon + dn).toFixed(3)}&sw_lat=${(s.lat - dl).toFixed(3)}&sw_lng=${(s.lon - dn).toFixed(3)}&zoom=12`; };
// Height above sea level for a site, looked up from Open-Meteo's elevation service (90 m terrain model) the first time its callout or page opens, then kept on this device.
const elevSeen = store.get('ds.elev', {}), elevBusy = new Map();
const elevKey = s => s.lat.toFixed(4) + ',' + s.lon.toFixed(4);
const elevText = s => { const m = elevSeen[elevKey(s)]; return m == null ? '' : `${Math.round(m)} m (${Math.round(m * 3.281)} ft)`; };
function loadElev(s) {
  const k = elevKey(s);
  if (elevSeen[k] != null) return Promise.resolve(false);
  if (!elevBusy.has(k)) elevBusy.set(k, fetch(`https://api.open-meteo.com/v1/elevation?latitude=${s.lat.toFixed(4)}&longitude=${s.lon.toFixed(4)}`, { signal: AbortSignal.timeout(10000) })
    .then(r => r.ok ? r.json() : null).then(j => { const m = j?.elevation?.[0]; if (typeof m !== 'number') return false;
      elevSeen[k] = m; const keys = Object.keys(elevSeen); if (keys.length > 800) for (const old of keys.slice(0, 200)) delete elevSeen[old]; store.set('ds.elev', elevSeen); return true; })
    .catch(() => false).finally(() => elevBusy.delete(k)));
  return elevBusy.get(k);
}
// Waypoints as a GPX 1.1 file, which Garmin units and most navigation apps import. Names are cut to 30 characters in <name> for older units; the full name is in <desc>.
const xmlEsc = t => String(t ?? '').replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
function saveGpx(sites, title) {
  const wpts = sites.map(s => `  <wpt lat="${s.lat.toFixed(6)}" lon="${s.lon.toFixed(6)}">
    <name>${xmlEsc(s.name.slice(0, 30))}</name>
    <desc>${xmlEsc([s.name, s.type, siteBortle(s) ? 'Bortle ' + siteBortle(s) : '', s.parking || ''].filter(Boolean).join('. '))}</desc>
    <sym>Scenic Area</sym>
  </wpt>`).join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Dark Sites" xmlns="http://www.topografix.com/GPX/1/1">\n  <metadata><name>${xmlEsc(title)}</name></metadata>\n${wpts}\n</gpx>\n`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
  a.download = (title.replace(/[^\w -]+/g, '').trim().replace(/\s+/g, '-').slice(0, 50) || 'dark-site') + '.gpx';
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
// Night, dusk and dawn photos near a site, from Wikimedia Commons (free to reuse, no key needed). Searched within 5 km, then 20 km if that finds few.
const nightCache = new Map();
const NIGHT_WORDS = '(night OR dusk OR dawn OR twilight OR sunset OR sunrise OR starry OR "milky way" OR "star trails" OR aurora OR moonlight OR moonrise)';
const NIGHT_OK = /\b(night|dusk|dawn|twilight|sunset|sunrise|starry|milky way|star trails?|aurora|northern lights|moonlight|moonrise|nightfall|after dark)\b/i;
const NIGHT_BAD = /bonfire|firework|night ?club|sunrising|sunset (road|close|avenue|drive|inn|house|cottage|view)|dawn (close|road)|christmas lights|illuminations/i;
async function nightSearch(s, km) {
  const p = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'search', gsrnamespace: '6', gsrlimit: '40',
    gsrsearch: `filetype:bitmap nearcoord:${km}km,${s.lat.toFixed(4)},${s.lon.toFixed(4)} ${NIGHT_WORDS}`, prop: 'imageinfo', iiprop: 'url|size', iiurlwidth: '320' });
  const j = await fetch('https://commons.wikimedia.org/w/api.php?' + p, { signal: AbortSignal.timeout(15000) }).then(r => r.json());
  return Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map(x => { const i = x.imageinfo?.[0] || {};
    return { title: x.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/ - geograph\.org\.uk - \d+$/, '').replace(/_/g, ' '), thumb: i.thumburl, page: i.descriptionurl, wide: (i.width || 0) >= (i.height || 1) }; })
    .filter(x => x.thumb && /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(x.thumb) && /^https:\/\/commons\.wikimedia\.org\//.test(x.page || '') && NIGHT_OK.test(x.title) && !NIGHT_BAD.test(x.title));
}
async function nightPhotos(s) {
  const box = $('dNight'); if (!box) return;
  const draw = r => {
    const el = $('dNight'); if (!el || detailSite() !== s) return;
    el.textContent = '';
    const h = document.createElement('h3'); h.textContent = 'Night, dusk and dawn photos nearby'; el.append(h);
    if (r.photos.length) {
      const row = document.createElement('div'); row.className = 'nrow';
      for (const x of r.photos) { const a = document.createElement('a'); a.href = x.page; a.target = '_blank'; a.rel = 'noopener'; a.title = x.title;
        const im = document.createElement('img'); im.src = x.thumb; im.alt = x.title; im.loading = 'lazy'; const c = document.createElement('span'); c.textContent = x.title; a.append(im, c); row.append(a); }
      el.append(row);
    }
    const n = document.createElement('p'); n.className = 'note';
    n.textContent = r.failed ? 'Could not load photos just now. ' : r.photos.length ? `Within about ${r.km} km, from Wikimedia Commons. Tap a photo for its credit and licence. ` : 'No night or twilight photos found within 20 km on Wikimedia Commons. ';
    const f = document.createElement('a'); f.href = 'https://www.flickr.com/search/?text=' + encodeURIComponent(s.name.replace(/ \(.*\)$/, '') + ' night sky'); f.target = '_blank'; f.rel = 'noopener'; f.textContent = 'Search Flickr for night shots of this place';
    n.append(f); el.append(n);
  };
  if (nightCache.has(s.id)) return draw(nightCache.get(s.id));
  box.innerHTML = '<p class="note">Looking for night photos nearby…</p>';
  let r;
  try { let km = 5, ph = await nightSearch(s, 5); if (ph.length < 4) { km = 20; ph = await nightSearch(s, 20); }
    const rank = x => (/night|starry|milky way|star trail|aurora|northern lights|moonlight|after dark/i.test(x.title) ? 4 : /dusk|dawn|twilight|nightfall|moonrise/i.test(x.title) ? 2 : 0) + x.wide; // true night shots first, then twilight, then sunsets
    ph.sort((a, b) => rank(b) - rank(a)); r = { km, photos: ph.slice(0, 8) }; nightCache.set(s.id, r);
  } catch { r = { photos: [], failed: true }; }
  draw(r);
}
function showDetail(s) {
  const sc = scores[s.id] || {};
  $('dName').textContent = s.name;
  const hz = s.horizon || {};
  const fcAge = sc.fc ? Math.round((Date.now() - sc.fc.at) / 6e4) : null;
  const best = sc.bestAt ? `Best from about ${hhmm(new Date(sc.bestAt.t))}.` : '';
  const split = sc.bestAt?.models && sc.bestAt.cmax - sc.bestAt.cmin >= 50 ? ' The forecast models disagree about the cloud then, so check again nearer the time.' : '';
  const verdict = sc.score == null ? 'No forecast yet.' : sc.score >= 65 ? `Worth going tonight. ${best}${split}` : sc.score >= 35 ? `Patchy tonight. ${best}${split}` : 'Poor tonight.';
  const dewHour = sc.hours?.find(h => h.temp - h.dew < 2);
  $('dBody').innerHTML = `
    <div class="links top">
      <button type="button" class="favbig" data-fav="${esc(s.id)}" aria-pressed="${isFav(s.id)}">${isFav(s.id) ? '★ Favourite' : '☆ Add to favourites'}</button>
      <a class="primary" href="https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lon}" target="_blank" rel="noopener">Directions</a>
      <a href="https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lon}" target="_blank" rel="noopener" title="Open this spot in Google Maps, where you can save it, switch to satellite or start Street View">Google Maps</a>
      <a href="https://maps.apple.com/?daddr=${s.lat},${s.lon}" target="_blank" rel="noopener">Apple Maps</a>
      ${webLink(s, '')}
      <a href="https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${s.lat},${s.lon}" target="_blank" rel="noopener" title="Open Google Street View here to see the landscape">Street View</a>
      ${geographHere(s) ? `<a href="https://www.geograph.org.uk/near/${s.lat},${s.lon}" target="_blank" rel="noopener" title="Photos taken on the ground near here, from Geograph">Photos nearby</a>` : ''}
      <a href="https://www.google.com/maps/search/campsites/@${s.lat},${s.lon},12z" target="_blank" rel="noopener">Campsites nearby</a>
      <a href="${staysUrl(s)}" target="_blank" rel="noopener">Airbnb stays nearby</a>
    </div>
    <div id="dNight" class="night"></div>
    <p class="verdict"><b style="color:${colour(sc.score)}">${sc.score ?? '–'}</b> ${esc(verdict)}</p>
    ${grid(sc.hours || [])}
    <p class="note">${sc.win ? `Dark ${hhmm(sc.win.from)} to ${hhmm(sc.win.to)}.` : ''} ${dewHour ? `Dew likely from about ${new Date(dewHour.t).getHours()}:00, bring a heater band.` : ''} ${fcAge != null ? `Forecast ${fcAge} min old${sc.fc.stale ? ' (offline)' : ''}.` : ''}</p>
    <dl>
      <dt>Status</dt><dd>${esc(STATUS[s.status] || 'Candidate')}</dd>
      ${s.owner ? `<dt>Owner</dt><dd>${esc(s.owner)}</dd>` : ''}${s.type ? `<dt>Type</dt><dd>${esc(s.type)}</dd>` : ''}
      <dt>Darkness</dt><dd>${siteBortle(s) ? 'Bortle ' + esc(siteBortle(s)) : 'Bortle not known'}${siteSqm(s) ? ' · SQM ' + esc(siteSqm(s)) : ''}${!s.bortle && skyAt(s.lat, s.lon) ? ' (estimate from the 2025 light pollution atlas)' : ''}</dd>
      <dt>Night access</dt><dd>${esc(ACCESS[s.access] || 'Unknown')}${s.accessNote ? '. ' + esc(s.accessNote) : ''}</dd>
      <dt>Clear horizon</dt><dd>${DIRS.filter(d => hz[d] === 'clear').join(', ') || 'Not recorded'}</dd>
      ${s.parking ? `<dt>Parking</dt><dd>${esc(s.parking)}</dd>` : ''}
      ${s.facilities ? `<dt>Facilities</dt><dd>${esc(s.facilities)}</dd>` : ''}
      ${s.safety ? `<dt>Safety</dt><dd>${esc(s.safety)}</dd>` : ''}
      ${wildRule(s) ? `<dt>Wild camping</dt><dd>${wildRule(s)}</dd>` : ''}
      ${s.notes ? `<dt>Notes</dt><dd>${esc(s.notes)}</dd>` : ''}
      <dt>Location</dt><dd>${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}${s.postcode ? ' · ' + esc(s.postcode) : ''}</dd>
      ${elevText(s) ? `<dt>Elevation</dt><dd>${elevText(s)} above sea level</dd>` : ''}
      <dt>Drive</dt><dd>About ${fmtDrive(driveMins(s))} from ${centre ? 'the search point' : 'home'}${s.driveMin && !centre && !store.get('ds.homeMoved', false) ? '' : ' (estimate)'}</dd>
    </dl>
    <div class="links">
      <a href="https://clearoutside.com/forecast/${s.lat.toFixed(2)}/${s.lon.toFixed(2)}" target="_blank" rel="noopener">Clear Outside</a>
      <a href="https://www.lightpollutionmap.info/#zoom=12&lat=${s.lat}&lon=${s.lon}" target="_blank" rel="noopener">Light pollution map</a>
      ${s.source === 'Airfields' && !s.url ? `<a href="https://www.google.com/search?q=${encodeURIComponent(s.name)}" target="_blank" rel="noopener" title="No website on record for this one, so this searches the web for its name">Search for website</a>` : ''}
      ${s.wiki && /^https:\/\//.test(s.wiki) ? `<a href="${esc(s.wiki)}" target="_blank" rel="noopener">Wikipedia</a>` : ''}
      <button type="button" id="dEdit">Edit</button>
      <button type="button" id="dGpx" title="A GPX waypoint file for a Garmin or other sat nav, or apps such as OsmAnd and Gaia GPS">Save as waypoint (GPX)</button>
      <button type="button" id="dCoords">Copy coordinates</button>
      <button type="button" id="dCopy">Copy link to this page</button>
    </div>`;
  nightPhotos(s);
  if (!elevText(s)) loadElev(s).then(got => got && detailSite() === s && showDetail(s));
  $('dEdit').addEventListener('click', () => openEditor(s));
  $('dGpx').addEventListener('click', () => saveGpx([s], s.name));
  $('dCoords').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(`${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}`); $('dCoords').textContent = 'Coordinates copied'; } catch { $('dCoords').textContent = 'Copy failed'; }
  });
  $('dCopy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); $('dCopy').textContent = 'Link copied'; } catch { $('dCopy').textContent = 'Copy failed'; }
  });
}

// Clear Outside style grid: one column per hour through the dark window, one row per measure.
function grid(hours) {
  if (!hours.length) return '';
  const cell = (v, bad, good, txt) => {
    const c = v == null ? 'var(--line)' : (good < bad ? (v <= good ? 'var(--good)' : v >= bad ? 'var(--bad)' : 'var(--ok)')
                                                     : (v >= good ? 'var(--good)' : v <= bad ? 'var(--bad)' : 'var(--ok)'));
    return `<td style="--c:${c}">${txt ?? (v == null ? '' : Math.round(v))}</td>`;
  };
  const rows = [
    ['Score', h => cell(h.score, 35, 65)],
    ['Total cloud %', h => cell(h.cloud, 70, 30)],
    ...(hours.some(h => h.models) ? [['Clearest model %', h => cell(h.cmin, 70, 30)], ['Cloudiest model %', h => cell(h.cmax, 70, 30)]] : []),
    ['Low cloud %', h => cell(h.low, 70, 30)],
    ['Mid cloud %', h => cell(h.mid, 70, 30)],
    ['High cloud %', h => cell(h.high, 70, 30)],
    ['Moon', h => cell(h.moon.up ? 100 : 0, 60, 10, h.moon.up ? Math.round(h.moon.illum * 100) + '%' : '·')],
    ['Rain chance %', h => cell(h.rain, 50, 15)],
    ['Wind mph', h => cell(h.wind, 20, 12)],
    ['Temp °C', h => `<td>${Math.round(h.temp)}</td>`],
    ['Dew gap °C', h => cell(h.temp - h.dew, 1, 3, Math.round(h.temp - h.dew))],
    ['Humidity %', h => cell(h.rh, 95, 85)],
  ];
  return `<div class="scroll grid"><table><thead><tr><th></th>${hours.map(h => `<th>${String(new Date(h.t).getHours()).padStart(2, '0')}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(([name, f]) => `<tr><th scope="row">${name}</th>${hours.map(f).join('')}</tr>`).join('')}</tbody></table></div>`;
}

// ---------- editing ----------
$('eHorizon').innerHTML = DIRS.map(d => `<label><input type="checkbox" id="eH${d}"> ${d}</label>`).join('');
function openEditor(s = {}, at) {
  editingId = s.id || null;
  $('eTitle').textContent = s.id ? 'Edit site' : 'Add site';
  $('eName').value = s.name || ''; $('eOwner').value = s.owner || '';
  $('eLat').value = at ? at.lat.toFixed(5) : s.lat ?? ''; $('eLon').value = at ? at.lng.toFixed(5) : s.lon ?? '';
  $('eBortle').value = s.bortle || ''; $('eSqm').value = s.sqm || ''; $('eAccess').value = s.access || 'unknown';
  for (const d of DIRS) $('eH' + d).checked = s.horizon?.[d] === 'clear';
  $('eParking').value = s.parking || ''; $('eFacilities').value = s.facilities || ''; $('eSafety').value = s.safety || '';
  $('eStatus').value = s.status || 'candidate'; $('eNotes').value = s.notes || '';
  $('eDelete').hidden = !s.id;
  $('editor').showModal();
}
$('editForm').addEventListener('submit', e => {
  e.preventDefault();
  const lat = parseFloat($('eLat').value), lon = parseFloat($('eLon').value);
  if (!isFinite(lat) || !isFinite(lon)) return;
  const prev = allSites().find(x => x.id === editingId) || {};
  const s = { ...prev, id: editingId || 'my-' + Date.now().toString(36), name: $('eName').value.trim(), owner: $('eOwner').value.trim(),
    lat, lon, bortle: +$('eBortle').value || null, sqm: parseFloat($('eSqm').value) || null, access: $('eAccess').value,
    horizon: Object.fromEntries(DIRS.map(d => [d, $('eH' + d).checked ? 'clear' : 'blocked'])),
    parking: $('eParking').value.trim(), facilities: $('eFacilities').value.trim(), safety: $('eSafety').value.trim(),
    status: $('eStatus').value, notes: $('eNotes').value.trim(), edited: new Date().toISOString() };
  local = local.filter(x => x.id !== s.id).concat(s); store.set('ds.sites', local);
  $('editor').close(); refreshScores();
});
$('dBack').addEventListener('click', closeDetail);
addEventListener('hashchange', route);
$('eCancel').addEventListener('click', () => $('editor').close());
$('eDelete').addEventListener('click', () => {
  local = local.filter(x => x.id !== editingId).concat({ id: editingId, deleted: true }); store.set('ds.sites', local);
  $('editor').close(); refreshScores();
});

// ---------- phone layout ----------
// On a narrow screen the map, the list and the filters each get the whole screen; the bar at the bottom switches between them.
const phone = matchMedia('(max-width:800px)');
function setTab(t) {
  document.body.classList.remove('tab-map', 'tab-list', 'tab-filters');
  document.body.classList.add('tab-' + t);
  for (const b of $('tabs').children) b.setAttribute('aria-pressed', b.dataset.tab === t);
  if (t === 'map') setTimeout(() => map?.invalidateSize(), 0);
}
$('tabs').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) setTab(b.dataset.tab); });
// The search box sits under the header on a phone, so it is there for both the map and the list.
function placeSearch() {
  const w = document.querySelector('.search-wrap');
  if (phone.matches) {
    let bar = $('mobileSearch');
    if (!bar) { bar = document.createElement('div'); bar.id = 'mobileSearch'; document.querySelector('header').after(bar); }
    bar.append(w);
  } else { document.querySelector('.filters').prepend(w); $('mobileSearch')?.remove(); }
  map?.invalidateSize();
}
phone.addEventListener('change', placeSearch);
setTab('map'); placeSearch();

// ---------- controls ----------
function setMode(m) {
  adding = m; $('mapHint').hidden = !m; if (m) setTab('map');
  $('mapHint').textContent = m === 'home' ? 'Tap the map where home is.' : "Tap the map where the site's car park is.";
}
$('btnAdd').addEventListener('click', () => setMode(adding === 'site' ? false : 'site'));
function setHomeAt(lat, lon) {
  home = { lat, lon }; store.set('ds.home', home); store.set('ds.homeMoved', true);
  placeHome(); headerLine(); setCentre(null); map.setView([lat, lon], Math.max(map.getZoom(), 10));
}
// Opening box: on a first visit (and from "Set home") ask where to start, so the map opens on the visitor's own area. The answer stays on this device.
function openWelcome(first) {
  $('wTitle').textContent = first ? 'Where do you observe from?' : 'Set your home point';
  $('wSkip').textContent = first ? 'Just browse for now' : 'Cancel';
  $('wMsg').textContent = ''; $('wPlace').value = '';
  $('welcome').showModal();
}
const closeWelcome = () => { store.set('ds.welcomed', true); $('welcome').close(); };
$('btnHome').addEventListener('click', () => adding === 'home' ? setMode(false) : openWelcome(false));
$('wSkip').addEventListener('click', closeWelcome);
$('welcome').addEventListener('close', () => store.set('ds.welcomed', true));
$('wMap').addEventListener('click', () => { closeWelcome(); setMode('home'); });
$('wLocate').addEventListener('click', () => {
  if (!navigator.geolocation) { $('wMsg').textContent = "This browser can't share its location. Type a town or postcode instead."; return; }
  $('wMsg').textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition(pos => { closeWelcome(); setHomeAt(+pos.coords.latitude.toFixed(3), +pos.coords.longitude.toFixed(3)); },
    () => { $('wMsg').textContent = "Couldn't get your location. Type a town or postcode, or pick on the map."; }, { timeout: 12000, maximumAge: 6e5 });
});
$('wForm').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('wPlace').value.trim(); if (q.length < 2) return;
  $('wMsg').textContent = 'Looking…';
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null), api = 'https://api.postcodes.io', m = q.match(PC);
  let hit = null;
  if (m) { const j = await get(m[2] ? `${api}/postcodes/${encodeURIComponent(m[1] + m[2])}` : `${api}/outcodes/${encodeURIComponent(m[1])}`); if (j?.result?.latitude != null) hit = { lat: j.result.latitude, lon: j.result.longitude }; }
  if (!hit) { const j = await get(`${api}/places?q=${encodeURIComponent(q)}&limit=10`); const t = (j?.result || []).find(x => /City|Town|Village|Hamlet|Suburban|Settlement/i.test(x.local_type || '') && x.name_1.toLowerCase() === q.toLowerCase()) ; if (t) hit = { lat: t.latitude, lon: t.longitude }; }
  if (!hit) { const j = await get(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&countrycodes=gb,ie,fr,es&format=jsonv2&limit=5`); const t = (j || []).sort((a, b) => b.importance - a.importance)[0]; if (t) hit = { lat: +t.lat, lon: +t.lon }; }
  if (!hit) { $('wMsg').textContent = `Couldn't find "${q}". Check the spelling or try a nearby town.`; return; }
  closeWelcome(); setHomeAt(+hit.lat.toFixed(3), +hit.lon.toFixed(3));
});
$('btnRed').addEventListener('click', () => {
  const on = document.body.classList.toggle('red');
  $('btnRed').setAttribute('aria-pressed', on); store.set('ds.red', on);
});
['fStatus', 'fDrive', 'fNight', 'fType', 'fBortle'].forEach(id => $(id).addEventListener('change', () => { store.set('ds.f.' + id, id === 'fNight' ? $(id).checked : $(id).value); render(); refreshSoon(); if (id === 'fDrive' || id === 'fType') loadOsm(); }));
// Search: a site name filters the list; a postcode (full or first half) or, on Enter, a town moves the search point there.
const PC = /^\s*([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})?\s*$/i;
let pcTimer, nomTimer;
$('fSearch').addEventListener('input', () => {
  render(); refreshSoon();
  clearTimeout(pcTimer); clearTimeout(nomTimer);
  const v = $('fSearch').value, m = v.match(PC);
  if (m && m[2]) { showPlaces([]); pcTimer = setTimeout(() => findPlace(v), 400); } // a full postcode: go there straight away
  else if (m) showPlaces([{ label: `Go to ${m[1].toUpperCase()} (postcode area)`, q: v }]);
  else { pcTimer = setTimeout(() => suggestPlaces(v, false), 250); nomTimer = setTimeout(() => suggestPlaces(v, true), 900); }
});
$('fSearch').addEventListener('keydown', async e => {
  if (e.key !== 'Enter') return;
  e.preventDefault(); clearTimeout(pcTimer); clearTimeout(nomTimer);
  const v = $('fSearch').value;
  if (PC.test(v)) return findPlace(v);
  if (!$('placeList').querySelector('button')) await suggestPlaces(v, true);
  const first = $('placeList').querySelector('button');
  if (first) first.click(); else { $('centreBar').hidden = false; $('centreText').textContent = `Couldn't find "${v.trim()}".`; }
});
// Place suggestions: towns and villages from postcodes.io while typing, then named places (estates, hills, attractions) from OpenStreetMap's Nominatim after a pause.
let placeSeq = 0;
const nomCache = new Map();
async function suggestPlaces(v, withNom) {
  const q = v.trim(), seq = ++placeSeq;
  if (q.length < 3) return showPlaces([]);
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  const keep = /City|Town|Village|Hamlet|Suburban|Settlement/i, out = [];
  const add = (name, where, lat, lon) => { if (lat == null || out.some(o => Math.abs(o.hit.lat - lat) < 0.06 && Math.abs(o.hit.lon - lon) < 0.09)) return;
    out.push({ label: `Go to ${name}${where ? ', ' + where : ''}`, hit: { lat, lon, label: name } }); };
  const pc = await get(`https://api.postcodes.io/places?q=${encodeURIComponent(q)}&limit=10`);
  for (const p of pc?.result || []) if (keep.test(p.local_type || '')) add(p.name_1, p.county_unitary || p.region, p.latitude, p.longitude);
  if (withNom) {
    let nom = nomCache.get(q.toLowerCase());
    if (!nom) { nom = await get(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&countrycodes=gb,ie,fr,es&format=jsonv2&limit=40`) || []; nomCache.set(q.toLowerCase(), nom); }
    nom.filter(p => !/^(highway|building|place:house)$/.test(p.category) && +p.importance > 0.05).sort((a, b) => b.importance - a.importance)
      .forEach(p => { const parts = p.display_name.split(', '); add(parts[0], parts.slice(1).filter(x => !/^\d|England|Scotland|Wales|United Kingdom|Northern Ireland/.test(x) && !PC.test(x)).slice(-2).join(', '), +p.lat, +p.lon); });
  }
  if (seq !== placeSeq) return; // a newer keystroke has taken over
  showPlaces(out.slice(0, 5));
}
function showPlaces(items) {
  const ul = $('placeList'); ul.innerHTML = ''; ul.hidden = !items.length;
  for (const it of items) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = it.label;
    b.addEventListener('click', () => { showPlaces([]); if (it.hit) goPlace(it.hit); else findPlace(it.q); });
    const li = document.createElement('li'); li.append(b); ul.append(li);
  }
}
function goPlace(hit) {
  $('fSearch').value = ''; render(); // the box is free again for site names
  setTab('map');
  map.setView([hit.lat, hit.lon], Math.max(map.getZoom(), 10));
  setCentre({ lat: hit.lat, lng: hit.lon }, hit.label);
}
async function findPlace(text) {
  const q = text.trim(); if (!q || !map) return;
  const m = q.match(PC), api = 'https://api.postcodes.io';
  const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
  let hit = null;
  if (m && m[2]) { const j = await get(`${api}/postcodes/${encodeURIComponent(m[1] + m[2])}`); if (j?.result) hit = { lat: j.result.latitude, lon: j.result.longitude, label: j.result.postcode }; }
  else if (m) { const j = await get(`${api}/outcodes/${encodeURIComponent(m[1])}`); if (j?.result) hit = { lat: j.result.latitude, lon: j.result.longitude, label: j.result.outcode }; }
  if (!hit || hit.lat == null) { $('centreBar').hidden = false; $('centreText').textContent = `Couldn't find "${q}".`; return; }
  goPlace(hit);
}
// Search point: tap the map to measure drive times and load parks from there instead of home; "Back to home" clears it.
let centre = null, centreMarker = null;
const origin = () => centre || home;
function setCentre(ll, label) {
  centre = ll ? { lat: ll.lat, lon: ll.lng ?? ll.lon } : null;
  if (centreMarker) { centreMarker.remove(); centreMarker = null; }
  if (centre) centreMarker = L.marker([centre.lat, centre.lon], { icon: L.divIcon({ className: '', html: '<div class="centre-pin"></div>', iconSize: [26, 26] }), title: 'Search point', interactive: false }).addTo(map);
  $('centreBar').hidden = !centre; $('tapHint').hidden = !!centre;
  headerLine();
  $('centreText').textContent = centre ? `Drive times are from ${label || 'the point you tapped'}.` : '';
  if (!centre) map.panTo([home.lat, home.lon]);
  render(); refreshSoon(); loadOsm();
}
$('btnBackHome').addEventListener('click', () => setCentre(null));
$('list').addEventListener('click', e => { if (e.target.id === 'listMore') { listMax += LIST_STEP; render(); } });
$('pick').addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) zoomTo(b.dataset.pick); });
// Tapping a site in the list zooms the map to it and opens its popup (the popup links to the details page).
$('list').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) zoomTo(b.dataset.id); });
function zoomTo(id) {
  const s = allSites().find(x => x.id === id);
  if (!s || !map) return openDetail(id);
  setTab('map'); map.invalidateSize();
  const r = $('map').getBoundingClientRect();
  if (r.bottom < 0 || r.top > innerHeight) $('map').scrollIntoView({ behavior: 'smooth', block: 'start' });
  map.setView([s.lat, s.lon], Math.max(map.getZoom(), 13));
  setTimeout(() => markers[id]?.openPopup(), 600); // after the zoom and the list refresh
}
$('btnExport').addEventListener('click', async () => {
  const txt = JSON.stringify({ version: 1, updated: new Date().toLocaleDateString('en-CA'), sites: allSites().filter(x => !x.source) }, null, 2);
  try { await navigator.clipboard.writeText(txt); $('btnExport').textContent = 'Copied'; }
  catch { $('btnExport').textContent = 'Copy failed'; }
  setTimeout(() => $('btnExport').textContent = 'Copy my sites as JSON', 2000);
});
$('btnGpxFavs').addEventListener('click', () => { const f = allSites().filter(x => isFav(x.id)); if (f.length) saveGpx(f, 'Dark Sites favourites'); else $('btnGpxFavs').textContent = 'No favourites yet'; });

// ---------- start ----------
function placeHome() {
  const icon = L.divIcon({ className: '', html: '<div class="home-pin" title="Home"></div>', iconSize: [16, 16] });
  if (homeMarker) homeMarker.setLatLng([home.lat, home.lon]); else homeMarker = L.marker([home.lat, home.lon], { icon, title: 'Home', interactive: false }).addTo(map);
}
// ---------- light pollution overlay: the darkness grids drawn over the map in the Bortle colours of the key ----------
const SKY_RGB = [[17, 17, 17], [90, 90, 90], [47, 111, 214], [46, 158, 74], [232, 213, 42], [240, 138, 36], [217, 48, 44], [243, 166, 198], [255, 255, 255]];
const mercY = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
function skyImage({ g, v }, skip) {
  // The grid has even steps of latitude, the map is Mercator, so resample the rows or the picture drifts north-south.
  const north = g.lat0 + g.rows * g.step, yN = mercY(north), yS = mercY(g.lat0);
  const h = Math.round(g.rows * (yN - yS) / ((north - g.lat0) * Math.PI / 180)), c = document.createElement('canvas');
  c.width = g.cols; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(g.cols, h), d = im.data;
  for (let r = 0; r < h; r++) {
    const lat = (2 * Math.atan(Math.exp(yN - (r + 0.5) * (yN - yS) / h)) - Math.PI / 2) * 180 / Math.PI;
    const gr = Math.min(g.rows - 1, Math.max(0, Math.floor((north - lat) / g.step)));
    for (let col = 0; col < g.cols; col++) {
      const o = (r * g.cols + col) * 4;
      if (skip && skip(lat, g.lon0 + (col + 0.5) * g.step)) continue; // the finer UK grid covers this part
      const rgb = SKY_RGB[bortleOf(16 + v[gr * g.cols + col] / 10) - 1];
      d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255;
    }
  }
  x.putImageData(im, 0, 0);
  return L.imageOverlay(c.toDataURL('image/png'), [[g.lat0, g.lon0], [north, g.lon0 + g.cols * g.step]], { opacity: 0.5, className: 'skyimg', interactive: false });
}
function fillSkyLayer(group) {
  const uk = skyGrids.find(k => k.g === window.UK_SKY)?.g;
  const inUk = uk && ((lat, lon) => lat >= uk.lat0 && lat < uk.lat0 + uk.rows * uk.step && lon >= uk.lon0 && lon < uk.lon0 + uk.cols * uk.step);
  for (const k of skyGrids) if (!k.drawn) { k.drawn = true; try { group.addLayer(skyImage(k, k.g === uk ? null : inUk)); } catch { k.drawn = false; } }
}
// ---------- install and offline use ----------
// "Install app" puts Dark Sites on the home screen or desktop. "Save for offline" downloads every data file now, so the
// whole site list, darkness map and night times work with no signal. Nothing is downloaded until asked.
const OFFLINE_CACHE = 'dark-sites-offline'; // kept across updates by sw.js
const OFF_UK = ['./', 'index.html', 'style.css', 'app.js', 'skygrid.js', 'skygrid-eu.js', 'sites.json', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'data/campsites-uk.json', 'data/heritage-uk.json', 'data/stays-uk.json', 'data/reservoirs-uk.json', 'data/hotels-uk.json', 'data/countryparks-uk.json', 'data/airfields-uk.json'];
const OFF_EU = ['data/eu/ie.json', 'data/eu/fr.json', 'data/eu/es.json'];
async function saveOffline(eu, onStep = () => {}) {
  const files = eu ? [...OFF_UK, ...OFF_EU] : OFF_UK, c = await caches.open(OFFLINE_CACHE);
  let n = 0;
  for (const f of files) {
    const r = await fetch(f, { cache: 'no-cache' });
    if (!r.ok) throw new Error(f);
    await c.put(new URL(f, location.href).href, r);
    onStep(++n, files.length);
  }
  if (!eu) for (const f of OFF_EU) await c.delete(new URL(f, location.href).href);
  store.set('ds.offline', { build: BUILD, eu: !!eu, at: Date.now() });
  try { await navigator.storage?.persist?.(); } catch { /* the browser decides */ }
}
function setupAppBar() {
  const bar = $('appBar');
  if (!bar || location.protocol !== 'https:' || !('serviceWorker' in navigator) || !('caches' in window)) return;
  bar.hidden = false;
  const note = $('offNote'), btn = $('btnOffline'), eu = $('offEu'), rm = $('btnOffRemove'), inst = $('btnInstall');
  const show = msg => {
    const m = store.get('ds.offline', null);
    btn.textContent = m ? 'Update the saved copy' : 'Save for offline (about 3 MB)';
    rm.hidden = !m; if (m) eu.checked = m.eu;
    note.textContent = msg || (m ? `Saved on this device${m.eu ? ', with Ireland, France and Spain' : ''}. Sites, darkness and night times work with no signal. Weather, map tiles you have not viewed, and photos still need a connection.`
      : 'Saves every site on this device, so the app opens with no signal. Weather, new map tiles and photos still need a connection.');
  };
  show();
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    store.set('ds.offlineOff', false);
    try { await saveOffline(eu.checked, (n, all) => { note.textContent = `Saving ${n} of ${all} files. Keep this page open.`; }); show(); }
    catch { show('Could not save everything. Check the connection and try again.'); }
    btn.disabled = false;
  });
  rm.addEventListener('click', async () => { await caches.delete(OFFLINE_CACHE); store.set('ds.offline', null); store.set('ds.offlineOff', true); // removed on purpose: don't save again unasked
    show('Saved copy removed.'); });
  // Keep a saved copy in step with the app: refresh it quietly after an update.
  const m = store.get('ds.offline', null);
  if (m && m.build !== BUILD && navigator.onLine) setTimeout(() => saveOffline(m.eu).then(() => show()).catch(() => {}), 15000);
  // Install: Chrome, Edge and Android offer a prompt; iPhone and iPad need the Share menu.
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  // An installed app is expected to open with no signal, so save the UK copy without being asked (about 3 MB, once).
  const autoSave = () => { if (!store.get('ds.offline', null) && !store.get('ds.offlineOff', false) && navigator.onLine) saveOffline(false).then(() => show()).catch(() => {}); };
  if (standalone) setTimeout(autoSave, 8000);
  window.addEventListener('appinstalled', () => setTimeout(autoSave, 3000));
  let ask = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; inst.hidden = false; });
  window.addEventListener('appinstalled', () => { inst.hidden = true; $('iosNote').hidden = true; });
  inst.addEventListener('click', async () => { if (!ask) return; ask.prompt(); await ask.userChoice.catch(() => {}); ask = null; inst.hidden = true; });
  if (!standalone && /iphone|ipad|ipod/i.test(navigator.userAgent)) $('iosNote').hidden = false;
}
async function start() {
  if (store.get('ds.red', false)) { document.body.classList.add('red'); $('btnRed').setAttribute('aria-pressed', 'true'); }
  for (const id of ['fStatus', 'fDrive', 'fType', 'fBortle']) { const v = store.get('ds.f.' + id, null); if (v !== null) $(id).value = v; }
  // Martin's rule is Bortle 6 or darker; an early version saved "5" by default, so move that on once.
  if (!store.get('ds.bortle6', false)) { if ($('fBortle').value === '5') { $('fBortle').value = '6'; store.set('ds.f.fBortle', '6'); } store.set('ds.bortle6', true); }
  if (!store.get('ds.viewMode', false)) { $('fDrive').value = 'map'; store.set('ds.f.fDrive', 'map'); store.set('ds.viewMode', true); } // follow the map by default
  $('fNight').checked = store.get('ds.f.fNight', true);
  map = L.map('map', { zoomControl: true }).setView([home.lat, home.lon], 10);
  // Esri basemaps work from a page opened straight from disk (OSM and CARTO refuse requests with no referrer).
  const esri = (svc, extra = {}) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${svc}/MapServer/tile/{z}/{y}/{x}`,
    { maxZoom: 16, attribution: 'Tiles © Esri, HERE, Garmin, © OpenStreetMap contributors', ...extra });
  const dark = L.layerGroup([esri('Canvas/World_Dark_Gray_Base'), esri('Canvas/World_Dark_Gray_Reference', { pane: 'overlayPane' })]).addTo(map);
  const bases = { Dark: dark, Streets: esri('World_Street_Map', { maxZoom: 18 }), Satellite: esri('World_Imagery', { maxZoom: 18 }) };
  // Paths: the standard OpenStreetMap map, which draws footpaths and bridleways (zoom in). Web only, as OSM needs a referrer.
  if (location.protocol !== 'file:') bases.Paths = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' });
  // Light pollution: built from the darkness grids the first time it is switched on, and remembered.
  const skyLayer = L.layerGroup();
  skyLayer.on('add', () => { fillSkyLayer(skyLayer); store.set('ds.skyOverlay', true); $('skyNote')?.removeAttribute('hidden'); });
  skyLayer.on('remove', () => { store.set('ds.skyOverlay', false); $('skyNote')?.setAttribute('hidden', ''); });
  window.addEventListener('ds-sky', () => map.hasLayer(skyLayer) && fillSkyLayer(skyLayer)); // a grid that arrives after it was switched on
  L.control.layers(bases, { 'Light pollution': skyLayer }).addTo(map);
  if (store.get('ds.skyOverlay', false)) skyLayer.addTo(map);
  map.on('moveend', () => { render(); if ($('fDrive').value === 'map') refreshSoon(); loadOsm(); loadCountriesInView(); });
  map.on('click', e => {
    if (adding === 'site') { setMode(false); openEditor({}, e.latlng); }
    else if (adding === 'home') { setMode(false); home = { lat: e.latlng.lat, lon: e.latlng.lng }; store.set('ds.home', home); store.set('ds.homeMoved', true); placeHome(); headerLine(); setCentre(null); }
    else { map.panTo(e.latlng); setCentre(e.latlng); } // tap a place: search around it
  });
  placeHome(); headerLine();
  try { curated = window.EMBEDDED_SITES || (await (await fetch('sites.json', { cache: 'no-cache' })).json()).sites || []; } catch { curated = []; }
  await loadSky();
  render();
  route();
  refreshScores();
  loadDsd().then(() => { render(); route(); refreshScores(); });
  loadNnr().then(() => { render(); route(); refreshScores(); });
  loadOsm();
  loadCamps().then(() => { render(); route(); refreshSoon(); });
  loadCountriesInView();
  if (location.protocol !== 'file:' && !store.get('ds.welcomed', false) && !store.get('ds.homeMoved', false) && !/^#site-/.test(location.hash)) openWelcome(true);
  loadWild().then(() => { render(); route(); refreshSoon(); });
  loadNt().then(() => { render(); route(); refreshSoon(); });
  loadHeritage().then(() => { render(); route(); refreshSoon(); });
  loadStays().then(() => { render(); route(); refreshSoon(); });
  loadHotels().then(() => { render(); route(); refreshSoon(); });
  loadResv().then(() => { render(); route(); refreshSoon(); });
  loadAirf().then(() => { render(); route(); refreshSoon(); });
  loadCparks().then(() => { render(); route(); refreshSoon(); });
  setInterval(() => { headerLine(); refreshScores(); }, 30 * 6e4);
  try { setupAppBar(); } catch { /* the app works without it */ }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // When a new version installs, reload once so the page runs it without a manual refresh.
    const had = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !window.__reloading) { window.__reloading = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(() => {});
  }
  $('build').textContent = 'Version ' + BUILD + (location.protocol === 'file:' ? ' (PC copy)' : '');
}
start();
}

// ---------- visitor stats ----------
// Cloudflare Web Analytics (no cookies), only on the public site, never on the PC copy.
if (location.hostname === 'www.darksites.co.uk') {
  const cf = document.createElement('script');
  cf.type = 'module'; cf.src = 'https://static.cloudflareinsights.com/beacon.min.js';
  cf.dataset.cfBeacon = JSON.stringify({ token: '430b7cea71a14f7983180b3d1e43dc6f' });
  document.head.append(cf);
}
