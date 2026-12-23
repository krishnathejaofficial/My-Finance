/* =====================================================================
 * FinTrack tools: UPI collect, QR scanner, calculators, install app.
 * Plugs into js/app.js through window.FT_EXT (see the FT object there).
 * ===================================================================== */
(window.FT_EXT = window.FT_EXT || []).push(function (FT) {
  'use strict';
  const { S, LS, $, $$, esc, ic, icons, inr, r2, nf, pad, ymd, pd, today, addDays, fd, set, api, toast, sheet, closeSheet,
    setTop, view, emptyState, qrCanvas, upiUrl, downloadBlob, blobToB64, copyText, waLink, smsLink, isAdmin, isIOS, dueNow } = FT;

  const num = v => { const n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0; };
  const pct = n => nf.format(r2(n)) + '%';

  /* =====================================================================
   * UPI COLLECT
   * ===================================================================== */
  const U = { amt: '', note: '', cust: '', phone: '' };

  function viewUpi() {
    const s = set();
    setTop('UPI collect', { sub: s.UPI_ID || 'Scan & pay QR', actions: [['scan-line', 'nav:#/scan']] });
    if (!s.UPI_ID) {
      view(`<div class="card">${emptyState('qr-code', 'UPI ID not set', 'Add your UPI ID to create payment QR codes.',
        isAdmin() ? `<button class="btn primary" data-act="nav" data-to="#/settings/upi" style="margin-top:12px">${ic('settings')} Open UPI settings</button>` : '<div class="alert warn" style="margin-top:12px">Ask the admin to add a UPI ID.</div>')}</div>`);
      return;
    }
    const custs = S.db.customers.filter(c => c.balance > 0).sort((a, b) => a.name.localeCompare(b.name));
    const hist = LS.get('upiHist', []);
    view(`
      <div class="card upi-card">
        <label class="fl">Amount to collect</label>
        <div class="amt-input big"><span>₹</span><input id="uAmt" type="number" inputmode="decimal" step="any" min="0" placeholder="0" value="${esc(U.amt)}"></div>
        <div class="quick" id="uQuick">${[100, 200, 500, 1000, 2000, 5000].map(v => `<button type="button" data-v="${v}">+${nf.format(v)}</button>`).join('')}<button type="button" data-v="0">Clear</button></div>
        <div class="fld"><label>Purpose (shown in the UPI app)</label><div class="inp"><input id="uNote" maxlength="50" placeholder="e.g. Loan installment, Rent" value="${esc(U.note)}"></div></div>
        <div class="grid2">
          <div class="fld"><label>Customer (optional)</label><div class="inp"><select id="uCust"><option value="">Not linked</option>${custs.map(c => `<option value="${esc(c.id)}" ${c.id === U.cust ? 'selected' : ''}>${esc(c.name)} | ${inr(c.balance)}</option>`).join('')}</select></div></div>
          <div class="fld"><label>Send to mobile</label><div class="inp"><input id="uPhone" type="tel" inputmode="tel" placeholder="Optional" value="${esc(U.phone)}"></div></div>
        </div>
      </div>
      <div class="card center">
        <div class="qr-box upi-qr" id="uBox"></div>
        <div class="small muted" id="uHint"></div>
        <div class="brand-line">${ic('badge-check')} Shown as <b>${esc(FT.brandName())}</b>${FT.isAdmin() ? ` <a href="#/settings/business">Change</a>` : ''}</div>
        <button class="btn primary block lg" id="uFull" style="margin-top:12px">${ic('maximize')} Show QR full screen</button>
        <div class="btn-grid" style="margin-top:10px">
          <button class="btn wa" id="uShare">${ic('share-2')} Share QR</button>
          <button class="btn outline" id="uWa">${ic('message-circle')} WhatsApp</button>
          <button class="btn outline" id="uSms">${ic('message-square-text')} SMS</button>
          <button class="btn outline" id="uMail">${ic('mail')} Email</button>
          <button class="btn outline" id="uDl">${ic('download')} Download</button>
          <button class="btn outline" id="uCopy">${ic('copy')} Copy UPI link</button>
        </div>
        <button class="btn outline block" id="uRec" style="margin-top:10px" hidden>${ic('hand-coins')} Payment received? Record it</button>
      </div>
      ${hist.length ? `<div class="card"><div class="card-h">Recent requests <button class="link-btn" id="uClr">${ic('trash-2')} Clear</button></div>
        <div class="chip-wrap">${hist.map((h, i) => `<button class="hchip" data-i="${i}"><b>${h.amt ? inr(h.amt) : 'Any amount'}</b><small>${esc(h.note || h.name || '')}</small></button>`).join('')}</div></div>` : ''}
      <div class="alert info">${ic('shield-check')}<div>Money goes straight to <b>${esc(s.UPI_ID)}</b>. Always confirm in your bank or UPI app that the payment arrived before you record it.</div></div>`);

    const A = $('#uAmt'), N = $('#uNote'), C = $('#uCust'), P = $('#uPhone');
    let cv = null;
    const cust = () => S.cmap[C.value];
    const amount = () => r2(num(A.value));
    const label = () => N.value.trim() || (cust() ? 'Loan ' + cust().id + ' ' + cust().name : '');
    const msg = () => {
      const a = amount(), c = cust();
      return `Dear ${c ? c.name : 'Customer'},\nPlease pay ${a ? inr(a) : 'the amount'} to ${s.UPI_NAME || s.BUSINESS_NAME || ''}.\n` +
        (label() ? `Purpose: ${label()}\n` : '') + `UPI ID: ${s.UPI_ID}\n\nScan the QR with any UPI app (GPay, PhonePe, Paytm, BHIM).` +
        (c ? `\nBalance after this payment: ${inr(Math.max(0, c.balance - a))}` : '') + `\n\nThank you - ${s.BUSINESS_NAME || ''}`;
    };
    const draw = () => {
      U.amt = A.value; U.note = N.value; U.cust = C.value; U.phone = P.value;
      const a = amount(), c = cust();
      try {
        cv = qrCanvas(upiUrl(a, label()), { title: s.BUSINESS_NAME || 'Pay', amount: a ? inr(a) : 'Any amount', sub1: 'Pay to ' + s.UPI_ID, sub2: c ? c.name + '  |  Balance ' + inr(c.balance) : (label() || 'Scan with any UPI app') });
        const img = new Image(); img.src = cv.toDataURL('image/png'); img.alt = 'UPI QR code';
        $('#uBox').innerHTML = ''; $('#uBox').appendChild(img);
        $('#uHint').textContent = a ? 'The amount is fixed inside the QR. The payer cannot change it.' : 'No amount set: the payer types the amount.';
      } catch (e) { $('#uBox').innerHTML = `<div class="alert err">${esc(e.message)}</div>`; }
      $('#uRec').hidden = !c;
    };
    const remember = () => {
      const a = amount(); const c = cust();
      const h = LS.get('upiHist', []).filter(x => !(x.amt === a && x.note === N.value.trim() && x.cust === C.value));
      h.unshift({ amt: a, note: N.value.trim(), cust: C.value, name: c ? c.name : '', at: Date.now() });
      LS.set('upiHist', h.slice(0, 12));
    };
    const blob = () => new Promise(r => cv.toBlob(r, 'image/png'));
    const fname = () => `UPI_${amount() || 'any'}_${today()}.png`;
    const phone = () => P.value.trim() || (cust() ? cust().phone : '');

    A.oninput = draw; N.oninput = draw; P.oninput = draw;
    C.onchange = () => { const c = cust(); if (c) { if (!amount()) A.value = dueNow(c) || Math.min(c.installmentAmount, c.balance); if (!P.value) P.value = c.phone || ''; } draw(); };
    $('#uQuick').onclick = e => { const b = e.target.closest('button'); if (!b) return; const v = +b.dataset.v; A.value = v ? r2(amount() + v) : ''; draw(); };
    $('#uFull').onclick = () => { remember(); fullQr(upiUrl(amount(), label()), amount(), label()); };
    $('#uShare').onclick = async () => {
      remember();
      try {
        const file = new File([await blob()], fname(), { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: msg(), title: 'Payment request' }); return; }
        downloadBlob(await blob(), fname()); toast('QR downloaded. Attach it in WhatsApp or email.');
      } catch (e) { if (e.name !== 'AbortError') toast(e.message, 'err'); }
    };
    $('#uWa').onclick = () => { remember(); window.open(waLink(phone(), msg()), '_blank'); };
    $('#uSms').onclick = () => { remember(); location.href = smsLink(phone(), msg()); };
    $('#uDl').onclick = async () => { remember(); downloadBlob(await blob(), fname()); };
    $('#uCopy').onclick = () => copyText(upiUrl(amount(), label()));
    $('#uMail').onclick = () => {
      const c = cust();
      sheet(`<h3>Email the QR</h3><p class="sub">The QR image is attached. Sent from your Google account.</p>
        <div class="fld"><label>Email to</label><div class="inp"><input id="emTo" type="email" value="${esc(c && c.email || '')}" placeholder="name@example.com"></div></div>
        <button class="btn primary block" id="emGo">${ic('send')} Send email</button>`, async body => {
        $('#emGo', body).onclick = async () => {
          const to = $('#emTo', body).value.trim(); if (!to) return toast('Enter an email', 'err');
          try {
            remember();
            const r = await api('emailReport', { to, subject: (s.BUSINESS_NAME || 'Payment') + ' - Payment request ' + (amount() ? inr(amount()).replace('₹', 'Rs. ') : ''), message: msg().replace(/₹/g, 'Rs. '), filename: fname(), base64: await blobToB64(await blob()), mime: 'image/png' });
            toast('Email sent (' + r.remaining + ' left today)'); closeSheet();
          } catch (e) { toast(e.message, 'err'); }
        };
      });
    };
    $('#uRec').onclick = () => {
      const c = cust(); if (!c) return;
      FT.openPaySheet(c);
      setTimeout(() => {
        const m = $('#pAmt'); if (m && amount()) { m.value = amount(); m.dispatchEvent(new Event('input')); }
        const b = $('#pMode button[data-v="UPI"]'); if (b) b.click();
      }, 30);
    };
    const clr = $('#uClr'); if (clr) clr.onclick = () => { LS.del('upiHist'); viewUpi(); icons(); };
    $$('.hchip').forEach(b => b.onclick = () => {
      const h = hist[+b.dataset.i]; A.value = h.amt || ''; N.value = h.note || ''; C.value = h.cust && S.cmap[h.cust] ? h.cust : ''; draw();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    draw();
  }

  // Big QR on a white screen that the payer can scan from your phone.
  async function fullQr(upiText, amount, label) {
    const s = set(), cv = qrCanvas(upiText);
    const ov = document.createElement('div');
    ov.className = 'qr-full';
    ov.innerHTML = `<button class="qf-x" aria-label="Close">${ic('x')}</button>
      <div class="qf-biz">${esc(s.BUSINESS_NAME || '')}</div>
      <div class="qf-amt">${amount ? inr(amount) : 'Enter amount in app'}</div>
      ${label ? `<div class="qf-note">${esc(label)}</div>` : ''}
      <img alt="UPI QR" src="${cv.toDataURL('image/png')}">
      <div class="qf-upi">${ic('badge-check')} ${esc(s.UPI_NAME || s.BUSINESS_NAME || '')}  |  ${esc(s.UPI_ID)}</div>
      <div class="qf-apps">GPay  ·  PhonePe  ·  Paytm  ·  BHIM  ·  any UPI app</div>
      <div class="qf-tip">${ic('sun')} Turn up screen brightness for faster scanning</div>`;
    document.body.appendChild(ov);
    icons();
    let lock = null;
    try { if (navigator.wakeLock) lock = await navigator.wakeLock.request('screen'); } catch (e) {}
    const close = () => { ov.remove(); try { lock && lock.release(); } catch (e) {} window.removeEventListener('hashchange', close); };
    $('.qf-x', ov).onclick = close;
    window.addEventListener('hashchange', close);
    try { if (ov.requestFullscreen && !isIOS) await ov.requestFullscreen(); } catch (e) {}
    ov.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && ov.isConnected) close(); });
  }

  /* =====================================================================
   * QR SCANNER  (native BarcodeDetector when available, jsQR fallback)
   * ===================================================================== */
  const JSQR_URL = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
  let jsqrP = null;
  const loadJsQR = () => jsqrP || (jsqrP = new Promise((res, rej) => {
    if (window.jsQR) return res(window.jsQR);
    const sc = document.createElement('script'); sc.src = JSQR_URL; sc.async = true;
    sc.onload = () => res(window.jsQR); sc.onerror = () => { jsqrP = null; rej(new Error('Scanner library could not load. Check internet.')); };
    document.head.appendChild(sc);
  }));
  let nativeDet;
  async function detector() {
    if (nativeDet !== undefined) return nativeDet;
    nativeDet = null;
    try {
      if ('BarcodeDetector' in window) {
        const f = await window.BarcodeDetector.getSupportedFormats();
        if (f.indexOf('qr_code') >= 0) nativeDet = new window.BarcodeDetector({ formats: ['qr_code'] });
      }
    } catch (e) { nativeDet = null; }
    return nativeDet;
  }

  const SC = { stream: null, raf: 0, busy: false, frame: 0, facing: 'environment', paused: false };
  function stopScan() {
    cancelAnimationFrame(SC.raf); SC.raf = 0;
    if (SC.stream) SC.stream.getTracks().forEach(t => t.stop());
    SC.stream = null;
  }
  window.addEventListener('hashchange', () => { if (location.hash !== '#/scan') stopScan(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && SC.stream) stopScan(); });

  function viewScan() {
    setTop('QR scanner', { back: '#/upi', sub: 'Check a QR before you pay' });
    const hist = LS.get('scanHist', []);
    view(`<div class="scan-wrap" id="scWrap">
        <video id="scVid" playsinline muted autoplay></video>
        <div class="scan-frame"><i></i><i></i><i></i><i></i><div class="scan-laser"></div></div>
        <div class="scan-msg" id="scMsg">Starting camera...</div>
        <div class="scan-ctrl">
          <button class="sc-b" id="scTorch" hidden aria-label="Flashlight">${ic('flashlight')}</button>
          <button class="sc-b" id="scFlip" aria-label="Switch camera">${ic('switch-camera')}</button>
          <label class="sc-b" aria-label="Scan from photo">${ic('image')}<input type="file" id="scFile" accept="image/*" hidden></label>
        </div>
        <input type="range" id="scZoom" class="scan-zoom" hidden>
      </div>
      <div class="small muted center" style="margin:8px 4px 14px">Hold the QR inside the frame. Works with UPI QR codes, links and text. Use the photo button to scan a screenshot.</div>
      <div class="card"><div class="card-h">Scan history ${hist.length ? `<button class="link-btn" id="scClr">${ic('trash-2')} Clear</button>` : ''}</div>
        ${hist.length ? `<div class="list">${hist.map((h, i) => `<button class="li" data-i="${i}"><div class="pi-ic ${h.kind === 'upi' ? 'c-indigo' : h.kind === 'url' ? 'c-blue' : 'c-teal'}">${ic(h.kind === 'upi' ? 'indian-rupee' : h.kind === 'url' ? 'link' : 'text')}</div>
          <div class="li-main"><b>${esc(h.title)}</b><small>${esc(h.sub || '')}</small></div><div class="li-end"><small>${FT.fdt(new Date(h.at).toISOString())}</small></div></button>`).join('')}</div>`
          : emptyState('scan-line', 'Nothing scanned yet', 'Scanned codes are kept here on this phone')}</div>`);
    $$('#view .li[data-i]').forEach(b => b.onclick = () => showResult(hist[+b.dataset.i].text, true));
    const clr = $('#scClr'); if (clr) clr.onclick = () => { LS.del('scanHist'); viewScan(); icons(); };
    $('#scFlip').onclick = () => { SC.facing = SC.facing === 'environment' ? 'user' : 'environment'; startCam(); };
    $('#scFile').onchange = e => { const f = e.target.files[0]; if (f) scanFile(f); e.target.value = ''; };
    startCam();
  }

  async function startCam() {
    stopScan();
    const msg = $('#scMsg');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg.textContent = 'Camera needs the https website. Use the photo button instead.'; return; }
    try {
      SC.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: SC.facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      msg.textContent = e.name === 'NotAllowedError' ? 'Camera permission denied. Allow camera in browser settings, or scan a photo.' : 'Camera not available. Use the photo button.';
      return;
    }
    if (location.hash !== '#/scan') { stopScan(); return; }
    const vid = $('#scVid'); vid.srcObject = SC.stream;
    try { await vid.play(); } catch (e) {}
    msg.textContent = 'Point at a QR code';
    const track = SC.stream.getVideoTracks()[0];
    const caps = track.getCapabilities ? track.getCapabilities() : {};
    try { if (caps.focusMode && caps.focusMode.indexOf('continuous') >= 0) await track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }); } catch (e) {}
    const tb = $('#scTorch');
    if (caps.torch) {
      tb.hidden = false; let on = false;
      tb.onclick = async () => { on = !on; try { await track.applyConstraints({ advanced: [{ torch: on }] }); tb.classList.toggle('on', on); } catch (e) { toast('Flashlight not available', 'err'); } };
    }
    const z = $('#scZoom');
    if (caps.zoom && caps.zoom.max > caps.zoom.min) {
      z.hidden = false; z.min = caps.zoom.min; z.max = Math.min(caps.zoom.max, caps.zoom.min * 8); z.step = caps.zoom.step || 0.1;
      z.value = (track.getSettings && track.getSettings().zoom) || caps.zoom.min;
      z.oninput = () => track.applyConstraints({ advanced: [{ zoom: +z.value }] }).catch(() => {});
    }
    const det = await detector();
    if (!det) { try { await loadJsQR(); } catch (e) { msg.textContent = e.message; return; } }
    SC.paused = false;
    loop(vid, det);
  }

  const cvs = document.createElement('canvas');
  const ctx2 = cvs.getContext('2d', { willReadFrequently: true });

  // jsQR on a frame: alternates full frame / centre crop and normal / inverted
  // colours so small, dark-mode and low-contrast codes are still found.
  function jsqrFrame(src, w, h, frame) {
    const crop = frame % 2 === 1;
    const sw = crop ? w * 0.62 : w, sh = crop ? h * 0.62 : h;
    const sx = (w - sw) / 2, sy = (h - sh) / 2;
    const scale = Math.min(1, 900 / Math.max(sw, sh));
    cvs.width = Math.round(sw * scale); cvs.height = Math.round(sh * scale);
    ctx2.drawImage(src, sx, sy, sw, sh, 0, 0, cvs.width, cvs.height);
    const d = ctx2.getImageData(0, 0, cvs.width, cvs.height);
    const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: frame % 3 === 2 ? 'attemptBoth' : 'dontInvert' });
    return r && r.data ? r.data : null;
  }

  function loop(vid, det) {
    let last = 0;
    const tick = async t => {
      if (!SC.stream) return;
      SC.raf = requestAnimationFrame(tick);
      if (SC.busy || SC.paused || t - last < (det ? 90 : 140) || vid.readyState < 2) return;
      last = t; SC.busy = true; SC.frame++;
      try {
        let text = null;
        if (det) { const codes = await det.detect(vid); if (codes.length) text = codes[0].rawValue; }
        else text = jsqrFrame(vid, vid.videoWidth, vid.videoHeight, SC.frame);
        if (text) { SC.paused = true; found(text); }
      } catch (e) { /* frame not ready */ }
      SC.busy = false;
    };
    SC.raf = requestAnimationFrame(tick);
  }

  async function scanFile(file) {
    try {
      const bmp = await createImageBitmap(file);
      let text = null;
      const det = await detector();
      if (det) { const c = await det.detect(bmp); if (c.length) text = c[0].rawValue; }
      if (!text) {
        await loadJsQR();
        for (const max of [1000, 1600, 600, 2400]) {
          const sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
          cvs.width = Math.round(bmp.width * sc); cvs.height = Math.round(bmp.height * sc);
          ctx2.drawImage(bmp, 0, 0, cvs.width, cvs.height);
          const d = ctx2.getImageData(0, 0, cvs.width, cvs.height);
          const r = window.jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' });
          if (r && r.data) { text = r.data; break; }
        }
      }
      if (text) found(text); else toast('No QR code found in this photo. Try a clearer or cropped image.', 'err');
    } catch (e) { toast(e.message || 'Could not read the image', 'err'); }
  }

  function beep() {
    try {
      const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      const a = new A(), o = a.createOscillator(), g = a.createGain();
      o.frequency.value = 1240; g.gain.value = 0.08; o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime + 0.09);
      setTimeout(() => a.close(), 300);
    } catch (e) {}
  }

  function found(text) {
    if (navigator.vibrate) navigator.vibrate(70);
    beep();
    const wrap = $('#scWrap'); if (wrap) { wrap.classList.add('hit'); setTimeout(() => wrap.classList.remove('hit'), 500); }
    showResult(text);
  }

  const VPA_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
  function parseQr(text) {
    const t = String(text || '').trim();
    if (/^upi:\/\//i.test(t)) {
      const q = t.replace(/^upi:\/\/[^?]*\??/i, '');
      const p = {};
      q.split('&').forEach(kv => { const i = kv.indexOf('='); if (i > 0) { try { p[kv.slice(0, i).toLowerCase()] = decodeURIComponent(kv.slice(i + 1).replace(/\+/g, ' ')); } catch (e) { p[kv.slice(0, i).toLowerCase()] = kv.slice(i + 1); } } });
      return { kind: 'upi', p, raw: t, title: p.pn || p.pa || 'UPI payment', sub: (p.pa || '') + (p.am ? '  |  ' + inr(p.am) : '') };
    }
    if (/^https?:\/\//i.test(t)) { let u = null; try { u = new URL(t); } catch (e) {} return { kind: 'url', u, raw: t, title: u ? u.hostname : t, sub: t.slice(0, 80) }; }
    if (/^(tel|mailto|sms|smsto):/i.test(t)) return { kind: 'contact', raw: t, title: t.replace(/^\w+:/, ''), sub: t.split(':')[0].toUpperCase() };
    return { kind: 'text', raw: t, title: t.slice(0, 60) || '(empty)', sub: t.length > 60 ? t.length + ' characters' : 'Text' };
  }

  function showResult(text, fromHist) {
    const r = parseQr(text), s = set();
    if (!fromHist) {
      const h = LS.get('scanHist', []).filter(x => x.text !== r.raw);
      h.unshift({ text: r.raw, kind: r.kind, title: r.title, sub: r.sub, at: Date.now() });
      LS.set('scanHist', h.slice(0, 25));
    }
    let html = '';
    if (r.kind === 'upi') {
      const p = r.p, checks = [];
      const ok = (good, t) => checks.push(`<div class="chk ${good === true ? 'ok' : good === false ? 'bad' : 'warn'}">${ic(good === true ? 'circle-check' : good === false ? 'circle-x' : 'triangle-alert')}<span>${t}</span></div>`);
      ok(VPA_RE.test(p.pa || ''), p.pa ? 'UPI ID format is valid' : 'No UPI ID inside this QR');
      if (p.pa && s.UPI_ID && p.pa.toLowerCase() === s.UPI_ID.toLowerCase()) ok(true, 'This is <b>your own</b> UPI ID');
      ok(!p.cu || p.cu === 'INR' ? true : false, 'Currency: ' + esc(p.cu || 'INR'));
      if (p.am) ok(null, 'Amount is fixed in the QR: <b>' + inr(p.am) + '</b>. Make sure it is correct.');
      if (p.mc && p.mc !== '0000') ok(true, 'Merchant QR (category ' + esc(p.mc) + ')');
      if (!p.pn) ok(null, 'No payee name in the QR. Check the name your UPI app shows before paying.');
      ok(null, 'Scanning a QR is only needed to <b>pay</b>. Never enter your UPI PIN to <b>receive</b> money.');
      html = `<div class="res-head"><div class="pi-ic c-indigo">${ic('indian-rupee')}</div><div><b>${esc(p.pn || 'UPI payee')}</b><small>${esc(p.pa || '-')}</small></div></div>
        <dl class="kv">${[['UPI ID', p.pa], ['Name', p.pn], ['Amount', p.am ? inr(p.am) : 'Not set'], ['Note', p.tn], ['Reference', p.tr]].filter(x => x[1]).map(x => `<div><dt>${x[0]}</dt><dd>${esc(x[1])}</dd></div>`).join('')}</dl>
        <div class="checks">${checks.join('')}</div>
        <div class="fld"><label>Amount to pay</label><div class="inp has-pre"><span class="pre">₹</span><input id="rAmt" type="number" inputmode="decimal" value="${esc(p.am || '')}" ${p.am ? 'readonly' : ''}></div></div>
        <button class="btn primary block lg" id="rPay">${ic('send')} Pay with UPI app</button>
        <div class="btn-grid" style="margin-top:10px"><button class="btn outline" id="rCopyId">${ic('copy')} Copy UPI ID</button><button class="btn outline" id="rCopy">${ic('clipboard')} Copy full code</button></div>`;
    } else if (r.kind === 'url') {
      const u = r.u, own = u && u.origin === location.origin;
      const custId = own && /pay\.html$/.test(u.pathname) ? u.searchParams.get('id') : '';
      const risky = u && (u.protocol !== 'https:' || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) || /(bit\.ly|tinyurl|goo\.gl|is\.gd|t\.co|cutt\.ly)$/i.test(u.hostname) || /xn--/.test(u.hostname));
      html = `<div class="res-head"><div class="pi-ic c-blue">${ic('link')}</div><div><b>${esc(u ? u.hostname : 'Link')}</b><small style="word-break:break-all">${esc(r.raw)}</small></div></div>
        <div class="checks">
          ${u && u.protocol === 'https:' ? `<div class="chk ok">${ic('lock')}<span>Secure link (https)</span></div>` : `<div class="chk bad">${ic('lock-open')}<span>Not secure (no https)</span></div>`}
          ${risky ? `<div class="chk warn">${ic('triangle-alert')}<span>This looks like a short or unusual link. Open only if you trust the sender.</span></div>` : ''}
          ${own ? `<div class="chk ok">${ic('badge-check')}<span>This is a link from your own app</span></div>` : ''}
        </div>
        ${custId && S.cmap[custId] ? `<button class="btn primary block" data-act="nav" data-to="#/customer/${esc(custId)}">${ic('user')} Open ${esc(S.cmap[custId].name)}</button>` : ''}
        <div class="btn-grid" style="margin-top:10px"><button class="btn outline" id="rOpen">${ic('external-link')} Open link</button><button class="btn outline" id="rCopy">${ic('copy')} Copy</button></div>`;
    } else {
      html = `<div class="res-head"><div class="pi-ic c-teal">${ic(r.kind === 'contact' ? 'contact' : 'text')}</div><div><b>${esc(r.kind === 'contact' ? r.sub : 'Text')}</b><small>${esc(r.raw.length)} characters</small></div></div>
        <div class="msg-preview" style="white-space:pre-wrap;word-break:break-word">${esc(r.raw)}</div>
        <div class="btn-grid" style="margin-top:10px">${r.kind === 'contact' ? `<button class="btn primary" id="rOpen">${ic('external-link')} Open</button>` : ''}<button class="btn outline" id="rCopy">${ic('copy')} Copy</button></div>`;
    }
    sheet(`<h3>QR result</h3>${html}<button class="btn outline block" id="rAgain" style="margin-top:10px">${ic('scan-line')} Scan another</button>`, body => {
      const b = id => $('#' + id, body);
      if (b('rCopy')) b('rCopy').onclick = () => copyText(r.raw);
      if (b('rCopyId')) b('rCopyId').onclick = () => copyText(r.p.pa || '');
      if (b('rOpen')) b('rOpen').onclick = () => { if (r.kind === 'url') window.open(r.raw, '_blank', 'noopener'); else location.href = r.raw; };
      if (b('rPay')) b('rPay').onclick = () => {
        const a = +b('rAmt').value || 0, p = Object.assign({}, r.p);
        if (!p.pa) return toast('No UPI ID in this QR', 'err');
        if (a > 0) p.am = a.toFixed(2); else delete p.am;
        location.href = 'upi://pay?' + Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
      };
      b('rAgain').onclick = () => { closeSheet(); if (location.hash === '#/scan') { if (SC.stream) SC.paused = false; else startCam(); } else location.hash = '#/scan'; };
    });
    // Resume scanning if the sheet is closed with X or backdrop.
    const root = $('#sheet-root');
    const mo = new MutationObserver(() => { if (!root.classList.contains('open')) { mo.disconnect(); SC.paused = false; } });
    mo.observe(root, { attributes: true, attributeFilter: ['class'] });
  }

  /* =====================================================================
   * CALCULATORS
   * ===================================================================== */
  const F = (id, label, o) => Object.assign({ id, label, type: 'number' }, o || {});
  const segF = (id, label, opts, def) => ({ id, label, type: 'seg', opts, def });
  const selF = (id, label, opts, def) => ({ id, label, type: 'select', opts, def });
  const row = (l, v, strong) => [l, v, strong];

  // Monthly reducing-balance EMI.
  const emiOf = (P, annual, n) => { const r = annual / 1200; return r ? P * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : P / n; };
  // Internal rate per period that turns `give` into `n` payments of `inst` (Newton's method).
  function irr(give, inst, n) {
    let r = 0.01;
    for (let i = 0; i < 100; i++) {
      const f = inst * (1 - Math.pow(1 + r, -n)) / r - give;
      const d = inst * (n * Math.pow(1 + r, -n - 1) / r - (1 - Math.pow(1 + r, -n)) / (r * r));
      const nr = r - f / d; if (!isFinite(nr) || nr <= -0.99) return NaN;
      if (Math.abs(nr - r) < 1e-10) return nr; r = nr;
    }
    return r;
  }
  const PER_YEAR = { Daily: 365, Weekly: 52, Monthly: 12 };

  const TDS_SECTIONS = [
    ['194J professional', 'Professional fees (194J)', 10, 'Threshold Rs. 50,000 a year (FY 2025-26)'],
    ['194J technical', 'Technical services / royalty (194J)', 2, 'Threshold Rs. 50,000 a year'],
    ['194C ind', 'Contractor - individual / HUF (194C)', 1, 'Rs. 30,000 single or Rs. 1,00,000 a year'],
    ['194C other', 'Contractor - company / firm (194C)', 2, 'Rs. 30,000 single or Rs. 1,00,000 a year'],
    ['194I land', 'Rent - land, building, furniture (194I)', 10, 'Above Rs. 50,000 a month'],
    ['194I plant', 'Rent - plant & machinery (194I)', 2, 'Above Rs. 50,000 a month'],
    ['194IB', 'Rent by individuals (194IB)', 2, 'Above Rs. 50,000 a month'],
    ['194A bank', 'Interest - bank / post office (194A)', 10, 'Rs. 50,000 a year (Rs. 1,00,000 senior citizens)'],
    ['194A other', 'Interest - others (194A)', 10, 'Rs. 10,000 a year'],
    ['194H', 'Commission / brokerage (194H)', 2, 'Rs. 20,000 a year'],
    ['194', 'Dividend (194)', 10, 'Rs. 10,000 a year'],
    ['194Q', 'Purchase of goods (194Q)', 0.1, 'Above Rs. 50 lakh a year'],
    ['194O', 'E-commerce operator (194O)', 0.1, 'Rs. 5 lakh (individual / HUF)'],
    ['194T', 'Partner salary / interest (194T)', 10, 'Above Rs. 20,000 a year'],
    ['194IA', 'Sale of property (194IA)', 1, 'Property value Rs. 50 lakh or more'],
    ['custom', 'Custom rate', 0, '']
  ];

  const CALCS = [
    { id: 'basic', name: 'Calculator', icon: 'calculator', color: 'teal', desc: 'Everyday calculator with history' },
    { id: 'gst', name: 'GST', icon: 'receipt-indian-rupee', color: 'green', desc: 'Add or remove GST, CGST/SGST/IGST',
      fields: [F('amt', 'Amount', { pre: '₹' }), segF('rate', 'GST rate', ['3', '5', '12', '18', '28', '40', 'Custom'], '18'), F('custom', 'Custom GST %', { showIf: v => v.rate === 'Custom' }),
        segF('mode', 'Amount is', ['Before GST', 'Including GST'], 'Before GST'), segF('sup', 'Supply', ['Within state', 'Other state'], 'Within state')],
      calc(v) {
        const rate = v.rate === 'Custom' ? num(v.custom) : +v.rate, a = num(v.amt);
        const base = v.mode === 'Including GST' ? a * 100 / (100 + rate) : a, g = base * rate / 100;
        const rows = [row('Taxable value', inr(base)), row('GST @ ' + pct(rate), inr(g))];
        if (v.sup === 'Within state') rows.push(row('CGST @ ' + pct(rate / 2), inr(g / 2)), row('SGST @ ' + pct(rate / 2), inr(g / 2)));
        else rows.push(row('IGST @ ' + pct(rate), inr(g)));
        rows.push(row('Total amount', inr(base + g), true));
        return { rows, note: 'Current GST slabs are mainly 5%, 18% and 40% (from Sept 2025). 3% applies to gold and jewellery.' };
      } },
    { id: 'tds', name: 'TDS', icon: 'scissors', color: 'red', desc: 'Tax deducted at source on payments',
      fields: [F('amt', 'Payment amount', { pre: '₹' }), selF('sec', 'Nature of payment', TDS_SECTIONS.map(t => [t[0], t[1] + (t[2] ? ' - ' + t[2] + '%' : '')]), '194J professional'),
        F('custom', 'TDS rate %', { showIf: v => v.sec === 'custom' }), segF('pan', 'Payee has PAN?', ['Yes', 'No'], 'Yes')],
      calc(v) {
        const t = TDS_SECTIONS.find(x => x[0] === v.sec) || TDS_SECTIONS[0];
        let rate = v.sec === 'custom' ? num(v.custom) : t[2];
        if (v.pan === 'No') rate = Math.max(rate, 20);
        const a = num(v.amt), tds = a * rate / 100;
        return { rows: [row('Gross payment', inr(a)), row('TDS rate', pct(rate)), row('TDS to deduct', inr(tds), true), row('Net amount to pay', inr(a - tds), true)],
          note: (t[3] ? 'Threshold: ' + t[3] + '. ' : '') + 'Rates are as per FY 2025-26 and section names from the old Act. From April 2026 the Income-tax Act 2025 renumbers sections, so confirm the current rate before filing.' };
      } },
    { id: 'si', name: 'Simple interest', icon: 'percent', color: 'blue', desc: 'Per month (Rs. per 100) or per year',
      fields: [F('p', 'Principal', { pre: '₹' }), F('r', 'Interest rate %', { def: 2 }), segF('ru', 'Rate is', ['Per month', 'Per year'], 'Per month'),
        F('t', 'Time', { def: 12 }), segF('tu', 'Time in', ['Days', 'Months', 'Years'], 'Months')],
      calc(v) {
        const P = num(v.p), r = num(v.r), t = num(v.t);
        const months = v.tu === 'Days' ? t / 30 : v.tu === 'Years' ? t * 12 : t;
        const monthly = v.ru === 'Per month' ? r : r / 12;
        const I = P * monthly * months / 100;
        return { rows: [row('Interest per month', inr(P * monthly / 100)), row('Total interest', inr(I), true), row('Total amount', inr(P + I), true),
          row('Yearly rate', pct(monthly * 12)), row('Rs. per 100 per month', 'Rs. ' + nf.format(r2(monthly)))],
          note: 'Days are counted as 30 per month. "2 rupees interest" means Rs. 2 per Rs. 100 per month = 24% a year.' };
      } },
    { id: 'ci', name: 'Compound interest', icon: 'trending-up', color: 'violet', desc: 'With yearly to daily compounding',
      fields: [F('p', 'Principal', { pre: '₹' }), F('r', 'Annual rate %', { def: 12 }), F('y', 'Years', { def: 5 }),
        selF('n', 'Compounded', [['1', 'Yearly'], ['2', 'Half-yearly'], ['4', 'Quarterly'], ['12', 'Monthly'], ['365', 'Daily']], '12')],
      calc(v) {
        const P = num(v.p), r = num(v.r) / 100, y = num(v.y), n = +v.n;
        const A = P * Math.pow(1 + r / n, n * y);
        const table = []; for (let i = 1; i <= Math.min(Math.ceil(y), 40); i++) table.push([i, inr(P * Math.pow(1 + r / n, n * Math.min(i, y)))]);
        return { rows: [row('Maturity amount', inr(A), true), row('Total interest', inr(A - P), true), row('Effective yearly rate', pct((Math.pow(1 + r / n, n) - 1) * 100))],
          table: { head: ['Year', 'Value'], rows: table } };
      } },
    { id: 'emi', name: 'EMI / Loan', icon: 'landmark', color: 'indigo', desc: 'Monthly EMI with repayment schedule',
      fields: [F('p', 'Loan amount', { pre: '₹' }), F('r', 'Annual interest %', { def: 12 }), F('t', 'Tenure', { def: 12 }), segF('tu', 'Tenure in', ['Months', 'Years'], 'Months')],
      calc(v) {
        const P = num(v.p), r = num(v.r), n = Math.max(1, Math.round(v.tu === 'Years' ? num(v.t) * 12 : num(v.t)));
        const e = emiOf(P, r, n), tot = e * n;
        let bal = P; const table = [];
        for (let i = 1; i <= n && i <= 600; i++) { const int = bal * r / 1200, pr = e - int; bal = Math.max(0, bal - pr); table.push([i, inr(pr), inr(int), inr(bal)]); }
        return { rows: [row('Monthly EMI', inr(e), true), row('Total interest', inr(tot - P)), row('Total payment', inr(tot), true), row('Flat rate equivalent', pct(P ? (tot - P) / P / n * 1200 : 0) + ' a year')],
          table: { head: ['Month', 'Principal', 'Interest', 'Balance'], rows: table } };
      } },
    { id: 'flat', name: 'Daily / weekly finance', icon: 'hand-coins', color: 'amber', desc: 'Profit and true rate of installment loans',
      fields: [F('give', 'Amount given', { pre: '₹', def: 90000 }), F('inst', 'Installment amount', { pre: '₹', def: 1000 }), F('n', 'Number of installments', { def: 100 }),
        segF('f', 'Collected', ['Daily', 'Weekly', 'Monthly'], 'Daily')],
      calc(v) {
        const give = num(v.give), inst = num(v.inst), n = Math.round(num(v.n)), per = PER_YEAR[v.f];
        const total = inst * n, profit = total - give, months = n / per * 12;
        const i = give > 0 && inst > 0 && n > 0 && total > give ? irr(give, inst, n) : NaN;
        return { rows: [row('Total collected', inr(total), true), row('Your profit', inr(profit), true), row('Duration', nf.format(r2(months)) + ' months'),
          row('Flat rate', pct(give && months ? profit / give / months * 100 : 0) + ' a month'),
          row('True rate (reducing)', isFinite(i) ? pct((Math.pow(1 + i, per / 12) - 1) * 100) + ' a month' : '-'),
          row('True yearly rate', isFinite(i) ? pct((Math.pow(1 + i, per) - 1) * 100) : '-')],
          note: 'The true rate counts that the customer returns money every ' + (v.f === 'Daily' ? 'day' : v.f === 'Weekly' ? 'week' : 'month') + ', so the real earning is higher than the flat rate.' };
      } },
    { id: 'sip', name: 'SIP', icon: 'chart-line', color: 'green', desc: 'Monthly investment growth with step-up',
      fields: [F('m', 'Monthly investment', { pre: '₹', def: 5000 }), F('r', 'Expected yearly return %', { def: 12 }), F('y', 'Years', { def: 10 }), F('s', 'Yearly step-up %', { def: 0 })],
      calc(v) {
        const r = num(v.r) / 1200, y = Math.round(num(v.y)), step = num(v.s) / 100;
        let val = 0, inv = 0, m = num(v.m); const table = [];
        for (let yr = 1; yr <= y && yr <= 50; yr++) { for (let k = 0; k < 12; k++) { val = (val + m) * (1 + r); inv += m; } table.push([yr, inr(inv), inr(val)]); m *= 1 + step; }
        return { rows: [row('Invested', inr(inv)), row('Estimated returns', inr(val - inv)), row('Total value', inr(val), true)], table: { head: ['Year', 'Invested', 'Value'], rows: table } };
      } },
    { id: 'lump', name: 'Lumpsum', icon: 'gem', color: 'violet', desc: 'One-time investment growth',
      fields: [F('p', 'Investment', { pre: '₹', def: 100000 }), F('r', 'Expected yearly return %', { def: 12 }), F('y', 'Years', { def: 10 })],
      calc(v) { const P = num(v.p), A = P * Math.pow(1 + num(v.r) / 100, num(v.y)); return { rows: [row('Invested', inr(P)), row('Estimated returns', inr(A - P)), row('Total value', inr(A), true)] }; } },
    { id: 'fd', name: 'Fixed deposit', icon: 'vault', color: 'blue', desc: 'FD maturity, quarterly compounding',
      fields: [F('p', 'Deposit', { pre: '₹', def: 100000 }), F('r', 'Interest rate %', { def: 7 }), F('y', 'Years', { def: 1 }), F('mo', 'Extra months', { def: 0 }),
        selF('n', 'Compounded', [['4', 'Quarterly (banks)'], ['12', 'Monthly'], ['2', 'Half-yearly'], ['1', 'Yearly'], ['0', 'Simple (payout)']], '4')],
      calc(v) {
        const P = num(v.p), r = num(v.r) / 100, t = num(v.y) + num(v.mo) / 12, n = +v.n;
        const A = n ? P * Math.pow(1 + r / n, n * t) : P * (1 + r * t);
        return { rows: [row('Maturity amount', inr(A), true), row('Interest earned', inr(A - P), true), row('Monthly payout (simple)', inr(P * r / 12))] };
      } },
    { id: 'rd', name: 'Recurring deposit', icon: 'piggy-bank', color: 'teal', desc: 'Monthly deposit maturity',
      fields: [F('m', 'Monthly deposit', { pre: '₹', def: 5000 }), F('r', 'Interest rate %', { def: 7 }), F('n', 'Months', { def: 12 })],
      calc(v) {
        const R = num(v.m), r = num(v.r) / 100, n = Math.round(num(v.n));
        let A = 0; for (let i = 1; i <= n; i++) A += R * Math.pow(1 + r / 4, 4 * (n - i + 1) / 12);
        return { rows: [row('Total deposited', inr(R * n)), row('Interest earned', inr(A - R * n)), row('Maturity amount', inr(A), true)], note: 'Bank method: quarterly compounding on each monthly deposit.' };
      } },
    { id: 'tax', name: 'Income tax', icon: 'file-badge', color: 'red', desc: 'New regime slabs, rebate and cess',
      fields: [F('inc', 'Yearly income', { pre: '₹', def: 1200000 }), segF('sal', 'Salaried? (Rs. 75,000 standard deduction)', ['Yes', 'No'], 'Yes'), F('ded', 'Other deductions (e.g. employer NPS)', { pre: '₹', def: 0 })],
      calc(v) {
        const gross = num(v.inc), taxable = Math.max(0, gross - (v.sal === 'Yes' ? 75000 : 0) - num(v.ded));
        const slabs = [[400000, 0], [800000, 5], [1200000, 10], [1600000, 15], [2000000, 20], [2400000, 25], [Infinity, 30]];
        let tax = 0, prev = 0; const table = [];
        slabs.forEach(s => { const part = Math.max(0, Math.min(taxable, s[0]) - prev); if (part > 0) { tax += part * s[1] / 100; table.push([inr(prev) + ' - ' + (s[0] === Infinity ? 'above' : inr(s[0])), s[1] + '%', inr(part * s[1] / 100)]); } prev = s[0]; });
        let rebate = 0;
        if (taxable <= 1200000) rebate = tax;
        else rebate = Math.max(0, tax - (taxable - 1200000)); // marginal relief
        const after = tax - rebate, cess = after * 0.04;
        return { rows: [row('Taxable income', inr(taxable)), row('Tax on slabs', inr(tax)), row('Rebate / marginal relief', '- ' + inr(rebate)), row('Health & education cess 4%', inr(cess)), row('Total tax', inr(after + cess), true), row('Per month', inr((after + cess) / 12))],
          table: { head: ['Slab', 'Rate', 'Tax'], rows: table }, note: 'New tax regime slabs for FY 2025-26. Surcharge (income above Rs. 50 lakh) is not included. Check the latest Budget before filing.' };
      } },
    { id: 'cagr', name: 'CAGR / returns', icon: 'chart-no-axes-combined', color: 'indigo', desc: 'Yearly growth between two values',
      fields: [F('a', 'Starting value', { pre: '₹', def: 100000 }), F('b', 'Ending value', { pre: '₹', def: 200000 }), F('y', 'Years', { def: 5 })],
      calc(v) { const a = num(v.a), b = num(v.b), y = num(v.y); return { rows: [row('CAGR', a > 0 && y > 0 ? pct((Math.pow(b / a, 1 / y) - 1) * 100) : '-', true), row('Absolute return', a ? pct((b - a) / a * 100) : '-'), row('Gain', inr(b - a))] }; } },
    { id: 'margin', name: 'Profit & discount', icon: 'tag', color: 'amber', desc: 'Margin, markup and discount',
      fields: [F('cp', 'Cost price', { pre: '₹', def: 800 }), F('sp', 'Selling price', { pre: '₹', def: 1000 }), F('d', 'Discount on selling price %', { def: 0 })],
      calc(v) {
        const cp = num(v.cp), sp0 = num(v.sp), sp = sp0 * (1 - num(v.d) / 100), p = sp - cp;
        return { rows: [row('Price after discount', inr(sp)), row(p >= 0 ? 'Profit' : 'Loss', inr(Math.abs(p)), true), row('Margin (on selling)', sp ? pct(p / sp * 100) : '-'), row('Markup (on cost)', cp ? pct(p / cp * 100) : '-')] };
      } },
    { id: 'pct', name: 'Percentage', icon: 'percent-diamond', color: 'blue', desc: 'X% of Y, change, share',
      fields: [F('x', 'Value X', { def: 10 }), F('y', 'Value Y', { def: 250 })],
      calc(v) { const x = num(v.x), y = num(v.y); return { rows: [row('X% of Y', nf.format(r2(x * y / 100)), true), row('X is what % of Y', y ? pct(x / y * 100) : '-'), row('Change from X to Y', x ? pct((y - x) / x * 100) : '-'), row('Y + X%', nf.format(r2(y * (1 + x / 100)))), row('Y - X%', nf.format(r2(y * (1 - x / 100))))] }; } },
    { id: 'days', name: 'Days between dates', icon: 'calendar-range', color: 'teal', desc: 'For interest and due dates',
      fields: [F('a', 'From date', { type: 'date', def: today() }), F('b', 'To date', { type: 'date', def: addDays(today(), 30) }), F('add', 'Or add days to From date', { def: 0 })],
      calc(v) {
        const d = Math.round((pd(v.b) - pd(v.a)) / 86400000);
        let m = (pd(v.b).getFullYear() - pd(v.a).getFullYear()) * 12 + pd(v.b).getMonth() - pd(v.a).getMonth(); if (pd(v.b).getDate() < pd(v.a).getDate()) m--;
        const rows = [row('Days', nf.format(d), true), row('Weeks', nf.format(r2(d / 7))), row('Full months', nf.format(m))];
        if (num(v.add)) rows.push(row(nf.format(num(v.add)) + ' days after From', fd(addDays(v.a, Math.round(num(v.add)))), true));
        return { rows };
      } },
    { id: 'fx', name: 'Currency converter', icon: 'arrow-left-right', color: 'green', desc: 'Live rates (free Frankfurter API)',
      fields: [F('a', 'Amount', { def: 100 }), selF('from', 'From', ['USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY', 'INR'].map(c => [c, c]), 'USD'), selF('to', 'To', ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SGD', 'AUD', 'CAD', 'JPY'].map(c => [c, c]), 'INR')],
      calc(v, done) {
        if (v.from === v.to) return { rows: [row('Result', nf.format(num(v.a)) + ' ' + v.to, true)] };
        const key = v.from + v.to, c = FX[key];
        if (c && Date.now() - c.at < 3600000) return { rows: [row('Result', nf.format(r2(num(v.a) * c.rate)) + ' ' + v.to, true), row('Rate', '1 ' + v.from + ' = ' + c.rate + ' ' + v.to), row('Date', c.date)], note: 'Reference rates from the European Central Bank. Banks and cards add their own margin.' };
        fetch(`https://api.frankfurter.app/latest?from=${v.from}&to=${v.to}`).then(r => r.json()).then(j => { FX[key] = { rate: j.rates[v.to], date: j.date, at: Date.now() }; done(); })
          .catch(() => toast('Could not get live rates. Check internet.', 'err'));
        return { rows: [row('Result', 'Loading rate...')] };
      } }
  ];
  const FX = {};

  function viewCalcs() {
    setTop('Calculators', { back: '#/more', sub: 'Finance and tax tools' });
    view(`<div class="calc-grid">${CALCS.map(c => `<button class="calc-tile" data-act="nav" data-to="#/calc/${c.id}"><span class="ti c-${c.color}">${ic(c.icon)}</span><b>${esc(c.name)}</b><small>${esc(c.desc)}</small></button>`).join('')}</div>`);
  }

  function viewCalc(id) {
    const c = CALCS.find(x => x.id === id);
    if (!c) { location.hash = '#/calc'; return; }
    if (id === 'basic') return viewBasic();
    setTop(c.name, { back: '#/calc', sub: c.desc });
    const saved = LS.get('calc_' + id, {});
    const val = {};
    c.fields.forEach(f => { val[f.id] = saved[f.id] != null ? saved[f.id] : f.def != null ? String(f.def) : f.type === 'seg' ? f.opts[0] : f.type === 'select' ? f.opts[0][0] : ''; });
    const fh = f => {
      if (f.type === 'seg') return `<div class="cf" data-f="${f.id}"><label class="fl">${esc(f.label)}</label><div class="seg wrap">${f.opts.map(o => `<button type="button" data-v="${esc(o)}" class="${val[f.id] === o ? 'on' : ''}">${esc(o)}</button>`).join('')}</div></div>`;
      if (f.type === 'select') return `<div class="fld cf" data-f="${f.id}"><label>${esc(f.label)}</label><div class="inp"><select data-in="${f.id}">${f.opts.map(o => `<option value="${esc(o[0])}" ${val[f.id] === o[0] ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}</select></div></div>`;
      return `<div class="fld cf" data-f="${f.id}"><label>${esc(f.label)}</label><div class="inp ${f.pre ? 'has-pre' : ''}">${f.pre ? `<span class="pre">${f.pre}</span>` : ''}<input data-in="${f.id}" type="${f.type === 'date' ? 'date' : 'number'}" ${f.type === 'date' ? '' : 'inputmode="decimal" step="any"'} value="${esc(val[f.id])}"></div></div>`;
    };
    view(`<div class="card">${c.fields.map(fh).join('')}</div><div class="card calc-res" id="cRes"></div>
      <div class="btn-grid"><button class="btn wa" id="cWa">${ic('message-circle')} Share result</button><button class="btn outline" id="cCopy">${ic('copy')} Copy</button></div>
      <button class="btn outline block" id="cReset" style="margin-top:10px">${ic('rotate-ccw')} Reset</button>`);
    let last = null;
    const run = () => {
      c.fields.forEach(f => { const el = $(`.cf[data-f="${f.id}"]`); if (el && f.showIf) el.hidden = !f.showIf(val); });
      LS.set('calc_' + id, val);
      try { last = c.calc(val, run); } catch (e) { last = { rows: [row('Error', e.message)] }; }
      $('#cRes').innerHTML = `<dl class="res-rows">${last.rows.map(r => `<div class="${r[2] ? 'strong' : ''}"><dt>${esc(r[0])}</dt><dd>${esc(r[1])}</dd></div>`).join('')}</dl>
        ${last.note ? `<div class="small muted" style="margin-top:10px">${esc(last.note)}</div>` : ''}
        ${last.table ? `<details class="calc-table"><summary>${ic('table')} ${last.table.rows.length} row breakdown</summary><div class="tbl-wrap"><table><thead><tr>${last.table.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${last.table.rows.map(r => `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></details>` : ''}`;
      icons();
    };
    $$('#view [data-in]').forEach(el => { el.oninput = el.onchange = () => { val[el.dataset.in] = el.value; run(); }; });
    $$('#view .cf .seg').forEach(sg => sg.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      val[sg.parentNode.dataset.f] = b.dataset.v; $$('button', sg).forEach(x => x.classList.toggle('on', x === b)); run();
    });
    const text = () => `${c.name} calculation\n` + c.fields.filter(f => !f.showIf || f.showIf(val)).map(f => `${f.label}: ${f.type === 'select' ? (f.opts.find(o => o[0] === val[f.id]) || [, ''])[1] : val[f.id]}`).join('\n') + '\n\n' + last.rows.map(r => `${r[0]}: ${r[1]}`).join('\n');
    $('#cWa').onclick = () => window.open(waLink('', text()), '_blank');
    $('#cCopy').onclick = () => copyText(text());
    $('#cReset').onclick = () => { LS.del('calc_' + id); viewCalc(id); icons(); };
    run();
  }

  /* ---------- basic calculator (safe parser, no eval) ---------- */
  function evaluate(expr) {
    const s = expr.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/,/g, '');
    let i = 0;
    const peek = () => s[i], eat = ch => { if (s[i] === ch) { i++; return true; } return false; };
    function number() {
      const m = s.slice(i).match(/^\d*\.?\d+(e[+-]?\d+)?/i) || s.slice(i).match(/^\d+\.?/);
      if (!m) throw new Error('Bad expression');
      i += m[0].length; return parseFloat(m[0]);
    }
    function factor() {
      let v, isPct = false;
      if (eat('-')) { const f = factor(); return { v: -f.v, pct: f.pct }; }
      if (eat('+')) return factor();
      if (eat('(')) { v = expr2(); eat(')'); } else v = number();
      if (eat('%')) { v = v / 100; isPct = true; }
      return { v, pct: isPct };
    }
    function term() {
      let l = factor().v;
      for (;;) {
        if (eat('*')) l *= factor().v;
        else if (eat('/')) { const d = factor().v; if (d === 0) throw new Error('Cannot divide by 0'); l /= d; }
        else if (peek() === '(') l *= factor().v;
        else return l;
      }
    }
    function termP() { const st = i; const f = factor(); if (f.pct && (peek() === undefined || peek() === '+' || peek() === '-' || peek() === ')')) return { v: f.v, pct: true }; i = st; return { v: term(), pct: false }; }
    function expr2() {
      let l = term();
      for (;;) {
        if (eat('+')) { const t = termP(); l += t.pct ? l * t.v : t.v; }
        else if (eat('-')) { const t = termP(); l -= t.pct ? l * t.v : t.v; }
        else return l;
      }
    }
    const v = expr2();
    if (i < s.length) throw new Error('Bad expression');
    return v;
  }
  const fmtCalc = v => { if (!isFinite(v)) return 'Error'; const a = Math.abs(v); if (a !== 0 && (a >= 1e15 || a < 1e-9)) return v.toExponential(6); return new Intl.NumberFormat('en-IN', { maximumFractionDigits: 10 }).format(Math.round(v * 1e10) / 1e10); };

  function viewBasic() {
    setTop('Calculator', { back: '#/calc', sub: 'Tap = to save to history' });
    const st = { e: LS.get('calcExpr', ''), mem: LS.get('calcMem', 0), hist: LS.get('calcHist', []) };
    const K = [['MC', 'fn'], ['MR', 'fn'], ['M+', 'fn'], ['M−', 'fn'], ['C', 'clr'], ['(', 'op'], [')', 'op'], ['⌫', 'clr'], ['7'], ['8'], ['9'], ['÷', 'op'], ['4'], ['5'], ['6'], ['×', 'op'], ['1'], ['2'], ['3'], ['−', 'op'], ['%', 'op'], ['0'], ['.'], ['+', 'op'], ['00'], ['+GST', 'fn'], ['−GST', 'fn'], ['=', 'eq']];
    view(`<div class="calc">
        <div class="calc-screen"><div class="cs-mem" id="bMem"></div><div class="cs-exp" id="bExp"></div><div class="cs-res" id="bRes">0</div></div>
        <div class="calc-gst"><span>GST %</span>${['5', '12', '18', '28'].map(g => `<button type="button" data-g="${g}" class="${(LS.get('calcGst', '18')) === g ? 'on' : ''}">${g}</button>`).join('')}</div>
        <div class="calc-keys">${K.map(k => `<button type="button" class="ck ${k[1] || 'num'}" data-k="${k[0]}">${k[0] === '⌫' ? ic('delete') : k[0]}</button>`).join('')}</div>
      </div>
      <div class="card"><div class="card-h">History ${st.hist.length ? `<button class="link-btn" id="bClr">${ic('trash-2')} Clear</button>` : ''}</div>
        <div id="bHist">${st.hist.length ? st.hist.map((h, i) => `<button class="hist-row" data-i="${i}"><small>${esc(h.e)} =</small><b>${esc(h.r)}</b></button>`).join('') : '<div class="small muted">Calculations you finish with = appear here.</div>'}</div></div>`);
    const show = () => {
      $('#bExp').textContent = st.e || '';
      let r = '';
      try { r = st.e ? fmtCalc(evaluate(st.e)) : '0'; } catch (e) { r = $('#bRes').textContent; }
      $('#bRes').textContent = r;
      $('#bMem').textContent = st.mem ? 'M ' + fmtCalc(st.mem) : '';
      LS.set('calcExpr', st.e);
    };
    const value = () => { try { return st.e ? evaluate(st.e) : 0; } catch (e) { return NaN; } };
    const gstRate = () => +LS.get('calcGst', '18');
    const press = k => {
      if (navigator.vibrate) navigator.vibrate(8);
      if (/^\d+$/.test(k) || k === '.') { const lastNum = (st.e.match(/[\d.]+$/) || [''])[0]; if (k === '.' && lastNum.indexOf('.') >= 0) return; st.e += k; }
      else if (['+', '−', '×', '÷'].indexOf(k) >= 0) { if (!st.e && k !== '−') st.e = '0'; st.e = st.e.replace(/[+−×÷]$/, '') + k; }
      else if (k === '%' || k === '(' || k === ')') st.e += k;
      else if (k === 'C') st.e = '';
      else if (k === '⌫') st.e = st.e.slice(0, -1);
      else if (k === '=') {
        const v = value(); if (!st.e || !isFinite(v)) { $('#bRes').textContent = 'Error'; return; }
        st.hist.unshift({ e: st.e, r: fmtCalc(v) }); st.hist = st.hist.slice(0, 30); LS.set('calcHist', st.hist);
        st.e = String(Math.round(v * 1e10) / 1e10); renderHist();
      }
      else if (k === '+GST' || k === '−GST') {
        const v = value(); if (!isFinite(v)) return;
        const g = gstRate(), out = k === '+GST' ? v * (1 + g / 100) : v * 100 / (100 + g);
        st.hist.unshift({ e: `${fmtCalc(v)} ${k === '+GST' ? '+' : '−'} GST ${g}%`, r: fmtCalc(out) + `  (GST ${fmtCalc(Math.abs(out - v))})` }); LS.set('calcHist', st.hist.slice(0, 30));
        st.e = String(Math.round(out * 100) / 100); renderHist();
      }
      else if (k === 'MC') st.mem = 0;
      else if (k === 'MR') st.e += String(st.mem);
      else if (k === 'M+' || k === 'M−') { const v = value(); if (isFinite(v)) st.mem += k === 'M+' ? v : -v; }
      LS.set('calcMem', st.mem);
      show();
    };
    const renderHist = () => {
      $('#bHist').innerHTML = st.hist.map((h, i) => `<button class="hist-row" data-i="${i}"><small>${esc(h.e)} =</small><b>${esc(h.r)}</b></button>`).join('');
      $$('#bHist .hist-row').forEach(b => b.onclick = () => { st.e = String(st.hist[+b.dataset.i].r).split(' ')[0].replace(/,/g, ''); show(); });
    };
    $('.calc-keys').onclick = e => { const b = e.target.closest('.ck'); if (b) press(b.dataset.k); };
    $('.calc-gst').onclick = e => { const b = e.target.closest('button'); if (!b) return; LS.set('calcGst', b.dataset.g); $$('.calc-gst button').forEach(x => x.classList.toggle('on', x === b)); };
    const clr = $('#bClr'); if (clr) clr.onclick = () => { st.hist = []; LS.del('calcHist'); renderHist(); };
    renderHist();
    const kb = e => {
      if (location.hash !== '#/calc/basic') { window.removeEventListener('keydown', kb); return; }
      if (/^INPUT|TEXTAREA|SELECT$/.test(document.activeElement.tagName)) return;
      const map = { '*': '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'C', Delete: 'C' };
      const k = map[e.key] || e.key;
      if (/^[\d.+%()]$/.test(k) || ['×', '÷', '−', '=', '⌫', 'C'].indexOf(k) >= 0) { e.preventDefault(); press(k); }
    };
    window.addEventListener('keydown', kb);
    show();
  }

  /* =====================================================================
   * INSTALL AS APP
   * ===================================================================== */
  let deferred = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { deferred = null; toast('App installed. Open it from your home screen.'); });
  const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  function viewInstall() {
    setTop('Install as app', { back: '#/more', sub: 'Use FinTrack like a phone app' });
    const site = (set().PUBLIC_URL || location.origin).replace(/\/+$/, '');
    view(`${standalone() ? `<div class="alert info">${ic('circle-check')}<div><b>You are using the installed app.</b> It opens from your home screen like any other app.</div></div>` : ''}
      <div class="card center install-hero"><div class="logo">${ic('indian-rupee')}</div><h3>${esc(set().BUSINESS_NAME || 'FinTrack')}</h3>
        <div class="small muted">Home screen icon  ·  full screen  ·  opens without internet  ·  long-press shortcuts</div>
        ${!standalone() ? `<button class="btn primary block lg" id="insBtn" style="margin-top:14px">${ic('download')} Install app</button>` : ''}</div>
      <div class="card"><div class="card-h">${ic('smartphone')} Android (Chrome)</div>
        <ol class="steps"><li>Open the website in <b>Chrome</b>.</li><li>Tap <b>Install app</b> above, or menu ${ic('ellipsis-vertical')} then <b>Install app</b> / <b>Add to Home screen</b>.</li><li>Open it from the new icon. Long-press the icon for UPI collect, New loan, Calendar and Calculator shortcuts.</li></ol></div>
      <div class="card"><div class="card-h">${ic('apple')} iPhone (Safari)</div>
        <ol class="steps"><li>Open the website in <b>Safari</b>.</li><li>Tap Share ${ic('share')} then <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>. Fingerprint is replaced by Face ID on iPhone.</li></ol></div>
      <div class="card"><div class="card-h">${ic('package')} Real Android app (APK / Play Store)</div>
        <ol class="steps"><li>Open <b>pwabuilder.com</b> on a computer.</li><li>Paste your website address: <code>${esc(site)}</code></li><li>Click <b>Package for stores</b> then <b>Android</b>, and download. You get an APK to install on phones and an AAB for the Play Store.</li></ol>
        <div class="btn-row"><button class="btn outline" data-act="copy" data-v="${esc(site)}">${ic('copy')} Copy website address</button></div>
        <div class="small muted">The app always shows the latest website, so you never need to reinstall after updates.</div></div>`);
    const b = $('#insBtn');
    if (b) b.onclick = async () => {
      if (deferred) { deferred.prompt(); const r = await deferred.userChoice; if (r.outcome === 'accepted') deferred = null; return; }
      toast(isIOS ? 'In Safari: tap Share, then Add to Home Screen' : 'Use the browser menu, then Install app / Add to Home screen');
    };
  }

  /* ---------------- register ---------------- */
  FT.route(/^#\/upi$/, viewUpi);
  FT.route(/^#\/scan$/, viewScan);
  FT.route(/^#\/calc$/, viewCalcs);
  FT.route(/^#\/calc\/(\w+)$/, viewCalc);
  FT.route(/^#\/install$/, viewInstall);
  FT.nav({ upi: 'upi', scan: 'upi', calc: 'more', install: 'more' });
  FT._tools = { evaluate, irr, emiOf, parseQr, CALCS };
});
