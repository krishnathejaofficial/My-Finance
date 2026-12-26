/* =====================================================================
 * FinTrack: business cards, my business card, saved places (admin only).
 * - Business cards: scan a card photo (text read on the phone), location
 *   where you met (GPS + Google Maps link), saved automatically.
 * - My card: digital card, QR code, contact info, share as image or vCard.
 * - Saved places: save the current location, see all on a map, directions.
 * ===================================================================== */
(window.FT_EXT = window.FT_EXT || []).push(function (FT) {
  'use strict';
  const { S, LS, $, $$, esc, ic, icons, today, fd, fds, rel, set, api, toast, sheet, closeSheet, confirmBox,
    setTop, view, emptyState, isAdmin, waLink, downloadBlob, copyText } = FT;
  const I = () => FT.inv;
  const P = () => I().P();
  const lc = s => String(s || '').trim().toLowerCase();
  const guard = title => {
    if (!isAdmin()) { location.hash = '#/more'; return false; }
    if (!S.priv) { I().loading(title); I().ensurePriv(true); return false; }
    I().ensurePriv(); return true;
  };

  /* ---------------- shared helpers ---------------- */
  const libs = {};
  const loadJs = src => libs[src] || (libs[src] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => { delete libs[src]; rej(new Error('Could not load. Check your internet.')); }; document.head.appendChild(s);
  }));
  const loadCss = href => { if (!document.querySelector(`link[href="${href}"]`)) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); } };
  const LEAF = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';

  const ll = loc => { const m = String(loc || '').match(/^(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/); return m ? [+m[1], +m[2]] : null; };
  const mapsUrl = (loc, url, addr) => ll(loc) ? 'https://www.google.com/maps/search/?api=1&query=' + loc : url || (addr ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(addr) : '');
  const dirUrl = (loc, url, addr) => ll(loc) ? 'https://www.google.com/maps/dir/?api=1&destination=' + loc : url || (addr ? 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(addr) : '');
  // Coordinates from a pasted Google Maps link or "lat, lng" text.
  function parseLoc(t) {
    t = String(t || '').trim(); let m;
    const pats = [/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/, /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/, /[?&](?:q|query|destination|ll|daddr)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/, /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/];
    for (const re of pats) if ((m = t.match(re))) return { location: (+m[1]).toFixed(6) + ',' + (+m[2]).toFixed(6), url: /^https:\/\//.test(t) ? t : '' };
    return { location: '', url: /^https:\/\//.test(t) ? t : '' };
  }
  function getPos() {
    return new Promise((res, rej) => {
      if (!navigator.geolocation) return rej(new Error('Location is not supported on this phone.'));
      if (!window.isSecureContext) return rej(new Error('Location needs the https website.'));
      navigator.geolocation.getCurrentPosition(p => res({ location: p.coords.latitude.toFixed(6) + ',' + p.coords.longitude.toFixed(6), acc: Math.round(p.coords.accuracy) }),
        e => rej(new Error(e.code === 1 ? 'Location permission is off. Allow location for this site in Chrome settings (Site settings > Location).' : 'Could not get the location. Turn on GPS and try again.')),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 15000 });
    });
  }
  async function reverse(loc) {
    const p = ll(loc); if (!p) return null;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${p[0]}&lon=${p[1]}&zoom=18&addressdetails=1&accept-language=en`);
      const j = await r.json(); if (!j || !j.display_name) return null;
      const a = j.address || {};
      return { address: j.display_name, name: j.name || a.amenity || a.shop || a.building || a.road || a.suburb || a.village || a.town || a.city || '' };
    } catch (e) { return null; }
  }
  const dist = (a, b) => {
    const p = ll(a), q = ll(b); if (!p || !q) return null;
    const R = 6371, r = x => x * Math.PI / 180, dLa = r(q[0] - p[0]), dLo = r(q[1] - p[1]);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(r(p[0])) * Math.cos(r(q[0])) * Math.sin(dLo / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  };
  const km = d => d == null ? '' : d < 1 ? Math.round(d * 1000) + ' m' : (d < 10 ? d.toFixed(1) : Math.round(d)) + ' km';
  const fmtPhone = p => { const d = String(p || '').replace(/\D/g, ''); const t = d.length === 12 && d.indexOf('91') === 0 ? d.slice(2) : d; return t.length === 10 ? '+91 ' + t.slice(0, 5) + ' ' + t.slice(5) : String(p || ''); };
  const telOf = p => { const d = String(p || '').replace(/[^\d+]/g, ''); return d.length === 10 ? '+91' + d : d.length === 11 && d[0] === '0' ? '+91' + d.slice(1) : d; };
  const href = u => { u = String(u || '').trim(); return !u ? '' : /^https?:\/\//i.test(u) ? u : 'https://' + u; };
  const initials = t => String(t || '?').trim().split(/\s+/).filter(w => /[a-z0-9]/i.test(w)).slice(0, 2).map(w => w.replace(/[^a-z0-9]/ig, '')[0] || '').join('').toUpperCase() || '?';
  let lastPos = LS.get('lastPos', null);
  const rememberPos = p => { lastPos = Object.assign({ at: Date.now() }, p); LS.set('lastPos', lastPos); };

  // Business card colour themes [main, accent].
  const THEMES = [['#0F766E', '#14B8A6'], ['#1E3A8A', '#3B82F6'], ['#581C87', '#A855F7'], ['#831843', '#EC4899'], ['#7C2D12', '#F97316'], ['#14532D', '#22C55E'], ['#78350F', '#F59E0B'], ['#0F172A', '#475569']];
  const theme = c => THEMES.find(t => t[0] === c) || THEMES[0];

  /* ---------------- maps (Leaflet + OpenStreetMap, free) ---------------- */
  async function mapIn(el, points, o) {
    o = o || {};
    loadCss(LEAF + '.css'); await loadJs(LEAF + '.js');
    if (!el.isConnected) return null;
    const L = window.L;
    const m = L.map(el, { zoomControl: true, attributionControl: true, tap: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(m);
    const pin = (p, drag) => L.marker(p.ll, { draggable: !!drag, icon: L.divIcon({ className: '', html: `<div class="pin" style="--pc:${p.color || '#0F766E'}">${ic(p.icon || 'map-pin')}</div>`, iconSize: [34, 42], iconAnchor: [17, 40], popupAnchor: [0, -36] }) });
    const ms = points.filter(p => p.ll).map(p => { const mk = pin(p, o.drag).addTo(m); if (p.popup) mk.bindPopup(p.popup); return mk; });
    if (o.me && ll(o.me)) L.circleMarker(ll(o.me), { radius: 8, color: '#fff', weight: 3, fillColor: '#2563EB', fillOpacity: 1 }).addTo(m).bindPopup('You are here');
    const all = points.filter(p => p.ll).map(p => p.ll).concat(o.me && ll(o.me) ? [ll(o.me)] : []);
    if (all.length > 1) m.fitBounds(L.latLngBounds(all).pad(0.2), { maxZoom: 16 });
    else if (all.length) m.setView(all[0], o.zoom || 16);
    else m.setView([20.6, 78.9], 4);
    setTimeout(() => { m.invalidateSize(); icons(); }, 120);
    icons();
    return { map: m, markers: ms, L };
  }

  /* ---------------- vCard ---------------- */
  const vEsc = t => String(t || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  function vcard(c, photo) {
    const parts = String(c.name || '').trim().split(/\s+/), last = parts.length > 1 ? parts.pop() : '', first = parts.join(' ');
    const L = ['BEGIN:VCARD', 'VERSION:3.0', 'N:' + vEsc(last) + ';' + vEsc(first || c.name || '') + ';;;', 'FN:' + vEsc(c.name || c.company)];
    if (c.company) L.push('ORG:' + vEsc(c.company));
    if (c.title || c.designation) L.push('TITLE:' + vEsc(c.title || c.designation));
    if (c.phone) L.push('TEL;TYPE=CELL:' + telOf(c.phone));
    if (c.phone2) L.push('TEL;TYPE=WORK:' + telOf(c.phone2));
    if (c.email) L.push('EMAIL;TYPE=INTERNET:' + c.email);
    [c.website, c.linkedin, c.github, c.instagram, c.facebook].filter(Boolean).forEach(u => L.push('URL:' + href(u)));
    if (c.address) L.push('ADR;TYPE=WORK:;;' + vEsc(c.address) + ';;;;');
    const g = ll(c.location); if (g) L.push('GEO:' + g[0] + ';' + g[1]);
    const note = [c.event ? 'Met at ' + c.event : '', c.metAt ? 'on ' + fd(c.metAt) : '', c.notes || ''].filter(Boolean).join(' ');
    if (note && !photo) L.push('NOTE:' + vEsc(note));
    if (photo && /^data:image\/jpeg;base64,/.test(photo)) L.push('PHOTO;ENCODING=b;TYPE=JPEG:' + photo.split(',')[1]);
    L.push('END:VCARD');
    return L.join('\r\n');
  }
  async function shareVcf(c, photo) {
    const name = String(c.name || c.company || 'contact').replace(/[^\w]+/g, '_').slice(0, 40) + '.vcf';
    const file = new File([vcard(c, photo)], name, { type: 'text/vcard' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: c.name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    downloadBlob(file, name); toast('Contact file downloaded. Open it to add to Contacts.');
  }
  const imgData = src => fetch(src).then(r => r.blob()).then(b => new Promise(res => { const f = new FileReader(); f.onload = () => res(f.result); f.readAsDataURL(b); })).catch(() => '');

  /* ---------------- reading a card photo ----------------
   * 1. Smart scan: Google Gemini through your Apps Script (understands any design and language).
   * 2. Phone reader (fallback, works without a key): cleans the photo, reads it in several
   *    passes (normal, inverted for dark cards, rotated) and picks fields with layout rules. */
  const CO_WORDS = /\b(pvt|private|ltd|limited|llp|inc|corp|corporation|company|co\.|industries|enterprises?|solutions|technologies|technology|tech|systems|services|traders|trading|agency|agencies|associates|group|consultants|consultancy|hospitals?|clinic|diagnostics|college|university|school|academy|institute|bank|foods|exports|imports|infra|constructions?|builders|developers|motors|automobiles|textiles|silks|jewell?ers|pharma|pharmaceuticals|medicals?|labs?|laboratories|studio|media|works|stores?|mart|electricals?|electronics|hardwares?|furniture|interiors|logistics|travels|tours|hotels?|restaurant|caterers|printers|digital|software|networks|realty|estates|properties|finance|financial|insurance|chemicals|engineering|steels?|plastics|packaging|agro|farms|dairy)\b/i;
  const DES_WORDS = /\b(ceo|cto|cfo|coo|cmo|md|gm|agm|dgm|founder|co-?founder|director|manager|engineer|executive|officer|proprietor|propriter|partner|consultant|head|president|vice|owner|chairman|chairperson|advocate|lawyer|doctor|surgeon|physician|professor|lecturer|teacher|principal|lead|developer|designer|analyst|associate|representative|sales|marketing|accountant|auditor|architect|specialist|supervisor|agent|admin|administrator|secretary|coordinator|trainer|technician|contractor|dealer|distributor|advisor|adviser|chartered|cs|ca|hr|it)\b/i;
  const ADDR_WORDS = /\b(road|rd\.?|street|st\.|nagar|colony|floor|flr|building|bldg|complex|tower|plaza|sector|plot|near|opp\.?|opposite|main|cross|layout|district|dist\.?|india|tamil ?nadu|andhra|pradesh|telangana|karnataka|kerala|maharashtra|gujarat|mumbai|chennai|bangalore|bengaluru|hyderabad|secunderabad|delhi|vellore|tirupati|nellore|vijayawada|visakhapatnam|vizag|guntur|pune|kolkata|coimbatore|madurai|door|no\.|h\.? ?no|d\.? ?no|village|mandal|taluk|post|p\.o|pin|pincode|highway|bypass|junction|circle|market|bazaar|lane|avenue|block|phase|estate|industrial)\b/i;
  const SKIP_WORDS = /\b(fax|gstin|gst no|pan no|cin|tin)\b/i;
  const GSTIN_RE = /\b\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]\b/;

  // A sharper copy of the photo just for reading (the saved copy is smaller to fit the sheet).
  async function scanCopy(file) {
    const bmp = await createImageBitmap(file), sc = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.92);
  }
  // OCR often reads O for 0, l or I for 1 inside numbers.
  const fixDigits = t => t.replace(/[0-9OoIlSB()+.\s-]{9,}/g, m => (m.replace(/\D/g, '').length >= 6 ? m.replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/S/g, '5').replace(/B/g, '8') : m));
  function parseCardText(data) {
    let lines = (data.lines || []).map(l => ({ t: String(l.text || '').replace(/\s+/g, ' ').trim(), h: l.bbox ? l.bbox.y1 - l.bbox.y0 : 0, c: l.confidence == null ? 80 : l.confidence }));
    if (!lines.length) lines = String(data.text || '').split('\n').map(t => ({ t: t.trim(), h: 0, c: 80 }));
    lines = lines.map(l => Object.assign(l, { t: l.t.replace(/^[^a-z0-9+(@]+|[^a-z0-9).]+$/ig, '').trim() })).filter(l => l.t.replace(/[^a-z0-9]/ig, '').length >= 2 && l.c >= 25);
    const out = { phones: [], emails: [], social: [], extra: [] };
    const used = new Set();
    lines.forEach((l, i) => {
      const raw = l.t, t = fixDigits(raw.replace(/\s*(@|\(at\)|\[at\])\s*/gi, '@').replace(/©/g, '@').replace(/\.c[o0]rn\b/gi, '.com').replace(/\.c[o0]\.1n\b/gi, '.co.in').replace(/\s*\.\s*(com|in|org|net|co)\b/ig, '.$1'));
      const g = t.toUpperCase().replace(/\s/g, '').match(GSTIN_RE);
      if (g) { out.gstin = g[0]; used.add(i); return; }
      (t.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/ig) || []).forEach(e => { e = e.toLowerCase(); if (out.emails.indexOf(e) < 0) out.emails.push(e); used.add(i); });
      const soc = t.match(/(?:instagram|insta|facebook|fb|linkedin|twitter|x\.com|youtube)[\s.:/@-]*[\w./@-]+/i);
      if (soc) { out.social.push(soc[0]); used.add(i); }
      const web = t.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/ig, '').match(/(?:https?:\/\/)?(?:www\.)?[a-z0-9-]{2,}(?:\.[a-z0-9-]+)*\.(?:com|in|org|net|co|io|biz|info|edu|app|dev|gov|store|shop|online|tech)(?:\.[a-z]{2})?(?:\/\S*)?/i);
      if (web && !out.website && !/^\d/.test(web[0])) { out.website = web[0].replace(/[.,;]+$/, '').toLowerCase(); used.add(i); }
      if (SKIP_WORDS.test(raw) && !/mob|cell|ph|tel/i.test(raw)) { used.add(i); out.extra.push(raw); return; }
      (t.match(/(?:\+?\s?91[\s.-]?)?\(?\d[\d\s().-]{7,15}\d/g) || []).forEach(n => {
        let d = n.replace(/\D/g, '');
        if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
        if (d.length === 13 && d.indexOf('910') === 0) d = d.slice(2);
        const okLen = (d.length === 10 && /^[6-9]/.test(d)) || (d.length === 11 && d[0] === '0') || (d.length >= 10 && d.length <= 11 && /^1800/.test(d));
        if (okLen && out.phones.indexOf(d) < 0 && !/^(\d)\1+$/.test(d)) { out.phones.push(d); used.add(i); }
      });
      if (/\b\d{6}\b/.test(t) && !out.phones.some(p => t.replace(/\D/g, '').indexOf(p) >= 0) && ADDR_WORDS.test(t)) { /* address with PIN, handled below */ }
    });
    const clean = t => t.replace(/^(name|company|designation|address|addr|add|office|regd\.? office|branch|works|factory|mob(ile)?|ph(one)?|tel|cell|e-?mail|web(site)?)\s*[:.-]\s*/i, '').replace(/[|]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
    const free = lines.map((l, i) => Object.assign({ i }, l, { t: clean(l.t) })).filter(l => !used.has(l.i) && l.t.length >= 2);
    const email = out.emails[0] || '', local = email.split('@')[0] || '', domain = (email.split('@')[1] || out.website || '').replace(/^www\./, '').split('.')[0] || '';
    const squash = t => lc(t).replace(/[^a-z]/g, '');
    const isGenericMail = /^(info|sales|contact|admin|office|support|hello|enquiry|enquiries|mail|accounts|hr|care|service)$/.test(local);
    const genericDomain = /^(gmail|yahoo|outlook|hotmail|rediffmail|ymail|live|icloud|protonmail)$/.test(domain);
    // Designation
    const des = free.find(l => DES_WORDS.test(l.t) && l.t.length < 60 && !CO_WORDS.test(l.t));
    if (des) { out.designation = des.t; used.add(des.i); }
    // Company: matches the email/web domain, or has a company word, or is the biggest remaining text
    let co = null;
    if (domain && !genericDomain && domain.length >= 4) co = free.find(l => !used.has(l.i) && squash(l.t).length >= 4 && (squash(l.t).indexOf(domain.slice(0, 6)) >= 0 || domain.indexOf(squash(l.t).slice(0, 6)) >= 0));
    if (!co) co = free.find(l => !used.has(l.i) && CO_WORDS.test(l.t) && l.t.length <= 80);
    if (co) { out.company = co.t; used.add(co.i); }
    // Address lines
    const addr = free.filter(l => !used.has(l.i) && (ADDR_WORDS.test(l.t) || /\b\d{3}\s?\d{3}\b/.test(l.t) || /\d+[/-]\d+/.test(l.t) || /,.*,/.test(l.t)) && !(DES_WORDS.test(l.t) && l.t.length < 30));
    if (addr.length) { out.address = addr.map(l => l.t.replace(/[,\s]+$/, '')).join(', '); addr.forEach(l => used.add(l.i)); }
    // Name: matches the email name, else the largest short line of words
    const nameC = free.filter(l => !used.has(l.i) && /^(dr\.?|mr\.?|mrs\.?|ms\.?|er\.?|ca\.?|prof\.?)?\s?[a-z .'-]{3,40}$/i.test(l.t) && l.t.split(' ').length <= 5 && /[a-z]{2}/i.test(l.t) && !CO_WORDS.test(l.t));
    let nm = null;
    if (local && !isGenericMail) { const lt = squash(local); nm = nameC.find(l => { const w = lc(l.t).split(/[\s.]+/).filter(x => x.length >= 3); return w.some(x => lt.indexOf(x) >= 0); }); }
    if (!nm) { nameC.sort((a, b) => b.h - a.h || a.i - b.i); nm = nameC[0]; }
    if (nm) { out.name = nm.t.replace(/\b([a-z])([a-z]*)\b/gi, (m, a, b2) => (m === m.toUpperCase() && m.length > 3 ? a + b2.toLowerCase() : m)); used.add(nm.i); }
    if (!out.company) {
      const rest = free.filter(l => !used.has(l.i) && /[a-z]{3}/i.test(l.t) && l.t.length <= 60).sort((a, b) => b.h - a.h || a.i - b.i);
      if (rest[0]) { out.company = rest[0].t; used.add(rest[0].i); }
    }
    if (!out.designation) { const d2 = free.find(l => !used.has(l.i) && l.t.length < 40 && /^[a-z .&,/-]+$/i.test(l.t) && l.i === (nm ? nm.i + 1 : -9)); if (d2) { out.designation = d2.t; used.add(d2.i); } }
    out.phone = out.phones[0] || ''; out.phone2 = out.phones[1] || ''; out.email = out.emails[0] || '';
    return out;
  }

  // Photo clean-up for the phone reader: bigger, grey, stretched contrast, dark cards inverted.
  function prep(img, rot) {
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight, sc = Math.min(2.5, 2000 / Math.max(w0, h0));
    const w = Math.round(w0 * sc), h = Math.round(h0 * sc), sw = rot % 180 ? h : w, sh = rot % 180 ? w : h;
    const cv = document.createElement('canvas'); cv.width = sw; cv.height = sh; const x = cv.getContext('2d');
    x.translate(sw / 2, sh / 2); x.rotate(rot * Math.PI / 180); x.drawImage(img, -w / 2, -h / 2, w, h); x.setTransform(1, 0, 0, 1, 0, 0);
    const d = x.getImageData(0, 0, sw, sh), p = d.data, hist = new Array(256).fill(0);
    for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114) | 0; p[i] = g; hist[g]++; }
    const n = p.length / 4; let lo = 0, hi = 255, acc = 0, sum = 0;
    for (let v = 0; v < 256; v++) { acc += hist[v]; sum += v * hist[v]; if (acc < n * 0.02) lo = v; }
    acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc < n * 0.02) hi = v; }
    const inv = sum / n < 120, span = Math.max(30, hi - lo);
    for (let i = 0; i < p.length; i += 4) { let g = Math.max(0, Math.min(255, (p[i] - lo) * 255 / span)); if (inv) g = 255 - g; p[i] = p[i + 1] = p[i + 2] = g; }
    x.putImageData(d, 0, 0);
    return cv;
  }
  let worker = null, progFn = null;
  async function ocrWorker(onProg) {
    progFn = onProg;
    await loadJs(TESS);
    if (!worker) worker = window.Tesseract.createWorker('eng', 1, { logger: m => { if (progFn && m.status === 'recognizing text') progFn('Reading text', m.progress || 0); } }).catch(e => { worker = null; throw e; });
    return worker;
  }
  async function phoneRead(dataUrl, onProg) {
    const img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Could not open the photo.')); im.src = dataUrl; });
    onProg && onProg('Loading the reader', 0);
    const w = await ocrWorker(onProg);
    const run = async (rot, psm) => { await w.setParameters({ tessedit_pageseg_mode: psm, preserve_interword_spaces: '1' }); const r = await w.recognize(prep(img, rot)); return r.data; };
    const portrait = (img.naturalHeight || img.height) > (img.naturalWidth || img.width) * 1.15;
    let best = null;
    const tries = portrait ? [[0, '11'], [90, '11'], [270, '11']] : [[0, '11'], [0, '3']];
    for (let k = 0; k < tries.length; k++) {
      onProg && onProg('Reading pass ' + (k + 1) + ' of ' + tries.length, k / tries.length);
      const d = await run(tries[k][0], tries[k][1]);
      const words = (d.words || []).filter(x => x.confidence > 40).length;
      const score = (d.confidence || 0) * Math.log(2 + words);
      if (!best || score > best.score) best = { d, score };
      if (!portrait && d.confidence > 80 && k === 0) break;
    }
    return parseCardText(best.d || {});
  }
  // Smart scan result into the same shape as the phone reader.
  function fromAi(r) {
    const ph = (r.phones || []).slice().sort((a, b) => (a.type === 'fax') - (b.type === 'fax') || (b.type === 'mobile' || b.type === 'whatsapp') - (a.type === 'mobile' || a.type === 'whatsapp'));
    const nums = ph.filter(p => p.type !== 'fax').map(p => p.number);
    const extra = [];
    if (ph.some(p => p.type === 'fax')) extra.push('Fax: ' + ph.filter(p => p.type === 'fax').map(p => p.number).join(', '));
    if (nums.length > 2) extra.push('More phones: ' + nums.slice(2).join(', '));
    if ((r.emails || []).length > 1) extra.push('More emails: ' + r.emails.slice(1).join(', '));
    if (r.services) extra.push('Services: ' + r.services);
    if (r.otherText) extra.push(r.otherText);
    return { name: r.name, company: r.company, designation: r.designation, phone: nums[0] || '', phone2: nums[1] || '', email: (r.emails || [])[0] || '', website: r.website, address: r.address, gstin: r.gstin, social: r.social || [], extra };
  }
  async function readCard(front, back, onProg) {
    const ai = P().aiScan;
    if (ai && ai.on && navigator.onLine) {
      try { onProg && onProg('Smart scan is reading the card', 0.3); const r = await api('readCard', { image: front, back: back || '' }, { silent: true }); return Object.assign(fromAi(r), { by: 'ai' }); }
      catch (e) { if (/AI_OFF/.test(e.message)) { /* fall through */ } else onProg && onProg((/AI_LIMIT/.test(e.message) ? 'AI limit reached' : /AI_BUSY/.test(e.message) ? 'Google AI is busy' : 'Smart scan failed') + ', using the phone reader', 0); }
    }
    const a = await phoneRead(front, onProg);
    if (back) {
      const b = await phoneRead(back, onProg);
      ['name', 'company', 'designation', 'website', 'address', 'gstin'].forEach(k => { if (!a[k] && b[k]) a[k] = b[k]; });
      a.phones = a.phones.concat(b.phones.filter(x => a.phones.indexOf(x) < 0)); a.emails = a.emails.concat(b.emails.filter(x => a.emails.indexOf(x) < 0));
      a.phone = a.phones[0] || ''; a.phone2 = a.phones[1] || ''; a.email = a.emails[0] || ''; a.social = a.social.concat(b.social); a.extra = a.extra.concat(b.extra);
    }
    if (a.emails.length > 1) a.extra.push('More emails: ' + a.emails.slice(1).join(', '));
    if (a.phones.length > 2) a.extra.push('More phones: ' + a.phones.slice(2).join(', '));
    return Object.assign(a, { by: 'phone' });
  }

  /* ---------------- business card design ---------------- */
  function cardFace(c, o) {
    o = o || {};
    const t = theme(c.color);
    const row = (icn, v) => v ? `<div class="vc-row">${ic(icn)}<span>${esc(v)}</span></div>` : '';
    return `<div class="vcard ${o.mini ? 'mini' : ''}" style="--c1:${t[0]};--c2:${t[1]}">
      <div class="vc-glow"></div>
      <div class="vc-head"><div class="vc-logo">${esc(initials(c.company || c.name))}</div><div class="vc-co">${esc(c.company || '')}</div>${c.favorite ? `<span class="vc-fav">${ic('star')}</span>` : ''}</div>
      <div class="vc-name">${esc(c.name || c.company || 'Name')}</div>
      ${c.designation ? `<div class="vc-des">${esc(c.designation)}</div>` : ''}
      ${o.mini ? `<div class="vc-rows">${row('phone', c.phone ? fmtPhone(c.phone) : '')}</div>` : `<div class="vc-rows">
        ${row('phone', c.phone ? fmtPhone(c.phone) + (c.phone2 ? '  |  ' + fmtPhone(c.phone2) : '') : '')}${row('mail', c.email)}${row('globe', c.website)}${row('map-pin', c.address)}</div>`}
    </div>`;
  }

  const draftKey = 'cardDraft';
  function cardsList() { return P().cards.slice(); }

  /* =====================================================================
   * BUSINESS CARDS LIST
   * ===================================================================== */
  function viewCards() {
    if (!guard('Business cards')) return;
    S.bcF = S.bcF || 'All'; S.bcSort = S.bcSort || 'recent';
    const all = cardsList(), draft = LS.get(draftKey, null);
    const tags = {}; all.forEach(c => String(c.tags || '').split(',').map(x => x.trim()).filter(Boolean).forEach(x => { tags[x] = (tags[x] || 0) + 1; }));
    const topTags = Object.keys(tags).sort((a, b) => tags[b] - tags[a]).slice(0, 6);
    setTop('Business cards', { back: '#/more', sub: all.length + ' saved', actions: [['id-card', 'nav:#/mycard'], ['plus', 'nav:#/card-edit/new']] });
    view(`<section class="bc-hero"><div><b>Met someone new?</b><small>Take a photo of their card. Name, phone and email are read from it, and the place you met is saved.</small>
        <a class="ss-chip" href="#/smartscan">${ic('sparkles')} Smart scan: ${(P().aiScan || {}).on ? 'On' : 'Off, tap to turn on'}</a></div>
        <div class="btn-grid"><button class="btn primary" data-act="bcScan">${ic('scan-text')} Scan card</button><button class="btn outline light" data-act="nav" data-to="#/card-edit/new">${ic('pen-line')} Type details</button></div></section>
      ${draft && draft.data && !draft.id ? `<div class="alert warn">${ic('cloud-off')}<div><b>Unsaved card: ${esc(draft.data.name || draft.data.company || 'no name')}</b><br><a href="#/card-edit/new">Open and save it</a></div></div>` : ''}
      <a class="mycard-strip" href="#/mycard"><img src="${esc(myPhoto())}" alt=""><div><b>My business card</b><small>Show QR or share your card</small></div>${ic('chevron-right')}</a>
      <div class="searchbar">${ic('search')}<input id="bcQ" type="search" placeholder="Search name, company, phone, tag, place met" value="${esc(S.bcQ || '')}"></div>
      <div class="fchips">${['All', 'Favourites'].concat(topTags).map(f => `<button class="fchip ${S.bcF === f ? 'on' : ''}" data-act="bcF" data-v="${esc(f)}">${esc(f)}</button>`).join('')}
        <select id="bcSort" class="fchip-sel"><option value="recent">Recent</option><option value="az">A-Z</option><option value="co">Company</option></select></div>
      <div id="bcL"></div>`);
    $('#bcSort').value = S.bcSort;
    const draw = () => {
      const q = lc($('#bcQ').value); S.bcQ = $('#bcQ').value;
      let l = all.filter(c => (S.bcF === 'All' || (S.bcF === 'Favourites' ? c.favorite : String(c.tags || '').split(',').map(x => x.trim()).indexOf(S.bcF) >= 0)) &&
        (!q || lc([c.name, c.company, c.designation, c.phone, c.phone2, c.email, c.tags, c.event, c.notes, c.locAddress, c.address].join(' ')).indexOf(q) >= 0 || (q.replace(/\D/g, '').length >= 4 && (c.phone + c.phone2).indexOf(q.replace(/\D/g, '')) >= 0)));
      const key = { recent: (a, b) => String(b.metAt || b.createdAt).localeCompare(String(a.metAt || a.createdAt)), az: (a, b) => lc(a.name || a.company).localeCompare(lc(b.name || b.company)), co: (a, b) => lc(a.company || 'zzz').localeCompare(lc(b.company || 'zzz')) }[S.bcSort];
      l.sort(key);
      $('#bcL').innerHTML = l.length ? `<div class="bcl-grid">${l.map(c => `<button class="bc-item" data-act="nav" data-to="#/card/${esc(c.id)}">${cardFace(c, { mini: true })}
          <div class="bc-meta">${c.event || c.metAt ? `<span>${ic('handshake')}${esc([c.event, c.metAt ? fds(c.metAt) : ''].filter(Boolean).join('  |  '))}</span>` : ''}${c.location ? `<span>${ic('map-pin')}${esc(km(lastPos ? dist(lastPos.location, c.location) : null) || 'Location saved')}</span>` : ''}</div></button>`).join('')}</div>`
        : `<div class="card">${emptyState('contact-round', all.length ? 'No cards match' : 'No business cards yet', all.length ? 'Try another search.' : 'Tap "Scan card" when someone gives you their card.')}</div>`;
      icons();
    };
    $('#bcQ').oninput = draw;
    $('#bcSort').onchange = e => { S.bcSort = e.target.value; draw(); };
    draw();
  }

  /* =====================================================================
   * ONE BUSINESS CARD
   * ===================================================================== */
  function viewCard(id) {
    if (!guard('Business card')) return;
    const c = P().cards.find(x => x.id === id);
    if (!c) { setTop('Business card', { back: '#/cards' }); view(`<div class="card">${emptyState('contact-round', 'Card not found', '')}</div>`); return; }
    const mUrl = mapsUrl(c.location, c.mapUrl, c.locAddress), tel = c.phone ? telOf(c.phone) : '';
    const linkedPlaces = P().places.filter(p => p.cardId === c.id);
    setTop(c.name || c.company, { back: '#/cards', sub: c.company && c.name ? c.company : '', actions: [['pencil', 'nav:#/card-edit/' + c.id]] });
    const copyRow = (label, v, icn, link) => v ? `<div class="ci-row">${ic(icn)}<div><small>${label}</small>${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">${esc(v)}</a>` : `<b>${esc(v)}</b>`}</div><button class="mini" data-act="bcCopy" data-v="${esc(v)}" aria-label="Copy">${ic('copy')}</button></div>` : '';
    view(`${cardFace(c)}
      <div class="contact-row c5">
        <a class="call ${tel ? '' : 'disabled'}" href="${tel ? 'tel:' + esc(tel) : '#'}">${ic('phone-call')}Call</a>
        <a class="wa ${tel ? '' : 'disabled'}" href="${tel ? waLink(c.phone, 'Hello ' + (c.name || '') + ',') : '#'}" target="_blank" rel="noopener">${ic('message-circle')}WhatsApp</a>
        <a class="mail ${c.email ? '' : 'disabled'}" href="${c.email ? 'mailto:' + esc(c.email) : '#'}">${ic('mail')}Email</a>
        <a class="map ${mUrl ? '' : 'disabled'}" href="${mUrl ? esc(dirUrl(c.location, c.mapUrl, c.locAddress)) : '#'}" target="_blank" rel="noopener">${ic('navigation')}Directions</a>
        <a class="sms" href="#" data-act="bcVcf" data-id="${esc(c.id)}">${ic('user-plus')}Save</a>
      </div>
      <div class="card"><div class="card-h">Contact details</div>
        ${copyRow('Name', c.name, 'user')}${copyRow('Company / organisation', c.company, 'building-2')}${copyRow('Designation', c.designation, 'briefcase')}
        ${copyRow('Phone', c.phone ? fmtPhone(c.phone) : '', 'phone')}${copyRow('Other phone', c.phone2 ? fmtPhone(c.phone2) : '', 'phone')}
        ${copyRow('Email', c.email, 'mail', c.email ? 'mailto:' + c.email : '')}${copyRow('Website', c.website, 'globe', href(c.website))}${copyRow('Office address', c.address, 'building')}</div>
      <div class="card"><div class="card-h">${ic('map-pin')} Where you met</div>
        ${c.event || c.metAt ? `<div class="small" style="margin-bottom:8px">${esc(c.event || '')}${c.metAt ? (c.event ? '  |  ' : '') + fd(c.metAt) + ' (' + rel(c.metAt) + ')' : ''}</div>` : ''}
        ${ll(c.location) ? `<div class="mini-map" id="bcMap"></div>` : ''}
        ${c.locAddress ? `<div class="small" style="margin:8px 0">${esc(c.locAddress)}</div>` : ''}
        ${mUrl ? `<div class="btn-grid"><a class="btn outline" href="${esc(mUrl)}" target="_blank" rel="noopener">${ic('map')} Open in Google Maps</a><button class="btn outline" data-act="bcCopy" data-v="${esc(mUrl)}">${ic('copy')} Copy location link</button>
          <button class="btn outline" data-act="bcShareLoc" data-id="${esc(c.id)}">${ic('share-2')} Share location</button><button class="btn outline" data-act="bcToPlace" data-id="${esc(c.id)}">${ic('map-pinned')} Add to saved places</button></div>`
          : `<div class="small muted">No location saved. Tap Edit to add it.</div>`}
        ${linkedPlaces.length ? `<div class="list" style="margin-top:8px">${linkedPlaces.map(p => `<button class="li" data-act="nav" data-to="#/place/${esc(p.id)}">${ic('map-pinned')}<div class="li-main"><b>${esc(p.name)}</b><small>${esc(p.category)}</small></div></button>`).join('')}</div>` : ''}</div>
      ${c.photoId || c.photoBackId ? `<div class="card"><div class="card-h">Card photos</div><div class="bc-photos">${c.photoId ? `<button class="btn outline" data-act="bcPhoto" data-id="${esc(c.photoId)}">${ic('image')} Front</button>` : ''}${c.photoBackId ? `<button class="btn outline" data-act="bcPhoto" data-id="${esc(c.photoBackId)}">${ic('image')} Back</button>` : ''}</div></div>` : ''}
      ${c.notes || c.tags ? `<div class="card"><div class="card-h">Notes</div>${c.tags ? `<div class="tag-row">${String(c.tags).split(',').map(x => x.trim()).filter(Boolean).map(x => `<span class="tag">${esc(x)}</span>`).join('')}</div>` : ''}${c.notes ? `<div style="white-space:pre-wrap">${esc(c.notes)}</div>` : ''}</div>` : ''}
      <div class="btn-grid"><button class="btn outline" data-act="bcShare" data-id="${esc(c.id)}">${ic('share-2')} Share card</button><button class="btn outline" data-act="bcFav" data-id="${esc(c.id)}">${ic('star')} ${c.favorite ? 'Remove favourite' : 'Favourite'}</button>
        <button class="btn danger" data-act="bcDel" data-id="${esc(c.id)}">${ic('trash-2')} Delete</button></div>
      <small class="muted center" style="display:block;margin-top:10px">Saved ${c.createdAt ? fd(String(c.createdAt).slice(0, 10)) : ''}</small>`);
    if (ll(c.location)) mapIn($('#bcMap'), [{ ll: ll(c.location), color: theme(c.color)[0], icon: 'handshake' }], { zoom: 16 }).catch(() => { $('#bcMap').hidden = true; });
  }
  const cardText = c => [c.name, c.designation, c.company, c.phone ? 'Phone: ' + fmtPhone(c.phone) : '', c.phone2 ? 'Phone: ' + fmtPhone(c.phone2) : '', c.email ? 'Email: ' + c.email : '', c.website ? 'Web: ' + c.website : '', c.address ? 'Address: ' + c.address : '', mapsUrl(c.location, c.mapUrl, c.locAddress) ? 'Location: ' + mapsUrl(c.location, c.mapUrl, c.locAddress) : ''].filter(Boolean).join('\n');

  /* =====================================================================
   * ADD / EDIT A BUSINESS CARD (saved automatically)
   * ===================================================================== */
  function viewCardEdit(id) {
    if (!guard('Business card')) return;
    const cur = id === 'new' ? null : P().cards.find(x => x.id === id);
    if (id !== 'new' && !cur) { location.hash = '#/cards'; return; }
    const draft = !cur ? LS.get(draftKey, null) : null;
    const restored = draft && draft.data && !draft.id && Date.now() - (draft.at || 0) < 7 * 86400000;
    let c = Object.assign({ name: '', company: '', designation: '', phone: '', phone2: '', email: '', website: '', address: '', location: '', locAddress: '', mapUrl: '', metAt: today(), event: '', tags: '', notes: '', color: THEMES[P().cards.length % THEMES.length][0], favorite: false, photoId: '', photoBackId: '' },
      cur || {}, restored ? draft.data : {});
    let cid = cur ? cur.id : '';
    const pend = { front: S.bcScanPhoto || null, back: null };
    const autoScan = !!S.bcScanPhoto; S.bcScanPhoto = null;
    setTop(cur ? 'Edit card' : 'New business card', { back: cur ? '#/card/' + cur.id : '#/cards' });
    const f = (k, l, t, o) => `<div class="fld"><label>${l}</label><div class="inp"><input id="bc_${k}" data-k="${k}" type="${t || 'text'}" value="${esc(c[k] || '')}" ${o || ''}></div></div>`;
    view(`<div class="save-state" id="bcSt">${ic('cloud')} <span>${cur ? 'Changes save automatically' : 'Saves automatically once a name or company is entered'}</span></div>
      <div id="bcPrev"></div>
      <div class="form-sec editing"><div class="sec-t">${ic('scan-text')} Card photo <small class="muted">optional, text is read from it</small></div>
        <div class="photo-pair">${['front', 'back'].map(s => `<label class="photo-slot" id="ps_${s}"><input type="file" accept="image/*" capture="environment" data-side="${s}" hidden><span class="ps-in">${ic('camera')}<b>${s === 'front' ? 'Front' : 'Back'}</b></span></label>`).join('')}</div>
        <div class="small muted" id="ocrMsg">${(P().aiScan || {}).on ? `${ic('sparkles')} Smart scan is on: any card design or language.` : `${ic('scan-text')} Read on the phone. <a href="#/smartscan">Turn on Smart scan</a> for best results.`}</div>
        <button type="button" class="btn sm outline" id="ocrRe" ${c.photoId || c.photoBackId ? '' : 'hidden'}>${ic('refresh-cw')} Scan again</button></div>
      <div class="form-sec"><div class="sec-t">${ic('user')} Details</div>
        ${f('name', 'Name', 'text', 'maxlength="150" autocapitalize="words"')}${f('company', 'Company / Organisation / Business', 'text', 'maxlength="150"')}${f('designation', 'Designation', 'text', 'maxlength="120" placeholder="e.g. Sales Manager"')}
        <div class="grid2">${f('phone', 'Phone', 'tel', 'inputmode="tel"')}${f('phone2', 'Other phone', 'tel', 'inputmode="tel"')}</div>
        ${f('email', 'Email', 'email', 'inputmode="email"')}${f('website', 'Website', 'text', 'inputmode="url" placeholder="www.example.com"')}
        <div class="fld"><label>Office address</label><div class="inp"><textarea id="bc_address" data-k="address" rows="2">${esc(c.address)}</textarea></div></div></div>
      <div class="form-sec"><div class="sec-t">${ic('map-pin')} Where you met</div>
        <div class="loc-box"><div id="locSt" class="small"></div><div class="mini-map" id="bcEMap" hidden></div>
          <div class="btn-grid" style="margin-top:8px"><button type="button" class="btn outline" id="bcLocNow">${ic('locate-fixed')} Use current location</button><button type="button" class="btn outline" id="bcLocCopy">${ic('copy')} Copy Maps link</button></div>
          <div class="fld" style="margin-top:8px"><label>Or paste a Google Maps link</label><div class="inp"><input id="bcLocPaste" placeholder="https://maps.app.goo.gl/... or 13.0827, 80.2707"></div></div>
          <div class="fld"><label>Location address</label><div class="inp"><textarea id="bc_locAddress" data-k="locAddress" rows="2" placeholder="Filled from the map">${esc(c.locAddress)}</textarea></div></div></div>
        <div class="grid2">${f('metAt', 'Met on', 'date')}${f('event', 'Where / event', 'text', 'placeholder="e.g. Expo, client office"')}</div>
        ${f('tags', 'Tags', 'text', 'placeholder="e.g. supplier, Chennai, follow up"')}
        <div class="fld"><label>Notes</label><div class="inp"><textarea id="bc_notes" data-k="notes" rows="3" placeholder="What you discussed, follow-ups">${esc(c.notes)}</textarea></div></div></div>
      <div class="form-sec"><div class="sec-t">${ic('palette')} Card design</div>
        <div class="color-row" id="bcCol">${THEMES.map(t => `<button type="button" class="sw ${t[0] === c.color ? 'on' : ''}" style="background:linear-gradient(135deg,${t[0]},${t[1]})" data-v="${t[0]}"></button>`).join('')}</div>
        <div class="switch-row"><div><b>Favourite</b><small>Show at the top with the Favourites filter</small></div><label class="switch"><input type="checkbox" id="bcFavSw" ${c.favorite ? 'checked' : ''}><span></span></label></div></div>
      <button class="btn primary block lg" id="bcDone">${ic('check')} Done</button>
      ${restored ? '' : ''}`);
    if (restored) toast('Restored the card you were adding');

    const st = (icn, t, cls) => { const el = $('#bcSt'); if (!el) return; el.className = 'save-state ' + (cls || ''); el.innerHTML = `${ic(icn)} <span>${esc(t)}</span>`; icons(); };
    const prev = () => { $('#bcPrev').innerHTML = cardFace(c); icons(); };
    const slot = s => {
      const el = $('#ps_' + s), pid = s === 'front' ? c.photoId : c.photoBackId, pd = pend[s];
      el.classList.toggle('has', !!(pd || pid));
      el.querySelector('.ps-in').innerHTML = pd ? `<img src="${pd}" alt="">` : pid ? `${ic('image')}<b>${s === 'front' ? 'Front' : 'Back'} saved</b><small>Tap to replace</small>` : `${ic('camera')}<b>${s === 'front' ? 'Front' : 'Back'}</b><small>Take photo</small>`;
      icons();
    };
    let timer = null, saving = null, dirty = false;
    // Field references are kept so a save after leaving the page still reads this form.
    const fields = $$('[data-k]'), favSw = $('#bcFavSw');
    const collect = () => { fields.forEach(el => { c[el.dataset.k] = el.value.trim(); }); c.favorite = favSw.checked; return c; };
    const keepDraft = () => { if (!cid) LS.set(draftKey, { id: '', at: Date.now(), data: Object.assign({}, c) }); };
    const change = () => { collect(); if ($('#bcPrev')) prev(); dirty = true; keepDraft(); clearTimeout(timer); timer = setTimeout(flush, 1400); st('cloud', 'Saving soon...'); };
    async function flush() {
      clearTimeout(timer);
      if (saving) { await saving; if (!dirty) return; }
      if (!dirty && !pend.front && !pend.back) return;
      collect();
      if (!c.name && !c.company) { st('cloud-off', 'Enter a name or company and it saves automatically', 'warn'); return; }
      dirty = false;
      saving = (async () => {
        try {
          st('loader', 'Saving...');
          const r = await api('saveItem', { kind: 'card', item: Object.assign({}, c, { id: cid }) }, { silent: true });
          if (!cid) { cid = r.result.id; history.replaceState(null, '', '#/card-edit/' + cid); LS.del(draftKey); }
          for (const s of ['front', 'back']) {
            if (!pend[s]) continue;
            const old = s === 'front' ? c.photoId : c.photoBackId;
            const fr = await api('saveFile', { kind: 'card', refId: cid, name: s, data: pend[s] }, { silent: true });
            pend[s] = null;
            if (s === 'front') c.photoId = fr.id; else c.photoBackId = fr.id;
            if (old) api('deleteFile', { id: old }, { silent: true }).catch(() => {});
            await api('saveItem', { kind: 'card', item: Object.assign({}, c, { id: cid }) }, { silent: true });
          }
          st('cloud-check', 'Saved to Google Sheet', 'ok');
        } catch (e) {
          dirty = true; keepDraft();
          st('cloud-off', e.offline ? 'Offline: kept on this phone, it saves when you are online' : 'Not saved: ' + e.message, 'err');
        } finally { saving = null; }
      })();
      await saving;
      if (dirty && navigator.onLine) { timer = setTimeout(flush, 4000); }
    }
    fields.forEach(el => { el.addEventListener('input', change); });
    $('#bcFavSw').onchange = change;
    $('#bcCol').onclick = e => { const b = e.target.closest('.sw'); if (!b) return; $$('#bcCol .sw').forEach(x => x.classList.toggle('on', x === b)); c.color = b.dataset.v; change(); };

    // Location
    const showLoc = () => {
      const u = mapsUrl(c.location, c.mapUrl, '');
      $('#locSt').innerHTML = c.location ? `${ic('circle-check')} Location saved: <a href="${esc(u)}" target="_blank" rel="noopener">${esc(c.location)}</a>` : c.mapUrl ? `${ic('circle-check')} Maps link saved` : `${ic('map-pin-off')} No location yet`;
      $('#bcLocCopy').disabled = !u;
      const mEl = $('#bcEMap');
      if (ll(c.location)) {
        mEl.hidden = false;
        if (mEl._m) { mEl._m.markers[0].setLatLng(ll(c.location)); mEl._m.map.setView(ll(c.location), 16); }
        else mapIn(mEl, [{ ll: ll(c.location), color: theme(c.color)[0], icon: 'handshake' }], { drag: true }).then(m => {
          if (!m) return; mEl._m = m;
          m.markers[0].on('dragend', async ev => { const p = ev.target.getLatLng(); c.location = p.lat.toFixed(6) + ',' + p.lng.toFixed(6); c.mapUrl = ''; showLoc(); change(); const g = await reverse(c.location); if (g) { $('#bc_locAddress').value = g.address; change(); } });
          m.map.on('click', ev => { m.markers[0].setLatLng(ev.latlng); m.markers[0].fire('dragend', { target: m.markers[0] }); });
        }).catch(() => { mEl.hidden = true; });
      } else mEl.hidden = true;
      icons();
    };
    const useNow = async (silentFail) => {
      $('#locSt').innerHTML = `${ic('loader')} Getting your location...`; icons();
      try {
        const p = await getPos(); rememberPos(p);
        c.location = p.location; c.mapUrl = ''; showLoc(); change();
        $('#locSt').insertAdjacentHTML('beforeend', ` <span class="muted">(about ${p.acc} m)</span>`);
        const g = await reverse(p.location);
        const la = fields.find(x => x.dataset.k === 'locAddress'); if (g && la) { la.value = g.address; change(); }
      } catch (e) { if (!silentFail) toast(e.message, 'err'); $('#locSt').innerHTML = `${ic('map-pin-off')} ${esc(e.message)}`; icons(); }
    };
    $('#bcLocNow').onclick = () => useNow(false);
    $('#bcLocCopy').onclick = () => { const u = mapsUrl(c.location, c.mapUrl, ''); if (u) copyText(u); };
    $('#bcLocPaste').oninput = async e => {
      const r = parseLoc(e.target.value); if (!r.location && !r.url) return;
      c.location = r.location; c.mapUrl = r.location ? '' : r.url; showLoc(); change();
      if (r.location) { const g = await reverse(r.location); if (g) { $('#bc_locAddress').value = g.address; change(); } }
    };
    showLoc();
    // New card: save the place where you are right now.
    if (!cur && !c.location && !c.mapUrl) useNow(true);

    // Photos + reading the text. Fields filled by a scan can be replaced by a later scan;
    // anything you type yourself is never overwritten.
    const imgs = { front: S.bcScanHi || pend.front, back: null }, scanned = new Set(); S.bcScanHi = null;
    fields.forEach(el => el.addEventListener('input', () => { scanned.delete(el.dataset.k); el.classList.remove('scanned'); }));
    const photoOf = async s => imgs[s] || ((s === 'front' ? c.photoId : c.photoBackId) ? (imgs[s] = (await api('getFile', { id: s === 'front' ? c.photoId : c.photoBackId }, { silent: true })).data) : null);
    const setMsg = h => { const m = $('#ocrMsg'); if (m) { m.innerHTML = h; icons(); } };
    let scanning = false;
    const scan = async () => {
      if (scanning) return; scanning = true;
      try {
        const front = await photoOf('front'), back = await photoOf('back');
        if (!front && !back) { setMsg(`${ic('camera')} Take a photo of the card first.`); return; }
        setMsg(`${ic('loader')} Reading the card...`);
        const r = await readCard(front || back, front ? back : null, (st2, pr) => setMsg(`${ic('loader')} ${esc(st2)}${pr ? ' ' + Math.round(pr * 100) + '%' : ''}...`));
        let n = 0;
        ['name', 'company', 'designation', 'phone', 'phone2', 'email', 'website', 'address'].forEach(k => {
          const el = fields.find(x => x.dataset.k === k); if (!el || !r[k]) return;
          if (!el.value.trim() || scanned.has(k)) { if (el.value !== r[k]) n++; el.value = r[k]; scanned.add(k); el.classList.add('scanned'); }
        });
        const extra = [r.gstin ? 'GSTIN: ' + r.gstin : '', (r.social || []).length ? 'Social: ' + r.social.join(', ') : ''].concat(r.extra || []).filter(Boolean);
        const notes = fields.find(x => x.dataset.k === 'notes');
        if (extra.length && notes) { const block = 'From the card:\n' + extra.join('\n'); notes.value = notes.value.replace(/From the card:\n[\s\S]*$/, '').trim(); notes.value = (notes.value ? notes.value + '\n\n' : '') + block; }
        const by = r.by === 'ai' ? 'Smart scan' : 'Phone reader';
        setMsg(n ? `${ic('circle-check')} ${by} filled ${n} field${n > 1 ? 's' : ''} (highlighted). Please check them.${r.by !== 'ai' && !(P().aiScan || {}).on ? ` <a href="#/smartscan">Turn on Smart scan</a> for any card design.` : ''}`
          : `${ic('circle-help')} ${by} could not find details. Retake the photo flat, filling the frame, in good light${r.by !== 'ai' && !(P().aiScan || {}).on ? `, or <a href="#/smartscan">turn on Smart scan</a>` : ''}.`);
        const rb = $('#ocrRe'); if (rb) rb.hidden = false;
        change();
      } catch (e) { setMsg(`${ic('circle-alert')} ${esc(e.message)} You can type the details.`); }
      finally { scanning = false; }
    };
    $$('.photo-slot input').forEach(inp => inp.onchange = async e => {
      const file = e.target.files[0]; if (!file) return; const s = e.target.dataset.side;
      try { pend[s] = await FT.photoData(file); imgs[s] = await scanCopy(file).catch(() => pend[s]); slot(s); dirty = true; scan(); }
      catch (er) { toast(er.message, 'err'); }
      e.target.value = '';
    });
    $('#ocrRe').onclick = () => scan();
    slot('front'); slot('back');
    if (autoScan && pend.front) { dirty = true; scan(); }

    $('#bcDone').onclick = async () => {
      collect();
      if (!c.name && !c.company) return toast('Enter the name or company', 'err');
      dirty = true; await flush();
      if (!dirty) { toast('Card saved'); location.hash = '#/card/' + cid; }
    };
    // Leaving the page still saves.
    const leave = () => { window.removeEventListener('hashchange', leave); if (dirty || pend.front || pend.back) flush(); };
    window.addEventListener('hashchange', leave);
    prev();
  }

  /* =====================================================================
   * SMART SCAN SETTINGS (free Google Gemini key, stored only in Apps Script)
   * ===================================================================== */
  function viewSmartScan() {
    if (!guard('Smart scan')) return;
    const ai = P().aiScan || {};
    setTop('Smart scan', { back: '#/cards', sub: ai.on ? 'On' : 'Off' });
    view(`<div class="card ss-head ${ai.on ? 'on' : ''}"><span class="pi-ic ${ai.on ? 'c-green' : 'c-violet'}">${ic('sparkles')}</span><div><b>${ai.on ? 'Smart scan is on' : 'Read any business card correctly'}</b>
        <small>${ai.on ? 'Key ' + esc(ai.key) + (ai.model ? '  |  ' + esc(ai.model) : '') : 'Uses Google Gemini AI to understand every card design, logo, colour and language (English, Telugu, Hindi, Tamil...).'}</small></div></div>
      ${ai.on ? '' : `<div class="card"><div class="card-h">Turn it on (free, 2 minutes)</div><ol class="steps">
        <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener"><b>aistudio.google.com/apikey</b></a> and sign in with your Google account.</li>
        <li>Tap <b>Create API key</b> (accept the terms if asked). Choose any project or let it create one.</li>
        <li>Copy the key (it starts with <b>AIza</b> or <b>AQ.</b>) and paste it below.</li></ol></div>`}
      <div class="form-sec"><div class="fld"><label>${ai.on ? 'Replace the key' : 'Gemini API key'}</label><div class="inp"><input id="ssKey" type="password" autocomplete="off" placeholder="AIza... or AQ...." spellcheck="false"></div></div>
        <button class="btn primary block" id="ssSave">${ic('check')} Save and test</button>
        ${ai.on ? `<button class="btn danger block" id="ssOff" style="margin-top:10px">${ic('power')} Turn off Smart scan</button>` : ''}</div>
      <div class="alert info">${ic('shield-check')}<div>The key is kept only in your Google Apps Script (not in the sheet, not on this phone). Card photos are sent to Google Gemini only when you scan. The free plan has a daily limit (enough for many cards a day); when it is used up, the phone reader is used instead. On the free plan Google may use the photos to improve its AI.</div></div>
      <div class="small muted" style="margin:4px 2px">Without Smart scan, cards are read on the phone (works offline after the first time, but struggles with fancy designs).</div>`);
    $('#ssSave').onclick = async () => {
      const key = $('#ssKey').value.trim(); if (!key) return toast('Paste the API key', 'err');
      try { await api('setAiKey', { key }); await I().ensurePriv(true); toast('Smart scan is on'); FT.router(); } catch (e) { toast(e.message, 'err'); }
    };
    const off = $('#ssOff'); if (off) off.onclick = async () => { if (!await confirmBox('Turn off Smart scan?', 'Cards will be read on the phone instead.', { ok: 'Turn off', danger: true })) return; try { await api('setAiKey', { key: '' }); await I().ensurePriv(true); toast('Smart scan turned off'); FT.router(); } catch (e) { toast(e.message, 'err'); } };
  }

  /* =====================================================================
   * MY BUSINESS CARD
   * ===================================================================== */
  // Public profile links only; phone and email come from your own settings, never from the code.
  const MY_DEFAULTS = { name: 'G. Krishna Teja', title: 'Integrated M.Sc. Biotechnology | VIT Vellore', company: '', phone: '', email: '', website: 'https://gkrishnateja.vercel.app',
    linkedin: 'linkedin.com/in/gkrishnateja', github: 'github.com/krishnathejaofficial', instagram: 'https://www.instagram.com/krishna_theja_reddy', facebook: 'https://www.facebook.com/share/16RTshSy8n/',
    address: '', color: '#6D28D9', qr: 'vcard' };
  const MY_THEMES = [['#6D28D9', '#C084FC'], ['#0F766E', '#2DD4BF'], ['#1E3A8A', '#60A5FA'], ['#9D174D', '#F472B6'], ['#111827', '#6B7280'], ['#9A3412', '#FB923C']];
  const myTheme = c => MY_THEMES.find(t => t[0] === c) || MY_THEMES[0];
  function myCard() {
    const pr = I().prof(), s = set();
    return Object.assign({}, MY_DEFAULTS, { phone: s.OWNER_PHONE || pr.phone || '', email: pr.email || '' }, P().myCard || {});
  }
  const myPhoto = () => P().myPhoto || 'assets/me.jpg';
  const BRAND = {
    linkedin: '<path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect width="4" height="12" x="2" y="9"/><circle cx="4" cy="4" r="2"/>',
    instagram: '<rect width="20" height="20" x="2" y="2" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" x2="17.51" y1="6.5" y2="6.5"/>',
    facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
    github: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>'
  };
  const icn = n => BRAND[n] ? `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${BRAND[n]}</svg>` : ic(n);
  const LINKS = [['phone', 'phone', 'Call'], ['whatsapp', 'message-circle', 'WhatsApp'], ['email', 'mail', 'Email'], ['linkedin', 'linkedin', 'LinkedIn'], ['instagram', 'instagram', 'Instagram'], ['facebook', 'facebook', 'Facebook'], ['github', 'github', 'GitHub'], ['website', 'globe', 'Portfolio']];
  const linkOf = (m, k) => {
    if (k === 'phone') return m.phone ? 'tel:' + telOf(m.phone) : '';
    if (k === 'whatsapp') return m.phone ? waLink(m.phone, 'Hello ' + m.name + ',') : '';
    if (k === 'email') return m.email ? 'mailto:' + m.email : '';
    return m[k] ? href(m[k]) : '';
  };
  const qrCard = m => vcard(Object.assign({}, m, { notes: '', github: '', instagram: '', facebook: '', address: '' }));
  function myQrText(m) { return m.qr === 'link' && m.website ? href(m.website) : qrCard(m); }
  function qrSvgCanvas(text, size, fg) {
    const qr = window.qrcode(0, 'M'); qr.addData(unescape(encodeURIComponent(text))); qr.make();
    const n = qr.getModuleCount(), pad = 3, cell = Math.floor(size / (n + pad * 2)), W = cell * (n + pad * 2);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = W; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, W); x.fillStyle = fg || '#111827';
    for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (qr.isDark(r, cc)) x.fillRect((cc + pad) * cell, (r + pad) * cell, cell, cell);
    return cv;
  }

  function viewMyCard() {
    if (!guard('My business card')) return;
    const m = myCard(), t = myTheme(m.color);
    S.mcTab = S.mcTab || 'card';
    setTop('My business card', { back: '#/more', sub: 'Share your card instantly', actions: [['pencil', 'nav:#/mycard-edit']] });
    const missing = !m.phone || !m.email;
    view(`<div class="seg mc-tabs" id="mcTabs">${[['card', 'id-card', 'Digital card'], ['qr', 'qr-code', 'QR code'], ['info', 'contact-round', 'Contact info']].map(x => `<button type="button" data-v="${x[0]}" class="${S.mcTab === x[0] ? 'on' : ''}">${ic(x[1])} ${x[2]}</button>`).join('')}</div>
      ${missing ? `<div class="alert warn">${ic('circle-alert')}<div>Add your ${!m.phone && !m.email ? 'phone and email' : !m.phone ? 'phone' : 'email'} once. <a href="#/mycard-edit">Edit card</a></div></div>` : ''}
      <div id="mcBody"></div>`);
    const body = () => {
      if (S.mcTab === 'card') {
        $('#mcBody').innerHTML = `<div class="my-card" style="--m1:${t[0]};--m2:${t[1]}"><div class="mc-bg"></div>
            <img class="mc-photo" src="${esc(myPhoto())}" alt="${esc(m.name)}">
            <div class="mc-name">${esc(m.name)}</div><div class="mc-title">${esc(m.title)}</div>${m.company ? `<div class="mc-co">${esc(m.company)}</div>` : ''}
            <div class="mc-links">${LINKS.filter(l => linkOf(m, l[0])).map(l => `<a href="${esc(linkOf(m, l[0]))}" target="_blank" rel="noopener" aria-label="${l[2]}">${icn(l[1])}</a>`).join('')}</div>
            <div class="mc-lines">${m.phone ? `<div>${ic('phone')}${esc(fmtPhone(m.phone))}</div>` : ''}${m.email ? `<div>${ic('mail')}${esc(m.email)}</div>` : ''}${m.website ? `<div>${ic('globe')}${esc(String(m.website).replace(/^https?:\/\//, ''))}</div>` : ''}${m.address ? `<div>${ic('map-pin')}${esc(m.address)}</div>` : ''}</div></div>
          <div class="btn-grid" style="margin-top:12px"><button class="btn primary" data-act="mcImg">${ic('image')} Share card image</button><button class="btn outline" data-act="mcVcf">${ic('user-plus')} Share contact (.vcf)</button>
            <button class="btn wa" data-act="mcWa">${ic('message-circle')} Send on WhatsApp</button><button class="btn outline" data-act="mcDl">${ic('download')} Download image</button></div>`;
      } else if (S.mcTab === 'qr') {
        $('#mcBody').innerHTML = `<div class="card mc-qr"><div class="seg" id="mcQrT"><button type="button" data-v="vcard" class="${m.qr !== 'link' ? 'on' : ''}">${ic('contact-round')} Save my contact</button><button type="button" data-v="link" class="${m.qr === 'link' ? 'on' : ''}">${ic('globe')} Portfolio link</button></div>
            <div class="mc-qr-box" style="--m1:${t[0]}"><div id="mcQr"></div><b>${esc(m.name)}</b><small>${m.qr === 'link' ? 'Scan to open my portfolio' : 'Scan with the phone camera to save my contact'}</small></div>
            <div class="btn-grid"><button class="btn primary" data-act="mcQrShare">${ic('share-2')} Share QR</button><button class="btn outline" data-act="mcQrDl">${ic('download')} Download QR</button></div></div>`;
        try { $('#mcQr').appendChild(qrSvgCanvas(myQrText(m), 560, t[0])); } catch (e) { $('#mcQr').textContent = 'QR library failed to load.'; }
        $('#mcQrT').onclick = async e => { const b = e.target.closest('button'); if (!b || b.dataset.v === m.qr) return; m.qr = b.dataset.v; saveMy(m, true).catch(() => {}); body(); icons(); };
      } else {
        const rows = [['Name', m.name], ['Title', m.title], ['Company', m.company], ['Email', m.email], ['Phone', m.phone ? fmtPhone(m.phone) : ''], ['LinkedIn', m.linkedin], ['Portfolio', m.website], ['GitHub', m.github], ['Instagram', m.instagram], ['Facebook', m.facebook], ['Address', m.address]].filter(r => r[1]);
        $('#mcBody').innerHTML = `<div class="mc-info">${rows.map(r => `<div class="mci-row"><label>${r[0]}</label><span>${esc(r[1])}</span><button class="mini" data-act="bcCopy" data-v="${esc(r[1])}" aria-label="Copy ${r[0]}">${ic('copy')}</button></div>`).join('')}</div>
          <button class="btn outline block" data-act="bcCopy" data-v="${esc(myText(m))}" style="margin-top:10px">${ic('copy')} Copy all</button>`;
      }
      icons();
    };
    $('#mcTabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; S.mcTab = b.dataset.v; $$('#mcTabs button').forEach(x => x.classList.toggle('on', x === b)); body(); };
    body();
  }
  const myText = m => [m.name, m.title, m.company, m.phone ? 'Phone: ' + fmtPhone(m.phone) : '', m.email ? 'Email: ' + m.email : '', m.website ? 'Portfolio: ' + href(m.website) : '', m.linkedin ? 'LinkedIn: ' + href(m.linkedin) : '', m.github ? 'GitHub: ' + href(m.github) : '', m.instagram ? 'Instagram: ' + href(m.instagram) : '', m.facebook ? 'Facebook: ' + href(m.facebook) : ''].filter(Boolean).join('\n');
  async function saveMy(m, silent) { await api('savePrivate', { key: 'MY_CARD', value: m }, { silent: true }); if (!silent) toast('Card saved'); }

  // Card picture (1200 x 700) for sharing: photo, name, contact lines and a QR to save the contact.
  async function myCardImage(m) {
    const t = myTheme(m.color), W = 1200, H = 700, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'), font = '"Plus Jakarta Sans", Arial, sans-serif';
    try { await document.fonts.load('800 40px "Plus Jakarta Sans"'); } catch (e) {}
    const rr = (X, Y, w, h, r) => { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + w, Y, X + w, Y + h, r); x.arcTo(X + w, Y + h, X, Y + h, r); x.arcTo(X, Y + h, X, Y, r); x.arcTo(X, Y, X + w, Y, r); x.closePath(); };
    rr(0, 0, W, H, 40); x.save(); x.clip();
    const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, t[0]); g.addColorStop(1, '#0B0B1A'); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.globalAlpha = 0.22; x.fillStyle = t[1]; x.beginPath(); x.arc(W - 120, 80, 260, 0, 7); x.fill(); x.beginPath(); x.arc(60, H + 40, 220, 0, 7); x.fill(); x.globalAlpha = 1;
    const img = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = myPhoto(); });
    const cx = 190, cy = 230, r = 120;
    x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cy, r + 8, 0, 7); x.fill();
    if (img) { x.save(); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.clip(); x.drawImage(img, cx - r, cy - r, r * 2, r * 2); x.restore(); }
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic';
    const fit = (txt, size, wt, maxW) => { let s = size; do { x.font = `${wt} ${s}px ${font}`; s -= 2; } while (x.measureText(txt).width > maxW && s > 14); };
    fit(m.name, 60, 800, 520); x.fillText(m.name, 360, 200);
    x.fillStyle = 'rgba(255,255,255,.82)'; fit(m.title, 28, 500, 520); x.fillText(m.title, 360, 248);
    if (m.company) { fit(m.company, 26, 600, 520); x.fillText(m.company, 360, 290); }
    const lines = [['Phone', m.phone ? fmtPhone(m.phone) : ''], ['Email', m.email], ['Web', String(m.website || '').replace(/^https?:\/\//, '')], ['LinkedIn', String(m.linkedin || '').replace(/^https?:\/\/(www\.)?/, '')], ['GitHub', String(m.github || '').replace(/^https?:\/\/(www\.)?/, '')]].filter(l => l[1]);
    let y = 420;
    lines.forEach(l => { x.fillStyle = t[1]; x.font = `700 20px ${font}`; x.fillText(l[0].toUpperCase(), 80, y); x.fillStyle = '#fff'; fit(l[1], 28, 600, 560); x.fillText(l[1], 230, y); y += 52; });
    const q = qrSvgCanvas(qrCard(m), 300, '#111827');
    x.fillStyle = '#fff'; rr(W - 390, H - 400, 320, 320, 26); x.fill(); x.drawImage(q, W - 380, H - 390, 300, 300);
    x.fillStyle = 'rgba(255,255,255,.8)'; x.font = `600 20px ${font}`; x.textAlign = 'center'; x.fillText('Scan to save my contact', W - 230, H - 44); x.textAlign = 'left';
    x.restore();
    return new Promise(res => cv.toBlob(res, 'image/png'));
  }

  function viewMyCardEdit() {
    if (!guard('My business card')) return;
    const m = myCard();
    setTop('Edit my card', { back: '#/mycard' });
    const f = (k, l, t, ph) => `<div class="fld"><label>${l}</label><div class="inp"><input id="mc_${k}" data-k="${k}" type="${t || 'text'}" value="${esc(m[k] || '')}" placeholder="${esc(ph || '')}"></div></div>`;
    view(`<div class="form-sec editing"><div class="mc-photo-edit"><img id="mcPh" src="${esc(myPhoto())}" alt=""><div class="btn-grid">
          <label class="btn outline">${ic('camera')} Change photo<input type="file" accept="image/*" id="mcFile" hidden></label>
          <button type="button" class="btn outline" id="mcPhReset" ${P().myPhoto ? '' : 'disabled'}>${ic('rotate-ccw')} Default photo</button></div></div>
        ${f('name', 'Name')}${f('title', 'Title / role', 'text', 'e.g. Integrated M.Sc. Biotechnology | VIT Vellore')}${f('company', 'Company / organisation (optional)')}
        <div class="grid2">${f('phone', 'Phone', 'tel')}${f('email', 'Email', 'email')}</div>
        ${f('website', 'Portfolio / website', 'url')}${f('linkedin', 'LinkedIn')}${f('github', 'GitHub')}${f('instagram', 'Instagram')}${f('facebook', 'Facebook')}
        <div class="fld"><label>Address (optional)</label><div class="inp"><input id="mc_address" data-k="address" value="${esc(m.address || '')}"></div></div>
        <label class="fl">Card colour</label><div class="color-row" id="mcCol">${MY_THEMES.map(t => `<button type="button" class="sw ${t[0] === m.color ? 'on' : ''}" style="background:linear-gradient(135deg,${t[0]},${t[1]})" data-v="${t[0]}"></button>`).join('')}</div></div>
      <button class="btn primary block lg" id="mcSave">${ic('check')} Save my card</button>`);
    $('#mcCol').onclick = e => { const b = e.target.closest('.sw'); if (!b) return; $$('#mcCol .sw').forEach(x => x.classList.toggle('on', x === b)); m.color = b.dataset.v; };
    $('#mcFile').onchange = async e => {
      const file = e.target.files[0]; if (!file) return;
      try {
        const bmp = await createImageBitmap(file), s = Math.min(bmp.width, bmp.height), cv = document.createElement('canvas'); cv.width = cv.height = 420;
        cv.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 420, 420);
        let q = 0.85, d; do { d = cv.toDataURL('image/jpeg', q); q -= 0.1; } while (d.length > 58000 && q > 0.3);
        await api('savePrivate', { key: 'MY_PHOTO', value: d }); $('#mcPh').src = d; $('#mcPhReset').disabled = false; toast('Photo saved');
      } catch (er) { toast(er.message, 'err'); }
    };
    $('#mcPhReset').onclick = async () => { try { await api('savePrivate', { key: 'MY_PHOTO', value: '' }); $('#mcPh').src = 'assets/me.jpg'; $('#mcPhReset').disabled = true; toast('Default photo used'); } catch (e) { toast(e.message, 'err'); } };
    $('#mcSave').onclick = async () => {
      $$('[data-k]').forEach(el => { m[el.dataset.k] = el.value.trim(); });
      if (!m.name) return toast('Enter your name', 'err');
      if (m.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.email)) return toast('Email looks invalid', 'err');
      try { await api('savePrivate', { key: 'MY_CARD', value: m }); toast('Card saved'); location.hash = '#/mycard'; } catch (e) { toast(e.message, 'err'); }
    };
  }

  /* =====================================================================
   * SAVED PLACES
   * ===================================================================== */
  const CATS = [['Home', 'house', '#2563EB'], ['Office', 'building-2', '#4F46E5'], ['Client', 'handshake', '#0F766E'], ['Shop', 'store', '#EA580C'], ['Bank', 'landmark', '#0369A1'],
    ['Hospital', 'hospital', '#DC2626'], ['Food', 'utensils', '#CA8A04'], ['Hotel', 'bed-double', '#7C3AED'], ['Temple', 'flower-2', '#DB2777'], ['Travel', 'plane', '#0891B2'], ['Other', 'map-pin', '#475569']];
  const cat = n => CATS.find(c => c[0] === n) || CATS[CATS.length - 1];
  const placeUrl = p => mapsUrl(p.location, p.mapUrl, p.address);

  function viewPlaces() {
    if (!guard('Saved places')) return;
    S.plF = S.plF || 'All'; S.plSort = S.plSort || (lastPos ? 'near' : 'recent');
    const all = P().places.slice();
    setTop('Saved places', { back: '#/more', sub: all.length + ' saved', actions: [['plus', 'nav:#/place-edit/new']] });
    view(`<div class="map-big" id="plMap"><div class="map-ph">${ic('map')} Loading map...</div></div>
      <div class="btn-grid" style="margin:12px 0"><button class="btn primary" data-act="plQuick">${ic('locate-fixed')} Save this location</button><button class="btn outline" data-act="nav" data-to="#/place-edit/new">${ic('pencil-line')} Save with details</button></div>
      <div class="searchbar">${ic('search')}<input id="plQ" type="search" placeholder="Search name, address, notes" value="${esc(S.plQ || '')}"></div>
      <div class="fchips">${['All'].concat(CATS.map(c => c[0]).filter(n => all.some(p => p.category === n))).map(f => `<button class="fchip ${S.plF === f ? 'on' : ''}" data-act="plF" data-v="${f}">${f}</button>`).join('')}
        <select id="plSort" class="fchip-sel"><option value="near">Nearest</option><option value="recent">Recent</option><option value="az">A-Z</option></select></div>
      <div id="plL"></div>`);
    $('#plSort').value = S.plSort;
    let mapObj = null;
    const draw = () => {
      const q = lc($('#plQ').value); S.plQ = $('#plQ').value;
      const l = all.filter(p => (S.plF === 'All' || p.category === S.plF) && (!q || lc([p.name, p.address, p.notes, p.category].join(' ')).indexOf(q) >= 0));
      const here = lastPos && lastPos.location;
      l.forEach(p => { p._d = here ? dist(here, p.location) : null; });
      l.sort({ near: (a, b) => (a._d == null ? 1e9 : a._d) - (b._d == null ? 1e9 : b._d), recent: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt)), az: (a, b) => lc(a.name).localeCompare(lc(b.name)) }[S.plSort]);
      $('#plL').innerHTML = l.length ? `<div class="card"><div class="list">${l.map(p => { const k = cat(p.category); return `<div class="li pl-row"><button class="pl-main" data-act="nav" data-to="#/place/${esc(p.id)}"><span class="pi-ic" style="background:${k[2]}1f;color:${k[2]}">${ic(k[1])}</span>
          <div class="li-main"><b>${esc(p.name)}${p.favorite ? ` <span class="star on">${ic('star')}</span>` : ''}</b><small>${esc(p.address || p.location || 'Maps link')}</small></div>${p._d != null ? `<small class="pl-d">${km(p._d)}</small>` : ''}</button>
          <a class="mini wide" href="${esc(dirUrl(p.location, p.mapUrl, p.address))}" target="_blank" rel="noopener" aria-label="Directions">${ic('navigation')}</a></div>`; }).join('')}</div></div>`
        : `<div class="card">${emptyState('map-pinned', all.length ? 'No places match' : 'No saved places yet', 'Tap "Save this location" wherever you are: a client office, a shop, a parking spot.')}</div>`;
      icons();
      const pts = l.map(p => ({ ll: ll(p.location), color: cat(p.category)[2], icon: cat(p.category)[1], popup: `<b>${esc(p.name)}</b><br><a href="#/place/${esc(p.id)}">Open</a> | <a href="${esc(dirUrl(p.location, p.mapUrl, p.address))}" target="_blank" rel="noopener">Directions</a>` }))
        .concat(P().cards.filter(c => ll(c.location) && S.plF === 'All').map(c => ({ ll: ll(c.location), color: '#AD1457', icon: 'contact-round', popup: `<b>${esc(c.name || c.company)}</b><br>Business card<br><a href="#/card/${esc(c.id)}">Open card</a>` })));
      const el = $('#plMap');
      if (mapObj) { mapObj.map.remove(); mapObj = null; }
      el.innerHTML = '';
      mapIn(el, pts, { me: here, zoom: 14 }).then(m => { mapObj = m; }).catch(() => { el.innerHTML = `<div class="map-ph">${ic('map')} Map needs internet</div>`; icons(); });
    };
    $('#plQ').oninput = () => { clearTimeout(S.plT); S.plT = setTimeout(draw, 300); };
    $('#plSort').onchange = e => { S.plSort = e.target.value; draw(); };
    draw();
    if (!lastPos || Date.now() - lastPos.at > 5 * 60000) getPos().then(p => { rememberPos(p); if (location.hash === '#/places') draw(); }).catch(() => {});
  }

  function viewPlace(id) {
    if (!guard('Place')) return;
    const p = P().places.find(x => x.id === id);
    if (!p) { setTop('Place', { back: '#/places' }); view(`<div class="card">${emptyState('map-pinned', 'Place not found', '')}</div>`); return; }
    const k = cat(p.category), u = placeUrl(p), card = p.cardId && P().cards.find(c => c.id === p.cardId);
    const d = lastPos ? dist(lastPos.location, p.location) : null;
    setTop(p.name, { back: '#/places', sub: p.category, actions: [['pencil', 'nav:#/place-edit/' + p.id]] });
    view(`<div class="map-big" id="pMap">${ll(p.location) ? '' : `<div class="map-ph">${ic('map')} ${p.mapUrl ? 'Saved as a Google Maps link' : 'Saved by address'}</div>`}</div>
      <div class="card"><div class="pl-head"><span class="pi-ic" style="background:${k[2]}1f;color:${k[2]}">${ic(k[1])}</span><div><b>${esc(p.name)}</b><small>${esc(p.category)}${d != null ? '  |  ' + km(d) + ' from you' : ''}</small></div></div>
        ${p.address ? `<div class="small" style="margin-top:10px">${esc(p.address)}</div>` : ''}
        <dl class="kv" style="margin-top:10px">${p.location ? `<div><dt>Coordinates</dt><dd>${esc(p.location)}</dd></div>` : ''}${p.accuracy ? `<div><dt>Accuracy</dt><dd>about ${p.accuracy} m</dd></div>` : ''}${p.visitedAt ? `<div><dt>Visited</dt><dd>${fd(p.visitedAt)}</dd></div>` : ''}${card ? `<div><dt>Business card</dt><dd><a href="#/card/${esc(card.id)}">${esc(card.name || card.company)}</a></dd></div>` : ''}</dl></div>
      <div class="btn-grid"><a class="btn primary" href="${esc(dirUrl(p.location, p.mapUrl, p.address))}" target="_blank" rel="noopener">${ic('navigation')} Directions</a><a class="btn outline" href="${esc(u)}" target="_blank" rel="noopener">${ic('map')} Open in Google Maps</a>
        <button class="btn outline" data-act="bcCopy" data-v="${esc(u)}">${ic('copy')} Copy link</button><button class="btn wa" data-act="plWa" data-id="${esc(p.id)}">${ic('message-circle')} WhatsApp</button>
        <button class="btn outline" data-act="plShare" data-id="${esc(p.id)}">${ic('share-2')} Share</button>${p.photoId ? `<button class="btn outline" data-act="bcPhoto" data-id="${esc(p.photoId)}">${ic('image')} Photo</button>` : ''}</div>
      ${p.notes ? `<div class="card"><div class="card-h">Notes</div><div style="white-space:pre-wrap">${esc(p.notes)}</div></div>` : ''}
      <button class="btn danger block" style="margin-top:12px" data-act="plDel" data-id="${esc(p.id)}">${ic('trash-2')} Delete place</button>`);
    if (ll(p.location)) mapIn($('#pMap'), [{ ll: ll(p.location), color: k[2], icon: k[1] }], { me: lastPos && lastPos.location, zoom: 16 }).catch(() => {});
  }
  const placeText = p => `${p.name}${p.address ? '\n' + p.address : ''}\n${placeUrl(p)}`;

  function viewPlaceEdit(id) {
    if (!guard('Place')) return;
    const cur = id === 'new' ? null : P().places.find(x => x.id === id);
    if (id !== 'new' && !cur) { location.hash = '#/places'; return; }
    const seed = S.placeSeed || {}; S.placeSeed = null;
    const p = Object.assign({ name: '', category: 'Other', location: '', accuracy: 0, address: '', mapUrl: '', notes: '', visitedAt: today(), cardId: '', favorite: false, photoId: '' }, cur || {}, seed);
    let photo = null;
    setTop(cur ? 'Edit place' : 'Save a place', { back: cur ? '#/place/' + cur.id : '#/places' });
    view(`<div class="map-big" id="peMap"><div class="map-ph">${ic('locate')} Getting your location...</div></div>
      <div class="small muted" id="peSt" style="margin:8px 2px">Drag the pin or tap the map to fix the exact spot.</div>
      <div class="form-sec editing">
        <div class="btn-grid"><button type="button" class="btn outline" id="peNow">${ic('locate-fixed')} Use current location</button><button type="button" class="btn outline" id="peCopy">${ic('copy')} Copy Maps link</button></div>
        <div class="fld" style="margin-top:8px"><label>Or paste a Google Maps link / coordinates</label><div class="inp"><input id="pePaste" placeholder="https://maps.app.goo.gl/... or 13.08, 80.27"></div></div>
        <div class="fld"><label>Name *</label><div class="inp"><input id="peN" maxlength="150" value="${esc(p.name)}" placeholder="e.g. Ravi Traders office"></div></div>
        <label class="fl">Category</label><div class="pcat-grid" id="peC">${CATS.map(c => `<button type="button" data-v="${c[0]}" class="${c[0] === p.category ? 'on' : ''}" style="--cc:${c[2]}">${ic(c[1])}<span>${c[0]}</span></button>`).join('')}</div>
        <div class="fld"><label>Address</label><div class="inp"><textarea id="peA" rows="2" placeholder="Filled from the map">${esc(p.address)}</textarea></div></div>
        <div class="grid2"><div class="fld"><label>Visited on</label><div class="inp"><input id="peV" type="date" value="${esc(p.visitedAt)}"></div></div>
          <div class="fld"><label>Business card</label><div class="inp"><select id="peCard"><option value="">None</option>${P().cards.slice().sort((a, b) => lc(a.name || a.company).localeCompare(lc(b.name || b.company))).map(c => `<option value="${esc(c.id)}" ${c.id === p.cardId ? 'selected' : ''}>${esc(c.name || c.company)}${c.name && c.company ? ' (' + esc(c.company) + ')' : ''}</option>`).join('')}</select></div></div></div>
        <div class="fld"><label>Notes</label><div class="inp"><textarea id="peNo" rows="3" placeholder="Landmark, floor, parking, timings">${esc(p.notes)}</textarea></div></div>
        <div class="rcpt-row"><label class="btn sm outline">${ic('camera')} <span id="pePhL">${p.photoId ? 'Replace photo' : 'Add a photo'}</span><input type="file" accept="image/*" capture="environment" id="pePh" hidden></label></div>
        <div class="switch-row"><div><b>Favourite</b></div><label class="switch"><input type="checkbox" id="peF" ${p.favorite ? 'checked' : ''}><span></span></label></div></div>
      <button class="btn primary block lg" id="peSave">${ic('check')} Save place</button>`);
    let mobj = null;
    const setMap = () => {
      const el = $('#peMap'), pt = ll(p.location);
      if (!pt) { if (!mobj) el.innerHTML = `<div class="map-ph">${ic('map-pin-off')} ${p.mapUrl ? 'Saved as a Maps link' : 'No location yet'}</div>`; icons(); return; }
      if (mobj) { mobj.markers[0].setLatLng(pt); mobj.map.setView(pt, Math.max(mobj.map.getZoom(), 16)); return; }
      el.innerHTML = '';
      mapIn(el, [{ ll: pt, color: cat(p.category)[2], icon: cat(p.category)[1] }], { drag: true, zoom: 17 }).then(m => {
        if (!m) return; mobj = m;
        const moved = async ll2 => { p.location = ll2.lat.toFixed(6) + ',' + ll2.lng.toFixed(6); p.mapUrl = ''; p.accuracy = 0; $('#peSt').textContent = 'Pin moved to ' + p.location; const g = await reverse(p.location); if (g) $('#peA').value = g.address; };
        m.markers[0].on('dragend', ev => moved(ev.target.getLatLng()));
        m.map.on('click', ev => { m.markers[0].setLatLng(ev.latlng); moved(ev.latlng); });
      }).catch(() => { el.innerHTML = `<div class="map-ph">${ic('map')} Map needs internet. The location is still saved.</div>`; icons(); });
    };
    const fill = async (loc, acc) => {
      p.location = loc; p.accuracy = acc || 0; p.mapUrl = ''; setMap();
      $('#peSt').textContent = acc ? `Location found (accuracy about ${acc} m). Drag the pin if needed.` : 'Location set.';
      const g = await reverse(loc);
      if (g) { if (!$('#peA').value.trim() || !cur) $('#peA').value = g.address; if (!$('#peN').value.trim() && g.name) $('#peN').value = g.name; }
    };
    const now = async () => { $('#peSt').textContent = 'Getting your location...'; try { const g = await getPos(); rememberPos(g); await fill(g.location, g.acc); } catch (e) { $('#peSt').textContent = e.message; setMap(); } };
    $('#peNow').onclick = now;
    $('#peCopy').onclick = () => { const u = placeUrl(Object.assign({}, p, { address: $('#peA').value })); if (u) copyText(u); else toast('No location yet', 'err'); };
    $('#pePaste').oninput = e => { const r = parseLoc(e.target.value); if (r.location) fill(r.location, 0); else if (r.url) { p.location = ''; p.mapUrl = r.url; $('#peSt').textContent = 'Maps link saved. (Short links cannot show on this map, but open fine in Google Maps.)'; setMap(); } };
    $('#peC').onclick = e => { const b = e.target.closest('button'); if (!b) return; p.category = b.dataset.v; $$('#peC button').forEach(x => x.classList.toggle('on', x === b)); if (mobj) { mobj.map.remove(); mobj = null; setMap(); } };
    $('#pePh').onchange = async e => { const file = e.target.files[0]; if (!file) return; try { photo = await FT.photoData(file); $('#pePhL').textContent = 'Photo ready'; } catch (er) { toast(er.message, 'err'); } };
    if (cur || p.location || p.mapUrl) setMap(); else now();
    $('#peSave').onclick = async () => {
      const it = Object.assign({}, p, { id: cur ? cur.id : '', name: $('#peN').value.trim(), address: $('#peA').value.trim(), notes: $('#peNo').value.trim(), visitedAt: $('#peV').value, cardId: $('#peCard').value, favorite: $('#peF').checked });
      if (!it.name) return toast('Give the place a name', 'err');
      if (!it.location && !it.mapUrl && !it.address) return toast('Add the location first', 'err');
      try {
        let r = await I().saveItem('place', it, '');
        const pid = cur ? cur.id : r.id;
        if (photo) { const fr = await api('saveFile', { kind: 'place', refId: pid, name: 'photo', data: photo }); if (it.photoId) api('deleteFile', { id: it.photoId }, { silent: true }).catch(() => {}); await I().saveItem('place', Object.assign(it, { id: pid, photoId: fr.id }), ''); }
        toast('Place saved'); location.hash = '#/place/' + pid;
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  // One tap: save where you are now, with the name from the map.
  async function quickPlace() {
    toast('Getting your location...');
    try {
      const g = await getPos(); rememberPos(g);
      const rv = await reverse(g.location);
      const name = (rv && rv.name) || 'Saved place ' + fds(today());
      const r = await I().saveItem('place', { name, category: 'Other', location: g.location, accuracy: g.acc, address: rv ? rv.address : '', visitedAt: today() }, 'Location saved');
      location.hash = '#/place/' + r.id;
    } catch (e) { toast(e.message, 'err'); }
  }

  /* ---------------- actions ---------------- */
  FT.act({
    bcF: el => { S.bcF = el.dataset.v; viewCards(); icons(); },
    bcScan: () => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
      inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { S.bcScanPhoto = await FT.photoData(f); S.bcScanHi = await scanCopy(f).catch(() => null); LS.del(draftKey); if (location.hash === '#/card-edit/new') FT.router(); else location.hash = '#/card-edit/new'; } catch (e) { toast(e.message, 'err'); } };
      inp.click();
    },
    bcCopy: el => copyText(el.dataset.v),
    bcPhoto: el => FT.viewFile(el.dataset.id, 'Photo'),
    bcVcf: (el, e) => { if (e) e.preventDefault(); const c = P().cards.find(x => x.id === el.dataset.id); if (c) shareVcf(c); },
    bcShare: async el => {
      const c = P().cards.find(x => x.id === el.dataset.id); if (!c) return;
      if (navigator.share) { try { await navigator.share({ title: c.name || c.company, text: cardText(c) }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      copyText(cardText(c));
    },
    bcShareLoc: async el => {
      const c = P().cards.find(x => x.id === el.dataset.id); if (!c) return; const u = mapsUrl(c.location, c.mapUrl, c.locAddress), t = (c.name || c.company) + ' - location\n' + (c.locAddress ? c.locAddress + '\n' : '') + u;
      if (navigator.share) { try { await navigator.share({ text: t }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      window.open(waLink('', t), '_blank');
    },
    bcToPlace: el => { const c = P().cards.find(x => x.id === el.dataset.id); if (!c) return; S.placeSeed = { name: c.company || c.name, category: 'Client', location: c.location, mapUrl: c.mapUrl, address: c.locAddress || c.address, cardId: c.id, visitedAt: c.metAt || today() }; location.hash = '#/place-edit/new'; },
    bcFav: async el => { const c = P().cards.find(x => x.id === el.dataset.id); if (!c) return; try { await I().saveItem('card', Object.assign({}, c, { favorite: !c.favorite }), c.favorite ? 'Removed from favourites' : 'Added to favourites'); FT.router(); } catch (e) { toast(e.message, 'err'); } },
    bcDel: async el => { try { if (await I().delItem('card', el.dataset.id, 'business card')) location.hash = '#/cards'; } catch (e) { toast(e.message, 'err'); } },
    mcVcf: async () => { const m = myCard(); shareVcf(m, await imgData(myPhoto())); },
    mcWa: () => window.open(waLink('', myText(myCard())), '_blank'),
    mcImg: async () => {
      try {
        const m = myCard(), blob = await myCardImage(m), file = new File([blob], m.name.replace(/[^\w]+/g, '_') + '_card.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text: myText(m) }); return; } catch (e) { if (e.name === 'AbortError') return; } }
        downloadBlob(file, file.name);
      } catch (e) { toast(e.message, 'err'); }
    },
    mcDl: async () => { try { const m = myCard(); downloadBlob(await myCardImage(m), m.name.replace(/[^\w]+/g, '_') + '_card.png'); } catch (e) { toast(e.message, 'err'); } },
    mcQrDl: () => { const cv = $('#mcQr canvas'); if (cv) cv.toBlob(b => downloadBlob(b, 'my_qr.png')); },
    mcQrShare: () => {
      const cv = $('#mcQr canvas'); if (!cv) return;
      cv.toBlob(async b => { const f = new File([b], 'my_qr.png', { type: 'image/png' }); if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } } downloadBlob(f, f.name); });
    },
    plQuick: quickPlace,
    plF: el => { S.plF = el.dataset.v; viewPlaces(); icons(); },
    plWa: el => { const p = P().places.find(x => x.id === el.dataset.id); if (p) window.open(waLink('', placeText(p)), '_blank'); },
    plShare: async el => {
      const p = P().places.find(x => x.id === el.dataset.id); if (!p) return;
      if (navigator.share) { try { await navigator.share({ title: p.name, text: placeText(p) }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      copyText(placeText(p));
    },
    plDel: async el => { try { if (await I().delItem('place', el.dataset.id, 'place')) location.hash = '#/places'; } catch (e) { toast(e.message, 'err'); } }
  });

  FT.route(/^#\/cards$/, viewCards);
  FT.route(/^#\/card\/(.+)$/, viewCard);
  FT.route(/^#\/card-edit\/(.+)$/, viewCardEdit);
  FT.route(/^#\/smartscan$/, viewSmartScan);
  FT.route(/^#\/mycard$/, viewMyCard);
  FT.route(/^#\/mycard-edit$/, viewMyCardEdit);
  FT.route(/^#\/places$/, viewPlaces);
  FT.route(/^#\/place\/(.+)$/, viewPlace);
  FT.route(/^#\/place-edit\/(.+)$/, viewPlaceEdit);
  FT.nav({ smartscan: 'more', cards: 'more', card: 'more', 'card-edit': 'more', mycard: 'more', 'mycard-edit': 'more', places: 'more', place: 'more', 'place-edit': 'more' });
  Object.assign(FT, { parseCardText, parseLoc, vcard, phoneRead });
});
