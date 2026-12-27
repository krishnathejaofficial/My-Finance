/* FinTrack - public customer statement & UPI payment page */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const ic = n => `<i data-lucide="${n}"></i>`;
  const icons = () => { if (window.lucide) try { window.lucide.createIcons(); } catch (e) {} };
  const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const inr = n => '₹' + nf.format(Math.round((Number(n) || 0) * 100) / 100);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pd = s => { const p = String(s || '').split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
  const fd = s => { if (!s) return '-'; const d = pd(s); return ('0' + d.getDate()).slice(-2) + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); };
  const ymd = d => d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  const STATUS = { Active: 'st-active', 'Due Today': 'st-due', Overdue: 'st-overdue', Completed: 'st-completed' };

  function toast(msg) {
    const t = document.createElement('div'); t.className = 'toast ok'; t.innerHTML = ic('circle-check') + '<span>' + esc(msg) + '</span>';
    $('#toast-root').appendChild(t); icons(); requestAnimationFrame(() => t.classList.add('show'));
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2200);
  }
  function fail(title, text) {
    $('#root').innerHTML = `<div class="card float-card"><div class="empty"><div class="ei">${ic('circle-alert')}</div><b>${esc(title)}</b><div class="small">${esc(text)}</div></div></div>`;
    icons();
  }

  function schedule(c) {
    const n = c.frequency === 'One-time' ? 1 : Math.max(1, Math.round(+c.installments || 1));
    const out = [], f = c.firstDueDate || c.startDate;
    if (!f) return out;
    if (c.frequency === 'Daily') { const d = pd(f); let g = 0; while (out.length < n && g < 6000) { if (!(c.skipSundays && d.getDay() === 0)) out.push(ymd(d)); d.setDate(d.getDate() + 1); g++; } }
    else if (c.frequency === 'Weekly') { for (let i = 0; i < n; i++) { const d = pd(f); d.setDate(d.getDate() + 7 * i); out.push(ymd(d)); } }
    else if (c.frequency === 'Monthly') { for (let i = 0; i < n; i++) { const d = pd(f); const day = d.getDate(); const t = new Date(d.getFullYear(), d.getMonth() + i, 1); t.setDate(Math.min(day, new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate())); out.push(ymd(t)); } }
    else out.push(f);
    return out;
  }
  function dueNow(c, today) {
    if (c.balance <= 0) return 0;
    if (c.interestOnly) return +c.dueAmount || 0;
    const sch = schedule(c), n = sch.length;
    const inst = c.installmentAmount > 0 ? c.installmentAmount : c.totalPayable / n;
    const target = c.nextDueDate && c.nextDueDate > today ? c.nextDueDate : today;
    const k = sch.filter(d => d <= target).length;
    const exp = k >= n ? c.totalPayable : Math.min(c.totalPayable, k * inst);
    const feeOut = Math.max(0, (+c.lateFee || 0) - Math.max(0, c.totalPaid - c.totalPayable));
    return Math.max(0, Math.min(c.balance, Math.round((Math.max(0, exp - c.totalPaid) + feeOut) * 100) / 100));
  }

  function qrImg(text) {
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), cell = Math.max(5, Math.floor(300 / n)), pad = 20, W = n * cell + pad * 2;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = W;
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, W); x.fillStyle = '#0F172A';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) x.fillRect(pad + c * cell, pad + r * cell, cell, cell);
    return cv.toDataURL('image/png');
  }

  async function load() {
    const q = new URLSearchParams(location.search);
    const id = q.get('id'), k = q.get('k');
    const api = (window.APP_CONFIG || {}).API_URL;
    if (!id || !k) return fail('Invalid link', 'Please use the link shared by your lender.');
    if (!api) return fail('Not configured', 'The payment page is not connected yet. Please contact your lender.');
    try {
      const r = await fetch(api + '?action=public&id=' + encodeURIComponent(id) + '&k=' + encodeURIComponent(k));
      const j = await r.json();
      if (!j.ok) return fail('Link not valid', j.error || 'Please contact your lender.');
      render(j.data);
    } catch (e) { fail('Could not load', 'Check your internet connection and try again.'); }
  }

  function render(d) {
    const c = d.customer, today = d.today || ymd(new Date());
    document.title = (d.business || 'Loan') + ' - ' + c.name;
    $('#bizName').textContent = d.business || 'Loan statement';
    $('#bizSub').textContent = [d.phone, 'Statement for ' + c.name].filter(Boolean).join('  |  ');
    const pct = c.interestOnly ? (c.principal ? Math.min(100, Math.round((c.principal - c.principalLeft) / c.principal * 100)) : 0)
      : c.totalPayable ? Math.min(100, Math.round(c.totalPaid / c.totalPayable * 100)) : 0;
    const due = dueNow(c, today);
    const done = c.status === 'Completed';
    const upi = (amt) => d.upiId ? `upi://pay?pa=${d.upiId}&pn=${encodeURIComponent(d.upiName || d.business || 'Payee')}&cu=INR${amt > 0 ? '&am=' + (+amt).toFixed(2) : ''}&tn=${encodeURIComponent('Loan ' + c.id)}` : '';
    $('#root').innerHTML = `
      <section class="bal-card float-card">
        <div class="bc-top"><div><label>${done ? 'Loan fully paid' : 'Balance to pay'}</label><div class="bc-amt" style="color:${done ? 'var(--green)' : 'inherit'}">${inr(c.balance)}</div>
        <div class="bc-of">${c.interestOnly ? `Principal ${inr(c.principalLeft)}${c.interestPending > 0 ? ' + interest ' + inr(c.interestPending) : ''}` : `Paid ${inr(c.totalPaid)} of ${inr(c.totalPayable + (+c.lateFee || 0))}`}</div>${c.lateFee > 0 ? `<div class="bc-of" style="color:var(--red)">Includes late fee ${inr(c.lateFee)}</div>` : ''}</div>
        <div class="ring" style="--p:${pct};--c:${done ? 'var(--green)' : c.status === 'Overdue' ? 'var(--red)' : 'var(--primary)'}"><span>${pct}%</span></div></div>
        <div class="bc-grid">
          <div><label>Status</label><span class="pill ${STATUS[c.status] || ''}">${esc(done ? 'Completed' : c.status)}</span></div>
          ${c.interestOnly ? `<div><label>Monthly interest</label><b>${inr(c.installmentAmount)} / month</b></div>` : `<div><label>Installment</label><b>${inr(c.installmentAmount)} ${esc(c.frequency === 'One-time' ? '' : '/ ' + c.frequency.replace('ly', '').replace('Dai', 'day').toLowerCase())}</b></div>`}
          <div><label>Next due date</label><b>${done ? '-' : fd(c.nextDueDate)}</b></div>
          <div><label>${c.interestOnly ? 'Principal due' : 'Final due date'}</label><b>${c.interestOnly && !(c.months > 0) ? (c.principalLeft > 0 ? 'When you settle' : 'Repaid') : fd(c.finalDueDate)}</b></div>
          ${c.overdueAmount > 0 ? `<div class="full" style="grid-column:1/-1"><div class="done-banner st-overdue" style="margin:0">${ic('triangle-alert')} Overdue amount ${inr(c.overdueAmount)}</div></div>` : ''}
        </div>
        ${done ? `<div class="done-banner st-completed">${ic('badge-check')} Thank you! Your loan is fully paid.</div>` : ''}
      </section>

      ${!done && d.upiId ? `<div class="card center"><div class="card-h" style="justify-content:center">${ic('qr-code')} Pay with UPI</div>
        <div class="fld" style="text-align:left"><label>Amount</label><div class="inp has-pre"><span class="pre">₹</span><input id="amt" type="number" inputmode="decimal" value="${due || c.installmentAmount}"></div></div>
        <div class="qr-box"><img id="qr" alt="UPI QR code"></div>
        <a class="btn primary block lg upi-btn" id="upiBtn" href="#">${ic('smartphone')} Pay now in UPI app</a>
        <div class="copy-line"><span class="muted">UPI ID</span><code>${esc(d.upiId)}</code><button class="mini" id="cp" aria-label="Copy">${ic('copy')}</button></div>
        <div class="small muted">Scan the QR from another phone, or tap Pay now on this phone. Share the payment screenshot with your lender.</div></div>` : ''}

      <div class="card"><div class="card-h">Loan details</div><dl class="kv">
        <div><dt>Customer</dt><dd>${esc(c.name)}</dd></div><div><dt>Loan ID</dt><dd>${esc(c.id)}</dd></div>
        <div><dt>Loan date</dt><dd>${fd(c.startDate)}</dd></div>${c.interestOnly ? `<div><dt>Principal</dt><dd>${inr(c.principal)}</dd></div>
        <div><dt>Principal left</dt><dd>${inr(c.principalLeft)}</dd></div><div><dt>Interest paid</dt><dd>${inr(c.interestPaid)}</dd></div>
        <div><dt>Interest pending</dt><dd>${inr(c.interestPending)}</dd></div><div><dt>Principal due</dt><dd>${c.months > 0 ? fd(c.finalDueDate) : 'When you settle'}</dd></div>` : `<div><dt>Total payable</dt><dd>${inr(c.totalPayable)}</dd></div>
        <div><dt>Installments</dt><dd>${c.paidInstallments} of ${c.installments} paid</dd></div><div><dt>Frequency</dt><dd>${esc(c.frequency)}</dd></div>`}
      </dl></div>

      <div class="card"><div class="card-h">Payments received <span class="count">${d.payments.length}</span></div>
        ${d.payments.length ? d.payments.map(p => `<div class="pay-item"><div class="pi-ic c-green">${ic('circle-check')}</div>
          <div class="pi-main"><b>${inr(p.amount)}</b><small>${fd(p.date)}  |  ${esc(p.day)}  |  ${esc(p.time)}</small><small>${esc(p.mode)}</small></div>
          <div class="pi-side"><small>Balance</small><span>${inr(p.balanceAfter)}</span></div></div>`).join('') : '<div class="empty small">No payments recorded yet.</div>'}</div>
      <div class="small muted center">${esc(d.business || '')}${d.address ? '  |  ' + esc(d.address) : ''}</div>`;
    icons();
    const amt = $('#amt');
    if (amt) {
      const upd = () => { const a = +amt.value || 0; $('#qr').src = qrImg(upi(a)); $('#upiBtn').href = upi(a); };
      amt.oninput = upd; upd();
      $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(d.upiId); } catch (e) {} toast('UPI ID copied'); };
    }
  }

  icons();
  load();
})();
