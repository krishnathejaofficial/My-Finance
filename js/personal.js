/* =====================================================================
 * FinTrack personal space: Notes, Calendar, My Money, Invoices.
 * Notes / money / invoices / events are admin only and are stored in
 * separate sheets that staff never receive.
 * ===================================================================== */
(window.FT_EXT = window.FT_EXT || []).push(function (FT) {
  'use strict';
  const { S, LS, $, $$, esc, ic, icons, inr, r2, nf, compact, pad, ymd, pd, today, addDays, addMonths, MON, DAYS, fd, fds, fdt, rel,
    set, api, toast, sheet, closeSheet, confirmBox, setTop, view, emptyState, isAdmin, waLink, smsLink, copyText, downloadBlob,
    shareSheet, schedule, upiUrl } = FT;

  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const EMPTY_PRIV = { notes: [], events: [], money: [], invoices: [], quotes: [], clients: [], projects: [], timelog: [], recurring: [], cards: [], places: [], myCard: null, myPhoto: '', pfConfig: null, invProfile: {}, invLogo: '' };
  const P = () => (S.priv ? Object.assign({}, EMPTY_PRIV, S.priv) : EMPTY_PRIV);
  const here = h => location.hash === h || location.hash.indexOf(h + '/') === 0;
  const uid = () => Math.random().toString(36).slice(2, 10);
  const mkey = d => String(d).slice(0, 7);
  const monthName = k => { const d = pd(k + '-01'); return MON[d.getMonth()] + ' ' + d.getFullYear(); };

  // Loads the private pack when it is missing or older than 60 s, then re-renders.
  let privLoading = null;
  function ensurePriv(force) {
    if (!isAdmin()) return Promise.resolve(false);
    if (!force && S.priv && Date.now() - (S.privAt || 0) < 60000) return Promise.resolve(false);
    if (privLoading) return privLoading;
    const had = !!S.priv, h0 = location.hash;
    privLoading = api('getPrivate', {}, { silent: true }).then(() => {
      privLoading = null;
      const busy = document.querySelector('#sheet-root.open') || document.querySelector('.editing') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
      if (location.hash === h0 && !busy) FT.router();
      return true;
    }).catch(e => { privLoading = null; if (!had) toast(e.message, 'err'); return false; });
    return privLoading;
  }
  function adminOnly() { if (isAdmin()) return true; location.hash = '#/more'; return false; }
  function loading(title) { setTop(title, { back: '#/more' }); view(`<div class="card">${emptyState('loader', 'Loading...', 'Fetching from your Google Sheet')}</div>`); }

  async function saveItem(kind, item, okMsg, extra) {
    const r = await api('saveItem', Object.assign({ kind, item }, extra || {}));
    S.privAt = Date.now();
    if (okMsg) toast(okMsg);
    return r.result;
  }
  async function delItem(kind, id, label) {
    if (!await confirmBox('Delete ' + label + '?', 'It moves to the Bin. You can restore it within 30 days from More > Bin.', { danger: true, ok: 'Move to Bin' })) return false;
    await api('deleteItem', { kind, id });
    toast(label.charAt(0).toUpperCase() + label.slice(1) + ' moved to Bin');
    return true;
  }

  /* ---------------- phone calendar export (.ics + Google Calendar) ---------------- */
  const icsEsc = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const RRULE = { Daily: 'FREQ=DAILY', Weekly: 'FREQ=WEEKLY', Monthly: 'FREQ=MONTHLY', Yearly: 'FREQ=YEARLY' };
  const dt = (d, t) => d.replace(/-/g, '') + (t ? 'T' + t.replace(':', '') + '00' : '');
  function endOf(e) {
    if (e.allDay || !e.startTime) return { d: addDays(e.endDate || e.date, 1), t: '' };
    if (e.endTime) return { d: e.endDate || e.date, t: e.endTime };
    const [h, m] = e.startTime.split(':').map(Number), x = new Date(pd(e.date).getTime() + (h * 60 + m + 60) * 60000);
    return { d: ymd(x), t: pad(x.getHours()) + ':' + pad(x.getMinutes()) };
  }
  // ev: {title, date, endDate, allDay, startTime, endTime, repeat, alert, location, notes, uid}
  function icsText(list) {
    const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FinTrack//Calendar//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    list.forEach(e => {
      const en = endOf(e), allDay = e.allDay || !e.startTime;
      L.push('BEGIN:VEVENT', 'UID:' + (e.uid || uid()) + '@fintrack', 'DTSTAMP:' + stamp,
        allDay ? 'DTSTART;VALUE=DATE:' + dt(e.date) : 'DTSTART:' + dt(e.date, e.startTime),
        allDay ? 'DTEND;VALUE=DATE:' + dt(en.d) : 'DTEND:' + dt(en.d, en.t),
        'SUMMARY:' + icsEsc(e.title));
      if (e.notes) L.push('DESCRIPTION:' + icsEsc(e.notes));
      if (e.location) L.push('LOCATION:' + icsEsc(e.location));
      if (RRULE[e.repeat]) L.push('RRULE:' + RRULE[e.repeat]);
      const a = e.alert == null ? (allDay ? 540 : 30) : +e.alert;
      // All-day alerts are counted from midnight, so 9 AM the same day is -PT0M + 9h.
      if (a >= 0) L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(e.title), 'TRIGGER:' + (allDay && e.alert == null ? 'PT9H' : '-PT' + a + 'M'), 'END:VALARM');
      L.push('END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n');
  }
  async function exportIcs(list, name) {
    const blob = new Blob([icsText(list)], { type: 'text/calendar;charset=utf-8' });
    const file = new File([blob], name + '.ics', { type: 'text/calendar' });
    try {
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: name }); return; }
    } catch (e) { if (e.name === 'AbortError') return; }
    downloadBlob(blob, name + '.ics');
    toast('Calendar file downloaded. Open it to add to your phone calendar.');
  }
  function gcalUrl(e) {
    const en = endOf(e), allDay = e.allDay || !e.startTime;
    const s = allDay ? dt(e.date) : dt(e.date, e.startTime), f = allDay ? dt(en.d) : dt(en.d, en.t);
    let u = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(e.title)}&dates=${s}/${f}&details=${encodeURIComponent(e.notes || '')}&location=${encodeURIComponent(e.location || '')}&ctz=Asia/Kolkata`;
    if (RRULE[e.repeat]) u += '&recur=' + encodeURIComponent('RRULE:' + RRULE[e.repeat]);
    return u;
  }
  function addToPhone(e) {
    sheet(`<h3>Add to phone calendar</h3><p class="sub">${esc(e.title)}  |  ${fd(e.date)}${e.startTime ? ' ' + FT.time12(e.startTime) : ''}</p>
      <div class="opt-list">
        <button class="opt" id="apG"><span class="oi c-blue">${ic('calendar-plus')}</span><div>Google Calendar<small>Best on Android. Notification is added automatically</small></div>${ic('chevron-right', 'chev')}</button>
        <button class="opt" id="apI"><span class="oi c-teal">${ic('calendar-arrow-down')}</span><div>Calendar file (.ics)<small>iPhone, Samsung and other calendars, with alert</small></div>${ic('chevron-right', 'chev')}</button>
      </div>`, body => {
      $('#apG', body).onclick = () => { window.open(gcalUrl(e), '_blank'); closeSheet(); };
      $('#apI', body).onclick = () => { exportIcs([e], (e.title || 'event').replace(/[^\w]+/g, '_').slice(0, 40)); closeSheet(); };
    });
  }

  /* =====================================================================
   * NOTES
   * ===================================================================== */
  const NOTE_COLORS = ['default', 'yellow', 'green', 'blue', 'purple', 'pink', 'orange', 'grey'];
  const NS = { q: '', tag: 'All', sort: 'updated', layout: LS.get('notesLayout', 'grid') };
  const noteItems = n => { try { return n.items ? JSON.parse(n.items) : []; } catch (e) { return []; } };
  const tagsOf = n => String(n.tags || '').split(',').map(t => t.trim()).filter(Boolean);
  // Small, safe markdown: headings, **bold**, *italic*, bullets, links.
  function md(text, max) {
    let lines = String(text || '').split('\n');
    if (max && lines.length > max) lines = lines.slice(0, max).concat(['...']);
    return lines.map(l => {
      let h = esc(l).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[\s(])\*(?!\s)(.+?)\*(?=[\s).,!?]|$)/g, '$1<i>$2</i>')
        .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
      if (/^#{1,3}\s/.test(l)) return `<div class="md-h">${h.replace(/^#{1,3}\s/, '')}</div>`;
      if (/^\s*[-*]\s/.test(l)) return `<div class="md-li">${h.replace(/^\s*[-*]\s/, '')}</div>`;
      if (/^\s*\d+[.)]\s/.test(l)) return `<div class="md-li num">${h}</div>`;
      return h ? `<div>${h}</div>` : '<div class="md-gap"></div>';
    }).join('');
  }

  function viewNotes() {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Notes'); ensurePriv(true); return; }
    ensurePriv();
    const all = P().notes;
    const tags = Array.from(new Set(all.flatMap(tagsOf))).sort();
    setTop('Notes', { back: '#/more', sub: all.filter(n => !n.archived).length + ' notes', actions: [['download', 'notesExport'], [NS.layout === 'grid' ? 'list' : 'layout-grid', 'notesLayout']] });
    view(`<div class="searchbar">${ic('search')}<input id="nq" type="search" placeholder="Search notes" value="${esc(NS.q)}" autocomplete="off"></div>
      <div class="fchips">${['All', 'Pinned', 'Checklists', 'Reminders'].concat(tags.map(t => '#' + t), ['Archived']).map(t => `<button class="fchip ${t === NS.tag ? 'on' : ''}" data-act="noteTag" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>
      <div class="sortbar"><span id="ncount"></span><select id="nsort"><option value="updated">Last edited</option><option value="created">Newest</option><option value="title">Title A-Z</option><option value="remind">Reminder date</option></select></div>
      <div id="nlist"></div>
      <div class="fab-row"><button class="btn primary" data-act="nav" data-to="#/note/new">${ic('notebook-pen')} New note</button><button class="btn outline" data-act="nav" data-to="#/note/new-list">${ic('list-checks')} Checklist</button></div>`);
    $('#nsort').value = NS.sort;
    $('#nsort').onchange = e => { NS.sort = e.target.value; renderNotes(); };
    $('#nq').oninput = e => { NS.q = e.target.value; renderNotes(); };
    renderNotes();
  }

  function renderNotes() {
    const q = NS.q.trim().toLowerCase(), t = NS.tag;
    let list = P().notes.filter(n => {
      if (t === 'Archived') { if (!n.archived) return false; } else if (n.archived) return false;
      if (t === 'Pinned' && !n.pinned) return false;
      if (t === 'Checklists' && n.kind !== 'checklist') return false;
      if (t === 'Reminders' && !n.remindAt) return false;
      if (t[0] === '#' && tagsOf(n).indexOf(t.slice(1)) < 0) return false;
      if (q && (n.title + ' ' + n.body + ' ' + n.tags + ' ' + noteItems(n).map(i => i.t).join(' ')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    const by = { updated: (a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''), created: (a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''),
      title: (a, b) => (a.title || '').localeCompare(b.title || ''), remind: (a, b) => (a.remindAt || '9').localeCompare(b.remindAt || '9') }[NS.sort];
    list.sort((a, b) => (b.pinned - a.pinned) || by(a, b));
    $('#ncount').textContent = list.length + ' shown';
    const card = n => {
      const items = noteItems(n), done = items.filter(i => i.d).length, c = n.customerId && S.cmap[n.customerId];
      const overdue = n.remindAt && n.remindAt.slice(0, 10) < today();
      return `<div class="note nc-${esc(n.color || 'default')}" data-act="nav" data-to="#/note/${esc(n.id)}">
        ${n.pinned ? `<span class="note-pin">${ic('pin')}</span>` : ''}
        ${n.title ? `<b class="note-t">${esc(n.title)}</b>` : ''}
        ${n.kind === 'checklist' ? `<div class="note-cl">${items.slice(0, 6).map((i, k) => `<label class="${i.d ? 'done' : ''}" data-act="noop"><input type="checkbox" data-act="noteTick" data-id="${esc(n.id)}" data-k="${k}" ${i.d ? 'checked' : ''}><span>${esc(i.t)}</span></label>`).join('')}
          ${items.length > 6 ? `<small>+ ${items.length - 6} more</small>` : ''}<div class="mini-bar"><span style="width:${items.length ? done / items.length * 100 : 0}%"></span></div><small>${done}/${items.length} done</small></div>` : ''}
        ${n.body ? `<div class="note-b">${md(n.body, 8)}</div>` : ''}
        <div class="note-meta">${n.remindAt ? `<span class="tag ${overdue ? 'tag-err' : ''}">${ic('alarm-clock')}${fds(n.remindAt.slice(0, 10))}${n.remindAt.length > 10 ? ' ' + FT.time12(n.remindAt.slice(11)) : ''}</span>` : ''}
          ${c ? `<span class="tag">${ic('user')}${esc(c.name)}</span>` : ''}${tagsOf(n).map(x => `<span class="tag">#${esc(x)}</span>`).join('')}</div>
      </div>`;
    };
    $('#nlist').className = 'notes ' + NS.layout;
    $('#nlist').innerHTML = list.length ? list.map(card).join('') : `<div class="card">${emptyState('notebook-pen', NS.q || NS.tag !== 'All' ? 'No matching notes' : 'No notes yet', 'Save ideas, checklists, important numbers and follow-ups here')}</div>`;
    icons();
  }

  function viewNote(id) {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Note'); ensurePriv(true); return; }
    const isNew = id === 'new' || id === 'new-list';
    const cur = isNew ? null : P().notes.find(n => n.id === id);
    if (!isNew && !cur) { setTop('Note', { back: '#/notes' }); view(`<div class="card">${emptyState('notebook-pen', 'Note not found', 'It may have been deleted')}</div>`); return; }
    const draftKey = 'noteDraft_' + (cur ? cur.id : 'new');
    const draft = LS.get(draftKey, null);
    const base = cur ? Object.assign({}, cur, { items: noteItems(cur) }) : { title: '', body: '', kind: id === 'new-list' ? 'checklist' : 'text', items: [], color: 'default', tags: '', pinned: false, archived: false, remindAt: '', customerId: '' };
    const n = draft && (!cur || draft.savedAt > Date.parse(cur.updatedAt || 0)) ? Object.assign({}, base, draft) : base;
    const restored = n !== base;
    const allTags = Array.from(new Set(P().notes.flatMap(tagsOf))).sort();
    setTop(cur ? 'Edit note' : 'New note', { back: '#/notes', sub: cur ? 'Edited ' + fdt(cur.updatedAt) : '', actions: cur ? [['share-2', 'noteShare'], ['trash-2', 'noteDel', cur.id]] : [] });
    view(`<div class="note-edit editing nc-${esc(n.color)}" id="ne">
        ${restored ? `<div class="alert info">${ic('history')}<div>Unsaved changes were restored. <button class="link-btn" id="neDiscard">Discard them</button></div></div>` : ''}
        <input id="neTitle" class="ne-title" placeholder="Title" maxlength="200" value="${esc(n.title)}">
        <div class="seg ne-kind" id="neKind"><button type="button" data-v="text" class="${n.kind === 'text' ? 'on' : ''}">${ic('text')} Text</button><button type="button" data-v="checklist" class="${n.kind === 'checklist' ? 'on' : ''}">${ic('list-checks')} Checklist</button></div>
        <div id="neCl" ${n.kind === 'checklist' ? '' : 'hidden'}><div id="neItems"></div>
          <div class="ne-add"><input id="neNew" placeholder="Add item and press Enter" maxlength="300"><button class="icon-btn" id="neAddBtn" aria-label="Add">${ic('plus')}</button></div>
          <div class="btn-row"><button class="btn sm outline" id="neSortDone">${ic('arrow-down-wide-narrow')} Move done to bottom</button><button class="btn sm outline" id="neClearDone">${ic('eraser')} Remove done</button></div></div>
        <textarea id="neBody" class="ne-body" placeholder="${n.kind === 'checklist' ? 'Extra notes (optional)' : 'Start writing...  **bold**  *italic*  - list  # heading'}" maxlength="20000">${esc(n.body)}</textarea>
        <div class="small muted ne-count" id="neCount"></div>
      </div>
      <div class="card">
        <label class="fl">Colour</label><div class="color-row" id="neColor">${NOTE_COLORS.map(c => `<button type="button" class="sw nc-${c} ${c === n.color ? 'on' : ''}" data-v="${c}" aria-label="${c}"></button>`).join('')}</div>
        <div class="fld"><label>Tags (comma separated)</label><div class="inp"><input id="neTags" list="neTagList" value="${esc(n.tags)}" placeholder="e.g. important, bank, family"></div><datalist id="neTagList">${allTags.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>
        <div class="grid2"><div class="fld"><label>Remind me on</label><div class="inp"><input id="neRem" type="datetime-local" value="${esc(n.remindAt && n.remindAt.length === 10 ? n.remindAt + 'T09:00' : n.remindAt)}"></div></div>
          <div class="fld"><label>Customer</label><div class="inp"><select id="neCust"><option value="">None</option>${S.db.customers.slice().sort((a, b) => a.name.localeCompare(b.name)).map(c => `<option value="${esc(c.id)}" ${c.id === n.customerId ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></div></div></div>
        <div class="switch-row"><div><b>Pin to top</b></div><label class="switch"><input type="checkbox" id="nePin" ${n.pinned ? 'checked' : ''}><span></span></label></div>
        <div class="switch-row"><div><b>Archive</b><small>Hide from the main list</small></div><label class="switch"><input type="checkbox" id="neArc" ${n.archived ? 'checked' : ''}><span></span></label></div>
      </div>
      <button class="btn primary block lg" id="neSave">${ic('check')} Save note</button>
      <div class="btn-grid" style="margin-top:10px">
        <button class="btn outline" id="neCal">${ic('calendar-plus')} Phone calendar</button>
        <button class="btn outline" id="neCopy">${ic('copy')} Copy text</button>
        ${cur ? `<button class="btn outline" id="neDup">${ic('copy-plus')} Duplicate</button>` : ''}
        <button class="btn wa" id="neWa">${ic('message-circle')} WhatsApp</button>
      </div>`);
    let items = n.items.slice(), kind = n.kind, color = n.color, dirty = restored;
    const g = s => $(s);
    const body = g('#neBody');
    const autosize = () => { body.style.height = 'auto'; body.style.height = Math.max(140, body.scrollHeight + 4) + 'px'; };
    const collect = () => ({ title: g('#neTitle').value, body: body.value, kind, items, color, tags: g('#neTags').value, pinned: g('#nePin').checked, archived: g('#neArc').checked,
      remindAt: g('#neRem').value ? g('#neRem').value.slice(0, 16) : '', customerId: g('#neCust').value });
    const myHash = location.hash;
    let closed = false;
    // Never write a draft after saving or after leaving this editor (late change/blur events).
    const touch = () => { if (closed || location.hash !== myHash) return; dirty = true; LS.set(draftKey, Object.assign(collect(), { savedAt: Date.now() })); count(); };
    const count = () => { const t = body.value.trim(); g('#neCount').textContent = (t ? t.split(/\s+/).length : 0) + ' words  ·  ' + body.value.length + ' characters' + (kind === 'checklist' ? '  ·  ' + items.filter(i => i.d).length + '/' + items.length + ' done' : ''); };
    const textOf = () => { const c = collect(); return (c.title ? c.title + '\n\n' : '') + (kind === 'checklist' ? items.map(i => (i.d ? '[x] ' : '[ ] ') + i.t).join('\n') + (c.body ? '\n\n' : '') : '') + c.body; };
    const drawItems = () => {
      g('#neItems').innerHTML = items.map((it, i) => `<div class="ne-item ${it.d ? 'done' : ''}" data-i="${i}"><input type="checkbox" ${it.d ? 'checked' : ''}><input class="ne-it" value="${esc(it.t)}" maxlength="300">
        <button class="icon-btn ghost" data-up="${i}" aria-label="Move up">${ic('arrow-up')}</button><button class="icon-btn ghost" data-del="${i}" aria-label="Remove">${ic('x')}</button></div>`).join('');
      icons(); count();
    };
    g('#neItems').oninput = e => { const r = e.target.closest('.ne-item'); if (!r) return; const i = +r.dataset.i; if (e.target.type === 'checkbox') { items[i].d = e.target.checked; r.classList.toggle('done', items[i].d); } else items[i].t = e.target.value; touch(); };
    g('#neItems').onclick = e => {
      const d = e.target.closest('[data-del]'), u = e.target.closest('[data-up]');
      if (d) { items.splice(+d.dataset.del, 1); drawItems(); touch(); }
      if (u && +u.dataset.up > 0) { const i = +u.dataset.up; [items[i - 1], items[i]] = [items[i], items[i - 1]]; drawItems(); touch(); }
    };
    g('#neItems').onkeydown = e => { if (e.key === 'Enter' && e.target.classList.contains('ne-it')) { e.preventDefault(); g('#neNew').focus(); } };
    const addItem = () => { const v = g('#neNew').value.trim(); if (!v) return; v.split('\n').forEach(t => t.trim() && items.push({ t: t.trim(), d: false })); g('#neNew').value = ''; drawItems(); touch(); g('#neNew').focus(); };
    g('#neNew').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } };
    g('#neAddBtn').onclick = addItem;
    g('#neSortDone').onclick = () => { items = items.filter(i => !i.d).concat(items.filter(i => i.d)); drawItems(); touch(); };
    g('#neClearDone').onclick = () => { items = items.filter(i => !i.d); drawItems(); touch(); };
    g('#neKind').onclick = e => {
      const b = e.target.closest('button'); if (!b) return; kind = b.dataset.v;
      $$('#neKind button').forEach(x => x.classList.toggle('on', x === b));
      g('#neCl').hidden = kind !== 'checklist';
      if (kind === 'checklist' && !items.length && body.value.trim()) { items = body.value.split('\n').map(t => t.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean).map(t => ({ t, d: false })); body.value = ''; drawItems(); autosize(); }
      touch();
    };
    g('#neColor').onclick = e => { const b = e.target.closest('.sw'); if (!b) return; color = b.dataset.v; $$('#neColor .sw').forEach(x => x.classList.toggle('on', x === b)); g('#ne').className = 'note-edit editing nc-' + color; touch(); };
    ['#neTitle', '#neTags', '#neRem', '#neCust', '#nePin', '#neArc'].forEach(s => { g(s).oninput = g(s).onchange = touch; });
    body.oninput = () => { autosize(); touch(); };
    const disc = g('#neDiscard'); if (disc) disc.onclick = () => { closed = true; LS.del(draftKey); FT.router(); };
    g('#neSave').onclick = async () => {
      try {
        const it = Object.assign(collect(), { id: cur ? cur.id : '' });
        const r = await saveItem('note', it, 'Note saved');
        closed = true; LS.del(draftKey); dirty = false;
        location.hash = '#/notes';
        return r;
      } catch (e) { toast(e.message, 'err'); }
    };
    g('#neCopy').onclick = () => copyText(textOf());
    g('#neWa').onclick = () => window.open(waLink('', textOf()), '_blank');
    g('#neCal').onclick = () => {
      const r = g('#neRem').value;
      if (!r) { toast('Set "Remind me on" first', 'err'); g('#neRem').focus(); return; }
      addToPhone({ title: (g('#neTitle').value || 'Note reminder'), date: r.slice(0, 10), startTime: r.slice(11, 16), allDay: false, alert: 0, notes: textOf().slice(0, 1500) });
    };
    const dup = g('#neDup'); if (dup) dup.onclick = async () => { try { await saveItem('note', Object.assign(collect(), { id: '', title: collect().title + ' (copy)' }), 'Copy created'); location.hash = '#/notes'; } catch (e) { toast(e.message, 'err'); } };
    FT.act({
      noteShare: () => { const t = textOf(); if (navigator.share) navigator.share({ title: collect().title || 'Note', text: t }).catch(() => {}); else copyText(t); },
      noteDel: async el => { try { if (await delItem('note', el.dataset.id, 'note')) { closed = true; LS.del(draftKey); location.hash = '#/notes'; } } catch (e) { toast(e.message, 'err'); } }
    });
    window.onbeforeunload = () => (dirty ? true : undefined);
    window.addEventListener('hashchange', function off() { window.onbeforeunload = null; window.removeEventListener('hashchange', off); });
    drawItems(); autosize(); count();
    if (isNew) setTimeout(() => (kind === 'checklist' ? g('#neNew') : g('#neTitle')).focus(), 50);
  }

  FT.act({
    noteTag: el => { NS.tag = el.dataset.v; $$('.fchips .fchip').forEach(b => b.classList.toggle('on', b === el)); renderNotes(); },
    notesLayout: () => { NS.layout = NS.layout === 'grid' ? 'list' : 'grid'; LS.set('notesLayout', NS.layout); viewNotes(); icons(); },
    notesExport: () => {
      const txt = P().notes.map(n => `${n.pinned ? '[Pinned] ' : ''}${n.title || '(untitled)'}\n${n.tags ? 'Tags: ' + n.tags + '\n' : ''}${n.remindAt ? 'Reminder: ' + n.remindAt.replace('T', ' ') + '\n' : ''}${noteItems(n).map(i => (i.d ? '[x] ' : '[ ] ') + i.t).join('\n')}${n.items ? '\n' : ''}${n.body}\n${'-'.repeat(40)}`).join('\n\n');
      downloadBlob(new Blob(['\ufeff' + txt], { type: 'text/plain;charset=utf-8' }), `notes_${today()}.txt`);
    },
    noteTick: async el => {
      const n = P().notes.find(x => x.id === el.dataset.id); if (!n) return;
      const items = noteItems(n); items[+el.dataset.k].d = el.checked;
      el.closest('label').classList.toggle('done', el.checked);
      n.items = JSON.stringify(items);
      try { await api('saveItem', { kind: 'note', item: Object.assign({}, n, { items }) }, { silent: true }); renderNotes(); } catch (e) { toast(e.message, 'err'); }
    }
  });

  /* =====================================================================
   * CALENDAR
   * ===================================================================== */
  const CAL = { y: 0, m: 0, sel: today(), mode: 'month' };
  const CAL_TYPES = {
    holiday: ['Public holidays', 'flag', 'red'], festival: ['Festivals', 'sparkles', 'amber'], observance: ['Observances', 'star', 'violet'],
    dues: ['Loan dues', 'hand-coins', 'blue'], follow: ['Follow-ups', 'bell-ring', 'teal'], events: ['My events', 'calendar-heart', 'indigo'],
    notes: ['Note reminders', 'notebook-pen', 'amber'], invoices: ['Invoice dues', 'receipt-text', 'green'], projects: ['Project deadlines', 'kanban', 'orange']
  };
  const calOn = () => Object.assign({ holiday: true, festival: true, observance: false, dues: true, follow: true, events: true, notes: true, invoices: true, projects: true }, LS.get('calFilters', {}));
  const EVENT_CATS = ['Personal', 'Business', 'Meeting', 'Payment', 'Festival', 'Birthday', 'Anniversary', 'Travel', 'Health', 'Other'];
  const ALERTS = [[-1, 'No alert'], [0, 'At start time'], [10, '10 minutes before'], [30, '30 minutes before'], [60, '1 hour before'], [120, '2 hours before'], [1440, '1 day before'], [2880, '2 days before'], [10080, '1 week before']];
  // Fixed-date national days, shown if the holiday feed cannot be loaded.
  const FIXED = [['01-01', "New Year's Day", 'observance'], ['01-26', 'Republic Day', 'holiday'], ['04-14', 'Ambedkar Jayanti', 'holiday'], ['05-01', 'Labour Day', 'observance'], ['08-15', 'Independence Day', 'holiday'], ['10-02', 'Gandhi Jayanti', 'holiday'], ['12-25', 'Christmas', 'holiday']];

  const holLoading = {};
  function holidays(year) {
    const c = LS.get('hol_' + year, null);
    // A list without public holidays means the India feed failed: keep it only for an hour.
    const full = c && c.list.some(h => h.kind === 'holiday');
    if (c && Date.now() - c.at < (full ? 7 * 86400000 : 3600000)) return withFixed(c.list, year);
    if (!holLoading[year] && navigator.onLine) {
      holLoading[year] = api('holidays', { year }, { silent: true }).then(list => {
        if (list && list.length) { LS.set('hol_' + year, { at: Date.now(), list }); if (here('#/calendar') && !document.querySelector('#sheet-root.open')) FT.router(); }
      }).catch(() => {}).finally(() => { setTimeout(() => { holLoading[year] = null; }, 60000); });
    }
    return c ? withFixed(c.list, year) : FIXED.map(f => ({ date: year + '-' + f[0], name: f[1], kind: f[2], fallback: true }));
  }
  // Adds the fixed national days when the downloaded list does not have them.
  function withFixed(list, year) {
    if (list.some(h => h.kind === 'holiday')) return list;
    return list.concat(FIXED.filter(f => !list.some(h => h.date === year + '-' + f[0])).map(f => ({ date: year + '-' + f[0], name: f[1], kind: f[2] })));
  }

  // Expands repeating events into the dates between a and b.
  function eventDates(e, a, b) {
    const out = [], start = e.date;
    if (!start || start > b) return out;
    const span = e.endDate && e.endDate > start ? Math.round((pd(e.endDate) - pd(start)) / 86400000) : 0;
    const push = d => { for (let k = 0; k <= span; k++) { const x = addDays(d, k); if (x >= a && x <= b) out.push(x); } };
    if (e.repeat === 'None' || !e.repeat) { push(start); return out; }
    let d = start, i = 0;
    while (d <= b && i < 2000) {
      if (addDays(d, span) >= a) push(d);
      i++;
      d = e.repeat === 'Daily' ? addDays(start, i) : e.repeat === 'Weekly' ? addDays(start, 7 * i) : e.repeat === 'Monthly' ? addMonths(start, i) : addMonths(start, 12 * i);
    }
    return out;
  }

  // Every calendar item between dates a and b, grouped by date.
  function calItems(a, b) {
    const on = calOn(), map = {};
    const add = (d, it) => { if (d >= a && d <= b) (map[d] = map[d] || []).push(it); };
    const years = Array.from(new Set([pd(a).getFullYear(), pd(b).getFullYear()]));
    years.forEach(y => holidays(y).forEach(h => { if (on[h.kind]) add(h.date, { type: h.kind, title: h.name, sub: (h.kind === 'holiday' ? 'Public holiday' : h.kind === 'festival' ? 'Festival' : 'Observance') + (h.tentative ? ' (date may change)' : ''), h }); }));
    if (on.dues) S.db.customers.forEach(c => {
      if (c.balance <= 0) return;
      if (c.interestOnly) {
        FT.ioRows(c).forEach(r => { if (r.status !== 'Paid' && r.date && r.date >= a && r.date <= b) add(r.date, { type: 'dues', title: c.name, sub: (r.kind === 'Principal' ? 'Principal ' : 'Interest ') + inr(r.amount) + (r.date < today() ? '  |  overdue' : ''), amount: r.amount, to: '#/customer/' + c.id, c }); });
        return;
      }
      const sch = schedule(c), inst = c.installmentAmount || c.totalPayable / (sch.length || 1);
      sch.forEach((d, i) => { if (i >= c.paidInstallments && d >= a && d <= b) add(d, { type: 'dues', title: c.name, sub: inr(Math.min(inst, c.balance)) + (d < today() ? '  |  overdue' : ''), amount: Math.min(inst, c.balance), to: '#/customer/' + c.id, c }); });
    });
    if (on.follow) S.db.reminders.forEach(r => { if (r.status !== 'Done') add(r.date, { type: 'follow', title: r.customerName, sub: r.note, to: '#/customer/' + r.customerId }); });
    if (isAdmin() && S.priv) {
      if (on.events) S.priv.events.forEach(e => eventDates(e, a, b).forEach(d => add(d, { type: 'events', title: e.title, sub: (e.allDay ? 'All day' : FT.time12(e.startTime) + (e.endTime ? ' - ' + FT.time12(e.endTime) : '')) + (e.category ? '  |  ' + e.category : '') + (e.repeat !== 'None' ? '  |  ' + e.repeat : ''), e, time: e.startTime || '' })));
      if (on.notes) S.priv.notes.forEach(n => { if (n.remindAt && !n.archived) add(n.remindAt.slice(0, 10), { type: 'notes', title: n.title || 'Note', sub: n.remindAt.length > 10 ? FT.time12(n.remindAt.slice(11)) : 'Reminder', to: '#/note/' + n.id, time: n.remindAt.slice(11) }); });
      if (on.projects) (S.priv.projects || []).forEach(pj => {
        if (pj.status === 'Completed' || pj.status === 'Cancelled') return;
        if (pj.deadline) add(pj.deadline, { type: 'projects', title: pj.name, sub: 'Project deadline' + (pj.clientName ? '  |  ' + pj.clientName : ''), to: '#/project/' + pj.id });
        let ms = []; try { ms = JSON.parse(pj.milestones || '[]'); } catch (e) {}
        ms.forEach(m => { if (m.due && !m.done) add(m.due, { type: 'projects', title: m.t, sub: 'Milestone  |  ' + pj.name, to: '#/project/' + pj.id }); });
      });
      if (on.invoices) S.priv.invoices.forEach(v => { if (v.dueDate && (v.status === 'Unpaid' || v.status === 'Partly paid')) add(v.dueDate, { type: 'invoices', title: v.number + '  ' + v.clientName, sub: 'Due ' + inr(v.total - v.paid), to: '#/invoice/' + v.id }); });
    }
    Object.values(map).forEach(l => l.sort((x, y) => (Object.keys(CAL_TYPES).indexOf(x.type) - Object.keys(CAL_TYPES).indexOf(y.type)) || String(x.time || '').localeCompare(String(y.time || ''))));
    return map;
  }

  function viewCalendar() {
    if (isAdmin() && !S.priv) ensurePriv(true); else ensurePriv();
    if (!CAL.y) { const d = pd(CAL.sel); CAL.y = d.getFullYear(); CAL.m = d.getMonth(); }
    const first = new Date(CAL.y, CAL.m, 1), startPad = first.getDay();
    const days = new Date(CAL.y, CAL.m + 1, 0).getDate();
    const a = ymd(new Date(CAL.y, CAL.m, 1 - startPad)), b = ymd(new Date(CAL.y, CAL.m, days + (6 - new Date(CAL.y, CAL.m, days).getDay())));
    const items = CAL.mode === 'agenda' ? calItems(today(), addDays(today(), 60)) : calItems(a, b);
    const on = calOn(), t = today();
    setTop('Calendar', { back: '#/more', sub: MON[CAL.m] + ' ' + CAL.y, actions: [['calendar-arrow-down', 'calExport'], ['sliders-horizontal', 'calFilter']] });
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const d = ymd(new Date(CAL.y, CAL.m, 1 - startPad + i));
      if (i >= 35 && d > b) break;
      const list = items[d] || [], other = pd(d).getMonth() !== CAL.m;
      const hol = list.find(x => x.type === 'holiday');
      const types = Array.from(new Set(list.map(x => x.type))).slice(0, 4);
      cells.push(`<button class="cal-d ${other ? 'other' : ''} ${d === t ? 'today' : ''} ${d === CAL.sel ? 'sel' : ''} ${hol ? 'hol' : ''} ${pd(d).getDay() === 0 ? 'sun' : ''}" data-d="${d}">
        <span>${pd(d).getDate()}</span><i>${types.map(x => `<em class="dot-${x}"></em>`).join('')}</i>${hol ? `<small>${esc(hol.title.split(' ')[0])}</small>` : ''}</button>`);
    }
    const selList = items[CAL.sel] || [];
    const monthItems = Object.keys(items).filter(d => d.slice(0, 7) === ymd(first).slice(0, 7)).sort();
    const monthHol = monthItems.flatMap(d => items[d].filter(x => x.type === 'holiday' || x.type === 'festival').map(x => [d, x]));
    const monthDues = monthItems.reduce((s, d) => s + items[d].filter(x => x.type === 'dues').reduce((q, x) => q + x.amount, 0), 0);
    const itemRow = (x, d) => `<button class="li cal-it" data-ci="${esc(d)}|${esc(x.type)}|${esc(x.title)}">
      <div class="pi-ic c-${CAL_TYPES[x.type][2]}">${ic(CAL_TYPES[x.type][1])}</div><div class="li-main"><b>${esc(x.title)}</b><small>${esc(x.sub || '')}</small></div>${ic('chevron-right', 'chev')}</button>`;
    view(`<div class="seg cal-mode" id="calMode"><button type="button" data-v="month" class="${CAL.mode === 'month' ? 'on' : ''}">${ic('calendar-days')} Month</button><button type="button" data-v="agenda" class="${CAL.mode === 'agenda' ? 'on' : ''}">${ic('list')} Upcoming</button></div>
      ${CAL.mode === 'month' ? `<div class="card cal-card">
        <div class="cal-head"><button class="icon-btn" data-act="calMove" data-v="-1" aria-label="Previous month">${ic('chevron-left')}</button>
          <div class="cal-title"><b>${MON[CAL.m]} ${CAL.y}</b>${monthDues ? `<small>${inr(monthDues)} dues this month</small>` : ''}</div>
          <button class="icon-btn" data-act="calMove" data-v="1" aria-label="Next month">${ic('chevron-right')}</button></div>
        <div class="cal-wd">${DAYS.map(d => `<span>${d.slice(0, 3)}</span>`).join('')}</div>
        <div class="cal-grid" id="calGrid">${cells.join('')}</div>
        <div class="cal-foot"><button class="link-btn" data-act="calToday">${ic('crosshair')} Today</button>
          <div class="cal-legend">${Object.keys(CAL_TYPES).filter(k => on[k] && (isAdmin() || ['events', 'notes', 'invoices'].indexOf(k) < 0)).map(k => `<span><em class="dot-${k}"></em>${CAL_TYPES[k][0]}</span>`).join('')}</div></div>
      </div>
      <div class="card"><div class="card-h">${fd(CAL.sel)}  |  ${DAYS[pd(CAL.sel).getDay()]} <small class="muted">${rel(CAL.sel)}</small>
        ${isAdmin() ? `<button class="link-btn" data-act="evNew" data-d="${CAL.sel}">${ic('plus')} Event</button>` : ''}</div>
        ${selList.length ? `<div class="list">${selList.map(x => itemRow(x, CAL.sel)).join('')}</div>` : emptyState('calendar-check', 'Nothing on this day', isAdmin() ? 'Tap + Event to plan something' : '')}</div>
      ${monthHol.length ? `<div class="card"><div class="card-h">Festivals & holidays in ${MON[CAL.m]}</div><div class="list">${monthHol.map(([d, x]) => `<button class="li cal-it" data-ci="${esc(d)}|${esc(x.type)}|${esc(x.title)}"><div class="cal-date"><b>${pd(d).getDate()}</b><small>${DAYS[pd(d).getDay()].slice(0, 3)}</small></div><div class="li-main"><b>${esc(x.title)}</b><small>${esc(x.sub)}</small></div>${ic('chevron-right', 'chev')}</button>`).join('')}</div></div>` : ''}`
      : agendaHtml(items, itemRow)}
      ${holidays(CAL.y)[0] && holidays(CAL.y)[0].fallback ? `<div class="small muted center">Festival list loads when you are online.</div>` : ''}`);
    $('#calMode').onclick = e => { const bt = e.target.closest('button'); if (!bt) return; CAL.mode = bt.dataset.v; viewCalendar(); icons(); };
    $$('#calGrid .cal-d').forEach(bt => bt.onclick = () => { CAL.sel = bt.dataset.d; const d = pd(CAL.sel); if (d.getMonth() !== CAL.m) { CAL.y = d.getFullYear(); CAL.m = d.getMonth(); } viewCalendar(); icons(); });
    $$('.cal-it').forEach(bt => bt.onclick = () => {
      const [d, type, title] = bt.dataset.ci.split('|');
      const x = (items[d] || []).find(i => i.type === type && i.title === title); if (x) openCalItem(x, d);
    });
    const grid = $('#calGrid');
    if (grid) {
      let x0 = null;
      grid.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
      grid.addEventListener('touchend', e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 60) moveMonth(dx < 0 ? 1 : -1); }, { passive: true });
    }
  }

  function agendaHtml(items, itemRow) {
    const t = today(), until = addDays(t, 60);
    const ds = Object.keys(items).filter(d => d >= t && d <= until).sort();
    if (!ds.length) return `<div class="card">${emptyState('calendar-check', 'Nothing in the next 60 days', '')}</div>`;
    return ds.map(d => `<div class="sec-title">${d === t ? 'Today' : rel(d) === 'Tomorrow' ? 'Tomorrow' : fd(d)}  ·  ${DAYS[pd(d).getDay()]}</div><div class="card"><div class="list">${items[d].map(x => itemRow(x, d)).join('')}</div></div>`).join('');
  }

  function moveMonth(n) { const d = new Date(CAL.y, CAL.m + n, 1); CAL.y = d.getFullYear(); CAL.m = d.getMonth(); CAL.sel = ymd(d.getFullYear() === new Date().getFullYear() && d.getMonth() === new Date().getMonth() ? new Date() : d); viewCalendar(); icons(); }

  function openCalItem(x, d) {
    if (x.to && x.type !== 'events') {
      if (x.type === 'dues') {
        sheet(`<h3>${esc(x.title)}</h3><p class="sub">Installment due ${fd(d)}  |  ${esc(x.sub)}</p>
          <div class="btn-grid"><button class="btn primary" data-act="nav" data-to="${esc(x.to)}">${ic('user')} Open profile</button><button class="btn outline" id="ciCal">${ic('calendar-plus')} Phone calendar</button></div>`, body => {
          $('#ciCal', body).onclick = () => addToPhone({ title: 'Collect ' + inr(x.amount) + ' - ' + x.title, date: d, allDay: true, notes: 'Loan installment from ' + x.title + (x.c ? ' (' + x.c.phone + ')' : '') });
        });
        return;
      }
      location.hash = x.to; return;
    }
    if (x.type === 'events') return openEvent(x.e, d);
    // Holiday / festival
    sheet(`<h3>${esc(x.title)}</h3><p class="sub">${fd(d)}  |  ${DAYS[pd(d).getDay()]}  |  ${esc(x.sub)}</p>
      <div class="alert info">${ic('calendar-heart')}<div>${rel(d) ? esc(rel(d)) + '.' : ''} Plan collections around this day. Many customers may not pay on festival days.</div></div>
      <div class="btn-grid">${isAdmin() ? `<button class="btn primary" id="hPlan">${ic('calendar-plus')} Plan an event</button>` : ''}<button class="btn outline" id="hCal">${ic('bell-ring')} Phone calendar</button></div>
      <button class="btn wa block" id="hWa" style="margin-top:10px">${ic('message-circle')} Send wishes on WhatsApp</button>`, body => {
      const p = $('#hPlan', body); if (p) p.onclick = () => openEventForm({ title: x.title, date: d, category: 'Festival', allDay: true, alert: 1440 });
      $('#hCal', body).onclick = () => addToPhone({ title: x.title, date: d, allDay: true, alert: null, notes: x.sub });
      $('#hWa', body).onclick = () => window.open(waLink('', `Wishing you and your family a very happy ${x.title}!\n\n- ${set().BUSINESS_NAME || ''}`), '_blank');
    });
  }

  function openEvent(e, d) {
    sheet(`<h3>${esc(e.title)}</h3><p class="sub">${fd(d || e.date)}  |  ${e.allDay ? 'All day' : FT.time12(e.startTime) + (e.endTime ? ' - ' + FT.time12(e.endTime) : '')}${e.repeat !== 'None' ? '  |  Repeats ' + e.repeat.toLowerCase() : ''}</p>
      <dl class="kv">${[['Category', e.category], ['Alert', (ALERTS.find(a => a[0] === +e.alert) || ALERTS[0])[1]], ['Location', e.location], ['Ends', e.endDate ? fd(e.endDate) : '']].filter(x => x[1]).map(x => `<div><dt>${x[0]}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl>
      ${e.notes ? `<div class="msg-preview" style="white-space:pre-wrap">${esc(e.notes)}</div>` : ''}
      <button class="btn primary block" id="evPhone">${ic('bell-ring')} Add to phone calendar</button>
      <div class="btn-grid" style="margin-top:10px"><button class="btn outline" id="evEdit">${ic('pencil')} Edit</button><button class="btn outline" id="evWa">${ic('message-circle')} Share</button>
        ${e.location ? `<a class="btn outline" target="_blank" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(e.location)}">${ic('map-pin')} Map</a>` : ''}<button class="btn danger" id="evDel">${ic('trash-2')} Delete</button></div>`, body => {
      $('#evPhone', body).onclick = () => addToPhone(e);
      $('#evEdit', body).onclick = () => openEventForm(e);
      $('#evWa', body).onclick = () => window.open(waLink('', `${e.title}\n${fd(e.date)}${e.allDay ? '' : ' ' + FT.time12(e.startTime)}${e.location ? '\n' + e.location : ''}${e.notes ? '\n\n' + e.notes : ''}`), '_blank');
      $('#evDel', body).onclick = async () => { try { if (await delItem('event', e.id, 'event')) FT.router(); } catch (er) { toast(er.message, 'err'); } };
    });
  }

  function openEventForm(e) {
    e = Object.assign({ title: '', date: CAL.sel || today(), endDate: '', allDay: true, startTime: '10:00', endTime: '11:00', category: 'Personal', repeat: 'None', alert: 30, location: '', notes: '' }, e || {});
    if (!e.startTime) e.startTime = '10:00';
    sheet(`<h3>${e.id ? 'Edit event' : 'New event'}</h3>
      <div class="fld"><label>Title <em>*</em></label><div class="inp"><input id="evT" maxlength="150" value="${esc(e.title)}" placeholder="e.g. Meet bank manager"></div></div>
      <div class="grid2"><div class="fld"><label>Date</label><div class="inp"><input id="evD" type="date" value="${esc(e.date)}"></div></div><div class="fld"><label>End date (optional)</label><div class="inp"><input id="evE" type="date" value="${esc(e.endDate)}"></div></div></div>
      <div class="switch-row"><div><b>All day</b></div><label class="switch"><input type="checkbox" id="evAll" ${e.allDay ? 'checked' : ''}><span></span></label></div>
      <div class="grid2" id="evTimes" ${e.allDay ? 'hidden' : ''}><div class="fld"><label>Starts</label><div class="inp"><input id="evS" type="time" value="${esc(e.startTime)}"></div></div><div class="fld"><label>Ends</label><div class="inp"><input id="evEn" type="time" value="${esc(e.endTime)}"></div></div></div>
      <label class="fl">Category</label><div class="seg wrap" id="evCat">${EVENT_CATS.map(c => `<button type="button" data-v="${c}" class="${c === e.category ? 'on' : ''}">${c}</button>`).join('')}</div>
      <div class="grid2"><div class="fld"><label>Repeat</label><div class="inp"><select id="evR">${['None', 'Daily', 'Weekly', 'Monthly', 'Yearly'].map(r => `<option ${r === e.repeat ? 'selected' : ''}>${r}</option>`).join('')}</select></div></div>
        <div class="fld"><label>Alert</label><div class="inp"><select id="evA">${ALERTS.map(a => `<option value="${a[0]}" ${a[0] === +e.alert ? 'selected' : ''}>${a[1]}</option>`).join('')}</select></div></div></div>
      <div class="fld"><label>Location</label><div class="inp"><input id="evL" maxlength="300" value="${esc(e.location)}"></div></div>
      <div class="fld"><label>Notes</label><div class="inp"><textarea id="evN" rows="3" maxlength="2000">${esc(e.notes)}</textarea></div></div>
      <div class="check"><input type="checkbox" id="evPh" ${e.id ? '' : 'checked'}><label for="evPh">Also add to my phone calendar (for the notification)</label></div>
      <button class="btn primary block lg" id="evSave" style="margin-top:10px">${ic('check')} Save event</button>`, body => {
      let cat = e.category;
      $('#evAll', body).onchange = ev => { $('#evTimes', body).hidden = ev.target.checked; };
      $('#evCat', body).onclick = ev => { const bt = ev.target.closest('button'); if (!bt) return; cat = bt.dataset.v; $$('#evCat button', body).forEach(x => x.classList.toggle('on', x === bt)); };
      $('#evSave', body).onclick = async () => {
        const it = { id: e.id || '', title: $('#evT', body).value.trim(), date: $('#evD', body).value, endDate: $('#evE', body).value, allDay: $('#evAll', body).checked,
          startTime: $('#evS', body).value, endTime: $('#evEn', body).value, category: cat, repeat: $('#evR', body).value, alert: +$('#evA', body).value,
          location: $('#evL', body).value.trim(), notes: $('#evN', body).value.trim() };
        if (!it.title) return toast('Enter a title', 'err');
        const phone = $('#evPh', body).checked;
        try {
          await saveItem('event', it, 'Event saved');
          CAL.sel = it.date; const d = pd(it.date); CAL.y = d.getFullYear(); CAL.m = d.getMonth();
          closeSheet();
          if (here('#/calendar')) { viewCalendar(); icons(); }
          if (phone) addToPhone(Object.assign({}, it, { allDay: it.allDay || !it.startTime }));
        } catch (er) { toast(er.message, 'err'); }
      };
    });
  }

  FT.act({
    calMove: el => moveMonth(+el.dataset.v),
    calToday: () => { const d = new Date(); CAL.y = d.getFullYear(); CAL.m = d.getMonth(); CAL.sel = today(); viewCalendar(); icons(); },
    evNew: el => openEventForm({ date: el.dataset.d }),
    calFilter: () => {
      const on = calOn();
      sheet(`<h3>Show on calendar</h3><div class="menu">${Object.keys(CAL_TYPES).filter(k => isAdmin() || ['events', 'notes', 'invoices'].indexOf(k) < 0).map(k => `<div class="switch-row"><div><b>${CAL_TYPES[k][0]}</b></div><label class="switch"><input type="checkbox" data-k="${k}" ${on[k] ? 'checked' : ''}><span></span></label></div>`).join('')}</div>`, body => {
        $$('input[data-k]', body).forEach(i => i.onchange = () => { const o = calOn(); o[i.dataset.k] = i.checked; LS.set('calFilters', o); });
        const root = $('#sheet-root'); const mo = new MutationObserver(() => { if (!root.classList.contains('open')) { mo.disconnect(); if (here('#/calendar')) { viewCalendar(); icons(); } } }); mo.observe(root, { attributes: true });
      });
    },
    calExport: () => {
      const a = ymd(new Date(CAL.y, CAL.m, 1)), b = ymd(new Date(CAL.y, CAL.m + 1, 0));
      const items = calItems(a, b), on = calOn();
      sheet(`<h3>Add ${MON[CAL.m]} to phone calendar</h3><p class="sub">Creates one calendar file with alerts. Open it on the phone to import.</p>
        <div class="menu">${['holiday', 'festival', 'dues', 'follow', 'events', 'notes', 'invoices'].filter(k => on[k] && (isAdmin() || ['events', 'notes', 'invoices'].indexOf(k) < 0)).map(k => {
          const n = Object.values(items).reduce((s, l) => s + l.filter(x => x.type === k).length, 0);
          return `<div class="switch-row"><div><b>${CAL_TYPES[k][0]}</b><small>${n} item(s)</small></div><label class="switch"><input type="checkbox" data-k="${k}" ${n && k !== 'dues' ? 'checked' : ''} ${n ? '' : 'disabled'}><span></span></label></div>`;
        }).join('')}</div>
        <button class="btn primary block lg" id="cxGo" style="margin-top:12px">${ic('calendar-arrow-down')} Create calendar file</button>`, body => {
        $('#cxGo', body).onclick = () => {
          const want = $$('input[data-k]:checked', body).map(i => i.dataset.k), list = [];
          Object.keys(items).forEach(d => items[d].forEach(x => {
            if (want.indexOf(x.type) < 0) return;
            if (x.type === 'events') { if (d === x.e.date || x.e.repeat === 'None') list.push(Object.assign({}, x.e, { uid: x.e.id + d, date: d, endDate: '', repeat: 'None' })); return; }
            if (x.type === 'notes') { list.push({ title: x.title, date: d, startTime: x.time || '', allDay: !x.time, alert: 0, uid: 'n' + d + x.title }); return; }
            list.push({ title: (x.type === 'dues' ? 'Collect: ' : '') + x.title, date: d, allDay: true, alert: null, notes: x.sub, uid: x.type + d + x.title });
          }));
          if (!list.length) return toast('Nothing selected', 'err');
          exportIcs(list, 'FinTrack_' + MON[CAL.m] + '_' + CAL.y); closeSheet();
        };
      });
    }
  });

  /* =====================================================================
   * MY MONEY (personal income & expenses)
   * ===================================================================== */
  const DEF_PF = {
    accounts: [{ name: 'Cash', type: 'Cash', opening: 0 }, { name: 'Bank', type: 'Bank', opening: 0 }, { name: 'UPI / Wallet', type: 'Wallet', opening: 0 }],
    income: ['Salary', 'Freelance', 'Business', 'Interest', 'Rent received', 'Investments', 'Gift', 'Refund', 'Other income'],
    expense: ['Food', 'Groceries', 'Rent', 'Bills & recharge', 'Fuel', 'Travel', 'Shopping', 'Health', 'Education', 'EMI / Loan', 'Insurance', 'Entertainment', 'Family', 'Personal care', 'Gifts & donations', 'Investment', 'Other'],
    budgets: {}, recurring: [], goals: [], monthlyBudget: 0
  };
  const CAT_IC = { Salary: 'briefcase', Freelance: 'laptop', Business: 'store', Interest: 'percent', 'Rent received': 'house', Investments: 'trending-up', Gift: 'gift', Refund: 'undo-2', 'Other income': 'plus-circle',
    Food: 'utensils', Groceries: 'shopping-basket', Rent: 'house', 'Bills & recharge': 'zap', Fuel: 'fuel', Travel: 'bus', Shopping: 'shopping-bag', Health: 'heart-pulse', Education: 'graduation-cap',
    'EMI / Loan': 'landmark', Insurance: 'shield', Entertainment: 'clapperboard', Family: 'users', 'Personal care': 'sparkles', 'Gifts & donations': 'hand-heart', Investment: 'piggy-bank', Other: 'circle-ellipsis', Transfer: 'arrow-left-right' };
  const METHODS = ['Cash', 'UPI', 'Card', 'Bank', 'Other'];
  const MS = { month: mkey(today()), tab: 'overview', q: '', type: 'All', cat: '', hide: LS.get('pfHide', false) };
  const pf = () => { const c = Object.assign({}, DEF_PF, P().pfConfig || {}); ['accounts', 'income', 'expense', 'recurring', 'goals'].forEach(k => { if (!Array.isArray(c[k])) c[k] = DEF_PF[k]; }); c.budgets = c.budgets || {}; return c; };
  const money = v => (MS.hide ? '₹ ••••' : inr(v));
  const savePf = async (c, msg) => { await api('savePrivate', { key: 'PF_CONFIG', value: c }); if (msg) toast(msg); };

  function balances() {
    const c = pf(), bal = {};
    c.accounts.forEach(a => { bal[a.name] = num(a.opening); });
    P().money.forEach(t => {
      if (!(t.account in bal)) bal[t.account] = 0;
      if (t.type === 'Income') bal[t.account] += t.amount;
      else if (t.type === 'Expense') bal[t.account] -= t.amount;
      else { bal[t.account] -= t.amount; if (!(t.toAccount in bal)) bal[t.toAccount] = 0; bal[t.toAccount] += t.amount; }
    });
    return bal;
  }
  function monthStats(k) {
    const list = P().money.filter(t => mkey(t.date) === k);
    const inc = list.filter(t => t.type === 'Income'), exp = list.filter(t => t.type === 'Expense');
    const sum = l => l.reduce((s, t) => s + t.amount, 0);
    const byCat = l => { const m = {}; l.forEach(t => { m[t.category] = (m[t.category] || 0) + t.amount; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    const bySrc = l => { const m = {}; l.forEach(t => { const k2 = t.party || t.category; m[k2] = (m[k2] || 0) + t.amount; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
    return { list, income: sum(inc), expense: sum(exp), incCat: byCat(inc), expCat: byCat(exp), sources: bySrc(inc) };
  }

  function viewMoney(tab) {
    if (!adminOnly()) return;
    if (!S.priv) { loading('My money'); ensurePriv(true); return; }
    ensurePriv();
    if (tab) MS.tab = tab;
    setTop('My money', { back: '#/more', sub: 'Personal  |  not part of the business', actions: [[MS.hide ? 'eye-off' : 'eye', 'pfHide'], ['settings-2', 'nav:#/money-setup']] });
    const tabs = [['overview', 'Overview'], ['entries', 'Entries'], ['budgets', 'Budgets & goals']];
    const head = `<div class="tabs t3">${tabs.map(t => `<button class="${MS.tab === t[0] ? 'on' : ''}" data-act="pfTab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>
      <div class="month-sw"><button class="icon-btn" data-act="pfMonth" data-v="-1" aria-label="Previous month">${ic('chevron-left')}</button><b>${monthName(MS.month)}</b><button class="icon-btn" data-act="pfMonth" data-v="1" aria-label="Next month">${ic('chevron-right')}</button></div>`;
    const body = MS.tab === 'entries' ? moneyEntries() : MS.tab === 'budgets' ? moneyBudgets() : moneyOverview();
    view(head + body + `<div class="fab-row"><button class="btn primary" data-act="txAdd" data-v="Expense">${ic('minus-circle')} Expense</button><button class="btn outline" data-act="txAdd" data-v="Income">${ic('plus-circle')} Income</button><button class="btn outline" data-act="txAdd" data-v="Transfer" aria-label="Transfer">${ic('arrow-left-right')}</button></div>`);
    if (MS.tab === 'overview') drawMoneyCharts();
    if (MS.tab === 'entries') {
      const q = $('#txq'); q.oninput = () => { MS.q = q.value; $('#txList').innerHTML = txListHtml(); icons(); };
      $('#txCat').onchange = e => { MS.cat = e.target.value; $('#txList').innerHTML = txListHtml(); icons(); };
    }
  }

  function moneyOverview() {
    const st = monthStats(MS.month), prev = monthStats(mkey(addMonths(MS.month + '-01', -1))), c = pf(), bal = balances();
    const net = st.income - st.expense, rate = st.income ? Math.round(net / st.income * 100) : 0;
    const total = Object.values(bal).reduce((s, v) => s + v, 0);
    const recDue = c.recurring.filter(r => !P().money.some(t => mkey(t.date) === MS.month && String(t.tags || '').indexOf('rec:' + r.id) >= 0));
    const budgetTotal = num(c.monthlyBudget) || Object.values(c.budgets).reduce((s, v) => s + num(v), 0);
    const chg = (a, b) => b ? Math.round((a - b) / b * 100) : 0;
    return `<section class="hero pf-hero"><div class="hero-label">${ic('piggy-bank')} Saved in ${monthName(MS.month)}</div>
        <div class="hero-amt">${money(net)}</div><div class="hero-sub">${st.income ? rate + '% of income saved' : 'Add your income to see the savings rate'}</div>
        ${budgetTotal ? `<div class="hero-progress"><span style="width:${Math.min(100, st.expense / budgetTotal * 100)}%"></span></div><div class="hero-foot"><span>Spent ${money(st.expense)} of ${money(budgetTotal)} budget</span><span>${Math.round(st.expense / budgetTotal * 100)}%</span></div>` : ''}</section>
      <div class="card split"><div><label>${ic('arrow-down-left')} Income</label><b style="color:var(--green)">${money(st.income)}</b><small class="muted">${prev.income ? (chg(st.income, prev.income) >= 0 ? '+' : '') + chg(st.income, prev.income) + '% vs last month' : ''}</small></div>
        <div><label>${ic('arrow-up-right')} Expense</label><b style="color:var(--red)">${money(st.expense)}</b><small class="muted">${prev.expense ? (chg(st.expense, prev.expense) >= 0 ? '+' : '') + chg(st.expense, prev.expense) + '% vs last month' : ''}</small></div></div>
      ${recDue.length ? `<div class="card"><div class="card-h">${ic('repeat')} Regular entries for ${monthName(MS.month)}</div><div class="list">${recDue.map(r => `<div class="li"><div class="pi-ic ${r.type === 'Income' ? 'c-green' : 'c-red'}">${ic(CAT_IC[r.category] || 'repeat')}</div><div class="li-main"><b>${esc(r.name)}</b><small>${esc(r.category)}  |  day ${r.day}  |  ${esc(r.account)}</small></div><div class="li-end"><b>${money(r.amount)}</b><button class="btn sm primary" data-act="recAdd" data-id="${esc(r.id)}">Add</button></div></div>`).join('')}</div></div>` : ''}
      <div class="card"><div class="card-h">Accounts <small class="muted">${money(total)} total</small></div><div class="acc-grid">${Object.entries(bal).map(([n, v]) => `<div class="acc"><span class="pi-ic c-${/cash/i.test(n) ? 'green' : /bank/i.test(n) ? 'blue' : 'indigo'}">${ic(/cash/i.test(n) ? 'banknote' : /bank/i.test(n) ? 'landmark' : 'wallet')}</span><small>${esc(n)}</small><b style="${v < 0 ? 'color:var(--red)' : ''}">${money(v)}</b></div>`).join('')}</div></div>
      <div class="card"><div class="card-h">Income vs expense  |  6 months</div><div class="chart-box"><canvas id="pfBar"></canvas></div></div>
      ${st.expCat.length ? `<div class="card"><div class="card-h">Where the money went</div><div class="donut-wrap"><div class="donut-box"><canvas id="pfDonut"></canvas><div class="donut-center"><div><b>${MS.hide ? '••' : compact(st.expense)}</b><small>spent</small></div></div></div>
        <div class="legend">${st.expCat.slice(0, 6).map((e, i) => `<div><i style="background:${PAL[i % PAL.length]}"></i><span>${esc(e[0])}</span><b>${money(e[1])}</b></div>`).join('')}</div></div></div>` : ''}
      ${st.sources.length ? `<div class="card"><div class="card-h">Income sources</div>${st.sources.map(s => `<div class="bar-row"><div><span>${esc(s[0])}</span><b>${money(s[1])}</b></div><div class="progress green"><span style="width:${s[1] / st.income * 100}%"></span></div></div>`).join('')}</div>` : ''}
      <div class="card"><div class="card-h">Reports</div><div class="btn-grid"><button class="btn outline" data-act="pfPdf">${ic('file-text')} Month PDF</button><button class="btn outline" data-act="pfCsv">${ic('sheet')} Export CSV</button><button class="btn wa" data-act="pfWa">${ic('message-circle')} Summary</button><button class="btn outline" data-act="nav" data-to="#/money-setup">${ic('settings-2')} Setup</button></div></div>`;
  }
  const PAL = ['#0F766E', '#2563EB', '#DB2777', '#EA580C', '#7C3AED', '#0891B2', '#CA8A04', '#64748B'];

  function drawMoneyCharts() {
    if (!window.Chart) return;
    const css = getComputedStyle(document.documentElement), col = v => css.getPropertyValue(v).trim();
    const keys = [], inc = [], exp = [];
    for (let i = 5; i >= 0; i--) { const k = mkey(addMonths(MS.month + '-01', -i)); keys.push(MON[pd(k + '-01').getMonth()]); const s = monthStats(k); inc.push(s.income); exp.push(s.expense); }
    const bar = $('#pfBar');
    if (bar) S.charts.push(new Chart(bar, { type: 'bar', data: { labels: keys, datasets: [{ label: 'Income', data: inc, backgroundColor: col('--green'), borderRadius: 6, maxBarThickness: 18 }, { label: 'Expense', data: exp, backgroundColor: col('--red'), borderRadius: 6, maxBarThickness: 18 }] },
      options: { maintainAspectRatio: false, plugins: { legend: { labels: { color: col('--muted'), boxWidth: 10 } }, tooltip: { callbacks: { label: c => c.dataset.label + ': ' + money(c.raw) } } },
        scales: { x: { grid: { display: false }, ticks: { color: col('--muted') } }, y: { beginAtZero: true, grid: { color: col('--line') }, border: { display: false }, ticks: { color: col('--muted'), callback: v => (MS.hide ? '' : compact(v)), maxTicksLimit: 5 } } } } }));
    const st = monthStats(MS.month), dn = $('#pfDonut');
    if (dn) S.charts.push(new Chart(dn, { type: 'doughnut', data: { labels: st.expCat.map(e => e[0]), datasets: [{ data: st.expCat.map(e => e[1]), backgroundColor: st.expCat.map((_, i) => PAL[i % PAL.length]), borderWidth: 0 }] },
      options: { cutout: '72%', maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.label + ': ' + money(c.raw) } } } } }));
  }

  function txListHtml() {
    const q = MS.q.trim().toLowerCase();
    const list = P().money.filter(t => mkey(t.date) === MS.month && (MS.type === 'All' || t.type === MS.type) && (!MS.cat || t.category === MS.cat) &&
      (!q || (t.category + ' ' + t.party + ' ' + t.note + ' ' + t.tags + ' ' + t.account + ' ' + t.amount).toLowerCase().indexOf(q) >= 0))
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
    if (!list.length) return `<div class="card">${emptyState('receipt', 'No entries', 'Tap Expense or Income below to add one')}</div>`;
    const groups = {}; list.forEach(t => (groups[t.date] = groups[t.date] || []).push(t));
    return Object.keys(groups).map(d => {
      const g = groups[d], net = g.reduce((s, t) => s + (t.type === 'Income' ? t.amount : t.type === 'Expense' ? -t.amount : 0), 0);
      return `<div class="sec-title tx-day"><span>${fd(d)}  ·  ${DAYS[pd(d).getDay()].slice(0, 3)}</span><span style="color:${net >= 0 ? 'var(--green)' : 'var(--red)'}">${net >= 0 ? '+' : '-'}${money(Math.abs(net))}</span></div>
        <div class="card"><div class="list">${g.map(t => `<button class="li" data-act="txEdit" data-id="${esc(t.id)}"><div class="pi-ic ${t.type === 'Income' ? 'c-green' : t.type === 'Expense' ? 'c-red' : 'c-blue'}">${ic(CAT_IC[t.category] || 'circle-ellipsis')}</div>
          <div class="li-main"><b>${esc(t.type === 'Transfer' ? t.account + ' → ' + t.toAccount : t.category)}${t.receiptId ? ' <span class="clip">' + ic('paperclip') + '</span>' : ''}</b><small>${esc([t.party, t.note].filter(Boolean).join('  |  ') || t.account)}</small></div>
          <div class="li-end"><b style="color:${t.type === 'Income' ? 'var(--green)' : t.type === 'Expense' ? 'var(--red)' : 'var(--blue)'}">${t.type === 'Income' ? '+' : t.type === 'Expense' ? '-' : ''}${money(t.amount)}</b><small>${esc(t.method || t.account)}</small></div></button>`).join('')}</div></div>`;
    }).join('');
  }

  function moneyEntries() {
    const c = pf(), st = monthStats(MS.month);
    return `<div class="searchbar">${ic('search')}<input id="txq" type="search" placeholder="Search category, person, note" value="${esc(MS.q)}"></div>
      <div class="fchips">${['All', 'Income', 'Expense', 'Transfer'].map(t => `<button class="fchip ${MS.type === t ? 'on' : ''}" data-act="pfType" data-v="${t}">${t}</button>`).join('')}</div>
      <div class="sortbar"><span>${st.list.length} entries  |  ${money(st.income - st.expense)} net</span><select id="txCat"><option value="">All categories</option>${c.income.concat(c.expense).map(x => `<option ${x === MS.cat ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div id="txList">${txListHtml()}</div>`;
  }

  function moneyBudgets() {
    const c = pf(), st = monthStats(MS.month), spent = {}; st.expCat.forEach(e => { spent[e[0]] = e[1]; });
    const cats = c.expense.filter(x => num(c.budgets[x]) > 0);
    return `<div class="card"><div class="card-h">Budgets for ${monthName(MS.month)} <button class="link-btn" data-act="nav" data-to="#/money-setup">${ic('pencil')} Edit</button></div>
        ${cats.length ? cats.map(x => { const b = num(c.budgets[x]), s = spent[x] || 0, p = Math.round(s / b * 100); return `<div class="bar-row"><div><span>${ic(CAT_IC[x] || 'circle')} ${esc(x)}</span><b style="${p > 100 ? 'color:var(--red)' : ''}">${money(s)} / ${money(b)}</b></div><div class="progress ${p > 100 ? 'red' : p > 80 ? '' : 'green'}"><span style="width:${Math.min(100, p)}%"></span></div><small class="muted">${p > 100 ? 'Over by ' + money(s - b) : money(b - s) + ' left'}</small></div>`; }).join('')
          : emptyState('target', 'No budgets yet', 'Set a monthly limit for categories in Setup')}</div>
      <div class="card"><div class="card-h">Savings goals <button class="link-btn" data-act="goalNew">${ic('plus')} Goal</button></div>
        ${c.goals.length ? c.goals.map(g => { const p = g.target ? Math.min(100, Math.round(num(g.saved) / num(g.target) * 100)) : 0; const left = g.date ? Math.max(1, Math.ceil((pd(g.date) - pd(today())) / (30.4 * 86400000))) : 0;
          return `<div class="goal"><div class="goal-top"><b>${esc(g.name)}</b><span>${p}%</span></div><div class="progress green"><span style="width:${p}%"></span></div>
            <small class="muted">${money(g.saved)} of ${money(g.target)}${g.date ? '  |  by ' + fd(g.date) + (num(g.target) > num(g.saved) ? '  |  save ' + money((num(g.target) - num(g.saved)) / left) + ' a month' : '') : ''}</small>
            <div class="btn-row" style="margin-top:8px"><button class="btn sm outline" data-act="goalAdd" data-id="${esc(g.id)}">${ic('plus')} Add money</button><button class="btn sm outline" data-act="goalEdit" data-id="${esc(g.id)}">${ic('pencil')} Edit</button></div></div>`; }).join('')
          : emptyState('trophy', 'No goals yet', 'e.g. Emergency fund, new bike, gold')}</div>`;
  }

  function openTx(t, type) {
    const c = pf(), isNew = !t;
    t = Object.assign({ type: type || 'Expense', amount: '', date: today(), category: '', account: c.accounts[0] ? c.accounts[0].name : 'Cash', toAccount: '', party: '', method: 'UPI', note: '', tags: '' }, t || {});
    const parties = Array.from(new Set(P().money.map(x => x.party).filter(Boolean))).slice(0, 200);
    sheet(`<h3>${isNew ? 'Add entry' : 'Edit entry'}</h3>
      <div class="seg tx-type" id="txT">${['Expense', 'Income', 'Transfer'].map(x => `<button type="button" data-v="${x}" class="${x === t.type ? 'on' : ''}">${x}</button>`).join('')}</div>
      <div class="amt-input"><span>₹</span><input id="txA" type="number" inputmode="decimal" step="any" min="0" value="${esc(t.amount)}" placeholder="0"></div>
      <div id="txCats" class="cat-grid"></div>
      <div class="grid2"><div class="fld"><label>Date</label><div class="inp"><input id="txD" type="date" value="${esc(t.date)}"></div></div>
        <div class="fld"><label id="txAccL">Account</label><div class="inp"><select id="txAcc">${c.accounts.map(a => `<option ${a.name === t.account ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div></div>
      <div class="fld" id="txToW"><label>To account</label><div class="inp"><select id="txTo">${c.accounts.map(a => `<option ${a.name === t.toAccount ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div>
      <div class="fld" id="txPW"><label id="txPL">Paid to</label><div class="inp"><input id="txP" list="txPList" maxlength="120" value="${esc(t.party)}"></div><datalist id="txPList">${parties.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>
      <label class="fl">Method</label><div class="seg wrap" id="txM">${METHODS.map(m => `<button type="button" data-v="${m}" class="${m === t.method ? 'on' : ''}">${m}</button>`).join('')}</div>
      <div class="fld"><label>Note</label><div class="inp"><input id="txN" maxlength="500" value="${esc(t.note)}"></div></div>
      <div class="fld"><label>Tags</label><div class="inp"><input id="txG" maxlength="200" value="${esc(t.tags)}" placeholder="e.g. trip, home"></div></div>
      <div class="rcpt-row" id="txR"></div>
      <button class="btn primary block lg" id="txSave">${ic('check')} Save</button>
      ${!isNew ? `<div class="btn-grid" style="margin-top:10px"><button class="btn outline" id="txDup">${ic('copy-plus')} Duplicate</button><button class="btn danger" id="txDel">${ic('trash-2')} Delete</button></div>` : ''}`, body => {
      let type2 = t.type, cat = t.category, method = t.method, rcpt = t.receiptId || '', rcptNew = '';
      const drawR = () => {
        $('#txR', body).innerHTML = rcptNew ? `<img src="${rcptNew}" alt="Receipt"><div><b>Receipt photo ready</b><small>Saved with the entry</small><button type="button" class="link-btn" data-r="drop">${ic('x')} Remove</button></div>`
          : rcpt ? `<span class="rc-ic">${ic('paperclip')}</span><div><b>Receipt attached</b><button type="button" class="link-btn" data-r="view">${ic('eye')} View</button> <button type="button" class="link-btn" data-r="drop">${ic('x')} Remove</button></div>`
          : `<label class="btn sm outline">${ic('camera')} Attach receipt photo<input type="file" accept="image/*" id="txFile" hidden></label><small class="muted">Bill, invoice or payment screenshot</small>`;
        icons();
        const f = $('#txFile', body);
        if (f) f.onchange = async e => { const file = e.target.files[0]; if (!file) return; try { rcptNew = await FT.photoData(file); drawR(); } catch (er) { toast(er.message, 'err'); } };
      };
      $('#txR', body).onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; if (b.dataset.r === 'view') FT.viewFile(rcpt, 'Receipt'); else { if (rcptNew) rcptNew = ''; else rcpt = ''; drawR(); } };
      drawR();
      const saveR = async () => {
        if (rcptNew) { const r = await api('saveFile', { kind: 'receipt', refId: t.id || '', name: 'receipt', data: rcptNew }); return r.id; }
        if (!rcpt && t.receiptId) { try { await api('deleteFile', { id: t.receiptId }, { silent: true }); } catch (e) {} }
        return rcpt;
      };
      const drawCats = () => {
        const list = type2 === 'Income' ? c.income : c.expense;
        if (list.indexOf(cat) < 0) cat = type2 === 'Transfer' ? 'Transfer' : '';
        $('#txCats', body).hidden = type2 === 'Transfer';
        $('#txCats', body).innerHTML = list.map(x => `<button type="button" data-v="${esc(x)}" class="${x === cat ? 'on' : ''}">${ic(CAT_IC[x] || 'circle-ellipsis')}<span>${esc(x)}</span></button>`).join('');
        $('#txToW', body).hidden = type2 !== 'Transfer'; $('#txPW', body).hidden = type2 === 'Transfer';
        $('#txPL', body).textContent = type2 === 'Income' ? 'Received from (source)' : 'Paid to';
        $('#txAccL', body).textContent = type2 === 'Transfer' ? 'From account' : type2 === 'Income' ? 'Into account' : 'From account';
        icons();
      };
      $('#txT', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; type2 = b.dataset.v; $$('#txT button', body).forEach(x => x.classList.toggle('on', x === b)); drawCats(); };
      $('#txCats', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; cat = b.dataset.v; $$('#txCats button', body).forEach(x => x.classList.toggle('on', x === b)); };
      $('#txM', body).onclick = e => { const b = e.target.closest('button'); if (!b) return; method = b.dataset.v; $$('#txM button', body).forEach(x => x.classList.toggle('on', x === b)); };
      const item = () => ({ type: type2, amount: num($('#txA', body).value), date: $('#txD', body).value, category: cat || (type2 === 'Income' ? 'Other income' : 'Other'), account: $('#txAcc', body).value,
        toAccount: $('#txTo', body).value, party: $('#txP', body).value.trim(), method, note: $('#txN', body).value.trim(), tags: $('#txG', body).value.trim() });
      $('#txSave', body).onclick = async () => {
        const it = item();
        if (it.amount <= 0) return toast('Enter the amount', 'err');
        if (type2 !== 'Transfer' && !cat) return toast('Choose a category', 'err');
        try { it.receiptId = await saveR(); await saveItem('txn', Object.assign(it, { id: isNew ? '' : t.id }), 'Saved'); closeSheet(); MS.month = mkey(it.date); viewMoney(); icons(); } catch (e) { toast(e.message, 'err'); }
      };
      const dup = $('#txDup', body); if (dup) dup.onclick = async () => { try { await saveItem('txn', Object.assign(item(), { id: '', date: today() }), 'Copied to today'); closeSheet(); viewMoney(); icons(); } catch (e) { toast(e.message, 'err'); } };
      const del = $('#txDel', body); if (del) del.onclick = async () => { try { if (await delItem('txn', t.id, 'entry')) { viewMoney(); icons(); } } catch (e) { toast(e.message, 'err'); } };
      drawCats();
      if (isNew) setTimeout(() => $('#txA', body).focus(), 60);
    });
  }

  function viewMoneySetup() {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Money setup'); ensurePriv(true); return; }
    const c = JSON.parse(JSON.stringify(pf()));
    setTop('Money setup', { back: '#/money', sub: 'Accounts, categories, budgets' });
    view(`<div class="form-sec editing"><div class="sec-t">${ic('wallet')} Accounts & opening balance</div><div id="accL"></div><button class="btn sm outline" id="accAdd">${ic('plus')} Add account</button></div>
      <div class="form-sec"><div class="sec-t">${ic('target')} Monthly budgets</div>
        <div class="fld"><label>Total monthly budget (optional)</label><div class="inp has-pre"><span class="pre">₹</span><input id="mBud" type="number" inputmode="decimal" value="${esc(c.monthlyBudget || '')}" placeholder="Sum of categories"></div></div>
        <div id="budL" class="bud-grid">${c.expense.map(x => `<div class="fld"><label>${esc(x)}</label><div class="inp has-pre"><span class="pre">₹</span><input type="number" inputmode="decimal" data-b="${esc(x)}" value="${esc(c.budgets[x] || '')}" placeholder="No limit"></div></div>`).join('')}</div></div>
      <div class="form-sec"><div class="sec-t">${ic('repeat')} Regular monthly entries</div><p class="small muted" style="margin-top:-6px">Salary, rent, EMI, subscriptions. They show on the overview each month with an Add button.</p><div id="recL"></div><button class="btn sm outline" id="recAdd2">${ic('plus')} Add regular entry</button></div>
      <div class="form-sec"><div class="sec-t">${ic('tags')} Categories</div>
        <div class="fld"><label>Income categories (one per line)</label><div class="inp"><textarea id="cInc" rows="5">${esc(c.income.join('\n'))}</textarea></div></div>
        <div class="fld"><label>Expense categories (one per line)</label><div class="inp"><textarea id="cExp" rows="8">${esc(c.expense.join('\n'))}</textarea></div></div></div>
      <button class="btn primary block lg" id="pfSave">${ic('check')} Save setup</button>`);
    const accs = () => { $('#accL').innerHTML = c.accounts.map((a, i) => `<div class="grid2 acc-row" data-i="${i}"><div class="fld"><label>Name</label><div class="inp"><input data-k="name" value="${esc(a.name)}" maxlength="40"></div></div><div class="fld"><label>Opening balance</label><div class="inp has-pre"><span class="pre">₹</span><input data-k="opening" type="number" inputmode="decimal" value="${esc(a.opening)}"></div></div>${c.accounts.length > 1 ? `<button class="mini wide danger" data-rm="${i}">${ic('x')} Remove</button>` : ''}</div>`).join(''); icons(); };
    const recs = () => { $('#recL').innerHTML = c.recurring.map((r, i) => `<div class="rec-row" data-i="${i}"><div class="grid2"><div class="fld"><label>Name</label><div class="inp"><input data-k="name" value="${esc(r.name)}" placeholder="e.g. Salary"></div></div><div class="fld"><label>Amount</label><div class="inp has-pre"><span class="pre">₹</span><input data-k="amount" type="number" value="${esc(r.amount)}"></div></div></div>
      <div class="grid2"><div class="fld"><label>Type</label><div class="inp"><select data-k="type">${['Expense', 'Income'].map(x => `<option ${x === r.type ? 'selected' : ''}>${x}</option>`).join('')}</select></div></div><div class="fld"><label>Category</label><div class="inp"><select data-k="category">${(r.type === 'Income' ? c.income : c.expense).map(x => `<option ${x === r.category ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div></div></div>
      <div class="grid2"><div class="fld"><label>Day of month</label><div class="inp"><input data-k="day" type="number" min="1" max="28" value="${esc(r.day)}"></div></div><div class="fld"><label>Account</label><div class="inp"><select data-k="account">${c.accounts.map(a => `<option ${a.name === r.account ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div></div>
      <button class="mini wide danger" data-rm="${i}">${ic('x')} Remove</button></div>`).join(''); icons(); };
    $('#accL').oninput = e => { const r = e.target.closest('.acc-row'); if (r) c.accounts[+r.dataset.i][e.target.dataset.k] = e.target.dataset.k === 'opening' ? num(e.target.value) : e.target.value.trim(); };
    $('#accL').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { c.accounts.splice(+b.dataset.rm, 1); accs(); } };
    $('#accAdd').onclick = () => { c.accounts.push({ name: 'Account ' + (c.accounts.length + 1), type: 'Other', opening: 0 }); accs(); };
    $('#recL').onchange = $('#recL').oninput = e => { const r = e.target.closest('.rec-row'); if (!r) return; const k = e.target.dataset.k, rec = c.recurring[+r.dataset.i]; rec[k] = k === 'amount' || k === 'day' ? num(e.target.value) : e.target.value; if (k === 'type' && e.type === 'change') { rec.category = (rec.type === 'Income' ? c.income : c.expense)[0]; recs(); } };
    $('#recL').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { c.recurring.splice(+b.dataset.rm, 1); recs(); } };
    $('#recAdd2').onclick = () => { c.recurring.push({ id: uid(), name: '', type: 'Expense', amount: 0, category: c.expense[0], day: 1, account: c.accounts[0].name }); recs(); };
    $('#pfSave').onclick = async () => {
      const lines = id => $(id).value.split('\n').map(x => x.trim()).filter(Boolean).slice(0, 60);
      c.income = lines('#cInc'); c.expense = lines('#cExp');
      if (!c.income.length || !c.expense.length) return toast('Keep at least one income and one expense category', 'err');
      const names = c.accounts.map(a => a.name);
      if (names.some(n => !n) || new Set(names).size !== names.length) return toast('Account names must be filled in and different', 'err');
      c.budgets = {}; $$('[data-b]').forEach(i => { if (num(i.value) > 0) c.budgets[i.dataset.b] = num(i.value); });
      c.monthlyBudget = num($('#mBud').value);
      c.recurring = c.recurring.filter(r => r.name && r.amount > 0).map(r => Object.assign(r, { day: Math.max(1, Math.min(28, Math.round(r.day) || 1)) }));
      try { await savePf(c, 'Setup saved'); location.hash = '#/money'; } catch (e) { toast(e.message, 'err'); }
    };
    accs(); recs();
  }

  function goalForm(g) {
    g = Object.assign({ id: uid(), name: '', target: '', saved: 0, date: '' }, g || {});
    sheet(`<h3>${g.name ? 'Edit goal' : 'New goal'}</h3>
      <div class="fld"><label>Goal name</label><div class="inp"><input id="gN" value="${esc(g.name)}" maxlength="60" placeholder="e.g. Emergency fund"></div></div>
      <div class="grid2"><div class="fld"><label>Target amount</label><div class="inp has-pre"><span class="pre">₹</span><input id="gT" type="number" value="${esc(g.target)}"></div></div><div class="fld"><label>Saved so far</label><div class="inp has-pre"><span class="pre">₹</span><input id="gS" type="number" value="${esc(g.saved)}"></div></div></div>
      <div class="fld"><label>Target date (optional)</label><div class="inp"><input id="gD" type="date" value="${esc(g.date)}"></div></div>
      <button class="btn primary block" id="gSave">${ic('check')} Save goal</button>${g.name ? `<button class="btn danger block" id="gDel" style="margin-top:8px">${ic('trash-2')} Remove goal</button>` : ''}`, body => {
      const c = pf();
      $('#gSave', body).onclick = async () => {
        const n = { id: g.id, name: $('#gN', body).value.trim(), target: num($('#gT', body).value), saved: num($('#gS', body).value), date: $('#gD', body).value };
        if (!n.name || n.target <= 0) return toast('Enter a name and target', 'err');
        const i = c.goals.findIndex(x => x.id === g.id); if (i >= 0) c.goals[i] = n; else c.goals.push(n);
        try { await savePf(c, 'Goal saved'); closeSheet(); viewMoney('budgets'); icons(); } catch (e) { toast(e.message, 'err'); }
      };
      const d = $('#gDel', body); if (d) d.onclick = async () => { c.goals = c.goals.filter(x => x.id !== g.id); try { await savePf(c, 'Goal removed'); closeSheet(); viewMoney('budgets'); icons(); } catch (e) { toast(e.message, 'err'); } };
    });
  }

  function moneyCsv() {
    const rows = P().money.slice().sort((a, b) => a.date.localeCompare(b.date));
    if (!rows.length) return toast('Nothing to export', 'err');
    const keys = ['date', 'type', 'amount', 'category', 'account', 'toAccount', 'party', 'method', 'note', 'tags'];
    const q = v => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    downloadBlob(new Blob(['\ufeff' + [keys.join(',')].concat(rows.map(r => keys.map(k => q(r[k])).join(','))).join('\n')], { type: 'text/csv;charset=utf-8' }), `my_money_${today()}.csv`);
  }

  function moneyPdf() {
    if (!window.jspdf) return toast('PDF library failed to load', 'err');
    const st = monthStats(MS.month), bal = balances();
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth();
    const rs = n => 'Rs. ' + nf.format(r2(n));
    doc.setFillColor(0, 105, 92); doc.rect(0, 0, W, 26, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Personal money report', 14, 12);
    doc.setFontSize(10); doc.setFont('helvetica', 'normal'); doc.text(monthName(MS.month) + '  |  private', 14, 19);
    doc.setTextColor(30, 41, 59);
    doc.autoTable({ startY: 32, theme: 'grid', head: [['Income', 'Expense', 'Saved', 'Savings rate']], body: [[rs(st.income), rs(st.expense), rs(st.income - st.expense), st.income ? Math.round((st.income - st.expense) / st.income * 100) + '%' : '-']], headStyles: { fillColor: [0, 105, 92] }, styles: { fontSize: 10, halign: 'center' } });
    const yS = doc.lastAutoTable.finalY + 6;
    doc.autoTable({ startY: yS, head: [['Expense category', 'Amount', '%']], body: st.expCat.map(e => [e[0], rs(e[1]), Math.round(e[1] / (st.expense || 1) * 100) + '%']), headStyles: { fillColor: [220, 38, 38] }, styles: { fontSize: 9 }, margin: { right: W / 2 + 2 } });
    const y1 = doc.lastAutoTable.finalY;
    doc.autoTable({ startY: yS, head: [['Income source', 'Amount']], body: st.sources.map(e => [e[0], rs(e[1])]), headStyles: { fillColor: [21, 128, 61] }, styles: { fontSize: 9 }, margin: { left: W / 2 + 2 } });
    const y2 = doc.lastAutoTable.finalY;
    doc.autoTable({ startY: Math.max(y1, y2) + 6, head: [['Account', 'Balance today']], body: Object.entries(bal).map(([n, v]) => [n, rs(v)]), headStyles: { fillColor: [37, 99, 235] }, styles: { fontSize: 9 } });
    doc.autoTable({ startY: doc.lastAutoTable.finalY + 6, head: [['Date', 'Type', 'Category', 'Account', 'Party / note', 'Amount']],
      body: st.list.slice().sort((a, b) => a.date.localeCompare(b.date)).map(t => [fd(t.date), t.type, t.category, t.type === 'Transfer' ? t.account + ' > ' + t.toAccount : t.account, String([t.party, t.note].filter(Boolean).join(' | ')).replace(/[^\x20-\x7E]/g, ''), rs(t.amount)]),
      headStyles: { fillColor: [51, 65, 85] }, styles: { fontSize: 8 }, columnStyles: { 5: { halign: 'right' } } });
    const fname = `My_Money_${MS.month}.pdf`;
    shareSheet({ doc, filename: fname, text: moneySummary(), phone: '', email: '' });
  }
  function moneySummary() {
    const st = monthStats(MS.month);
    return `My money - ${monthName(MS.month)}\nIncome: ${inr(st.income)}\nExpense: ${inr(st.expense)}\nSaved: ${inr(st.income - st.expense)}\n\nTop spending:\n` + st.expCat.slice(0, 5).map(e => `- ${e[0]}: ${inr(e[1])}`).join('\n');
  }

  FT.act({
    pfTab: el => { MS.tab = el.dataset.v; viewMoney(); icons(); },
    pfMonth: el => { MS.month = mkey(addMonths(MS.month + '-01', +el.dataset.v)); viewMoney(); icons(); },
    pfType: el => { MS.type = el.dataset.v; $$('.fchips .fchip').forEach(b => b.classList.toggle('on', b === el)); $('#txList').innerHTML = txListHtml(); icons(); },
    pfHide: () => { MS.hide = !MS.hide; LS.set('pfHide', MS.hide); viewMoney(); icons(); },
    txAdd: el => openTx(null, el.dataset.v),
    txEdit: el => { const t = P().money.find(x => x.id === el.dataset.id); if (t) openTx(t); },
    recAdd: async el => {
      const r = pf().recurring.find(x => x.id === el.dataset.id); if (!r) return;
      const [y, m] = MS.month.split('-').map(Number), d = ymd(new Date(y, m - 1, Math.min(r.day, 28)));
      try { await saveItem('txn', { type: r.type, amount: r.amount, date: d > today() && MS.month === mkey(today()) ? today() : d, category: r.category, account: r.account, party: r.name, method: 'Bank', note: 'Regular: ' + r.name, tags: 'rec:' + r.id }, r.name + ' added'); viewMoney(); icons(); } catch (e) { toast(e.message, 'err'); }
    },
    goalNew: () => goalForm(),
    goalEdit: el => goalForm(pf().goals.find(g => g.id === el.dataset.id)),
    goalAdd: el => {
      const c = pf(), g = c.goals.find(x => x.id === el.dataset.id); if (!g) return;
      sheet(`<h3>Add to ${esc(g.name)}</h3><div class="amt-input"><span>₹</span><input id="gA" type="number" inputmode="decimal"></div><button class="btn primary block" id="gGo">${ic('check')} Add</button>`, body => {
        setTimeout(() => $('#gA', body).focus(), 50);
        $('#gGo', body).onclick = async () => { const a = num($('#gA', body).value); if (!a) return; g.saved = r2(num(g.saved) + a); try { await savePf(c, 'Added ' + inr(a)); closeSheet(); viewMoney('budgets'); icons(); } catch (e) { toast(e.message, 'err'); } };
      });
    },
    pfCsv: () => moneyCsv(),
    pfPdf: () => { try { moneyPdf(); } catch (e) { toast(e.message, 'err'); } },
    pfWa: () => window.open(waLink('', moneySummary()), '_blank')
  });

  /* =====================================================================
   * INVOICES
   * ===================================================================== */
  const IS = { q: '', f: 'All' };
  const prof = () => Object.assign({ name: 'Krishna Teja', brand: '', tagline: 'Freelance Services', prefix: 'INV-', color: '#0F766E', showQr: true }, P().invProfile || {});
  // The big highlighted name on invoices: the brand if one is set, otherwise the person's name.
  const brandOf = p => String(p.brand || '').trim() || p.name || 'Krishna Teja';
  const INV_COLORS = ['#0F766E', '#1D4ED8', '#7C3AED', '#BE123C', '#C2410C', '#0F172A', '#047857', '#B45309'];
  const validHex = c => /^#[0-9a-f]{6}$/i.test(String(c || ''));
  const invItems = v => { try { return Array.isArray(v.items) ? v.items : JSON.parse(v.items || '[]'); } catch (e) { return []; } };
  // Same formula as invoiceTotals_ in Code.gs.
  function invTotals(items, taxMode, discountType, discountValue) {
    let sub = 0; items.forEach(i => { sub += num(i.q) * num(i.r); }); sub = r2(sub);
    const dv = Math.max(0, num(discountValue));
    const disc = r2(Math.min(sub, discountType === '%' ? sub * Math.min(dv, 100) / 100 : dv));
    const ratio = sub ? (sub - disc) / sub : 0;
    let tax = 0; if (taxMode !== 'None') items.forEach(i => { tax += num(i.q) * num(i.r) * ratio * num(i.t) / 100; }); tax = r2(tax);
    return { subtotal: sub, discount: disc, tax, total: r2(sub - disc + tax) };
  }
  const invDue = v => Math.max(0, r2(v.total - v.paid));
  const invOver = v => (v.status === 'Unpaid' || v.status === 'Partly paid') && v.dueDate && v.dueDate < today();
  const INV_CLS = { Paid: 'st-completed', Unpaid: 'st-due', 'Partly paid': 'st-active', Draft: 'st-muted', Cancelled: 'st-overdue' };
  const invPill = v => `<span class="pill ${invOver(v) ? 'st-overdue' : INV_CLS[v.status] || 'st-muted'}">${esc(invOver(v) ? 'Overdue' : v.status)}</span>`;

  function viewInvoices() {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Invoices'); ensurePriv(true); return; }
    ensurePriv();
    const all = P().invoices, fy = (() => { const d = new Date(); const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return [y + '-04-01', (y + 1) + '-03-31', y]; })();
    const inFy = all.filter(v => v.date >= fy[0] && v.date <= fy[1] && v.status !== 'Cancelled' && v.status !== 'Draft');
    const billed = inFy.reduce((s, v) => s + v.total, 0), got = inFy.reduce((s, v) => s + v.paid, 0);
    const pending = all.filter(v => v.status === 'Unpaid' || v.status === 'Partly paid').reduce((s, v) => s + invDue(v), 0);
    setTop('Invoices', { back: '#/more', sub: brandOf(prof()), actions: [['palette', 'nav:#/invoice-profile']] });
    view(`<section class="hero inv-hero"><div class="hero-label">${ic('receipt-text')} To receive</div><div class="hero-amt">${inr(pending)}</div>
        <div class="hero-sub">FY ${fy[2]}-${String(fy[2] + 1).slice(2)}: billed ${inr(billed)}  |  received ${inr(got)}</div></section>
      ${FT.workChips ? FT.workChips('invoices') : ''}
      <div class="searchbar">${ic('search')}<input id="iq" type="search" placeholder="Search client, number, item" value="${esc(IS.q)}"></div>
      <div class="fchips">${['All', 'Unpaid', 'Overdue', 'Paid', 'Draft'].map(f => `<button class="fchip ${IS.f === f ? 'on' : ''}" data-act="invF" data-v="${f}">${f}</button>`).join('')}</div>
      <div id="ilist"></div>
      <div class="fab-row"><button class="btn primary" data-act="nav" data-to="#/invoice-edit/new">${ic('file-plus')} New invoice</button><button class="btn outline" data-act="nav" data-to="#/invoice-profile">${ic('palette')} Brand & details</button></div>`);
    $('#iq').oninput = e => { IS.q = e.target.value; renderInv(); };
    renderInv();
  }
  function renderInv() {
    const q = IS.q.trim().toLowerCase();
    const list = P().invoices.filter(v => (IS.f === 'All' || (IS.f === 'Overdue' ? invOver(v) : IS.f === 'Unpaid' ? (v.status === 'Unpaid' || v.status === 'Partly paid') : v.status === IS.f)) &&
      (!q || (v.number + ' ' + v.clientName + ' ' + v.clientCompany + ' ' + invItems(v).map(i => i.d).join(' ')).toLowerCase().indexOf(q) >= 0))
      .sort((a, b) => (b.date + b.number).localeCompare(a.date + a.number));
    $('#ilist').innerHTML = list.length ? `<div class="card"><div class="list">${list.map(v => `<button class="li" data-act="nav" data-to="#/invoice/${esc(v.id)}">${FT.avatar(v.clientName, 'sm')}
      <div class="li-main"><b>${esc(v.clientName)}</b><small>${esc(v.number)}  |  ${fds(v.date)}${v.dueDate ? '  |  due ' + fds(v.dueDate) : ''}</small></div>
      <div class="li-end"><b>${inr(v.total)}</b>${invPill(v)}</div></button>`).join('')}</div></div>`
      : `<div class="card">${emptyState('receipt-text', 'No invoices', 'Create a professional PDF invoice in a minute')}</div>`;
    icons();
  }

  function viewInvoice(id) {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Invoice'); ensurePriv(true); return; }
    const v = P().invoices.find(x => x.id === id);
    if (!v) { setTop('Invoice', { back: '#/invoices' }); view(`<div class="card">${emptyState('receipt-text', 'Invoice not found', '')}</div>`); return; }
    const items = invItems(v);
    setTop(v.number, { back: '#/invoices', sub: v.clientName, actions: [['pencil', 'nav:#/invoice-edit/' + v.id]] });
    view(`${brandStrip()}<div class="card inv-sum"><div class="inv-top"><div>${invPill(v)}<h2>${inr(v.total)}</h2><small class="muted">${fd(v.date)}${v.dueDate ? '  ·  due ' + fd(v.dueDate) + ' (' + rel(v.dueDate) + ')' : ''}</small></div>
        ${invDue(v) && v.status !== 'Cancelled' ? `<div class="inv-due"><small>Balance due</small><b>${inr(invDue(v))}</b></div>` : ''}</div>
        ${v.quoteId || v.recurringId || v.projectId ? `<div class="inv-links">${v.quoteId ? `<a href="#/quote/${esc(v.quoteId)}">${ic('file-text')} From quotation</a>` : ''}${v.recurringId ? `<a href="#/recurring">${ic('repeat')} Recurring</a>` : ''}${v.projectId && P().projects.find(x => x.id === v.projectId) ? `<a href="#/project/${esc(v.projectId)}">${ic('kanban')} ${esc(P().projects.find(x => x.id === v.projectId).name)}</a>` : ''}</div>` : ''}
        <dl class="kv"><div><dt>Client</dt><dd>${esc(v.clientName)}</dd></div>${v.clientCompany ? `<div><dt>Company</dt><dd>${esc(v.clientCompany)}</dd></div>` : ''}${v.clientPhone ? `<div><dt>Phone</dt><dd>${esc(v.clientPhone)}</dd></div>` : ''}${v.clientEmail ? `<div><dt>Email</dt><dd>${esc(v.clientEmail)}</dd></div>` : ''}
          <div><dt>Received</dt><dd>${inr(v.paid)}${v.paidDate ? ' on ' + fd(v.paidDate) : ''}</dd></div><div><dt>Tax</dt><dd>${esc(v.taxMode)}  ${inr(v.tax)}</dd></div></dl>
        <div class="inv-items">${items.map(i => `<div><span>${esc(i.d)}<small>${nf.format(i.q)} ${esc(i.u || '')} × ${inr(i.r)}${v.taxMode !== 'None' && i.t ? '  +' + i.t + '% GST' : ''}</small></span><b>${inr(i.q * i.r)}</b></div>`).join('')}</div></div>
      <button class="btn primary block lg" data-act="invPdf" data-id="${esc(v.id)}">${ic('share-2')} Share PDF (WhatsApp, email, SMS)</button>
      <div class="btn-grid" style="margin-top:10px">
        ${invDue(v) && v.status !== 'Cancelled' ? `<button class="btn outline" data-act="invPaid" data-id="${esc(v.id)}">${ic('badge-indian-rupee')} Record payment</button>` : ''}
        <button class="btn wa" data-act="invWa" data-id="${esc(v.id)}">${ic('message-circle')} WhatsApp text</button>
        <button class="btn outline" data-act="invDup" data-id="${esc(v.id)}">${ic('copy-plus')} Duplicate</button>
        <button class="btn outline" data-act="invRem" data-id="${esc(v.id)}">${ic('bell-ring')} Due reminder</button>
        <button class="btn outline" data-act="recFromInv" data-id="${esc(v.id)}">${ic('repeat')} Make recurring</button>
        <button class="btn outline" data-act="nav" data-to="#/client/${encodeURIComponent(v.clientName)}">${ic('user-round')} Client statement</button>
        ${v.status === 'Draft' ? `<button class="btn outline" data-act="invFinal" data-id="${esc(v.id)}">${ic('check-check')} Mark final</button>` : ''}
        ${v.status !== 'Cancelled' && v.status !== 'Paid' ? `<button class="btn outline" data-act="invCancel" data-id="${esc(v.id)}">${ic('ban')} Cancel</button>` : ''}
        <button class="btn danger" data-act="invDel" data-id="${esc(v.id)}">${ic('trash-2')} Delete</button>
      </div>`);
  }

  // mode: 'invoice' (default), 'quote', or 'recurring' (edits the template of a recurring invoice).
  function viewInvoiceEdit(id, mode) {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Invoice'); ensurePriv(true); return; }
    mode = mode || 'invoice';
    const isQ = mode === 'quote', isR = mode === 'recurring', word = isQ ? 'quote' : isR ? 'recurring invoice' : 'invoice';
    const pr = prof();
    const recur = isR ? P().recurring.find(x => x.id === id) : null;
    if (isR && !recur && id !== 'new') { setTop('Recurring', { back: '#/recurring' }); view(`<div class="card">${emptyState('repeat', 'Not found', '')}</div>`); return; }
    const cur = isR ? (recur ? Object.assign({}, JSON.parse(recur.template || '{}'), { id: '' }) : null) : id !== 'new' ? (isQ ? P().quotes : P().invoices).find(x => x.id === id) : null;
    const src = cur || (S.invCopy ? Object.assign({}, S.invCopy) : null); S.invCopy = null;
    const billTime = S.invBillTime || null; S.invBillTime = null;
    const afterSave = S.invAfterSave || null; S.invAfterSave = null;
    const v = Object.assign({ number: '', date: today(), dueDate: addDays(today(), 7), validUntil: addDays(today(), 15), status: isQ ? 'Draft' : 'Unpaid', clientName: '', clientCompany: '', clientPhone: '', clientEmail: '', clientAddress: '', clientGstin: '',
      taxMode: pr.gstin ? 'CGST+SGST' : 'None', discountType: 'Rs', discountValue: 0, paid: 0, paidDate: '', notes: '', terms: pr.terms || '', projectId: '', quoteId: '', recurringId: '' }, src || {});
    if (src && !cur) { v.number = ''; v.date = today(); v.dueDate = addDays(today(), 7); v.validUntil = addDays(today(), 15); v.paid = 0; v.paidDate = ''; v.status = isQ ? 'Draft' : 'Unpaid'; if (!isQ && src.docType !== 'quote') v.quoteId = src.quoteId || ''; }
    let items = src ? invItems(src).map(i => Object.assign({}, i)) : [{ d: '', h: '', q: 1, u: '', r: '', t: pr.gstin ? 18 : 0 }];
    const clients = {}; P().invoices.concat(P().quotes).forEach(x => { clients[x.clientName] = x; });
    P().clients.forEach(c => { clients[c.name] = { clientName: c.name, clientCompany: c.company, clientPhone: c.phone, clientEmail: c.email, clientAddress: c.address, clientGstin: c.gstin }; });
    const back = isR ? (recur ? '#/recurring' : '#/recurring') : cur ? (isQ ? '#/quote/' : '#/invoice/') + cur.id : isQ ? '#/quotes' : '#/invoices';
    setTop(isR ? 'Recurring invoice details' : cur ? 'Edit ' + cur.number : isQ ? 'New quotation' : 'New invoice', { back, sub: isR && recur ? recur.title : v.quoteId && !isQ ? 'From quotation' : '' });
    view(`<div class="form-sec editing"><div class="sec-t">${ic('user')} Bill to</div>
        <div class="fld"><label>Client name <em>*</em></label><div class="inp"><input id="iC" list="iCl" value="${esc(v.clientName)}" maxlength="150"></div><datalist id="iCl">${Object.keys(clients).map(n => `<option value="${esc(n)}">`).join('')}</datalist></div>
        <div class="fld"><label>Company</label><div class="inp"><input id="iCo" value="${esc(v.clientCompany)}"></div></div>
        <div class="grid2"><div class="fld"><label>Phone</label><div class="inp"><input id="iPh" type="tel" value="${esc(v.clientPhone)}"></div></div><div class="fld"><label>Email</label><div class="inp"><input id="iEm" type="email" value="${esc(v.clientEmail)}"></div></div></div>
        <div class="fld"><label>Address</label><div class="inp"><textarea id="iAd" rows="2">${esc(v.clientAddress)}</textarea></div></div>
        <div class="fld"><label>Client GSTIN (optional)</label><div class="inp"><input id="iGs" value="${esc(v.clientGstin)}" maxlength="15" autocapitalize="characters"></div></div></div>
      <div class="form-sec" ${isR ? 'hidden' : ''}><div class="sec-t">${ic('hash')} ${isQ ? 'Quotation' : 'Invoice'} details</div>
        <div class="grid2"><div class="fld"><label>${isQ ? 'Quote' : 'Invoice'} number</label><div class="inp"><input id="iNo" value="${esc(v.number)}" placeholder="Auto: ${isQ ? 'QT-' : esc(pr.prefix || 'INV-')}${today().slice(0, 4)}-001"></div></div><div class="fld"><label>${isQ ? 'Quote' : 'Invoice'} date</label><div class="inp"><input id="iD" type="date" value="${esc(v.date)}"></div></div></div>
        <div class="fld"><label>${isQ ? 'Valid until' : 'Due date'}</label><div class="inp"><input id="iDu" type="date" value="${esc(isQ ? v.validUntil : v.dueDate)}"></div><div class="quick" id="iDq">${[0, 7, 15, 30].map(n => `<button type="button" data-v="${n}">${n ? n + ' days' : isQ ? 'Today' : 'On receipt'}</button>`).join('')}</div></div>
        ${isQ ? `<label class="fl">Status</label><div class="seg wrap" id="iQs">${['Draft', 'Sent', 'Accepted', 'Declined'].map(x => `<button type="button" data-v="${x}" class="${x === v.status ? 'on' : ''}">${x}</button>`).join('')}</div>` : ''}
        ${P().projects.length ? `<div class="fld"><label>Project (optional)</label><div class="inp"><select id="iPj"><option value="">None</option>${P().projects.map(pj => `<option value="${esc(pj.id)}" ${pj.id === v.projectId ? 'selected' : ''}>${esc(pj.name)}</option>`).join('')}</select></div></div>` : ''}</div>
      <div class="form-sec"><div class="sec-t">${ic('list')} Items / services</div><div id="iItems"></div><button class="btn sm outline" id="iAdd">${ic('plus')} Add item</button></div>
      <div class="form-sec"><div class="sec-t">${ic('percent')} Tax & discount</div>
        <label class="fl">GST</label><div class="seg wrap" id="iTax">${[['None', 'No GST'], ['CGST+SGST', 'CGST + SGST'], ['IGST', 'IGST']].map(t => `<button type="button" data-v="${t[0]}" class="${t[0] === v.taxMode ? 'on' : ''}">${t[1]}</button>`).join('')}</div>
        <div class="grid2"><div class="fld"><label>Discount</label><div class="inp"><input id="iDv" type="number" inputmode="decimal" value="${esc(v.discountValue || '')}" placeholder="0"></div></div>
          <div class="fld"><label>Discount in</label><div class="seg" id="iDt"><button type="button" data-v="Rs" class="${v.discountType !== '%' ? 'on' : ''}">₹</button><button type="button" data-v="%" class="${v.discountType === '%' ? 'on' : ''}">%</button></div></div></div>
        <dl class="res-rows" id="iTot"></dl></div>
      <div class="form-sec" ${isQ || isR ? 'hidden' : ''}><div class="sec-t">${ic('badge-indian-rupee')} Payment</div>
        <div class="grid2"><div class="fld"><label>Amount received</label><div class="inp has-pre"><span class="pre">₹</span><input id="iPd" type="number" inputmode="decimal" value="${esc(v.paid || '')}" placeholder="0"></div></div><div class="fld"><label>Received on</label><div class="inp"><input id="iPdD" type="date" value="${esc(v.paidDate)}"></div></div></div>
        <div class="check"><input type="checkbox" id="iDraft" ${v.status === 'Draft' ? 'checked' : ''}><label for="iDraft">Save as draft (not sent yet)</label></div></div>
      <div class="form-sec"><div class="sec-t">${ic('sticky-note')} Notes & terms</div>
        <div class="fld"><label>Notes to client</label><div class="inp"><textarea id="iN" rows="2" maxlength="1000">${esc(v.notes)}</textarea></div></div>
        <div class="fld"><label>Terms</label><div class="inp"><textarea id="iTe" rows="2" maxlength="1000">${esc(v.terms)}</textarea></div></div></div>
      ${billTime ? `<div class="alert info">${ic('timer')}<div>${billTime.length} time entr${billTime.length === 1 ? 'y' : 'ies'} will be marked as billed when you save.</div></div>` : ''}
      <button class="btn primary block lg" id="iSave">${ic('check')} Save ${word}</button>
      <button class="btn outline block" id="iPrev" style="margin-top:10px">${ic('eye')} Preview PDF</button>`);
    let taxMode = v.taxMode, dType = v.discountType === '%' ? '%' : 'Rs', qStatus = v.status;
    if ($('#iQs')) $('#iQs').onclick = e => { const b = e.target.closest('button'); if (!b) return; qStatus = b.dataset.v; $$('#iQs button').forEach(x => x.classList.toggle('on', x === b)); };
    const drawItems = () => {
      $('#iItems').innerHTML = items.map((it, i) => `<div class="inv-it" data-i="${i}"><div class="inv-it-h"><b>Item ${i + 1}</b>${items.length > 1 ? `<button class="mini danger" data-rm="${i}">${ic('x')}</button>` : ''}</div>
        <div class="fld"><div class="inp"><input data-k="d" value="${esc(it.d)}" placeholder="Description e.g. Website design" maxlength="300"></div></div>
        <div class="grid4"><div class="fld"><label>Qty</label><div class="inp"><input data-k="q" type="number" inputmode="decimal" value="${esc(it.q)}"></div></div>
          <div class="fld"><label>Unit</label><div class="inp"><input data-k="u" value="${esc(it.u || '')}" placeholder="hrs" maxlength="15"></div></div>
          <div class="fld"><label>Rate ₹</label><div class="inp"><input data-k="r" type="number" inputmode="decimal" value="${esc(it.r)}"></div></div>
          <div class="fld it-tax" ${taxMode === 'None' ? 'hidden' : ''}><label>GST %</label><div class="inp"><input data-k="t" type="number" inputmode="decimal" value="${esc(it.t)}"></div></div></div>
        <div class="fld"><div class="inp"><input data-k="h" value="${esc(it.h || '')}" placeholder="HSN / SAC code (optional, e.g. 998314)" maxlength="20"></div></div>
        <div class="small muted right" data-amt="${i}">${inr(num(it.q) * num(it.r))}</div></div>`).join('');
      icons(); totals();
    };
    const totals = () => {
      const t = invTotals(items, taxMode, dType, $('#iDv').value);
      $('#iTot').innerHTML = [['Subtotal', inr(t.subtotal)], t.discount ? ['Discount', '- ' + inr(t.discount)] : null,
        taxMode === 'CGST+SGST' ? ['CGST', inr(t.tax / 2)] : null, taxMode === 'CGST+SGST' ? ['SGST', inr(t.tax / 2)] : null, taxMode === 'IGST' ? ['IGST', inr(t.tax)] : null,
        ['Total', inr(t.total), 1]].filter(Boolean).map(r => `<div class="${r[2] ? 'strong' : ''}"><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('');
      items.forEach((it, i) => { const el = $(`[data-amt="${i}"]`); if (el) el.textContent = inr(num(it.q) * num(it.r)); });
      return t;
    };
    $('#iItems').oninput = e => { const r = e.target.closest('.inv-it'); if (!r) return; const k = e.target.dataset.k; items[+r.dataset.i][k] = ['q', 'r', 't'].indexOf(k) >= 0 ? e.target.value : e.target.value; totals(); };
    $('#iItems').onclick = e => { const b = e.target.closest('[data-rm]'); if (b) { items.splice(+b.dataset.rm, 1); drawItems(); } };
    $('#iAdd').onclick = () => { items.push({ d: '', h: '', q: 1, u: '', r: '', t: items.length ? items[items.length - 1].t : 18 }); drawItems(); const l = $$('#iItems [data-k="d"]'); l[l.length - 1].focus(); };
    $('#iTax').onclick = e => { const b = e.target.closest('button'); if (!b) return; taxMode = b.dataset.v; $$('#iTax button').forEach(x => x.classList.toggle('on', x === b)); $$('.it-tax').forEach(x => { x.hidden = taxMode === 'None'; }); totals(); };
    $('#iDt').onclick = e => { const b = e.target.closest('button'); if (!b) return; dType = b.dataset.v; $$('#iDt button').forEach(x => x.classList.toggle('on', x === b)); totals(); };
    $('#iDv').oninput = totals;
    $('#iDq').onclick = e => { const b = e.target.closest('button'); if (!b) return; $('#iDu').value = addDays($('#iD').value || today(), +b.dataset.v); };
    $('#iC').onchange = () => { const c = clients[$('#iC').value]; if (!c) return; [['#iCo', 'clientCompany'], ['#iPh', 'clientPhone'], ['#iEm', 'clientEmail'], ['#iAd', 'clientAddress'], ['#iGs', 'clientGstin']].forEach(([s, k]) => { if (!$(s).value) $(s).value = c[k] || ''; }); };
    const collect = () => ({ id: cur ? cur.id : '', number: $('#iNo').value.trim(), date: $('#iD').value, dueDate: isQ ? '' : $('#iDu').value, validUntil: isQ ? $('#iDu').value : '',
      status: isQ ? (qStatus === 'Converted' ? 'Converted' : qStatus) : $('#iDraft').checked ? 'Draft' : (cur && cur.status === 'Cancelled' ? 'Cancelled' : 'Unpaid'),
      projectId: $('#iPj') ? $('#iPj').value : v.projectId || '', quoteId: v.quoteId || '', recurringId: v.recurringId || '', invoiceNo: v.invoiceNo || '',
      clientName: $('#iC').value.trim(), clientCompany: $('#iCo').value.trim(), clientPhone: $('#iPh').value.trim(), clientEmail: $('#iEm').value.trim(), clientAddress: $('#iAd').value.trim(), clientGstin: $('#iGs').value.trim(),
      items: items.map(i => ({ d: String(i.d || '').trim(), h: String(i.h || '').trim(), q: num(i.q), u: String(i.u || '').trim(), r: num(i.r), t: taxMode === 'None' ? 0 : num(i.t) })).filter(i => i.d),
      taxMode, discountType: dType, discountValue: num($('#iDv').value), paid: num($('#iPd').value), paidDate: $('#iPdD').value, notes: $('#iN').value.trim(), terms: $('#iTe').value.trim() });
    $('#iSave').onclick = async () => {
      const it = collect();
      if (!it.clientName) return toast('Enter the client name', 'err');
      if (!it.items.length) return toast('Add at least one item', 'err');
      if (!isR && it.number && (isQ ? P().quotes : P().invoices).some(x => x.number === it.number && x.id !== it.id)) return toast((isQ ? 'Quote' : 'Invoice') + ' number ' + it.number + ' is already used', 'err');
      try {
        if (isR) { await saveItem('recurring', Object.assign({}, recur, { template: it }), 'Recurring invoice updated'); location.hash = '#/recurring'; return; }
        if (isQ) { const r = await saveItem('quote', it, 'Quotation saved'); location.hash = '#/quote/' + (cur ? cur.id : r.id); return; }
        const r = await saveItem('invoice', it, 'Invoice saved', billTime && !cur ? { billTime } : null);
        if (afterSave && !cur) { try { await afterSave(r); } catch (e) { toast(e.message, 'err'); } }
        location.hash = '#/invoice/' + (cur ? cur.id : r.id);
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#iPrev').onclick = () => {
      const it = collect(); const t = invTotals(it.items, it.taxMode, it.discountType, it.discountValue);
      const inv = Object.assign({}, it, t, { number: it.number || (isQ ? 'QUOTE' : 'DRAFT'), items: JSON.stringify(it.items), docType: isQ ? 'quote' : 'invoice', status: isQ ? it.status : it.status === 'Draft' ? 'Draft' : it.paid >= t.total && t.total ? 'Paid' : it.paid ? 'Partly paid' : 'Unpaid' });
      try { const out = invoicePdf(inv); const u = URL.createObjectURL(out.doc.output('blob')); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { toast(e.message, 'err'); }
    };
    drawItems();
  }

  const logoInner = (logo, name) => (logo ? `<img src="${logo}" alt="Logo">` : esc(FT.initials(name)));
  // Coloured strip with the logo and brand, shown on the invoice screen.
  function brandStrip() {
    const p = prof(), logo = P().invLogo || '', c = validHex(p.color) ? p.color : '#0F766E';
    return `<button class="inv-brand" data-act="nav" data-to="#/invoice-profile" style="--bc:${c}"><span class="inv-logo sm" style="background:${logo ? '#fff' : c}">${logoInner(logo, brandOf(p))}</span>
      <span class="ib-t"><b>${esc(brandOf(p))}</b><small>${esc(p.tagline || '')}</small></span><span class="ib-e">${ic('palette')} Change look</span></button>`;
  }

  // Reads any image the phone gives us (createImageBitmap is missing on older iPhones).
  async function loadImg(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) {} }
    const url = URL.createObjectURL(file);
    try {
      return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('bad image')); im.src = url; });
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
  // Trims empty/white borders so the logo fills its box on the invoice.
  function trimCanvas(src) {
    const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
    const blank = i => d[i + 3] < 16 || (d[i] > 245 && d[i + 1] > 245 && d[i + 2] > 245);
    let t = h, b = -1, l = w, r = -1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!blank((y * w + x) * 4)) { if (y < t) t = y; if (y > b) b = y; if (x < l) l = x; if (x > r) r = x; }
    if (b < 0 || (r - l + 1) * (b - t + 1) > w * h * 0.96) return src;
    const pad = Math.round(Math.max(r - l, b - t) * 0.04), x0 = Math.max(0, l - pad), y0 = Math.max(0, t - pad), cw = Math.min(w, r + pad + 1) - x0, ch = Math.min(h, b + pad + 1) - y0;
    const c = document.createElement('canvas'); c.width = cw; c.height = ch; c.getContext('2d').drawImage(src, x0, y0, cw, ch, 0, 0, cw, ch); return c;
  }
  async function logoFromFile(file) {
    const img = await loadImg(file), iw = img.width || img.naturalWidth, ih = img.height || img.naturalHeight;
    if (!iw || !ih) throw new Error('bad image');
    const big = document.createElement('canvas'), s0 = Math.min(1, 900 / Math.max(iw, ih));
    big.width = Math.round(iw * s0); big.height = Math.round(ih * s0); big.getContext('2d').drawImage(img, 0, 0, big.width, big.height);
    const src = trimCanvas(big);
    for (const [size, type, qual] of [[360, 'image/png'], [300, 'image/png'], [240, 'image/png'], [320, 'image/jpeg', 0.9], [240, 'image/jpeg', 0.85], [180, 'image/jpeg', 0.8], [140, 'image/jpeg', 0.7]]) {
      const sc = Math.min(1, size / Math.max(src.width, src.height)), cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(src.width * sc)); cv.height = Math.max(1, Math.round(src.height * sc));
      const x = cv.getContext('2d'); if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); }
      x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, cv.width, cv.height);
      const url = cv.toDataURL(type, qual);
      if (url.length < 46000) return url;
    }
    throw new Error('too big');
  }

  function viewInvProfile() {
    if (!adminOnly()) return;
    if (!S.priv) { loading('Your details'); ensurePriv(true); return; }
    const p = prof();
    let logo = P().invLogo || '', color = validHex(p.color) ? p.color.toUpperCase() : '#0F766E';
    setTop('Invoice brand', { back: '#/invoices', sub: 'Logo, colour, name and details', actions: [['check', 'ipSaveTop']] });
    const f = (id, label, val, o) => `<div class="fld"><label>${label}</label><div class="inp"><input id="ip_${id}" value="${esc(val || '')}" ${o || ''}></div></div>`;
    view(`<div class="inv-prev" id="ipPrev"></div>
      <div class="form-sec editing"><div class="sec-t">${ic('image')} Logo <small class="ip-st" id="ipStLogo"></small></div>
        <div class="logo-row"><div class="inv-logo" id="ipLogo"></div><div class="logo-btns">
          <label class="btn sm primary">${ic('upload')} ${logo ? 'Change logo' : 'Upload logo'}<input type="file" id="ipFile" accept="image/*" hidden></label>
          <button class="btn sm outline" id="ipNoLogo">${ic('type')} Use initials instead</button>
          <small class="muted">PNG or JPG. Saved instantly. A logo with a transparent or white background looks best.</small></div></div>
        <div class="sec-t" style="margin-top:4px">${ic('palette')} Brand colour <small class="ip-st" id="ipStCol"></small></div>
        <div class="color-row" id="ipCol">${INV_COLORS.map(c => `<button type="button" class="sw" style="background:${c}" data-v="${c}" aria-label="Colour ${c}"></button>`).join('')}
          <label class="sw sw-custom" id="ipCustomSw" title="Any colour">${ic('pipette')}<input type="color" id="ipCustom" value="${esc(color)}"></label></div>
        <small class="muted">Used for the name, table header, totals and footer of every invoice.</small></div>
      <div class="form-sec"><div class="sec-t">${ic('id-card')} Brand & your details</div>
        ${f('brand', 'Brand / business name (highlighted)', p.brand, 'maxlength="60" placeholder="Leave blank to show your name"')}
        ${f('name', 'Your name', p.name, 'maxlength="60"')}
        ${f('tagline', 'Tagline / service', p.tagline, 'maxlength="80" placeholder="e.g. Web design & development"')}
        <div class="grid2">${f('phone', 'Phone', p.phone, 'type="tel"')}${f('email', 'Email', p.email, 'type="email"')}</div>
        <div class="fld"><label>Address</label><div class="inp"><textarea id="ip_address" rows="2">${esc(p.address || '')}</textarea></div></div>
        <div class="grid2">${f('gstin', 'GSTIN (if registered)', p.gstin, 'maxlength="15"')}${f('pan', 'PAN', p.pan, 'maxlength="10"')}</div></div>
      <div class="form-sec"><div class="sec-t">${ic('landmark')} Payment details</div>
        ${f('upi', 'UPI ID (for QR on invoice)', p.upi || set().UPI_ID, 'placeholder="name@okaxis"')}
        <div class="grid2">${f('bankName', 'Bank name', p.bankName)}${f('accountName', 'Account holder', p.accountName)}</div>
        <div class="grid2">${f('accountNo', 'Account number', p.accountNo, 'inputmode="numeric"')}${f('ifsc', 'IFSC', p.ifsc, 'maxlength="11"')}</div>
        <div class="switch-row"><div><b>Show UPI QR on invoice</b><small>Client scans to pay the balance</small></div><label class="switch"><input type="checkbox" id="ip_showQr" ${p.showQr !== false ? 'checked' : ''}><span></span></label></div></div>
      <div class="form-sec"><div class="sec-t">${ic('settings-2')} Defaults</div>
        <div class="grid2">${f('prefix', 'Invoice number prefix', p.prefix, 'maxlength="12"')}${f('signature', 'Signature name', p.signature || p.name)}</div>
        <div class="fld"><label>Default terms</label><div class="inp"><textarea id="ip_terms" rows="2">${esc(p.terms || '')}</textarea></div></div></div>
      <button class="btn primary block lg" id="ipSave">${ic('check')} Save details</button>
      <button class="btn outline block" id="ipSample" style="margin-top:10px">${ic('eye')} Preview a sample invoice PDF</button>`);

    const g = k => ($('#ip_' + k) ? $('#ip_' + k).value.trim() : '');
    const form = () => ({ name: g('name') || 'Krishna Teja', brand: g('brand'), tagline: g('tagline'), phone: g('phone'), email: g('email'), address: g('address'), gstin: g('gstin').toUpperCase(), pan: g('pan').toUpperCase(),
      upi: g('upi'), bankName: g('bankName'), accountName: g('accountName'), accountNo: g('accountNo'), ifsc: g('ifsc').toUpperCase(), showQr: $('#ip_showQr').checked,
      prefix: g('prefix') || 'INV-', signature: g('signature'), terms: g('terms'), color });
    const status = (id, txt, cls) => { const el = $(id); if (el) { el.textContent = txt; el.className = 'ip-st ' + (cls || ''); } };
    // Live preview of the invoice header in the chosen look.
    const draw = () => {
      const fp = form(), nm = brandOf(fp);
      $('#ipLogo').style.background = logo ? '#fff' : color; $('#ipLogo').innerHTML = logoInner(logo, nm);
      $('#ipPrev').style.setProperty('--bc', color);
      $('#ipPrev').innerHTML = `<div class="ipv-bar"></div><div class="ipv-head"><span class="inv-logo sm" style="background:${logo ? '#fff' : color}">${logoInner(logo, nm)}</span>
        <div class="ipv-t"><b>${esc(nm)}</b><small>${esc(fp.tagline || '')}</small>${fp.brand && fp.name ? `<small>${esc(fp.name)}</small>` : ''}</div><div class="ipv-inv">INVOICE<small>${esc(fp.prefix || 'INV-')}${today().slice(0, 4)}-001</small></div></div>
        <div class="ipv-row"><span>Description</span><span>Amount</span></div><div class="ipv-tot"><span>Total</span><span>₹ 25,000.00</span></div><div class="ipv-foot">This is how your invoices will look</div>`;
      $$('#ipCol .sw[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v.toUpperCase() === color));
      const custom = INV_COLORS.indexOf(color) < 0;
      $('#ipCustomSw').classList.toggle('on', custom); $('#ipCustomSw').style.background = custom ? color : '';
    };
    // Logo and colour are saved the moment they are picked, so nothing is lost if Save is missed.
    let colTimer = null;
    const saveColor = () => {
      clearTimeout(colTimer); status('#ipStCol', 'Saving...');
      colTimer = setTimeout(async () => {
        try { await api('savePrivate', { key: 'INV_PROFILE', value: Object.assign({}, prof(), { color }) }, { silent: true }); status('#ipStCol', 'Saved', 'ok'); }
        catch (e) { status('#ipStCol', 'Not saved', 'err'); toast('Colour not saved: ' + e.message, 'err'); }
      }, 500);
    };
    const saveLogo = async () => {
      status('#ipStLogo', 'Saving...');
      try { await api('savePrivate', { key: 'INV_LOGO', value: logo }); status('#ipStLogo', 'Saved', 'ok'); toast(logo ? 'Logo saved' : 'Logo removed, initials will be used'); }
      catch (e) { status('#ipStLogo', 'Not saved', 'err'); toast('Logo not saved: ' + e.message, 'err'); }
    };
    const pick = c => { if (!validHex(c)) return; color = c.toUpperCase(); draw(); saveColor(); };
    $('#ipCol').onclick = e => { const b = e.target.closest('.sw[data-v]'); if (b) pick(b.dataset.v); };
    $('#ipCustom').oninput = e => { color = e.target.value.toUpperCase(); draw(); };
    $('#ipCustom').onchange = e => pick(e.target.value);
    ['brand', 'name', 'tagline', 'prefix'].forEach(k => { $('#ip_' + k).oninput = draw; });
    $('#ipNoLogo').onclick = () => { if (!logo) return toast('Already using initials'); logo = ''; draw(); saveLogo(); };
    $('#ipFile').onchange = async e => {
      const file = e.target.files[0]; e.target.value = ''; if (!file) return;
      status('#ipStLogo', 'Reading...');
      try { logo = await logoFromFile(file); draw(); await saveLogo(); }
      catch (er) { status('#ipStLogo', ''); toast(er.message === 'too big' ? 'This image is too detailed. Try a simpler logo or a screenshot of it.' : 'Could not read this image. Use a PNG or JPG file.', 'err'); }
    };
    $('#ipSave').onclick = async () => {
      clearTimeout(colTimer); const np = form();
      if (np.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(np.email)) return toast('Email looks invalid', 'err');
      if (np.upi && !/^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z0-9.\-]{2,64}$/.test(np.upi)) return toast('UPI ID looks invalid', 'err');
      try {
        await api('savePrivate', { key: 'INV_PROFILE', value: np });
        if (logo !== (P().invLogo || '')) await api('savePrivate', { key: 'INV_LOGO', value: logo });
        toast('Details saved'); location.hash = '#/invoices';
      } catch (e) { toast(e.message, 'err'); }
    };
    $('#ipSample').onclick = () => {
      const items = [{ d: 'Website design (sample)', h: '', q: 1, u: '', r: 25000, t: 0 }];
      const inv = { number: (g('prefix') || 'INV-') + today().slice(0, 4) + '-001', date: today(), dueDate: addDays(today(), 7), status: 'Unpaid', clientName: 'Sample Client', clientCompany: '', clientPhone: '', clientEmail: '', clientAddress: 'City',
        clientGstin: '', items: JSON.stringify(items), taxMode: 'None', discountType: 'Rs', discountValue: 0, subtotal: 25000, discount: 0, tax: 0, total: 25000, paid: 0, notes: '', terms: g('terms') };
      try { const out = invoicePdf(inv, Object.assign(form(), { logo })); const u = URL.createObjectURL(out.doc.output('blob')); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } catch (e) { toast(e.message, 'err'); }
    };
    draw();
  }

  /* ---------- amount in words (Indian system) ---------- */
  function words(n) {
    const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = x => (x < 20 ? a[x] : b[Math.floor(x / 10)] + (x % 10 ? ' ' + a[x % 10] : ''));
    const three = x => (x >= 100 ? a[Math.floor(x / 100)] + ' Hundred' + (x % 100 ? ' ' + two(x % 100) : '') : two(x));
    const conv = x => {
      if (!x) return 'Zero';
      const parts = [], cr = Math.floor(x / 1e7), la = Math.floor(x / 1e5) % 100, th = Math.floor(x / 1000) % 100, rest = x % 1000;
      if (cr) parts.push(conv(cr) + ' Crore'); if (la) parts.push(two(la) + ' Lakh'); if (th) parts.push(two(th) + ' Thousand'); if (rest) parts.push(three(rest));
      return parts.join(' ');
    };
    const r = Math.floor(n), p = Math.round((n - r) * 100);
    return 'Rupees ' + conv(r) + (p ? ' and ' + two(p) + ' Paise' : '') + ' Only';
  }

  function hexRgb(h) { const m = String(h || '#0F766E').replace('#', '').match(/.{2}/g) || ['0f', '76', '6e']; return m.map(x => parseInt(x, 16)); }

  // Professional A4 invoice.
  // look: optional unsaved profile (with .logo) used by the sample preview.
  function invoicePdf(v, look) {
    if (!window.jspdf) throw new Error('PDF library failed to load. Check your internet.');
    const p = look ? Object.assign(prof(), look) : prof(), logo = look ? look.logo : P().invLogo, C = hexRgb(validHex(p.color) ? p.color : '#0F766E'), items = invItems(v), brand = brandOf(p);
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
    const rs = n => 'Rs. ' + new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(r2(n));
    const safe = s => String(s || '').replace(/₹/g, 'Rs.').replace(/[^\x20-\x7E\n]/g, '');
    const light = C.map(c => Math.round(c + (255 - c) * 0.9));
    doc.setFillColor(...C); doc.rect(0, 0, W, 5, 'F');
    // Logo (kept in its own shape, up to 40 x 24 mm) or an initials badge in the brand colour
    let hx = 40;
    const badge = () => {
      doc.setFillColor(...C); doc.roundedRect(14, 12, 22, 22, 5, 5, 'F');
      doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(FT.initials(brand), 25, 25.6, { align: 'center' });
    };
    if (logo) {
      try {
        const ip = doc.getImageProperties(logo), ar = ip.width / ip.height || 1;
        let lw = 24 * ar, lh = 24; if (lw > 40) { lw = 40; lh = 40 / ar; }
        doc.addImage(logo, logo.indexOf('image/png') > 0 ? 'PNG' : 'JPEG', 14, 12 + (24 - lh) / 2, lw, lh, 'logo', 'FAST');
        hx = 14 + lw + 5;
      } catch (e) { badge(); }
    } else badge();
    // Highlighted brand name, shrunk if long so it never runs into the INVOICE title
    const room = W - 14 - 62 - hx;
    let fs = 21; doc.setFont('helvetica', 'bold'); doc.setFontSize(fs);
    while (fs > 12 && doc.getTextWidth(safe(brand)) > room) { fs -= 1; doc.setFontSize(fs); }
    doc.setTextColor(...C); doc.text(safe(brand), hx, 21);
    doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5);
    let yL = 27;
    const sub = [p.brand && p.name && p.brand.trim() !== p.name ? p.name : '', p.tagline].filter(Boolean).join('  |  ');
    if (sub) { doc.text(safe(sub), hx, yL); yL += 5; }
    const contact = [p.phone ? 'Ph: ' + p.phone : '', p.email].filter(Boolean).join('   |   ');
    if (contact) { doc.text(safe(contact), hx, yL); yL += 5; }
    if (p.address) { doc.setFontSize(8.5); doc.splitTextToSize(safe(p.address), room).slice(0, 2).forEach(l => { doc.text(l, hx, yL); yL += 4; }); }
    if (p.gstin || p.pan) { doc.setFontSize(8.5); doc.text(safe([p.gstin ? 'GSTIN: ' + p.gstin : '', p.pan ? 'PAN: ' + p.pan : ''].filter(Boolean).join('   ')), hx, yL); yL += 4; }
    // Invoice title block
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.setFontSize(22);
    const isQ = v.docType === 'quote';
    doc.text(isQ ? 'QUOTATION' : v.taxMode !== 'None' && p.gstin ? 'TAX INVOICE' : 'INVOICE', W - 14, 20, { align: 'right' });
    doc.setFontSize(9.5); doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105);
    (isQ ? [['Quote No', v.number], ['Date', fd(v.date)], v.validUntil ? ['Valid until', fd(v.validUntil)] : null] : [['Invoice No', v.number], ['Date', fd(v.date)], v.dueDate ? ['Due date', fd(v.dueDate)] : null]).filter(Boolean).forEach((r, i) => {
      doc.setFont('helvetica', 'bold'); const vw = doc.getTextWidth(safe(r[1]));
      doc.setTextColor(15, 23, 42); doc.text(safe(r[1]), W - 14, 28 + i * 5.2, { align: 'right' });
      doc.setFont('helvetica', 'normal'); doc.setTextColor(71, 85, 105); doc.text(r[0], W - 14 - Math.max(vw, 28) - 4, 28 + i * 5.2, { align: 'right' });
    });
    let y = Math.max(yL, 46) + 4;
    // Bill to
    doc.setFillColor(...light); doc.roundedRect(14, y, W - 28, 30, 3, 3, 'F');
    doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(isQ ? 'QUOTE FOR' : 'BILL TO', 19, y + 7);
    doc.setTextColor(15, 23, 42); doc.setFontSize(12); doc.text(safe(v.clientName), 19, y + 13.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(51, 65, 85);
    const bl = [v.clientCompany, v.clientAddress && doc.splitTextToSize(safe(v.clientAddress), 110)[0], [v.clientPhone, v.clientEmail].filter(Boolean).join('   |   '), v.clientGstin ? 'GSTIN: ' + v.clientGstin : ''].filter(Boolean).slice(0, 3);
    bl.forEach((l, i) => doc.text(safe(l), 19, y + 19 + i * 4.4));
    // Status stamp
    const due = isQ ? 0 : invDue(v);
    const stamp = isQ ? [v.status === 'Accepted' || v.status === 'Converted' ? 'ACCEPTED' : v.status === 'Declined' ? 'DECLINED' : 'ESTIMATE', v.status === 'Declined' ? [220, 38, 38] : C] : v.status === 'Paid' ? ['PAID', [21, 128, 61]] : v.status === 'Draft' ? ['DRAFT', [100, 116, 139]] : v.status === 'Cancelled' ? ['CANCELLED', [220, 38, 38]] : ['BALANCE ' + rs(due), C];
    doc.setDrawColor(...stamp[1]); doc.setTextColor(...stamp[1]); doc.setLineWidth(0.6); doc.setFont('helvetica', 'bold'); doc.setFontSize(10);
    const sw = doc.getTextWidth(stamp[0]) + 8; doc.roundedRect(W - 19 - sw, y + 9, sw, 9, 2, 2, 'S'); doc.text(stamp[0], W - 19 - sw / 2, y + 15, { align: 'center' });
    y += 36;
    // Items
    const tax = v.taxMode !== 'None';
    const head = ['#', 'Description', 'Qty', 'Rate'].concat(tax ? ['GST'] : []).concat(['Amount']);
    const colStyles = Object.assign({ 0: { cellWidth: 9, halign: 'center' }, 2: { halign: 'center', cellWidth: 20 }, 3: { halign: 'right', cellWidth: 28 } }, tax ? { 4: { halign: 'center', cellWidth: 15 }, 5: { halign: 'right', cellWidth: 30 } } : { 4: { halign: 'right', cellWidth: 32 } });
    doc.autoTable({
      startY: y, head: [head], theme: 'plain',
      body: items.map((i, k) => [k + 1, safe(i.d) + (i.h ? '\nHSN/SAC: ' + safe(i.h) : ''), nf.format(i.q) + (i.u ? ' ' + safe(i.u) : ''), rs(i.r)].concat(tax ? [i.t + '%'] : []).concat([rs(i.q * i.r)])),
      headStyles: { fillColor: C, textColor: 255, fontStyle: 'bold', fontSize: 9 }, styles: { fontSize: 9, cellPadding: 3, textColor: [30, 41, 59] },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: colStyles,
      margin: { left: 14, right: 14 },
      didParseCell: d => { if (d.section === 'head' && colStyles[d.column.index] && colStyles[d.column.index].halign) d.cell.styles.halign = colStyles[d.column.index].halign; }
    });
    y = doc.lastAutoTable.finalY + 4;
    if (y > H - 95) { doc.addPage(); y = 20; }
    // Totals
    const rows = [['Subtotal', rs(v.subtotal)]];
    if (v.discount) rows.push(['Discount' + (v.discountType === '%' ? ' (' + v.discountValue + '%)' : ''), '- ' + rs(v.discount)]);
    if (v.taxMode === 'CGST+SGST') { rows.push(['CGST', rs(v.tax / 2)], ['SGST', rs(v.tax / 2)]); }
    if (v.taxMode === 'IGST') rows.push(['IGST', rs(v.tax)]);
    const tx = W - 84;
    doc.setFontSize(9.5);
    rows.forEach((r, i) => { doc.setTextColor(71, 85, 105); doc.setFont('helvetica', 'normal'); doc.text(r[0], tx, y + 5 + i * 6); doc.setTextColor(15, 23, 42); doc.text(r[1], W - 14, y + 5 + i * 6, { align: 'right' }); });
    let ty = y + 5 + rows.length * 6;
    doc.setFillColor(...C); doc.roundedRect(tx - 4, ty - 4, W - 14 - tx + 4, 10, 2, 2, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Total', tx, ty + 2.6); doc.text(rs(v.total), W - 16, ty + 2.6, { align: 'right' });
    ty += 12;
    if (v.paid) {
      doc.setFontSize(9.5); doc.setTextColor(21, 128, 61); doc.setFont('helvetica', 'normal'); doc.text('Received' + (v.paidDate ? ' (' + fd(v.paidDate) + ')' : ''), tx, ty); doc.text('- ' + rs(v.paid), W - 14, ty, { align: 'right' });
      ty += 6; doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'bold'); doc.text('Balance due', tx, ty); doc.text(rs(due), W - 14, ty, { align: 'right' }); ty += 6;
    }
    // Amount in words (left)
    doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text('AMOUNT IN WORDS', 14, y + 5);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
    doc.splitTextToSize(words(v.total), tx - 22).forEach((l, i) => doc.text(l, 14, y + 10 + i * 4.4));
    y = Math.max(ty, y + 24) + 6;
    // Payment details + QR
    const upi = p.upi || set().UPI_ID;
    const bank = [p.bankName ? 'Bank: ' + p.bankName : '', p.accountName ? 'Name: ' + p.accountName : '', p.accountNo ? 'A/c No: ' + p.accountNo : '', p.ifsc ? 'IFSC: ' + p.ifsc : '', upi ? 'UPI: ' + upi : ''].filter(Boolean);
    if (!isQ && (bank.length || (upi && p.showQr !== false && due > 0))) {
      if (y > H - 70) { doc.addPage(); y = 20; }
      doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.roundedRect(14, y, W - 28, 38, 3, 3, 'S');
      doc.setTextColor(...C); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text('PAYMENT DETAILS', 19, y + 7);
      doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal'); doc.setFontSize(9);
      bank.forEach((l, i) => doc.text(safe(l), 19, y + 13 + i * 4.8));
      if (upi && p.showQr !== false && due > 0 && v.status !== 'Cancelled' && window.qrcode) {
        const qr = window.qrcode(0, 'M');
        qr.addData(`upi://pay?pa=${upi}&pn=${encodeURIComponent(p.accountName || p.name)}&am=${due.toFixed(2)}&cu=INR&tn=${encodeURIComponent('Invoice ' + v.number)}`); qr.make();
        const n = qr.getModuleCount(), size = 30, qx = W - 19 - size, qy = y + 4, px = 5;
        const cv = document.createElement('canvas'); cv.width = cv.height = n * px; const cx = cv.getContext('2d');
        cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.fillStyle = '#0F172A';
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) cx.fillRect(c * px, r * px, px, px);
        doc.addImage(cv.toDataURL('image/png'), 'PNG', qx, qy, size, size, 'upiqr', 'FAST');
        doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.text('Scan to pay ' + rs(due), qx + size / 2, qy + size + 3.5, { align: 'center' });
      }
      y += 44;
    }
    // Notes & terms
    [['NOTES', v.notes], ['TERMS & CONDITIONS', v.terms]].forEach(([t, txt]) => {
      if (!txt) return;
      if (y > H - 40) { doc.addPage(); y = 20; }
      doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.text(t, 14, y);
      doc.setTextColor(51, 65, 85); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8);
      const lines = doc.splitTextToSize(safe(txt), W - 90).slice(0, 6); lines.forEach((l, i) => doc.text(l, 14, y + 5 + i * 4.2)); y += 9 + lines.length * 4.2;
    });
    // Signature
    if (y > H - 45) { doc.addPage(); y = 20; }
    const sy = Math.min(Math.max(y, H - 52), H - 30);
    doc.setTextColor(15, 23, 42); doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.text('For ' + safe(brand), W - 14, sy, { align: 'right' });
    doc.setFont('times', 'italic'); doc.setFontSize(16); doc.setTextColor(...C); doc.text(safe(p.signature || p.name), W - 14, sy + 10, { align: 'right' });
    doc.setDrawColor(148, 163, 184); doc.line(W - 70, sy + 13, W - 14, sy + 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(100, 116, 139); doc.text('Authorised signatory', W - 14, sy + 17.5, { align: 'right' });
    // Footer
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFillColor(...C); doc.rect(0, H - 9, W, 9, 'F');
      doc.setTextColor(255); doc.setFontSize(8); doc.setFont('helvetica', 'normal');
      doc.text('Thank you for your business!', 14, H - 3.5);
      doc.text(safe([p.phone, p.email].filter(Boolean).join('  |  ')) + (pages > 1 ? '    Page ' + i + ' of ' + pages : ''), W - 14, H - 3.5, { align: 'right' });
    }
    const fname = `${isQ ? 'Quotation' : 'Invoice'}_${String(v.number).replace(/[^\w-]+/g, '_')}_${String(v.clientName).replace(/[^\w]+/g, '_').slice(0, 20)}.pdf`;
    return { doc, filename: fname, text: isQ ? quoteText(v) : invText(v), phone: v.clientPhone, email: v.clientEmail, fromName: brand, subject: (isQ ? 'Quotation ' : 'Invoice ') + v.number + ' from ' + brand };
  }

  function invText(v) {
    const p = prof(), due = invDue(v), upi = p.upi || set().UPI_ID;
    return `Dear ${v.clientName},\n\nPlease find invoice ${v.number} dated ${fd(v.date)}.\nTotal: ${inr(v.total)}` + (v.paid ? `\nReceived: ${inr(v.paid)}\nBalance due: ${inr(due)}` : '') +
      (v.dueDate && due ? `\nDue date: ${fd(v.dueDate)}` : '') + (due && upi ? `\n\nPay by UPI: ${upi}` : '') + `\n\nThank you,\n${p.name}` + (p.brand && p.brand.trim() !== p.name ? `\n${p.brand.trim()}` : '') + (p.phone ? `\n${p.phone}` : '');
  }

  function quoteText(v) {
    const p = prof();
    return `Dear ${v.clientName},\n\nPlease find quotation ${v.number} dated ${fd(v.date)}.\nTotal: ${inr(v.total)}` + (v.validUntil ? `\nValid until: ${fd(v.validUntil)}` : '') +
      `\n\nReply to confirm and we will get started.\n\nThank you,\n${p.name}` + (p.brand && p.brand.trim() !== p.name ? `\n${p.brand.trim()}` : '') + (p.phone ? `\n${p.phone}` : '');
  }
  // Shared with js/work.js (quotes, clients, projects, time, recurring).
  FT.inv = { P, prof, brandOf, invItems, invTotals, invoicePdf, invDue, invOver, invPill, invText, quoteText, saveItem, delItem, ensurePriv, loading, adminOnly, num, words, hexRgb, validHex, viewInvoiceEdit };
  const invById = el => P().invoices.find(x => x.id === el.dataset.id);
  FT.act({
    invF: el => { IS.f = el.dataset.v; $$('.fchips .fchip').forEach(b => b.classList.toggle('on', b === el)); renderInv(); },
    invPdf: el => { const v = invById(el); if (!v) return; try { shareSheet(invoicePdf(v)); } catch (e) { toast(e.message, 'err'); } },
    invWa: el => { const v = invById(el); if (v) window.open(waLink(v.clientPhone, invText(v)), '_blank'); },
    invDup: el => { const v = invById(el); if (!v) return; S.invCopy = v; location.hash = '#/invoice-edit/new'; },
    ipSaveTop: () => { const b = $('#ipSave'); if (b) b.click(); },
    invRem: el => { const v = invById(el); if (!v) return; addToPhone({ title: 'Invoice ' + v.number + ' due - ' + v.clientName, date: v.dueDate || addDays(today(), 7), allDay: true, alert: null, notes: 'Balance ' + inr(invDue(v)) + (v.clientPhone ? '\nPhone: ' + v.clientPhone : '') }); },
    invFinal: async el => { const v = invById(el); if (!v) return; try { await saveItem('invoice', Object.assign({}, v, { items: invItems(v), status: 'Unpaid' }), 'Marked as final'); FT.router(); } catch (e) { toast(e.message, 'err'); } },
    invCancel: async el => {
      const v = invById(el); if (!v) return;
      if (!await confirmBox('Cancel invoice ' + v.number + '?', 'It stays in the list marked Cancelled and is not counted in totals.', { danger: true, ok: 'Cancel invoice' })) return;
      try { await saveItem('invoice', Object.assign({}, v, { items: invItems(v), status: 'Cancelled' }), 'Invoice cancelled'); FT.router(); } catch (e) { toast(e.message, 'err'); }
    },
    invDel: async el => { const v = invById(el); if (!v) return; try { if (await delItem('invoice', v.id, 'invoice')) location.hash = '#/invoices'; } catch (e) { toast(e.message, 'err'); } },
    invPaid: el => {
      const v = invById(el); if (!v) return;
      const accs = pf().accounts;
      sheet(`<h3>Record payment</h3><p class="sub">${esc(v.number)}  |  balance ${inr(invDue(v))}</p>
        <div class="amt-input"><span>₹</span><input id="ipA" type="number" inputmode="decimal" value="${invDue(v)}"></div>
        <div class="fld"><label>Received on</label><div class="inp"><input id="ipD" type="date" value="${today()}" max="${today()}"></div></div>
        <div class="check"><input type="checkbox" id="ipM" checked><label for="ipM">Also add to <b>My money</b> as Freelance income</label></div>
        <div class="fld" id="ipAccW"><label>Into account</label><div class="inp"><select id="ipAcc">${accs.map(a => `<option ${/bank/i.test(a.name) ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select></div></div>
        <button class="btn primary block lg" id="ipGo">${ic('check')} Save</button>`, body => {
        $('#ipM', body).onchange = e => { $('#ipAccW', body).hidden = !e.target.checked; };
        $('#ipGo', body).onclick = async () => {
          const a = num($('#ipA', body).value), d = $('#ipD', body).value;
          if (a <= 0) return toast('Enter the amount', 'err');
          if (a > invDue(v) + 0.5) return toast('More than the balance due', 'err');
          try {
            await saveItem('invoice', Object.assign({}, v, { items: invItems(v), paid: r2(v.paid + a), paidDate: d, status: v.status === 'Draft' ? 'Unpaid' : v.status }));
            if ($('#ipM', body).checked) await saveItem('txn', { type: 'Income', amount: a, date: d, category: pf().income.indexOf('Freelance') >= 0 ? 'Freelance' : pf().income[0], account: $('#ipAcc', body).value, party: v.clientName, method: 'Bank', note: 'Invoice ' + v.number, tags: 'invoice' });
            toast('Payment recorded'); closeSheet(); FT.router();
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    }
  });

  /* ---------------- register ---------------- */
  FT.route(/^#\/notes$/, viewNotes);
  FT.route(/^#\/note\/(.+)$/, viewNote);
  FT.route(/^#\/calendar$/, viewCalendar);
  FT.route(/^#\/money$/, () => viewMoney());
  FT.route(/^#\/money-setup$/, viewMoneySetup);
  FT.route(/^#\/invoices$/, viewInvoices);
  FT.route(/^#\/invoice\/(.+)$/, viewInvoice);
  FT.route(/^#\/invoice-edit\/(.+)$/, viewInvoiceEdit);
  FT.route(/^#\/invoice-profile$/, viewInvProfile);
  FT.nav({ notes: 'more', note: 'more', calendar: 'more', money: 'more', 'money-setup': 'more', invoices: 'more', invoice: 'more', 'invoice-edit': 'more', 'invoice-profile': 'more' });
  FT._personal = { invTotals, words, eventDates, icsText, invoicePdf, calItems };
});
