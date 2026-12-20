    /* =========================================================
       v23 · ARREGLOS
       1) Cobrar desde dos equipos sin que se pisen el QR ni el posnet
       ========================================================= */

    // Cada equipo tiene un número propio (no se comparte) para saber quién tiene el QR abierto.
    function myDeviceId() {
      let id = '';
      try { id = localStorage.getItem('paso_pos_devid_v1') || ''; } catch (e) {}
      if (!id) {
        id = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
        try { localStorage.setItem('paso_pos_devid_v1', id); } catch (e) {}
      }
      return id;
    }
    const PAY_LOCK_MS = 6 * 60000; // un QR vence a los 5 minutos: después de 6 el candado se libera solo
    const payLocksHeld = {};
    function payLockName(tipo) { return 'cobro-' + (tipo === 'tarjeta' ? 'posnet' : 'qr'); }

    // Devuelve '' si este equipo puede cobrar, o el nombre del equipo que está cobrando.
    async function takePayLock(tipo) {
      const name = payLockName(tipo);
      try {
        if (!config.firebaseUrl) return '';
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const path = '/locks/' + name;
        const r = await fbJson('GET', path, undefined, { etag: true });
        if (!r.ok) return '';
        const j = r.json;
        if (j && !j.done && j.dev && j.dev !== myDeviceId() && Date.now() - Number(j.at || 0) < PAY_LOCK_MS) return String(j.by || 'otro equipo');
        const w = await fbJson('PUT', path, { at: Date.now(), by: deviceLabel(), dev: myDeviceId() }, { ifMatch: r.etag || 'null_etag' });
        if (!w.ok && w.status === 412) return 'otro equipo';
        payLocksHeld[name] = true;
        return '';
      } catch (e) { return ''; } // sin nube o sin internet: no se frena el cobro
    }
    async function releasePayLock(tipo) {
      const name = payLockName(tipo);
      if (!payLocksHeld[name]) return;
      payLocksHeld[name] = false;
      try { await fbJson('PUT', '/locks/' + name, { at: Date.now(), by: deviceLabel(), dev: myDeviceId(), done: true }); } catch (e) {}
    }
    function releaseAllPayLocks() { releasePayLock('qr'); releasePayLock('tarjeta'); }

    const _baseMpFn = mpFn;
    mpFn = async function (accion, data = {}, ms) {
      const tipo = data && data.tipo === 'tarjeta' ? 'tarjeta' : 'qr';
      if (accion === 'crear') {
        const busy = await takePayLock(tipo);
        if (busy) {
          const err = new Error(tipo === 'tarjeta'
            ? `"${busy}" está cobrando con el posnet. Esperá que termine y tocá de nuevo.`
            : `"${busy}" está cobrando con QR. Esperá que termine y tocá de nuevo.`);
          err.busy = true;
          throw err;
        }
      }
      try {
        const out = await _baseMpFn(accion, data, ms);
        if (accion === 'cancelar') releasePayLock(tipo);
        return out;
      } catch (e) {
        if (accion === 'crear' || accion === 'cancelar') releasePayLock(tipo);
        throw e;
      }
    };
    // Cuando la venta se registra (pagada o a mano), se libera el QR/posnet para los demás equipos.
    const _baseFinalizeSale = finalizeSale;
    finalizeSale = function (...args) {
      const r = _baseFinalizeSale.apply(this, args);
      try { releaseAllPayLocks(); } catch (e) {}
      return r;
    };
    window.addEventListener('pagehide', () => { try { releaseAllPayLocks(); } catch (e) {} });

    /* =========================================================
       2) Teclado numérico propio en la entrada del celular
          (Chrome no abre el teclado del teléfono hasta que se toca algo)
       ========================================================= */
    function isPhoneLike() {
      try { return window.matchMedia('(max-width: 960px)').matches; } catch (e) { return false; }
    }
    function setupEntryKeypad() {
      const inp = document.getElementById('entryCodeInput');
      if (!inp || document.getElementById('entryKeypad') || !isPhoneLike()) return;
      inp.setAttribute('readonly', 'readonly');
      inp.setAttribute('inputmode', 'none');
      const pad = document.createElement('div');
      pad.id = 'entryKeypad';
      pad.className = 'entry-keypad';
      ['1', '2', '3', '4', '5', '6', '7', '8', '9', '⌫', '0', '✓'].forEach(k => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn entry-key' + (k === '✓' ? ' btn-green' : '');
        b.textContent = k;
        b.setAttribute('aria-label', k === '⌫' ? 'Borrar' : (k === '✓' ? 'Entrar' : k));
        b.onclick = () => {
          if (k === '⌫') inp.value = inp.value.slice(0, -1);
          else if (k === '✓') verifyEntryAccessCode();
          else if (inp.value.length < 12) inp.value += k;
          try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
        };
        pad.appendChild(b);
      });
      inp.insertAdjacentElement('afterend', pad);
      const enterBtn = pad.nextElementSibling;
      if (enterBtn && enterBtn.tagName === 'BUTTON') enterBtn.style.display = 'none';
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupEntryKeypad); else setupEntryKeypad();

    /* =========================================================
       3) Etiqueta de góndola nueva (aprobada por el dueño 8/12)
          franja negra "PASO MINIMARKET" + fecha · nombre completo · código de barras · precio grande
       ========================================================= */
    const EAN_L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'];
    const EAN_G = ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'];
    const EAN_R = ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'];
    const EAN_P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'];
    function isValidEan13(code) {
      const s = String(code || '');
      if (!/^\d{13}$/.test(s)) return false;
      let sum = 0;
      for (let i = 0; i < 12; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
      return (10 - sum % 10) % 10 === Number(s[12]);
    }
    // Devuelve los módulos (1 = barra) del EAN-13.
    function ean13Bits(code) {
      const d = String(code).split('').map(Number);
      let bits = '101';
      const par = EAN_P[d[0]];
      for (let i = 1; i < 7; i++) bits += (par[i - 1] === 'L' ? EAN_L : EAN_G)[d[i]];
      bits += '01010';
      for (let i = 7; i < 13; i++) bits += EAN_R[d[i]];
      return bits + '101';
    }
    function code128Bits(text) {
      const pattern = encodeCode128B(String(text));
      let bits = '';
      for (let i = 0; i < pattern.length; i++) bits += (i % 2 === 0 ? '1' : '0').repeat(Number(pattern[i]));
      return bits;
    }
    function roundRectPath(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }
    function shelfFitFont(ctx, text, maxW, startPx, minPx, weight) {
      let px = startPx;
      for (; px > minPx; px--) { ctx.font = `${weight} ${px}px Arial, sans-serif`; if (ctx.measureText(text).width <= maxW) break; }
      ctx.font = `${weight} ${px}px Arial, sans-serif`;
      return px;
    }
    function drawShelfLabelV23(ctx, W, H, opts) {
      const S = H / 50; // unidad: 1/50 del alto
      const bw = Math.max(3, Math.round(S * 1.3));           // borde negro
      const r = Math.round(S * 3.2);
      const m = Math.round(S * 0.8);
      ctx.fillStyle = '#000';
      roundRectPath(ctx, m, m, W - 2 * m, H - 2 * m, r); ctx.fill();
      ctx.fillStyle = '#fff';
      roundRectPath(ctx, m + bw, m + bw, W - 2 * (m + bw), H - 2 * (m + bw), Math.max(2, r - bw)); ctx.fill();
      // Franja negra de arriba
      const bandH = Math.round(H * 0.16);
      ctx.fillStyle = '#000';
      ctx.save(); roundRectPath(ctx, m + bw, m + bw, W - 2 * (m + bw), H - 2 * (m + bw), Math.max(2, r - bw)); ctx.clip();
      ctx.fillRect(m, m, W - 2 * m, bw + bandH); ctx.restore();
      const inL = m + bw + Math.round(S * 1.6), inR = W - m - bw - Math.round(S * 1.6);
      ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle';
      const bandMid = m + bw + bandH / 2;
      const date = new Date();
      const dateTxt = String(date.getDate()).padStart(2, '0') + '/' + String(date.getMonth() + 1).padStart(2, '0') + '/' + String(date.getFullYear()).slice(-2);
      ctx.textAlign = 'right';
      const dpx = Math.round(bandH * 0.42);
      ctx.font = `bold ${dpx}px Arial, sans-serif`; ctx.fillText(dateTxt, inR, bandMid);
      const dateW = ctx.measureText(dateTxt).width;
      ctx.textAlign = 'left';
      const brand = 'P A S O   M I N I M A R K E T';
      shelfFitFont(ctx, brand, inR - inL - dateW - S * 3, Math.round(bandH * 0.46), 8, 'bold');
      ctx.fillText(brand, inL, bandMid);
      // Nombre completo (hasta 2 renglones)
      ctx.fillStyle = '#000'; ctx.textBaseline = 'alphabetic';
      let y = m + bw + bandH + Math.round(S * 1.4);
      const nameBox = labelFitLines(ctx, opts.name || '', inR - inL, 2, Math.round(H * 0.13), Math.round(H * 0.075), 'bold');
      ctx.font = `bold ${nameBox.px}px Arial, sans-serif`;
      nameBox.lines.forEach(line => { y += nameBox.px; ctx.fillText(line, inL, y); y += Math.round(nameBox.px * 0.1); });
      // Fila de abajo: código de barras (izquierda) y precio (derecha)
      const bottom = H - m - bw - Math.round(S * 1.6);
      const rowTop = y + Math.round(S * 1.2);
      const code = String(opts.code || '').trim();
      let codeRight = inL - S;
      if (code) {
        const bits = isValidEan13(code) ? ean13Bits(code) : code128Bits(code);
        const quiet = 9;  // margen blanco a cada lado (en módulos) para que la cámara lo lea
        const maxW = (inR - inL) * 0.46;
        const mod = Math.max(1, Math.floor(maxW / (bits.length + quiet * 2)));
        const numPx = Math.max(10, Math.round(H * 0.055));
        const barH = Math.max(14, bottom - rowTop - numPx - Math.round(S * 0.8));
        const x0 = inL - Math.round(S * 1.2) + quiet * mod > inL ? inL : inL - Math.round(S * 1.2) + quiet * mod;
        const startX = Math.max(m + bw + quiet * mod, x0);
        for (let i = 0; i < bits.length; i++) if (bits[i] === '1') ctx.fillRect(startX + i * mod, rowTop, mod, barH);
        const bcW = bits.length * mod;
        ctx.font = `${numPx}px "Courier New", monospace`; ctx.textAlign = 'center';
        ctx.fillText(code, startX + bcW / 2, bottom);
        codeRight = startX + bcW + quiet * mod;
      }
      // Precio: "$" chico, número enorme, centavos chiquitos arriba y subrayados; se achica solo para entrar.
      const price = Math.max(0, Number(opts.price || 0));
      const ent = Math.floor(price + 1e-9);
      const cents = String(Math.round((price - ent) * 100)).padStart(2, '0');
      const intTxt = ent.toLocaleString('es-AR');
      const avW = inR - Math.max(codeRight, inL) - S;
      const avH = bottom - rowTop + Math.round(S * 1.5);
      let big = Math.round(avH * 1.05);
      let parts;
      for (; big > 12; big -= 2) {
        ctx.font = `900 ${big}px Arial, sans-serif`;
        const wN = ctx.measureText(intTxt).width;
        ctx.font = `bold ${Math.round(big * 0.38)}px Arial, sans-serif`;
        const wS = ctx.measureText('$').width + big * 0.05;
        ctx.font = `bold ${Math.round(big * 0.3)}px Arial, sans-serif`;
        const wC = ctx.measureText(cents).width + big * 0.06;
        if (wN + wS + wC <= avW) { parts = { wN, wS, wC }; break; }
      }
      if (!parts) parts = { wN: 0, wS: 0, wC: 0 };
      const base = bottom;
      let x = inR - parts.wC;
      ctx.textAlign = 'left';
      ctx.font = `bold ${Math.round(big * 0.3)}px Arial, sans-serif`;
      const capTop = base - big * 0.72;
      ctx.fillText(cents, x + big * 0.04, capTop + big * 0.3);
      ctx.fillRect(x + big * 0.04, capTop + big * 0.36, ctx.measureText(cents).width, Math.max(2, Math.round(big * 0.035)));
      x -= parts.wN;
      ctx.font = `900 ${big}px Arial, sans-serif`;
      ctx.fillText(intTxt, x, base);
      x -= parts.wS;
      ctx.font = `bold ${Math.round(big * 0.38)}px Arial, sans-serif`;
      ctx.fillText('$', x, capTop + big * 0.36);
    }

    /* =========================================================
       4) Botón "atrás" del celular: va volviendo paso a paso
          ventana abierta → se cierra · sección de Admin → menú · menú → caja · caja → "tocá de nuevo para salir"
       ========================================================= */
    let backExitArmedAt = 0;
    function pushBackGuard() { try { history.pushState({ pasoBack: Date.now() }, ''); } catch (e) {} }
    function handleBackButton() {
      const top = (typeof topOpenModal === 'function') ? topOpenModal() : null;
      if (top) {
        const id = top.id;
        if (id === 'qrModal' || id === 'mixedModal' || id === 'cardModal') {
          showToast('Hay un cobro esperando. Usá "Volver" en la ventana si el cliente no paga.', true);
          return;
        }
        if (id === 'entryGateModal') return;
        if (id === 'adminModal' && !top.classList.contains('adm-menu') && typeof admShowMenu === 'function') { admShowMenu(); return; }
        if (id === 'adminModal') { closeModal('adminModal'); return; }
        softCloseModal(top);
        return;
      }
      const more = document.getElementById('topMoreMenu');
      if (more) { more.remove(); return; }
      if (Date.now() - backExitArmedAt < 2500) { backExitArmedAt = 0; return 'exit'; }
      backExitArmedAt = Date.now();
      showToast('Tocá atrás de nuevo para salir');
    }
    function setupBackButton() {
      if (params.get('screen') === 'cliente') return;
      pushBackGuard();
      window.addEventListener('popstate', () => {
        let r;
        try { r = handleBackButton(); } catch (e) { r = null; }
        if (r === 'exit') { try { history.back(); } catch (e) {} return; }
        pushBackGuard();
      });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupBackButton); else setupBackButton();

    /* =========================================================
       5) Ventas y Turnos: el registro de movimientos sigue el período elegido arriba,
          en tarjetas y con nombres que se entienden
       ========================================================= */
    const AUDIT_NAMES = {
      ARQUEO_HECHO: 'Arqueo hecho', ARQUEO_PEDIDO: 'Arqueo pedido', CIERRE_CONTADO: 'Cierre de turno contado',
      COMPRA_CANCELADA: 'Compra cancelada', CONTEO_CIEGO: 'Conteo de productos', CONTEO_SALTEADO: 'Conteo no hecho',
      CONTEO_LISTA: 'Lista del conteo del día', CONTEO_AJUSTE: 'Ajuste de stock por conteo', MERCADERIA_AGREGADA: 'Mercadería agregada', CODIGO_CAMBIADO: 'Código de producto cambiado',
      MP_PAGO_SIN_VENTA: 'Pago QR sin venta', PERSONA_CAMBIO: 'Cambio de código', QR_CONFIRMADO_A_MANO: 'QR confirmado a mano',
      QUITAR_PRODUCTO: 'Producto quitado', QUITAR_ULTIMO: 'Último producto quitado', REGALO_CUMPLE: 'Regalo de cumpleaños',
      RESTA_CANTIDAD: 'Cantidad reducida', RETIRO_CAJA: 'Retiro de caja', TARJETA_CONFIRMADA_A_MANO: 'Tarjeta confirmada a mano',
      VENTA_ANULADA: 'Venta anulada', VENTA_EN_ESPERA: 'Venta en espera', VENTA_EN_ESPERA_DESCARTADA: 'Venta en espera descartada',
      CANJE_PUNTOS: 'Canje de puntos', AJUSTE_PUNTOS: 'Ajuste de puntos', REVISADO: 'Revisado'
    };
    function auditName(kind) { return AUDIT_NAMES[kind] || String(kind || '').replace(/_/g, ' ').toLowerCase().replace(/^./, c => c.toUpperCase()); }
    const PERIOD_WORDS = { shift: 'en este turno', lastclose: 'en el último cierre', today: 'hoy', week: 'en 7 días', month: 'en el mes', all: 'en total' };

    const _baseFilterAudit = filterAuditLogsByPeriod;
    filterAuditLogsByPeriod = function (period) {
      if (period === 'lastclose') return auditLogs.filter(a => a && inLastClose(a));
      return _baseFilterAudit(period);
    };
    const _baseRenderSales = renderSales;
    renderSales = function (filter) {
      const r = _baseRenderSales(filter);
      try { renderAuditCards(); } catch (e) { console.error(e); }
      return r;
    };
    function renderAuditCards() {
      const body = document.getElementById('adminAuditBody');
      if (!body) return;
      const table = body.closest('table');
      const title = table ? table.previousElementSibling : null;
      let host = document.getElementById('auditCards');
      if (!host && table) {
        host = document.createElement('div');
        host.id = 'auditCards';
        table.insertAdjacentElement('afterend', host);
        table.style.display = 'none';
      }
      if (!host) return;
      const period = activeSalesFilter || 'shift';
      const list = filterAuditLogsByPeriod(period).filter(a => a && a.kind !== 'REVISADO');
      if (title) title.textContent = `🕵️ Productos quitados, cancelaciones y movimientos (${list.length} ${PERIOD_WORDS[period] || ''})`;
      if (!list.length) { host.innerHTML = '<div style="color:#71717a; font-size:0.86rem; padding:10px 2px;">Nada en este período.</div>'; return; }
      const shown = list.slice(0, 80);
      host.innerHTML = shown.map(a => `
        <div class="audit-card">
          <div style="display:flex; justify-content:space-between; gap:8px; align-items:flex-start;">
            <span class="badge badge-low">${escapeHtml(auditName(a.kind))}</span>
            ${Number(a.amount || 0) ? `<b style="white-space:nowrap;">${formatMoney(a.amount)}</b>` : ''}
          </div>
          <div style="margin-top:4px; overflow-wrap:anywhere;">${escapeHtml(a.detail || '')}</div>
          <div style="color:#a1a1aa; font-size:0.78rem; margin-top:3px;">${escapeHtml(a.dateStr || '')} ${escapeHtml(a.timeStr || '')}${a.person ? ' · 👤 ' + escapeHtml(a.person) : ''}${a.device ? ' · ' + escapeHtml(a.device) : ''}</div>
        </div>`).join('') + (list.length > shown.length ? `<div style="color:#71717a; font-size:0.8rem; padding:6px 2px;">Se muestran los últimos ${shown.length} de ${list.length}.</div>` : '');
    }

    /* =========================================================
       6) Control del día
          - "Para revisar": cada cosa con "✓ Revisado" (ventana propia "¿Ya lo revisaste?"), sincronizado
          - se suman: cierres con diferencia, arqueos con diferencia y conteos con diferencias
          - premios del mes: arriba y en amarillo si faltan; cargados, pasan abajo de todo
       ========================================================= */
    const REVIEW_DAYS = 7;
    function reviewedSet() {
      const set = new Map();
      auditLogs.forEach(a => {
        if (!a || a.kind !== 'REVISADO') return;
        (Array.isArray(a.refIds) ? a.refIds : [a.refId]).forEach(id => { if (id != null) set.set(String(id), a); });
      });
      return set;
    }
    function pendingReviewItems() {
      const from = Date.now() - REVIEW_DAYS * 86400000;
      const t = (x) => (x && x.isoDate ? new Date(x.isoDate).getTime() : 0);
      const list = [];
      auditLogs.forEach(a => {
        if (!a || t(a) < from) return;
        if (REVIEW_KINDS[a.kind]) { list.push({ key: String(a.id), label: REVIEW_KINDS[a.kind], detail: a.detail || '', amount: Number(a.amount || 0), when: a, who: a.person || '' }); return; }
        if (a.kind === 'ARQUEO_HECHO' && Number(a.diff || 0) !== 0) {
          list.push({ key: String(a.id), label: 'Arqueo con diferencia', detail: `Esperado ${formatMoney(a.expected)}, contado ${formatMoney(a.counted)} · ${Number(a.diff) > 0 ? 'sobran' : 'faltan'} ${formatMoney(Math.abs(a.diff))}`, amount: Math.abs(Number(a.diff)), when: a, who: a.person || '' });
          return;
        }
        if (a.kind === 'CONTEO_CIEGO') {
          const diffs = (Array.isArray(a.items) ? a.items : []).filter(x => Number(x.diff) !== 0);
          if (diffs.length) list.push({ key: String(a.id), label: 'Conteo con diferencias', detail: diffs.slice(0, 4).map(x => `${x.name}: sistema ${x.expected}, contó ${x.counted}`).join(' · ') + (diffs.length > 4 ? ` · y ${diffs.length - 4} más` : ''), amount: 0, when: a, who: a.person || '' });
          return;
        }
        if (a.kind === 'CONTEO_SALTEADO') list.push({ key: String(a.id), label: 'Conteo no hecho', detail: a.detail || '', amount: 0, when: a, who: a.person || '' });
      });
      sales.forEach(s => {
        if (!s || s.entryType !== 'SHIFT_CLOSE' || Number(s.diff || 0) === 0 || t(s) < from) return;
        list.push({ key: 'sc-' + s.id, label: 'Cierre de turno con diferencia', detail: `${s.closedBy ? s.closedBy + ': ' : ''}esperado ${formatMoney(s.systemCash)}, contado ${formatMoney(s.countedCash)} · ${Number(s.diff) > 0 ? 'sobran' : 'faltan'} ${formatMoney(Math.abs(s.diff))}${s.note ? ' · ' + s.note : ''}`, amount: Math.abs(Number(s.diff)), when: s, who: s.closedBy || '' });
      });
      const done = reviewedSet();
      list.sort((x, y) => t(y.when) - t(x.when));
      return { pending: list.filter(i => !done.has(i.key)), reviewedToday: list.filter(i => done.has(i.key) && done.get(i.key).dateStr === new Date().toLocaleDateString('es-AR')).map(i => ({ ...i, by: done.get(i.key) })) };
    }
    function reviewItemsHtml() {
      const { pending, reviewedToday } = pendingReviewItems();
      const todayStr = new Date().toLocaleDateString('es-AR');
      let html = '';
      if (pending.length) {
        const counts = {};
        pending.forEach(i => { counts[i.label] = (counts[i.label] || 0) + 1; });
        html += '<div class="mob-card"><div style="font-size:.78rem;color:#a1a1aa;margin-bottom:8px;">' + Object.entries(counts).map(([k, n]) => n + ' · ' + escapeHtml(k)).join(' — ') + '</div>' +
          pending.slice(0, 30).map(i => `<div class="rev-row" data-rev="${escapeHtml(i.key)}" style="display:flex;justify-content:space-between;gap:8px;padding:8px 0;border-top:1px solid #27272a;align-items:flex-start;">
            <div style="min-width:0;flex:1;"><span class="badge badge-low">${escapeHtml(i.label)}</span>${i.amount ? ` <strong style="white-space:nowrap;">${formatMoney(i.amount)}</strong>` : ''}
              <div style="font-size:.82rem;margin-top:3px;overflow-wrap:anywhere;">${escapeHtml(i.detail)}</div>
              <div style="font-size:.72rem;color:#a1a1aa;">🕒 ${i.when.dateStr && i.when.dateStr !== todayStr ? escapeHtml(i.when.dateStr) + ' ' : ''}${escapeHtml(i.when.timeStr || '')}${i.who ? ' · 👤 ' + escapeHtml(i.who) : ''}${i.when.device ? ' · ' + escapeHtml(i.when.device) : ''}</div></div>
            <button class="btn btn-green" type="button" style="padding:6px 10px;font-size:.8rem;white-space:nowrap;" onclick="markReviewed('${escAttr(i.key)}')">✓ Revisado</button>
          </div>`).join('') +
          (pending.length > 1 ? `<button class="btn" type="button" style="width:100%;margin-top:8px;" onclick="markAllReviewed()">✓ Marcar todo como revisado (${pending.length})</button>` : '') + '</div>';
      }
      if (reviewedToday.length) {
        html += `<details class="mob-card" style="color:#a1a1aa;"><summary style="cursor:pointer;font-size:.84rem;">Revisados hoy (${reviewedToday.length})</summary>` +
          reviewedToday.map(i => `<div style="font-size:.78rem;padding:5px 0;border-top:1px solid #27272a;">${escapeHtml(i.label)} · ${escapeHtml(i.detail)}<div style="font-size:.7rem;">✓ ${escapeHtml(i.by.timeStr || '')}${i.by.person ? ' · ' + escapeHtml(i.by.person) : ''}</div></div>`).join('') + '</details>';
      }
      if (!pending.length) html = '<div class="mob-card" style="color:#34d399; text-align:center;">✓ Nada pendiente para revisar.</div>' + html;
      return html;
    }
    function saveReviewed(keys, label) {
      recordAuditEvent('REVISADO', label, 0, keys.length === 1 ? { refId: keys[0] } : { refIds: keys });
      try { pushToCloud(); } catch (e) {}
      try { renderMobileReview(); } catch (e) {}
    }
    function markReviewed(key) {
      const item = pendingReviewItems().pending.find(i => i.key === String(key));
      if (!item) return;
      pasoConfirm({
        title: '¿Ya lo revisaste?',
        text: `${item.label}${item.amount ? ' · ' + formatMoney(item.amount) : ''}${item.detail ? ' — ' + item.detail : ''}`,
        okText: 'Sí, revisado', cancelText: 'No',
        onOk: () => saveReviewed([item.key], item.label + (item.detail ? ': ' + item.detail : ''))
      });
    }
    function markAllReviewed() {
      const items = pendingReviewItems().pending;
      if (!items.length) return;
      pasoConfirm({
        title: '¿Ya revisaste todo?',
        text: `Se marcan como revisadas las ${items.length} cosas de la lista.`,
        okText: 'Sí, todo revisado', cancelText: 'No',
        onOk: () => saveReviewed(items.map(i => i.key), `${items.length} cosas revisadas juntas`)
      });
    }

    // Premios del mes: arriba en amarillo si faltan; cargados, abajo de todo en chiquito.
    function placeDailyPrizes() {
      const box = document.getElementById('mobPrizesWarn');
      const body = document.getElementById('dailyBody');
      if (!box || !body) return;
      const ym = localYM(new Date());
      const complete = prizesComplete(ym);
      const top = document.getElementById('dailyPrizes');
      let bottom = document.getElementById('dailyPrizesBottom');
      if (!bottom) { bottom = document.createElement('div'); bottom.id = 'dailyPrizesBottom'; body.appendChild(bottom); }
      const target = complete ? bottom : top;
      if (box.parentElement !== target && !box.contains(document.activeElement)) target.appendChild(box);
      box.classList.toggle('prizes-missing', !complete);
    }
    const _baseRenderPrizesWarnings = renderPrizesWarnings;
    renderPrizesWarnings = function () {
      const r = _baseRenderPrizesWarnings();
      try { placeDailyPrizes(); } catch (e) {}
      return r;
    };
