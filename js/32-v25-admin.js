    /* =========================================================
       v25 · ADMIN
       - Productos y Stock: tildes + "Seleccionar todos" → cambiar precio solo a los marcados.
       - Promos: descargar animaciones (una o todas), video vertical para celu, compra de prueba,
         link del Club (para el QR de la pantalla).
       - Nube, WhatsApp y PIN: medidor de consumo de la nube y de la memoria del navegador.
       ========================================================= */

    /* ---------- Productos y Stock: tildes ---------- */
    let pmSel = new Set(), pmSelKey = '';
    function pmSelFilterKey() { return [activeFilter && activeFilter.type, activeFilter && activeFilter.supplier, activeFilter && activeFilter.category].join('|'); }
    function pmSelList() { return getFilteredProducts().slice().sort((a, b) => String(a.name).localeCompare(String(b.name))); }
    if (typeof renderPmCards === 'function') {
      const _baseRenderPmCards25 = renderPmCards;
      renderPmCards = function () {
        const r = _baseRenderPmCards25.apply(this, arguments);
        try { pmSelDecorate(); } catch (e) { console.error(e); }
        return r;
      };
    }
    function pmSelDecorate() {
      const box = document.getElementById('pmCards');
      if (!box) return;
      const key = pmSelFilterKey();
      if (key !== pmSelKey) { pmSel = new Set(); pmSelKey = key; }   // al cambiar de carpeta se limpian los tildes
      const list = pmSelList();
      if (!list.length) return;
      const cards = box.querySelectorAll('.pm-card');
      cards.forEach((card, i) => {
        const p = list[i]; if (!p || card.querySelector('.pm-sel')) return;
        card.insertAdjacentHTML('afterbegin', `<label class="pm-sel" title="Marcar"><input type="checkbox" data-code="${escAttr(p.code)}" ${pmSel.has(p.code) ? 'checked' : ''} onchange="pmSelToggle(this)"/></label>`);
      });
      const cnt = box.querySelector('.pm-count');
      if (cnt && !box.querySelector('#pmSelAll')) {
        cnt.insertAdjacentHTML('afterend', `<label class="pm-sel-all"><input type="checkbox" id="pmSelAll" onchange="pmSelAllToggle(this.checked)" ${pmSel.size && pmSel.size === list.length ? 'checked' : ''}/> Seleccionar todos</label>`);
      }
      pmSelBar();
    }
    function pmSelToggle(el) {
      const code = el.dataset.code;
      if (el.checked) pmSel.add(code); else pmSel.delete(code);
      const all = document.getElementById('pmSelAll'); if (all) all.checked = pmSel.size === pmSelList().length;
      pmSelBar();
    }
    function pmSelAllToggle(on) {
      pmSel = on ? new Set(pmSelList().map(p => p.code)) : new Set();
      document.querySelectorAll('#pmCards .pm-sel input').forEach(i => { i.checked = pmSel.has(i.dataset.code); });
      pmSelBar();
    }
    function pmSelBar() {
      const box = document.getElementById('pmCards'); if (!box) return;
      let bar = document.getElementById('pmSelBar');
      if (!pmSel.size) { if (bar) bar.remove(); return; }
      if (!bar) { bar = document.createElement('div'); bar.id = 'pmSelBar'; bar.className = 'pm-sel-bar'; box.appendChild(bar); }
      bar.innerHTML = `<span><b>${pmSel.size}</b> ${pmSel.size === 1 ? 'marcado' : 'marcados'}</span>
        <button class="btn btn-amber" type="button" onclick="pmSelPrices()">💲 Cambiar precio</button>
        <button class="btn" type="button" onclick="pmSelAllToggle(false)">Quitar tildes</button>`;
    }
    function pmSelPrices() {
      if (!pmSel.size) return;
      pmOpenPrices('', '');
      pmPrice.extra = new Set(pmSel); pmPrice.marked = true;
      pmRenderPrices();
    }

    /* ---------- Promos: descargar animaciones ---------- */
    function animSaveFile(name, obj) {
      const blob = new Blob([JSON.stringify(obj)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    function animFileName(s) { return String(s || 'animacion').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _-]+/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'animacion'; }
    function animExportRec(r, packed) {
      const spec = animSpecOf(r); if (!spec) return null;
      const out = Object.assign({ formato: 'paso-anim/1' }, packed ? pxPackSpec(spec) : spec);
      out.segundos = Number(r.secs || spec.segundos || 8);
      out.frecuencia = Number(r.freq || 1);
      if (r.from && r.to) out.horario = { desde: r.from, hasta: r.to };
      if (Array.isArray(r.days) && r.days.length) out.dias = r.days;
      if (r.dateFrom || r.dateTo) out.fechas = { desde: r.dateFrom || '', hasta: r.dateTo || '' };
      if (r.luces === false) out.luces = false;
      return out;
    }
    function animDownload(id) {
      const r = animFind(id); if (!r) return;
      const out = animExportRec(r, false); if (!out) return;
      animSaveFile(animFileName(r.name) + '.json', out);
      showToast('⬇ Animación descargada. Guardala en tu carpeta de Drive o de la PC.');
    }
    function animDownloadAll() {
      const list = pasoAnims.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).filter(r => !r.builtin);
      if (!list.length) { showToast('Solo están las 3 incluidas: esas vienen siempre con la caja.'); return; }
      const pkg = { formato: 'paso-anim/1', paquete: 'Animaciones Paso ' + localDateStamp(new Date()), orden: config.animShuffle ? 'mezclado' : 'fijo', animaciones: list.map(r => animExportRec(r, true)).filter(Boolean) };
      animSaveFile('animaciones-paso-' + localDateStamp(new Date()) + '.json', pkg);
      showToast(`⬇ ${pkg.animaciones.length} animaciones en un solo archivo. Para volver a cargarlas: ⬆️ Subir animación o paquete.`);
    }

    /* ---------- Promos: video vertical para estados e historias ---------- */
    function animVideoMime() {
      const opts = ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      try { for (const m of opts) if (window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m; } catch (e) {}
      return '';
    }
    // Dibuja un cuadro del video vertical (1080×1920): franja PASO MINIMARKET, animación al medio, club abajo.
    function animVideoFrame(g, small, qr) {
      const W = 1080, Hh = 1920;
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#0b0b24'; g.fillRect(0, 0, W, Hh);
      // franja de arriba (letras pixel gorditas y centradas)
      const band = animVideoFrame.band || (animVideoFrame.band = (() => {
        const c = document.createElement('canvas'); c.width = 120; c.height = 22; const b = c.getContext('2d');
        b.fillStyle = '#1530c8'; b.fillRect(0, 0, 120, 22); b.fillStyle = '#ffd23f'; b.fillRect(0, 20, 120, 2);
        const Wt = pxTextWidth('PASO MINIMARKET', 1) + 1, x0 = Math.round((120 - Wt) / 2), yT = 7;
        const fat = (txt, x, col, sh) => { _basePxText(b, txt, x + 1, yT + 1, sh, 1, false); _basePxText(b, txt, x + 2, yT + 1, sh, 1, false); _basePxText(b, txt, x, yT, col, 1, false); _basePxText(b, txt, x + 1, yT, col, 1, false); };
        fat('PASO', x0, '#ffd23f', '#c2410c'); fat('MINIMARKET', x0 + pxTextWidth('PASO ', 1), '#ffffff', '#1e3a8a');
        return c;
      })());
      g.drawImage(band, 0, 0, W, 198);
      const y0 = Math.round((Hh - 540) / 2) - 60;
      g.drawImage(small, 60, y0, 960, 540);
      g.strokeStyle = '#ffd23f'; g.lineWidth = 6; g.strokeRect(57, y0 - 3, 966, 546);
      const foot = animVideoFrame.foot || (animVideoFrame.foot = (() => {
        const c = document.createElement('canvas'); c.width = 180; c.height = 40; const t = c.getContext('2d');
        _basePxText(t, 'SUMATE AL', 90, 4, '#4ee6c0', 1, true, '#064e3b'); _basePxText(t, 'CLUB PASO', 90, 16, '#ffd23f', 1, true, '#c2410c'); _basePxText(t, 'Y SUMA PUNTOS', 90, 28, '#ffffff', 1, true);
        return c;
      })());
      g.drawImage(foot, 0, 1330, W, 240);
      if (qr) { g.fillStyle = '#ffffff'; g.fillRect(400, 1590, 280, 280); g.drawImage(qr, 410, 1600, 260, 260); }
    }
    let animVideoBusy = false;
    function animVideo(id) {
      const r = animFind(id); const spec = r && animSpecOf(r);
      if (!spec) return;
      const mime = animVideoMime();
      if (!mime || !HTMLCanvasElement.prototype.captureStream) { showToast('Este navegador no puede grabar video. Probá desde Chrome en la PC o en el celu.', true); return; }
      if (animVideoBusy) return;
      animVideoBusy = true;
      const secs = Math.max(6, Math.min(60, Number(r.secs || spec.segundos || 8)));
      const body = openPasoModal('animVideoModal', '📱 Video para celu', `
        <p class="pm-sub" style="margin-bottom:8px;">Grabando <b>${escapeHtml(r.name || 'la animación')}</b> en vertical (${secs} s). No cierres esta ventana.</p>
        <canvas id="animVideoPrev" width="270" height="480" style="width:180px; display:block; margin:0 auto 10px; border-radius:8px; background:#000;"></canvas>
        <div id="animVideoStatus" style="text-align:center; font-weight:700;">⏺ 0 / ${secs} s</div>`, 420);
      const big = document.createElement('canvas'); big.width = 1080; big.height = 1920;
      const g = big.getContext('2d');
      const small = document.createElement('canvas'); small.width = 160; small.height = 90;
      const pl = new PixelPlayer(small); pl.setSpec(spec);
      let qr = null; try { qr = PasoQR.toCanvas(clubUrl(), 260); } catch (e) {}
      const prev = document.getElementById('animVideoPrev'), pg = prev && prev.getContext('2d');
      const stream = big.captureStream(30);
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      const chunks = [];
      rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
      const t0 = performance.now();
      let raf = 0, done = false;
      const loop = () => {
        const t = (performance.now() - t0) / 1000;
        pl.draw(t); animVideoFrame(g, small, qr);
        if (pg) { pg.imageSmoothingEnabled = true; pg.drawImage(big, 0, 0, 270, 480); }
        const st = document.getElementById('animVideoStatus'); if (st) st.textContent = `⏺ ${Math.min(secs, Math.floor(t))} / ${secs} s`;
        if (t >= secs) { if (!done) { done = true; rec.stop(); } return; }
        raf = requestAnimationFrame(loop);
      };
      rec.onstop = () => {
        cancelAnimationFrame(raf); animVideoBusy = false;
        const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunks, { type: mime.split(';')[0] });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = animFileName(r.name) + '-vertical.' + ext;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 8000);
        const st = document.getElementById('animVideoStatus');
        if (st) st.innerHTML = `✓ Listo: se descargó <b>${escapeHtml(a.download)}</b>.` + (ext === 'webm' ? '<div class="pm-sub" style="margin-top:6px;">Este navegador lo grabó en WebM. Si WhatsApp no lo acepta, grabalo desde Chrome actualizado.</div>' : '');
      };
      rec.start(250);
      loop();
      // Si se cierra la ventana a mitad de camino, se corta la grabación.
      const x = body && body.closest('.modal-backdrop') && body.closest('.modal-backdrop').querySelector('.modal-close, .pm-x');
      if (x) x.addEventListener('click', () => { if (!done) { done = true; try { rec.stop(); } catch (e) {} } });
    }

    /* ---------- Promos: compra de prueba (no registra nada) ---------- */
    let demoTimers = [];
    function demoSend(payload) {
      payload.timestamp = Date.now(); payload.demo = true;
      try { saveData(KEYS.LIVE_STATE, payload); } catch (e) {}
      try { if (channel) channel.postMessage(payload); } catch (e) {}
    }
    function demoPurchase() {
      if (cart.length) { showToast('Primero terminá o vaciá la compra que está en la caja.', true); return; }
      demoTimers.forEach(clearTimeout); demoTimers = [];
      const base = { qrActive: false, qrDisplayAmount: 0, mpQrPayload: null, mpPending: false, cardActive: false, cardAmount: 0 };
      const rowsA = [
        { type: 'pack', id: 'demo', name: 'Pack Coca + Sándwich', count: 1, items: [{ code: 'd1', name: 'Coca-Cola Lata 310ml', qty: 1 }, { code: 'd2', name: 'Sándwich Miga Triple JyQ', qty: 1 }], codes: ['d1', 'd2'], unitPrice: 4230, before: 4700, amount: 4230, saving: 470 },
        { type: 'item', code: 'd3', name: 'Sprite Lata 310ml', qty: 2, unit: 1440, amount: 2880, before: 3600, saving: 720, timed: { pct: 20, mins: 40 }, redeemPts: 0 },
        { type: 'item', code: 'd4', name: 'Agua Mineral 500ml', qty: 1, unit: 900, amount: 900, before: 0, saving: 0, timed: null, redeemPts: 0 }
      ];
      const cartA = [{ code: 'd1', name: 'Coca-Cola Lata 310ml', price: 2000, qty: 1 }, { code: 'd2', name: 'Sándwich Miga Triple JyQ', price: 2700, qty: 1 }, { code: 'd3', name: 'Sprite Lata 310ml', price: 1440, qty: 2 }, { code: 'd4', name: 'Agua Mineral 500ml', price: 900, qty: 1 }];
      const viewA = { rows: rowsA, total: 8010, saving: 1190, units: 5, redeemPts: 0, packHint: { pack: 'Pack Fernet + Coca', missing: 'Coca-Cola 2,25L', price: 12500, saving: 900 } };
      const canjeAll = [{ title: 'Fernet 750ml', pts: 900 }, { title: 'Vino Malbec', pts: 600 }, { title: 'Gaseosa 2,25L', pts: 400 }, { title: 'Papas 150g', pts: 250 }, { title: 'Alfajor triple', pts: 120 }];
      const cust = { name: 'Ana Prueba', firstName: 'Ana', dni: '0', points: 1250, chances: 3, earnedNow: 80, chanceNeed: 1990, canjes: canjeAll.slice(0, 3), canjeMore: 2, canjeAll, canjeAvail: 1250 };
      const canjeRow = { type: 'item', code: 'CANJE:demo', name: 'Fernet 750ml', qty: 1, unit: 0, amount: 0, before: 0, saving: 0, timed: null, redeemPts: 900 };
      const step = (ms, fn) => demoTimers.push(setTimeout(fn, ms));
      showToast('▶ Compra de prueba en la pantalla del cliente (no se registra nada).');
      step(0, () => demoSend(Object.assign({}, base, { eventType: 'CART_UPDATE', cart: cartA, customerInfo: null, extra: { view: viewA } })));
      step(3500, () => demoSend(Object.assign({}, base, { eventType: 'CART_UPDATE', cart: cartA, customerInfo: cust, extra: { view: Object.assign({}, viewA, { packHint: null, pointsNow: 1250, pointsLeft: 1250 }) } })));
      step(7000, () => demoSend(Object.assign({}, base, { eventType: 'CART_UPDATE', cart: cartA.concat([{ code: 'CANJE:demo', name: 'Fernet 750ml', price: 0, qty: 1, redeemPts: 900 }]), customerInfo: cust, extra: { view: Object.assign({}, viewA, { rows: rowsA.concat([canjeRow]), packHint: null, redeemPts: 900, pointsNow: 1250, pointsLeft: 350 }) } })));
      step(10500, () => demoSend(Object.assign({}, base, { eventType: 'CART_UPDATE', cart: cartA, customerInfo: cust, extra: { view: Object.assign({}, viewA, { rows: rowsA.concat([canjeRow]), packHint: null, redeemPts: 900, pointsNow: 1250, pointsLeft: 350, cash: { paid: 10000, change: 1990 } }) } })));
      step(14000, () => demoSend(Object.assign({}, base, { eventType: 'SALE_COMPLETED', cart: [], customerInfo: null, extra: { loyaltySummary: { name: 'Ana Prueba', firstName: 'Ana', earnedPoints: 80, newBalance: 430 }, cash: { paid: 10000, change: 1990 }, canjePts: 900 } })));
      step(20500, () => { try { broadcastState('CART_UPDATE'); } catch (e) {} });
    }

    /* ---------- Promos: link del Club (para el QR de la pantalla del cliente) ---------- */
    function clubUrlSave(v) {
      v = String(v || '').trim();
      if (v && !/^https:\/\/\S+$/.test(v)) { showToast('El link tiene que empezar con https://', true); return; }
      config.clubUrl = v;
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast('✓ Link del Club guardado: el QR de la pantalla del cliente ya usa este.');
    }
    if (typeof renderAnimsAdmin === 'function') {
      const _baseRenderAnimsAdmin25 = renderAnimsAdmin;
      renderAnimsAdmin = function () {
        const r = _baseRenderAnimsAdmin25.apply(this, arguments);
        try {
          const host = document.getElementById('animsAdmin');
          if (host && !document.getElementById('v25PromoExtras')) {
            host.insertAdjacentHTML('afterbegin', `<div class="adm-sec" id="v25PromoExtras">
              <button class="btn btn-amber" type="button" style="width:100%; margin-bottom:10px;" onclick="demoPurchase()">▶ Compra de prueba en la pantalla del cliente</button>
              <div class="pm-sub" style="margin:-4px 0 12px;">Muestra una compra completa (pack, descuento, socio con canje, vuelto y gracias). No registra ventas, stock ni puntos.</div>
              <label class="pm-sub" style="display:block;">🔗 Link de la página del Club (para el QR)
                <input class="input-ctrl" id="clubUrlInput" type="url" inputmode="url" value="${escapeHtml(clubUrl())}" onchange="clubUrlSave(this.value)" style="margin-top:4px;"/></label>
            </div>`);
          }
        } catch (e) { console.error(e); }
        return r;
      };
    }

    /* ---------- Medidor de consumo de la nube ---------- */
    const NET_KEY = 'paso_pos_net_v1';
    let netStats = loadData(NET_KEY, null) || { day: '', down: 0, up: 0, ym: '', mDown: 0, mUp: 0 };
    let netDirty = false;
    function netAdd(down, up) {
      const now = new Date(), day = localDateStamp(now), ym = localYM(now);
      if (netStats.day !== day) { netStats.day = day; netStats.down = 0; netStats.up = 0; }
      if (netStats.ym !== ym) { netStats.ym = ym; netStats.mDown = 0; netStats.mUp = 0; }
      netStats.down += down; netStats.up += up; netStats.mDown += down; netStats.mUp += up;
      netDirty = true;
    }
    function netIsCloud(url) { return /firebaseio\.com|firebasedatabase\.app/.test(String(url || '')); }
    (function () {
      if (!window.fetch || window.__pasoNetWrapped) return;
      window.__pasoNetWrapped = true;
      const _fetch = window.fetch.bind(window);
      window.fetch = async function (input, init) {
        const url = typeof input === 'string' ? input : (input && input.url);
        const res = await _fetch(input, init);
        if (netIsCloud(url)) {
          try {
            const up = init && typeof init.body === 'string' ? init.body.length : 0;
            const len = Number(res.headers.get('content-length') || 0);
            if (len) netAdd(len + 300, up + 300);
            else res.clone().text().then(t => netAdd(t.length + 300, up + 300)).catch(() => {});
          } catch (e) {}
        }
        return res;
      };
    })();
    setInterval(() => { if (netDirty) { netDirty = false; saveData(NET_KEY, netStats); } }, 15000);
    // Cada equipo deja su consumo del mes en la nube (un dato chiquito), así se ve el total de todos.
    setInterval(() => {
      try {
        if (!(config.firebaseUrl || '').trim() || navigator.onLine === false) return;
        const id = (typeof myDeviceId === 'function') ? myDeviceId() : 'equipo';
        fbJson('PUT', '/usage/' + fbKey(id), { ym: netStats.ym, down: Math.round(netStats.mDown), up: Math.round(netStats.mUp), name: String(config.deviceName || '').slice(0, 30), at: Date.now() }).catch(() => {});
      } catch (e) {}
    }, 10 * 60000);
    function fmtBytes(n) {
      n = Number(n || 0);
      if (n >= 1073741824) return (n / 1073741824).toFixed(2).replace('.', ',') + ' GB';
      if (n >= 1048576) return (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
      return Math.max(0, Math.round(n / 1024)) + ' KB';
    }

    /* ---------- Memoria del navegador (de este equipo) ---------- */
    const MEM_LIMIT = 5 * 1024 * 1024;
    function memUsage() {
      const groups = { Ventas: 0, Stock: 0, Historial: 0, Socios: 0, Productos: 0, Animaciones: 0, Otros: 0 };
      let total = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || ''; const n = (localStorage.getItem(k) || '').length + k.length;
        total += n;
        const g = /sales|ventas/i.test(k) ? 'Ventas' : /stock_mov|movements/i.test(k) ? 'Stock' : /daily/i.test(k) ? 'Historial' : /customer|cliente/i.test(k) ? 'Socios' : /product/i.test(k) ? 'Productos' : /anim/i.test(k) ? 'Animaciones' : 'Otros';
        groups[g] += n;
      }
      return { total, groups };
    }
    function memHtml() {
      const m = memUsage(), pct = Math.min(100, Math.round(m.total / MEM_LIMIT * 100));
      const col = pct >= 85 ? '#ef4444' : pct >= 70 ? '#f59e0b' : '#22c55e';
      const parts = Object.entries(m.groups).filter(([, n]) => n > 20 * 1024).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${fmtBytes(n)}`).join(' · ');
      return `<div class="v25-meter"><div class="v25-meter-t">💾 Memoria de este equipo</div>
        <div class="v25-bar"><span style="width:${pct}%; background:${col};"></span></div>
        <div><b>${fmtBytes(m.total)}</b> de ~5 MB (${pct} %)</div>
        <div class="pm-sub">${parts || 'Casi vacía'}</div>
        ${pct >= 85 ? '<div class="cv-warn" style="margin-top:6px;">Se está llenando: archivá ventas viejas en Mantenimiento o pedí pasar el historial a IndexedDB.</div>' : pct >= 70 ? '<div class="pm-sub" style="color:#fbbf24;">Va bien, pero conviene ir pensando en archivar ventas viejas.</div>' : ''}
        <div class="pm-sub">Cada equipo (PC o celu) tiene su propia memoria.</div></div>`;
    }
    async function netHtml() {
      let rows = '', total = 0;
      try {
        const r = await fbJson('GET', '/usage');
        const ym = localYM(new Date()), me = (typeof myDeviceId === 'function') ? fbKey(myDeviceId()) : '';
        Object.entries((r && r.ok && r.json) || {}).forEach(([k, u]) => {
          if (!u || u.ym !== ym) return;
          const down = k === me ? netStats.mDown : Number(u.down || 0);
          total += down;
          rows += `<div class="pm-sub">${escapeHtml(u.name || (k === me ? 'Este equipo' : 'Equipo ' + k.slice(-4)))}${k === me ? ' (este)' : ''}: ${fmtBytes(down)}</div>`;
        });
      } catch (e) {}
      if (!rows) { total = netStats.mDown; rows = `<div class="pm-sub">Este equipo: ${fmtBytes(netStats.mDown)}</div>`; }
      const FREE = 10 * 1073741824, pct = Math.min(100, Math.round(total / FREE * 100));
      return `<div class="v25-meter"><div class="v25-meter-t">☁️ Consumo de la nube (Firebase)</div>
        <div>Hoy en este equipo: <b>${fmtBytes(netStats.day === localDateStamp(new Date()) ? netStats.down : 0)}</b></div>
        <div>Mes, todos los equipos: <b>${fmtBytes(total)}</b> de 10 GB gratis</div>
        <div class="v25-bar"><span style="width:${Math.max(1, pct)}%; background:${pct >= 80 ? '#ef4444' : '#38bdf8'};"></span></div>
        ${rows}<div class="pm-sub">Se cuenta desde la v25. Cada equipo actualiza su número cada 10 minutos.</div></div>`;
    }
    async function renderV25Meters() {
      const tab = document.getElementById('tabConfig'); if (!tab) return;
      let box = document.getElementById('v25Meters');
      if (!box) { box = document.createElement('div'); box.id = 'v25Meters'; box.className = 'adm-sec'; tab.insertBefore(box, tab.firstChild); }
      box.innerHTML = memHtml() + '<div class="v25-meter pm-sub">☁️ Calculando consumo de la nube…</div>';
      const net = await netHtml();
      box.innerHTML = memHtml() + net;
    }
    if (typeof switchAdminTab === 'function') {
      const _baseSwitchAdminTab32 = switchAdminTab;
      switchAdminTab = function (tabId, btn) {
        const r = _baseSwitchAdminTab32.apply(this, arguments);
        if (tabId === 'tabConfig') { try { renderV25Meters(); } catch (e) { console.error(e); } }
        return r;
      };
    }
