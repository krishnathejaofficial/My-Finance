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
    charts: [], cmap: {}, pmap: {}, loading: false, lastPwd: ''
  };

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
  const STATUS_CLS = { 'Active': 'st-active', 'Due Today': 'st-due', 'Overdue': 'st-overdue', 'Completed': 'st-completed' };
  const STATUS_IC = { 'Active': 'circle-dot', 'Due Today': 'calendar-clock', 'Overdue': 'triangle-alert', 'Completed': 'circle-check' };
  const pill = st => `<span class="pill ${STATUS_CLS[st] || 'st-muted'}">${ic(STATUS_IC[st] || 'circle')}${esc(st === 'Completed' ? 'Collected' : st)}</span>`;
  const MODE_IC = { Cash: ['banknote', 'c-green'], UPI: ['smartphone', 'c-indigo'], Bank: ['landmark', 'c-blue'], Cheque: ['file-text', 'c-violet'], Other: ['wallet', 'c-teal'], Waiver: ['badge-percent', 'c-amber'] };

  function emptyState(icon, title, text, btn) {
    return `<div class="empty"><div class="ei">${ic(icon)}</div><b>${esc(title)}</b><div class="small">${esc(text || '')}</div>${btn || ''}</div>`;
  }

  /* ---------------- loan maths (mirrors backend) ---------------- */
  function schedule(c) {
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
    const sch = schedule(c), n = sch.length, t = today();
    const inst = c.installmentAmount > 0 ? c.installmentAmount : c.totalPayable / n;
    const target = c.nextDueDate && c.nextDueDate > t ? c.nextDueDate : t;
    const k = sch.filter(d => d <= target).length;
    const exp = k >= n ? c.totalPayable : Math.min(c.totalPayable, k * inst);
    return Math.max(0, Math.min(c.balance, r2(exp - c.totalPaid)));
  }

  function calcStats() {
    const db = S.db, t = today();
    const st = { capital: 0, disbursed: 0, receivable: 0, collected: 0, outstanding: 0, overdue: 0, interestExpected: 0, interestEarned: 0, todayCol: 0, monthCol: 0, dueTodayAmt: 0, counts: { Active: 0, 'Due Today': 0, Overdue: 0, Completed: 0 } };
    db.capital.forEach(k => { st.capital += k.type === 'Withdrawal' ? -k.amount : k.amount; });
    db.customers.forEach(c => {
      st.disbursed += c.principal; st.receivable += c.totalPayable; st.outstanding += c.balance;
      st.overdue += c.overdueAmount; st.interestExpected += c.interest;
      if (c.totalPayable > 0) st.interestEarned += c.totalPaid * c.interest / c.totalPayable;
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
      upi: s.UPI_ID || '-', link: payLink(c), balance_after: inr(Math.max(0, c.balance - (due || c.installmentAmount)))
    }, extra || {});
  }
  const fill = (tpl, v) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? v[k] : m));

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
      return j.data;
    } catch (e) {
      if (e instanceof TypeError) throw new Error('Network error. Check your internet connection and backend URL.');
      throw e;
    } finally { busy(false, !opts.silent); }
  }

  function setDb(db) {
    S.db = db; S.syncedAt = Date.now();
    S.cmap = {}; S.pmap = {};
    db.customers.forEach(c => { S.cmap[c.id] = c; });
    db.payments.forEach(p => { (S.pmap[p.customerId] = S.pmap[p.customerId] || []).push(p); });
    Object.values(S.pmap).forEach(l => l.sort((a, b) => (b.date + to24(b.time) + b.recordedAt).localeCompare(a.date + to24(a.time) + a.recordedAt)));
    LS.set('db', db); LS.set('syncedAt', S.syncedAt);
    updateBadge();
  }

  async function refresh(silent) {
    if (S.loading) return;
    S.loading = true;
    try { await api('bootstrap', {}, { silent: true }); if (!silent) toast('Synced with Google Sheet'); }
    catch (e) { if (!silent) toast(e.message, 'err'); }
    finally { S.loading = false; }
    if (!S.token) return;
    const editing = /^#\/(new|edit|settings)/.test(location.hash) || $('#sheet-root').classList.contains('open') ||
      (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
    if (!silent || !editing) router();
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
    const map = { customer: 'customers', edit: 'customers', settings: 'more', capital: 'more', log: 'more', reports: 'more' };
    $$('#bottomnav a').forEach(a => a.classList.toggle('on', a.dataset.nav === (map[key] || key)));
    $('#bottomnav .fab').hidden = !isAdmin();
  }

  function updateBadge() {
    const b = $('#navBadge');
    if (!b || !S.db) return;
    const n = S.db.customers.filter(c => c.reminder && (c.status === 'Overdue' || c.status === 'Due Today')).length +
      S.db.reminders.filter(r => r.status !== 'Done' && r.date <= today()).length;
    b.hidden = !n; b.textContent = n > 99 ? '99+' : n;
  }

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
    [/^#\/log$/, viewLog]
  ];

  function router() {
    closeSheet();
    destroyCharts();
    if (!apiUrl()) { document.body.classList.add('auth'); viewConnect(); icons(); return; }
    if (!S.token) { document.body.classList.add('auth'); viewLogin(); icons(); return; }
    if (S.mustChange) { document.body.classList.add('auth'); viewForceChange(); icons(); return; }
    document.body.classList.remove('auth');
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

  async function doLogout(expired) {
    if (!expired && S.token) { try { await api('logout', {}, { silent: true }); } catch (e) {} }
    S.token = null; S.role = null; S.mustChange = false; S.db = null; S.cmap = {}; S.pmap = {};
    ['token', 'role', 'mustChange', 'db', 'syncedAt'].forEach(LS.del);
    if (expired) toast('Session expired. Please login again.', 'err');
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
    const pct = c.totalPayable ? Math.min(100, Math.round(c.totalPaid / c.totalPayable * 100)) : 0;
    const cls = { 'Overdue': 's-overdue', 'Due Today': 's-due', 'Completed': 's-completed' }[c.status] || '';
    const per = { Daily: '/day', Weekly: '/week', Monthly: '/month', 'One-time': ' once' }[c.frequency] || '';
    const sub = c.status === 'Completed' ? `Fully collected  |  ${fd(c.lastPaymentDate)}` :
      `${esc(c.loanType)}  |  ${inr(c.installmentAmount)}${per}  |  ${c.status === 'Overdue' ? 'Overdue ' + inr(c.overdueAmount) : 'Next ' + fds(c.nextDueDate)}`;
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
    const pct = c.totalPayable ? Math.min(100, Math.round(c.totalPaid / c.totalPayable * 100)) : 0;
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
        <div class="ph-meta">${ic('phone')}${esc(c.phone)}${c.reminder ? '' : `<span class="tag">${ic('bell-off')}Reminders off</span>`}</div>${pill(c.status)}</div></section>

      <div class="contact-row">
        <a class="call" href="tel:${esc(c.phone)}">${ic('phone-call')}Call</a>
        <a class="wa" href="${waLink(c.phone, 'Hello ' + c.name + ',')}" target="_blank" rel="noopener">${ic('message-circle')}WhatsApp</a>
        <a class="sms" href="${smsLink(c.phone, '')}">${ic('message-square-text')}SMS</a>
        <a class="mail ${c.email ? '' : 'disabled'}" href="${c.email ? 'mailto:' + esc(c.email) : '#'}">${ic('mail')}Email</a>
      </div>

      <section class="bal-card">
        <div class="bc-top"><div><label>${done ? 'Loan closed' : 'Balance to collect'}</label><div class="bc-amt" style="color:${done ? 'var(--green)' : 'inherit'}">${inr(c.balance)}</div>
          <div class="bc-of">Paid ${inr(c.totalPaid)} of ${inr(c.totalPayable)}</div></div>
          <div class="ring" style="--p:${pct};--c:${ringCol}"><span>${pct}%</span></div></div>
        <div class="bc-grid">
          <div><label>Installment</label><b>${inr(c.installmentAmount)} / ${per}</b></div>
          <div><label>Paid installments</label><b>${c.paidInstallments} of ${rows.length}</b></div>
          <div><label>Next due date</label><b>${done ? '-' : fd(c.nextDueDate)}</b>${!done && c.nextDueDate ? `<div class="small muted">${dayName(c.nextDueDate)}, ${rel(c.nextDueDate)}</div>` : ''}</div>
          <div><label>Amount due now</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'inherit'}">${inr(due)}</b></div>
          <div><label>Final deadline</label><b>${fd(c.finalDueDate)}</b></div>
          <div><label>Overdue</label><b style="color:${c.overdueAmount > 0 ? 'var(--red)' : 'var(--green)'}">${inr(c.overdueAmount)}</b></div>
        </div>
        ${done ? `<div class="done-banner st-completed">${ic('badge-check')} Fully collected${c.lastPaymentDate ? ' on ' + fd(c.lastPaymentDate) : ''}</div>` :
          c.overdueAmount > 0 ? `<div class="done-banner st-overdue">${ic('triangle-alert')} ${inr(c.overdueAmount)} overdue since ${fd(c.nextDueDate)}</div>` : ''}
      </section>

      <div class="action-grid">
        <button class="act primary" data-act="pay" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai">${ic('plus')}</span>Add payment</button>
        <button class="act" data-act="remind" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai c-green">${ic('bell-ring')}</span>Remind</button>
        <button class="act" data-act="qr" data-id="${esc(c.id)}" ${done ? 'disabled' : ''}><span class="ai c-indigo">${ic('qr-code')}</span>Pay QR</button>
        <button class="act" data-act="stmt" data-id="${esc(c.id)}"><span class="ai c-amber">${ic('file-down')}</span>Statement</button>
      </div>

      <div class="card"><div class="card-h">Payment history <span class="count">${pays.length}</span></div>
        ${pays.length ? pays.map(p => payItem(p)).join('') : emptyState('receipt', 'No payments yet', 'Tap Add payment when the customer pays')}</div>

      <details class="card"><summary class="card-h">Installment schedule <span class="count">${rows.length}</span>${ic('chevron-down', 'chev')}</summary>
        <div class="sched">${rows.map((r, i) => {
          const cls = { Paid: 'paid', Overdue: 'overdue', 'Due Today': 'today', Partial: 'partial' }[r.status] || '';
          const col = { Paid: 'var(--green)', Overdue: 'var(--red)', 'Due Today': 'var(--amber)', Partial: 'var(--blue)' }[r.status] || 'var(--muted)';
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
        <div><dt>Interest</dt><dd>${inr(c.interest)}${c.interestMode === 'PERCENT' ? ` (${c.rate}% x ${c.months} mo)` : ''}</dd></div>
        <div><dt>Total payable</dt><dd>${inr(c.totalPayable)}</dd></div>
        <div><dt>Collection</dt><dd>${esc(c.frequency)} x ${c.installments}${c.skipSundays ? ' (no Sundays)' : ''}</dd></div>
        <div><dt>Loan date</dt><dd>${fd(c.startDate)}</dd></div>
        <div><dt>First due</dt><dd>${fd(c.firstDueDate)}</dd></div>
        <div><dt>Last payment</dt><dd>${fd(c.lastPaymentDate)}</dd></div>
        <div><dt>Effective rate</dt><dd>${effRate(c)}</dd></div>
      </dl></div>

      <div class="card"><div class="card-h">Customer info</div><dl class="kv">
        <div><dt>Mobile</dt><dd>${esc(c.phone)}</dd></div>
        <div><dt>Alternate</dt><dd>${esc(c.altPhone || '-')}</dd></div>
        <div class="full"><dt>Email</dt><dd>${esc(c.email || '-')}</dd></div>
        <div class="full"><dt>Address</dt><dd>${esc(c.address || '-')}</dd></div>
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
    return `<div class="pay-item"><div class="pi-ic ${m[1]}">${ic(m[0])}</div>
      <div class="pi-main"><b>${inr(p.amount)}</b>${showName ? `<small style="color:var(--text);font-weight:700">${esc(p.customerName)}</small>` : ''}
        <small>${fd(p.date)}  |  ${esc(p.day)}  |  ${esc(p.time)}</small>
        <small>${esc(p.mode)}${p.reference ? '  |  ' + esc(p.reference) : ''}${p.note ? '  |  ' + esc(p.note) : ''}</small></div>
      <div class="pi-side"><small>Balance</small><span>${inr(p.balanceAfter)}</span>
        <div class="pi-acts"><button class="mini" data-act="receipt" data-id="${esc(p.id)}" aria-label="Send receipt">${ic('send')}</button>
        ${isAdmin() ? `<button class="mini" data-act="editPay" data-id="${esc(p.id)}" aria-label="Edit">${ic('pencil')}</button><button class="mini danger" data-act="delPay" data-id="${esc(p.id)}" aria-label="Delete">${ic('trash-2')}</button>` : ''}</div></div></div>`;
  }

  function fuItem(r) {
    const late = r.status !== 'Done' && r.date < today();
    return `<div class="li" style="cursor:default"><label class="check" style="margin:0"><input type="checkbox" data-act="fuToggle" data-id="${esc(r.id)}" ${r.status === 'Done' ? 'checked' : ''}></label>
      <div class="li-main"><b style="${r.status === 'Done' ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(r.note)}</b>
      <small style="color:${late ? 'var(--red)' : 'inherit'}">${fd(r.date)}  |  ${rel(r.date)}</small></div>
      <button class="mini danger" data-act="fuDel" data-id="${esc(r.id)}">${ic('trash-2')}</button></div>`;
  }

  /* ---------------- add / edit form ---------------- */
  const LOAN_TYPES = ['Monthly Interest', 'Daily Finance', 'Weekly Finance', 'Custom'];
  const PRESETS = {
    'Monthly Interest': { mode: 'PERCENT', freq: 'Monthly' },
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
    const st = { type: d.loanType || 'Custom', mode: d.interestMode || 'PERCENT', freq: d.frequency || 'Monthly', instAuto: !c, firstAuto: !c, nManual: !!c };
    setTop(c ? 'Edit profile' : 'New loan profile', { back: c ? '#/customer/' + c.id : '#/customers', sub: c ? c.id : 'Create a customer and their loan' });

    view(`<form id="cf" class="form" autocomplete="off" novalidate>
      <div class="form-sec"><div class="sec-t">${ic('user-round')} Customer details</div>
        ${fld('name', 'Full name', 'text', d.name, { req: 1, ph: 'Customer name' })}
        <div class="grid2">${fld('phone', 'Mobile', 'tel', d.phone, { req: 1, ph: '10 digits' })}${fld('altPhone', 'Alternate mobile', 'tel', d.altPhone)}</div>
        ${fld('email', 'Email (optional)', 'email', d.email, { ph: 'For statements & reminders' })}
        <div class="fld"><label for="f_address">Address</label><div class="inp"><textarea id="f_address" rows="2">${esc(d.address || '')}</textarea></div></div>
        <div class="grid2">${fld('idProof', 'ID proof', 'text', d.idProof, { ph: 'Aadhaar / PAN no.' })}${fld('guarantor', 'Guarantor', 'text', d.guarantor)}</div>
      </div>

      <div class="form-sec"><div class="sec-t">${ic('hand-coins')} Loan details</div>
        <label class="fl">Loan type</label>
        <div class="seg wrap" id="segType">${LOAN_TYPES.map(t => `<button type="button" data-v="${t}">${t}</button>`).join('')}</div>
        ${fld('principal', 'Amount given (principal)', 'number', d.principal, { req: 1, pre: '₹', ph: '100000' })}
        <label class="fl">Interest</label>
        <div class="seg" id="segMode"><button type="button" data-v="PERCENT">${ic('percent')} % per month</button><button type="button" data-v="FLAT">${ic('indian-rupee')} Fixed amount</button></div>
        <div class="grid2"><div id="rateBox">${fld('rate', 'Rate % / month', 'number', d.rate)}</div>${fld('months', 'Duration (months)', 'number', d.months, { ph: '2' })}</div>
        <div id="flatBox">${fld('interest', 'Interest amount', 'number', d.interest, { pre: '₹', ph: '10000' })}</div>
        <label class="fl">Collection frequency</label>
        <div class="seg" id="segFreq">${['Daily', 'Weekly', 'Monthly', 'One-time'].map(f => `<button type="button" data-v="${f}">${f}</button>`).join('')}</div>
        <div class="grid2"><div id="nBox">${fld('installments', 'No. of installments', 'number', d.installments)}</div>${fld('installmentAmount', 'Each installment', 'number', d.installmentAmount, { pre: '₹', hint: 'Auto-calculated, editable' })}</div>
        <label class="check" id="skipWrap"><input type="checkbox" id="f_skipSundays" ${d.skipSundays ? 'checked' : ''}> No collection on Sundays</label>
        <div class="grid2">${fld('startDate', 'Loan date', 'date', d.startDate, { req: 1 })}${fld('firstDueDate', 'First due date', 'date', d.firstDueDate, { req: 1 })}</div>
      </div>

      <div class="summary-card" id="sumCard"></div>

      <div class="form-sec"><div class="sec-t">${ic('bell')} Reminders & notes</div>
        <div class="switch-row" style="margin-bottom:12px"><div><b>Payment reminders</b><small>Show this customer in reminder lists</small></div>
          <label class="switch"><input type="checkbox" id="f_reminder" ${d.reminder !== false ? 'checked' : ''}><span></span></label></div>
        <div class="fld"><label for="f_notes">Notes</label><div class="inp"><textarea id="f_notes" rows="3" placeholder="Collateral, references, terms...">${esc(d.notes || '')}</textarea></div></div>
      </div>
      ${c && (S.pmap[c.id] || []).length ? `<div class="alert warn">${ic('info')}<div>This customer already has ${(S.pmap[c.id] || []).length} payment(s). Changing amounts or dates recalculates the balance and schedule.</div></div>` : ''}
      <button class="btn primary block lg" type="submit">${ic('check')} ${c ? 'Save changes' : 'Create profile'}</button>
    </form>`);

    const F = n => $('#f_' + n);
    const setSeg = (sel, v) => $$(sel + ' button').forEach(b => b.classList.toggle('on', b.dataset.v === v));

    function vis() {
      setSeg('#segType', st.type); setSeg('#segMode', st.mode); setSeg('#segFreq', st.freq);
      $('#rateBox').hidden = st.mode !== 'PERCENT';
      $('#flatBox').hidden = st.mode !== 'FLAT';
      $('#skipWrap').hidden = st.freq !== 'Daily';
      $('#nBox').style.opacity = st.freq === 'One-time' ? .5 : 1;
      F('installments').readOnly = st.freq === 'One-time';
    }

    function calc() {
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
      st.instAuto = true; st.firstAuto = true;
      vis(); calc();
    };
    $('#segMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; st.mode = b.dataset.v; st.instAuto = true; vis(); calc(); };
    $('#segFreq').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; st.freq = b.dataset.v; st.instAuto = true; st.firstAuto = true;
      if (st.freq !== 'Monthly') st.nManual = true;
      vis(); calc();
    };
    ['principal', 'rate', 'months', 'interest', 'startDate'].forEach(n => F(n).addEventListener('input', () => { if (c && n !== 'startDate') st.instAuto = true; calc(); }));
    F('installments').addEventListener('input', () => { st.nManual = true; st.instAuto = true; calc(); });
    F('installmentAmount').addEventListener('input', () => { st.instAuto = false; calc(); });
    F('firstDueDate').addEventListener('input', () => { st.firstAuto = false; calc(); });
    F('skipSundays').addEventListener('change', calc);
    vis(); calc();

    $('#cf').onsubmit = async e => {
      e.preventDefault();
      const obj = {
        id: c ? c.id : '', name: F('name').value.trim(), phone: F('phone').value.trim(), altPhone: F('altPhone').value.trim(),
        email: F('email').value.trim(), address: F('address').value.trim(), idProof: F('idProof').value.trim(), guarantor: F('guarantor').value.trim(),
        loanType: st.type, principal: +F('principal').value || 0, interestMode: st.mode, rate: +F('rate').value || 0, months: +F('months').value || 0,
        interest: +F('interest').value || 0, frequency: st.freq, installments: +F('installments').value || 1,
        installmentAmount: +F('installmentAmount').value || 0, skipSundays: F('skipSundays').checked,
        startDate: F('startDate').value, firstDueDate: F('firstDueDate').value, reminder: F('reminder').checked, notes: F('notes').value.trim()
      };
      if (!obj.name) return toast('Enter customer name', 'err');
      if (!/^\+?\d{10,13}$/.test(obj.phone.replace(/[\s-]/g, ''))) return toast('Enter a valid 10-digit mobile number', 'err');
      if (obj.principal <= 0) return toast('Enter the amount given', 'err');
      if (st.mode === 'PERCENT' && obj.months <= 0) return toast('Enter duration in months', 'err');
      try {
        const r = await api('saveCustomer', { customer: obj });
        toast(c ? 'Profile updated' : 'Profile created');
        location.hash = '#/customer/' + r.result.id;
      } catch (err) { toast(err.message, 'err'); }
    };
  }

  /* ---------------- payment sheet ---------------- */
  function openPaySheet(c, pay) {
    const due = dueNow(c);
    const def = pay ? pay.amount : (due || Math.min(c.installmentAmount, c.balance));
    const chips = [['Installment', Math.min(c.installmentAmount, c.balance)], ['Due now', due], ['Full balance', c.balance]].filter((x, i, a) => x[1] > 0 && a.findIndex(y => y[1] === x[1]) === i);
    let mode = pay ? pay.mode : 'Cash';
    sheet(`<h3>${pay ? 'Edit payment' : 'Record payment'}</h3><p class="sub">${esc(c.name)}  |  Balance ${inr(c.balance + (pay ? pay.amount : 0))}</p>
      <div class="amt-input"><span>₹</span><input id="pAmt" type="number" inputmode="decimal" step="any" min="0" value="${def || ''}"></div>
      ${pay ? '' : `<div class="quick">${chips.map(x => `<button type="button" data-v="${x[1]}">${x[0]}  ${inr(x[1])}</button>`).join('')}</div>`}
      <div class="grid2">
        <div class="fld"><label>Date</label><div class="inp"><input id="pDate" type="date" value="${pay ? pay.date : today()}" max="${today()}"></div></div>
        <div class="fld"><label>Time</label><div class="inp"><input id="pTime" type="time" value="${pay ? to24(pay.time) : nowTime()}"></div></div>
      </div>
      <div class="small muted" id="pDay" style="margin:-4px 2px 10px"></div>
      <label class="fl">Payment mode</label>
      <div class="seg wrap" id="pMode">${['Cash', 'UPI', 'Bank', 'Cheque', 'Other', 'Waiver'].map(m => `<button type="button" data-v="${m}" class="${m === mode ? 'on' : ''}">${m}</button>`).join('')}</div>
      <div class="fld"><label>Reference / UTR (optional)</label><div class="inp"><input id="pRef" value="${esc(pay ? pay.reference : '')}" placeholder="UPI ref, cheque no..."></div></div>
      <div class="fld"><label>Note (optional)</label><div class="inp"><input id="pNote" value="${esc(pay ? pay.note : '')}"></div></div>
      <div class="small muted" id="pAfter" style="margin:0 2px 12px"></div>
      <button class="btn primary block lg" id="pSave">${ic('check')} ${pay ? 'Update payment' : 'Save payment'}</button>`, body => {
      const amt = $('#pAmt', body);
      const upd = () => {
        const a = +amt.value || 0, bal = c.balance + (pay ? pay.amount : 0);
        $('#pAfter', body).innerHTML = a > 0 ? `Balance after this payment: <b>${inr(Math.max(0, bal - a))}</b>${a > bal + 0.5 ? ' <span style="color:var(--red)">(more than balance)</span>' : ''}` : '';
        $('#pDay', body).textContent = $('#pDate', body).value ? dayName($('#pDate', body).value) : '';
        $$('.quick button', body).forEach(b => b.classList.toggle('on', +b.dataset.v === a));
      };
      amt.oninput = upd; $('#pDate', body).oninput = upd; upd();
      setTimeout(() => amt.select(), 250);
      $$('.quick button', body).forEach(b => b.onclick = () => { amt.value = b.dataset.v; upd(); });
      $('#pMode', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; mode = b.dataset.v; $$('#pMode button', body).forEach(x => x.classList.toggle('on', x === b)); };
      $('#pSave', body).onclick = async () => {
        const payment = { id: pay ? pay.id : undefined, customerId: c.id, amount: +amt.value || 0, date: $('#pDate', body).value, time: $('#pTime', body).value, mode, reference: $('#pRef', body).value.trim(), note: $('#pNote', body).value.trim() };
        if (payment.amount <= 0) return toast('Enter amount', 'err');
        try {
          const r = await api(pay ? 'updatePayment' : 'addPayment', { payment });
          closeSheet();
          toast(pay ? 'Payment updated' : 'Payment of ' + inr(payment.amount) + ' saved');
          router();
          if (!pay) {
            const np = (S.pmap[c.id] || []).find(x => x.id === r.result.id);
            if (np) openReceipt(np, true);
          }
        } catch (err) { toast(err.message, 'err'); }
      };
    });
  }

  function openReceipt(p, fresh) {
    const c = S.cmap[p.customerId];
    if (!c) return;
    const msg = fill(set().TPL_RECEIPT, vars(c, { amount: inr(p.amount), date: fd(p.date), day: p.day, time: p.time, mode: p.mode, balance: inr(p.balanceAfter) }));
    sheet(`<h3>${fresh ? 'Payment saved' : 'Payment receipt'}</h3><p class="sub">${fresh ? 'Send a receipt to ' + esc(c.name) + '?' : esc(c.name) + '  |  ' + inr(p.amount)}</p>
      <textarea class="msg-preview" id="rMsg">${esc(msg)}</textarea>
      <div class="btn-grid" style="margin-top:12px">
        <button class="btn wa" id="rWa">${ic('message-circle')} WhatsApp</button>
        <button class="btn outline" id="rSms">${ic('message-square-text')} SMS</button>
        <button class="btn outline" id="rCopy">${ic('copy')} Copy</button>
        <button class="btn outline" data-act="closeSheet">${fresh ? 'Skip' : 'Close'}</button>
      </div>`, body => {
      const t = () => $('#rMsg', body).value;
      $('#rWa', body).onclick = () => window.open(waLink(c.phone, t()), '_blank');
      $('#rSms', body).onclick = () => { location.href = smsLink(c.phone, t()); };
      $('#rCopy', body).onclick = () => copyText(t());
    });
  }

  /* ---------------- reminders / QR ---------------- */
  function openRemind(c) {
    const msg = fill(set().TPL_REMINDER, vars(c));
    sheet(`<h3>Send reminder</h3><p class="sub">${esc(c.name)}  |  due ${inr(dueNow(c) || c.installmentAmount)} on ${fd(c.nextDueDate)}</p>
      <textarea class="msg-preview" id="mMsg">${esc(msg)}</textarea>
      <div class="opt-list" style="margin-top:12px">
        <button class="opt" id="mWa"><span class="oi c-green">${ic('message-circle')}</span><div>WhatsApp message<small>Opens chat with message ready</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="mQr"><span class="oi c-indigo">${ic('qr-code')}</span><div>WhatsApp with QR code<small>Share UPI QR image + message</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="mSms"><span class="oi c-violet">${ic('message-square-text')}</span><div>SMS<small>Send as text message</small></div>${ic('chevron-right', 'chev')}</button>
        ${c.email ? `<button class="opt" id="mMail"><span class="oi c-amber">${ic('mail')}</span><div>Email<small>${esc(c.email)}</small></div>${ic('chevron-right', 'chev')}</button>` : ''}
        <button class="opt" id="mCopy"><span class="oi c-teal">${ic('copy')}</span><div>Copy message</div>${ic('chevron-right', 'chev')}</button>
      </div>`, body => {
      const t = () => $('#mMsg', body).value;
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
      <div class="btn-grid">
        <button class="btn wa" id="qShare">${ic('share-2')} Share QR</button>
        <button class="btn outline" id="qWa">${ic('message-circle')} Text only</button>
        <button class="btn outline" id="qDl">${ic('download')} Download</button>
        <button class="btn outline" id="qLink">${ic('link')} Copy link</button>
      </div>
      <div class="small muted center" style="margin-top:10px">Share QR sends the image with the message (WhatsApp, email, etc). The link opens the customer's statement with a Pay button.</div>`, body => {
      let cv;
      const msg = () => {
        const a = +$('#qAmt', body).value || 0;
        const base = presetMsg || fill(s.TPL_REQUEST, vars(c, { due_amount: inr(a), balance_after: inr(Math.max(0, c.balance - a)) }));
        return base;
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
    const msg = fill(set().TPL_REMINDER, vars(c));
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
          const r = await api('emailReport', { to, subject: (set().BUSINESS_NAME || 'FinTrack') + ' - ' + out.filename.replace(/\.pdf$/, '').replace(/_/g, ' '), message: out.text + '\n\nPDF attached.', filename: out.filename, base64: b64 });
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
    view(`<div class="me-card"><div class="avatar lg">${ic(isAdmin() ? 'shield-check' : 'user')}</div><div><b>${isAdmin() ? 'Administrator' : 'Staff'}</b><small>${esc(s.BUSINESS_NAME || '')}  |  v${esc(S.db.version || '1.0')}</small></div></div>
      <div class="sec-title">Business</div>
      <div class="menu">
        ${menuItem('file-text', 'indigo', 'Reports', 'PDF, share, email, CSV', 'data-act="nav" data-to="#/reports"')}
        ${isAdmin() ? menuItem('landmark', 'violet', 'Capital ledger', 'Money you put into the business', 'data-act="nav" data-to="#/capital"') : ''}
        ${menuItem('refresh-cw', 'blue', 'Sync now', 'Reload from Google Sheet', 'data-act="refresh"')}
      </div>
      ${isAdmin() ? `<div class="sec-title">Admin settings</div><div class="menu">
        ${menuItem('building-2', 'teal', 'Business profile', 'Name, contact, website URL', 'data-act="nav" data-to="#/settings/business"')}
        ${menuItem('qr-code', 'green', 'UPI & payments', s.UPI_ID || 'Not set', 'data-act="nav" data-to="#/settings/upi"')}
        ${menuItem('message-square-text', 'amber', 'Reminders & messages', 'Templates, daily email', 'data-act="nav" data-to="#/settings/messages"')}
        ${menuItem('shield-check', 'red', 'Security', 'Passwords, staff access, devices', 'data-act="nav" data-to="#/settings/security"')}
        ${menuItem('history', 'blue', 'Activity log', 'Every change with time', 'data-act="nav" data-to="#/log"')}
        ${menuItem('calculator', 'violet', 'Recalculate balances', 'Rebuild all totals in the sheet', 'data-act="recalc"')}
      </div>` : ''}
      <div class="sec-title">App</div>
      <div class="menu">
        <button data-act="theme"><span class="mi c-indigo">${ic(dark ? 'sun' : 'moon')}</span><span>${dark ? 'Light mode' : 'Dark mode'}</span>${ic('chevron-right', 'chev')}</button>
        ${configured() ? '' : menuItem('server', 'teal', 'Backend connection', apiUrl().slice(0, 42) + '...', 'data-act="changeApi"')}
        <button data-act="logout"><span class="mi c-red">${ic('log-out')}</span><span style="color:var(--red)">Logout</span>${ic('chevron-right', 'chev')}</button>
      </div>
      <div class="small muted center" style="margin-top:18px">FinTrack  |  data stored in your Google Sheet</div>`);
  }

  function viewSettings(section) {
    if (!isAdmin()) { location.hash = '#/more'; return; }
    const s = set();
    const sf = (k, label, type, o) => fld('s_' + k, label, type || 'text', s[k], o).replace(`id="f_s_${k}"`, `id="s_${k}"`).replace(`for="f_s_${k}"`, `for="s_${k}"`);
    const ta = (k, label, rows) => `<div class="fld"><label>${esc(label)}</label><div class="inp"><textarea id="s_${k}" rows="${rows || 7}">${esc(s[k] || '')}</textarea></div></div>`;
    const yn = (k, label, sub) => `<div class="switch-row" style="margin-bottom:14px"><div><b>${esc(label)}</b><small>${esc(sub)}</small></div><label class="switch"><input type="checkbox" id="s_${k}" ${/^yes$/i.test(s[k]) ? 'checked' : ''}><span></span></label></div>`;
    const save = (keys, needPwd) => async () => {
      const settings = {};
      keys.forEach(k => { const el = $('#s_' + k); settings[k] = el.type === 'checkbox' ? (el.checked ? 'Yes' : 'No') : el.value.trim(); });
      const payload = { settings };
      if (needPwd) { payload.password = $('#s_pwd').value; if (!payload.password) return toast('Enter admin password to confirm', 'err'); }
      try { await api('saveSettings', payload); toast('Settings saved'); router(); } catch (e) { toast(e.message, 'err'); }
    };

    if (section === 'business') {
      setTop('Business profile', { back: '#/more' });
      view(`<div class="form-sec">${sf('BUSINESS_NAME', 'Business name', 'text', { req: 1 })}${sf('OWNER_NAME', 'Owner name')}${sf('OWNER_PHONE', 'Contact number', 'tel')}
        ${ta('BUSINESS_ADDRESS', 'Address', 2)}${sf('DEFAULT_RATE', 'Default interest % / month', 'number')}
        ${sf('PUBLIC_URL', 'Website URL', 'url', { ph: 'https://yourname.vercel.app', hint: 'Used to build customer payment links. Leave blank to use this site address.' })}</div>
        <button class="btn primary block lg" id="sv">${ic('check')} Save</button>`);
      $('#sv').onclick = save(['BUSINESS_NAME', 'OWNER_NAME', 'OWNER_PHONE', 'BUSINESS_ADDRESS', 'DEFAULT_RATE', 'PUBLIC_URL']);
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
        <div class="form-sec"><div class="sec-t">${ic('message-square-text')} Message templates</div>
        ${ta('TPL_REMINDER', 'Reminder message')}${ta('TPL_REQUEST', 'Payment request (with QR)', 6)}${ta('TPL_RECEIPT', 'Payment receipt')}
        <div class="ph-help">Placeholders: <code>{name}</code> <code>{business}</code> <code>{due_amount}</code> <code>{due_date}</code> <code>{installment}</code> <code>{paid}</code> <code>{total}</code> <code>{balance}</code> <code>{overdue}</code> <code>{upi}</code> <code>{link}</code> <code>{phone}</code>. Receipt also: <code>{amount}</code> <code>{date}</code> <code>{day}</code> <code>{time}</code> <code>{mode}</code></div></div>
        <button class="btn primary block lg" id="sv">${ic('check')} Save</button>`);
      $('#sv').onclick = save(['REMINDER_DAYS', 'DAILY_DIGEST', 'DIGEST_EMAIL', 'EMAIL_CUSTOMERS', 'TPL_REMINDER', 'TPL_REQUEST', 'TPL_RECEIPT']);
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
    receipt: el => { const p = S.db.payments.find(x => x.id === el.dataset.id); if (p) openReceipt(p); },
    editPay: el => { const p = S.db.payments.find(x => x.id === el.dataset.id); if (p) openPaySheet(S.cmap[p.customerId], p); },
    delPay: async el => {
      const p = S.db.payments.find(x => x.id === el.dataset.id); if (!p) return;
      if (!await confirmBox('Delete payment?', `${inr(p.amount)} on ${fd(p.date)} will be removed and the balance will increase.`, { danger: true, ok: 'Delete' })) return;
      try { await api('deletePayment', { id: p.id }); toast('Payment deleted'); router(); } catch (e) { toast(e.message, 'err'); }
    },
    delCust: async el => {
      const c = S.cmap[el.dataset.id]; if (!c) return;
      const n = (S.pmap[c.id] || []).length;
      if (!await confirmBox('Delete ' + c.name + '?', `This permanently removes the profile and ${n} payment record(s). This cannot be undone.`, { danger: true, ok: 'Delete forever', requireText: 'DELETE' })) return;
      try { await api('deleteCustomer', { id: c.id, confirm: 'DELETE' }); toast('Customer deleted'); location.hash = '#/customers'; } catch (e) { toast(e.message, 'err'); }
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
    capDel: async el => { if (!await confirmBox('Delete entry?', 'This capital entry will be removed.', { danger: true, ok: 'Delete' })) return; try { await api('deleteCapital', { id: el.dataset.id }); router(); } catch (e) { toast(e.message, 'err'); } }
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
    if (document.visibilityState === 'visible' && S.token && !S.mustChange && Date.now() - S.syncedAt > 120000) refresh(true);
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  if (S.db) setDb(S.db);
  router();
  if (S.token && !S.mustChange && S.db) refresh(true);
})();
