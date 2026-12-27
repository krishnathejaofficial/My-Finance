/* FinTrack - PDF reports (jsPDF + AutoTable) */
(function () {
  'use strict';
  const PRIMARY = [15, 118, 110];
  const DARK = [6, 46, 43];
  const BAND = [240, 248, 246];
  const nf = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
  const rs = n => 'Rs. ' + nf.format(Math.round((Number(n) || 0) * 100) / 100);
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pd = s => { const p = String(s || '').split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); };
  const fd = s => { if (!s) return '-'; const d = pd(s); return ('0' + d.getDate()).slice(-2) + ' ' + MON[d.getMonth()] + ' ' + d.getFullYear(); };
  const stamp = () => { const d = new Date(); return fd(d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate()) + ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }); };
  const fileStamp = () => { const d = new Date(); return d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2); };
  const safe = s => String(s || '').replace(/[^\x20-\x7E]/g, '');
  const STATUS_COLOR = { 'Completed': [21, 128, 61], 'Overdue': [220, 38, 38], 'Due Today': [194, 104, 10], 'Active': [37, 99, 235] };

  function base(title, s, orientation) {
    if (!window.jspdf) throw new Error('PDF library failed to load. Check your internet connection.');
    const doc = new window.jspdf.jsPDF({ orientation: orientation || 'p', unit: 'mm', format: 'a4' });
    const W = doc.internal.pageSize.getWidth();
    doc.setFillColor(...DARK); doc.rect(0, 0, W, 30, 'F');
    doc.setFillColor(...PRIMARY); doc.rect(0, 26, W, 4, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(17);
    doc.text(safe(s.BUSINESS_NAME) || 'FinTrack', 14, 13);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
    const sub = [s.OWNER_NAME, s.OWNER_PHONE, s.BUSINESS_ADDRESS].filter(Boolean).map(safe).join('   |   ');
    if (sub) doc.text(sub.slice(0, 110), 14, 20);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5);
    doc.text(title, W - 14, 13, { align: 'right' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
    doc.text('Generated ' + stamp(), W - 14, 20, { align: 'right' });
    doc.setTextColor(30, 41, 59);
    return { doc, W, y: 38 };
  }

  function footer(doc) {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
      doc.setDrawColor(226, 232, 240); doc.line(14, H - 12, W - 14, H - 12);
      doc.setFontSize(7.5); doc.setTextColor(120);
      doc.text('System generated report - FinTrack', 14, H - 7);
      doc.text('Page ' + i + ' of ' + n, W - 14, H - 7, { align: 'right' });
    }
  }

  function kpis(doc, y, W, items, cols) {
    cols = cols || 3;
    const gap = 4, bw = (W - 28 - gap * (cols - 1)) / cols, bh = 17;
    items.forEach((it, i) => {
      const r = Math.floor(i / cols), c = i % cols;
      const x = 14 + c * (bw + gap), yy = y + r * (bh + gap);
      doc.setFillColor(...BAND); doc.roundedRect(x, yy, bw, bh, 2.5, 2.5, 'F');
      doc.setFillColor(...(it.color || PRIMARY)); doc.rect(x, yy + 3, 1.2, bh - 6, 'F');
      doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.setFont('helvetica', 'normal');
      doc.text(it.label.toUpperCase(), x + 5, yy + 6.5);
      doc.setFontSize(11.5); doc.setTextColor(...(it.color || [15, 23, 42])); doc.setFont('helvetica', 'bold');
      doc.text(String(it.value), x + 5, yy + 13);
    });
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'normal');
    return y + Math.ceil(items.length / cols) * (bh + gap) + 3;
  }

  function heading(doc, y, text) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...DARK);
    doc.text(text, 14, y);
    doc.setFont('helvetica', 'normal'); doc.setTextColor(30, 41, 59);
    return y + 3;
  }

  function table(doc, y, head, body, opts) {
    opts = opts || {};
    doc.autoTable(Object.assign({
      startY: y, head: [head], body: body, theme: 'grid',
      styles: { fontSize: 8.3, cellPadding: 2.2, lineColor: [226, 232, 240], lineWidth: 0.1, textColor: [30, 41, 59] },
      headStyles: { fillColor: PRIMARY, textColor: 255, fontStyle: 'bold', fontSize: 8.3 },
      alternateRowStyles: { fillColor: BAND },
      margin: { left: 14, right: 14, bottom: 18 }
    }, opts));
    return doc.lastAutoTable.finalY + 8;
  }

  function statusHook(colIdx) {
    return function (data) {
      if (data.section === 'body' && data.column.index === colIdx) {
        const c = STATUS_COLOR[data.cell.raw];
        if (c) { data.cell.styles.textColor = c; data.cell.styles.fontStyle = 'bold'; }
      }
    };
  }

  const money = { halign: 'right' };

  /* ---------------- Reports ---------------- */
  function portfolio(db, st, s) {
    const { doc, W } = base('Portfolio Summary', s, 'l');
    let y = 38;
    y = kpis(doc, y, W, [
      { label: 'Capital invested', value: rs(st.capital) },
      { label: 'Total disbursed', value: rs(st.disbursed) },
      { label: 'Principal with customers', value: rs(st.principalInMarket), color: [79, 70, 229] },
      { label: 'Cash in hand', value: rs(st.cashInHand), color: [13, 148, 136] },
      { label: 'Total receivable', value: rs(st.receivable) },
      { label: 'Total collected', value: rs(st.collected), color: [21, 128, 61] },
      { label: 'Outstanding', value: rs(st.outstanding), color: [220, 38, 38] },
      { label: 'Overdue', value: rs(st.overdue), color: [220, 38, 38] },
      { label: 'Interest expected', value: rs(st.interestExpected), color: [194, 104, 10] },
      { label: 'Interest earned', value: rs(st.interestEarned), color: [21, 128, 61] },
      { label: 'Loans (active / done)', value: st.activeCount + ' / ' + st.counts.Completed },
      { label: 'Overdue customers', value: String(st.counts.Overdue), color: [220, 38, 38] }
    ], 4);
    y = heading(doc, y + 2, 'Customer-wise position');
    const rows = db.customers.slice().sort((a, b) => b.balance - a.balance).map(c => [
      c.id, safe(c.name), c.phone, c.loanType, rs(c.principal), rs(c.interest), rs(c.totalPayable),
      rs(c.totalPaid), rs(c.balance), rs(c.overdueAmount), fd(c.nextDueDate), c.status
    ]);
    y = table(doc, y + 2, ['ID', 'Name', 'Phone', 'Type', 'Principal', 'Interest', 'Total', 'Paid', 'Balance', 'Overdue', 'Next Due', 'Status'], rows, {
      columnStyles: { 4: money, 5: money, 6: money, 7: money, 8: money, 9: money },
      didParseCell: statusHook(11),
      foot: [['', 'TOTAL', '', '', rs(st.disbursed), rs(st.interestExpected), rs(st.receivable), rs(st.collected), rs(st.outstanding), rs(st.overdue), '', '']],
      footStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold', halign: 'right' }
    });
    footer(doc);
    return {
      doc, filename: 'Portfolio_' + fileStamp() + '.pdf',
      text: (s.BUSINESS_NAME || 'FinTrack') + ' - Portfolio summary (' + stamp() + ')\n' +
        'Disbursed: ' + rs(st.disbursed) + '\nCollected: ' + rs(st.collected) + '\nOutstanding: ' + rs(st.outstanding) +
        '\nOverdue: ' + rs(st.overdue) + '\nInterest earned: ' + rs(st.interestEarned) + '\nActive loans: ' + st.activeCount
    };
  }

  function collections(db, from, to, s) {
    const list = db.payments.filter(p => p.date >= from && p.date <= to)
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
    const total = list.reduce((a, p) => a + p.amount, 0);
    const byMode = {};
    list.forEach(p => { byMode[p.mode] = (byMode[p.mode] || 0) + p.amount; });
    const { doc, W } = base('Collections Report', s, 'p');
    let y = 38;
    doc.setFontSize(10); doc.text('Period: ' + fd(from) + '  to  ' + fd(to), 14, y); y += 6;
    const items = [{ label: 'Total collected', value: rs(total), color: [21, 128, 61] }, { label: 'Payments', value: String(list.length) },
      { label: 'Customers paid', value: String(new Set(list.map(p => p.customerId)).size) }];
    Object.keys(byMode).forEach(m => items.push({ label: 'By ' + m, value: rs(byMode[m]) }));
    y = kpis(doc, y, W, items, 3);
    const rows = list.map((p, i) => [i + 1, fd(p.date), p.day, p.time, safe(p.customerName), p.mode, safe(p.reference), rs(p.amount)]);
    y = table(doc, y + 2, ['#', 'Date', 'Day', 'Time', 'Customer', 'Mode', 'Reference', 'Amount'], rows.length ? rows : [['', 'No payments in this period', '', '', '', '', '', '']], {
      columnStyles: { 7: money },
      foot: rows.length ? [['', '', '', '', '', '', 'TOTAL', rs(total)]] : undefined,
      footStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold', halign: 'right' }
    });
    footer(doc);
    return {
      doc, filename: 'Collections_' + from + '_to_' + to + '.pdf',
      text: (s.BUSINESS_NAME || 'FinTrack') + ' - Collections ' + fd(from) + ' to ' + fd(to) + '\nTotal: ' + rs(total) + ' from ' + list.length + ' payment(s)'
    };
  }

  function overdue(db, s) {
    const list = db.customers.filter(c => c.status === 'Overdue').sort((a, b) => b.overdueAmount - a.overdueAmount);
    const tot = list.reduce((a, c) => a + c.overdueAmount, 0);
    const bal = list.reduce((a, c) => a + c.balance, 0);
    const { doc, W } = base('Overdue Report', s, 'p');
    let y = kpis(doc, 38, W, [
      { label: 'Overdue customers', value: String(list.length), color: [220, 38, 38] },
      { label: 'Overdue amount', value: rs(tot), color: [220, 38, 38] },
      { label: 'Their balance', value: rs(bal) }
    ], 3);
    const rows = list.map(c => [c.id, safe(c.name), c.phone, fd(c.nextDueDate), fd(c.lastPaymentDate), rs(c.installmentAmount), rs(c.overdueAmount), rs(c.balance)]);
    table(doc, y + 2, ['ID', 'Name', 'Phone', 'Due Since', 'Last Paid', 'Installment', 'Overdue', 'Balance'],
      rows.length ? rows : [['', 'No overdue customers', '', '', '', '', '', '']], {
        columnStyles: { 5: money, 6: Object.assign({ textColor: [220, 38, 38], fontStyle: 'bold' }, money), 7: money }
      });
    footer(doc);
    return {
      doc, filename: 'Overdue_' + fileStamp() + '.pdf',
      text: (s.BUSINESS_NAME || 'FinTrack') + ' - Overdue report\n' + list.length + ' customer(s), overdue ' + rs(tot) +
        (list.length ? '\n\n' + list.slice(0, 15).map(c => c.name + ' (' + c.phone + '): ' + rs(c.overdueAmount)).join('\n') : '')
    };
  }

  function dues(db, s, until) {
    const t = db.today;
    const list = db.customers.filter(c => c.balance > 0 && c.nextDueDate && c.nextDueDate <= until)
      .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
    const { doc, W } = base('Collection Due List', s, 'p');
    let y = 38;
    doc.setFontSize(10); doc.text('Dues up to ' + fd(until), 14, y); y += 6;
    y = kpis(doc, y, W, [
      { label: 'Customers', value: String(list.length) },
      { label: 'Overdue', value: rs(list.reduce((a, c) => a + c.overdueAmount, 0)), color: [220, 38, 38] },
      { label: 'Balance', value: rs(list.reduce((a, c) => a + c.balance, 0)) }
    ], 3);
    const rows = list.map(c => [safe(c.name), c.phone, fd(c.nextDueDate), c.nextDueDate < t ? 'Overdue' : (c.nextDueDate === t ? 'Due Today' : 'Active'), rs(c.installmentAmount), rs(c.overdueAmount), rs(c.balance), '']);
    table(doc, y + 2, ['Name', 'Phone', 'Due Date', 'Status', 'Installment', 'Overdue', 'Balance', 'Collected'], rows.length ? rows : [['No dues', '', '', '', '', '', '', '']], {
      columnStyles: { 4: money, 5: money, 6: money, 7: { cellWidth: 22 } }, didParseCell: statusHook(3)
    });
    footer(doc);
    return { doc, filename: 'Due_List_' + fileStamp() + '.pdf', text: (s.BUSINESS_NAME || 'FinTrack') + ' - Due list up to ' + fd(until) + ': ' + list.length + ' customer(s)' };
  }

  function statement(c, pays, s, sched) {
    const { doc, W } = base('Customer Statement', s, 'p');
    let y = 38;
    doc.setFillColor(...BAND); doc.roundedRect(14, y, W - 28, 30, 3, 3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...DARK);
    doc.text(safe(c.name), 19, y + 8);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.8); doc.setTextColor(71, 85, 105);
    doc.text('Customer ID: ' + c.id + '     Phone: ' + c.phone + (c.email ? '     Email: ' + safe(c.email) : ''), 19, y + 14);
    if (c.address) doc.text('Address: ' + safe(c.address).slice(0, 100), 19, y + 19);
    doc.text(c.interestOnly
      ? 'Loan: Interest only  |  ' + rs(c.installmentAmount) + ' interest a month' + (c.interestMode === 'PERCENT' ? ' (' + c.rate + '%)' : '') +
        '  |  Loan date ' + fd(c.startDate) + '  |  Principal due ' + (c.months > 0 ? fd(c.finalDueDate) : 'when settled')
      : 'Loan: ' + c.loanType + '  |  ' + c.frequency + ' x ' + c.installments + ' @ ' + rs(c.installmentAmount) +
      '  |  Loan date ' + fd(c.startDate) + '  |  Final due ' + fd(c.finalDueDate), 19, y + 25);
    const col = STATUS_COLOR[c.status] || PRIMARY;
    doc.setFillColor(...col); doc.roundedRect(W - 50, y + 4, 32, 7, 2, 2, 'F');
    doc.setTextColor(255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
    doc.text(c.status.toUpperCase(), W - 34, y + 8.8, { align: 'center' });
    y += 36;
    y = kpis(doc, y, W, c.interestOnly ? [
      { label: 'Principal given', value: rs(c.principal) },
      { label: 'Principal left', value: rs(c.principalLeft), color: c.principalLeft > 0 ? [220, 38, 38] : [21, 128, 61] },
      { label: 'Interest received', value: rs(c.interestPaid), color: [21, 128, 61] },
      { label: 'Interest pending', value: rs(c.interestPending), color: c.interestPending > 0 ? [194, 104, 10] : undefined },
      { label: 'To settle today', value: rs(c.balance), color: c.balance > 0 ? [220, 38, 38] : [21, 128, 61] },
      { label: c.overdueAmount > 0 ? 'Overdue' : 'Next due', value: c.overdueAmount > 0 ? rs(c.overdueAmount) : fd(c.nextDueDate), color: c.overdueAmount > 0 ? [220, 38, 38] : undefined }
    ] : [
      { label: 'Principal', value: rs(c.principal) },
      { label: 'Interest', value: rs(c.interest), color: [194, 104, 10] },
      { label: 'Total payable', value: rs(c.totalPayable) },
      { label: 'Total paid', value: rs(c.totalPaid), color: [21, 128, 61] },
      { label: 'Balance', value: rs(c.balance), color: c.balance > 0 ? [220, 38, 38] : [21, 128, 61] },
      { label: c.overdueAmount > 0 ? 'Overdue' : 'Next due', value: c.overdueAmount > 0 ? rs(c.overdueAmount) : fd(c.nextDueDate), color: c.overdueAmount > 0 ? [220, 38, 38] : undefined }
    ], 3);
    y = heading(doc, y + 2, 'Payment history (' + pays.length + ')');
    const rows = pays.map((p, i) => [i + 1, fd(p.date), p.day, p.time, p.mode, c.interestOnly && p._int != null ? (p._prin > 0 ? (p._int > 0 ? 'Int ' + rs(p._int) + ' + Prin ' + rs(p._prin) : 'Principal') : 'Interest') : safe(p.reference), rs(p.amount), rs(p.balanceAfter)]);
    y = table(doc, y + 2, ['#', 'Date', 'Day', 'Time', 'Mode', c.interestOnly ? 'For' : 'Reference', 'Amount', 'Balance'],
      rows.length ? rows : [['', 'No payments yet', '', '', '', '', '', '']], {
        columnStyles: { 6: Object.assign({ textColor: [21, 128, 61], fontStyle: 'bold' }, money), 7: money },
        foot: rows.length ? [['', '', '', '', '', 'TOTAL PAID', rs(c.totalPaid), rs(c.balance)]] : undefined,
        footStyles: { fillColor: DARK, textColor: 255, fontStyle: 'bold', halign: 'right' }
      });
    if (sched && sched.length && sched.length <= 400) {
      y = heading(doc, y, c.interestOnly ? 'Monthly interest and principal' : 'Installment schedule');
      table(doc, y + 2, ['#', 'Due Date', 'Day', 'Amount', 'Status'], sched.map((r, i) => [r.kind === 'Principal' ? 'Principal' : i + 1, r.date ? fd(r.date) : 'When settled', r.date ? r.day : '', rs(r.amount), r.status]), {
        columnStyles: { 3: money },
        didParseCell: function (d) {
          if (d.section === 'body' && d.column.index === 4) {
            const m = { Paid: [21, 128, 61], Overdue: [220, 38, 38], 'Due Today': [194, 104, 10], Partial: [37, 99, 235] }[d.cell.raw];
            if (m) { d.cell.styles.textColor = m; d.cell.styles.fontStyle = 'bold'; }
          }
        }
      });
    }
    footer(doc);
    return {
      doc, filename: 'Statement_' + c.id + '_' + safe(c.name).replace(/\s+/g, '_') + '.pdf',
      text: 'Statement - ' + c.name + ' (' + c.id + ')\nTotal: ' + rs(c.totalPayable) + '\nPaid: ' + rs(c.totalPaid) + '\nBalance: ' + rs(c.balance) + '\nStatus: ' + c.status
    };
  }

  function capital(db, st, s) {
    const { doc, W } = base('Capital Ledger', s, 'p');
    let y = kpis(doc, 38, W, [
      { label: 'Net capital', value: rs(st.capital) },
      { label: 'Disbursed', value: rs(st.disbursed) },
      { label: 'Cash in hand', value: rs(st.cashInHand), color: [13, 148, 136] }
    ], 3);
    const rows = db.capital.slice().sort((a, b) => a.date.localeCompare(b.date)).map((k, i) => [i + 1, fd(k.date), k.type, safe(k.note), (k.type === 'Withdrawal' ? '- ' : '') + rs(k.amount)]);
    table(doc, y + 2, ['#', 'Date', 'Type', 'Note', 'Amount'], rows.length ? rows : [['', 'No entries', '', '', '']], { columnStyles: { 4: money } });
    footer(doc);
    return { doc, filename: 'Capital_' + fileStamp() + '.pdf', text: 'Capital ledger - net ' + rs(st.capital) };
  }

  window.Reports = { portfolio, collections, overdue, dues, statement, capital, rs };
})();
