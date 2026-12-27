/* =====================================================================
 * FinTrack extras: appearance (theme schedule, text size), voice payment
 * entry and quick payment page, late fee settings, loan agreement with
 * on-screen signatures.
 * ===================================================================== */
(function () {
  'use strict';

  /* ---------------- appearance: runs before the app starts ---------------- */
  const LOOK_DEF = { mode: 'light', from: '19:00', to: '06:00', size: 'normal' };
  const lsGet = k => { try { return JSON.parse(localStorage.getItem('ft_' + k)); } catch (e) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem('ft_' + k, JSON.stringify(v)); } catch (e) {} };
  const getLook = () => {
    const l = Object.assign({}, LOOK_DEF, lsGet('look') || {});
    if (!lsGet('look') && lsGet('theme') === 'dark') l.mode = 'dark';
    return l;
  };
  const toMin = t => { const m = String(t || '').match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : 0; };
  function themeFor(l) {
    if (l.mode === 'dark' || l.mode === 'light') return l.mode;
    if (l.mode === 'auto') return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    const n = new Date(), m = n.getHours() * 60 + n.getMinutes(), f = toMin(l.from), t = toMin(l.to);
    const dark = f === t ? false : f < t ? (m >= f && m < t) : (m >= f || m < t);
    return dark ? 'dark' : 'light';
  }
  function applyLook() {
    const l = getLook(), th = themeFor(l), root = document.documentElement;
    if (root.dataset.theme !== th) {
      root.dataset.theme = th;
      lsSet('theme', th);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.content = th === 'dark' ? '#0A1412' : '#0B3B36';
    }
    root.classList.toggle('ts-l', l.size === 'large');
    root.classList.toggle('ts-xl', l.size === 'xl');
  }
  applyLook();
  setInterval(applyLook, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) applyLook(); });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook); } catch (e) {}

  window.FT_EXT = window.FT_EXT || [];
  window.FT_EXT.push(function (FT) {
    const { S, $, $$, esc, ic, icons, inr, r2, fd, today, addDays, setTop, view, emptyState, toast, sheet, closeSheet, confirmBox,
      api, set, isAdmin, avatar, dueNow, openPaySheet, schedule, scheduleRows, shareSheet, normPhone } = FT;
    const pill = FT.pill;
    const MODES = [['light', 'sun', 'Light', 'Always light'], ['dark', 'moon', 'Dark', 'Always dark'], ['auto', 'smartphone', 'Same as phone', 'Follows your phone setting'], ['schedule', 'clock', 'Scheduled', 'Dark at night, light by day']];
    const SIZES = [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']];
    const t12 = t => { const m = toMin(t), h = Math.floor(m / 60) % 24, mm = String(m % 60).padStart(2, '0'); return (h % 12 || 12) + ':' + mm + (h >= 12 ? ' PM' : ' AM'); };

    FT.appearanceLabel = () => {
      const l = getLook(), m = MODES.find(x => x[0] === l.mode) || MODES[0];
      return (l.mode === 'schedule' ? 'Dark ' + t12(l.from) + ' - ' + t12(l.to) : m[2]) + '  |  ' + (SIZES.find(x => x[0] === l.size) || SIZES[0])[1] + ' text';
    };

    function viewAppearance() {
      const l = getLook();
      setTop('Appearance', { back: '#/more', sub: 'Theme and text size on this phone' });
      view(`<div class="form-sec"><div class="sec-t">${ic('palette')} Theme</div>
          <div class="look-grid" id="lkMode">${MODES.map(m => `<button type="button" class="look-opt ${l.mode === m[0] ? 'on' : ''}" data-v="${m[0]}"><span class="lo-ic">${ic(m[1])}</span><b>${m[2]}</b><small>${m[3]}</small></button>`).join('')}</div>
          <div id="lkSched" ${l.mode === 'schedule' ? '' : 'hidden'}><div class="grid2">
            <div class="fld"><label>Dark from</label><div class="inp"><input type="time" id="lkFrom" value="${esc(l.from)}"></div></div>
            <div class="fld"><label>Light from</label><div class="inp"><input type="time" id="lkTo" value="${esc(l.to)}"></div></div></div>
            <small class="muted" id="lkNow"></small></div></div>
        <div class="form-sec"><div class="sec-t">${ic('type')} Text size</div>
          <div class="seg" id="lkSize">${SIZES.map(s => `<button type="button" data-v="${s[0]}" class="${l.size === s[0] ? 'on' : ''}">${s[1]}</button>`).join('')}</div>
          <div class="look-prev"><b>Ramesh Kumar</b><small>Monthly Interest  |  ₹5,000/month</small><div class="lp-amt">${inr(52000)}</div><small>Balance to collect</small></div>
          <small class="muted">Makes every screen bigger and easier to read. Saved on this phone only.</small></div>`);
      const save = patch => { lsSet('look', Object.assign(getLook(), patch)); applyLook(); info(); };
      const info = () => { const g = getLook(); $('#lkNow').textContent = 'Now: ' + (themeFor(g) === 'dark' ? 'dark' : 'light') + '. Dark from ' + t12(g.from) + ' to ' + t12(g.to) + '.'; };
      $('#lkMode').onclick = e => { const b = e.target.closest('.look-opt'); if (!b) return; $$('#lkMode .look-opt').forEach(x => x.classList.toggle('on', x === b)); $('#lkSched').hidden = b.dataset.v !== 'schedule'; save({ mode: b.dataset.v }); };
      $('#lkFrom').onchange = e => save({ from: e.target.value || '19:00' });
      $('#lkTo').onchange = e => save({ to: e.target.value || '06:00' });
      $('#lkSize').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#lkSize button').forEach(x => x.classList.toggle('on', x === b)); save({ size: b.dataset.v }); };
      info();
    }
    FT.route(/^#\/appearance$/, viewAppearance);
    FT.act({ theme: () => { lsSet('look', Object.assign(getLook(), { mode: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' })); applyLook(); FT.router(); } });

    /* =====================================================================
     * VOICE PAYMENT ENTRY + QUICK PAY PAGE
     * ===================================================================== */
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
      sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, a: -1 };
    const MULT = { hundred: 100, thousand: 1000, k: 1000, lakh: 100000, lakhs: 100000, lac: 100000, lacs: 100000, crore: 10000000 };
    const MODE_WORDS = [[/\b(cash|hard cash|by hand|in hand)\b/, 'Cash'], [/\b(upi|gpay|g pay|google pay|phonepe|phone pe|paytm|bhim|qr|scan(ned)?)\b/, 'UPI'],
      [/\b(bank|transfer(red)?|neft|imps|rtgs|account|online)\b/, 'Bank'], [/\b(cheque|check|chq)\b/, 'Cheque'], [/\b(waive[d]?|waiver|discount)\b/, 'Waiver']];
    const STOP = new Set(['paid', 'pay', 'pays', 'paying', 'payment', 'gave', 'given', 'give', 'received', 'receive', 'got', 'from', 'has', 'have', 'had', 'rupees', 'rupee', 'rs', 'inr', 'by', 'through',
      'via', 'in', 'on', 'of', 'the', 'and', 'collected', 'collect', 'amount', 'mode', 'mr', 'mrs', 'ms', 'sir', 'madam', 'garu', 'gaaru', 'anna', 'akka', 'is', 'was', 'to', 'for', 'today', 'yesterday',
      'day', 'before', 'with', 'only', 'just', 'deposit', 'deposited', 'installment', 'instalment', 'emi', 'due', 'me', 'us', 'please', 'record', 'add', 'entry', 'name', 'customer', 'now']);

    function words2amount(tokens) {
      let best = null, total = 0, cur = 0, active = false, used = [];
      const flush = () => { if (active) { const v = total + cur; if (v > 0 && (!best || v > best.v)) best = { v, used: used.slice() }; } total = 0; cur = 0; active = false; used = []; };
      tokens.forEach((t, i) => {
        if (/^\d+(\.\d+)?$/.test(t)) { if (active && cur && !/^(hundred|thousand|k|lakh|lakhs|lac|lacs|crore)$/.test(tokens[i - 1] || '')) flush(); cur += +t; active = true; used.push(i); }
        else if (NUMW[t] != null && NUMW[t] >= 0) { cur += NUMW[t]; active = true; used.push(i); }
        else if (t === 'a' && MULT[tokens[i + 1]]) { cur = 1; active = true; used.push(i); }
        else if (MULT[t] && (active || t !== 'k')) { if (!active) cur = 1; if (MULT[t] === 100) cur = (cur || 1) * 100; else { total += (cur || 1) * MULT[t]; cur = 0; } active = true; used.push(i); }
        else if (t === 'and' && active) used.push(i);
        else flush();
      });
      flush();
      return best ? { amount: r2(best.v), used: best.used } : { amount: 0, used: [] };
    }

    const lev = (a, b) => {
      if (a === b) return 0; if (!a.length) return b.length; if (!b.length) return a.length;
      let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
      }
      return prev[b.length];
    };
    const sim = (a, b) => (a && b ? 1 - lev(a, b) / Math.max(a.length, b.length) : 0);
    // Rough sound-alike form so "Lakshmi", "Laxmi" and "Lakhsmi" match.
    const ph = s => s.toLowerCase().replace(/[^a-z]/g, '').replace(/x/g, 'ks').replace(/ph/g, 'f').replace(/(kh|gh|bh|dh|jh|th|sh|ch)/g, m => m[0])
      .replace(/(ee|ea|ie|y)/g, 'i').replace(/(oo|ou)/g, 'u').replace(/w/g, 'v').replace(/z/g, 'j').replace(/q/g, 'k').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/h/g, '').replace(/(.)\1+/g, '$1');

    function nameScore(q, name) {
      const nt = name.toLowerCase().split(/[^a-z]+/).filter(Boolean);
      if (!q.length || !nt.length) return 0;
      let sum = 0;
      q.forEach(t => {
        let best = 0;
        nt.forEach(n => {
          let v = Math.max(sim(t, n), sim(ph(t), ph(n)));
          if (t.length >= 3 && n.indexOf(t) === 0) v = Math.max(v, 0.9);
          if (t.length === 1 && n[0] === t) v = Math.max(v, 0.6);
          best = Math.max(best, v);
        });
        sum += best;
      });
      const joined = Math.max(sim(q.join(''), nt.join('')), sim(ph(q.join('')), ph(nt.join(''))));
      return Math.max(sum / q.length, joined);
    }

    function parseVoice(text) {
      const raw = String(text || '').toLowerCase().replace(/₹/g, ' ').replace(/(\d),(?=\d)/g, '$1').replace(/(\d)(k|l)\b/g, '$1 $2').replace(/(\d)\s*l\b/g, '$1 lakh')
        .replace(/(\d)(rs|rupees)\b/g, '$1 $2').replace(/[^a-z0-9.\s]/g, ' ').replace(/\s+/g, ' ').trim();
      const out = { text: raw, amount: 0, mode: '', date: '', query: [] };
      let s = raw;
      for (const [re, m] of MODE_WORDS) if (re.test(s)) { out.mode = m; s = s.replace(re, ' '); break; }
      if (/\bday before yesterday\b/.test(s)) { out.date = addDays(today(), -2); s = s.replace(/\bday before yesterday\b/, ' '); }
      else if (/\byesterday\b/.test(s)) { out.date = addDays(today(), -1); s = s.replace(/\byesterday\b/, ' '); }
      const tokens = s.split(' ').filter(Boolean);
      const am = words2amount(tokens);
      out.amount = am.amount;
      out.query = tokens.filter((t, i) => am.used.indexOf(i) < 0 && !STOP.has(t) && !/^\d/.test(t) && NUMW[t] == null && !MULT[t]);
      return out;
    }

    function matchCustomers(q) {
      if (!q.length) return [];
      const open = S.db.customers.filter(c => c.balance > 0);
      const pool = open.length ? open : S.db.customers;
      const scored = pool.map(c => ({ c, score: nameScore(q, c.name) })).filter(x => x.score >= 0.55).sort((a, b) => b.score - a.score);
      if (!scored.length && pool !== S.db.customers) return S.db.customers.map(c => ({ c, score: nameScore(q, c.name) })).filter(x => x.score >= 0.55).sort((a, b) => b.score - a.score).slice(0, 5);
      return scored.slice(0, 5);
    }
    FT.parseVoice = parseVoice; FT.matchCustomers = matchCustomers;

    function viewQuickPay(arg) {
      const voice = arg === 'voice';
      setTop('Record payment', { back: '#/dashboard', sub: 'Speak, type or pick a customer' });
      const open = S.db.customers.filter(c => c.balance > 0).sort((a, b) => {
        const o = { Overdue: 0, 'Due Today': 1, Active: 2 };
        return (o[a.status] - o[b.status]) || a.name.localeCompare(b.name);
      });
      view(`<section class="voice-card"><button class="mic-btn" id="vMic" ${SR ? '' : 'disabled'} aria-label="Speak">${ic('mic')}</button>
          <b id="vState">${SR ? 'Tap the mic and speak' : 'Voice is not supported in this browser'}</b>
          <small>${SR ? 'Say: "Ramesh paid 2000 cash" or "Lakshmi 500 UPI yesterday"' : 'Open the app in Chrome, or tap the mic on your keyboard and speak into the box below.'}</small>
          <div class="v-heard" id="vHeard" hidden></div></section>
        <div class="fld"><div class="inp"><span class="pre">${ic('keyboard')}</span><input id="vType" placeholder='Or type: "Ramesh 2000 cash"' autocomplete="off" enterkeyhint="go">
          <button class="suf" id="vGo" aria-label="Find">${ic('arrow-right')}</button></div></div>
        <div id="vRes"></div>
        <div class="sec-title">Open loans <span class="muted">${open.length}</span></div>
        <div class="searchbar">${ic('search')}<input id="qpQ" type="search" placeholder="Search name or phone" autocomplete="off"></div>
        <div class="card"><div class="list" id="qpList"></div></div>`);
      const draw = () => {
        const q = $('#qpQ').value.toLowerCase();
        const l = open.filter(c => !q || (c.name + c.phone + c.id).toLowerCase().includes(q)).slice(0, 60);
        $('#qpList').innerHTML = l.length ? l.map(c => `<button class="li" data-act="qpOpen" data-id="${esc(c.id)}">${avatar(c.name, 'sm')}<div class="li-main"><b>${esc(c.name)}</b><small>${esc(c.phone)}  |  bal ${inr(c.balance)}</small></div><div class="li-end"><b>${inr(dueNow(c) || c.installmentAmount)}</b>${pill(c.status)}</div></button>`).join('')
          : emptyState('users', 'No open loans', '');
        icons();
      };
      $('#qpQ').oninput = draw; draw();

      const handle = alts => {
        let best = null;
        alts.forEach(t => { const p = parseVoice(t); const m = matchCustomers(p.query); const sc = (m[0] ? m[0].score : 0) + (p.amount ? 0.2 : 0); if (!best || sc > best.sc) best = { p, m, sc, t }; });
        if (!best) return;
        const { p, m } = best;
        $('#vHeard').hidden = false;
        $('#vHeard').innerHTML = `<span>"${esc(best.t)}"</span><div class="v-chips">${p.amount ? `<span>${ic('indian-rupee')}${inr(p.amount)}</span>` : `<span class="warn">${ic('circle-help')}No amount heard</span>`}${p.mode ? `<span>${ic('wallet')}${p.mode}</span>` : ''}${p.date ? `<span>${ic('calendar')}${fd(p.date)}</span>` : ''}</div>`;
        const pre = { amount: p.amount || 0, mode: p.mode || '', date: p.date || '', note: 'Voice entry' };
        S.voicePre = pre;
        if (!m.length) {
          $('#vRes').innerHTML = `<div class="alert warn">${ic('user-search')}<div>No customer matched${p.query.length ? ' "' + esc(p.query.join(' ')) + '"' : ''}. Pick from the list below or try again.</div></div>`;
          icons(); return;
        }
        const sure = m[0].score >= 0.85 && (!m[1] || m[0].score - m[1].score >= 0.12);
        $('#vRes').innerHTML = `<div class="card"><div class="card-h">${sure ? 'Found' : 'Did you mean'}</div><div class="list">${m.map(x => `<button class="li" data-act="qpOpen" data-id="${esc(x.c.id)}" data-pre="1">${avatar(x.c.name, 'sm')}
          <div class="li-main"><b>${esc(x.c.name)}</b><small>${esc(x.c.phone)}  |  bal ${inr(x.c.balance)}</small></div><div class="li-end"><b>${inr(p.amount || dueNow(x.c) || x.c.installmentAmount)}</b><small>${Math.round(x.score * 100)}% match</small></div></button>`).join('')}</div></div>`;
        icons();
        if (sure) openPaySheet(m[0].c, null, pre);
      };
      $('#vGo').onclick = () => { const t = $('#vType').value.trim(); if (t) handle([t]); };
      $('#vType').onkeydown = e => { if (e.key === 'Enter') $('#vGo').click(); };

      let rec = null;
      const micState = async () => { try { return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { return 'unknown'; } };
      // Clear steps for turning the microphone on. The permission belongs to the browser (Chrome),
      // not to the installed app, so it never appears in the phone's app permission list.
      const showMicHelp = () => {
        const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), host = location.host;
        $('#vRes').innerHTML = `<div class="card mic-help"><div class="card-h"><span class="mh-t">${ic('mic-off')} Microphone is blocked</span></div>
          ${ios ? `<ol><li>Open the <b>Settings</b> app on the iPhone.</li><li>Go to <b>Safari</b> (or <b>Apps > Safari</b>) > <b>Microphone</b> and choose <b>Allow</b> or <b>Ask</b>.</li><li>Also check <b>Settings > Privacy & Security > Speech Recognition</b> and turn it on for Safari.</li><li>Come back here and tap the mic.</li></ol>`
          : `<p class="small">Microphone access is controlled by <b>Chrome</b>, not the app, so it does not show in the app's permission list.</p>
          <ol><li>Open the <b>Chrome</b> app.</li><li>Tap <b>⋮</b> (top right) > <b>Settings</b> > <b>Site settings</b> > <b>Microphone</b>.</li>
          <li>Make sure Microphone is <b>on</b>. Under <b>Blocked</b>, tap <b>${esc(host)}</b> and choose <b>Allow</b>.</li>
          <li>Also check: phone <b>Settings > Apps > Chrome > Permissions > Microphone > Allow</b>.</li><li>Close and reopen this app, then tap the mic.</li></ol>
          <p class="small muted">Shortcut: open this site in Chrome, tap the icon to the left of the address > <b>Permissions</b> > <b>Microphone</b> > Allow.</p>`}
          <div class="alert info" style="margin-bottom:0">${ic('keyboard')}<div><b>Works right now without permission:</b> tap the box above, then tap the <b>mic on your keyboard</b> and say "Ramesh paid 2000 cash".</div></div>
          <button class="btn outline block" id="vRetry" style="margin-top:10px">${ic('rotate-ccw')} Try again</button></div>`;
        icons();
        $('#vRetry').onclick = () => { $('#vRes').innerHTML = ''; listen(); };
      };
      const listen = async () => {
        if (!SR) return;
        if (rec) { try { rec.stop(); } catch (e) {} return; }
        const btn = $('#vMic'), st = $('#vState');
        const state = await micState();
        if (state === 'denied') { st.textContent = 'Microphone is blocked'; showMicHelp(); return; }
        // First time: ask for the microphone with the normal browser prompt (needs this tap).
        if (state === 'prompt' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          st.textContent = 'Tap "Allow" to use the microphone';
          try { const ms = await navigator.mediaDevices.getUserMedia({ audio: true }); ms.getTracks().forEach(t => t.stop()); }
          catch (e) { st.textContent = 'Microphone is blocked'; showMicHelp(); return; }
        }
        rec = new SR(); rec.lang = 'en-IN'; rec.interimResults = true; rec.maxAlternatives = 4; rec.continuous = false;
        btn.classList.add('on'); st.textContent = 'Listening... speak now';
        let finalAlts = null;
        rec.onresult = e => {
          const r = e.results[e.results.length - 1];
          st.textContent = '"' + r[0].transcript + '"';
          if (r.isFinal) finalAlts = Array.from(r).map(a => a.transcript);
        };
        rec.onerror = e => {
          if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { st.textContent = 'Microphone is blocked'; showMicHelp(); return; }
          st.textContent = e.error === 'no-speech' ? 'Did not hear anything. Tap the mic and try again.' : e.error === 'network' ? 'Voice needs internet. Check the connection and try again.' : e.error === 'aborted' ? 'Tap the mic to speak' : 'Voice error: ' + e.error;
        };
        rec.onend = () => { btn.classList.remove('on'); rec = null; if (finalAlts) { $('#vType').value = finalAlts[0]; st.textContent = 'Tap the mic to speak again'; handle(finalAlts); } };
        try { rec.start(); if (navigator.vibrate) navigator.vibrate(30); } catch (e) { btn.classList.remove('on'); rec = null; st.textContent = 'Tap the mic to start'; }
      };
      $('#vMic').onclick = listen;
      const stop = () => { if (rec) try { rec.abort(); } catch (e) {} window.removeEventListener('hashchange', stop); };
      window.addEventListener('hashchange', stop);
      // Start by itself only when the microphone is already allowed; otherwise wait for a tap
      // (starting without a tap is what made the browser refuse).
      if (voice && SR) micState().then(s => { if (s === 'granted') setTimeout(listen, 300); else $('#vState').textContent = 'Tap the mic to speak'; });
    }
    FT.route(/^#\/quickpay(?:\/(voice))?$/, viewQuickPay);
    FT.nav({ quickpay: 'dashboard', appearance: 'more', latefee: 'more' });
    FT.act({ qpOpen: el => { const c = S.cmap[el.dataset.id]; if (c) openPaySheet(c, null, el.dataset.pre ? S.voicePre : null); } });

    /* =====================================================================
     * LATE FEE SETTINGS
     * ===================================================================== */
    function viewLateFee() {
      if (!isAdmin()) { location.hash = '#/more'; return; }
      const s = set(), cfg = FT.lateCfg();
      setTop('Late fee', { back: '#/more', sub: 'Added automatically to overdue loans' });
      const withFee = S.db.customers.filter(c => c.lateFee > 0).sort((a, b) => b.lateFee - a.lateFee);
      view(`<div class="form-sec"><div class="switch-row"><div><b>Charge a late fee</b><small>${cfg.on && cfg.from ? 'On since ' + fd(cfg.from) + '. Earlier days are never charged.' : 'When you turn it on, fees count only from today.'}</small></div>
          <label class="switch"><input type="checkbox" id="lfOn" ${cfg.on ? 'checked' : ''}><span></span></label></div>
        <div id="lfBody">
          <label class="fl">How to charge</label>
          <div class="seg" id="lfType"><button type="button" data-v="Percent" class="${cfg.fixed ? '' : 'on'}">${ic('percent')} % a month</button><button type="button" data-v="Fixed" class="${cfg.fixed ? 'on' : ''}">${ic('indian-rupee')} Fixed per installment</button></div>
          <div class="grid2"><div class="fld"><label id="lfValL">Rate % a month</label><div class="inp"><input id="lfVal" type="number" inputmode="decimal" step="any" min="0" value="${esc(s.LATE_FEE_VALUE || '2')}"></div></div>
            <div class="fld"><label>Grace days</label><div class="inp"><input id="lfGrace" type="number" inputmode="numeric" min="0" value="${esc(s.LATE_FEE_GRACE || '3')}"></div></div></div>
          <div class="fld"><label>Maximum late fee per loan (optional)</label><div class="inp has-pre"><span class="pre">₹</span><input id="lfCap" type="number" inputmode="decimal" min="0" value="${esc(s.LATE_FEE_CAP || '')}" placeholder="No limit"></div></div>
          <div class="alert info" id="lfEx"></div>
          <small class="muted">The late fee is added to the balance and shown on the customer's profile, statement and payment page. Turn it off for one loan in Edit profile. To forgive a fee, record a payment with mode Waiver.</small>
        </div></div>
        <button class="btn primary block lg" id="lfSave">${ic('check')} Save</button>
        ${withFee.length ? `<div class="sec-title">Loans with a late fee <span class="muted">${inr(withFee.reduce((a, c) => a + c.lateFee, 0))}</span></div>
          <div class="card"><div class="list">${withFee.map(c => `<button class="li" data-act="nav" data-to="#/customer/${esc(c.id)}">${avatar(c.name, 'sm')}<div class="li-main"><b>${esc(c.name)}</b><small>Overdue ${inr(c.overdueAmount)}  |  bal ${inr(c.balance)}</small></div><div class="li-end"><b style="color:var(--amber)">${inr(c.lateFee)}</b><small>${FT.feeOut(c) > 0 ? 'unpaid' : 'paid'}</small></div></button>`).join('')}</div></div>` : ''}`);
      let type = cfg.fixed ? 'Fixed' : 'Percent';
      const ex = () => {
        const v = +$('#lfVal').value || 0, g = +$('#lfGrace').value || 0;
        $('#lfValL').textContent = type === 'Fixed' ? 'Fee per late installment (₹)' : 'Rate % a month';
        $('#lfEx').innerHTML = `${ic('info')}<div>Example: a ₹5,000 installment paid 10 days after its due date is charged <b>${type === 'Fixed' ? inr(v) : inr(Math.round(5000 * v / 100 / 30 * Math.max(0, 10 - g)))}</b>${type === 'Fixed' ? ' once' : ' (' + Math.max(0, 10 - g) + ' days after ' + g + ' grace days)'}.</div>`;
        $('#lfBody').classList.toggle('dim', !$('#lfOn').checked);
        icons();
      };
      $('#lfType').onclick = e => { const b = e.target.closest('button'); if (!b) return; type = b.dataset.v; $$('#lfType button').forEach(x => x.classList.toggle('on', x === b)); ex(); };
      ['lfVal', 'lfGrace'].forEach(id => { $('#' + id).oninput = ex; }); $('#lfOn').onchange = ex; ex();
      $('#lfSave').onclick = async () => {
        const on = $('#lfOn').checked, v = +$('#lfVal').value;
        if (on && !(v > 0)) return toast('Enter the late fee value', 'err');
        if (on && !cfg.on && !(await confirmBox('Turn on late fee?', 'From today, installments paid after ' + (+$('#lfGrace').value || 0) + ' grace days will get a late fee. Past days are not charged.', { ok: 'Turn on' }))) return;
        try {
          await api('saveSettings', { settings: { LATE_FEE: on ? 'Yes' : 'No', LATE_FEE_TYPE: type, LATE_FEE_VALUE: String(v || 0), LATE_FEE_GRACE: String(Math.max(0, Math.round(+$('#lfGrace').value || 0))), LATE_FEE_CAP: $('#lfCap').value.trim() } });
          toast('Late fee ' + (on ? 'saved' : 'turned off')); FT.router();
        } catch (e) { toast(e.message, 'err'); }
      };
    }
    FT.route(/^#\/latefee$/, viewLateFee);

    /* =====================================================================
     * LOAN AGREEMENT + SIGNATURES
     * ===================================================================== */
    function sigPad(canvas) {
      const ctx = canvas.getContext('2d');
      let drawing = false, last = null, empty = true;
      const fit = () => { const w = canvas.clientWidth || 320; canvas.width = Math.round(w * 2); canvas.height = Math.round(w * 2 * 0.36); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0F172A'; ctx.lineWidth = 4.2; };
      fit();
      const pos = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * canvas.width / r.width, y: (e.clientY - r.top) * canvas.height / r.height }; };
      canvas.addEventListener('pointerdown', e => { e.preventDefault(); canvas.setPointerCapture(e.pointerId); drawing = true; last = pos(e); ctx.beginPath(); ctx.arc(last.x, last.y, 2, 0, 7); ctx.fillStyle = '#0F172A'; ctx.fill(); empty = false; canvas.classList.add('signed'); });
      canvas.addEventListener('pointermove', e => {
        if (!drawing) return; e.preventDefault();
        const p = pos(e), mid = { x: (last.x + p.x) / 2, y: (last.y + p.y) / 2 };
        ctx.beginPath(); ctx.moveTo(last.x, last.y); ctx.quadraticCurveTo(last.x, last.y, mid.x, mid.y); ctx.lineTo(p.x, p.y); ctx.stroke(); last = p;
      });
      const end = () => { drawing = false; };
      canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
      return {
        clear() { ctx.clearRect(0, 0, canvas.width, canvas.height); empty = true; canvas.classList.remove('signed'); },
        isEmpty: () => empty,
        // Trimmed PNG, at most 420 px wide, so it stays small in the sheet.
        data() {
          const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let t = canvas.height, b = -1, l = canvas.width, r = -1;
          for (let y = 0; y < canvas.height; y += 2) for (let x = 0; x < canvas.width; x += 2) if (d[(y * canvas.width + x) * 4 + 3] > 20) { if (y < t) t = y; if (y > b) b = y; if (x < l) l = x; if (x > r) r = x; }
          if (b < 0) return '';
          const pad = 10; l = Math.max(0, l - pad); t = Math.max(0, t - pad); r = Math.min(canvas.width, r + pad); b = Math.min(canvas.height, b + pad);
          const w = r - l, h = b - t, sc = Math.min(1, 420 / w), out = document.createElement('canvas');
          out.width = Math.max(1, Math.round(w * sc)); out.height = Math.max(1, Math.round(h * sc));
          out.getContext('2d').drawImage(canvas, l, t, w, h, 0, 0, out.width, out.height);
          return out.toDataURL('image/png');
        }
      };
    }

    function lateClause(c) {
      const cfg = FT.lateCfg();
      if (!cfg.on || c.lateFeeOff) return 'No late fee is charged on this loan.';
      return cfg.fixed
        ? `If an installment is not paid within ${cfg.grace} day(s) of its due date, a late fee of Rs. ${cfg.value} is charged for that installment${cfg.cap ? ', up to Rs. ' + cfg.cap + ' for this loan' : ''}.`
        : `If an installment is not paid within ${cfg.grace} day(s) of its due date, a late fee of ${cfg.value}% a month is charged on the unpaid installment amount for each day it remains unpaid${cfg.cap ? ', up to Rs. ' + cfg.cap + ' for this loan' : ''}.`;
    }
    const DEFAULT_TERMS = '1. The borrower has received the loan amount in full on the loan date.\n2. The borrower will repay the total amount in the installments and on the dates shown in the schedule.\n3. Every payment is recorded with date and time, and the borrower can check the balance at any time using the statement link.\n4. The borrower may repay the balance early at any time.\n5. {late_fee_clause}\n6. If the borrower does not pay, the lender may recover the balance from the borrower or the guarantor as allowed by law.\n7. The borrower confirms that the details given are true and that they have read and understood this agreement.';

    async function openAgreement(id) {
      const c = S.cmap[id];
      if (!c || !isAdmin()) return;
      let saved = [];
      try { saved = await api('listFiles', { refId: c.id, kind: 'sign', withData: true }); } catch (e) { if (!e.offline) toast(e.message, 'err'); }
      const sig = n => (saved.find(f => f.name === n) || {}).data || '';
      const pads = [['borrower', 'Borrower: ' + c.name]].concat(c.guarantor ? [['guarantor', 'Guarantor: ' + c.guarantor]] : []);
      const terms = set().AGREEMENT_TERMS || DEFAULT_TERMS;
      sheet(`<h3>Loan agreement</h3><p class="sub">${esc(c.name)}  |  ${inr(c.principal)} given on ${fd(c.startDate)}</p>
        ${pads.map(p => `<div class="sig-box" data-n="${p[0]}"><div class="sig-h"><b>${esc(p[1])}</b><button type="button" class="link-btn" data-clear="${p[0]}">${ic('eraser')} Clear</button></div>
          ${sig(p[0]) ? `<div class="sig-old" data-old="${p[0]}"><img src="${sig(p[0])}" alt="Saved signature"><button type="button" class="btn sm outline" data-resign="${p[0]}">${ic('pen-line')} Sign again</button></div>` : ''}
          <canvas class="sig-pad" data-pad="${p[0]}" ${sig(p[0]) ? 'hidden' : ''}></canvas><small class="muted">Ask them to sign inside the box with a finger.</small></div>`).join('')}
        <div class="grid2"><div class="fld"><label>Place</label><div class="inp"><input id="agPlace" value="${esc(FT.LS.get('agreePlace', '') || '')}" placeholder="Town / village"></div></div>
          <div class="fld"><label>Witness (optional)</label><div class="inp"><input id="agWit" placeholder="Name"></div></div></div>
        <details class="ag-terms"><summary>${ic('scroll-text')} Agreement terms</summary>
          <div class="fld"><div class="inp"><textarea id="agTerms" rows="9">${esc(terms)}</textarea></div><small><code>{late_fee_clause}</code> becomes: ${esc(lateClause(c))}</small></div>
          <button type="button" class="btn sm outline" id="agSaveTerms">${ic('save')} Use these terms for all agreements</button></details>
        <button class="btn primary block lg" id="agGo" style="margin-top:12px">${ic('file-signature')} Save signatures & create PDF</button>`, body => {
        const P = {};
        $$('canvas[data-pad]', body).forEach(cv => { if (!cv.hidden) P[cv.dataset.pad] = sigPad(cv); });
        body.onclick = e => {
          const cl = e.target.closest('[data-clear]'), rs = e.target.closest('[data-resign]');
          if (cl && P[cl.dataset.clear]) P[cl.dataset.clear].clear();
          if (rs) { const n = rs.dataset.resign; $(`[data-old="${n}"]`, body).remove(); const cv = $(`canvas[data-pad="${n}"]`, body); cv.hidden = false; P[n] = sigPad(cv); saved = saved.filter(f => f.name !== n); }
        };
        $('#agSaveTerms', body).onclick = async () => {
          try { await api('saveSettings', { settings: { AGREEMENT_TERMS: $('#agTerms', body).value.trim() || DEFAULT_TERMS } }); toast('Terms saved for all agreements'); } catch (e) { toast(e.message, 'err'); }
        };
        $('#agGo', body).onclick = async () => {
          const sigs = {};
          try {
            for (const p of pads) {
              const n = p[0];
              if (P[n] && !P[n].isEmpty()) { sigs[n] = P[n].data(); await api('saveFile', { kind: 'sign', refId: c.id, name: n, data: sigs[n] }); }
              else if (sig(n)) sigs[n] = sig(n);
            }
          } catch (e) { toast('Signature not saved: ' + e.message, 'err'); return; }
          FT.LS.set('agreePlace', $('#agPlace', body).value.trim());
          try {
            const out = agreementPdf(c, sigs, $('#agPlace', body).value.trim(), $('#agWit', body).value.trim(), $('#agTerms', body).value.trim() || terms);
            closeSheet(); setTimeout(() => shareSheet(out), 200);
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }

    function agreementPdf(c, sigs, place, witness, terms) {
      if (!window.jspdf) throw new Error('PDF library failed to load. Check your internet.');
      const s = set(), doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
      const safe = t => String(t == null ? '' : t).replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E\n]/g, '');
      const rs = n => 'Rs. ' + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(r2(n));
      const brand = FT.brandName(), C = [15, 92, 77];
      doc.setFillColor(...C); doc.rect(0, 0, W, 24, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(safe(brand), 14, 11);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text(safe([s.BUSINESS_ADDRESS, s.OWNER_PHONE ? 'Ph: ' + s.OWNER_PHONE : ''].filter(Boolean).join('  |  ')).slice(0, 110), 14, 18);
      doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('LOAN AGREEMENT', W / 2, 36, { align: 'center' });
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(71, 85, 105);
      doc.text(safe('Agreement No: ' + c.id + '   |   Date: ' + fd(c.startDate) + (place ? '   |   Place: ' + place : '')), W / 2, 42, { align: 'center' });
      let y = 50;
      const party = (title, lines) => {
        doc.setFillColor(241, 245, 249); doc.roundedRect(14, y, W - 28, 6 + lines.length * 5, 2, 2, 'F');
        doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(title, 18, y + 5);
        doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
        lines.forEach((l, i) => doc.text(safe(l).slice(0, 120), 50, y + 5 + i * 5));
        y += 9 + lines.length * 5;
      };
      party('LENDER', [brand + (s.OWNER_NAME ? '  (' + s.OWNER_NAME + ')' : ''), s.OWNER_PHONE ? 'Phone: ' + s.OWNER_PHONE : ''].filter(Boolean));
      party('BORROWER', [c.name, 'Phone: ' + c.phone + (c.altPhone ? ', ' + c.altPhone : ''), c.address ? 'Address: ' + c.address : '', c.idProof ? 'ID proof: ' + c.idProof : ''].filter(Boolean));
      if (c.guarantor) party('GUARANTOR', [c.guarantor]);
      const rows = scheduleRows(c), per = { Daily: 'day', Weekly: 'week', Monthly: 'month', 'One-time': 'once' }[c.frequency];
      const ioDay = c.interestOnly && c.firstDueDate ? +c.firstDueDate.slice(8, 10) : 0;
      doc.autoTable({ startY: y + 1, theme: 'grid', head: [['Loan terms', '']], body: c.interestOnly ? [
        ['Amount given', rs(c.principal)],
        ['Interest', rs(c.installmentAmount) + ' every month' + (c.interestMode === 'PERCENT' ? '  (' + c.rate + '% a month on the principal still owed)' : '  (fixed)')],
        ['Interest due', 'On day ' + ioDay + ' of every month, from ' + fd(c.firstDueDate)],
        ['Principal', c.months > 0 ? 'Repaid in full on ' + fd(c.finalDueDate) + ' (after ' + c.months + ' months)' : 'Repaid in full when the borrower settles; interest is due every month until then'],
        ['Late fee', lateClause(c)]
      ].map(r => r.map(safe)) : [
        ['Amount given', rs(c.principal)],
        ['Interest', rs(c.interest) + (c.interestMode === 'PERCENT' ? '  (' + c.rate + '% a month for ' + c.months + ' month(s))' : '')],
        ['Total to repay', rs(c.totalPayable)],
        ['Repayment', c.frequency === 'One-time' ? 'One payment on ' + fd(c.firstDueDate) : rows.length + ' installments of ' + rs(c.installmentAmount) + ' a ' + per + (c.skipSundays ? ' (no Sundays)' : '')],
        ['First due date', fd(c.firstDueDate)], ['Last due date', fd(c.finalDueDate)], ['Late fee', lateClause(c)]
      ].map(r => r.map(safe)), headStyles: { fillColor: C }, styles: { fontSize: 9, cellPadding: 2.4 }, columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold' } }, margin: { left: 14, right: 14 } });
      y = doc.lastAutoTable.finalY + 7;
      doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.text('TERMS', 14, y); y += 5;
      doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      const ioTerms = c.interestOnly ? terms.replace('2. The borrower will repay the total amount in the installments and on the dates shown in the schedule.', '2. The borrower will pay the interest every month on the due day and repay the full principal ' + (c.months > 0 ? 'on ' + fd(c.finalDueDate) : 'when settling the loan') + '. Interest continues every month until the principal is repaid.') : terms;
      safe(ioTerms.replace(/\{late_fee_clause\}/g, lateClause(c))).split('\n').forEach(par => {
        doc.splitTextToSize(par, W - 28).forEach(l => { if (y > H - 20) { doc.addPage(); y = 18; } doc.text(l, 14, y); y += 4.4; });
        y += 1;
      });
      // Signatures
      if (y > H - 62) { doc.addPage(); y = 20; }
      y += 6;
      const boxes = [['Borrower', c.name, sigs.borrower]].concat(c.guarantor ? [['Guarantor', c.guarantor, sigs.guarantor]] : []).concat([['Lender', s.OWNER_NAME || brand, '']]);
      const bw = (W - 28 - (boxes.length - 1) * 6) / boxes.length;
      boxes.forEach((b, i) => {
        const x = 14 + i * (bw + 6);
        if (b[2]) { try { const ip = doc.getImageProperties(b[2]), ar = ip.width / ip.height; let w = Math.min(bw - 4, 22 * ar), h = w / ar; if (h > 22) { h = 22; w = h * ar; } doc.addImage(b[2], 'PNG', x + 2, y + 22 - h, w, h, 'sig' + i, 'FAST'); } catch (e) {} }
        doc.setDrawColor(148, 163, 184); doc.line(x, y + 24, x + bw, y + 24);
        doc.setFontSize(8.5); doc.setTextColor(100, 116, 139); doc.text(b[0] + ' signature', x, y + 28.5);
        doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.text(safe(b[1]).slice(0, 34), x, y + 33); doc.setFont('helvetica', 'normal');
      });
      y += 40;
      if (witness) { doc.setFontSize(9); doc.setTextColor(30, 41, 59); doc.text(safe('Witness: ' + witness + '   Signature: ____________________'), 14, y); y += 8; }
      // Installment schedule on its own page
      doc.addPage();
      doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text(safe('Repayment schedule - ' + c.name + ' (' + c.id + ')'), 14, 18);
      doc.autoTable({ startY: 23, head: [['#', 'Due date', 'Day', 'Amount', c.interestOnly ? 'For' : 'Total by then']], body: rows.map((r, i) => c.interestOnly ? [r.kind === 'Principal' ? '-' : i + 1, r.date ? fd(r.date) : 'When settled', r.date ? r.day : '', rs(r.amount), r.kind] : [i + 1, fd(r.date), r.day, rs(r.amount), rs(r.cum)]),
        headStyles: { fillColor: C }, styles: { fontSize: 8.5, cellPadding: 1.8 }, columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' } }, margin: { left: 14, right: 14 } });
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(148, 163, 184); doc.text(safe(brand + '  |  Loan agreement ' + c.id + '  |  Page ' + i + ' of ' + pages), W / 2, H - 6, { align: 'center' }); }
      return { doc, filename: 'Loan_Agreement_' + c.id + '_' + String(c.name).replace(/[^\w]+/g, '_').slice(0, 20) + '.pdf',
        text: 'Dear ' + c.name + ',\nYour loan agreement ' + c.id + ' for ' + inr(c.principal) + ' (total ' + inr(c.totalPayable) + ') is attached.\n\n- ' + brand, phone: c.phone, email: c.email };
    }
    FT.agreementPdf = agreementPdf;
    FT.act({ agreement: el => openAgreement(el.dataset.id) });
    FT.afterNewLoan = async id => {
      if (location.hash !== '#/customer/' + id || !isAdmin()) return;
      if (await confirmBox('Take the loan agreement now?', 'The customer can sign on this phone and you get a PDF to share on WhatsApp.', { ok: 'Yes, sign now' })) openAgreement(id);
    };
  });
})();
