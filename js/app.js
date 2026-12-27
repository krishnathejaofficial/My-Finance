/* =====================================================================
 * FinTrack - Interest & Finance Collection Manager (frontend)
 * Vanilla JS single-page app. Backend: Google Apps Script web app.
 * ===================================================================== */
(function () {
  'use strict';

  /* ---------------- storage & state ---------------- */
  const CFG = window.APP_CONFIG || {};
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('ft_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ft_' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { localStorage.removeItem('ft_' + k); }
  };
  const S = {
    token: LS.get('token', null),
    role: LS.get('role', null),
    mustChange: LS.get('mustChange', false),
    db: LS.get('db', null),
    syncedAt: LS.get('syncedAt', 0),
    custFilter: 'All', custQuery: '', custSort: 'recent', remTab: 'overdue',
    charts: [], cmap: {}, pmap: {}, loading: false, lastPwd: '',
    queue: LS.get('queue', []), flushing: false, priv: LS.get('priv', null),
    locked: false, hiddenAt: 0, pin: ''
  };

  /* ---------------- languages ---------------- */
  const LANGS = ['English', 'Telugu', 'Hindi', 'Tamil'];
  const LANG_LABEL = { English: 'English', Telugu: 'తెలుగు', Hindi: 'हिंदी', Tamil: 'தமிழ்' };
  const LANG_SUFFIX = { English: '', Telugu: '_TE', Hindi: '_HI', Tamil: '_TA' };
  const DAY_I18N = {
    Telugu: ['ఆదివారం', 'సోమవారం', 'మంగళవారం', 'బుధవారం', 'గురువారం', 'శుక్రవారం', 'శనివారం'],
    Hindi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
    Tamil: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி']
  };

  // Built-in translated templates (used until edited in Settings).
  const DEFAULT_TPL = {
    "TPL_REMINDER_TE": "నమస్కారం {name} గారు,\n{business} నుండి చెల్లింపు రిమైండర్.\n\nచెల్లించవలసిన మొత్తం: {due_amount}\nగడువు తేదీ: {due_date}\nఇప్పటివరకు చెల్లించినది: {paid} / {total}\nమిగిలిన బాకీ: {balance}\n\nUPI ద్వారా చెల్లించండి: {upi}\nఆన్‌లైన్ చెల్లింపు / స్టేట్‌మెంట్: {link}\n\nధన్యవాదాలు.",
    "TPL_RECEIPT_TE": "నమస్కారం {name} గారు,\nమీ చెల్లింపు అందింది: {amount}\nతేదీ: {date} ({day}) {time}\nవిధానం: {mode}\n\nమొత్తం చెల్లించినది: {paid} / {total}\nమిగిలిన బాకీ: {balance}\n\nధన్యవాదాలు - {business}",
    "TPL_REQUEST_TE": "నమస్కారం {name} గారు,\nదయచేసి {due_amount} ను {business} కు చెల్లించండి.\nUPI ID: {upi}\nQR స్కాన్ చేయండి లేదా ఈ లింక్ తెరవండి: {link}\n\nఈ చెల్లింపు తర్వాత బాకీ: {balance_after}",
    "TPL_REMINDER_HI": "नमस्ते {name} जी,\n{business} की ओर से भुगतान अनुस्मारक।\n\nदेय राशि: {due_amount}\nदेय तिथि: {due_date}\nअब तक भुगतान: {total} में से {paid}\nशेष राशि: {balance}\n\nUPI से भुगतान करें: {upi}\nऑनलाइन भुगतान / स्टेटमेंट: {link}\n\nधन्यवाद।",
    "TPL_RECEIPT_HI": "नमस्ते {name} जी,\nआपका भुगतान प्राप्त हुआ: {amount}\nतिथि: {date} ({day}) {time}\nमाध्यम: {mode}\n\nकुल भुगतान: {total} में से {paid}\nशेष राशि: {balance}\n\nधन्यवाद - {business}",
    "TPL_REQUEST_HI": "नमस्ते {name} जी,\nकृपया {business} को {due_amount} का भुगतान करें।\nUPI ID: {upi}\nQR स्कैन करें या यह लिंक खोलें: {link}\n\nइस भुगतान के बाद शेष राशि: {balance_after}",
    "TPL_REMINDER_TA": "வணக்கம் {name},\n{business} சார்பாக கட்டண நினைவூட்டல்.\n\nசெலுத்த வேண்டிய தொகை: {due_amount}\nகடைசி தேதி: {due_date}\nஇதுவரை செலுத்தியது: {paid} / {total}\nமீதமுள்ள தொகை: {balance}\n\nUPI மூலம் செலுத்தவும்: {upi}\nஆன்லைன் கட்டணம் / அறிக்கை: {link}\n\nநன்றி.",
    "TPL_RECEIPT_TA": "வணக்கம் {name},\nஉங்கள் கட்டணம் பெறப்பட்டது: {amount}\nதேதி: {date} ({day}) {time}\nமுறை: {mode}\n\nமொத்தம் செலுத்தியது: {paid} / {total}\nமீதமுள்ள தொகை: {balance}\n\nநன்றி - {business}",
    "TPL_REQUEST_TA": "வணக்கம் {name},\nதயவுசெய்து {due_amount} தொகையை {business} நிறுவனத்திற்கு செலுத்தவும்.\nUPI ID: {upi}\nQR ஐ ஸ்கேன் செய்யவும் அல்லது இந்த இணைப்பைத் திறக்கவும்: {link}\n\nஇந்தக் கட்டணத்திற்குப் பிறகு மீதம்: {balance_after}"
  };

  /* ---------------- SHA-256 (for the device PIN) ---------------- */
  function sha256(ascii) {
    function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
    const maxWord = Math.pow(2, 32); let i, j, result = ''; const words = []; const bitLen = ascii.length * 8;
    let hash = [], k = []; let primeCounter = 0; const isComposite = {};
    for (let cand = 2; primeCounter < 64; cand++) {
      if (!isComposite[cand]) {
        for (i = 0; i < 313; i += cand) isComposite[i] = cand;
        hash[primeCounter] = (Math.pow(cand, .5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(cand, 1 / 3) * maxWord) | 0;
      }
    }
    hash = hash.slice(0, 8);
    ascii += '\x80';
    while (ascii.length % 64 - 56) ascii += '\x00';
    for (i = 0; i < ascii.length; i++) { j = ascii.charCodeAt(i); if (j >> 8) return ''; words[i >> 2] |= j << ((3 - i) % 4) * 8; }
    words[words.length] = ((bitLen / maxWord) | 0); words[words.length] = bitLen;
    for (j = 0; j < words.length;) {
      const w = words.slice(j, j += 16); const old = hash; hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2], a = hash[0], e = hash[4];
        const t1 = hash[7] + (rr(e, 6) ^ rr(e, 11) ^ rr(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] +
          (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rr(w15, 7) ^ rr(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rr(w2, 17) ^ rr(w2, 19) ^ (w2 >>> 10))) | 0);
        const t2 = (rr(a, 2) ^ rr(a, 13) ^ rr(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(t1 + t2) | 0].concat(hash); hash[4] = (hash[4] + t1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + old[i]) | 0;
    }
    for (i = 0; i < 8; i++) for (j = 3; j + 1; j--) { const b = (hash[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
    return result;
  }
  const randHex = n => Array.from(crypto.getRandomValues(new Uint8Array(n))).map(b => b.toString(16).padStart(2, '0')).join('');
  const pinHash = (pin, salt) => { let h = salt + ':' + pin; for (let i = 0; i < 3000; i++) h = sha256(h + salt); return h; };
  const b64u = buf => btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Uint8Array.from(atob(s), c => c.charCodeAt(0)); };

  /* ---------------- helpers ---------------- */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ic = (n, cls) => `<i data-lucide="${n}"${cls ? ` class="${cls}"` : ''}></i>`;
  const icons = () => { if (window.lucide) try { window.lucide.createIcons(); } catch (e) {} };
  const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const inr = n => '₹' + nf.format(r2(n));
  const compact = n => { n = Number(n) || 0; const a = Math.abs(n); if (a >= 1e7) return '₹' + r2(n / 1e7) + 'Cr'; if (a >= 1e5) return '₹' + r2(n / 1e5) + 'L'; if (a >= 1e3) return '₹' + r2(n / 1e3) + 'K'; return '₹' + r2(n); };
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const pd = s => { const p = String(s || '').split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
  const today = () => ymd(new Date());
  const addDays = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return ymd(d); };
  const addMonths = (s, n) => { const d = pd(s); const day = d.getDate(); const t = new Date(d.getFullYear(), d.getMonth() + n, 1); const dim = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate(); t.setDate(Math.min(day, dim)); return ymd(t); };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const fd = s => { if (!s) return '-'; const d = pd(s); return `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}`; };
  const fds = s => { if (!s) return '-'; const d = pd(s); return `${pad(d.getDate())} ${MON[d.getMonth()]}`; };
  const dayName = s => DAYS[pd(s).getDay()];
  const diffDays = (a, b) => Math.round((pd(b) - pd(a)) / 86400000);
  const rel = s => { if (!s) return ''; const n = diffDays(today(), s); if (n === 0) return 'Today'; if (n === 1) return 'Tomorrow'; if (n === -1) return 'Yesterday'; return n > 0 ? `in ${n} days` : `${-n} days ago`; };
  const nowTime = () => { const d = new Date(); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
  const to24 = t => { const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)?/i); if (!m) return nowTime(); let h = +m[1]; if (m[3]) { const pm = m[3].toUpperCase() === 'PM'; if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; } return pad(h) + ':' + m[2]; };
  const fdt = iso => { if (!iso) return '-'; const d = new Date(iso); if (isNaN(d)) return iso; return `${pad(d.getDate())} ${MON[d.getMonth()]} ${d.getFullYear()}, ${d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`; };
  const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const AV = ['#0F766E', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#0891B2', '#4F46E5', '#059669', '#B45309', '#BE123C'];
  const avColor = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AV[h % AV.length]; };
  const avatar = (name, cls) => `<div class="avatar ${cls || ''}" style="background:${avColor(name)}">${esc(initials(name))}</div>`;
  const isAdmin = () => S.role === 'admin';
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent);
  const normPhone = p => { let d = String(p || '').replace(/\D/g, ''); if (d.length === 11 && d[0] === '0') d = d.slice(1); if (d.length === 10) d = '91' + d; return d; };
  const waLink = (phone, text) => `https://wa.me/${phone ? normPhone(phone) : ''}?text=${encodeURIComponent(text)}`;
  const smsLink = (phone, text) => `sms:${phone || ''}${isIOS ? '&' : '?'}body=${encodeURIComponent(text)}`;
  const set = () => (S.db && S.db.settings) || {};
  // The brand name the admin set in More > Brand & business profile.
  const brandName = () => String(set().BUSINESS_NAME || '').trim() || CFG.APP_NAME || 'FinTrack';
  const STATUS_CLS = { 'Active': 'st-active', 'Due Today': 'st-due', 'Overdue': 'st-overdue', 'Completed': 'st-completed' };
  const STATUS_IC = { 'Active': 'circle-dot', 'Due Today': 'calendar-clock', 'Overdue': 'triangle-alert', 'Completed': 'circle-check' };
  const pill = st => `<span class="pill ${STATUS_CLS[st] || 'st-muted'}">${ic(STATUS_IC[st] || 'circle')}${esc(st === 'Completed' ? 'Collected' : st)}</span>`;
  const MODE_IC = { Cash: ['banknote', 'c-green'], UPI: ['smartphone', 'c-indigo'], Bank: ['landmark', 'c-blue'], Cheque: ['file-text', 'c-violet'], Other: ['wallet', 'c-teal'], Waiver: ['badge-percent', 'c-amber'] };

  function emptyState(icon, title, text, btn) {
    return `<div class="empty"><div class="ei">${ic(icon)}</div><b>${esc(title)}</b><div class="small">${esc(text || '')}</div>${btn || ''}</div>`;
  }

  /* ---------------- loan maths (mirrors backend) ---------------- */
  function schedule(c) {
    if (c.interestOnly) return c._io ? c._io._dues.concat(c._io._proj).map(x => x.date) : [];
    const n = c.frequency === 'One-time' ? 1 : Math.max(1, Math.min(2000, Math.round(+c.installments || 1)));
    const first = c.firstDueDate || c.startDate;
    if (!first) return [];
    const out = [];
    if (c.frequency === 'Daily') {
      const d = pd(first); let guard = 0;
      while (out.length < n && guard < 6000) { if (!(c.skipSundays && d.getDay() === 0)) out.push(ymd(d)); d.setDate(d.getDate() + 1); guard++; }
    } else if (c.frequency === 'Weekly') {
      for (let i = 0; i < n; i++) out.push(addDays(first, 7 * i));
    } else if (c.frequency === 'Monthly') {
      for (let i = 0; i < n; i++) out.push(addMonths(first, i));
    } else out.push(first);
    return out;
  }

  function scheduleRows(c) {
    if (c.interestOnly) return ioRows(c);
    const sch = schedule(c), n = sch.length, t = today();
    const inst = c.installmentAmount > 0 ? c.installmentAmount : c.totalPayable / n;
    return sch.map((d, i) => {
      const cum = i + 1 >= n ? c.totalPayable : Math.min(c.totalPayable, (i + 1) * inst);
      const prev = i ? Math.min(c.totalPayable, i * inst) : 0;
      let st;
      if (c.totalPaid + 0.005 >= cum) st = 'Paid';
      else if (c.totalPaid > prev) st = 'Partial';
      else if (d < t) st = 'Overdue';
      else if (d === t) st = 'Due Today';
      else st = 'Upcoming';
      return { date: d, day: dayName(d), amount: r2(cum - prev), status: st, cum };
    });
  }

  function dueNow(c) {
    if (!c || c.balance <= 0) return 0;
    if (c.interestOnly) return r2(+c.dueAmount || 0);
    const sch = schedule(c), n = sch.length, t = today();
    const inst = c.installmentAmount > 0 ? c.installmentAmount : c.totalPayable / n;
    const target = c.nextDueDate && c.nextDueDate > t ? c.nextDueDate : t;
    const k = sch.filter(d => d <= target).length;
    const exp = k >= n ? c.totalPayable : Math.min(c.totalPayable, k * inst);
    return Math.max(0, Math.min(c.balance, r2(Math.max(0, exp - c.totalPaid) + feeOut(c))));
  }

  /* ---------------- late fee (same formula as lateFee_ in Code.gs) ---------------- */
  const feeOut = c => Math.max(0, r2((+c.lateFee || 0) - Math.max(0, c.totalPaid - c.totalPayable)));
  const dayNum = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
  function lateCfg() {
    const s = set();
    return { on: /^(yes|y|true|1|on)$/i.test(String(s.LATE_FEE || '').trim()), fixed: /^fixed$/i.test(String(s.LATE_FEE_TYPE || '').trim()),
      value: Math.max(0, +s.LATE_FEE_VALUE || 0), grace: Math.max(0, Math.round(+s.LATE_FEE_GRACE || 0)), cap: Math.max(0, +s.LATE_FEE_CAP || 0),
      from: /^\d{4}-\d{2}-\d{2}$/.test(String(s.LATE_FEE_FROM || '')) ? s.LATE_FEE_FROM : '' };
  }
  function lateFee(c, paysAsc, t, cfg) {
    if (!cfg || !cfg.on || !cfg.value || c.lateFeeOff || !cfg.from) return 0;
    const total = r2(c.totalPayable), sch = schedule(c), n = sch.length;
    if (!n || total <= 0) return 0;
    const inst = c.installmentAmount > 0 ? c.installmentAmount : total / n;
    const expBy = k => (k >= n ? total : Math.min(total, k * inst));
    let cum = 0; const pts = paysAsc.map(p => ({ d: dayNum(p.date), cum: (cum = r2(cum + (+p.amount || 0))) }));
    return feeCore(sch.map((d, k) => ({ d: dayNum(d), need: expBy(k + 1), amt: expBy(k + 1) - expBy(k) })), pts, t, cfg);
  }
  function feeCore(dues, pts, t, cfg) {
    const cumAt = day => { let v = 0; for (let i = 0; i < pts.length && pts[i].d <= day; i++) v = pts[i].cum; return v; };
    const tDay = dayNum(t), fromDay = dayNum(cfg.from);
    let fee = 0;
    dues.forEach(x => {
      const start = Math.max(x.d + cfg.grace + 1, fromDay);
      if (start > tDay || x.amt <= 0) return;
      const need = x.need, amt = x.amt;
      if (cfg.fixed) { const hit = pts.find(p => p.cum + 0.005 >= need); if (!hit || hit.d >= start) fee += cfg.value; return; }
      let day = start;
      const marks = pts.filter(p => p.d > start && p.d <= tDay).map(p => p.d); marks.push(tDay + 1);
      marks.forEach(m => { if (m <= day) return; fee += Math.max(0, Math.min(amt, need - cumAt(day))) * cfg.value / 100 / 30 * (m - day); day = m; });
    });
    if (cfg.cap > 0) fee = Math.min(fee, cfg.cap);
    return Math.round(fee);
  }

  /* ---------------- interest-only loans (same formula as ioCalc_ in Code.gs) ----------------
   * Interest falls due every month while principal is owed (fixed amount, or rate % of the principal
   * owed at the start of that month); principal is due at the end of the term, or when the customer
   * settles. Payments marked Interest / Principal go there; unmarked ones clear unpaid interest first. */
  function ioCalc(c, pays, t, cfg) {
    const P = r2(c.principal), fixed = c.interestMode === 'FLAT', rate = +c.rate || 0, mi = r2(c.monthlyInterest);
    const first = c.firstDueDate || c.startDate, term = Math.max(0, Math.round(+c.months || 0));
    const dueDate = n => addMonths(first, n);
    const amtFor = pr => (pr <= 0.004 ? 0 : fixed ? mi : Math.round(pr * rate / 100));
    let prin = P, charged = 0, intPaid = 0, paid = 0, last = '', k = 0, periodStart = c.startDate || first, startPrin = P, frozen = false;
    const dues = [], intPts = [], after = [], split = [];
    const freeze = () => { if (!frozen) { startPrin = prin; frozen = true; } };
    const charge = upTo => {
      while (k < 2400) {
        const d = dueDate(k);
        if (d > upTo || prin <= 0.004) return;
        freeze();
        const a = amtFor(startPrin);
        charged = r2(charged + a); dues.push({ date: d, amount: a, cum: charged, prin: startPrin });
        periodStart = d; frozen = false; k++;
      }
    };
    pays.forEach(p => {
      charge(p.date);
      if (p.date > periodStart) freeze();
      const amt = r2(+p.amount || 0);
      let toPrin = 0;
      if (p.towards !== 'Interest') {
        const pend = p.towards === 'Principal' ? 0 : Math.max(0, r2(charged - intPaid));
        toPrin = Math.max(0, Math.min(r2(amt - Math.min(amt, pend)), prin));
      }
      prin = r2(prin - toPrin); intPaid = r2(intPaid + amt - toPrin);
      paid = r2(paid + amt); if (p.date > last) last = p.date;
      intPts.push({ d: dayNum(p.date), date: p.date, cum: intPaid });
      after.push(Math.max(0, r2(prin + charged - intPaid)));
      split.push({ int: r2(amt - toPrin), prin: toPrin });
    });
    charge(t);
    cfg = cfg || lateCfg();
    const fee = cfg.on && cfg.value && !c.lateFeeOff && cfg.from ? feeCore(dues.map(x => ({ d: dayNum(x.date), need: x.cum, amt: x.amount })), intPts, t, cfg) : 0;
    const intOwed = Math.max(0, r2(charged + fee - intPaid)), balance = r2(prin + intOwed);
    const termEnd = term > 0 ? dueDate(term - 1) : '';
    let pastCharged = 0; dues.forEach(x => { if (x.date < t) pastCharged = x.cum; });
    let overdue = balance > 0 ? Math.max(0, r2(pastCharged + fee - intPaid)) + (termEnd && termEnd < t ? prin : 0) : 0;
    if (overdue < 1) overdue = 0;
    const paidInst = dues.filter(x => x.cum <= intPaid + 0.005).length;
    // Upcoming months (not yet due): enough to show the next ones and reach the term end.
    const proj = []; let cum = charged;
    if (prin > 0.004) for (let n = k, g = 0; g < 600; n++, g++) {
      const d = dueDate(n), a = amtFor(prin); cum = r2(cum + a);
      proj.push({ date: d, amount: a, cum, prin });
      if (cum > intPaid + 0.005 && proj.length >= 3 && (!termEnd || d >= termEnd)) break;
    }
    const unpaid = dues.find(x => x.cum > intPaid + 0.005);
    let next = unpaid ? unpaid.date : ((proj.find(x => x.cum > intPaid + 0.005) || {}).date || '');
    if (termEnd && prin > 0.004 && (!next || next > termEnd)) next = termEnd;
    if (balance <= 0) next = '';
    let dueAmt = 0;
    if (balance > 0) {
      const target = next && next > t ? next : t;
      let need = 0; dues.concat(proj).forEach(x => { if (x.date <= target) need = x.cum; });
      dueAmt = r2(Math.max(0, r2(need + fee - intPaid)) + (termEnd && termEnd <= target ? prin : 0));
    }
    dues.forEach(x => { const hit = intPts.find(p => p.cum + 0.005 >= x.cum); x.paidOn = hit ? hit.date : ''; });
    const status = balance <= 0 ? 'Completed' : overdue > 0 ? 'Overdue' : next && next === t ? 'Due Today' : 'Active';
    return {
      totalPaid: paid, balance, paidInstallments: paidInst, nextDueDate: next, overdueAmount: overdue, lastPaymentDate: last, status, lateFee: fee,
      interest: charged, totalPayable: r2(P + charged), installments: term || dues.length,
      installmentAmount: prin > 0.004 ? amtFor(prin) : (dues.length ? dues[dues.length - 1].amount : amtFor(P)),
      finalDueDate: termEnd || (prin <= 0.004 ? last : ''), principalLeft: prin, interestPaid: intPaid,
      interestPending: Math.max(0, r2(charged - intPaid)), dueAmount: dueAmt,
      _after: after, _split: split, _dues: dues, _proj: proj, _termEnd: termEnd
    };
  }
  const IO_KEYS = ['totalPaid', 'balance', 'paidInstallments', 'nextDueDate', 'overdueAmount', 'lastPaymentDate', 'status', 'lateFee', 'interest', 'totalPayable',
    'installments', 'installmentAmount', 'finalDueDate', 'principalLeft', 'interestPaid', 'interestPending', 'dueAmount'];
  // Interest-only schedule rows: months already due, the coming months and the principal.
  function ioRows(c) {
    const x = c._io; if (!x) return [];
    const t = today(), paidInt = x.interestPaid;
    const rows = x._dues.map(d => ({ date: d.date, day: dayName(d.date), amount: d.amount, kind: 'Interest',
      status: paidInt + 0.005 >= d.cum ? 'Paid' : paidInt > d.cum - d.amount ? 'Partial' : d.date < t ? 'Overdue' : d.date === t ? 'Due Today' : 'Upcoming' }));
    x._proj.forEach(d => rows.push({ date: d.date, day: dayName(d.date), amount: d.amount, kind: 'Interest', status: paidInt + 0.005 >= d.cum ? 'Paid' : paidInt > d.cum - d.amount ? 'Partial' : d.date === t ? 'Due Today' : 'Upcoming' }));
    if (x.principalLeft > 0.004) {
      const pd0 = x._termEnd;
      rows.push({ date: pd0 || '', day: pd0 ? dayName(pd0) : 'When settled', amount: x.principalLeft, kind: 'Principal',
        status: pd0 && pd0 < t ? 'Overdue' : pd0 === t ? 'Due Today' : 'Upcoming' });
    } else if (c.principal > 0) rows.push({ date: x.finalDueDate, day: x.finalDueDate ? dayName(x.finalDueDate) : '', amount: c.principal, kind: 'Principal', status: 'Paid' });
    return rows;
  }

  /* ---------------- payment record / customer rating ---------------- */
  // When each installment was fully paid (waivers do not count as paying).
  function instTimeline(c) {
    if (c.interestOnly) return c._io ? c._io._dues.map(d => ({ due: d.date, paidOn: d.paidOn })) : [];
    const sch = schedule(c), n = sch.length; if (!n) return [];
    const total = r2(c.totalPayable), inst = c.installmentAmount > 0 ? c.installmentAmount : total / n;
    const expBy = k => (k >= n ? total : Math.min(total, k * inst));
    const pays = (S.pmap[c.id] || []).filter(p => p.mode !== 'Waiver').slice().sort((a, b) => a.date.localeCompare(b.date));
    let cum = 0; const pts = pays.map(p => ({ d: p.date, cum: (cum = r2(cum + (+p.amount || 0))) }));
    return sch.map((due, i) => { const hit = pts.find(x => x.cum + 0.005 >= expBy(i + 1)); return { due, paidOn: hit ? hit.d : '' }; });
  }
  const RATE_LABELS = [[90, 'Excellent', 5, 'green'], [75, 'Good', 4, 'teal'], [55, 'Average', 3, 'amber'], [35, 'Risky', 2, 'orange'], [0, 'Poor', 1, 'red']];
  // Rating for a person across all their loans (matched by mobile number).
  function rating(c) {
    const key = normPhone(c.phone), loans = S.db.customers.filter(x => normPhone(x.phone) === key), t = today();
    let pts = 0, cnt = 0; const r = { onTime: 0, late: 0, veryLate: 0, unpaid: 0, loans: loans.length, closed: loans.filter(x => x.status === 'Completed').length, waived: 0 };
    loans.forEach(l => {
      r.waived += (S.pmap[l.id] || []).filter(p => p.mode === 'Waiver').length;
      instTimeline(l).forEach(x => {
        if (x.due >= t) return;
        const late = diffDays(x.due, x.paidOn || t);
        cnt++;
        if (!x.paidOn && late > 30) { r.unpaid++; return; }
        if (late <= 0) { r.onTime++; pts += 1; } else if (late <= 7) { r.late++; pts += late <= 3 ? 0.85 : 0.65; } else if (late <= 30) { r.veryLate++; pts += 0.35; } else { r.veryLate++; }
      });
    });
    if (!cnt) return Object.assign(r, { score: null, label: 'New', stars: 0, color: 'blue' });
    const score = Math.max(0, Math.round(pts / cnt * 100) - Math.min(15, r.waived * 5));
    const L = RATE_LABELS.find(x => score >= x[0]);
    return Object.assign(r, { score, label: L[1], stars: L[2], color: L[3], count: cnt });
  }
  const stars = n => [1, 2, 3, 4, 5].map(i => `<span class="star ${i <= n ? 'on' : ''}">${ic('star')}</span>`).join('');
  function ratingCard(c) {
    const r = rating(c);
    return `<div class="card rate-card rc-${r.color}"><div class="card-h">Payment record <span class="rate-pill">${r.score == null ? 'New' : r.score + '/100'}</span></div>
      <div class="rate-top"><div class="stars">${stars(r.stars)}</div><b>${esc(r.label)}</b></div>
      <div class="rate-grid"><div><b>${r.onTime}</b><small>On time</small></div><div><b>${r.late}</b><small>1-7 days late</small></div><div><b>${r.veryLate}</b><small>Over a week late</small></div><div><b>${r.unpaid}</b><small>Unpaid 30+ days</small></div></div>
      <small class="muted">${r.loans} loan${r.loans === 1 ? '' : 's'} with this mobile (${r.closed} closed)${r.waived ? '  |  ' + r.waived + ' waiver(s)' : ''}. ${r.score == null ? 'No installment has fallen due yet.' : 'Based on every past installment.'}</small></div>`;
  }

  function calcStats() {
    const db = S.db, t = today();
    const st = { capital: 0, disbursed: 0, receivable: 0, collected: 0, outstanding: 0, overdue: 0, interestExpected: 0, interestEarned: 0, todayCol: 0, monthCol: 0, dueTodayAmt: 0, counts: { Active: 0, 'Due Today': 0, Overdue: 0, Completed: 0 } };
    db.capital.forEach(k => { st.capital += k.type === 'Withdrawal' ? -k.amount : k.amount; });
    db.customers.forEach(c => {
      st.disbursed += c.principal; st.receivable += c.totalPayable; st.outstanding += c.balance;
      st.overdue += c.overdueAmount; st.interestExpected += c.interest;
      if (c.interestOnly) st.interestEarned += +c.interestPaid || 0;
      else if (c.totalPayable > 0) st.interestEarned += Math.min(c.totalPaid, c.totalPayable) * c.interest / c.totalPayable;
      st.lateFees = (st.lateFees || 0) + (+c.lateFee || 0);
      st.counts[c.status] = (st.counts[c.status] || 0) + 1;
      if (c.status === 'Due Today' || c.status === 'Overdue') st.dueTodayAmt += dueNow(c);
    });
    const mon = t.slice(0, 7);
    db.payments.forEach(p => { st.collected += p.amount; if (p.date === t) st.todayCol += p.amount; if (p.date.slice(0, 7) === mon) st.monthCol += p.amount; });
    st.principalRecovered = st.collected - st.interestEarned;
    st.principalInMarket = Math.max(0, st.disbursed - st.principalRecovered);
    st.cashInHand = st.capital - st.disbursed + st.collected;
    st.activeCount = st.counts.Active + st.counts['Due Today'] + st.counts.Overdue;
    st.interestPending = st.interestExpected - st.interestEarned;
    return st;
  }

  function payLink(c) {
    const base = (set().PUBLIC_URL || (location.origin + location.pathname.replace(/[^/]*$/, ''))).replace(/\/+$/, '');
    return `${base}/pay.html?id=${encodeURIComponent(c.id)}&k=${encodeURIComponent(c.shareKey || '')}`;
  }
  function upiUrl(amount, note) {
    const s = set();
    if (!s.UPI_ID) return '';
    let u = `upi://pay?pa=${s.UPI_ID}&pn=${encodeURIComponent(s.UPI_NAME || s.BUSINESS_NAME || 'Payee')}&cu=INR`;
    if (amount > 0) u += `&am=${(+amount).toFixed(2)}`;
    if (note) u += `&tn=${encodeURIComponent(String(note).slice(0, 50))}`;
    return u;
  }
  function vars(c, extra) {
    const s = set();
    const due = dueNow(c);
    return Object.assign({
      name: c.name, id: c.id, business: s.BUSINESS_NAME || 'FinTrack', phone: s.OWNER_PHONE || '',
      total: inr(c.totalPayable), paid: inr(c.totalPaid), balance: inr(c.balance), installment: inr(c.installmentAmount),
      due_amount: inr(due || c.installmentAmount), due_date: fd(c.nextDueDate), overdue: inr(c.overdueAmount),
      upi: s.UPI_ID || '-', link: payLink(c), balance_after: inr(Math.max(0, c.balance - (due || c.installmentAmount))), late_fee: inr(+c.lateFee || 0)
    }, extra || {});
  }
  const fill = (tpl, v) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));
  const langOf = c => (LANGS.indexOf(c && c.language) >= 0 ? c.language : 'English');
  const tpl = (key, lang) => { const k = key + (LANG_SUFFIX[lang] || ''); return set()[k] || DEFAULT_TPL[k] || set()[key] || ''; };
  const dayIn = (dateStr, lang) => (DAY_I18N[lang] ? DAY_I18N[lang][pd(dateStr).getDay()] : dayName(dateStr));
  // Builds a message for customer c from template key in the given language.
  const message = (key, c, lang, extra) => fill(tpl(key, lang), vars(c, extra));
  // Language switcher used inside message sheets.
  const langSeg = cur => `<div class="seg wrap lang-seg">${LANGS.map(l => `<button type="button" data-lang="${l}" class="${l === cur ? 'on' : ''}">${LANG_LABEL[l]}</button>`).join('')}</div>`;
  function bindLang(body, cur, onChange) {
    $$('.lang-seg button', body).forEach(b => b.onclick = () => {
      $$('.lang-seg button', body).forEach(x => x.classList.toggle('on', x === b));
      onChange(b.dataset.lang);
    });
  }

  /* ---------------- API ---------------- */
  // When the backend URL is fixed in js/config.js it can never be changed from the app,
  // so nobody can point this site at a fake backend to capture the password.
  function configured() { return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(String(CFG.API_URL || '').trim()); }
  function apiUrl() {
    if (configured()) { LS.del('api'); return String(CFG.API_URL).trim(); }
    return LS.get('api', '');
  }

  let busyCount = 0;
  function busy(on, overlay) {
    busyCount = Math.max(0, busyCount + (on ? 1 : -1));
    const lb = $('#loadbar');
    if (busyCount > 0) { lb.classList.remove('done'); lb.classList.add('on'); }
    else { lb.classList.remove('on'); lb.classList.add('done'); }
    if (overlay) $('#busy').hidden = !on;
  }

  async function api(action, payload, opts) {
    opts = opts || {};
    const url = apiUrl();
    if (!url) throw new Error('Backend URL is not configured.');
    if (!navigator.onLine) { const er = new Error('You are offline. Connect to the internet and try again.'); er.offline = true; throw er; }
    busy(true, !opts.silent);
    try {
      const res = await fetch(url, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(Object.assign({ action, token: S.token }, payload || {}))
      });
      let j;
      try { j = await res.json(); } catch (e) { throw new Error('Backend returned an invalid response. Check that the deployment access is "Anyone".'); }
      if (!j.ok) {
        if (j.code === 'AUTH') { doLogout(true); }
        throw new Error(j.error || 'Request failed');
      }
      if (action === 'bootstrap' && j.data && j.data.customers) setDb(j.data);
      else if (j.data && j.data.db) setDb(j.data.db);
      if (action === 'getPrivate' && j.data) setPriv(j.data);
      else if (j.data && j.data.priv) setPriv(j.data.priv);
      return j.data;
    } catch (e) {
      if (e instanceof TypeError) { const er = new Error('No connection to the server. Check your internet.'); er.offline = true; throw er; }
      throw e;
    } finally { busy(false, !opts.silent); }
  }

  // serverDb is exactly what the Google Sheet returned. Payments recorded offline
  // (S.queue) are layered on top locally until they are synced.
  function setDb(serverDb, fromCache) {
    if (!fromCache) { S.syncedAt = Date.now(); LS.set('db', serverDb); LS.set('syncedAt', S.syncedAt); }
    S.serverDb = serverDb;
    S.db = JSON.parse(JSON.stringify(serverDb));
    applyQueue();
    index();
    updateBadge(); updateNet();
    document.title = brandName();
  }

  // Admin-only personal space (notes, events, money, invoices).
  function setPriv(p) { S.priv = p; S.privAt = Date.now(); LS.set('priv', p); }

  function index() {
    S.cmap = {}; S.pmap = {};
    S.db.customers.forEach(c => { S.cmap[c.id] = c; });
    S.db.payments.forEach(p => { (S.pmap[p.customerId] = S.pmap[p.customerId] || []).push(p); });
    Object.values(S.pmap).forEach(l => l.sort((a, b) => (b.date + to24(b.time) + b.recordedAt).localeCompare(a.date + to24(a.time) + a.recordedAt)));
    // Interest-only loans: month-by-month detail and the interest / principal part of each payment.
    const t = today(), cfg = lateCfg();
    S.db.customers.forEach(c => {
      if (!c.interestOnly) return;
      const asc = (S.pmap[c.id] || []).slice().reverse();
      c._io = ioCalc(c, asc, t, cfg);
      asc.forEach((p, i) => { p._int = c._io._split[i].int; p._prin = c._io._split[i].prin; });
    });
  }

  function time12(t) {
    const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); if (!m) return t || '';
    let h = +m[1]; const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return pad(h) + ':' + m[2] + ' ' + ap;
  }

  function computeLoan(c, pays, t) {
    if (c.interestOnly) { const x = ioCalc(c, pays, t); const o = {}; IO_KEYS.forEach(k => { o[k] = x[k]; }); o._after = x._after; return o; }
    const total = r2(c.totalPayable);
    let paid = 0, last = '';
    pays.forEach(p => { paid += +p.amount || 0; if (p.date > last) last = p.date; });
    paid = r2(paid);
    const fee = lateFee(c, pays, t, lateCfg()), fOut = Math.max(0, r2(fee - Math.max(0, paid - total)));
    const balance = Math.max(0, r2(total + fee - paid));
    const sch = schedule(c), n = sch.length || 1;
    const inst = c.installmentAmount > 0 ? c.installmentAmount : total / n;
    const expBy = k => (k >= n ? total : Math.min(total, k * inst));
    let overdue = balance > 0 ? Math.max(0, r2(expBy(sch.filter(d => d < t).length) - paid)) + fOut : 0;
    if (overdue < 1) overdue = 0;
    let paidInst = 0;
    for (let k = 1; k <= n; k++) { if (paid + 0.005 >= expBy(k)) paidInst = k; else break; }
    const nextDue = balance > 0 && sch.length ? sch[Math.min(paidInst, sch.length - 1)] : '';
    const status = total > 0 && balance <= 0 ? 'Completed' : overdue > 0 ? 'Overdue' : nextDue === t ? 'Due Today' : 'Active';
    return { totalPaid: paid, balance, paidInstallments: paidInst, nextDueDate: nextDue, overdueAmount: overdue, lastPaymentDate: last, status, lateFee: fee };
  }

  function applyQueue() {
    if (!S.queue.length || !S.db) return;
    const have = new Set(S.db.payments.map(p => p.clientId).filter(Boolean));
    // drop queue items the server already has (synced from another tab or a retried request)
    const before = S.queue.length;
    S.queue = S.queue.filter(q => !have.has(q.clientId));
    if (S.queue.length !== before) LS.set('queue', S.queue);
    const touched = new Set();
    S.queue.forEach(q => {
      const c = S.db.customers.find(x => x.id === q.payment.customerId);
      if (!c) return;
      const p = q.payment;
      S.db.payments.push({
        id: 'Pending', clientId: q.clientId, customerId: c.id, customerName: c.name, amount: +p.amount, date: p.date,
        time: time12(p.time), day: dayName(p.date), mode: p.mode, reference: p.reference || '', note: p.note || '',
        balanceAfter: 0, recordedBy: S.role, recordedAt: new Date(q.at).toISOString(), pending: true, error: q.error || '', towards: p.towards || ''
      });
      touched.add(c.id);
    });
    const t = today();
    touched.forEach(id => {
      const c = S.db.customers.find(x => x.id === id);
      const list = S.db.payments.filter(p => p.customerId === id)
        .sort((a, b) => (a.date + to24(a.time) + a.recordedAt).localeCompare(b.date + to24(b.time) + b.recordedAt));
      let run = c.totalPayable;
      const d = computeLoan(c, list, t);
      list.forEach((p, i) => { run = r2(run - p.amount); p.balanceAfter = d._after ? d._after[i] : Math.max(0, run); });
      delete d._after;
      Object.assign(c, d);
    });
  }

  function queuePayment(payment) {
    S.queue.push({ clientId: payment.clientId, payment, at: Date.now(), error: '' });
    LS.set('queue', S.queue);
    setDb(S.serverDb || S.db, true);
  }

  async function flushQueue(manual) {
    if (S.flushing || !S.queue.length || !S.token || S.mustChange) return;
    if (!navigator.onLine) { if (manual) toast('Still offline. Payments will sync when internet is back.', 'err'); return; }
    S.flushing = true; updateNet();
    let done = 0, failed = 0;
    try {
      for (const q of S.queue.slice()) {
        try {
          await api('addPayment', { payment: q.payment, allowExcess: true, offline: true }, { silent: true });
          S.queue = S.queue.filter(x => x.clientId !== q.clientId); done++;
        } catch (e) {
          if (e.offline) break;
          q.error = e.message; failed++;
        }
        LS.set('queue', S.queue);
      }
    } finally { S.flushing = false; }
    if (S.serverDb) setDb(S.serverDb, true);
    if (done) toast(done + ' offline payment' + (done > 1 ? 's' : '') + ' synced');
    if (failed) toast(failed + ' payment(s) could not sync. See More > Pending sync.', 'err');
    if (done || failed) rerender();
  }

  function rerender() {
    const editing = /^#\/(new|edit|settings|note\/|invoice-edit|invoice-profile|money-setup|scan|calc\/basic)/.test(location.hash) || $('#sheet-root').classList.contains('open') ||
      (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!editing) router();
  }

  function updateNet() {
    const bar = $('#netbar'); if (!bar) return;
    const off = !navigator.onLine, n = S.queue.length;
    bar.hidden = !(off || n) || !S.token || document.body.classList.contains('auth');
    bar.className = 'netbar ' + (off ? 'off' : 'sync');
    bar.innerHTML = off
      ? `${ic('wifi-off')}<span>Offline${n ? '  |  ' + n + ' payment' + (n > 1 ? 's' : '') + ' waiting to sync' : '  |  showing saved data'}</span>`
      : `${ic('refresh-cw')}<span>${S.flushing ? 'Syncing ' + n + ' payment(s)...' : n + ' payment' + (n > 1 ? 's' : '') + ' waiting to sync'}</span><button data-act="syncNow">Sync now</button>`;
    icons();
  }

  async function refresh(silent) {
    if (S.loading) return;
    S.loading = true;
    let ok = false;
    try { await api('bootstrap', {}, { silent: true }); ok = true; if (!silent) toast('Synced with Google Sheet'); }
    catch (e) { if (!silent) toast(e.message, 'err'); }
    finally { S.loading = false; }
    if (!S.token) return;
    if (!silent) router(); else rerender();
    if (ok && S.queue.length) flushQueue();
  }

  /* ---------------- UI primitives ---------------- */
  function toast(msg, type) {
    type = type || 'ok';
    const t = document.createElement('div');
    t.className = 'toast ' + type;
    t.innerHTML = ic(type === 'err' ? 'circle-alert' : 'circle-check') + '<span>' + esc(msg) + '</span>';
    $('#toast-root').appendChild(t);
    icons();
    requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, type === 'err' ? 4200 : 2600);
  }

  function sheet(html, onMount) {
    const root = $('#sheet-root');
    root.innerHTML = `<div class="sheet-backdrop" data-act="closeSheet"></div><div class="sheet" role="dialog" aria-modal="true"><div class="sheet-grip"></div><button class="sheet-x" data-act="closeSheet" aria-label="Close">${ic('x')}</button><div class="sheet-body">${html}</div></div>`;
    root.classList.add('open');
    document.body.classList.add('noscroll');
    icons();
    if (onMount) onMount($('.sheet-body', root));
  }
  function closeSheet() {
    const root = $('#sheet-root');
    root.classList.remove('open'); root.innerHTML = '';
    document.body.classList.remove('noscroll');
  }

  function confirmBox(title, text, o) {
    o = o || {};
    return new Promise(resolve => {
      sheet(`<h3>${esc(title)}</h3><p class="sub">${esc(text)}</p>
        ${o.requireText ? `<div class="fld"><label>Type <b>${esc(o.requireText)}</b> to confirm</label><div class="inp"><input id="cfTxt" autocomplete="off" autocapitalize="characters"></div></div>` : ''}
        <div class="btn-row"><button class="btn outline" id="cfNo">Cancel</button><button class="btn ${o.danger ? 'danger' : 'primary'}" id="cfYes">${esc(o.ok || 'Confirm')}</button></div>`, body => {
        $('#cfNo', body).onclick = () => { closeSheet(); resolve(false); };
        $('#cfYes', body).onclick = () => {
          if (o.requireText && $('#cfTxt', body).value.trim().toUpperCase() !== o.requireText) { toast('Please type ' + o.requireText, 'err'); return; }
          closeSheet(); resolve(true);
        };
      });
    });
  }

  function setTop(title, o) {
    o = o || {};
    const acts = (o.actions || []).map(a => `<button class="icon-btn" data-act="${a[1]}" ${a[2] ? `data-id="${esc(a[2])}"` : ''} aria-label="${a[1]}">${ic(a[0])}</button>`).join('');
    $('#topbar').innerHTML = `${o.back ? `<button class="icon-btn" data-act="back" data-to="${esc(o.back)}" aria-label="Back">${ic('arrow-left')}</button>` : ''}
      <div class="tb-title"><h1>${esc(title)}</h1>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</div>${acts}`;
  }
  const view = html => { $('#view').innerHTML = html; };

  function setNav(h) {
    const key = (h.match(/^#\/(\w+)/) || [])[1] || 'dashboard';
    const map = Object.assign({ customer: 'customers', edit: 'customers', new: 'customers', settings: 'more', capital: 'more', log: 'more', reports: 'more', bin: 'more', sync: 'more' }, NAV_MAP);
    $$('#bottomnav a').forEach(a => a.classList.toggle('on', a.dataset.nav === (map[key] || key)));
  }

  function updateBadge() {
    const b = $('#navBadge');
    if (!b || !S.db) return;
    const n = S.db.customers.filter(c => c.reminder && (c.status === 'Overdue' || c.status === 'Due Today')).length +
      S.db.reminders.filter(r => r.status !== 'Done' && r.date <= today()).length;
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  }

  const NAV_MAP = {};
  function destroyCharts() { S.charts.forEach(c => { try { c.destroy(); } catch (e) {} }); S.charts = []; }

  /* ---------------- router ---------------- */
  const ROUTES = [
    [/^#\/dashboard$/, viewDashboard],
    [/^#\/customers$/, viewCustomers],
    [/^#\/customer\/(.+)$/, viewCustomer],
    [/^#\/new$/, () => viewForm()],
    [/^#\/edit\/(.+)$/, viewForm],
    [/^#\/reminders$/, viewReminders],
    [/^#\/reports$/, viewReports],
    [/^#\/more$/, viewMore],
    [/^#\/settings\/(\w+)$/, viewSettings],
    [/^#\/capital$/, viewCapital],
    [/^#\/log$/, viewLog],
    [/^#\/bin$/, viewBin],
    [/^#\/sync$/, viewSync]
  ];

  function router() {
    closeSheet();
    destroyCharts();
    if (!apiUrl()) { document.body.classList.add('auth'); viewConnect(); icons(); return; }
    if (!S.token) { document.body.classList.add('auth'); viewLogin(); icons(); return; }
    if (S.mustChange) { document.body.classList.add('auth'); viewForceChange(); icons(); return; }
    if (S.locked && lockCfg()) { document.body.classList.add('auth'); updateNet(); viewLock(); icons(); return; }
    document.body.classList.remove('auth');
    updateNet();
    if (!S.db) {
      setTop('Loading...');
      view(`<div class="card">${emptyState('refresh-cw', 'Loading your data', 'Fetching from Google Sheet')}</div>`);
      icons();
      refresh(true);
      return;
    }
    const h = location.hash || '#/dashboard';
    for (const [re, fn] of ROUTES) {
      const m = h.match(re);
      if (m) {
        try { fn(m[1] ? decodeURIComponent(m[1]) : undefined); }
        catch (e) { console.error(e); view(`<div class="card">${emptyState('circle-alert', 'Something went wrong', e.message)}</div>`); }
        setNav(h); icons();
        return;
      }
    }
    location.hash = '#/dashboard';
  }

  /* =====================================================================
   * AUTH VIEWS
   * ===================================================================== */
  function viewConnect() {
    view(`<div class="auth-wrap"><div class="auth-top"><div class="logo">${ic('server')}</div><h1>Connect backend</h1><p>Paste your Google Apps Script Web App URL</p></div>
      <div class="auth-card"><h2>Backend URL</h2><p class="sub">Apps Script > Deploy > Manage deployments > Web app URL (ends with /exec)</p>
      <div class="fld"><div class="inp"><input id="apiIn" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="${esc(LS.get('api', ''))}"></div></div>
      <button class="btn primary block lg" id="apiSave">${ic('plug-zap')} Connect</button>
      <div class="alert info">${ic('info')}<div>For the customer payment page, also paste this URL into <b>js/config.js</b> before publishing the site.</div></div></div></div>`);
    $('#apiSave').onclick = async () => {
      const u = $('#apiIn').value.trim();
      if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(u)) { toast('URL must look like https://script.google.com/macros/s/.../exec', 'err'); return; }
      busy(true, true);
      try {
        const r = await fetch(u + '?action=ping'); const j = await r.json();
        if (!j.ok) throw new Error(j.error);
        LS.set('api', u); toast('Connected to backend'); router();
      } catch (e) { toast('Could not reach backend. Check deployment access is "Anyone".', 'err'); }
      finally { busy(false, true); }
    };
  }

  function viewLogin() {
    const s = set();
    view(`<div class="auth-wrap"><div class="auth-top"><div class="logo">${ic('indian-rupee')}</div>
      <h1>${esc(s.BUSINESS_NAME || CFG.APP_NAME || 'FinTrack')}</h1><p>Interest & finance collection manager</p></div>
      <form class="auth-card" id="loginForm" autocomplete="on"><h2>Welcome back</h2><p class="sub">Enter your admin or staff password</p>
        <div class="fld"><div class="inp"><span class="pre">${ic('lock')}</span><input id="pwd" type="password" placeholder="Password" autocomplete="current-password" required>
        <button type="button" class="suf" data-act="eye" data-for="pwd" aria-label="Show password">${ic('eye')}</button></div></div>
        <button class="btn primary block lg" type="submit">${ic('log-in')} Login</button>
        <div class="secure-note">${ic('shield-check')} Encrypted session, auto-lock after failed attempts</div>
        ${configured() ? '' : `<div class="center" style="margin-top:14px"><button type="button" class="link-btn" data-act="changeApi">${ic('server')} Change backend URL</button></div>`}
      </form></div>`);
    $('#loginForm').onsubmit = async e => {
      e.preventDefault();
      const pwd = $('#pwd').value;
      if (!pwd) return;
      try {
        const r = await api('login', { password: pwd });
        S.token = r.token; S.role = r.role; S.mustChange = !!r.mustChange; S.lastPwd = r.mustChange ? pwd : '';
        LS.set('token', S.token); LS.set('role', S.role); LS.set('mustChange', S.mustChange);
        if (!S.mustChange) await api('bootstrap', {}, { silent: true });
        if (!location.hash || location.hash === '#/login') location.hash = '#/dashboard';
        router();
      } catch (err) { toast(err.message, 'err'); $('#pwd').select(); }
    };
    setTimeout(() => { const p = $('#pwd'); if (p) p.focus(); }, 200);
  }

  function viewForceChange() {
    view(`<div class="auth-wrap"><div class="auth-top"><div class="logo">${ic('key-round')}</div><h1>Secure your account</h1><p>You are using the default password. Set a strong admin password to continue.</p></div>
      <form class="auth-card" id="fcForm"><h2>New admin password</h2><p class="sub">At least 8 characters with letters and numbers</p>
      ${S.lastPwd ? '' : pwdField('fcCur', 'Current password')}
      ${pwdField('fcNew', 'New password')}${pwdField('fcNew2', 'Confirm new password')}
      <button class="btn primary block lg" type="submit">${ic('shield-check')} Save & continue</button>
      <div class="center" style="margin-top:14px"><button type="button" class="link-btn" data-act="logout">Logout</button></div></form></div>`);
    $('#fcForm').onsubmit = async e => {
      e.preventDefault();
      const cur = S.lastPwd || ($('#fcCur') && $('#fcCur').value);
      const a = $('#fcNew').value, b = $('#fcNew2').value;
      if (a !== b) return toast('Passwords do not match', 'err');
      try {
        await api('changePassword', { current: cur, newPassword: a });
        S.mustChange = false; S.lastPwd = ''; LS.set('mustChange', false);
        toast('Password updated');
        await api('bootstrap', {}, { silent: true });
        location.hash = '#/dashboard'; router();
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  function pwdField(id, label) {
    return `<div class="fld"><label>${esc(label)}</label><div class="inp"><input id="${id}" type="password" autocomplete="new-password" required>
      <button type="button" class="suf" data-act="eye" data-for="${id}">${ic('eye')}</button></div></div>`;
  }

  /* ---------------- device lock (PIN / fingerprint) ---------------- */
  const lockCfg = () => { const c = LS.get('lock', null); return c && c.hash ? c : null; };
  const bioSupported = async () => {
    try { return !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); }
    catch (e) { return false; }
  };

  async function bioUnlock() {
    const cfg = lockCfg(); if (!cfg || !cfg.bio) return false;
    try {
      await navigator.credentials.get({ publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname, timeout: 60000, userVerification: 'required',
        allowCredentials: [{ type: 'public-key', id: unb64u(cfg.bio), transports: ['internal'] }]
      } });
      return true;
    } catch (e) { if (e.name !== 'NotAllowedError') toast('Fingerprint failed: ' + e.message, 'err'); return false; }
  }

  function unlock() {
    S.locked = false; S.pin = ''; LS.set('pinFails', 0);
    router();
    if (S.queue.length) flushQueue();
  }

  function viewLock() {
    const cfg = lockCfg(), s = set();
    S.pin = '';
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', cfg.bio ? 'bio' : '', '0', 'del'];
    view(`<div class="auth-wrap"><div class="auth-top" style="text-align:center"><div class="logo" style="margin:0 auto 18px">${ic('lock-keyhole')}</div>
      <h1 style="font-size:24px">${esc(s.BUSINESS_NAME || 'FinTrack')}</h1><p>Enter your ${cfg.len}-digit PIN</p>
      <div class="pin-dots" id="pinDots">${'<i></i>'.repeat(cfg.len)}</div></div>
      <div class="auth-card"><div class="pinpad">${keys.map(k => k === '' ? '<span></span>' :
        `<button type="button" data-k="${k}" ${k === 'bio' || k === 'del' ? 'class="pk-fn"' : ''}>${k === 'bio' ? ic('fingerprint') : k === 'del' ? ic('delete') : k}</button>`).join('')}</div>
      <div class="center" style="margin-top:16px"><button class="link-btn" data-act="forgotPin">Forgot PIN? Login with password</button></div></div></div>`);
    const dots = () => $$('#pinDots i').forEach((d, i) => d.classList.toggle('on', i < S.pin.length));
    $$('.pinpad button').forEach(b => b.onclick = async () => {
      const k = b.dataset.k;
      if (k === 'bio') { if (await bioUnlock()) unlock(); return; }
      if (k === 'del') { S.pin = S.pin.slice(0, -1); dots(); return; }
      if (S.pin.length >= cfg.len) return;
      S.pin += k; dots();
      if (S.pin.length === cfg.len) {
        if (pinHash(S.pin, cfg.salt) === cfg.hash) { unlock(); return; }
        const fails = (LS.get('pinFails', 0) || 0) + 1; LS.set('pinFails', fails);
        $('#pinDots').classList.add('shake'); setTimeout(() => { const d = $('#pinDots'); if (d) d.classList.remove('shake'); S.pin = ''; dots(); }, 450);
        if (fails >= 5) { toast('Too many wrong PINs. Please login with your password.', 'err'); LS.set('pinFails', 0); doLogout(true, true); }
        else toast(`Wrong PIN. ${5 - fails} attempt(s) left.`, 'err');
      }
    });
    if (cfg.bio && cfg.autoBio !== false) setTimeout(async () => { if (S.locked && await bioUnlock()) unlock(); }, 400);
  }

  function lockNow() { if (lockCfg() && S.token) { S.locked = true; closeSheet(); router(); } }

  async function doLogout(expired, quiet) {
    if (!expired && S.token) { try { await api('logout', {}, { silent: true }); } catch (e) {} }
    if (!expired && S.queue.length && !await confirmBox('Unsynced payments', `${S.queue.length} payment(s) recorded offline have not reached the Google Sheet yet. They stay saved on this phone and will sync after you login again.`, { ok: 'Logout anyway' })) return;
    S.token = null; S.role = null; S.mustChange = false; S.db = null; S.serverDb = null; S.cmap = {}; S.pmap = {}; S.locked = false;
    S.priv = null;
    ['token', 'role', 'mustChange', 'db', 'syncedAt', 'lock', 'pinFails', 'priv'].forEach(LS.del);
    if (expired && !quiet) toast('Session expired. Please login again.', 'err');
    location.hash = '#/login';
    router();
  }

  /* =====================================================================
   * DASHBOARD
   * ===================================================================== */
  function greeting() { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }

  function tile(label, val, icon, color, sub) {
    return `<div class="tile"><div class="ti c-${color}">${ic(icon)}</div><label>${esc(label)}</label><b title="${esc(inr(val))}">${inr(val)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  }

  function viewDashboard() {
    const st = calcStats(), s = set(), db = S.db, t = today();
    const synced = S.syncedAt ? new Date(S.syncedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '-';
    setTop(s.BUSINESS_NAME || 'FinTrack', { sub: `${greeting()}  |  synced ${synced}`, actions: [['refresh-cw', 'refresh']] });
    const pct = st.receivable ? Math.min(100, Math.round(st.collected / st.receivable * 100)) : 0;
    const due = db.customers.filter(c => c.status === 'Due Today' || c.status === 'Overdue').sort((a, b) => b.overdueAmount - a.overdueAmount).slice(0, 5);
    const recent = db.payments.slice().sort((a, b) => (b.recordedAt || '').localeCompare(a.recordedAt || '')).slice(0, 6);

    view(`
      <section class="hero">
        <div class="hero-label">${ic('wallet')} Total to collect</div>
        <div class="hero-amt">${inr(st.outstanding)}</div>
        <div class="hero-sub">${st.activeCount} active loan${st.activeCount === 1 ? '' : 's'}  |  ${inr(st.overdue)} overdue</div>
        <div class="hero-progress"><span style="width:${pct}%"></span></div>
        <div class="hero-foot"><span>Collected ${inr(st.collected)} of ${inr(st.receivable)}</span><span>${pct}%</span></div>
      </section>

      <div class="quick-row">
        ${isAdmin() ? `<button class="qa" data-act="nav" data-to="#/new"><span class="qi c-teal">${ic('user-plus')}</span>New Loan</button>` : ''}
        <button class="qa" data-act="quickPay"><span class="qi c-green">${ic('hand-coins')}</span>Collect</button>
        <button class="qa" data-act="nav" data-to="#/quickpay/voice"><span class="qi c-violet">${ic('mic')}</span>Voice</button>
        <button class="qa" data-act="nav" data-to="#/reminders"><span class="qi c-amber">${ic('bell-ring')}</span>Reminders</button>
        <button class="qa" data-act="nav" data-to="#/reports"><span class="qi c-indigo">${ic('file-text')}</span>Reports</button>
        ${!isAdmin() ? `<button class="qa" data-act="refresh"><span class="qi c-blue">${ic('refresh-cw')}</span>Sync</button>` : ''}
      </div>

      <div class="chips-row">
        <button class="cchip blue" data-act="gofilter" data-v="Active"><b>${st.counts.Active}</b><span>${ic('circle-dot')}Active</span></button>
        <button class="cchip amber" data-act="gofilter" data-v="Due Today"><b>${st.counts['Due Today']}</b><span>${ic('calendar-clock')}Due today</span></button>
        <button class="cchip red" data-act="gofilter" data-v="Overdue"><b>${st.counts.Overdue}</b><span>${ic('triangle-alert')}Overdue</span></button>
        <button class="cchip green" data-act="gofilter" data-v="Completed"><b>${st.counts.Completed}</b><span>${ic('circle-check')}Collected</span></button>
      </div>

      <div class="card split">
        <div><label>${ic('calendar-check')} Today's collection</label><b>${inr(st.todayCol)}</b></div>
        <div><label>${ic('calendar-range')} This month</label><b>${inr(st.monthCol)}</b></div>
      </div>
      <div class="btn-row" style="margin:-4px 0 4px">
        <button class="btn sm wa" data-act="summary" data-v="day">${ic('message-circle')} Today's summary</button>
        <button class="btn sm outline" data-act="summary" data-v="month">${ic('calendar-days')} Monthly summary</button>
      </div>

      <div class="sec-title">Business overview</div>
      <div class="tiles">
        ${tile('Capital invested', st.capital, 'landmark', 'indigo', 'Your money in business')}
        ${tile('Cash in hand', st.cashInHand, 'wallet', 'teal', 'Capital - given + collected')}
        ${tile('Total given', st.disbursed, 'hand-coins', 'blue', 'Principal disbursed')}
        ${tile('With customers', st.principalInMarket, 'users', 'violet', 'Principal yet to recover')}
        ${tile('Interest expected', st.interestExpected, 'percent', 'amber', 'On all loans')}
        ${tile('Interest earned', st.interestEarned, 'trending-up', 'green', 'Realised from collections')}
        ${tile('Total collected', st.collected, 'banknote', 'green', 'All payments received')}
        ${tile('Overdue', st.overdue, 'triangle-alert', 'red', 'Missed installments')}
      </div>

      <div class="card"><div class="card-h">Collections  |  last 6 months</div><div class="chart-box"><canvas id="chBar"></canvas></div></div>

      <div class="card"><div class="card-h">Portfolio split</div>
        <div class="donut-wrap"><div class="donut-box"><canvas id="chDonut"></canvas><div class="donut-center"><div><b>${pct}%</b><small>recovered</small></div></div></div>
        <div class="legend">
          <div><i style="background:var(--green)"></i><span>Collected</span><b>${inr(st.collected)}</b></div>
          <div><i style="background:var(--blue)"></i><span>Pending (on time)</span><b>${inr(Math.max(0, st.outstanding - st.overdue))}</b></div>
          <div><i style="background:var(--red)"></i><span>Overdue</span><b>${inr(st.overdue)}</b></div>
        </div></div></div>

      <div class="card"><div class="card-h">Needs attention <button class="link-btn" data-act="nav" data-to="#/reminders">View all ${ic('chevron-right')}</button></div>
        ${due.length ? `<div class="list">${due.map(custRow).join('')}</div>` : emptyState('circle-check', 'All clear', 'No dues today and nothing overdue')}</div>

      <div class="card"><div class="card-h">Recent payments</div>
        ${recent.length ? `<div class="list">${recent.map(p => `<button class="li" data-act="nav" data-to="#/customer/${esc(p.customerId)}">
          <div class="pi-ic ${(MODE_IC[p.mode] || MODE_IC.Other)[1]}">${ic((MODE_IC[p.mode] || MODE_IC.Other)[0])}</div>
          <div class="li-main"><b>${esc(p.customerName)}</b><small>${fds(p.date)}, ${esc(p.day)}  |  ${esc(p.time)}  |  ${esc(p.mode)}</small></div>
          <div class="li-end"><b style="color:var(--green)">${inr(p.amount)}</b><small>bal ${inr(p.balanceAfter)}</small></div></button>`).join('')}</div>`
          : emptyState('receipt', 'No payments yet', 'Collections you record will show here')}</div>
    `);
    drawCharts(st);
  }

  /* ---------------- WhatsApp summaries ---------------- */
  function summaryText(kind, monthKey) {
    const s = set(), db = S.db, t = today(), st = calcStats();
    const biz = s.BUSINESS_NAME || 'FinTrack';
    const L = [];
    if (kind === 'day') {
      const pays = db.payments.filter(p => p.date === t).sort((a, b) => to24(a.time).localeCompare(to24(b.time)));
      const tot = pays.reduce((a, p) => a + p.amount, 0);
      const byMode = {}; pays.forEach(p => { byMode[p.mode] = (byMode[p.mode] || 0) + p.amount; });
      const dueT = db.customers.filter(c => c.status === 'Due Today');
      const od = db.customers.filter(c => c.status === 'Overdue').sort((a, b) => b.overdueAmount - a.overdueAmount);
      L.push(`*${biz} - Daily summary*`, `${fd(t)}, ${dayName(t)}`, '');
      L.push(`*Collected today: ${inr(tot)}* (${pays.length} payment${pays.length === 1 ? '' : 's'})`);
      if (Object.keys(byMode).length) L.push(Object.keys(byMode).map(m => `${m} ${inr(byMode[m])}`).join('  |  '));
      pays.slice(0, 25).forEach(p => L.push(`- ${p.customerName}: ${inr(p.amount)} (${p.mode}, ${p.time})${p.pending ? ' [not synced]' : ''}`));
      if (pays.length > 25) L.push(`...and ${pays.length - 25} more`);
      L.push('', `*Due today: ${dueT.length}* customer${dueT.length === 1 ? '' : 's'}, ${inr(dueT.reduce((a, c) => a + dueNow(c), 0))}`);
      dueT.slice(0, 20).forEach(c => L.push(`- ${c.name} (${c.phone}): ${inr(dueNow(c))}`));
      L.push('', `*Overdue: ${od.length}* customer${od.length === 1 ? '' : 's'}, ${inr(st.overdue)}`);
      od.slice(0, 20).forEach(c => L.push(`- ${c.name} (${c.phone}): ${inr(c.overdueAmount)}`));
      if (od.length > 20) L.push(`...and ${od.length - 20} more`);
      const tomorrow = addDays(t, 1);
      const dueTm = db.customers.filter(c => c.balance > 0 && c.nextDueDate === tomorrow);
      if (dueTm.length) L.push('', `*Due tomorrow: ${dueTm.length}*, ${inr(dueTm.reduce((a, c) => a + Math.min(c.installmentAmount, c.balance), 0))}`);
    } else {
      const mk = monthKey || t.slice(0, 7);
      const [y, m] = mk.split('-').map(Number);
      const label = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1] + ' ' + y;
      const pays = db.payments.filter(p => p.date.slice(0, 7) === mk);
      const tot = pays.reduce((a, p) => a + p.amount, 0);
      const byMode = {}; pays.forEach(p => { byMode[p.mode] = (byMode[p.mode] || 0) + p.amount; });
      let interest = 0;
      pays.forEach(p => { const c = S.cmap[p.customerId]; if (c && c.interestOnly) interest += p._int != null ? p._int : 0; else if (c && c.totalPayable) interest += p.amount * c.interest / c.totalPayable; });
      const newLoans = db.customers.filter(c => (c.startDate || '').slice(0, 7) === mk);
      const closed = db.customers.filter(c => c.status === 'Completed' && (c.lastPaymentDate || '').slice(0, 7) === mk);
      const top = {}; pays.forEach(p => { top[p.customerName] = (top[p.customerName] || 0) + p.amount; });
      const topList = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
      L.push(`*${biz} - Monthly summary*`, label, '');
      L.push(`*Collected: ${inr(tot)}*`, `${pays.length} payments from ${new Set(pays.map(p => p.customerId)).size} customers`);
      if (Object.keys(byMode).length) L.push(Object.keys(byMode).map(k => `${k} ${inr(byMode[k])}`).join('  |  '));
      L.push(`Interest earned (approx.): ${inr(interest)}`, '');
      L.push(`*New loans: ${newLoans.length}*  |  Given ${inr(newLoans.reduce((a, c) => a + c.principal, 0))}`);
      L.push(`*Loans closed: ${closed.length}*`, '');
      if (topList.length) { L.push('*Top payers*'); topList.forEach(([n, v]) => L.push(`- ${n}: ${inr(v)}`)); L.push(''); }
    }
    L.push('*Position now*', `To collect: ${inr(st.outstanding)}`, `Overdue: ${inr(st.overdue)} (${st.counts.Overdue})`,
      `Active loans: ${st.activeCount}  |  Collected: ${st.counts.Completed}`, `Cash in hand: ${inr(st.cashInHand)}`);
    return L.join('\n');
  }

  function openSummary(kind) {
    const s = set(), t = today();
    const months = []; for (let i = 0; i < 6; i++) months.push(addMonths(t.slice(0, 8) + '01', -i).slice(0, 7));
    const mName = mk => MON[+mk.slice(5) - 1] + ' ' + mk.slice(0, 4);
    sheet(`<h3>${kind === 'day' ? "Today's summary" : 'Monthly summary'}</h3><p class="sub">${s.OWNER_PHONE ? 'Sends to your WhatsApp ' + esc(s.OWNER_PHONE) : 'Add your number in Business profile to send it to yourself'}</p>
      ${kind === 'month' ? `<div class="fld"><div class="inp"><select id="smMonth">${months.map(m => `<option value="${m}">${mName(m)}</option>`).join('')}</select></div></div>` : ''}
      <textarea class="msg-preview" id="smTxt" style="min-height:260px"></textarea>
      <div class="btn-grid" style="margin-top:12px">
        <button class="btn wa" id="smWa">${ic('message-circle')} WhatsApp</button>
        <button class="btn outline" id="smShare">${ic('share-2')} Share</button>
        <button class="btn outline" id="smCopy">${ic('copy')} Copy</button>
        <button class="btn outline" id="smSms">${ic('message-square-text')} SMS</button>
      </div>`, body => {
      const fillTxt = () => { $('#smTxt', body).value = summaryText(kind, kind === 'month' ? $('#smMonth', body).value : ''); };
      fillTxt();
      if (kind === 'month') $('#smMonth', body).onchange = fillTxt;
      const txt = () => $('#smTxt', body).value;
      $('#smWa', body).onclick = () => window.open(waLink(s.OWNER_PHONE || '', txt()), '_blank');
      $('#smCopy', body).onclick = () => copyText(txt());
      $('#smSms', body).onclick = () => { location.href = smsLink(s.OWNER_PHONE || '', txt().replace(/\*/g, '')); };
      $('#smShare', body).onclick = async () => {
        if (navigator.share) { try { await navigator.share({ text: txt() }); } catch (e) {} } else copyText(txt());
      };
    });
  }

  function custRow(c) {
    const d = dueNow(c);
    return `<button class="li" data-act="nav" data-to="#/customer/${esc(c.id)}">${avatar(c.name, 'sm')}
      <div class="li-main"><b>${esc(c.name)}</b><small>${c.status === 'Overdue' ? 'Overdue ' + inr(c.overdueAmount) : 'Due ' + rel(c.nextDueDate)}  |  ${esc(c.phone)}</small></div>
      <div class="li-end"><b>${inr(d)}</b>${pill(c.status)}</div></button>`;
  }

  function drawCharts(st) {
    if (!window.Chart) return;
    const css = getComputedStyle(document.documentElement);
    const col = v => css.getPropertyValue(v).trim();
    const labels = [], keys = [], data = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); keys.push(ymd(d).slice(0, 7)); labels.push(MON[d.getMonth()]); data.push(0); }
    S.db.payments.forEach(p => { const k = keys.indexOf(p.date.slice(0, 7)); if (k >= 0) data[k] += p.amount; });
    const bar = $('#chBar');
    if (bar) S.charts.push(new Chart(bar, {
      type: 'bar',
      data: { labels, datasets: [{ data, backgroundColor: data.map((_, i) => i === 5 ? col('--primary') : col('--primary') + '88'), borderRadius: 8, maxBarThickness: 34 }] },
      options: {
        maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => inr(c.raw) } } },
        scales: { x: { grid: { display: false }, ticks: { color: col('--muted'), font: { family: 'Plus Jakarta Sans', weight: 600 } } },
          y: { beginAtZero: true, grid: { color: col('--line') }, border: { display: false }, ticks: { color: col('--muted'), callback: v => compact(v), maxTicksLimit: 5 } } }
      }
    }));
    const dn = $('#chDonut');
    const pend = Math.max(0, st.outstanding - st.overdue);
    if (dn) S.charts.push(new Chart(dn, {
      type: 'doughnut',
      data: { labels: ['Collected', 'Pending', 'Overdue'], datasets: [{ data: st.receivable ? [st.collected, pend, st.overdue] : [0, 1, 0], backgroundColor: [col('--green'), col('--blue'), col('--red')], borderWidth: 0, hoverOffset: 4 }] },
      options: { cutout: '74%', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.label + ': ' + inr(c.raw) } } } }
    }));
  }

  /* =====================================================================
   * CUSTOMERS
   * ===================================================================== */
  function viewCustomers() {
    const db = S.db;
    setTop('Customers', { sub: `${db.customers.length} profiles`, actions: isAdmin() ? [['user-plus', 'nav:#/new']] : [] });
    const cnt = f => db.customers.filter(c => matchFilter(c, f)).length;
    view(`<div class="searchbar">${ic('search')}<input id="q" type="search" placeholder="Search name, phone or ID" value="${esc(S.custQuery)}" autocomplete="off"></div>
      <div class="fchips">${['All', 'Active', 'Due Today', 'Overdue', 'Completed'].map(f => `<button class="fchip ${f === S.custFilter ? 'on' : ''}" data-act="cfilter" data-v="${f}">${f === 'Completed' ? 'Collected' : f}<span>${cnt(f)}</span></button>`).join('')}</div>
      <div class="sortbar"><span id="ccount"></span><select id="csort">
        <option value="recent">Newest first</option><option value="name">Name A-Z</option><option value="balance">Highest balance</option>
        <option value="due">Next due date</option><option value="overdue">Most overdue</option></select></div>
      <div id="clist"></div>`);
    $('#csort').value = S.custSort;
    $('#q').oninput = e => { S.custQuery = e.target.value; renderCustList(); };
    $('#csort').onchange = e => { S.custSort = e.target.value; renderCustList(); };
    renderCustList();
  }

  function matchFilter(c, f) {
    if (f === 'All') return true;
    if (f === 'Active') return c.status === 'Active' || c.status === 'Due Today';
    return c.status === f;
  }

  function renderCustList() {
    const q = S.custQuery.trim().toLowerCase();
    let list = S.db.customers.filter(c => matchFilter(c, S.custFilter) && (!q || (c.name + ' ' + c.phone + ' ' + c.id + ' ' + c.altPhone).toLowerCase().includes(q)));
    const sorters = {
      recent: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
      name: (a, b) => a.name.localeCompare(b.name),
      balance: (a, b) => b.balance - a.balance,
      due: (a, b) => (a.nextDueDate || '9999').localeCompare(b.nextDueDate || '9999'),
      overdue: (a, b) => b.overdueAmount - a.overdueAmount
    };
    list.sort(sorters[S.custSort] || sorters.recent);
    $('#ccount').textContent = `${list.length} shown`;
    $('#clist').innerHTML = list.length ? list.map(custCard).join('') :
      `<div class="card">${emptyState('users', S.db.customers.length ? 'No matches' : 'No customers yet', S.db.customers.length ? 'Try another search or filter' : 'Create the first loan profile with the + button',
        !S.db.customers.length && isAdmin() ? `<div style="margin-top:14px"><button class="btn primary" data-act="nav" data-to="#/new">${ic('user-plus')} New loan profile</button></div>` : '')}</div>`;
    icons();
  }

  function custCard(c) {
    const pct = c.interestOnly ? (c.principal ? Math.min(100, Math.round((c.principal - c.principalLeft) / c.principal * 100)) : 0)
      : c.totalPayable ? Math.min(100, Math.round(c.totalPaid / c.totalPayable * 100)) : 0;
    const cls = { 'Overdue': 's-overdue', 'Due Today': 's-due', 'Completed': 's-completed' }[c.status] || '';
    const per = { Daily: '/day', Weekly: '/week', Monthly: '/month', 'One-time': ' once' }[c.frequency] || '';
    const sub = c.status === 'Completed' ? `Fully collected  |  ${fd(c.lastPaymentDate)}` :
      `${esc(c.loanType)}  |  ${inr(c.installmentAmount)}${per}${c.interestOnly ? ' interest' : ''}  |  ${c.status === 'Overdue' ? 'Overdue ' + inr(c.overdueAmount) : 'Next ' + fds(c.nextDueDate)}`;
    return `<button class="ccard ${cls}" data-act="nav" data-to="#/customer/${esc(c.id)}">${avatar(c.name)}
      <div class="cc-main"><div class="cc-top"><span class="cc-name">${esc(c.name)}</span>${pill(c.status)}</div>
      <div class="cc-sub">${sub}</div>
      <div class="progress ${c.status === 'Overdue' ? 'red' : c.status === 'Completed' ? 'green' : ''}"><span style="width:${pct}%"></span></div>
      <div class="cc-amts"><span>Paid <b>${inr(c.totalPaid)}</b></span><span>${pct}%</span><span>Bal <b>${inr(c.balance)}</b></span></div></div></button>`;
  }

  /* ---------------- customer profile ---------------- */
  function viewCustomer(id) {
    const c = S.cmap[id];
    if (!c) { setTop('Customer', { back: '#/customers' }); view(`<div class="card">${emptyState('user-x', 'Customer not found', 'It may have been deleted')}</div>`); return; }
    const pays = S.pmap[id] || [];
    const io = !!c.interestOnly;
    const pct = io ? (c.principal ? Math.min(100, Math.round((c.principal - c.principalLeft) / c.principal * 100)) : 0)
      : c.totalPayable ? Math.min(100, Math.round(c.totalPaid / c.totalPayable * 100)) : 0;
    const due = dueNow(c);
    const done = c.status === 'Completed';
    const ringCol = done ? 'var(--green)' : c.status === 'Overdue' ? 'var(--red)' : 'var(--primary)';
    const rows = scheduleRows(c);
    const fus = S.db.reminders.filter(r => r.customerId === id).sort((a, b) => (a.status === b.status ? a.date.localeCompare(b.date) : a.status === 'Done' ? 1 : -1));
    const per = { Daily: 'day', Weekly: 'week', Monthly: 'month', 'One-time': 'one-time' }[c.frequency];
    setTop(c.name, { back: '#/customers', sub: c.id + '  |  ' + c.loanType, actions: isAdmin() ? [['pencil', 'nav:#/edit/' + c.id]] : [] });

    view(`
      <section class="profile-head">${avatar(c.name, 'lg')}
        <div style="min-width:0"><div class="ph-name">${esc(c.name)}</div>
        <div class="ph-meta">${ic('phone')}${esc(c.phone)}${langOf(c) !== 'English' ? `<span class="tag">${ic('languages')}${LANG_LABEL[langOf(c)]}</span>` : ''}${c.reminder ? '' : `<span class="tag">${ic('bell-off')}Reminders off</span>`}</div>${pill(c.status)}</div></section>

      <div class="contact-row c5">
        <a class="call" href="tel:${esc(c.phone)}">${ic('phone-call')}Call</a>
        <a class="wa" href="${waLink(c.phone, 'Hello ' + c.name + ',')}" target="_blank" rel="noopener">${ic('message-circle')}WhatsApp</a>
        <a class="sms" href="${smsLink(c.phone, '')}">${ic('message-square-text')}SMS</a>
        <a class="map ${mapLink(c) ? '' : 'disabled'}" href="${mapLink(c) || '#'}" target="_blank" rel="noopener">${ic('map-pinned')}Map</a>
        <a class="mail ${c.email ? '' : 'disabled'}" href="${c.email ? 'mailto:' + esc(c.email) : '#'}">${ic('mail')}Email</a>
      </div>

      <section class="bal-card">
        <div class="bc-top"><div><label>${done ? 'Loan closed' : 'Balance to collect'}</label><div class="bc-amt" style="color:${done ? 'var(--green)' : 'inherit'}">${inr(c.balance)}</div>
          <div class="bc-of">${io ? `Principal ${inr(c.principalLeft)}${c.interestPending > 0 ? ' + interest ' + inr(c.interestPending) : ''}${feeOut(c) > 0 ? ' + late fee ' + inr(feeOut(c)) : ''}` : `Paid ${inr(c.totalPaid)} of ${inr(c.totalPayable)}${c.lateFee > 0 ? ' + late fee ' + inr(c.lateFee) : ''}`}</div></div>
          <div class="ring" style="--p:${pct};--c:${ringCol}"><span>${io ? `<i class="ring-io">${pct}%<small>principal</small></i>` : pct + '%'}</span></div></div>
        ${io ? `<div class="bc-grid">
          <div><label>Monthly interest</label><b>${inr(c.installmentAmount)} / month</b><div class="small muted">${c.interestMode === 'PERCENT' ? c.rate + '% of ' + inr(c.principalLeft || c.principal) : 'Fixed amount'}</div></div>
          <div><label>Interest received</label><b style="color:var(--green)">${inr(c.interestPaid)}</b><div class="small muted">${c.paidInstallments} of ${c._io ? c._io._dues.length : 0} month(s) paid</div></div>
          <div><label>Next due date</label><b>${done ? '-' : fd(c.nextDueDate)}</b>${!done && c.nextDueDate ? `<div class="small muted">${dayName(c.nextDueDate)}, ${rel(c.nextDueDate)}</div>` : ''}</div>
          <div><label>Amount due now</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'inherit'}">${inr(due)}</b></div>
          <div><label>Principal due</label><b>${c.principalLeft <= 0 ? 'Repaid' : c.months > 0 ? fd(c._io ? c._io._termEnd : c.finalDueDate) : 'When settled'}</b>${c.principalLeft > 0 && c.principalLeft < c.principal ? `<div class="small muted">${inr(c.principal - c.principalLeft)} repaid</div>` : ''}</div>
          <div><label>Overdue</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'var(--green)'}">${inr(c.overdueAmount)}</b></div>
          ${c.lateFee > 0 ? `<div><label>Late fee</label><b style="color:var(--amber)">${inr(c.lateFee)}</b><div class="small muted">${feeOut(c) > 0 ? inr(feeOut(c)) + ' unpaid' : 'Paid'}</div></div>` : ''}
        </div>` : `<div class="bc-grid">
          <div><label>Installment</label><b>${inr(c.installmentAmount)} / ${per}</b></div>
          <div><label>Paid installments</label><b>${c.paidInstallments} of ${rows.length}</b></div>
          <div><label>Next due date</label><b>${done ? '-' : fd(c.nextDueDate)}</b>${!done && c.nextDueDate ? `<div class="small muted">${dayName(c.nextDueDate)}, ${rel(c.nextDueDate)}</div>` : ''}</div>
          <div><label>Amount due now</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'inherit'}">${inr(due)}</b></div>
          <div><label>Final deadline</label><b>${fd(c.finalDueDate)}</b></div>
          <div><label>Overdue</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'var(--green)'}">${inr(c.overdueAmount)}</b></div>
          ${c.lateFee > 0 ? `<div><label>Late fee</label><b style="color:var(--amber)">${inr(c.lateFee)}</b><div class="small muted">${feeOut(c) > 0 ? inr(feeOut(c)) + ' unpaid' : 'Paid'}</div></div>` : ''}
          ${c.lateFeeOff && lateCfg().on ? `<div><label>Late fee</label><b>Off for this loan</b></div>` : ''}
        </div>`}
        ${done ? `<div class="done-banner st-completed">${ic('badge-check')} Fully collected${c.lastPaymentDate ? ' on ' + fd(c.lastPaymentDate) : ''}</div>` :
          c.overdueAmount > 0 ? `<div class="done-banner st-overdue">${ic('triangle-alert')} ${inr(c.overdueAmount)} overdue since ${fd(c.nextDueDate)}</div>` : ''}
      </section>

      <div class="action-grid">
        <button class="act primary" data-act="pay" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai">${ic('plus')}</span>Add payment</button>
        <button class="act" data-act="remind" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai c-green">${ic('bell-ring')}</span>Remind</button>
        <button class="act" data-act="qr" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai c-indigo">${ic('qr-code')}</span>Pay QR</button>
        <button class="act" data-act="stmt" data-id="${esc(c.id)}"><span class="ai c-amber">${ic('file-down')}</span>Statement</button>
      </div>

      ${ratingCard(c)}
      <div class="card"><div class="card-h">Payment history <span class="count">${pays.length}</span></div>
        ${pays.length ? pays.map(p => payItem(p)).join('') : emptyState('receipt', 'No payments yet', 'Tap Add payment when the customer pays')}</div>

      <details class="card" ${io ? 'open' : ''}><summary class="card-h">${io ? 'Monthly interest' : 'Installment schedule'} <span class="count">${rows.length}</span>${ic('chevron-down', 'chev')}</summary>
        <div class="sched">${rows.map((r, i) => {
          const cls = { Paid: 'paid', Overdue: 'overdue', 'Due Today': 'today', Partial: 'partial' }[r.status] || '';
          const col = { Paid: 'var(--green)', Overdue: 'var(--red)', 'Due Today': 'var(--amber)', Partial: 'var(--blue)' }[r.status] || 'var(--muted)';
          if (r.kind === 'Principal') return `<div class="sch-row sch-prin ${cls}"><div class="sch-no">${ic('landmark')}</div><div><b>Principal</b><small>${r.date ? fd(r.date) : esc(r.day)}</small></div><div style="text-align:right"><b>${inr(r.amount)}</b></div><div style="font-size:12px;font-weight:700;color:${col};min-width:64px;text-align:right">${r.status}</div></div>`;
          return `<div class="sch-row ${cls}"><div class="sch-no">${i + 1}</div><div><b>${fd(r.date)}</b><small>${r.day}</small></div><div style="text-align:right"><b>${inr(r.amount)}</b></div><div style="font-size:12px;font-weight:700;color:${col};min-width:64px;text-align:right">${r.status}</div></div>`;
        }).join('')}</div></details>

      <div class="card"><div class="card-h">Reminders</div>
        <div class="switch-row"><div><b>Payment reminders</b><small>Show in reminder lists${set().EMAIL_CUSTOMERS === 'Yes' && c.email ? ' and auto email' : ''}</small></div>
          <label class="switch"><input type="checkbox" id="remToggle" ${c.reminder ? 'checked' : ''}><span></span></label></div>
        <div style="height:1px;background:var(--line);margin:12px 0"></div>
        ${fus.length ? fus.map(fuItem).join('') : '<div class="small muted" style="margin-bottom:10px">No follow-ups scheduled.</div>'}
        <div class="btn-grid" style="margin-top:8px">
          <button class="btn sm outline" data-act="addFollow" data-id="${esc(c.id)}">${ic('calendar-plus')} Follow-up</button>
          <a class="btn sm outline" href="${gcalLink('Collect ' + inr(due || c.installmentAmount) + ' - ' + c.name, c.nextDueDate || today(), 'Customer: ' + c.name + ' (' + c.phone + ')\nBalance: ' + inr(c.balance))}" target="_blank" rel="noopener" ${done ? 'hidden' : ''}>${ic('calendar')} Google Calendar</a>
        </div></div>

      <div class="card"><div class="card-h">Loan details</div><dl class="kv">
        <div><dt>Amount given</dt><dd>${inr(c.principal)}</dd></div>
        ${io ? `<div><dt>Interest</dt><dd>${c.interestMode === 'PERCENT' ? c.rate + '% a month' : inr(c.monthlyInterest) + ' a month (fixed)'}</dd></div>
        <div><dt>Duration</dt><dd>${c.months > 0 ? c.months + ' month(s)' : 'Not fixed, until settled'}</dd></div>
        <div><dt>Interest charged so far</dt><dd>${inr(c.interest)}</dd></div>
        <div><dt>Principal repaid</dt><dd>${inr(c.principal - c.principalLeft)}</dd></div>` : `<div><dt>Interest</dt><dd>${inr(c.interest)}${c.interestMode === 'PERCENT' ? ` (${c.rate}% x ${c.months} mo)` : ''}</dd></div>
        <div><dt>Total payable</dt><dd>${inr(c.totalPayable)}</dd></div>
        <div><dt>Collection</dt><dd>${esc(c.frequency)} x ${c.installments}${c.skipSundays ? ' (no Sundays)' : ''}</dd></div>`}
        <div><dt>Loan date</dt><dd>${fd(c.startDate)}</dd></div>
        <div><dt>First due</dt><dd>${fd(c.firstDueDate)}</dd></div>
        <div><dt>Last payment</dt><dd>${fd(c.lastPaymentDate)}</dd></div>
        ${io ? '' : `<div><dt>Effective rate</dt><dd>${effRate(c)}</dd></div>`}
      </dl>${isAdmin() ? `<button class="btn outline block" style="margin-top:12px" data-act="agreement" data-id="${esc(c.id)}">${ic('file-signature')} Loan agreement with signature</button>` : ''}</div>

      <div class="card"><div class="card-h">Customer info</div><dl class="kv">
        <div><dt>Mobile</dt><dd>${esc(c.phone)}</dd></div>
        <div><dt>Alternate</dt><dd>${esc(c.altPhone || '-')}</dd></div>
        <div class="full"><dt>Email</dt><dd>${esc(c.email || '-')}</dd></div>
        <div class="full"><dt>Address</dt><dd>${esc(c.address || '-')}</dd></div>
        <div class="full"><dt>Location</dt><dd>${c.location ? `<a href="${mapLink(c)}" target="_blank" rel="noopener" class="link-btn">${ic('navigation')} Get directions</a> <span class="small muted">${esc(isCoords(c.location) ? c.location : 'Saved map link')}</span>` : '-'}</dd></div>
        <div><dt>Message language</dt><dd>${LANG_LABEL[langOf(c)]}</dd></div>
        <div><dt>ID proof</dt><dd>${esc(c.idProof || '-')}</dd></div>
        <div><dt>Guarantor</dt><dd>${esc(c.guarantor || '-')}</dd></div>
        ${c.notes ? `<div class="full"><dt>Notes</dt><dd style="font-weight:500;white-space:pre-wrap">${esc(c.notes)}</dd></div>` : ''}
        <div class="full"><dt>Customer link</dt><dd><button class="link-btn" data-act="copy" data-v="${esc(payLink(c))}">${ic('link')} Copy statement & pay link</button></dd></div>
        <div><dt>Created</dt><dd style="font-weight:500">${fdt(c.createdAt)}</dd></div>
        <div><dt>Updated</dt><dd style="font-weight:500">${fdt(c.updatedAt)}</dd></div>
      </dl></div>

      ${isAdmin() ? `<div class="btn-grid" style="margin:16px 0"><button class="btn outline" data-act="nav" data-to="#/edit/${esc(c.id)}">${ic('pencil')} Edit profile</button>
        <button class="btn danger" data-act="delCust" data-id="${esc(c.id)}">${ic('trash-2')} Delete</button></div>` : ''}
    `);
    $('#remToggle').onchange = async e => {
      try { await api('setReminder', { id: c.id, on: e.target.checked }, { silent: true }); toast(e.target.checked ? 'Reminders turned on' : 'Reminders turned off'); router(); }
      catch (err) { toast(err.message, 'err'); e.target.checked = !e.target.checked; }
    };
  }

  const isCoords = s => /^\s*-?\d{1,2}(\.\d+)?\s*,\s*-?\d{1,3}(\.\d+)?\s*$/.test(String(s || ''));
  // Google Maps directions link from saved coordinates, a pasted map link, or the address.
  function mapLink(c) {
    const loc = String(c.location || '').trim();
    if (isCoords(loc)) return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(loc.replace(/\s+/g, ''));
    if (/^https:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(loc)) return loc;
    if (c.address) return 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(c.address);
    return '';
  }

  function effRate(c) {
    const sch = schedule(c);
    const days = sch.length ? diffDays(c.startDate, sch[sch.length - 1]) : 0;
    if (!c.principal || days <= 0) return '-';
    return r2(c.interest / c.principal * 100 / (days / 30)) + '% / month';
  }

  function gcalLink(title, date, details) {
    const d = String(date || today()).replace(/-/g, '');
    const e = addDays(date || today(), 1).replace(/-/g, '');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${d}/${e}&details=${encodeURIComponent(details || '')}`;
  }

  function payItem(p, showName) {
    const m = MODE_IC[p.mode] || MODE_IC.Other;
    const pid = p.pending ? p.clientId : p.id;
    return `<div class="pay-item"><div class="pi-ic ${m[1]}">${ic(m[0])}</div>
      <div class="pi-main"><b>${inr(p.amount)}</b>${showName ? `<small style="color:var(--text);font-weight:700">${esc(p.customerName)}</small>` : ''}
        <small>${fd(p.date)}  |  ${esc(p.day)}  |  ${esc(p.time)}</small>
        <small>${esc(p.mode)}${p.reference ? '  |  ' + esc(p.reference) : ''}${p.note ? '  |  ' + esc(p.note) : ''}</small>
        ${p._int != null ? `<small class="io-split">${p._int > 0 ? `<span class="tag tag-int">Interest ${inr(p._int)}</span>` : ''}${p._prin > 0 ? `<span class="tag tag-prin">Principal ${inr(p._prin)}</span>` : ''}</small>` : ''}
        ${p.pending ? `<span class="tag ${p.error ? 'tag-err' : 'tag-warn'}">${ic(p.error ? 'circle-alert' : 'cloud-off')}${p.error ? 'Sync failed' : 'Waiting to sync'}</span>` : ''}</div>
      <div class="pi-side"><small>Balance</small><span>${inr(p.balanceAfter)}</span>
        <div class="pi-acts"><button class="mini" data-act="receipt" data-id="${esc(pid)}" aria-label="Send receipt">${ic('send')}</button>
        ${isAdmin() && !p.pending ? `<button class="mini" data-act="editPay" data-id="${esc(p.id)}" aria-label="Edit">${ic('pencil')}</button><button class="mini danger" data-act="delPay" data-id="${esc(p.id)}" aria-label="Delete">${ic('trash-2')}</button>` : ''}</div></div></div>`;
  }

  function fuItem(r) {
    const late = r.status !== 'Done' && r.date < today();
    return `<div class="li" style="cursor:default"><label class="check" style="margin:0"><input type="checkbox" data-act="fuToggle" data-id="${esc(r.id)}" ${r.status === 'Done' ? 'checked' : ''}></label>
      <div class="li-main"><b style="${r.status === 'Done' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(r.note)}</b>
      <small style="color:${late ? 'var(--red)' : 'inherit'}">${fd(r.date)}  |  ${rel(r.date)}</small></div>
      <button class="mini danger" data-act="fuDel" data-id="${esc(r.id)}">${ic('trash-2')}</button></div>`;
  }

  /* ---------------- add / edit form ---------------- */
  const LOAN_TYPES = ['Monthly Interest', 'Interest Only', 'Daily Finance', 'Weekly Finance', 'Custom'];
  const PRESETS = {
    'Monthly Interest': { mode: 'PERCENT', freq: 'Monthly' },
    'Interest Only': { mode: 'PERCENT', freq: 'Monthly' },
    'Daily Finance': { mode: 'FLAT', freq: 'Daily', n: 100 },
    'Weekly Finance': { mode: 'FLAT', freq: 'Weekly', n: 12 },
    'Custom': {}
  };

  function fld(name, label, type, val, o) {
    o = o || {};
    return `<div class="fld"><label for="f_${name}">${esc(label)}${o.req ? ' <em>*</em>' : ''}</label><div class="inp ${o.pre ? 'has-pre' : ''}">${o.pre ? `<span class="pre">${o.pre}</span>` : ''}
      <input id="f_${name}" name="${name}" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any" min="0"' : ''} ${type === 'tel' ? 'inputmode="tel"' : ''}
      value="${esc(val == null ? '' : val)}" ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.req ? 'required' : ''}></div>${o.hint ? `<small>${o.hint}</small>` : ''}</div>`;
  }

  function autoFirst(start, freq, months) {
    if (!start) return '';
    if (freq === 'Daily') return addDays(start, 1);
    if (freq === 'Weekly') return addDays(start, 7);
    if (freq === 'Monthly') return addMonths(start, 1);
    return addMonths(start, Math.max(1, Math.round(months || 1)));
  }

  function viewForm(id) {
    if (!isAdmin()) { location.hash = '#/customers'; return; }
    const c = id ? S.cmap[id] : null;
    if (id && !c) { location.hash = '#/customers'; return; }
    const s = set();
    const d = c ? Object.assign({}, c) : {
      loanType: 'Monthly Interest', interestMode: 'PERCENT', rate: +s.DEFAULT_RATE || 2, months: 2, frequency: 'Monthly',
      installments: 2, startDate: today(), skipSundays: false, reminder: true
    };
    if (!c) d.firstDueDate = autoFirst(d.startDate, d.frequency, d.months);
    const st = { type: d.loanType || 'Custom', mode: d.interestMode || 'PERCENT', freq: d.frequency || 'Monthly', instAuto: !c, firstAuto: !c, nManual: !!c, lang: langOf(d) };
    setTop(c ? 'Edit profile' : 'New loan profile', { back: c ? '#/customer/' + c.id : '#/customers', sub: c ? c.id : 'Create a customer and their loan' });

    view(`<form id="cf" class="form" autocomplete="off" novalidate>
      <div class="form-sec"><div class="sec-t">${ic('user-round')} Customer details</div>
        ${fld('name', 'Full name', 'text', d.name, { req: 1, ph: 'Customer name' })}
        <div class="grid2">${fld('phone', 'Mobile', 'tel', d.phone, { req: 1, ph: '10 digits' })}${fld('altPhone', 'Alternate mobile', 'tel', d.altPhone)}</div>
        <div id="phoneHint"></div>
        ${fld('email', 'Email (optional)', 'email', d.email, { ph: 'For statements & reminders' })}
        <div class="fld"><label for="f_address">Address</label><div class="inp"><textarea id="f_address" rows="2">${esc(d.address || '')}</textarea></div></div>
        <div class="grid2">${fld('idProof', 'ID proof', 'text', d.idProof, { ph: 'Aadhaar / PAN no.' })}${fld('guarantor', 'Guarantor', 'text', d.guarantor)}</div>
        <div class="fld"><label for="f_location">House / shop location</label>
          <div class="inp"><span class="pre">${ic('map-pin')}</span><input id="f_location" value="${esc(d.location || '')}" placeholder="Tap the button or paste a Google Maps link"></div>
          <div class="btn-row" style="margin-top:8px"><button type="button" class="btn sm outline" id="locBtn">${ic('locate-fixed')} Use my current location</button>
          <a class="btn sm outline" id="locView" target="_blank" rel="noopener" ${d.location ? '' : 'hidden'}>${ic('map')} View</a></div>
          <small id="locMsg">Stand at the customer's house or shop and tap the button.</small></div>
        <label class="fl">Message language</label>
        <div class="seg wrap" id="segLang">${LANGS.map(l => `<button type="button" data-v="${l}">${LANG_LABEL[l]}</button>`).join('')}</div>
      </div>

      <div class="form-sec"><div class="sec-t">${ic('hand-coins')} Loan details</div>
        <label class="fl">Loan type</label>
        <div class="seg wrap" id="segType">${LOAN_TYPES.map(t => `<button type="button" data-v="${t}">${t}</button>`).join('')}</div>
        ${fld('principal', 'Amount given (principal)', 'number', d.principal, { req: 1, pre: '₹', ph: '100000' })}
        <label class="fl">Interest</label>
        <div class="seg" id="segMode"><button type="button" data-v="PERCENT">${ic('percent')} % per month</button><button type="button" data-v="FLAT">${ic('indian-rupee')} Fixed amount</button></div>
        <div class="grid2"><div id="rateBox">${fld('rate', 'Rate % / month', 'number', d.rate)}</div><div id="miBox">${fld('monthlyInterest', 'Interest every month', 'number', d.monthlyInterest || '', { pre: '₹', ph: '2000' })}</div><div id="monthsBox">${fld('months', 'Duration (months)', 'number', d.interestOnly && !(+d.months) ? '' : d.months, { ph: '2' })}</div></div>
        <div id="ioNote" class="alert info io-note">${ic('info')}<div>The customer pays only the interest every month and repays the full principal at the end. <b>Leave the duration empty</b> if you do not know when they will settle: the interest then keeps coming every month until they do.</div></div>
        <div id="flatBox">${fld('interest', 'Interest amount', 'number', d.interest, { pre: '₹', ph: '10000' })}</div>
        <div id="emiBox"><label class="fl">Collection frequency</label>
        <div class="seg" id="segFreq">${['Daily', 'Weekly', 'Monthly', 'One-time'].map(f => `<button type="button" data-v="${f}">${f}</button>`).join('')}</div>
        <div class="grid2"><div id="nBox">${fld('installments', 'No. of installments', 'number', d.installments)}</div>${fld('installmentAmount', 'Each installment', 'number', d.installmentAmount, { pre: '₹', hint: 'Auto-calculated, editable' })}</div>
        <label class="check" id="skipWrap"><input type="checkbox" id="f_skipSundays" ${d.skipSundays ? 'checked' : ''}> No collection on Sundays</label></div>
        <div class="grid2">${fld('startDate', 'Loan date', 'date', d.startDate, { req: 1 })}${fld('firstDueDate', 'First due date', 'date', d.firstDueDate, { req: 1 })}</div>
      </div>

      <div class="summary-card" id="sumCard"></div>

      <div class="form-sec"><div class="sec-t">${ic('bell')} Reminders & notes</div>
        <div class="switch-row" style="margin-bottom:12px"><div><b>Payment reminders</b><small>Show this customer in reminder lists</small></div>
          <label class="switch"><input type="checkbox" id="f_reminder" ${d.reminder !== false ? 'checked' : ''}><span></span></label></div>
        ${lateCfg().on || (c && c.lateFeeOff) ? `<div class="switch-row"><div><b>No late fee for this loan</b><small>Late fee is on for overdue loans (More > Late fee)</small></div><label class="switch"><input type="checkbox" id="f_lateFeeOff" ${d.lateFeeOff ? 'checked' : ''}><span></span></label></div>` : ''}
        <div class="fld"><label for="f_notes">Notes</label><div class="inp"><textarea id="f_notes" rows="3" placeholder="Collateral, references, terms...">${esc(d.notes || '')}</textarea></div></div>
      </div>
      ${c && (S.pmap[c.id] || []).length ? `<div class="alert warn">${ic('info')}<div>This customer already has ${(S.pmap[c.id] || []).length} payment(s). Changing amounts or dates recalculates the balance and schedule.</div></div>` : ''}
      <button class="btn primary block lg" type="submit">${ic('check')} ${c ? 'Save changes' : 'Create profile'}</button>
    </form>`);

    const F = n => $('#f_' + n);
    const setSeg = (sel, v) => $$(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === v));

    const isIo = () => st.type === 'Interest Only';
    function vis() {
      setSeg('#segType', st.type); setSeg('#segMode', st.mode); setSeg('#segFreq', st.freq);
      const io = isIo();
      $('#rateBox').hidden = st.mode !== 'PERCENT';
      $('#miBox').hidden = !(io && st.mode === 'FLAT');
      $('#flatBox').hidden = io || st.mode !== 'FLAT';
      $('#emiBox').hidden = io; $('#ioNote').hidden = !io;
      $('#segMode').innerHTML = io ? `<button type="button" data-v="PERCENT">${ic('percent')} % per month</button><button type="button" data-v="FLAT">${ic('indian-rupee')} Fixed amount a month</button>`
        : `<button type="button" data-v="PERCENT">${ic('percent')} % per month</button><button type="button" data-v="FLAT">${ic('indian-rupee')} Fixed amount</button>`;
      setSeg('#segMode', st.mode);
      $('#monthsBox label').textContent = io ? 'Months (optional)' : 'Duration (months)';
      F('months').placeholder = io ? 'Not fixed' : '2';
      icons();
      $('#skipWrap').hidden = st.freq !== 'Daily';
      $('#nBox').style.opacity = st.freq === 'One-time' ? .5 : 1;
      F('installments').readOnly = st.freq === 'One-time';
    }

    function calcIo() {
      const P = +F('principal').value || 0, months = Math.max(0, Math.round(+F('months').value || 0));
      const mi = st.mode === 'PERCENT' ? Math.round(P * (+F('rate').value || 0) / 100) : r2(+F('monthlyInterest').value || 0);
      if (st.firstAuto) F('firstDueDate').value = autoFirst(F('startDate').value, 'Monthly', 1);
      const first = F('firstDueDate').value, end = months > 0 && first ? addMonths(first, months - 1) : '';
      const rate = P > 0 ? r2(mi / P * 100) : 0, day = first ? pd(first).getDate() : 0;
      $('#sumCard').innerHTML = `<h4>${ic('calculator')} Loan summary</h4>
        <label>Interest every month</label><div class="sum-big">${inr(mi)}</div>
        <div class="sum-grid">
          <div><label>Principal</label><b>${inr(P)}</b></div><div><label>Rate</label><b>${rate ? rate + '% / month' : '-'}</b></div>
          <div><label>First interest due</label><b>${fd(first)}</b></div><div><label>Due every month on</label><b>${day ? 'Day ' + day : '-'}</b></div>
          <div><label>Principal repaid</label><b>${end ? fd(end) : 'When the customer settles'}</b></div>
          <div><label>${months ? 'Total interest (' + months + ' mo)' : 'Interest a year'}</label><b>${inr(mi * (months || 12))}</b></div>
          ${months ? `<div><label>Customer will pay</label><b>${inr(P + mi * months)}</b></div><div><label>Last month</label><b>${inr(P + mi)}</b></div>` : ''}
        </div>
        <div class="small" style="opacity:.8">If part of the principal is repaid early${st.mode === 'PERCENT' ? ', the monthly interest goes down from the next month' : ', the fixed interest stays the same (edit the amount if you agree a lower one)'}.</div>`;
      icons();
    }
    function calc() {
      if (isIo()) return calcIo();
      const P = +F('principal').value || 0;
      const months = +F('months').value || 0;
      let I = st.mode === 'PERCENT' ? r2(P * (+F('rate').value || 0) * months / 100) : r2(+F('interest').value || 0);
      if (st.mode === 'PERCENT') F('interest').value = I || '';
      const T = r2(P + I);
      if (st.freq === 'One-time') F('installments').value = 1;
      else if (st.mode === 'PERCENT' && st.freq === 'Monthly' && !st.nManual && months > 0) F('installments').value = Math.max(1, Math.round(months));
      const n = Math.max(1, Math.round(+F('installments').value || 1));
      if (st.instAuto) F('installmentAmount').value = T > 0 ? Math.ceil(T / n) : '';
      if (st.firstAuto) F('firstDueDate').value = autoFirst(F('startDate').value, st.freq, months);
      const inst = +F('installmentAmount').value || T / n;
      const sch = schedule({ frequency: st.freq, installments: n, firstDueDate: F('firstDueDate').value, startDate: F('startDate').value, skipSundays: F('skipSundays').checked });
      const fin = sch[sch.length - 1];
      const days = fin ? diffDays(F('startDate').value, fin) : 0;
      const eff = P > 0 && days > 0 ? r2(I / P * 100 / (days / 30)) : 0;
      const lastInst = r2(T - inst * (n - 1));
      $('#sumCard').innerHTML = `<h4>${ic('calculator')} Loan summary</h4>
        <label>Customer will pay</label><div class="sum-big">${inr(T)}</div>
        <div class="sum-grid">
          <div><label>Principal</label><b>${inr(P)}</b></div><div><label>Interest</label><b>${inr(I)}</b></div>
          <div><label>Installments</label><b>${n} x ${inr(inst)}</b>${n > 1 && Math.abs(lastInst - inst) > 0.01 && lastInst > 0 ? `<div style="font-size:11px;opacity:.75">last one ${inr(lastInst)}</div>` : ''}</div>
          <div><label>Effective rate</label><b>${eff ? eff + '% / month' : '-'}</b></div>
          <div><label>First due</label><b>${fd(F('firstDueDate').value)}</b></div><div><label>Final deadline</label><b>${fd(fin)}</b></div>
          <div><label>Duration</label><b>${days} days</b></div><div><label>Interest share</label><b>${T ? r2(I / T * 100) : 0}%</b></div>
        </div>
        ${inst * n < T - 0.5 ? `<div class="alert err" style="margin-bottom:0">${ic('circle-alert')}<div>Installments total ${inr(inst * n)} is less than ${inr(T)}.</div></div>` : ''}`;
      icons();
    }

    $('#segType').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      st.type = b.dataset.v;
      const p = PRESETS[st.type];
      if (p.mode) st.mode = p.mode;
      if (p.freq) st.freq = p.freq;
      if (p.n) { F('installments').value = p.n; st.nManual = true; }
      if (st.type === 'Monthly Interest') { st.nManual = false; if (!F('rate').value) F('rate').value = +s.DEFAULT_RATE || 2; }
      if (st.type === 'Interest Only' && !F('rate').value) F('rate').value = +s.DEFAULT_RATE || 2;
      st.instAuto = true; st.firstAuto = true;
      vis(); calc();
    };
    $('#segMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.mode = b.dataset.v; st.instAuto = true; vis(); calc(); };
    $('#segFreq').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; st.freq = b.dataset.v; st.instAuto = true; st.firstAuto = true;
      if (st.freq !== 'Monthly') st.nManual = true;
      vis(); calc();
    };
    ['principal', 'rate', 'months', 'interest', 'startDate', 'monthlyInterest'].forEach(n => F(n).addEventListener('input', () => { if (c && n !== 'startDate') st.instAuto = true; calc(); }));
    F('installments').addEventListener('input', () => { st.nManual = true; st.instAuto = true; calc(); });
    F('installmentAmount').addEventListener('input', () => { st.instAuto = false; calc(); });
    F('firstDueDate').addEventListener('input', () => { st.firstAuto = false; calc(); });
    F('skipSundays').addEventListener('change', calc);
    vis(); calc();

    // ---- language & location ----
    setSeg('#segLang', st.lang);
    $('#segLang').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.lang = b.dataset.v; setSeg('#segLang', st.lang); };
    const locPreview = () => {
      const tmp = { location: F('location').value.trim(), address: '' };
      const u = mapLink(tmp); $('#locView').hidden = !u; if (u) $('#locView').href = u;
    };
    F('location').addEventListener('input', locPreview); locPreview();
    $('#locBtn').onclick = () => {
      if (!navigator.geolocation) return toast('Location is not supported on this device', 'err');
      if (!window.isSecureContext) return toast('Location needs the https website (Vercel link)', 'err');
      $('#locMsg').textContent = 'Getting location... allow location access if asked.';
      navigator.geolocation.getCurrentPosition(async pos => {
        const lat = pos.coords.latitude.toFixed(6), lng = pos.coords.longitude.toFixed(6);
        F('location').value = lat + ',' + lng; locPreview();
        $('#locMsg').textContent = `Saved location (accuracy about ${Math.round(pos.coords.accuracy)} m).`;
        if (!F('address').value.trim()) {
          try {
            const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&accept-language=en`);
            const j = await r.json();
            if (j && j.display_name && !F('address').value.trim()) { F('address').value = j.display_name; $('#locMsg').textContent += ' Address filled from map.'; }
          } catch (e) { /* address lookup is optional */ }
        }
      }, err => {
        $('#locMsg').textContent = err.code === 1 ? 'Location permission denied. Allow it in browser settings.' : 'Could not get location. Try outdoors or paste a Maps link.';
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    };

    // Existing customer with this mobile: show their payment record before lending again.
    const hintPhone = () => {
      const ph = F('phone').value.replace(/\D/g, ''), box = $('#phoneHint');
      if (!box) return;
      const others = ph.length >= 10 ? S.db.customers.filter(x => normPhone(x.phone) === normPhone(ph) && (!c || x.id !== c.id)) : [];
      if (!others.length) { box.innerHTML = ''; return; }
      const r = rating(others[0]);
      box.innerHTML = `<div class="alert ${r.stars && r.stars <= 2 ? 'warn' : 'info'} phone-hint">${ic(r.stars && r.stars <= 2 ? 'shield-alert' : 'history')}<div><b>Existing customer: ${esc(others[0].name)}</b>
        <div class="stars sm">${stars(r.stars)}</div>${esc(r.label)}${r.score != null ? ' (' + r.score + '/100)' : ''}  |  ${others.length} loan(s), ${others.filter(x => x.status === 'Completed').length} closed, balance ${inr(others.reduce((a, x) => a + x.balance, 0))}</div></div>`;
      icons();
    };
    F('phone').addEventListener('input', hintPhone); hintPhone();

    $('#cf').onsubmit = async e => {
      e.preventDefault();
      const obj = {
        id: c ? c.id : '', name: F('name').value.trim(), phone: F('phone').value.trim(), altPhone: F('altPhone').value.trim(),
        email: F('email').value.trim(), address: F('address').value.trim(), idProof: F('idProof').value.trim(), guarantor: F('guarantor').value.trim(),
        loanType: st.type, principal: +F('principal').value || 0, interestMode: st.mode, rate: +F('rate').value || 0, months: +F('months').value || 0,
        interest: +F('interest').value || 0, frequency: st.freq, installments: +F('installments').value || 1,
        interestOnly: isIo(), monthlyInterest: +F('monthlyInterest').value || 0,
        installmentAmount: +F('installmentAmount').value || 0, skipSundays: F('skipSundays').checked,
        startDate: F('startDate').value, firstDueDate: F('firstDueDate').value, reminder: F('reminder').checked, notes: F('notes').value.trim(),
        location: F('location').value.trim(), language: st.lang, lateFeeOff: F('lateFeeOff') ? F('lateFeeOff').checked : !!(c && c.lateFeeOff)
      };
      if (!obj.name) return toast('Enter customer name', 'err');
      if (!/^\+?\d{10,13}$/.test(obj.phone.replace(/[\s-]/g, ''))) return toast('Enter a valid 10-digit mobile number', 'err');
      if (obj.principal <= 0) return toast('Enter the amount given', 'err');
      if (obj.interestOnly) {
        if (st.mode === 'PERCENT' && obj.rate <= 0) return toast('Enter the interest rate % a month', 'err');
        if (st.mode === 'FLAT' && obj.monthlyInterest <= 0) return toast('Enter the interest amount for each month', 'err');
      } else if (st.mode === 'PERCENT' && obj.months <= 0) return toast('Enter duration in months', 'err');
      try {
        const r = await api('saveCustomer', { customer: obj });
        toast(c ? 'Profile updated' : 'Profile created');
        location.hash = '#/customer/' + r.result.id;
        if (!c) setTimeout(() => { if (FT.afterNewLoan) FT.afterNewLoan(r.result.id); }, 600);
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  /* ---------------- payment sheet ---------------- */
  // pre: optional prefill for a new payment { amount, mode, date, note } (used by voice entry).
  function openPaySheet(c, pay, pre) {
    pre = pay ? {} : (pre || {});
    const due = dueNow(c), io = !!c.interestOnly;
    const def = pay ? pay.amount : (pre.amount || due || Math.min(c.installmentAmount, c.balance));
    // Interest-only: unpaid interest (and late fee) is what "Settle" adds to the principal.
    const settle = io ? r2(c.balance) : 0;
    const chips = (io ? [['Interest due', Math.max(0, r2(due - (c._io && c._io._termEnd && c._io._termEnd <= (c.nextDueDate > today() ? c.nextDueDate : today()) ? c.principalLeft : 0)))], ['1 month', c.installmentAmount], ['Settle in full', settle]]
      : [['Installment', Math.min(c.installmentAmount, c.balance)], ['Due now', due], ['Full balance', c.balance]]).filter((x, i, a) => x[1] > 0 && a.findIndex(y => y[1] === x[1]) === i);
    let mode = pay ? pay.mode : (pre.mode || 'Cash');
    let towards = pay ? (pay.towards || '') : '';
    sheet(`<h3>${pay ? 'Edit payment' : 'Record payment'}</h3><p class="sub">${esc(c.name)}  |  Balance ${inr(c.balance + (pay ? pay.amount : 0))}</p>
      <div class="amt-input"><span>₹</span><input id="pAmt" type="number" inputmode="decimal" step="any" min="0" value="${def || ''}"></div>
      ${pay ? '' : `<div class="quick">${chips.map(x => `<button type="button" data-v="${x[1]}">${x[0]}  ${inr(x[1])}</button>`).join('')}</div>`}
      <div class="grid2">
        <div class="fld"><label>Date</label><div class="inp"><input id="pDate" type="date" value="${pay ? pay.date : (pre.date || today())}" max="${today()}"></div></div>
        <div class="fld"><label>Time</label><div class="inp"><input id="pTime" type="time" value="${pay ? to24(pay.time) : nowTime()}"></div></div>
      </div>
      <div class="small muted" id="pDay" style="margin:-4px 2px 10px"></div>
      ${io ? `<label class="fl">This payment is for</label>
      <div class="seg wrap" id="pTow">${[['', 'Auto'], ['Interest', 'Interest'], ['Principal', 'Principal']].map(x => `<button type="button" data-v="${x[0]}" class="${x[0] === towards ? 'on' : ''}">${x[1]}</button>`).join('')}</div>
      <div class="small muted" id="pTowHint" style="margin:-4px 2px 10px"></div>` : ''}
      <label class="fl">Payment mode</label>
      <div class="seg wrap" id="pMode">${['Cash', 'UPI', 'Bank', 'Cheque', 'Other', 'Waiver'].map(m => `<button type="button" data-v="${m}" class="${m === mode ? 'on' : ''}">${m}</button>`).join('')}</div>
      <div class="fld"><label>Reference / UTR (optional)</label><div class="inp"><input id="pRef" value="${esc(pay ? pay.reference : '')}" placeholder="UPI ref, cheque no..."></div></div>
      <div class="fld"><label>Note (optional)</label><div class="inp"><input id="pNote" value="${esc(pay ? pay.note : (pre.note || ''))}"></div></div>
      <div class="small muted" id="pAfter" style="margin:0 2px 12px"></div>
      <button class="btn primary block lg" id="pSave">${ic('check')} ${pay ? 'Update payment' : 'Save payment'}</button>`, body => {
      const amt = $('#pAmt', body);
      const upd = () => {
        const a = +amt.value || 0, bal = c.balance + (pay ? pay.amount : 0);
        if (io) {
          // Preview of the split (an edited payment is shown as if it were new).
          const pend = Math.max(0, r2(c.balance - c.principalLeft)), prin = c.principalLeft;
          let toPrin = 0;
          if (towards !== 'Interest') toPrin = Math.max(0, Math.min(r2(a - Math.min(a, towards === 'Principal' ? 0 : pend)), prin));
          const toInt = r2(a - toPrin);
          $('#pTowHint', body).textContent = towards === 'Interest' ? 'All of it counts as interest (extra covers the coming months).' : towards === 'Principal' ? 'All of it reduces the principal.' : 'Unpaid interest is cleared first; the rest reduces the principal.';
          $('#pAfter', body).innerHTML = a > 0 && !pay ? `Interest <b>${inr(toInt)}</b>  |  Principal <b>${inr(toPrin)}</b><br>Principal left after this: <b>${inr(r2(prin - toPrin))}</b>` : '';
        } else
        $('#pAfter', body).innerHTML = a > 0 ? `Balance after this payment: <b>${inr(Math.max(0, bal - a))}</b>${a > bal + 0.5 ? ' <span style="color:var(--red)">(more than balance)</span>' : ''}` : '';
        $('#pDay', body).textContent = $('#pDate', body).value ? dayName($('#pDate', body).value) : '';
        $$('.quick button', body).forEach(b => b.classList.toggle('on', +b.dataset.v === a));
      };
      amt.oninput = upd; $('#pDate', body).oninput = upd; upd();
      setTimeout(() => amt.select(), 250);
      $$('.quick button', body).forEach(b => b.onclick = () => { amt.value = b.dataset.v; upd(); });
      $('#pMode', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; $$('#pMode button', body).forEach(x => x.classList.toggle('on', x === b)); };
      if (io) $('#pTow', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; towards = b.dataset.v; $$('#pTow button', body).forEach(x => x.classList.toggle('on', x === b)); upd(); };
      $('#pSave', body).onclick = async () => {
        const payment = { id: pay ? pay.id : undefined, customerId: c.id, amount: +amt.value || 0, date: $('#pDate', body).value, time: $('#pTime', body).value, mode, reference: $('#pRef', body).value.trim(), note: $('#pNote', body).value.trim(), towards: io ? towards : '' };
        if (payment.amount <= 0) return toast('Enter amount', 'err');
        if (!pay) payment.clientId = 'D' + Date.now().toString(36) + randHex(4);
        const saveOffline = () => {
          queuePayment(payment);
          closeSheet();
          toast('No internet. Payment saved on this phone and will sync automatically.');
          router();
          const np = (S.pmap[c.id] || []).find(x => x.clientId === payment.clientId);
          if (np) openReceipt(np, true);
        };
        if (!pay && !navigator.onLine) return saveOffline();
        try {
          const r = await api(pay ? 'updatePayment' : 'addPayment', { payment });
          closeSheet();
          toast(pay ? 'Payment updated' : 'Payment of ' + inr(payment.amount) + ' saved');
          router();
          if (!pay) {
            const np = (S.pmap[c.id] || []).find(x => x.id === r.result.id);
            if (np) openReceipt(np, true);
          }
        } catch (err) {
          if (!pay && err.offline) return saveOffline();
          toast(err.message, 'err');
        }
      };
    });
  }

  function openReceipt(p, fresh) {
    const c = S.cmap[p.customerId];
    if (!c) return;
    const build = lang => message('TPL_RECEIPT', c, lang, { amount: inr(p.amount), date: fd(p.date), day: dayIn(p.date, lang), time: p.time, mode: p.mode, balance: inr(p.balanceAfter) });
    const lang0 = langOf(c);
    sheet(`<h3>${fresh ? (p.pending ? 'Saved offline' : 'Payment saved') : 'Payment receipt'}</h3><p class="sub">${fresh ? (p.pending ? 'It will upload to the sheet when you are online. ' : '') + 'Send a receipt to ' + esc(c.name) + '?' : esc(c.name) + '  |  ' + inr(p.amount)}</p>
      ${langSeg(lang0)}
      <textarea class="msg-preview" id="rMsg">${esc(build(lang0))}</textarea>
      <div class="btn-grid" style="margin-top:12px">
        <button class="btn wa" id="rWa">${ic('message-circle')} WhatsApp</button>
        <button class="btn outline" id="rSms">${ic('message-square-text')} SMS</button>
        <button class="btn outline" id="rCopy">${ic('copy')} Copy</button>
        <button class="btn outline" data-act="closeSheet">${fresh ? 'Skip' : 'Close'}</button>
      </div>`, body => {
      const t = () => $('#rMsg', body).value;
      bindLang(body, lang0, l => { $('#rMsg', body).value = build(l); });
      $('#rWa', body).onclick = () => window.open(waLink(c.phone, t()), '_blank');
      $('#rSms', body).onclick = () => { location.href = smsLink(c.phone, t()); };
      $('#rCopy', body).onclick = () => copyText(t());
    });
  }

  /* ---------------- reminders / QR ---------------- */
  function openRemind(c) {
    const lang0 = langOf(c);
    sheet(`<h3>Send reminder</h3><p class="sub">${esc(c.name)}  |  due ${inr(dueNow(c) || c.installmentAmount)} on ${fd(c.nextDueDate)}</p>
      ${langSeg(lang0)}
      <textarea class="msg-preview" id="mMsg">${esc(message('TPL_REMINDER', c, lang0))}</textarea>
      <div class="opt-list" style="margin-top:12px">
        <button class="opt" id="mWa"><span class="oi c-green">${ic('message-circle')}</span><div>WhatsApp message<small>Opens chat with message ready</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="mQr"><span class="oi c-indigo">${ic('qr-code')}</span><div>WhatsApp with QR code<small>Share UPI QR image + message</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="mSms"><span class="oi c-violet">${ic('message-square-text')}</span><div>SMS<small>Send as text message</small></div>${ic('chevron-right', 'chev')}</button>
        ${c.email ? `<button class="opt" id="mMail"><span class="oi c-amber">${ic('mail')}</span><div>Email<small>${esc(c.email)}</small></div>${ic('chevron-right', 'chev')}</button>` : ''}
        <button class="opt" id="mCopy"><span class="oi c-teal">${ic('copy')}</span><div>Copy message</div>${ic('chevron-right', 'chev')}</button>
      </div>`, body => {
      const t = () => $('#mMsg', body).value;
      bindLang(body, lang0, l => { $('#mMsg', body).value = message('TPL_REMINDER', c, l); });
      $('#mWa', body).onclick = () => window.open(waLink(c.phone, t()), '_blank');
      $('#mSms', body).onclick = () => { location.href = smsLink(c.phone, t()); };
      $('#mCopy', body).onclick = () => copyText(t());
      $('#mQr', body).onclick = () => openQr(c, t());
      const mm = $('#mMail', body);
      if (mm) mm.onclick = () => { location.href = `mailto:${c.email}?subject=${encodeURIComponent((set().BUSINESS_NAME || 'FinTrack') + ' - Payment reminder')}&body=${encodeURIComponent(t())}`; };
    });
  }

  function qrCanvas(text, o) {
    if (!window.qrcode) throw new Error('QR library failed to load');
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(6, Math.floor(420 / n)), q = n * cell, padd = 44, W = q + padd * 2;
    const top = o ? 126 : padd;
    const H = o ? top + q + 150 : q + padd * 2;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    if (o) {
      x.fillStyle = '#0B3B36'; x.fillRect(0, 0, W, 96);
      x.fillStyle = '#ffffff'; x.textAlign = 'center';
      x.font = 'bold 30px "Plus Jakarta Sans", Arial'; x.fillText(String(o.title).slice(0, 28), W / 2, 46);
      x.font = '20px "Plus Jakarta Sans", Arial'; x.fillStyle = '#B8E6DE'; x.fillText('Scan & pay with any UPI app', W / 2, 78);
    }
    x.fillStyle = '#0F172A';
    for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (qr.isDark(r, cc)) x.fillRect(padd + cc * cell, top + r * cell, cell, cell);
    if (o) {
      const y = top + q + 50; x.textAlign = 'center';
      x.fillStyle = '#0F766E'; x.font = 'bold 40px "Plus Jakarta Sans", Arial'; x.fillText(o.amount, W / 2, y);
      x.fillStyle = '#334155'; x.font = '22px "Plus Jakarta Sans", Arial'; x.fillText(String(o.sub1).slice(0, 40), W / 2, y + 38);
      x.fillStyle = '#64748B'; x.font = '19px "Plus Jakarta Sans", Arial'; x.fillText(String(o.sub2).slice(0, 46), W / 2, y + 70);
    }
    return cv;
  }

  function openQr(c, presetMsg) {
    const s = set();
    if (!s.UPI_ID) {
      sheet(`<h3>UPI not set up</h3><p class="sub">Add your UPI ID in Settings to generate payment QR codes.</p>
        ${isAdmin() ? `<button class="btn primary block" data-act="nav" data-to="#/settings/upi">${ic('settings')} Open UPI settings</button>` : '<div class="alert warn">Ask the admin to add a UPI ID.</div>'}`);
      return;
    }
    const amt0 = dueNow(c) || Math.min(c.installmentAmount, c.balance);
    sheet(`<h3>Payment QR</h3><p class="sub">${esc(c.name)}  |  UPI ${esc(s.UPI_ID)}</p>
      <div class="fld"><label>Amount to request</label><div class="inp has-pre"><span class="pre">₹</span><input id="qAmt" type="number" inputmode="decimal" value="${amt0}"></div></div>
      <div class="qr-box" id="qBox"></div>
      ${presetMsg ? '' : `<label class="fl">Message language</label>${langSeg(langOf(c))}`}
      <div class="btn-grid">
        <button class="btn wa" id="qShare">${ic('share-2')} Share QR</button>
        <button class="btn outline" id="qWa">${ic('message-circle')} Text only</button>
        <button class="btn outline" id="qDl">${ic('download')} Download</button>
        <button class="btn outline" id="qLink">${ic('link')} Copy link</button>
      </div>
      <div class="small muted center" style="margin-top:10px">Share QR sends the image with the message (WhatsApp, email, etc). The link opens the customer's statement with a Pay button.</div>`, body => {
      let cv, lang = langOf(c);
      bindLang(body, lang, l => { lang = l; });
      const msg = () => {
        const a = +$('#qAmt', body).value || 0;
        return presetMsg || message('TPL_REQUEST', c, lang, { due_amount: inr(a), balance_after: inr(Math.max(0, c.balance - a)) });
      };
      const draw = () => {
        const a = +$('#qAmt', body).value || 0;
        try {
          cv = qrCanvas(upiUrl(a, 'Loan ' + c.id + ' ' + c.name), { title: s.BUSINESS_NAME || 'Pay', amount: inr(a), sub1: 'Pay to ' + s.UPI_ID, sub2: c.name + '  |  Balance ' + inr(c.balance) });
          const img = new Image(); img.src = cv.toDataURL('image/png'); img.alt = 'UPI QR';
          $('#qBox', body).innerHTML = ''; $('#qBox', body).appendChild(img);
        } catch (e) { $('#qBox', body).innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
      };
      draw();
      $('#qAmt', body).oninput = draw;
      const blob = () => new Promise(r => cv.toBlob(r, 'image/png'));
      $('#qShare', body).onclick = async () => {
        try {
          const file = new File([await blob()], `Pay_${c.id}.png`, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: msg(), title: 'Payment request' }); return; }
          downloadBlob(await blob(), `Pay_${c.id}.png`);
          window.open(waLink(c.phone, msg()), '_blank');
          toast('QR downloaded. Attach it in WhatsApp.');
        } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
      };
      $('#qWa', body).onclick = () => window.open(waLink(c.phone, msg()), '_blank');
      $('#qDl', body).onclick = async () => downloadBlob(await blob(), `Pay_${c.id}.png`);
      $('#qLink', body).onclick = () => copyText(payLink(c));
    });
  }

  function openFollowSheet(c) {
    sheet(`<h3>Add follow-up</h3><p class="sub">${esc(c.name)}</p>
      <div class="fld"><label>Remind on</label><div class="inp"><input type="date" id="fuDate" value="${addDays(today(), 1)}"></div></div>
      <div class="quick">${[['Tomorrow', 1], ['3 days', 3], ['1 week', 7], ['On next due', diffDays(today(), c.nextDueDate || today())]].filter(x => x[1] >= 0).map(x => `<button type="button" data-d="${x[1]}">${x[0]}</button>`).join('')}</div>
      <div class="fld"><label>Note</label><div class="inp"><textarea id="fuNote" rows="3" placeholder="Call about pending amount, visit shop..."></textarea></div></div>
      <button class="btn primary block lg" id="fuSave">${ic('calendar-plus')} Save follow-up</button>`, body => {
      $$('.quick button', body).forEach(b => b.onclick = () => { $('#fuDate', body).value = addDays(today(), +b.dataset.d); });
      $('#fuSave', body).onclick = async () => {
        try {
          await api('saveReminder', { reminder: { customerId: c.id, date: $('#fuDate', body).value, note: $('#fuNote', body).value.trim() } });
          closeSheet(); toast('Follow-up added'); router();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  }

  function quickPay() {
    const open = S.db.customers.filter(c => c.balance > 0).sort((a, b) => {
      const o = { Overdue: 0, 'Due Today': 1, Active: 2 };
      return (o[a.status] - o[b.status]) || a.name.localeCompare(b.name);
    });
    sheet(`<h3>Collect payment</h3><p class="sub">Choose a customer</p>
      <div class="searchbar" style="box-shadow:none;border:1.5px solid var(--line)">${ic('search')}<input id="qpQ" type="search" placeholder="Search name or phone"></div>
      <div class="list" id="qpList"></div>`, body => {
      const draw = () => {
        const q = $('#qpQ', body).value.toLowerCase();
        const l = open.filter(c => !q || (c.name + c.phone + c.id).toLowerCase().includes(q)).slice(0, 40);
        $('#qpList', body).innerHTML = l.length ? l.map(c => `<button class="li" data-qp="${esc(c.id)}">${avatar(c.name, 'sm')}<div class="li-main"><b>${esc(c.name)}</b><small>${esc(c.phone)}  |  bal ${inr(c.balance)}</small></div><div class="li-end"><b>${inr(dueNow(c) || c.installmentAmount)}</b>${pill(c.status)}</div></button>`).join('')
          : emptyState('users', 'No open loans', '');
        icons();
        $$('[data-qp]', body).forEach(b => b.onclick = () => openPaySheet(S.cmap[b.dataset.qp]));
      };
      $('#qpQ', body).oninput = draw; draw();
    });
  }

  /* =====================================================================
   * REMINDERS VIEW
   * ===================================================================== */
  function viewReminders() {
    const t = today(), days = +set().REMINDER_DAYS || 2, until = addDays(t, days);
    const open = S.db.customers.filter(c => c.balance > 0);
    const on = open.filter(c => c.reminder);
    const lists = {
      overdue: on.filter(c => c.status === 'Overdue').sort((a, b) => b.overdueAmount - a.overdueAmount),
      today: on.filter(c => c.status === 'Due Today'),
      upcoming: on.filter(c => c.nextDueDate > t && c.nextDueDate <= until && c.status !== 'Overdue').sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate)),
      follow: S.db.reminders.filter(r => r.status !== 'Done').sort((a, b) => a.date.localeCompare(b.date))
    };
    const muted = open.length - on.length;
    setTop('Reminders', { sub: `Due list for ${fd(t)}`, actions: [['file-down', 'dueReport']] });
    const tabs = [['overdue', 'Overdue'], ['today', 'Today'], ['upcoming', `Next ${days}d`], ['follow', 'Follow-ups']];
    const L = lists[S.remTab];
    const total = S.remTab === 'follow' ? 0 : L.reduce((a, c) => a + dueNow(c), 0);
    view(`<div class="tabs">${tabs.map(x => `<button class="${S.remTab === x[0] ? 'on' : ''}" data-act="remTab" data-v="${x[0]}"><b>${lists[x[0]].length}</b>${x[1]}</button>`).join('')}</div>
      ${S.remTab !== 'follow' && L.length ? `<div class="card split mt0"><div><label>${ic('users')} Customers</label><b>${L.length}</b></div><div><label>${ic('coins')} To collect</label><b>${inr(total)}</b></div></div>` : ''}
      <div id="remList">${S.remTab === 'follow' ? (L.length ? L.map(followCard).join('') : `<div class="card">${emptyState('calendar-check', 'No follow-ups', 'Add follow-ups from a customer profile')}</div>`)
        : (L.length ? L.map(remCard).join('') : `<div class="card">${emptyState('circle-check', 'Nothing here', S.remTab === 'overdue' ? 'No overdue customers' : 'No dues in this list')}</div>`)}</div>
      ${muted > 0 && S.remTab !== 'follow' ? `<div class="small muted center">${muted} customer(s) have reminders turned off.</div>` : ''}`);
  }

  function remCard(c) {
    const d = dueNow(c);
    const msg = message('TPL_REMINDER', c, langOf(c));
    return `<div class="rem-item"><div class="rem-top">${avatar(c.name, 'sm')}
      <button class="li-main" style="border:0;background:none;padding:0;text-align:left;color:inherit" data-act="nav" data-to="#/customer/${esc(c.id)}"><b>${esc(c.name)}</b>
      <small>${c.status === 'Overdue' ? `<span style="color:var(--red)">Overdue ${inr(c.overdueAmount)}</span>` : 'Due ' + rel(c.nextDueDate) + ', ' + fds(c.nextDueDate)}  |  bal ${inr(c.balance)}</small></button>
      <div class="li-end"><b>${inr(d)}</b>${pill(c.status)}</div></div>
      <div class="rem-acts">
        <a class="wa" href="${waLink(c.phone, msg)}" target="_blank" rel="noopener">${ic('message-circle')}Remind</a>
        <a href="tel:${esc(c.phone)}">${ic('phone')}Call</a>
        <button data-act="qr" data-id="${esc(c.id)}">${ic('qr-code')}QR</button>
        <button data-act="pay" data-id="${esc(c.id)}">${ic('plus')}Paid</button>
      </div></div>`;
  }

  function followCard(r) {
    const c = S.cmap[r.customerId];
    const late = r.date < today();
    return `<div class="rem-item"><div class="rem-top"><div class="pi-ic ${late ? 'c-red' : r.date === today() ? 'c-amber' : 'c-blue'}">${ic('calendar-clock')}</div>
      <div class="li-main"><b>${esc(r.customerName)}</b><small style="white-space:normal">${esc(r.note)}</small><small style="color:${late ? 'var(--red)' : 'inherit'}">${fd(r.date)}  |  ${rel(r.date)}</small></div></div>
      <div class="rem-acts">
        ${c ? `<a href="tel:${esc(c.phone)}">${ic('phone')}Call</a><a class="wa" href="${waLink(c.phone, 'Hello ' + c.name + ',')}" target="_blank" rel="noopener">${ic('message-circle')}Chat</a>` : '<span></span><span></span>'}
        <a href="${gcalLink('Follow up: ' + r.customerName, r.date, r.note)}" target="_blank" rel="noopener">${ic('calendar')}Calendar</a>
        <button data-act="fuDone" data-id="${esc(r.id)}">${ic('check')}Done</button>
      </div></div>`;
  }

  /* =====================================================================
   * REPORTS
   * ===================================================================== */
  function viewReports() {
    const t = today();
    setTop('Reports', { back: '#/more', sub: 'PDF reports to download or share' });
    const monthStart = t.slice(0, 8) + '01';
    view(`
      <div class="report-card"><div class="ri c-teal">${ic('chart-pie')}</div><div><b>Portfolio summary</b><p>All key figures with customer-wise position, totals and status.</p>
        <button class="btn sm primary" data-act="report" data-v="portfolio">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-green">${ic('banknote')}</div><div><b>Collections report</b><p>Every payment with date, day, time and mode for a period.</p>
        <div class="grid2"><div class="fld"><label>From</label><div class="inp"><input type="date" id="rFrom" value="${monthStart}"></div></div><div class="fld"><label>To</label><div class="inp"><input type="date" id="rTo" value="${t}"></div></div></div>
        <div class="quick" style="justify-content:flex-start">${[['Today', t, t], ['7 days', addDays(t, -6), t], ['This month', monthStart, t], ['Last month', addMonths(monthStart, -1), addDays(monthStart, -1)], ['All time', '2000-01-01', t]].map(x => `<button type="button" data-f="${x[1]}" data-t="${x[2]}">${x[0]}</button>`).join('')}</div>
        <button class="btn sm primary" data-act="report" data-v="collections">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-red">${ic('triangle-alert')}</div><div><b>Overdue report</b><p>Customers who missed installments, sorted by amount.</p>
        <button class="btn sm primary" data-act="report" data-v="overdue">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-amber">${ic('clipboard-list')}</div><div><b>Collection due list</b><p>Printable list for field collection with a blank "Collected" column.</p>
        <div class="fld"><label>Dues up to</label><div class="inp"><input type="date" id="rUntil" value="${addDays(t, +set().REMINDER_DAYS || 2)}"></div></div>
        <button class="btn sm primary" data-act="report" data-v="dues">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-indigo">${ic('user-round')}</div><div><b>Customer statement</b><p>Full statement with payment history and schedule.</p>
        <div class="fld"><div class="inp"><select id="rCust">${S.db.customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.id)})</option>`).join('') || '<option value="">No customers</option>'}</select></div></div>
        <button class="btn sm primary" data-act="report" data-v="statement">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-violet">${ic('landmark')}</div><div><b>Capital ledger</b><p>Investments and withdrawals with cash position.</p>
        <button class="btn sm primary" data-act="report" data-v="capital">${ic('file-down')} Generate PDF</button></div></div>

      <div class="report-card"><div class="ri c-blue">${ic('sheet')}</div><div><b>Export data (CSV)</b><p>Open in Excel or Google Sheets.</p>
        <div class="btn-row"><button class="btn sm outline" data-act="csv" data-v="customers">${ic('download')} Customers</button><button class="btn sm outline" data-act="csv" data-v="payments">${ic('download')} Payments</button></div></div></div>
    `);
    $$('[data-f]').forEach(b => b.onclick = () => { $('#rFrom').value = b.dataset.f; $('#rTo').value = b.dataset.t; });
  }

  function runReport(kind, extra) {
    const R = window.Reports, s = set();
    if (!R || !window.jspdf) { toast('PDF library not loaded. Check internet.', 'err'); return; }
    try {
      let out;
      const db = Object.assign({}, S.db, { today: today() });
      if (kind === 'portfolio') out = R.portfolio(db, calcStats(), s);
      else if (kind === 'collections') {
        const f = $('#rFrom').value, t = $('#rTo').value;
        if (!f || !t || f > t) return toast('Choose a valid date range', 'err');
        out = R.collections(db, f, t, s);
      } else if (kind === 'overdue') out = R.overdue(db, s);
      else if (kind === 'dues') out = R.dues(db, s, (extra && extra.until) || $('#rUntil').value || today());
      else if (kind === 'capital') out = R.capital(db, calcStats(), s);
      else if (kind === 'statement') {
        const id = (extra && extra.id) || ($('#rCust') && $('#rCust').value);
        const c = S.cmap[id]; if (!c) return toast('Choose a customer', 'err');
        const pays = (S.pmap[id] || []).slice().reverse();
        out = R.statement(c, pays, s, scheduleRows(c));
        out.phone = c.phone; out.email = c.email;
      }
      if (out) shareSheet(out);
    } catch (e) { console.error(e); toast(e.message, 'err'); }
  }

  function shareSheet(out) {
    const blob = out.doc.output('blob');
    const file = new File([blob], out.filename, { type: 'application/pdf' });
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    sheet(`<h3>Report ready</h3><p class="sub">${esc(out.filename)}  |  ${Math.max(1, Math.round(blob.size / 1024))} KB</p>
      <div class="opt-list">
        ${canShare ? `<button class="opt" id="sShare"><span class="oi c-teal">${ic('share-2')}</span><div>Share PDF<small>WhatsApp, Gmail, Drive, Telegram...</small></div>${ic('chevron-right', 'chev')}</button>` : ''}
        <button class="opt" id="sDl"><span class="oi c-blue">${ic('download')}</span><div>Download PDF<small>Save to this device</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="sView"><span class="oi c-indigo">${ic('eye')}</span><div>Preview / print</div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="sMail"><span class="oi c-amber">${ic('mail')}</span><div>Email with PDF attached<small>Sent from your Google account</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="sWa"><span class="oi c-green">${ic('message-circle')}</span><div>WhatsApp summary<small>Send key figures as text</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="sSms"><span class="oi c-violet">${ic('message-square-text')}</span><div>SMS summary</div>${ic('chevron-right', 'chev')}</button>
      </div>
      <div id="mailBox" hidden style="margin-top:12px"><div class="fld"><label>Send to</label><div class="inp"><input id="mailTo" type="email" placeholder="name@example.com" value="${esc(out.email || set().DIGEST_EMAIL || '')}"></div><small>Separate multiple emails with commas</small></div>
        <button class="btn primary block" id="mailSend">${ic('send')} Send email</button></div>`, body => {
      const sh = $('#sShare', body);
      if (sh) sh.onclick = async () => { try { await navigator.share({ files: [file], title: out.filename, text: out.text }); } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); } };
      $('#sDl', body).onclick = () => downloadBlob(blob, out.filename);
      $('#sView', body).onclick = () => { const u = URL.createObjectURL(blob); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); };
      $('#sWa', body).onclick = () => window.open(waLink(out.phone || '', out.text), '_blank');
      $('#sSms', body).onclick = () => { location.href = smsLink(out.phone || '', out.text); };
      $('#sMail', body).onclick = () => { $('#mailBox', body).hidden = false; $('#mailTo', body).focus(); };
      $('#mailSend', body).onclick = async () => {
        const to = $('#mailTo', body).value.trim();
        if (!to) return toast('Enter an email', 'err');
        try {
          const b64 = await blobToB64(blob);
          const r = await api('emailReport', { to, subject: out.subject || (brandName() + ' - ' + out.filename.replace(/\.pdf$/, '').replace(/_/g, ' ')), message: out.text + '\n\nPDF attached.', filename: out.filename, base64: b64, fromName: out.fromName || '' });
          toast('Email sent (' + r.remaining + ' left today)');
          closeSheet();
        } catch (e) { toast(e.message, 'err'); }
      };
    });
  }

  function csvExport(kind) {
    const rows = kind === 'payments' ? S.db.payments : S.db.customers;
    if (!rows.length) return toast('Nothing to export', 'err');
    const keys = Object.keys(rows[0]).filter(k => k !== 'shareKey');
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '\ufeff' + [keys.join(',')].concat(rows.map(r => keys.map(k => q(r[k])).join(','))).join('\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${kind}_${today()}.csv`);
  }

  function downloadBlob(blob, name) {
    const u = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 30000);
  }
  const blobToB64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); toast('Copied'); }
    catch (e) { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); toast('Copied'); }
  }

  /* =====================================================================
   * MORE / SETTINGS
   * ===================================================================== */
  function menuItem(icon, color, label, sub, attrs) {
    return `<button ${attrs}><span class="mi c-${color}">${ic(icon)}</span><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${ic('chevron-right', 'chev')}</button>`;
  }

  function viewMore() {
    const s = set(), dark = document.documentElement.dataset.theme === 'dark';
    setTop('More', { sub: s.BUSINESS_NAME });
    view(`<div class="me-card"><div class="avatar lg">${ic(isAdmin() ? 'shield-check' : 'user')}</div><div><b>${esc(brandName())}</b><small>${isAdmin() ? 'Administrator' : 'Staff'}  |  v${esc(S.db.version || '1.0')}</small></div>
        ${isAdmin() ? `<button class="btn sm outline me-edit" data-act="nav" data-to="#/settings/business">${ic('pencil')} Edit</button>` : ''}</div>
      <div class="sec-title">Business</div>
      <div class="menu">
        ${menuItem('file-text', 'indigo', 'Reports', 'PDF, share, email, CSV', 'data-act="nav" data-to="#/reports"')}
        ${isAdmin() ? menuItem('landmark', 'violet', 'Capital ledger', 'Money you put into the business', 'data-act="nav" data-to="#/capital"') : ''}
        ${menuItem('refresh-cw', 'blue', 'Sync now', 'Reload from Google Sheet', 'data-act="refresh"')}
        ${menuItem(S.queue.length ? 'cloud-off' : 'cloud-check', S.queue.length ? 'amber' : 'green', 'Pending sync', S.queue.length ? S.queue.length + ' offline payment(s) waiting' : 'All payments synced', 'data-act="nav" data-to="#/sync"')}
        ${isAdmin() ? menuItem('trash-2', 'red', 'Bin', 'Restore deleted items (30 days)', 'data-act="nav" data-to="#/bin"') : ''}
      </div>
      <div class="sec-title">Tools</div>
      <div class="menu">
        ${menuItem('qr-code', 'teal', 'UPI collect', 'Amount QR to show or share', 'data-act="nav" data-to="#/upi"')}
        ${menuItem('scan-line', 'indigo', 'QR scanner', 'Check any UPI QR before paying', 'data-act="nav" data-to="#/scan"')}
        ${menuItem('calendar-days', 'red', 'Calendar', 'Festivals, holidays, dues and events', 'data-act="nav" data-to="#/calendar"')}
        ${menuItem('calculator', 'amber', 'Calculators', 'GST, TDS, EMI, interest, SIP and more', 'data-act="nav" data-to="#/calc"')}
      </div>
      ${isAdmin() ? `<div class="sec-title">Personal  |  only you can see</div><div class="menu">
        ${menuItem('notebook-pen', 'amber', 'Notes', 'Checklists, pins, tags, reminders', 'data-act="nav" data-to="#/notes"')}
        ${menuItem('piggy-bank', 'green', 'My money', 'Personal income and expenses', 'data-act="nav" data-to="#/money"')}
        ${menuItem('briefcase-business', 'violet', 'Freelance', 'Clients, quotes, projects, time, recurring', 'data-act="nav" data-to="#/work"')}
        ${menuItem('receipt-text', 'indigo', 'Invoices', 'Freelance invoices as PDF', 'data-act="nav" data-to="#/invoices"')}
        ${menuItem('contact-round', 'blue', 'Business cards', 'Cards of people you meet, with location', 'data-act="nav" data-to="#/cards"')}
        ${menuItem('id-card', 'violet', 'My business card', 'Share your card, QR and contact', 'data-act="nav" data-to="#/mycard"')}
        ${menuItem('map-pinned', 'green', 'Saved places', 'Save a location and find it on the map', 'data-act="nav" data-to="#/places"')}
      </div>` : ''}
      ${isAdmin() ? `<div class="sec-title">Admin settings</div><div class="menu">
        ${menuItem('building-2', 'teal', 'Brand & business profile', 'Brand name on messages, QR, PDFs; contact', 'data-act="nav" data-to="#/settings/business"')}
        ${menuItem('qr-code', 'green', 'UPI & payments', s.UPI_ID || 'Not set', 'data-act="nav" data-to="#/settings/upi"')}
        ${menuItem('message-square-text', 'amber', 'Reminders & messages', 'Templates, daily email', 'data-act="nav" data-to="#/settings/messages"')}
        ${menuItem('timer-reset', 'orange', 'Late fee', lateCfg().on ? 'On  |  ' + (lateCfg().fixed ? inr(lateCfg().value) + ' per late installment' : lateCfg().value + '% a month') : 'Off', 'data-act="nav" data-to="#/latefee"')}
        ${menuItem('shield-check', 'red', 'Security', 'Passwords, staff access, devices', 'data-act="nav" data-to="#/settings/security"')}
        ${menuItem('history', 'blue', 'Activity log', 'Every change with time', 'data-act="nav" data-to="#/log"')}
        ${menuItem('calculator', 'violet', 'Recalculate balances', 'Rebuild all totals in the sheet', 'data-act="recalc"')}
      </div>` : ''}
      <div class="sec-title">App</div>
      <div class="menu">
        ${menuItem('smartphone', 'blue', 'Install as mobile app', 'Home screen icon, works offline', 'data-act="nav" data-to="#/install"')}
        ${menuItem(lockCfg() ? 'lock-keyhole' : 'lock-open', 'teal', 'App lock', lockCfg() ? 'On  |  PIN' + (lockCfg().bio ? ' + fingerprint' : '') : 'Off  |  set a PIN or fingerprint', 'data-act="nav" data-to="#/settings/applock"')}
        ${menuItem('palette', 'indigo', 'Appearance', (FT.appearanceLabel ? FT.appearanceLabel() : (dark ? 'Dark' : 'Light')), 'data-act="nav" data-to="#/appearance"')}
        ${configured() ? '' : menuItem('server', 'teal', 'Backend connection', apiUrl().slice(0, 42) + '...', 'data-act="changeApi"')}
        <button data-act="logout"><span class="mi c-red">${ic('log-out')}</span><span style="color:var(--red)">Logout</span>${ic('chevron-right', 'chev')}</button>
      </div>
      <div class="small muted center" style="margin-top:18px">FinTrack  |  data stored in your Google Sheet</div>`);
  }

  async function viewAppLock() {
    const cfg = lockCfg();
    const bio = await bioSupported();
    if (location.hash !== '#/settings/applock') return;
    setTop('App lock', { back: '#/more', sub: 'Quick unlock on this phone' });
    if (cfg) {
      view(`<div class="alert info">${ic('shield-check')}<div><b>App lock is on.</b> PIN (${cfg.len} digits)${cfg.bio ? ' and fingerprint / face' : ''}. You stay signed in for 30 days on this phone.</div></div>
        <div class="form-sec"><div class="sec-t">${ic('timer')} Lock the app</div>
          <div class="seg wrap" id="lockAfter">${[[0, 'Immediately'], [1, 'After 1 min'], [5, 'After 5 min'], [15, 'After 15 min']].map(x => `<button type="button" data-v="${x[0]}" class="${(cfg.after || 0) === x[0] ? 'on' : ''}">${x[1]}</button>`).join('')}</div>
          <small class="muted">when you leave or switch away from the app.</small></div>
        <div class="form-sec"><div class="sec-t">${ic('fingerprint')} Fingerprint / face unlock</div>
          ${bio ? `<div class="switch-row"><div><b>Use fingerprint or face</b><small>Uses this phone's screen lock</small></div><label class="switch"><input type="checkbox" id="bioTog" ${cfg.bio ? 'checked' : ''}><span></span></label></div>`
            : `<div class="small muted">Not available here. It needs a phone with fingerprint or face unlock, opened from the https website (Vercel link).</div>`}</div>
        <div class="btn-grid"><button class="btn outline" data-act="lockNow">${ic('lock')} Lock now</button><button class="btn danger" id="lockOff">${ic('lock-open')} Turn off</button></div>`);
      $('#lockAfter').onclick = e => { const b = e.target.closest('button'); if (!b) return; cfg.after = +b.dataset.v; LS.set('lock', cfg); $$('#lockAfter button').forEach(x => x.classList.toggle('on', x === b)); toast('Saved'); };
      const tog = $('#bioTog');
      if (tog) tog.onchange = async () => {
        if (!tog.checked) { delete cfg.bio; LS.set('lock', cfg); toast('Fingerprint unlock off'); return; }
        try {
          const cred = await navigator.credentials.create({ publicKey: {
            challenge: crypto.getRandomValues(new Uint8Array(32)),
            rp: { name: 'FinTrack', id: location.hostname },
            user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'fintrack-' + S.role, displayName: (set().BUSINESS_NAME || 'FinTrack') + ' (' + S.role + ')' },
            pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
            authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
            timeout: 60000, attestation: 'none'
          } });
          cfg.bio = b64u(cred.rawId); LS.set('lock', cfg); toast('Fingerprint / face unlock enabled');
        } catch (e) { tog.checked = false; toast(e.name === 'NotAllowedError' ? 'Cancelled' : e.message, 'err'); }
      };
      $('#lockOff').onclick = async () => {
        if (!await confirmBox('Turn off app lock?', 'You will stay signed in until the session ends.', { ok: 'Turn off' })) return;
        LS.del('lock'); toast('App lock turned off'); router();
      };
      return;
    }
    view(`<div class="form-sec"><div class="sec-t">${ic('lock-keyhole')} Set a PIN</div>
      <p class="small muted" style="margin-top:-6px">Open the app with a PIN${bio ? ' or fingerprint' : ''} instead of typing the password. You stay signed in for 30 days on this phone. 5 wrong PINs log you out.</p>
      <label class="fl">PIN length</label><div class="seg" id="pinLen"><button type="button" data-v="4" class="on">4 digits</button><button type="button" data-v="6">6 digits</button></div>
      <div class="fld"><label>New PIN</label><div class="inp"><input id="pin1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"></div></div>
      <div class="fld"><label>Confirm PIN</label><div class="inp"><input id="pin2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off"></div></div>
      ${pwdField('pinPwd', 'Your login password (one time)')}</div>
      <button class="btn primary block lg" id="pinSave">${ic('shield-check')} Turn on app lock</button>`);
    let len = 4;
    $('#pinLen').onclick = e => { const b = e.target.closest('button'); if (!b) return; len = +b.dataset.v; $$('#pinLen button').forEach(x => x.classList.toggle('on', x === b)); $('#pin1').maxLength = len; $('#pin2').maxLength = len; };
    $('#pinSave').onclick = async () => {
      const a = $('#pin1').value, b = $('#pin2').value;
      if (!new RegExp('^\\d{' + len + '}$').test(a)) return toast(`PIN must be ${len} digits`, 'err');
      if (a !== b) return toast('PINs do not match', 'err');
      if (/^(\d)\1+$/.test(a) || '0123456789'.includes(a) || '9876543210'.includes(a)) return toast('PIN is too easy to guess', 'err');
      try {
        await api('rememberDevice', { password: $('#pinPwd').value });
        const salt = randHex(16);
        LS.set('lock', { len, salt, hash: pinHash(a, salt), after: 1 });
        toast('App lock is on');
        viewAppLock(); icons();
      } catch (e) { toast(e.message, 'err'); }
    };
  }

  async function viewBin() {
    if (!isAdmin()) { location.hash = '#/more'; return; }
    setTop('Bin', { back: '#/more', sub: 'Deleted items are kept for 30 days' });
    view(`<div class="card">${emptyState('trash-2', 'Loading...', '')}</div>`); icons();
    try {
      const items = await api('getBin', {}, { silent: true });
      if (location.hash !== '#/bin') return;
      const icon = { Customer: ['user-x', 'c-red'], Payment: ['receipt', 'c-amber'], Capital: ['landmark', 'c-blue'], Note: ['notebook-pen', 'c-amber'], Event: ['calendar-days', 'c-violet'], Money: ['piggy-bank', 'c-green'], Invoice: ['receipt-text', 'c-indigo'], Card: ['contact-round', 'c-blue'], Place: ['map-pinned', 'c-green'], Quote: ['file-text', 'c-violet'], Client: ['user-round', 'c-blue'], Project: ['kanban', 'c-amber'], Time: ['timer', 'c-teal'], Recurring: ['repeat', 'c-green'] };
      view(`<div class="alert info">${ic('info')}<div>Restore anything deleted by mistake within 30 days. After that it is removed permanently.</div></div>
        ${items.length ? items.map(b => `<div class="rem-item"><div class="rem-top"><div class="pi-ic ${(icon[b.type] || icon.Payment)[1]}">${ic((icon[b.type] || icon.Payment)[0])}</div>
          <div class="li-main"><b>${esc(b.name)}</b><small style="white-space:normal">${esc(b.type)} ${esc(b.refId)}  |  ${esc(b.summary)}</small>
          <small>Deleted ${fdt(b.deletedAt)} by ${esc(b.deletedBy)}  |  <span style="color:${b.daysLeft <= 3 ? 'var(--red)' : 'inherit'}">${b.daysLeft} day${b.daysLeft === 1 ? '' : 's'} left</span></small></div></div>
          <div class="btn-grid" style="margin-top:12px"><button class="btn sm primary" data-act="binRestore" data-id="${esc(b.id)}">${ic('undo-2')} Restore</button>
          <button class="btn sm danger" data-act="binPurge" data-id="${esc(b.id)}">${ic('trash-2')} Delete forever</button></div></div>`).join('')
          : `<div class="card">${emptyState('trash-2', 'Bin is empty', 'Deleted customers, payments, notes, events, money entries and invoices appear here')}</div>`}`);
      icons();
    } catch (e) { toast(e.message, 'err'); }
  }

  function viewSync() {
    setTop('Pending sync', { back: '#/more', sub: S.queue.length + ' payment(s) on this phone' });
    view(`<div class="alert ${navigator.onLine ? 'info' : 'warn'}">${ic(navigator.onLine ? 'wifi' : 'wifi-off')}<div>${navigator.onLine ? 'You are online. Payments sync automatically.' : 'You are offline. Payments will sync when internet is back.'}</div></div>
      ${S.queue.length ? `<div class="card">${S.queue.map(q => {
        const c = S.cmap[q.payment.customerId];
        return `<div class="pay-item"><div class="pi-ic ${q.error ? 'c-red' : 'c-amber'}">${ic(q.error ? 'circle-alert' : 'cloud-off')}</div>
          <div class="pi-main"><b>${inr(q.payment.amount)}</b><small style="color:var(--text);font-weight:700">${esc(c ? c.name : q.payment.customerId)}</small>
          <small>${fd(q.payment.date)}  |  ${esc(time12(q.payment.time))}  |  ${esc(q.payment.mode)}</small>${q.error ? `<small style="color:var(--red);white-space:normal">${esc(q.error)}</small>` : ''}</div>
          <div class="pi-side"><div class="pi-acts"><button class="mini danger" data-act="qDiscard" data-id="${esc(q.clientId)}" aria-label="Discard">${ic('trash-2')}</button></div></div></div>`;
      }).join('')}</div>
      <button class="btn primary block lg" data-act="syncNow">${ic('refresh-cw')} Sync now</button>`
        : `<div class="card">${emptyState('cloud-check', 'Everything is synced', 'Payments saved offline will appear here until they upload')}</div>`}`);
  }

  function viewSettings(section) {
    if (section === 'applock') { viewAppLock(); return; }
    if (!isAdmin()) { location.hash = '#/more'; return; }
    const s = set();
    const sf = (k, label, type, o) => fld('s_' + k, label, type || 'text', s[k], o).replace(`id="f_s_${k}"`, `id="s_${k}"`).replace(`for="f_s_${k}"`, `for="s_${k}"`);
    const ta = (k, label, rows) => `<div class="fld"><label>${esc(label)}</label><div class="inp"><textarea id="s_${k}" rows="${rows || 7}">${esc(s[k] || DEFAULT_TPL[k] || '')}</textarea></div></div>`;
    const yn = (k, label, sub) => `<div class="switch-row" style="margin-bottom:14px"><div><b>${esc(label)}</b><small>${esc(sub)}</small></div><label class="switch"><input type="checkbox" id="s_${k}" ${/^yes$/i.test(s[k]) ? 'checked' : ''}><span></span></label></div>`;
    const save = (keys, needPwd) => async () => {
      const settings = {};
      keys.forEach(k => { const el = $('#s_' + k); settings[k] = el.type === 'checkbox' ? (el.checked ? 'Yes' : 'No') : el.value.trim(); });
      if ('BUSINESS_NAME' in settings && !settings.BUSINESS_NAME) return toast('Enter a brand name', 'err');
      const payload = { settings };
      if (needPwd) { payload.password = $('#s_pwd').value; if (!payload.password) return toast('Enter admin password to confirm', 'err'); }
      try { await api('saveSettings', payload); toast('Settings saved'); router(); } catch (e) { toast(e.message, 'err'); }
    };

    if (section === 'business') {
      setTop('Brand & business profile', { back: '#/more' });
      view(`<div class="form-sec"><div class="sec-t">${ic('badge-check')} Brand</div>${sf('BUSINESS_NAME', 'Brand name', 'text', { req: 1, hint: 'Shown at the top of the app, on the login screen, in customer WhatsApp/SMS/email messages, UPI QR cards, PDF reports and emails. Invoices have their own brand in Invoices > Brand & details.' })}
        <div class="brand-prev" id="bPrev"></div></div><div class="form-sec"><div class="sec-t">${ic('id-card')} Business details</div>${sf('OWNER_NAME', 'Owner name')}${sf('OWNER_PHONE', 'Contact number', 'tel')}
        ${ta('BUSINESS_ADDRESS', 'Address', 2)}${sf('DEFAULT_RATE', 'Default interest % / month', 'number')}
        ${sf('PUBLIC_URL', 'Website URL', 'url', { ph: 'https://yourname.vercel.app', hint: 'Used to build customer payment links. Leave blank to use this site address.' })}</div>
        <button class="btn primary block lg" id="sv">${ic('check')} Save</button>`);
      $('#sv').onclick = save(['BUSINESS_NAME', 'OWNER_NAME', 'OWNER_PHONE', 'BUSINESS_ADDRESS', 'DEFAULT_RATE', 'PUBLIC_URL']);
      const bp = () => { const n = $('#s_BUSINESS_NAME').value.trim() || 'Your brand'; $('#bPrev').innerHTML = `<small>${ic('message-circle')} How customers will see it</small><div class="bp-msg">Dear Customer,<br>We received your payment of ₹5,000. Balance due: ₹20,000.<br><br>Thank you - <b>${esc(n)}</b></div>`; icons(); };
      $('#s_BUSINESS_NAME').maxLength = 60; $('#s_BUSINESS_NAME').oninput = bp; bp();
    } else if (section === 'upi') {
      setTop('UPI & payments', { back: '#/more' });
      view(`<div class="form-sec"><div class="sec-t">${ic('qr-code')} Collection account</div>
        ${sf('UPI_ID', 'UPI ID', 'text', { ph: 'yourname@okaxis' })}${sf('UPI_NAME', 'Payee name', 'text', { ph: 'Name shown in UPI apps' })}
        <div class="qr-box" id="upiPrev"></div><div class="small muted center" style="margin-bottom:12px">Preview: open-amount QR for your UPI ID</div></div>
        <div class="form-sec"><div class="sec-t">${ic('lock')} Confirm with password</div>${pwdField('s_pwd', 'Admin password')}
        <div class="alert warn" style="margin:0">${ic('shield-alert')}<div>Every UPI change is recorded in the activity log.</div></div></div>
        <button class="btn primary block lg" id="sv">${ic('check')} Save UPI details</button>`);
      const prev = () => {
        const id = $('#s_UPI_ID').value.trim(), nm = $('#s_UPI_NAME').value.trim();
        if (!id) { $('#upiPrev').innerHTML = `<div class="small muted">Enter a UPI ID to preview</div>`; return; }
        try { const cv = qrCanvas(`upi://pay?pa=${id}&pn=${encodeURIComponent(nm || 'Payee')}&cu=INR`); cv.style.width = '180px'; $('#upiPrev').innerHTML = ''; $('#upiPrev').appendChild(cv); } catch (e) {}
      };
      $('#s_UPI_ID').oninput = prev; $('#s_UPI_NAME').oninput = prev; prev();
      $('#sv').onclick = save(['UPI_ID', 'UPI_NAME'], true);
    } else if (section === 'messages') {
      setTop('Reminders & messages', { back: '#/more' });
      view(`<div class="form-sec"><div class="sec-t">${ic('bell')} Reminder settings</div>
        ${sf('REMINDER_DAYS', 'Show upcoming dues within (days)', 'number')}
        ${yn('DAILY_DIGEST', 'Daily summary email', 'At 8 AM: overdue, due today and upcoming')}
        ${sf('DIGEST_EMAIL', 'Summary email address', 'email', { ph: 'Blank = your Google account' })}
        ${yn('EMAIL_CUSTOMERS', 'Auto email customers', 'Daily reminder to customers who have an email')}</div>
        <div class="form-sec"><div class="sec-t">${ic('languages')} Message templates</div>
        <p class="small muted" style="margin-top:-6px">Each customer gets messages in the language chosen on their profile.</p>
        ${langSeg('English')}
        ${LANGS.map(l => `<div class="tpl-group" data-lang="${l}" ${l === 'English' ? '' : 'hidden'}>
          ${ta('TPL_REMINDER' + LANG_SUFFIX[l], 'Reminder message (' + l + ')')}${ta('TPL_REQUEST' + LANG_SUFFIX[l], 'Payment request with QR (' + l + ')', 6)}${ta('TPL_RECEIPT' + LANG_SUFFIX[l], 'Payment receipt (' + l + ')')}</div>`).join('')}
        <div class="ph-help">Placeholders: <code>{name}</code> <code>{business}</code> <code>{due_amount}</code> <code>{due_date}</code> <code>{installment}</code> <code>{paid}</code> <code>{total}</code> <code>{balance}</code> <code>{overdue}</code> <code>{upi}</code> <code>{link}</code> <code>{phone}</code> <code>{late_fee}</code>. Receipt also: <code>{amount}</code> <code>{date}</code> <code>{day}</code> <code>{time}</code> <code>{mode}</code></div></div>
        <button class="btn primary block lg" id="sv">${ic('check')} Save</button>`);
      bindLang($('#view'), 'English', l => $$('.tpl-group').forEach(g => { g.hidden = g.dataset.lang !== l; }));
      const tplKeys = [];
      LANGS.forEach(l => ['TPL_REMINDER', 'TPL_REQUEST', 'TPL_RECEIPT'].forEach(k => tplKeys.push(k + LANG_SUFFIX[l])));
      $('#sv').onclick = save(['REMINDER_DAYS', 'DAILY_DIGEST', 'DIGEST_EMAIL', 'EMAIL_CUSTOMERS'].concat(tplKeys));
    } else if (section === 'security') {
      setTop('Security', { back: '#/more' });
      view(`<form class="form-sec" id="pwForm"><div class="sec-t">${ic('key-round')} Change admin password</div>
        ${pwdField('pwCur', 'Current password')}${pwdField('pwNew', 'New password')}${pwdField('pwNew2', 'Confirm new password')}
        <small class="muted" style="display:block;margin:-4px 2px 12px">Minimum 8 characters with letters and numbers. Other devices will be logged out.</small>
        <button class="btn primary block" type="submit">${ic('check')} Update password</button></form>
        <form class="form-sec" id="stForm"><div class="sec-t">${ic('users')} Staff access</div>
        <p class="small muted" style="margin-top:-6px">Staff can view customers, record payments and send reminders. They cannot edit or delete profiles, payments or settings.</p>
        <div class="alert ${S.db.staffEnabled ? 'info' : 'warn'}">${ic(S.db.staffEnabled ? 'circle-check' : 'info')}<div>Staff login is <b>${S.db.staffEnabled ? 'enabled' : 'disabled'}</b>.</div></div>
        ${pwdField('stPwd', 'Staff password (blank to disable)').replace('required', '')}${pwdField('stAdmin', 'Your admin password')}
        <button class="btn primary block" type="submit">${ic('check')} Save staff access</button></form>
        <div class="form-sec"><div class="sec-t">${ic('monitor-smartphone')} Devices</div>
        <p class="small muted" style="margin-top:-6px">Sessions expire automatically after 12 hours. 6 wrong passwords lock login for 15 minutes.</p>
        <button class="btn danger block" data-act="logoutAll">${ic('log-out')} Logout all other devices</button></div>`);
      $('#pwForm').onsubmit = async e => {
        e.preventDefault();
        if ($('#pwNew').value !== $('#pwNew2').value) return toast('Passwords do not match', 'err');
        try { await api('changePassword', { current: $('#pwCur').value, newPassword: $('#pwNew').value }); toast('Password updated'); e.target.reset(); } catch (err) { toast(err.message, 'err'); }
      };
      $('#stForm').onsubmit = async e => {
        e.preventDefault();
        try { const r = await api('setStaffPassword', { password: $('#stPwd').value, adminPassword: $('#stAdmin').value }); S.db.staffEnabled = r.staff; toast(r.staff ? 'Staff password saved' : 'Staff access disabled'); router(); } catch (err) { toast(err.message, 'err'); }
      };
    } else location.hash = '#/more';
  }

  function viewCapital() {
    if (!isAdmin()) { location.hash = '#/more'; return; }
    const st = calcStats();
    const list = S.db.capital.slice().sort((a, b) => b.date.localeCompare(a.date));
    setTop('Capital ledger', { back: '#/more', actions: [['plus', 'capAdd']] });
    view(`<section class="hero"><div class="hero-label">${ic('landmark')} Net capital invested</div><div class="hero-amt">${inr(st.capital)}</div>
      <div class="hero-sub">Given out ${inr(st.disbursed)}  |  Collected ${inr(st.collected)}</div>
      <div class="hero-foot" style="margin-top:12px"><span>Cash in hand</span><b>${inr(st.cashInHand)}</b></div></section>
      ${st.cashInHand < 0 ? `<div class="alert warn">${ic('info')}<div>Cash in hand is negative: you have lent more than recorded capital. Add an investment entry for the money you used.</div></div>` : ''}
      <div class="btn-row"><button class="btn primary" data-act="capAdd" data-v="Investment">${ic('plus')} Add investment</button><button class="btn outline" data-act="capAdd" data-v="Withdrawal">${ic('minus')} Withdrawal</button></div>
      <div class="card"><div class="card-h">Entries <span class="count">${list.length}</span></div>
      ${list.length ? list.map(k => `<div class="pay-item"><div class="pi-ic ${k.type === 'Withdrawal' ? 'c-red' : 'c-green'}">${ic(k.type === 'Withdrawal' ? 'arrow-up-right' : 'arrow-down-left')}</div>
        <div class="pi-main"><b style="color:${k.type === 'Withdrawal' ? 'var(--red)' : 'var(--green)'}">${k.type === 'Withdrawal' ? '- ' : '+ '}${inr(k.amount)}</b><small>${esc(k.type)}  |  ${fd(k.date)}</small>${k.note ? `<small>${esc(k.note)}</small>` : ''}</div>
        <div class="pi-side"><div class="pi-acts"><button class="mini" data-act="capEdit" data-id="${esc(k.id)}">${ic('pencil')}</button><button class="mini danger" data-act="capDel" data-id="${esc(k.id)}">${ic('trash-2')}</button></div></div></div>`).join('')
        : emptyState('piggy-bank', 'No capital entries', 'Record the money you invest in the business to track cash in hand')}</div>`);
  }

  function openCapSheet(entry, type) {
    const e = entry || { type: type || 'Investment', date: today(), amount: '', note: '' };
    let t = e.type;
    sheet(`<h3>${entry ? 'Edit entry' : 'Capital entry'}</h3><p class="sub">Money moving in or out of the business</p>
      <div class="seg" id="kType"><button type="button" data-v="Investment" class="${t === 'Investment' ? 'on' : ''}">Investment</button><button type="button" data-v="Withdrawal" class="${t === 'Withdrawal' ? 'on' : ''}">Withdrawal</button></div>
      <div class="amt-input"><span>₹</span><input id="kAmt" type="number" inputmode="decimal" value="${e.amount}"></div>
      <div class="fld"><label>Date</label><div class="inp"><input type="date" id="kDate" value="${e.date}"></div></div>
      <div class="fld"><label>Note</label><div class="inp"><input id="kNote" value="${esc(e.note)}" placeholder="Own funds, partner, bank..."></div></div>
      <button class="btn primary block lg" id="kSave">${ic('check')} Save</button>`, body => {
      $('#kType', body).onclick = ev => { const b = ev.target.closest('button'); if (!b) return; t = b.dataset.v; $$('#kType button', body).forEach(x => x.classList.toggle('on', x === b)); };
      setTimeout(() => $('#kAmt', body).focus(), 250);
      $('#kSave', body).onclick = async () => {
        try { await api('saveCapital', { entry: { id: entry ? entry.id : '', type: t, amount: +$('#kAmt', body).value || 0, date: $('#kDate', body).value, note: $('#kNote', body).value.trim() } }); closeSheet(); toast('Saved'); router(); }
        catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  async function viewLog() {
    if (!isAdmin()) { location.hash = '#/more'; return; }
    setTop('Activity log', { back: '#/more' });
    view(`<div class="card">${emptyState('history', 'Loading...', '')}</div>`); icons();
    try {
      const logs = await api('getLog', {}, { silent: true });
      if (location.hash !== '#/log') return;
      view(`<div class="card">${logs.length ? logs.map(l => `<div class="log-item"><b>${esc(l.action)}</b> <span class="tag">${esc(l.user)}</span><small>${esc(l.details)}</small><small>${fdt(l.ts)}</small></div>`).join('') : emptyState('history', 'No activity yet', '')}</div>`);
      icons();
    } catch (e) { toast(e.message, 'err'); }
  }

  /* =====================================================================
   * GLOBAL ACTIONS
   * ===================================================================== */
  const ACT = {
    closeSheet: () => closeSheet(),
    nav: el => { location.hash = el.dataset.to; },
    back: el => { location.hash = el.dataset.to; },
    refresh: () => refresh(false),
    gofilter: el => { S.custFilter = el.dataset.v; S.custQuery = ''; location.hash = '#/customers'; },
    cfilter: el => { S.custFilter = el.dataset.v; $$('.fchip').forEach(b => b.classList.toggle('on', b === el)); renderCustList(); },
    pay: el => { const c = S.cmap[el.dataset.id]; if (c) openPaySheet(c); },
    quickPay: () => quickPay(),
    remind: el => { const c = S.cmap[el.dataset.id]; if (c) openRemind(c); },
    qr: el => { const c = S.cmap[el.dataset.id]; if (c) openQr(c); },
    stmt: el => runReport('statement', { id: el.dataset.id }),
    receipt: el => { const p = S.db.payments.find(x => (x.pending ? x.clientId : x.id) === el.dataset.id); if (p) openReceipt(p); },
    summary: el => openSummary(el.dataset.v),
    syncNow: () => flushQueue(true),
    qDiscard: async el => {
      const q = S.queue.find(x => x.clientId === el.dataset.id); if (!q) return;
      if (!await confirmBox('Discard this payment?', `${inr(q.payment.amount)} was recorded offline and has not reached the Google Sheet. Discarding removes it from this phone.`, { danger: true, ok: 'Discard' })) return;
      S.queue = S.queue.filter(x => x.clientId !== q.clientId); LS.set('queue', S.queue);
      setDb(S.serverDb || S.db, true); router();
    },
    binRestore: async el => { try { const r = await api('restoreBin', { id: el.dataset.id }); toast(r.result.type + ' restored'); viewBin(); } catch (e) { toast(e.message, 'err'); } },
    binPurge: async el => {
      if (!await confirmBox('Delete forever?', 'This item will be permanently removed and cannot be restored.', { danger: true, ok: 'Delete forever' })) return;
      try { await api('purgeBin', { id: el.dataset.id }); toast('Deleted permanently'); viewBin(); } catch (e) { toast(e.message, 'err'); }
    },
    lockNow: () => lockNow(),
    forgotPin: () => doLogout(true, true),
    editPay: el => { const p = S.db.payments.find(x => x.id === el.dataset.id); if (p) openPaySheet(S.cmap[p.customerId], p); },
    delPay: async el => {
      const p = S.db.payments.find(x => x.id === el.dataset.id); if (!p) return;
      if (!await confirmBox('Delete payment?', `${inr(p.amount)} on ${fd(p.date)} moves to the Bin and the balance will increase. You can restore it within 30 days.`, { danger: true, ok: 'Move to Bin' })) return;
      try { await api('deletePayment', { id: p.id }); toast('Payment moved to Bin'); router(); } catch (e) { toast(e.message, 'err'); }
    },
    delCust: async el => {
      const c = S.cmap[el.dataset.id]; if (!c) return;
      const n = (S.pmap[c.id] || []).length;
      if (S.queue.some(q => q.payment.customerId === c.id)) return toast('This customer has offline payments waiting to sync. Sync first.', 'err');
      if (!await confirmBox('Delete ' + c.name + '?', `The profile and ${n} payment record(s) move to the Bin. You can restore them within 30 days from More > Bin.`, { danger: true, ok: 'Move to Bin' })) return;
      try { await api('deleteCustomer', { id: c.id, confirm: 'DELETE' }); toast('Moved to Bin'); location.hash = '#/customers'; } catch (e) { toast(e.message, 'err'); }
    },
    addFollow: el => { const c = S.cmap[el.dataset.id]; if (c) openFollowSheet(c); },
    fuToggle: async el => {
      try { await api('setReminderStatus', { id: el.dataset.id, status: el.checked ? 'Done' : 'Pending' }, { silent: true }); router(); } catch (e) { toast(e.message, 'err'); }
    },
    fuDone: async el => { try { await api('setReminderStatus', { id: el.dataset.id, status: 'Done' }); toast('Marked done'); router(); } catch (e) { toast(e.message, 'err'); } },
    fuDel: async el => { if (!await confirmBox('Delete follow-up?', 'This reminder will be removed.', { danger: true, ok: 'Delete' })) return; try { await api('deleteReminder', { id: el.dataset.id }); router(); } catch (e) { toast(e.message, 'err'); } },
    remTab: el => { S.remTab = el.dataset.v; viewReminders(); icons(); },
    dueReport: () => runReport('dues', { until: addDays(today(), +set().REMINDER_DAYS || 2) }),
    report: el => runReport(el.dataset.v),
    csv: el => csvExport(el.dataset.v),
    copy: el => copyText(el.dataset.v),
    eye: el => { const i = document.getElementById(el.dataset.for); if (!i) return; i.type = i.type === 'password' ? 'text' : 'password'; el.innerHTML = ic(i.type === 'password' ? 'eye' : 'eye-off'); icons(); },
    theme: () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; LS.set('theme', d); router(); },
    logout: async () => { if (S.token && !S.mustChange && !await confirmBox('Logout?', 'You will need the password to login again.', { ok: 'Logout' })) return; doLogout(false); },
    logoutAll: async () => { if (!await confirmBox('Logout other devices?', 'All other phones and browsers will be signed out.', { danger: true, ok: 'Logout all' })) return; try { await api('logoutAll'); toast('Other devices logged out'); } catch (e) { toast(e.message, 'err'); } },
    changeApi: () => {
      if (configured()) return;
      sheet(`<h3>Backend connection</h3><p class="sub">Google Apps Script Web App URL</p>
        <div class="fld"><div class="inp"><input id="apiEdit" type="url" value="${esc(apiUrl())}"></div>${CFG.API_URL ? '<small>Set in js/config.js. A value saved here applies only if config.js is empty.</small>' : ''}</div>
        <button class="btn primary block" id="apiOk">${ic('check')} Save</button>`, body => {
        $('#apiOk', body).onclick = () => {
          const u = $('#apiEdit', body).value.trim();
          if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(u)) return toast('Invalid Apps Script URL', 'err');
          LS.set('api', u); S.db = null; LS.del('db'); closeSheet(); toast('Saved'); doLogout(true);
        };
      });
    },
    recalc: async () => { try { await api('recalc'); toast('All balances recalculated'); router(); } catch (e) { toast(e.message, 'err'); } },
    capAdd: el => openCapSheet(null, el.dataset.v),
    capEdit: el => openCapSheet(S.db.capital.find(k => k.id === el.dataset.id)),
    capDel: async el => { if (!await confirmBox('Delete entry?', 'This capital entry moves to the Bin. You can restore it within 30 days.', { danger: true, ok: 'Move to Bin' })) return; try { await api('deleteCapital', { id: el.dataset.id }); router(); } catch (e) { toast(e.message, 'err'); } }
  };

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    let name = el.dataset.act;
    if (name.indexOf('nav:') === 0) { location.hash = name.slice(4); return; }
    const fn = ACT[name];
    if (!fn) return;
    if (el.type !== 'checkbox') e.preventDefault();
    fn(el, e);
  });
  window.addEventListener('hashchange', () => { router(); window.scrollTo(0, 0); });
  window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', window.scrollY > 4), { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { S.hiddenAt = Date.now(); return; }
    const cfg = lockCfg();
    if (cfg && S.token && !S.locked && S.hiddenAt && Date.now() - S.hiddenAt >= (cfg.after || 0) * 60000) { lockNow(); return; }
    if (S.token && !S.mustChange && !S.locked && Date.now() - S.syncedAt > 120000) refresh(true);
    else if (S.queue.length && !S.locked) flushQueue();
  });
  window.addEventListener('online', () => { updateNet(); if (!S.locked) { flushQueue(); refresh(true); } });
  window.addEventListener('offline', () => updateNet());
  window.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }

  /* ---------------- extension modules (js/tools.js, js/personal.js) ---------------- */
  const FT = {
    S, LS, CFG, brandName, lateCfg, lateFee, feeOut, rating, ratingCard, instTimeline, stars, quickPay, pill, effRate, payLink, $, $$, esc, ic, icons, nf, r2, inr, compact, pad, ymd, pd, today, addDays, addMonths, MON, DAYS,
    fd, fds, fdt, dayName, diffDays, rel, initials, avColor, avatar, isAdmin, isIOS, normPhone, waLink, smsLink, set,
    api, setPriv, toast, sheet, closeSheet, confirmBox, setTop, view, emptyState, menuItem, fld, pwdField,
    qrCanvas, upiUrl, downloadBlob, blobToB64, copyText, shareSheet, schedule, scheduleRows, dueNow, gcalLink, ioCalc, ioRows,
    openPaySheet, destroyCharts, router, time12, to24,
    route: (re, fn) => ROUTES.push([re, fn]),
    act: o => Object.assign(ACT, o),
    nav: o => Object.assign(NAV_MAP, o)
  };
  (window.FT_EXT || []).forEach(f => { try { f(FT); } catch (e) { console.error(e); } });

  if (S.db) setDb(S.db, true);
  if (S.token && lockCfg()) S.locked = true;
  router();
  if (S.token && !S.mustChange && S.db && !S.locked) refresh(true);
})();
