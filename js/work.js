/* =====================================================================
 * FinTrack freelance hub (admin only): clients and statements,
 * quotations, recurring invoices, projects with milestones, time tracker.
 * Also: photo helpers used for expense receipts.
 * ===================================================================== */
(window.FT_EXT = window.FT_EXT || []).push(function (FT) {
  'use strict';
  const { S, LS, $, $$, esc, ic, icons, inr, r2, nf, today, addDays, addMonths, fd, fds, rel, diffDays, set, api, toast, sheet, closeSheet, confirmBox,
    setTop, view, emptyState, isAdmin, waLink, shareSheet, downloadBlob } = FT;
  const I = () => FT.inv;
  const P = () => I().P();
  const lc = s => String(s || '').trim().toLowerCase();
  const hrs = m => r2((+m || 0) / 60);
  const hm = m => { m = Math.round(+m || 0); const h = Math.floor(m / 60), mm = m % 60; return (h ? h + 'h ' : '') + (mm || !h ? mm + 'm' : ''); };
  const guard = title => {
    if (!isAdmin()) { location.hash = '#/more'; return false; }
    if (!S.priv) { I().loading(title); I().ensurePriv(true); return false; }
    I().ensurePriv(); return true;
  };

  /* ---------------- photos (receipts) ---------------- */
  FT.photoData = async file => {
    let img;
    try { img = await createImageBitmap(file); } catch (e) {
      const url = URL.createObjectURL(file);
      img = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Could not read this image.')); im.src = url; });
    }
    for (const [size, q] of [[1400, 0.72], [1200, 0.62], [1000, 0.55], [800, 0.5], [640, 0.45]]) {
      const w = img.width || img.naturalWidth, h = img.height || img.naturalHeight, sc = Math.min(1, size / Math.max(w, h));
      const cv = document.createElement('canvas'); cv.width = Math.round(w * sc); cv.height = Math.round(h * sc);
      const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height);
      const url = cv.toDataURL('image/jpeg', q);
      if (url.length < 260000) return url;
    }
    throw new Error('This photo is too large. Try a closer photo of the receipt.');
  };
  const fileCache = {};
  FT.viewFile = async (id, title) => {
    if (!id) return;
    try {
      const f = fileCache[id] || (fileCache[id] = await api('getFile', { id }));
      sheet(`<h3>${esc(title || 'File')}</h3><div class="file-view"><img src="${f.data}" alt="${esc(title || 'File')}"></div>
        <div class="btn-grid" style="margin-top:12px"><button class="btn outline" id="fvDl">${ic('download')} Download</button><button class="btn outline" id="fvSh">${ic('share-2')} Share</button></div>`, body => {
        const blob = () => fetch(f.data).then(r => r.blob());
        $('#fvDl', body).onclick = async () => downloadBlob(await blob(), (title || 'file').replace(/\W+/g, '_') + '.jpg');
        $('#fvSh', body).onclick = async () => {
          const file = new File([await blob()], (title || 'file').replace(/\W+/g, '_') + '.jpg', { type: f.mime || 'image/jpeg' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) navigator.share({ files: [file] }).catch(() => {}); else downloadBlob(file, file.name);
        };
      });
    } catch (e) { toast(e.message, 'err'); }
  };

  /* ---------------- shared bits ---------------- */
  const TILES = [['invoices', 'receipt-text', 'indigo', 'Invoices'], ['quotes', 'file-text', 'violet', 'Quotations'], ['clients', 'users-round', 'blue', 'Clients'],
    ['projects', 'kanban', 'orange', 'Projects'], ['time', 'timer', 'teal', 'Time'], ['recurring', 'repeat', 'green', 'Recurring']];
  FT.workChips = cur => `<div class="work-chips">${TILES.filter(t => t[0] !== cur).map(t => `<a href="#/${t[0]}" class="wchip">${ic(t[1])}${t[3]}</a>`).join('')}</div>`;
  const pillQ = { Draft: 'st-muted', Sent: 'st-due', Accepted: 'st-completed', Declined: 'st-overdue', Converted: 'st-active' };
  const pillP = { Planned: 'st-muted', Active: 'st-active', 'On hold': 'st-due', Completed: 'st-completed', Cancelled: 'st-overdue' };
  const pill = (map, s) => `<span class="pill ${map[s] || 'st-muted'}">${esc(s)}</span>`;
  const items = v => I().invItems(v);
  const msOf = pj => { if (Array.isArray(pj.milestones)) return pj.milestones.map(m => Object.assign({}, m)); try { return JSON.parse(pj.milestones || '[]') || []; } catch (e) { return []; } };
  const projById = id => P().projects.find(x => x.id === id);
  const clientInfo = name => {
    const c = P().clients.find(x => lc(x.name) === lc(name));
    if (c) return { clientName: c.name, clientCompany: c.company, clientPhone: c.phone, clientEmail: c.email, clientAddress: c.address, clientGstin: c.gstin };
    const v = P().invoices.concat(P().quotes).filter(x => lc(x.clientName) === lc(name)).sort((a, b) => b.date.localeCompare(a.date))[0];
    return v ? { clientName: v.clientName, clientCompany: v.clientCompany, clientPhone: v.clientPhone, clientEmail: v.clientEmail, clientAddress: v.clientAddress, clientGstin: v.clientGstin } : { clientName: name || '' };
  };
  const openInv = v => v.status === 'Unpaid' || v.status === 'Partly paid';
  const unbilled = pid => P().timelog.filter(t => t.billable && !t.invoiceId && (!pid || t.projectId === pid));
  const rateOf = t => +t.rate || +(projById(t.projectId) || {}).hourlyRate || 0;

  // Creates recurring invoices that fell due (once a day per phone, plus the 8 AM job on the server).
  let recBusy = false;
  async function runRecurringOnce() {
    if (recBusy || !isAdmin() || !S.priv || !navigator.onLine) return;
    if (!P().recurring.some(r => r.active && r.nextDate <= today())) return;
    if (LS.get('recRunAt', '') === today() + (P().recurring.length)) return;
    recBusy = true;
    try {
      const r = await api('runRecurring', {}, { silent: true });
      LS.set('recRunAt', today() + (P().recurring.length));
      const n = (r.result && r.result.created || []).length;
      if (n) { toast(n + ' recurring invoice' + (n > 1 ? 's' : '') + ' created'); if (!document.querySelector('.editing') && !document.querySelector('.sheet-root.open')) FT.router(); }
    } catch (e) {} finally { recBusy = false; }
  }

  /* =====================================================================
   * HUB
   * ===================================================================== */
  function viewWork() {
    if (!guard('Freelance')) return;
    runRecurringOnce();
    const inv = P().invoices, t = today();
    const due = inv.filter(openInv).reduce((a, v) => a + I().invDue(v), 0), overdue = inv.filter(I().invOver);
    const ub = unbilled(), ubMin = ub.reduce((a, x) => a + x.minutes, 0), ubAmt = ub.reduce((a, x) => a + hrs(x.minutes) * rateOf(x), 0);
    const active = P().projects.filter(p => p.status === 'Active');
    const qOpen = P().quotes.filter(q => q.status === 'Sent' || q.status === 'Draft');
    const soon = [];
    P().projects.forEach(p => {
      if (p.status === 'Completed' || p.status === 'Cancelled') return;
      if (p.deadline && p.deadline <= addDays(t, 21)) soon.push({ d: p.deadline, t: p.name, s: 'Deadline', to: '#/project/' + p.id });
      msOf(p).forEach(m => { if (m.due && !m.done && m.due <= addDays(t, 21)) soon.push({ d: m.due, t: m.t, s: p.name, to: '#/project/' + p.id }); });
    });
    inv.filter(v => openInv(v) && v.dueDate && v.dueDate <= addDays(t, 14)).forEach(v => soon.push({ d: v.dueDate, t: v.number + '  ' + v.clientName, s: 'Invoice due ' + inr(I().invDue(v)), to: '#/invoice/' + v.id }));
    soon.sort((a, b) => a.d.localeCompare(b.d));
    const tm = LS.get('timer', null);
    setTop('Freelance', { back: '#/more', sub: I().brandOf(I().prof()) });
    view(`<section class="hero inv-hero"><div class="hero-label">${ic('briefcase-business')} To receive</div><div class="hero-amt">${inr(due)}</div>
        <div class="hero-sub">${overdue.length ? overdue.length + ' overdue  |  ' : ''}${active.length} active project${active.length === 1 ? '' : 's'}  |  ${qOpen.length} open quote${qOpen.length === 1 ? '' : 's'}</div></section>
      ${tm ? `<button class="card timer-mini" data-act="nav" data-to="#/time">${ic('timer')}<div><b>Timer running</b><small>${esc((projById(tm.projectId) || {}).name || 'No project')}${tm.desc ? '  |  ' + esc(tm.desc) : ''}</small></div><span class="tm-live" data-start="${tm.start}"></span></button>` : ''}
      <div class="tile-grid">${TILES.map(x => `<a href="#/${x[0]}" class="tile"><span class="pi-ic c-${x[2]}">${ic(x[1])}</span><b>${x[3]}</b><small>${{
        invoices: inv.length + ' total', quotes: qOpen.length + ' open', clients: clientList().length + ' clients', projects: active.length + ' active',
        time: ubMin ? hm(ubMin) + ' unbilled' : 'Start a timer', recurring: P().recurring.filter(r => r.active).length + ' active' }[x[0]]}</small></a>`).join('')}</div>
      ${ubMin ? `<div class="alert info">${ic('timer')}<div><b>${hm(ubMin)} not billed yet</b> (about ${inr(ubAmt)}). <a href="#/time">Create an invoice from it</a>.</div></div>` : ''}
      <div class="card"><div class="card-h">Coming up <small class="muted">next 3 weeks</small></div>
        ${soon.length ? `<div class="list">${soon.slice(0, 12).map(x => `<button class="li" data-act="nav" data-to="${x.to}"><div class="date-badge ${x.d < t ? 'late' : ''}"><b>${+x.d.slice(8)}</b><small>${FT.MON[+x.d.slice(5, 7) - 1]}</small></div>
          <div class="li-main"><b>${esc(x.t)}</b><small>${esc(x.s)}  |  ${rel(x.d)}</small></div></button>`).join('')}</div>` : `<div class="small muted">No deadlines or invoice dues in the next 3 weeks.</div>`}</div>`);
    liveTimers();
  }

  let tick = null;
  function liveTimers() {
    clearInterval(tick);
    const upd = () => { const els = $$('[data-start]'); if (!els.length) { clearInterval(tick); return; } els.forEach(el => { const s = Math.max(0, Math.floor((Date.now() - +el.dataset.start) / 1000)); el.textContent = Math.floor(s / 3600) + ':' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }); };
    upd(); tick = setInterval(upd, 1000);
  }

  /* =====================================================================
   * CLIENTS
   * ===================================================================== */
  function clientList() {
    const map = {};
    P().clients.forEach(c => { map[lc(c.name)] = { key: c.id, name: c.name, rec: c, inv: [], quotes: [], projects: [] }; });
    const get = n => { const k = lc(n); if (!k) return null; return map[k] || (map[k] = { key: n, name: n, rec: null, inv: [], quotes: [], projects: [] }); };
    P().invoices.forEach(v => { const c = get(v.clientName); if (c) c.inv.push(v); });
    P().quotes.forEach(q => { const c = get(q.clientName); if (c) c.quotes.push(q); });
    P().projects.forEach(p => { const c = get(p.clientName); if (c) c.projects.push(p); });
    return Object.values(map).map(c => {
      const live = c.inv.filter(v => v.status !== 'Cancelled' && v.status !== 'Draft');
      return Object.assign(c, { billed: live.reduce((a, v) => a + v.total, 0), received: live.reduce((a, v) => a + v.paid, 0), due: live.filter(openInv).reduce((a, v) => a + I().invDue(v), 0),
        last: c.inv.concat(c.quotes).map(v => v.date).sort().pop() || '' });
    });
  }
  const findClient = key => clientList().find(c => c.key === key || lc(c.name) === lc(key));

  function viewClients() {
    if (!guard('Clients')) return;
    setTop('Clients', { back: '#/work', actions: [['user-plus', 'nav:#/client-edit/new']] });
    const list = clientList();
    view(`${FT.workChips('clients')}<div class="searchbar">${ic('search')}<input id="clQ" type="search" placeholder="Search client, company, phone" value="${esc(S.clQ || '')}"></div><div id="clL"></div>`);
    const draw = () => {
      const q = lc($('#clQ').value); S.clQ = $('#clQ').value;
      const l = list.filter(c => !q || lc(c.name + ' ' + (c.rec ? c.rec.company + ' ' + c.rec.phone + ' ' + c.rec.email : '')).indexOf(q) >= 0).sort((a, b) => b.due - a.due || b.last.localeCompare(a.last));
      $('#clL').innerHTML = l.length ? `<div class="card"><div class="list">${l.map(c => `<button class="li" data-act="nav" data-to="#/client/${encodeURIComponent(c.key)}">${FT.avatar(c.name, 'sm')}
        <div class="li-main"><b>${esc(c.name)}</b><small>${esc(c.rec && c.rec.company ? c.rec.company + '  |  ' : '')}${c.inv.length} invoice${c.inv.length === 1 ? '' : 's'}${c.rec ? '' : '  |  not saved'}</small></div>
        <div class="li-end"><b style="${c.due ? 'color:var(--amber)' : ''}">${inr(c.due)}</b><small>billed ${inr(c.billed)}</small></div></button>`).join('')}</div></div>`
        : `<div class="card">${emptyState('users-round', 'No clients yet', 'Add a client or create an invoice; clients appear here automatically.')}</div>`;
      icons();
    };
    $('#clQ').oninput = draw; draw();
  }

  function viewClient(key) {
    if (!guard('Client')) return;
    const c = findClient(key);
    if (!c) { setTop('Client', { back: '#/clients' }); view(`<div class="card">${emptyState('user-x', 'Client not found', '')}</div>`); return; }
    const info = clientInfo(c.name), r = c.rec || {};
    setTop(c.name, { back: '#/clients', sub: r.company || '', actions: [['pencil', 'nav:#/client-edit/' + encodeURIComponent(c.rec ? c.rec.id : 'new:' + c.name)]] });
    const inv = c.inv.slice().sort((a, b) => b.date.localeCompare(a.date)), qs = c.quotes.slice().sort((a, b) => b.date.localeCompare(a.date));
    view(`<section class="profile-head">${FT.avatar(c.name, 'lg')}<div style="min-width:0"><div class="ph-name">${esc(c.name)}</div>
        <div class="ph-meta">${info.clientPhone ? ic('phone') + esc(info.clientPhone) : ''}${info.clientEmail ? '  ' + ic('mail') + esc(info.clientEmail) : ''}</div></div></section>
      <div class="contact-row c5">
        <a class="call ${info.clientPhone ? '' : 'disabled'}" href="${info.clientPhone ? 'tel:' + esc(info.clientPhone) : '#'}">${ic('phone-call')}Call</a>
        <a class="wa ${info.clientPhone ? '' : 'disabled'}" href="${info.clientPhone ? waLink(info.clientPhone, 'Hello ' + c.name + ',') : '#'}" target="_blank" rel="noopener">${ic('message-circle')}WhatsApp</a>
        <a class="mail ${info.clientEmail ? '' : 'disabled'}" href="${info.clientEmail ? 'mailto:' + esc(info.clientEmail) : '#'}">${ic('mail')}Email</a>
        <a class="sms" href="#" data-act="clNewInv" data-k="${esc(c.name)}">${ic('file-plus')}Invoice</a>
        <a class="map" href="#" data-act="clNewQuote" data-k="${esc(c.name)}">${ic('file-text')}Quote</a>
      </div>
      <div class="card split three"><div><label>Billed</label><b>${inr(c.billed)}</b></div><div><label>Received</label><b style="color:var(--green)">${inr(c.received)}</b></div><div><label>Balance</label><b style="color:${c.due ? 'var(--amber)' : 'inherit'}">${inr(c.due)}</b></div></div>
      <div class="btn-grid"><button class="btn primary" data-act="clStmt" data-k="${esc(c.name)}">${ic('file-down')} Statement PDF</button><button class="btn wa" data-act="clWa" data-k="${esc(c.name)}">${ic('message-circle')} WhatsApp balance</button></div>
      ${!c.rec ? `<button class="btn outline block" style="margin-top:10px" data-act="nav" data-to="#/client-edit/${encodeURIComponent('new:' + c.name)}">${ic('user-plus')} Save as client</button>` : ''}
      <div class="card"><div class="card-h">Invoices <span class="count">${inv.length}</span></div>${inv.length ? `<div class="list">${inv.map(v => `<button class="li" data-act="nav" data-to="#/invoice/${esc(v.id)}"><div class="li-main"><b>${esc(v.number)}</b><small>${fds(v.date)}${v.dueDate ? '  |  due ' + fds(v.dueDate) : ''}</small></div><div class="li-end"><b>${inr(v.total)}</b>${I().invPill(v)}</div></button>`).join('')}</div>` : '<div class="small muted">No invoices yet.</div>'}</div>
      ${qs.length ? `<div class="card"><div class="card-h">Quotations <span class="count">${qs.length}</span></div><div class="list">${qs.map(q => `<button class="li" data-act="nav" data-to="#/quote/${esc(q.id)}"><div class="li-main"><b>${esc(q.number)}</b><small>${fds(q.date)}</small></div><div class="li-end"><b>${inr(q.total)}</b>${pill(pillQ, q.status)}</div></button>`).join('')}</div></div>` : ''}
      ${c.projects.length ? `<div class="card"><div class="card-h">Projects</div><div class="list">${c.projects.map(p => `<button class="li" data-act="nav" data-to="#/project/${esc(p.id)}"><div class="li-main"><b>${esc(p.name)}</b><small>${p.deadline ? 'Deadline ' + fd(p.deadline) : ''}</small></div><div class="li-end">${pill(pillP, p.status)}</div></button>`).join('')}</div></div>` : ''}
      ${r.address || r.gstin || r.notes ? `<div class="card"><div class="card-h">Details</div><dl class="kv">${r.address ? `<div class="full"><dt>Address</dt><dd>${esc(r.address)}</dd></div>` : ''}${r.gstin ? `<div><dt>GSTIN</dt><dd>${esc(r.gstin)}</dd></div>` : ''}${r.notes ? `<div class="full"><dt>Notes</dt><dd style="white-space:pre-wrap;font-weight:500">${esc(r.notes)}</dd></div>` : ''}</dl></div>` : ''}`);
  }

  function viewClientEdit(key) {
    if (!guard('Client')) return;
    const isNew = key === 'new' || key.indexOf('new:') === 0;
    const cur = isNew ? null : P().clients.find(x => x.id === key);
    const seed = isNew ? clientInfo(key.slice(4)) : {};
    const c = cur || { name: seed.clientName || '', company: seed.clientCompany || '', phone: seed.clientPhone || '', email: seed.clientEmail || '', address: seed.clientAddress || '', gstin: seed.clientGstin || '', notes: '' };
    setTop(cur ? 'Edit client' : 'New client', { back: cur ? '#/client/' + encodeURIComponent(cur.id) : '#/clients' });
    const f = (k, l, t, o) => `<div class="fld"><label>${l}</label><div class="inp"><input id="cl_${k}" type="${t || 'text'}" value="${esc(c[k] || '')}" ${o || ''}></div></div>`;
    view(`<div class="form-sec editing">${f('name', 'Client name *', 'text', 'maxlength="150"')}${f('company', 'Company', 'text', 'maxlength="150"')}
        <div class="grid2">${f('phone', 'Phone', 'tel')}${f('email', 'Email', 'email')}</div>
        <div class="fld"><label>Address</label><div class="inp"><textarea id="cl_address" rows="2">${esc(c.address || '')}</textarea></div></div>
        ${f('gstin', 'GSTIN', 'text', 'maxlength="15" autocapitalize="characters"')}
        <div class="fld"><label>Notes</label><div class="inp"><textarea id="cl_notes" rows="3" placeholder="Preferences, references, contract terms">${esc(c.notes || '')}</textarea></div></div></div>
      <button class="btn primary block lg" id="clSave">${ic('check')} Save client</button>
      ${cur ? `<button class="btn danger block" id="clDel" style="margin-top:10px">${ic('trash-2')} Delete client</button><small class="muted center" style="display:block;margin-top:6px">Invoices of this client are kept.</small>` : ''}`);
    $('#clSave').onclick = async () => {
      const g = k => $('#cl_' + k).value.trim();
      const it = { id: cur ? cur.id : '', name: g('name'), company: g('company'), phone: g('phone'), email: g('email'), address: g('address'), gstin: g('gstin'), notes: g('notes') };
      if (!it.name) return toast('Enter the client name', 'err');
      if (!cur && P().clients.some(x => lc(x.name) === lc(it.name))) return toast('A client with this name already exists', 'err');
      try { const r = await I().saveItem('client', it, 'Client saved'); location.hash = '#/client/' + encodeURIComponent(cur ? cur.id : r.id); } catch (e) { toast(e.message, 'err'); }
    };
    if (cur) $('#clDel').onclick = async () => { try { if (await I().delItem('client', cur.id, 'client')) location.hash = '#/clients'; } catch (e) { toast(e.message, 'err'); } };
  }

  function statementPdf(c) {
    if (!window.jspdf) throw new Error('PDF library failed to load. Check your internet.');
    const p = I().prof(), brand = I().brandOf(p), C = I().hexRgb(I().validHex(p.color) ? p.color : '#0F766E');
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const safe = t => String(t == null ? '' : t).replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E\n]/g, '');
    const rs = n => 'Rs. ' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(r2(n));
    const info = clientInfo(c.name);
    doc.setFillColor(...C); doc.rect(0, 0, W, 5, 'F');
    doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.text(safe(brand), 14, 19);
    doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.text(safe([p.phone ? 'Ph: ' + p.phone : '', p.email].filter(Boolean).join('   |   ')), 14, 25);
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text('STATEMENT OF ACCOUNT', W - 14, 19, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(71, 85, 105); doc.text('As on ' + fd(today()), W - 14, 25, { align: 'right' });
    doc.setFillColor(...C.map(x => Math.round(x + (255 - x) * 0.9))); doc.roundedRect(14, 32, W - 28, 24, 3, 3, 'F');
    doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text('CLIENT', 19, 39);
    doc.setTextColor(15, 23, 42); doc.setFontSize(12); doc.text(safe(c.name), 19, 45.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(51, 65, 85); doc.text(safe([info.clientCompany, info.clientPhone, info.clientEmail].filter(Boolean).join('   |   ')), 19, 51);
    const tot = [['Billed', rs(c.billed)], ['Received', rs(c.received)], ['Balance', rs(c.due)]];
    tot.forEach((t, i) => { const x = W - 19 - (2 - i) * 34; doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text(t[0], x, 41, { align: 'right' }); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...(i === 2 ? C : [15, 23, 42])); doc.text(t[1], x, 47, { align: 'right' }); doc.setFont('helvetica', 'normal'); });
    const rows = c.inv.filter(v => v.status !== 'Draft').sort((a, b) => a.date.localeCompare(b.date)).map(v => [fd(v.date), v.number, v.dueDate ? fd(v.dueDate) : '-', rs(v.total), rs(v.paid), v.status === 'Cancelled' ? '-' : rs(I().invDue(v)), v.status === 'Cancelled' ? 'Cancelled' : I().invOver(v) ? 'Overdue' : v.status]);
    doc.autoTable({ startY: 62, head: [['Date', 'Invoice', 'Due', 'Amount', 'Received', 'Balance', 'Status']], body: rows.map(r => r.map(safe)),
      foot: [['', '', 'Total', rs(c.billed), rs(c.received), rs(c.due), '']], headStyles: { fillColor: C }, footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      styles: { fontSize: 8.8, cellPadding: 2.4 }, columnStyles: { 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } }, margin: { left: 14, right: 14 },
      didParseCell: d => { if ((d.section === 'head' || d.section === 'foot') && d.column.index >= 3 && d.column.index <= 5) d.cell.styles.halign = 'right'; if (d.section === 'body' && d.column.index === 6 && d.cell.raw === 'Overdue') d.cell.styles.textColor = [220, 38, 38]; } });
    let y = doc.lastAutoTable.finalY + 8;
    const upi = p.upi || set().UPI_ID;
    if (c.due > 0 && (upi || p.bankName)) {
      doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text('PAYMENT DETAILS', 14, y); y += 5;
      doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      [upi ? 'UPI: ' + upi : '', p.bankName ? 'Bank: ' + p.bankName + (p.accountNo ? '  |  A/c ' + p.accountNo : '') + (p.ifsc ? '  |  IFSC ' + p.ifsc : '') : ''].filter(Boolean).forEach(l => { doc.text(safe(l), 14, y); y += 5; });
    }
    doc.setFillColor(...C); doc.rect(0, H - 9, W, 9, 'F'); doc.setTextColor(255); doc.setFontSize(8); doc.text(safe(brand + '  |  Statement for ' + c.name), 14, H - 3.5);
    return { doc, filename: 'Statement_' + String(c.name).replace(/[^\w]+/g, '_').slice(0, 30) + '_' + today() + '.pdf', text: balanceText(c), phone: info.clientPhone, email: info.clientEmail, fromName: brand, subject: 'Statement of account from ' + brand };
  }
  function balanceText(c) {
    const p = I().prof(), open = c.inv.filter(openInv);
    return `Dear ${c.name},\n\nYour account summary as on ${fd(today())}:\nBilled: ${inr(c.billed)}\nReceived: ${inr(c.received)}\nBalance: ${inr(c.due)}` +
      (open.length ? '\n\nOpen invoices:\n' + open.map(v => `${v.number}  ${inr(I().invDue(v))}${v.dueDate ? '  due ' + fd(v.dueDate) : ''}`).join('\n') : '') +
      ((p.upi || set().UPI_ID) && c.due ? `\n\nPay by UPI: ${p.upi || set().UPI_ID}` : '') + `\n\nThank you,\n${p.name}`;
  }

  /* =====================================================================
   * QUOTATIONS
   * ===================================================================== */
  function viewQuotes() {
    if (!guard('Quotations')) return;
    S.qF = S.qF || 'All';
    const all = P().quotes, open = all.filter(q => q.status === 'Draft' || q.status === 'Sent');
    const won = all.filter(q => q.status === 'Accepted' || q.status === 'Converted'), decided = won.length + all.filter(q => q.status === 'Declined').length;
    setTop('Quotations', { back: '#/work', actions: [['file-plus', 'nav:#/quote-edit/new']] });
    view(`<section class="hero inv-hero"><div class="hero-label">${ic('file-text')} Open quotes</div><div class="hero-amt">${inr(open.reduce((a, q) => a + q.total, 0))}</div>
        <div class="hero-sub">${open.length} open  |  ${decided ? Math.round(won.length / decided * 100) + '% accepted' : 'no decisions yet'}</div></section>
      ${FT.workChips('quotes')}
      <div class="fchips">${['All', 'Draft', 'Sent', 'Accepted', 'Declined', 'Converted'].map(f => `<button class="fchip ${S.qF === f ? 'on' : ''}" data-act="qF" data-v="${f}">${f}</button>`).join('')}</div>
      <div id="qL"></div>
      <div class="fab-row"><button class="btn primary" data-act="nav" data-to="#/quote-edit/new">${ic('file-plus')} New quotation</button></div>`);
    drawQuotes();
  }
  function drawQuotes() {
    const l = P().quotes.filter(q => S.qF === 'All' || q.status === S.qF).sort((a, b) => (b.date + b.number).localeCompare(a.date + a.number));
    $('#qL').innerHTML = l.length ? `<div class="card"><div class="list">${l.map(q => `<button class="li" data-act="nav" data-to="#/quote/${esc(q.id)}">${FT.avatar(q.clientName, 'sm')}
      <div class="li-main"><b>${esc(q.clientName)}</b><small>${esc(q.number)}  |  ${fds(q.date)}${q.validUntil ? '  |  valid till ' + fds(q.validUntil) : ''}</small></div>
      <div class="li-end"><b>${inr(q.total)}</b>${pill(pillQ, q.status === 'Sent' && q.validUntil && q.validUntil < today() ? 'Expired' : q.status)}</div></button>`).join('')}</div></div>`
      : `<div class="card">${emptyState('file-text', 'No quotations', 'Send a price quote first; convert it to an invoice with one tap when the client agrees.')}</div>`;
    icons();
  }

  function viewQuote(id) {
    if (!guard('Quotation')) return;
    const q = P().quotes.find(x => x.id === id);
    if (!q) { setTop('Quotation', { back: '#/quotes' }); view(`<div class="card">${emptyState('file-text', 'Quotation not found', '')}</div>`); return; }
    const its = items(q), conv = q.status === 'Converted' ? P().invoices.find(v => v.quoteId === q.id) : null;
    setTop(q.number, { back: '#/quotes', sub: q.clientName, actions: [['pencil', 'nav:#/quote-edit/' + q.id]] });
    view(`<div class="card inv-sum"><div class="inv-top"><div>${pill(pillQ, q.status)}<h2>${inr(q.total)}</h2><small class="muted">${fd(q.date)}${q.validUntil ? '  ·  valid until ' + fd(q.validUntil) + ' (' + rel(q.validUntil) + ')' : ''}</small></div></div>
        <dl class="kv"><div><dt>Client</dt><dd>${esc(q.clientName)}</dd></div>${q.clientPhone ? `<div><dt>Phone</dt><dd>${esc(q.clientPhone)}</dd></div>` : ''}<div><dt>Tax</dt><dd>${esc(q.taxMode)}  ${inr(q.tax)}</dd></div>${q.projectId && projById(q.projectId) ? `<div><dt>Project</dt><dd>${esc(projById(q.projectId).name)}</dd></div>` : ''}</dl>
        <div class="inv-items">${its.map(i => `<div><span>${esc(i.d)}<small>${nf.format(i.q)} ${esc(i.u || '')} × ${inr(i.r)}</small></span><b>${inr(i.q * i.r)}</b></div>`).join('')}</div></div>
      ${conv ? `<button class="btn outline block" data-act="nav" data-to="#/invoice/${esc(conv.id)}">${ic('receipt-text')} Converted to invoice ${esc(conv.number)}</button>`
        : `<button class="btn primary block lg" data-act="qConvert" data-id="${esc(q.id)}">${ic('arrow-right-left')} Convert to invoice</button>`}
      <div class="btn-grid" style="margin-top:10px">
        <button class="btn outline" data-act="qPdf" data-id="${esc(q.id)}">${ic('share-2')} Share PDF</button>
        <button class="btn wa" data-act="qWa" data-id="${esc(q.id)}">${ic('message-circle')} WhatsApp</button>
        ${q.status !== 'Converted' ? ['Sent', 'Accepted', 'Declined'].filter(s => s !== q.status).map(s => `<button class="btn outline" data-act="qSt" data-id="${esc(q.id)}" data-v="${s}">${ic({ Sent: 'send', Accepted: 'circle-check', Declined: 'circle-x' }[s])} Mark ${s.toLowerCase()}</button>`).join('') : ''}
        <button class="btn outline" data-act="qDup" data-id="${esc(q.id)}">${ic('copy-plus')} Duplicate</button>
        <button class="btn danger" data-act="qDel" data-id="${esc(q.id)}">${ic('trash-2')} Delete</button></div>`);
  }
  const qById = el => P().quotes.find(x => x.id === el.dataset.id);
  const qPdfData = q => Object.assign({}, q, { docType: 'quote' });

  /* =====================================================================
   * RECURRING INVOICES
   * ===================================================================== */
  const FREQ = ['Weekly', 'Monthly', 'Quarterly', 'Yearly'];
  const stepDate = (d, f) => (f === 'Weekly' ? addDays(d, 7) : addMonths(d, f === 'Quarterly' ? 3 : f === 'Yearly' ? 12 : 1));
  function recTotal(r) { try { return (typeof r.template === 'object' ? r.template : JSON.parse(r.template)).total || 0; } catch (e) { return 0; } }

  function viewRecurring() {
    if (!guard('Recurring invoices')) return;
    runRecurringOnce();
    const l = P().recurring.slice().sort((a, b) => (b.active - a.active) || a.nextDate.localeCompare(b.nextDate));
    const monthly = l.filter(r => r.active).reduce((a, r) => a + recTotal(r) * ({ Weekly: 52 / 12, Monthly: 1, Quarterly: 1 / 3, Yearly: 1 / 12 }[r.frequency] || 1), 0);
    setTop('Recurring invoices', { back: '#/work' });
    view(`<section class="hero inv-hero"><div class="hero-label">${ic('repeat')} Regular billing</div><div class="hero-amt">${inr(Math.round(monthly))}<small> / month</small></div>
        <div class="hero-sub">${l.filter(r => r.active).length} active  |  invoices are created automatically on their date</div></section>
      ${FT.workChips('recurring')}
      ${l.length ? `<div class="card"><div class="list">${l.map(r => `<button class="li" data-act="recOpen" data-id="${esc(r.id)}"><span class="pi-ic ${r.active ? 'c-green' : 'c-muted'}">${ic(r.active ? 'repeat' : 'pause')}</span>
        <div class="li-main"><b>${esc(r.title)}</b><small>${esc(r.clientName)}  |  ${({ Weekly: 'every week', Monthly: 'every month', Quarterly: 'every 3 months', Yearly: 'every year' })[r.frequency] || esc(r.frequency)}${r.autoEmail ? '  |  auto email' : ''}</small>
        <small>${r.active ? 'Next: ' + fd(r.nextDate) + ' (' + rel(r.nextDate) + ')' : 'Paused'}${r.count ? '  |  ' + r.count + ' made, last ' + esc(r.lastNumber) : ''}</small></div>
        <div class="li-end"><b>${inr(recTotal(r))}</b></div></button>`).join('')}</div></div>`
        : `<div class="card">${emptyState('repeat', 'No recurring invoices', 'Open any invoice and tap "Make recurring" for monthly retainer clients.')}</div>`}
      <div class="alert info">${ic('info')}<div>New invoices are made every morning at 8 AM (and when you open this page). With auto email on, the client gets the invoice by email from your Google account.</div></div>`);
  }

  function recForm(r, fromInv) {
    const isNew = !r.id;
    const hasEmail = (() => { try { return !!JSON.parse(r.template || '{}').clientEmail; } catch (e) { return false; } })() || (fromInv && fromInv.clientEmail);
    sheet(`<h3>${isNew ? 'Make recurring' : 'Recurring invoice'}</h3><p class="sub">${esc(r.clientName || (fromInv && fromInv.clientName) || '')}  |  ${inr(r.template ? recTotal(r) : fromInv.total)} each time</p>
      <div class="fld"><label>Name</label><div class="inp"><input id="rcT" value="${esc(r.title || '')}" maxlength="150" placeholder="e.g. Website maintenance"></div></div>
      <label class="fl">Repeat every</label><div class="seg wrap" id="rcF">${FREQ.map(f => `<button type="button" data-v="${f}" class="${f === (r.frequency || 'Monthly') ? 'on' : ''}">${{ Weekly: 'Week', Monthly: 'Month', Quarterly: '3 months', Yearly: 'Year' }[f]}</button>`).join('')}</div>
      <div class="grid2"><div class="fld"><label>Next invoice on</label><div class="inp"><input id="rcN" type="date" value="${esc(r.nextDate)}"></div></div>
        <div class="fld"><label>Stop after (optional)</label><div class="inp"><input id="rcE" type="date" value="${esc(r.endDate || '')}"></div></div></div>
      <div class="fld"><label>Payment due in (days)</label><div class="inp"><input id="rcD" type="number" inputmode="numeric" min="0" max="120" value="${esc(r.dueDays == null ? 7 : r.dueDays)}"></div></div>
      <div class="switch-row"><div><b>Email the invoice automatically</b><small>${hasEmail ? 'Sent to the client from your Google account' : 'Add the client email on the invoice to use this'}</small></div><label class="switch"><input type="checkbox" id="rcM" ${r.autoEmail ? 'checked' : ''} ${hasEmail ? '' : 'disabled'}><span></span></label></div>
      ${isNew ? '' : `<div class="switch-row"><div><b>Active</b><small>Pause to stop new invoices for now</small></div><label class="switch"><input type="checkbox" id="rcA" ${r.active ? 'checked' : ''}><span></span></label></div>`}
      <button class="btn primary block lg" id="rcSave">${ic('check')} Save</button>
      ${isNew ? '' : `<div class="btn-grid" style="margin-top:10px"><button class="btn outline" id="rcItems">${ic('list')} Edit items & client</button><button class="btn outline" id="rcNow">${ic('zap')} Create one now</button>
        <button class="btn danger" id="rcDel">${ic('trash-2')} Delete</button></div>`}`, body => {
      let freq = r.frequency || 'Monthly';
      $('#rcF', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; freq = b.dataset.v; $$('#rcF button', body).forEach(x => x.classList.toggle('on', x === b)); if (isNew && fromInv) $('#rcN', body).value = stepDate(fromInv.date, freq); };
      const item = () => Object.assign({}, r, { title: $('#rcT', body).value.trim() || 'Recurring invoice', frequency: freq, nextDate: $('#rcN', body).value, endDate: $('#rcE', body).value,
        dueDays: Math.max(0, Math.round(+$('#rcD', body).value || 0)), autoEmail: $('#rcM', body).checked, active: $('#rcA', body) ? $('#rcA', body).checked : true });
      $('#rcSave', body).onclick = async () => {
        const it = item(); if (!it.nextDate) return toast('Choose the next invoice date', 'err');
        try { await I().saveItem('recurring', it, isNew ? 'Recurring invoice set up' : 'Saved'); closeSheet(); if (isNew) location.hash = '#/recurring'; else FT.router(); runRecurringOnce(); } catch (e) { toast(e.message, 'err'); }
      };
      if (isNew) return;
      $('#rcItems', body).onclick = () => { closeSheet(); location.hash = '#/recurring-edit/' + r.id; };
      $('#rcNow', body).onclick = async () => {
        if (!await confirmBox('Create the next invoice now?', 'It is dated today and the next one moves forward by one period.', { ok: 'Create now' })) return;
        try { await I().saveItem('recurring', Object.assign(item(), { nextDate: today(), active: true })); const x = await api('runRecurring', {}); const n = (x.result.created || []); toast(n.length ? 'Created ' + n.join(', ') : 'Nothing created'); FT.router(); } catch (e) { toast(e.message, 'err'); }
      };
      $('#rcDel', body).onclick = async () => { closeSheet(); try { if (await I().delItem('recurring', r.id, 'recurring invoice')) FT.router(); } catch (e) { toast(e.message, 'err'); } };
    });
  }

  /* =====================================================================
   * PROJECTS
   * ===================================================================== */
  function projStats(p) {
    const inv = P().invoices.filter(v => v.projectId === p.id && v.status !== 'Cancelled' && v.status !== 'Draft');
    const tl = P().timelog.filter(t => t.projectId === p.id);
    const ms = msOf(p);
    return { inv, tl, ms, billed: inv.reduce((a, v) => a + v.total, 0), received: inv.reduce((a, v) => a + v.paid, 0), minutes: tl.reduce((a, t) => a + t.minutes, 0),
      ubMin: tl.filter(t => t.billable && !t.invoiceId).reduce((a, t) => a + t.minutes, 0), ubAmt: tl.filter(t => t.billable && !t.invoiceId).reduce((a, t) => a + hrs(t.minutes) * rateOf(t), 0),
      done: ms.filter(m => m.done).length };
  }

  function viewProjects() {
    if (!guard('Projects')) return;
    S.pjF = S.pjF || 'Open';
    const all = P().projects;
    setTop('Projects', { back: '#/work', actions: [['plus', 'nav:#/project-edit/new']] });
    const list = all.filter(p => S.pjF === 'All' || (S.pjF === 'Open' ? p.status === 'Active' || p.status === 'Planned' || p.status === 'On hold' : p.status === S.pjF))
      .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'));
    view(`${FT.workChips('projects')}
      <div class="fchips">${['Open', 'Active', 'On hold', 'Completed', 'All'].map(f => `<button class="fchip ${S.pjF === f ? 'on' : ''}" data-act="pjF" data-v="${f}">${f}</button>`).join('')}</div>
      ${list.length ? list.map(p => {
        const st = projStats(p), pct = st.ms.length ? Math.round(st.done / st.ms.length * 100) : p.status === 'Completed' ? 100 : 0, late = p.deadline && p.deadline < today() && p.status !== 'Completed';
        return `<button class="card pj-card" data-act="nav" data-to="#/project/${esc(p.id)}" style="--pc:${esc(p.color || 'var(--primary)')}"><div class="pj-top"><b>${esc(p.name)}</b>${pill(pillP, p.status)}</div>
          <small class="muted">${esc(p.clientName || 'No client')}${p.deadline ? '  |  <span style="color:' + (late ? 'var(--red)' : 'inherit') + '">due ' + fd(p.deadline) + ' (' + rel(p.deadline) + ')</span>' : ''}</small>
          <div class="progress ${late ? 'red' : pct === 100 ? 'green' : ''}"><span style="width:${pct}%"></span></div>
          <div class="pj-meta"><span>${st.ms.length ? st.done + '/' + st.ms.length + ' milestones' : 'No milestones'}</span><span>${hm(st.minutes)}</span><span>billed ${inr(st.billed)}${p.budget ? ' of ' + inr(p.budget) : ''}</span></div></button>`;
      }).join('') : `<div class="card">${emptyState('kanban', 'No projects', 'Track milestones, deadlines, hours and payments for each client job.')}</div>`}
      <div class="fab-row"><button class="btn primary" data-act="nav" data-to="#/project-edit/new">${ic('plus')} New project</button></div>`);
  }

  function viewProject(id) {
    if (!guard('Project')) return;
    const p = projById(id);
    if (!p) { setTop('Project', { back: '#/projects' }); view(`<div class="card">${emptyState('kanban', 'Project not found', '')}</div>`); return; }
    const st = projStats(p), t = today();
    const payState = !st.billed ? 'Not billed yet' : st.received >= st.billed - 0.5 ? 'Fully paid' : st.received ? 'Partly paid' : 'Awaiting payment';
    setTop(p.name, { back: '#/projects', sub: p.clientName || '', actions: [['pencil', 'nav:#/project-edit/' + p.id]] });
    view(`<div class="card pj-head" style="--pc:${esc(p.color || 'var(--primary)')}"><div class="pj-top">${pill(pillP, p.status)}<span class="muted small">${p.billing === 'Hourly' ? 'Hourly ' + inr(p.hourlyRate) + '/h' : 'Fixed price'}</span></div>
        <div class="pj-dl">${p.deadline ? `${ic('flag')} Deadline <b>${fd(p.deadline)}</b> <span class="${p.deadline < t && p.status !== 'Completed' ? 'red' : ''}">${rel(p.deadline)}</span>` : 'No deadline set'}</div>
        <div class="split three" style="margin-top:12px"><div><label>${p.budget ? 'Budget' : 'Billed'}</label><b>${inr(p.budget || st.billed)}</b></div><div><label>Received</label><b style="color:var(--green)">${inr(st.received)}</b></div><div><label>Payment</label><b style="font-size:13px">${payState}</b></div></div></div>
      <div class="card"><div class="card-h">Milestones <span class="count">${st.done}/${st.ms.length}</span></div>
        ${st.ms.length ? st.ms.map((m, i) => `<div class="ms-row ${m.done ? 'done' : ''}"><label class="check" style="margin:0"><input type="checkbox" data-act="msTick" data-id="${esc(p.id)}" data-i="${i}" ${m.done ? 'checked' : ''}></label>
          <div class="li-main"><b>${esc(m.t)}</b><small>${[m.due ? 'Due ' + fd(m.due) + (m.done ? '' : ' (' + rel(m.due) + ')') : '', m.amt ? inr(m.amt) : '', m.inv ? 'invoiced ' + esc(m.inv) : ''].filter(Boolean).join('  |  ')}</small></div>
          ${m.amt && !m.inv ? `<button class="mini wide" data-act="msInv" data-id="${esc(p.id)}" data-i="${i}">${ic('receipt-text')} Invoice</button>` : ''}</div>`).join('') : '<div class="small muted">Add milestones in Edit to track progress and bill in parts.</div>'}</div>
      <div class="card"><div class="card-h">Time <span class="count">${hm(st.minutes)}</span></div>
        ${st.ubMin ? `<div class="alert info" style="margin:0 0 10px">${ic('timer')}<div><b>${hm(st.ubMin)} unbilled</b> (about ${inr(st.ubAmt)})</div></div>` : ''}
        <div class="btn-grid"><button class="btn outline" data-act="tmStartFor" data-id="${esc(p.id)}">${ic('play')} Start timer</button><button class="btn outline" data-act="tmAdd" data-pj="${esc(p.id)}">${ic('plus')} Add time</button>
          ${st.ubMin ? `<button class="btn primary" data-act="tmBill" data-id="${esc(p.id)}">${ic('receipt-text')} Bill unbilled time</button>` : ''}</div>
        ${st.tl.length ? `<div class="list" style="margin-top:8px">${st.tl.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8).map(timeRow).join('')}</div>` : ''}</div>
      <div class="card"><div class="card-h">Invoices <span class="count">${st.inv.length}</span></div>
        ${st.inv.length ? `<div class="list">${st.inv.map(v => `<button class="li" data-act="nav" data-to="#/invoice/${esc(v.id)}"><div class="li-main"><b>${esc(v.number)}</b><small>${fds(v.date)}</small></div><div class="li-end"><b>${inr(v.total)}</b>${I().invPill(v)}</div></button>`).join('')}</div>` : '<div class="small muted">No invoices linked yet.</div>'}
        <button class="btn sm outline" style="margin-top:10px" data-act="pjNewInv" data-id="${esc(p.id)}">${ic('file-plus')} New invoice for this project</button></div>
      ${p.notes ? `<div class="card"><div class="card-h">Notes</div><div style="white-space:pre-wrap">${esc(p.notes)}</div></div>` : ''}
      <div class="btn-grid">${p.status !== 'Completed' ? `<button class="btn outline" data-act="pjSt" data-id="${esc(p.id)}" data-v="Completed">${ic('circle-check')} Mark completed</button>` : `<button class="btn outline" data-act="pjSt" data-id="${esc(p.id)}" data-v="Active">${ic('rotate-ccw')} Reopen</button>`}
        <button class="btn danger" data-act="pjDel" data-id="${esc(p.id)}">${ic('trash-2')} Delete</button></div>`);
  }

  const PCOLORS = ['#0F766E', '#2563EB', '#7C3AED', '#DB2777', '#EA580C', '#CA8A04', '#16A34A', '#475569'];
  function viewProjectEdit(id) {
    if (!guard('Project')) return;
    const cur = id === 'new' ? null : projById(id);
    const p = Object.assign({ name: '', clientName: S.pjClient || '', status: 'Active', startDate: today(), deadline: '', billing: 'Fixed', budget: '', hourlyRate: '', notes: '', color: PCOLORS[P().projects.length % PCOLORS.length] }, cur || {});
    S.pjClient = '';
    let ms = cur ? msOf(cur) : [], status = p.status, billing = p.billing, color = p.color;
    setTop(cur ? 'Edit project' : 'New project', { back: cur ? '#/project/' + cur.id : '#/projects' });
    view(`<div class="form-sec editing"><div class="fld"><label>Project name *</label><div class="inp"><input id="pjN" value="${esc(p.name)}" maxlength="150" placeholder="e.g. Company website"></div></div>
        <div class="fld"><label>Client</label><div class="inp"><input id="pjC" list="pjCl" value="${esc(p.clientName)}"></div><datalist id="pjCl">${clientList().map(c => `<option value="${esc(c.name)}">`).join('')}</datalist></div>
        <label class="fl">Status</label><div class="seg wrap" id="pjS">${['Planned', 'Active', 'On hold', 'Completed', 'Cancelled'].map(s => `<button type="button" data-v="${s}" class="${s === status ? 'on' : ''}">${s}</button>`).join('')}</div>
        <div class="grid2"><div class="fld"><label>Start</label><div class="inp"><input id="pjSd" type="date" value="${esc(p.startDate)}"></div></div><div class="fld"><label>Deadline</label><div class="inp"><input id="pjDl" type="date" value="${esc(p.deadline)}"></div></div></div>
        <label class="fl">Billing</label><div class="seg" id="pjB"><button type="button" data-v="Fixed" class="${billing === 'Fixed' ? 'on' : ''}">Fixed price</button><button type="button" data-v="Hourly" class="${billing === 'Hourly' ? 'on' : ''}">Hourly</button></div>
        <div class="grid2"><div class="fld"><label>Budget / price</label><div class="inp has-pre"><span class="pre">₹</span><input id="pjBu" type="number" inputmode="decimal" value="${esc(p.budget || '')}"></div></div>
          <div class="fld"><label>Hourly rate</label><div class="inp has-pre"><span class="pre">₹</span><input id="pjR" type="number" inputmode="decimal" value="${esc(p.hourlyRate || '')}"></div></div></div>
        <label class="fl">Colour</label><div class="color-row" id="pjCo">${PCOLORS.map(c => `<button type="button" class="sw ${c === color ? 'on' : ''}" style="background:${c}" data-v="${c}"></button>`).join('')}</div></div>
      <div class="form-sec"><div class="sec-t">${ic('flag')} Milestones</div><div id="msL"></div><button class="btn sm outline" id="msAdd">${ic('plus')} Add milestone</button></div>
      <div class="form-sec"><div class="fld"><label>Notes</label><div class="inp"><textarea id="pjNo" rows="3">${esc(p.notes || '')}</textarea></div></div></div>
      <button class="btn primary block lg" id="pjSave">${ic('check')} Save project</button>`);
    const drawMs = () => {
      $('#msL').innerHTML = ms.map((m, i) => `<div class="ms-edit" data-i="${i}"><div class="fld"><div class="inp"><input data-k="t" value="${esc(m.t)}" placeholder="Milestone ${i + 1}, e.g. Design approved"></div></div>
        <div class="grid2"><div class="fld"><label>Due</label><div class="inp"><input data-k="due" type="date" value="${esc(m.due || '')}"></div></div><div class="fld"><label>Amount to bill</label><div class="inp has-pre"><span class="pre">₹</span><input data-k="amt" type="number" inputmode="decimal" value="${esc(m.amt || '')}"></div></div></div>
        <button class="mini wide danger" data-rm="${i}">${ic('x')} Remove</button></div>`).join(''); icons();
    };
    $('#msL').oninput = e => { const r = e.target.closest('.ms-edit'); if (r) ms[+r.dataset.i][e.target.dataset.k] = e.target.dataset.k === 'amt' ? +e.target.value || 0 : e.target.value; };
    $('#msL').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { ms.splice(+b.dataset.rm, 1); drawMs(); } };
    $('#msAdd').onclick = () => { ms.push({ t: '', due: '', amt: 0, done: false, inv: '' }); drawMs(); };
    const seg = (sel, fn) => { $(sel).onclick = e => { const b = e.target.closest('button'); if (!b) return; $$(sel + ' button').forEach(x => x.classList.toggle('on', x === b)); fn(b.dataset.v); }; };
    seg('#pjS', v => { status = v; }); seg('#pjB', v => { billing = v; }); seg('#pjCo', v => { color = v; });
    $('#pjSave').onclick = async () => {
      const it = { id: cur ? cur.id : '', name: $('#pjN').value.trim(), clientName: $('#pjC').value.trim(), status, startDate: $('#pjSd').value, deadline: $('#pjDl').value, billing,
        budget: +$('#pjBu').value || 0, hourlyRate: +$('#pjR').value || 0, milestones: ms.filter(m => String(m.t || '').trim()), notes: $('#pjNo').value.trim(), color };
      if (!it.name) return toast('Enter the project name', 'err');
      try { const r = await I().saveItem('project', it, 'Project saved'); location.hash = '#/project/' + (cur ? cur.id : r.id); } catch (e) { toast(e.message, 'err'); }
    };
    drawMs();
  }

  /* =====================================================================
   * TIME TRACKER
   * ===================================================================== */
  function timeRow(t) {
    const pj = projById(t.projectId);
    return `<button class="li" data-act="tmEdit" data-id="${esc(t.id)}"><span class="pi-ic ${t.invoiceId ? 'c-green' : t.billable ? 'c-teal' : 'c-muted'}">${ic(t.invoiceId ? 'badge-check' : 'timer')}</span>
      <div class="li-main"><b>${esc(t.description || 'Work')}</b><small>${fds(t.date)}  |  ${esc(pj ? pj.name : 'No project')}${t.invoiceId ? '  |  billed' : t.billable ? '' : '  |  not billable'}</small></div>
      <div class="li-end"><b>${hm(t.minutes)}</b><small>${rateOf(t) ? inr(hrs(t.minutes) * rateOf(t)) : ''}</small></div></button>`;
  }

  function viewTime() {
    if (!guard('Time tracker')) return;
    const tm = LS.get('timer', null), all = P().timelog.slice().sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    const wk = addDays(today(), -((new Date().getDay() + 6) % 7));
    const week = all.filter(t => t.date >= wk).reduce((a, t) => a + t.minutes, 0);
    const ub = unbilled(), ubMin = ub.reduce((a, t) => a + t.minutes, 0), ubAmt = ub.reduce((a, t) => a + hrs(t.minutes) * rateOf(t), 0);
    const projs = P().projects.filter(p => p.status !== 'Completed' && p.status !== 'Cancelled');
    setTop('Time tracker', { back: '#/work' });
    const groups = {}; all.slice(0, 200).forEach(t => { (groups[t.date] = groups[t.date] || []).push(t); });
    view(`${FT.workChips('time')}
      <section class="card timer-card ${tm ? 'on' : ''}">
        ${tm ? `<div class="tm-big" data-start="${tm.start}">0:00:00</div><b>${esc((projById(tm.projectId) || {}).name || 'No project')}</b><small class="muted">${esc(tm.desc || '')}  |  started ${new Date(tm.start).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</small>
          <div class="btn-grid" style="margin-top:12px"><button class="btn danger" data-act="tmStop">${ic('square')} Stop & save</button><button class="btn outline" data-act="tmDiscard">${ic('x')} Discard</button></div>`
        : `<div class="fld"><label>Project</label><div class="inp"><select id="tmP"><option value="">No project</option>${projs.map(p => `<option value="${esc(p.id)}" ${p.id === LS.get('tmLastP', '') ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div></div>
          <div class="fld"><label>What are you working on?</label><div class="inp"><input id="tmD" maxlength="300" placeholder="e.g. Home page design"></div></div>
          <button class="btn primary block lg" data-act="tmStart">${ic('play')} Start timer</button>`}
      </section>
      <div class="card split three"><div><label>This week</label><b>${hm(week)}</b></div><div><label>Unbilled</label><b>${hm(ubMin)}</b></div><div><label>Unbilled value</label><b style="color:var(--teal)">${inr(ubAmt)}</b></div></div>
      <div class="btn-grid"><button class="btn outline" data-act="tmAdd">${ic('plus')} Add time manually</button>${ubMin ? `<button class="btn primary" data-act="tmBill">${ic('receipt-text')} Bill unbilled time</button>` : ''}</div>
      ${Object.keys(groups).length ? Object.keys(groups).map(d => `<div class="sec-title tx-day"><span>${fd(d)}</span><span>${hm(groups[d].reduce((a, t) => a + t.minutes, 0))}</span></div><div class="card"><div class="list">${groups[d].map(timeRow).join('')}</div></div>`).join('')
        : `<div class="card">${emptyState('timer', 'No time logged', 'Start the timer when you begin work, or add hours manually.')}</div>`}`);
    liveTimers();
  }

  function timeForm(t) {
    const isNew = !t.id, projs = P().projects;
    sheet(`<h3>${isNew ? 'Add time' : 'Edit time'}</h3>
      <div class="fld"><label>Project</label><div class="inp"><select id="tfP"><option value="">No project</option>${projs.map(p => `<option value="${esc(p.id)}" ${p.id === t.projectId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div></div>
      <div class="grid3"><div class="fld"><label>Date</label><div class="inp"><input id="tfD" type="date" value="${esc(t.date || today())}"></div></div>
        <div class="fld"><label>Hours</label><div class="inp"><input id="tfH" type="number" inputmode="numeric" min="0" max="24" value="${Math.floor((t.minutes || 0) / 60) || ''}" placeholder="0"></div></div>
        <div class="fld"><label>Minutes</label><div class="inp"><input id="tfM" type="number" inputmode="numeric" min="0" max="59" value="${(t.minutes || 0) % 60 || ''}" placeholder="0"></div></div></div>
      <div class="fld"><label>Work done</label><div class="inp"><input id="tfW" maxlength="300" value="${esc(t.description || '')}"></div></div>
      <div class="grid2"><div class="fld"><label>Rate / hour</label><div class="inp has-pre"><span class="pre">₹</span><input id="tfR" type="number" inputmode="decimal" value="${esc(t.rate || '')}" placeholder="Project rate"></div></div>
        <div class="fld"><label>&nbsp;</label><label class="check" style="margin-top:10px"><input type="checkbox" id="tfB" ${t.billable !== false ? 'checked' : ''}> Billable</label></div></div>
      ${t.invoiceId ? `<div class="alert info">${ic('badge-check')}<div>Already billed on an invoice.</div></div>` : ''}
      <button class="btn primary block lg" id="tfSave">${ic('check')} Save</button>
      ${isNew ? '' : `<button class="btn danger block" id="tfDel" style="margin-top:10px">${ic('trash-2')} Delete</button>`}`, body => {
      $('#tfSave', body).onclick = async () => {
        const minutes = Math.round((+$('#tfH', body).value || 0) * 60 + (+$('#tfM', body).value || 0));
        if (minutes <= 0) return toast('Enter the time spent', 'err');
        const it = Object.assign({}, t, { projectId: $('#tfP', body).value, date: $('#tfD', body).value, minutes, description: $('#tfW', body).value.trim(), rate: +$('#tfR', body).value || 0, billable: $('#tfB', body).checked });
        try { await I().saveItem('time', it, 'Time saved'); if (t.fromTimer) LS.del('timer'); LS.set('tmLastP', it.projectId); closeSheet(); FT.router(); } catch (e) { toast(e.message, 'err'); }
      };
      const del = $('#tfDel', body); if (del) del.onclick = async () => { closeSheet(); try { if (await I().delItem('time', t.id, 'time entry')) FT.router(); } catch (e) { toast(e.message, 'err'); } };
    });
  }

  // Builds a new invoice from unbilled time (one line per entry) and marks the entries billed on save.
  function billTime(pid) {
    let list = unbilled(pid);
    if (!pid) {
      const byP = {}; list.forEach(t => { (byP[t.projectId || ''] = byP[t.projectId || ''] || []).push(t); });
      const keys = Object.keys(byP);
      if (keys.length > 1) {
        sheet(`<h3>Bill which project?</h3><p class="sub">One invoice per client</p><div class="list">${keys.map(k => { const pj = projById(k), m = byP[k].reduce((a, t) => a + t.minutes, 0); return `<button class="li" data-bp="${esc(k)}"><div class="li-main"><b>${esc(pj ? pj.name : 'No project')}</b><small>${esc(pj && pj.clientName || '')}</small></div><div class="li-end"><b>${hm(m)}</b></div></button>`; }).join('')}</div>`,
          body => $$('[data-bp]', body).forEach(b => b.onclick = () => { closeSheet(); billList(byP[b.dataset.bp], b.dataset.bp); }));
        return;
      }
    }
    billList(list, pid || (list[0] && list[0].projectId) || '');
  }
  function billList(list, pid) {
    if (!list.length) return toast('No unbilled time', 'err');
    const pj = projById(pid);
    S.invCopy = Object.assign(clientInfo(pj ? pj.clientName : ''), { projectId: pid || '', items: list.sort((a, b) => a.date.localeCompare(b.date)).map(t => ({ d: (t.description || 'Work') + ' (' + fd(t.date) + ')', h: '', q: hrs(t.minutes), u: 'hrs', r: rateOf(t), t: 0 })) });
    S.invBillTime = list.map(t => t.id);
    location.hash = '#/invoice-edit/new';
  }

  /* ---------------- actions ---------------- */
  FT.act({
    qF: el => { S.qF = el.dataset.v; $$('.fchips .fchip').forEach(b => b.classList.toggle('on', b === el)); drawQuotes(); },
    qPdf: el => { const q = qById(el); if (q) try { shareSheet(I().invoicePdf(qPdfData(q))); } catch (e) { toast(e.message, 'err'); } },
    qWa: el => { const q = qById(el); if (q) window.open(waLink(q.clientPhone, I().quoteText(q)), '_blank'); },
    qSt: async el => { const q = qById(el); if (!q) return; try { await I().saveItem('quote', Object.assign({}, q, { items: items(q), status: el.dataset.v }), 'Marked ' + el.dataset.v.toLowerCase()); FT.router(); } catch (e) { toast(e.message, 'err'); } },
    qDup: el => { const q = qById(el); if (!q) return; S.invCopy = Object.assign({}, q, { quoteId: '' }); location.hash = '#/quote-edit/new'; },
    qDel: async el => { try { if (await I().delItem('quote', el.dataset.id, 'quotation')) location.hash = '#/quotes'; } catch (e) { toast(e.message, 'err'); } },
    qConvert: el => { const q = qById(el); if (!q) return; S.invCopy = Object.assign({}, q, { quoteId: q.id, docType: 'invoice', terms: q.terms || I().prof().terms }); location.hash = '#/invoice-edit/new'; },
    clNewInv: (el, e) => { if (e) e.preventDefault(); S.invCopy = Object.assign(clientInfo(el.dataset.k), { items: [] }); location.hash = '#/invoice-edit/new'; },
    clNewQuote: (el, e) => { if (e) e.preventDefault(); S.invCopy = Object.assign(clientInfo(el.dataset.k), { items: [] }); location.hash = '#/quote-edit/new'; },
    clStmt: el => { const c = findClient(el.dataset.k); if (c) try { shareSheet(statementPdf(c)); } catch (e) { toast(e.message, 'err'); } },
    clWa: el => { const c = findClient(el.dataset.k); if (c) window.open(waLink(clientInfo(c.name).clientPhone || '', balanceText(c)), '_blank'); },
    recFromInv: el => {
      const v = P().invoices.find(x => x.id === el.dataset.id); if (!v) return;
      const tpl = Object.assign({}, v, { items: items(v) }); ['id', 'number', 'date', 'dueDate', 'status', 'paid', 'paidDate', 'createdAt', 'updatedAt', 'quoteId', 'recurringId'].forEach(k => delete tpl[k]);
      recForm({ title: (items(v)[0] || {}).d || 'Recurring invoice', clientName: v.clientName, frequency: 'Monthly', nextDate: stepDate(v.date, 'Monthly'), dueDays: v.dueDate ? Math.max(0, diffDays(v.date, v.dueDate)) : 7, autoEmail: false, active: true, template: JSON.stringify(tpl) }, v);
    },
    recOpen: el => { const r = P().recurring.find(x => x.id === el.dataset.id); if (r) recForm(r); },
    pjF: el => { S.pjF = el.dataset.v; viewProjects(); icons(); },
    pjSt: async el => { const p = projById(el.dataset.id); if (!p) return; try { await I().saveItem('project', Object.assign({}, p, { milestones: msOf(p), status: el.dataset.v }), 'Project ' + (el.dataset.v === 'Completed' ? 'completed' : 'reopened')); FT.router(); } catch (e) { toast(e.message, 'err'); } },
    pjDel: async el => { try { if (await I().delItem('project', el.dataset.id, 'project')) location.hash = '#/projects'; } catch (e) { toast(e.message, 'err'); } },
    pjNewInv: el => { const p = projById(el.dataset.id); if (!p) return; S.invCopy = Object.assign(clientInfo(p.clientName), { projectId: p.id, items: p.billing === 'Fixed' && p.budget && !projStats(p).billed ? [{ d: p.name, h: '', q: 1, u: '', r: p.budget, t: 0 }] : [] }); location.hash = '#/invoice-edit/new'; },
    msTick: async el => { const p = projById(el.dataset.id); if (!p) return; const ms = msOf(p); ms[+el.dataset.i].done = el.checked; try { await I().saveItem('project', Object.assign({}, p, { milestones: ms }), el.checked ? 'Milestone done' : ''); FT.router(); } catch (e) { el.checked = !el.checked; toast(e.message, 'err'); } },
    msInv: el => {
      const p = projById(el.dataset.id); if (!p) return; const i = +el.dataset.i, m = msOf(p)[i];
      S.invCopy = Object.assign(clientInfo(p.clientName), { projectId: p.id, items: [{ d: p.name + ' - ' + m.t, h: '', q: 1, u: '', r: m.amt, t: 0 }] });
      S.invAfterSave = async r => { const fresh = projById(p.id), ms = msOf(fresh); if (ms[i]) { ms[i].inv = r.number || 'yes'; await I().saveItem('project', Object.assign({}, fresh, { milestones: ms })); } };
      location.hash = '#/invoice-edit/new';
    },
    tmStart: () => { const pid = $('#tmP').value; LS.set('timer', { start: Date.now(), projectId: pid, desc: $('#tmD').value.trim() }); LS.set('tmLastP', pid); toast('Timer started'); viewTime(); icons(); },
    tmStartFor: el => { if (LS.get('timer', null)) return toast('A timer is already running', 'err'); LS.set('timer', { start: Date.now(), projectId: el.dataset.id, desc: '' }); toast('Timer started'); location.hash = '#/time'; },
    tmStop: () => { const tm = LS.get('timer', null); if (!tm) return; const minutes = Math.max(1, Math.round((Date.now() - tm.start) / 60000)); timeForm({ projectId: tm.projectId, date: today(), minutes, description: tm.desc, billable: true, fromTimer: true }); },
    tmDiscard: async () => { if (await confirmBox('Discard this timer?', 'The time will not be saved.', { danger: true, ok: 'Discard' })) { LS.del('timer'); viewTime(); icons(); } },
    tmAdd: el => timeForm({ projectId: (el && el.dataset.pj) || LS.get('tmLastP', ''), date: today(), billable: true }),
    tmEdit: el => { const t = P().timelog.find(x => x.id === el.dataset.id); if (t) timeForm(t); },
    tmBill: el => billTime(el && el.dataset.id)
  });

  FT.route(/^#\/work$/, viewWork);
  FT.route(/^#\/clients$/, viewClients);
  FT.route(/^#\/client\/(.+)$/, viewClient);
  FT.route(/^#\/client-edit\/(.+)$/, viewClientEdit);
  FT.route(/^#\/quotes$/, viewQuotes);
  FT.route(/^#\/quote\/(.+)$/, viewQuote);
  FT.route(/^#\/quote-edit\/(.+)$/, id => I().viewInvoiceEdit(id, 'quote'));
  FT.route(/^#\/recurring$/, viewRecurring);
  FT.route(/^#\/recurring-edit\/(.+)$/, id => I().viewInvoiceEdit(id, 'recurring'));
  FT.route(/^#\/projects$/, viewProjects);
  FT.route(/^#\/project\/(.+)$/, viewProject);
  FT.route(/^#\/project-edit\/(.+)$/, viewProjectEdit);
  FT.route(/^#\/time$/, viewTime);
  FT.nav({ work: 'more', clients: 'more', client: 'more', 'client-edit': 'more', quotes: 'more', quote: 'more', 'quote-edit': 'more', recurring: 'more', 'recurring-edit': 'more', projects: 'more', project: 'more', 'project-edit': 'more', time: 'more' });
  window.addEventListener('hashchange', () => { if (/^#\/(invoices|work|recurring)$/.test(location.hash)) runRecurringOnce(); if (!/^#\/(time|work)$/.test(location.hash)) clearInterval(tick); });
});
