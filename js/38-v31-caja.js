    /* =========================================================
       v31
       1) 📣 Aviso cajera: cuando en la caja se junta el monto que pone el dueño (sin contar el fondo),
          a la cajera le aparece arriba el botón "💰 Guardar en el buzón". Nunca muestra cuánto hay en la caja.
          Lo guardado se anota como un retiro con motivo "Buzón" (sin Telegram) y el dueño lo ve en
          Admin → Control del día ("En el buzón") hasta que marca "Vacié el buzón".
       2) 📣 Animación para estados: arma el pedido de una promo (combo o descuento por tiempo) y abre Claude
          con el texto ya escrito. No manda datos de socios ni de ventas.
       ========================================================= */

    /* ---------- 1) Aviso cajera (buzón) ---------- */
    function buzonLastAudit(kind) {
      let last = null;
      auditLogs.forEach(a => { if (a && a.kind === kind && (!last || String(a.isoDate || '') > String(last.isoDate || ''))) last = a; });
      return last;
    }
    // Monto del aviso: lo más nuevo entre el ajuste compartido y el registro (por si un equipo sube un ajuste viejo).
    function buzonMonto() {
      const sec = secCfg();
      let v = Number(sec.buzonMonto);
      const ev = buzonLastAudit('BUZON_AJUSTE');
      if (ev && String(ev.isoDate || '') > String(sec.buzonMontoAt || '')) v = Number(ev.amount);
      return Number.isFinite(v) && v > 0 ? Math.round(v) : 0;
    }
    // Lo que está en el buzón se cuenta POR GUARDADO (su número), no por la hora: un guardado que llega tarde a la nube
    // (caja sin internet, reloj corrido) sigue apareciendo hasta que un vaciado lo incluya.
    function buzonEmptiedIds() {
      const ids = new Set((Array.isArray(secCfg().buzonLastIds) ? secCfg().buzonLastIds : []).map(String));
      auditLogs.forEach(a => { if (a && a.kind === 'BUZON_VACIADO' && Array.isArray(a.ids)) a.ids.forEach(id => ids.add(String(id))); });
      return ids;
    }
    function buzonMovs() {
      const piso = String(secCfg().buzonFloorAt || '');     // hora del vaciado ANTERIOR al último: lo de antes ya no cuenta
      const done = buzonEmptiedIds();
      return cashOutflows.filter(o => o && o.buzon && !done.has(String(o.id)) && (!piso || String(o.isoDate || '') > piso));
    }
    function buzonTotal() { return buzonMovs().reduce((a, o) => a + Number(o.amount || 0), 0); }
    // Efectivo que hay que darle a un proveedor con pedido de hoy (o atrasado hasta 2 días) sin recibir: eso no se manda al buzón.
    function buzonReserva() {
      try {
        const hoy = localDateStamp(), d = new Date(); d.setDate(d.getDate() - 2);
        const desde = localDateStamp(d);
        return purchaseOrders.filter(o => o && o.status === 'sent' && o.deliveryDate && o.deliveryDate >= desde && o.deliveryDate <= hoy)
          .reduce((a, o) => a + Math.max(0, Number(o.payCash || 0) - Number(o.paidCash || 0)), 0);
      } catch (e) { return 0; }
    }
    // El aviso sale en el equipo que cobró en efectivo en este turno (no en el celu del dueño).
    function buzonEsteEquipo() {
      try {
        const me = deviceLabel();
        return filterSalesByPeriod('shift').some(s => s && !s.entryType && (s.paymentMethod === 'Efectivo' || s.paymentMethod === 'Mixto') && s.device === me);
      } catch (e) { return true; }
    }
    function buzonToca() {
      const m = buzonMonto();
      if (!m) return false;
      try { if (blindRevealSaved()) return false; } catch (e) {}      // ya se contó el cierre de este turno: no se mueve más plata
      let s;
      try { s = computeOpenShift(); } catch (e) { return false; }
      return (Number(s.expected) - Number(s.floatAmount || 0) - buzonReserva()) >= m;
    }
    // El botón no aparece en el mismo instante en que se llega al monto, sino unos minutos después (al azar):
    // así no se puede sacar la cuenta exacta de lo que hay en la caja mirando cuándo aparece.
    let BUZON_DELAY_MIN_MS = 2 * 60000, BUZON_DELAY_MAX_MS = 6 * 60000;
    let buzonSince = 0, buzonDelay = 0;
    function buzonVisible() {
      if (!isCashierDevice() || !buzonToca() || !buzonEsteEquipo()) { buzonSince = 0; return false; }
      if (!buzonSince) { buzonSince = Date.now(); buzonDelay = BUZON_DELAY_MIN_MS + Math.random() * Math.max(0, BUZON_DELAY_MAX_MS - BUZON_DELAY_MIN_MS); }
      return Date.now() - buzonSince >= buzonDelay;
    }
    function checkBuzon() {
      const btn = document.getElementById('buzonPendingBtn');
      if (!btn) return;
      const on = buzonVisible();
      if ((btn.style.display !== 'none') !== on) {
        btn.style.display = on ? '' : 'none';
        try { updateTopMore(); } catch (e) {}
      }
      if (!on && document.getElementById('buzonModal')) closePasoModal('buzonModal');
    }
    function openBuzonNow() {
      if (!buzonVisible()) { checkBuzon(); return; }
      const m = buzonMonto();
      openPasoModal('buzonModal', '💰 Guardar en el buzón', `
        <p style="font-size:1rem; color:#fff; margin-bottom:8px;">Sacá <strong style="color:#fbbf24; font-size:1.25rem;">${formatMoney(m)}</strong> del cajón y guardalo en el buzón.</p>
        <p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:12px;">Contalo dos veces antes de guardarlo. Queda anotado a tu nombre.</p>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-green btn-lg" id="buzonDoneBtn" type="button" style="flex:1;" onclick="saveBuzonDeposit(${m})">✓ Listo, ya lo guardé</button>
          <button class="btn" type="button" onclick="closePasoModal('buzonModal')">Después</button>
        </div>`, 440);
    }
    let buzonBusy = false;
    async function saveBuzonDeposit(shown) {
      if (buzonBusy) return;                                  // doble toque: se anota una sola vez
      buzonBusy = true;
      try {
        const btn = document.getElementById('buzonDoneBtn');
        if (btn) { btn.disabled = true; btn.textContent = 'Anotando…'; }
        // Antes de anotar se baja lo último de la nube: si otro equipo ya lo anotó, no se anota dos veces.
        try { if (config.firebaseUrl) await Promise.race([Promise.resolve(pullFromCloud(false)), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
        const amount = buzonMonto();
        if (!buzonToca()) { closePasoModal('buzonModal'); checkBuzon(); showToast('Ya no hace falta guardar: se anotó desde otro equipo o cambió la caja', true); return; }
        if (Number(shown) !== amount) { openBuzonNow(); showToast('El dueño cambió el monto: mirá el nuevo', true); return; }   // se anota solo lo que se mostró
        const now = new Date();
        let by = '';
        try { by = currentPersonName(); } catch (e) {}
        cashOutflows.unshift({
          id: generateUniqueNumericId(), isoDate: now.toISOString(), dateStr: now.toLocaleDateString('es-AR'),
          timeStr: now.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }),
          amount, by: by || 'Caja', reason: 'Buzón', buzon: true
        });
        saveData(KEYS.CASHOUTS, cashOutflows);
        recordAuditEvent('BUZON_GUARDADO', 'Guardado en el buzón' + (by ? ' (por ' + by + ')' : ''), amount);
        try { pushToCloud(); } catch (e) {}                 // sin Telegram: el dueño lo ve en Control del día
        try { renderShiftCashOutList(); } catch (e) {}
        try { updateOpenShiftCard(); } catch (e) {}
        closePasoModal('buzonModal');
        showToast('✓ Anotado: ' + formatMoney(amount) + ' al buzón');
        buzonSince = 0;
        checkBuzon();
        try { renderBuzonDaily(); } catch (e) {}
      } finally { setTimeout(() => { buzonBusy = false; }, 600); }
    }

    /* ----- Dueño: ajuste en Admin → Seguridad ----- */
    function buzonSettingsHtml() {
      const m = buzonMonto();
      return `
        <div id="secBuzonCard" style="background:#050505; border:1px solid #a16207; border-radius:12px; padding:10px 12px; margin-bottom:12px;">
          <strong style="color:#fbbf24; font-size:0.98rem;">📣 Aviso cajera</strong>
          <div style="font-size:0.8rem; color:#a1a1aa; margin:4px 0 8px;">Cuando en la caja se junta este monto en efectivo (sin contar el fondo ni lo que hoy hay que darle a un proveedor), a la cajera le aparece arriba el botón "💰 Guardar en el buzón". No le muestra cuánto hay en la caja. Con 0 queda apagado.</div>
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; font-size:0.86rem;">
            <label style="display:flex; gap:6px; align-items:center;">Guardar en el buzón $
              <input class="input-ctrl" id="secBuzonMonto" data-money="1" type="number" min="0" step="1000" inputmode="numeric" value="${m || ''}" placeholder="0" style="width:130px; padding:5px 8px; text-align:right; font-weight:700;"/></label>
            <button class="btn btn-amber" type="button" onclick="saveBuzonSettings()">Guardar aviso</button>
            <span style="color:${m ? '#34d399' : '#71717a'}; font-size:0.8rem;">${m ? 'Prendido' : 'Apagado'}</span>
          </div>
        </div>`;
    }
    function saveBuzonSettings() {
      const el = document.getElementById('secBuzonMonto');
      const v = Number(el ? el.value : 0);
      if (!Number.isFinite(v) || v < 0) { showToast('Poné un monto válido (0 = apagado)', true); return; }
      const monto = Math.round(v);
      const antes = buzonMonto();
      if (monto > 0 && monto < 10000 && !confirm('¿Seguro? Con ' + formatMoney(monto) + ' el aviso va a aparecer casi siempre. (Lo normal es $50.000 o más.)')) return;
      config.sec = { ...secCfg(), buzonMonto: monto, buzonMontoAt: new Date().toISOString() };
      saveData(KEYS.CONFIG, config);
      if (monto !== antes || !buzonLastAudit('BUZON_AJUSTE')) recordAuditEvent('BUZON_AJUSTE', monto ? 'Aviso cajera: guardar ' + formatMoney(monto) + ' en el buzón' : 'Aviso cajera apagado', monto);
      try { pushToCloud(); } catch (e) {}
      showToast(monto ? '✓ Aviso cajera: guardar ' + formatMoney(monto) + ' en el buzón' : 'Aviso cajera apagado');
      renderSecurityModal();
      checkBuzon();
      try { renderBuzonDaily(); } catch (e) {}
    }
    if (typeof securityHtml === 'function') {
      const securityHtmlV30 = securityHtml;
      securityHtml = function () { return buzonSettingsHtml() + securityHtmlV30.apply(this, arguments); };
    }
    if (typeof renderSecurityModal === 'function') {
      // Si la pantalla se vuelve a dibujar (por la nube) mientras el dueño escribe el monto, no se le borra.
      const renderSecurityModalV30 = renderSecurityModal;
      renderSecurityModal = function () {
        const el = document.getElementById('secBuzonMonto');
        const typed = el && document.activeElement === el ? el.value : null;
        const r = renderSecurityModalV30.apply(this, arguments);
        if (typed !== null) { const n = document.getElementById('secBuzonMonto'); if (n) { n.value = typed; try { n.focus(); } catch (e) {} } }
        return r;
      };
    }

    /* ----- Dueño: "En el buzón" en Admin → Control del día ----- */
    function buzonLastEmptied() { return buzonLastAudit('BUZON_VACIADO'); }
    function buzonWhen(o) {
      const d = new Date(o.isoDate);
      return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + (o.timeStr ? String(o.timeStr).slice(0, 5) : d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' }));
    }
    function renderBuzonDaily() {
      const body = document.getElementById('dailyBody');
      if (!body) return;
      let host = document.getElementById('dailyBuzon');
      if (!host) {
        host = document.createElement('div'); host.id = 'dailyBuzon';
        const ref = document.getElementById('dailyReview');
        if (ref) ref.insertAdjacentElement('afterend', host); else body.appendChild(host);
      }
      const m = buzonMonto(), movs = buzonMovs(), total = movs.reduce((a, o) => a + Number(o.amount || 0), 0), last = buzonLastEmptied();
      let html = '<h4 class="daily-h">💰 Buzón</h4>';
      if (!m && !movs.length) {
        html += '<div class="pm-sub" style="padding:4px 0;">El aviso a la cajera está apagado. Se prende en Admin → Seguridad → 📣 Aviso cajera.</div>';
      } else {
        html += `<div class="mob-card" style="border-color:#a16207;">
          <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
            <strong style="color:#fbbf24;">En el buzón</strong><strong id="buzonTotalTxt" style="font-size:1.25rem; color:#fff;">${formatMoney(total)}</strong>
          </div>
          <div style="font-size:0.78rem; color:#a1a1aa; margin:2px 0 6px;">${movs.length} guardado${movs.length === 1 ? '' : 's'} desde ${last ? 'el último vaciado' : 'que se prendió el aviso'} · ${m ? 'aviso cada ' + formatMoney(m) : 'aviso apagado'}</div>
          ${movs.slice(0, 6).map(o => `<div style="display:flex; justify-content:space-between; gap:8px; font-size:0.8rem; padding:3px 0; border-top:1px solid #27272a;"><span>${escapeHtml(buzonWhen(o))} · ${escapeHtml(String(o.by || ''))}</span><span>${formatMoney(o.amount)}</span></div>`).join('')}
          ${movs.length > 6 ? `<div style="font-size:0.74rem; color:#71717a; padding-top:3px;">y ${movs.length - 6} más</div>` : ''}
          ${buzonReserva() > 0 ? `<div style="font-size:0.76rem; color:#a1a1aa; padding-top:4px;">Reservado para proveedores (no va al buzón): ${formatMoney(buzonReserva())}</div>` : ''}
          ${total > 0 ? '<button class="btn btn-green" type="button" style="width:100%; margin-top:8px;" onclick="openBuzonEmpty()">✓ Vacié el buzón</button>' : ''}
          ${last ? `<div style="font-size:0.74rem; color:#71717a; margin-top:6px;">Último vaciado: ${escapeHtml(buzonWhen(last))} · contado ${formatMoney(last.counted)}${Number(last.diff || 0) ? ' · ' + (Number(last.diff) > 0 ? 'sobraron ' : 'faltaron ') + formatMoney(Math.abs(Number(last.diff))) : ' · sin diferencia'}</div>` : ''}
        </div>`;
      }
      host.innerHTML = html;
    }
    let buzonEmptyDraft = null;       // lo que el dueño VIO al abrir la ventana: se guarda exactamente eso
    function openBuzonEmpty() {
      const movs = buzonMovs();
      buzonEmptyDraft = { ids: movs.map(o => String(o.id)), total: movs.reduce((a, o) => a + Number(o.amount || 0), 0) };
      openPasoModal('buzonEmptyModal', '💰 Vacié el buzón', `
        <p style="font-size:0.92rem; color:#fff; margin-bottom:6px;">Según la caja, en el buzón tiene que haber <strong style="color:#fbbf24;">${formatMoney(buzonEmptyDraft.total)}</strong> (${movs.length} guardado${movs.length === 1 ? '' : 's'}).</p>
        <p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:10px;">Contá lo que sacaste y escribí el total.</p>
        <input class="input-ctrl" id="buzonCountedInput" data-money="1" type="number" min="0" inputmode="numeric" placeholder="Total contado $" style="font-size:1.2rem; text-align:center;" onkeydown="if(event.key==='Enter') saveBuzonEmptied()"/>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-green" type="button" style="flex:1;" onclick="saveBuzonEmptied()">Guardar</button>
          <button class="btn" type="button" onclick="closePasoModal('buzonEmptyModal')">Cancelar</button>
        </div>`, 420);
      setTimeout(() => document.getElementById('buzonCountedInput')?.focus(), 80);
    }
    function saveBuzonEmptied() {
      const el = document.getElementById('buzonCountedInput');
      const raw = el ? String(el.value).trim() : '';
      const counted = Number(raw);
      if (raw === '' || !Number.isFinite(counted) || counted < 0) { showToast('Escribí cuánto contaste', true); return; }
      const d = buzonEmptyDraft;
      const pend = new Set(buzonMovs().map(o => String(o.id)));
      if (!d || !d.ids.length || !d.ids.every(id => pend.has(id))) {     // otro equipo ya lo vació mientras esta ventana estaba abierta
        closePasoModal('buzonEmptyModal'); buzonEmptyDraft = null; renderBuzonDaily();
        showToast('El buzón ya se marcó como vaciado desde otro equipo. Mirá de nuevo el total.', true); return;
      }
      const total = d.total, diff = Math.round(counted) - total;
      let by = '';
      try { by = currentPersonName(); } catch (e) {}
      const prev = buzonLastEmptied();
      config.sec = { ...secCfg(), buzonLastIds: d.ids.slice(0, 400), buzonFloorAt: prev ? String(prev.isoDate || '') : String(secCfg().buzonFloorAt || '') };
      saveData(KEYS.CONFIG, config);
      recordAuditEvent('BUZON_VACIADO', 'Buzón vaciado' + (by ? ' por ' + by : '') + ': esperado ' + formatMoney(total) + ', contado ' + formatMoney(counted) +
        (diff ? ' (' + (diff > 0 ? 'sobran ' : 'faltan ') + formatMoney(Math.abs(diff)) + ')' : ''), Math.round(counted), { expected: total, counted: Math.round(counted), diff, ids: d.ids.slice(0, 400) });
      try { pushToCloud(); } catch (e) {}
      closePasoModal('buzonEmptyModal'); buzonEmptyDraft = null;
      showToast(diff ? (diff > 0 ? 'Sobran ' : 'Faltan ') + formatMoney(Math.abs(diff)) + ' contra lo anotado' : '✓ Buzón vaciado: coincide con lo anotado', diff !== 0);
      renderBuzonDaily();
    }
    if (typeof renderDailyTab === 'function') {
      const renderDailyTabV30 = renderDailyTab;
      renderDailyTab = function () { const r = renderDailyTabV30.apply(this, arguments); try { renderBuzonDaily(); } catch (e) {} return r; };
    }
    try { AUDIT_NAMES.BUZON_GUARDADO = 'Guardado en el buzón'; AUDIT_NAMES.BUZON_VACIADO = 'Buzón vaciado'; AUDIT_NAMES.BUZON_AJUSTE = 'Aviso cajera (ajuste)'; } catch (e) {}

    /* ----- Cuándo se revisa: junto con el arqueo (cada 20 s y al bajar de la nube), al cobrar, al retirar y al recibir un pedido ----- */
    if (typeof checkSurpriseCount === 'function') {
      const checkSurpriseCountV30 = checkSurpriseCount;
      checkSurpriseCount = function () { const r = checkSurpriseCountV30.apply(this, arguments); try { checkBuzon(); } catch (e) {} return r; };
    }
    if (typeof finalizeSale === 'function') {
      const finalizeSaleV30 = finalizeSale;
      finalizeSale = async function () { const r = await finalizeSaleV30.apply(this, arguments); try { checkBuzon(); } catch (e) {} return r; };
    }
    ['saveCashOutflow', 'submitReception', 'postponeDelivery'].forEach(name => {
      try {
        const prev = window[name];
        if (typeof prev !== 'function') return;
        window[name] = function () { const r = prev.apply(this, arguments); try { checkBuzon(); } catch (e) {} return r; };
      } catch (e) {}
    });
    try { checkBuzon(); } catch (e) {}

    /* ---------- 2) 📣 Animación para estados ---------- */
    function promoFolder(p) { return [p && p.supplier, p && p.category].filter(x => x && String(x).trim()).join(' › '); }
    function promoActiveDiscounts() {
      const now = Date.now();
      return products.filter(p => p && p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) > now);
    }
    function promoName(s_) { return String(s_ || '').replace(/\s+/g, ' ').trim(); }
    function promoComboMissing(c) { return (c.items || []).some(i => !products.find(x => String(x.code) === String(i.code))); }
    function promoComboNormal(c) {
      return (c.items || []).reduce((a, i) => { const p = products.find(x => String(x.code) === String(i.code)); return a + (p ? Number(p.price || 0) : 0) * Number(i.qty || 1); }, 0);
    }
    const PROMO_CIERRE = 'Mostrame el video y, con mi "dale", mandalo a la carpeta Promos del buzón (estado de WhatsApp) y a la historia de Instagram.';
    function promoTextCombo(c) {
      const lines = (c.items || []).map(i => {
        const p = products.find(x => String(x.code) === String(i.code));
        return '- ' + Number(i.qty || 1) + ' x ' + promoName(p ? p.name : i.name) + (p && promoFolder(p) ? ' (carpeta: ' + promoName(promoFolder(p)) + ')' : '');
      });
      return ['Pedido desde la caja de Paso: animación de promo para estados e historias.',
        'Usá la skill reels-paso-minimarket (plantillas de promo, una al azar) con estos datos:', '',
        'Tipo: combo', 'Nombre: ' + promoName(c.name), 'Productos (nombre completo, tal cual está en la caja):', ...lines,
        'Precio de antes (suma de los productos sueltos): ' + formatMoney(promoComboNormal(c)),
        'Precio del combo: ' + formatMoney(c.comboPrice), '', PROMO_CIERRE].join('\n');
    }
    function promoTextDiscount(p) {
      const d = p.timedDiscount, exp = new Date(Number(d.expiresAt));
      const hoy = localDateStamp(exp) === localDateStamp(new Date());
      const vence = (hoy ? 'hoy ' : '') + exp.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' a las ' + exp.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
      return ['Pedido desde la caja de Paso: animación de promo para estados e historias.',
        'Usá la skill reels-paso-minimarket (plantillas de promo, una al azar) con estos datos:', '',
        'Tipo: descuento por tiempo',
        'Producto (nombre completo, tal cual está en la caja): ' + promoName(p.name) + (promoFolder(p) ? ' (carpeta: ' + promoName(promoFolder(p)) + ')' : ''),
        'Precio de antes: ' + formatMoney(p.price),
        'Precio con descuento: ' + formatMoney(d.promoPrice) + ' (-' + Number(d.percent) + '%)',
        'Vence: ' + vence, '', PROMO_CIERRE].join('\n');
    }
    function openPromoAnim(kind, id) {
      let text = '';
      if (kind === 'combo') {
        const c = combos.find(x => String(x.id) === String(id));
        if (!c) { showToast('Ese combo ya no existe', true); return; }
        if (promoComboMissing(c)) { showToast('Un producto de ese combo ya no está en la caja: revisá el combo antes de pedir la animación', true); return; }
        if (!(promoComboNormal(c) > Number(c.comboPrice || 0))) { showToast('Ese combo no tiene descuento contra los productos sueltos: no hay "precio de antes" para mostrar', true); return; }
        text = promoTextCombo(c);
      } else {
        const p = promoActiveDiscounts().find(x => String(x.code) === String(id));
        if (!p) { showToast('Ese descuento ya venció o se quitó', true); return; }
        text = promoTextDiscount(p);
      }
      window.__pasoPromoText = text;
      promoCopy();
      const ok = promoOpenClaude();
      openPasoModal('promoTextModal', '📣 Pedido para Claude', `
        <p style="font-size:0.86rem; color:#a1a1aa; margin-bottom:8px;">${ok ? 'Se abrió Claude en otra pestaña.' : 'No se pudo abrir Claude solo: abrilo vos.'} Si el pedido no aparece ya escrito, pegalo (quedó copiado) y tocá enviar.</p>
        <textarea class="input-ctrl" id="promoTextArea" readonly style="width:100%; height:210px; font-size:0.8rem; line-height:1.35;">${escapeHtml(text)}</textarea>
        <div style="display:flex; gap:8px; margin-top:10px; flex-wrap:wrap;">
          <button class="btn btn-amber" type="button" style="flex:1;" onclick="promoCopy(true)">📋 Copiar pedido</button>
          <button class="btn" type="button" style="flex:1;" onclick="promoOpenClaude()">Abrir Claude</button>
        </div>
        <p style="font-size:0.76rem; color:#71717a; margin-top:8px;">Conviene hacerlo desde tu celu: en la PC de la caja no dejes abierta tu cuenta de Claude.</p>`, 520);
    }
    function promoCopy(say) {
      const text = String(window.__pasoPromoText || '');
      let ok = false;
      try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).catch(() => {}); ok = true; } } catch (e) {}
      if (!ok) { try { const ta = document.getElementById('promoTextArea'); if (ta) { ta.focus(); ta.select(); ok = document.execCommand('copy'); } } catch (e) {} }
      if (say) showToast(ok ? '✓ Pedido copiado' : 'No se pudo copiar solo: mantené apretado el texto y copialo', !ok);
      return ok;
    }
    function promoOpenClaude() {
      const text = String(window.__pasoPromoText || '');
      let url = 'https://claude.ai/new';
      try { const q = encodeURIComponent(text); if (q.length <= 6000) url += '?q=' + q; } catch (e) {}
      try {
        const w = window.open(url, '_blank');
        if (!w) return false;
        try { w.opener = null; } catch (e) {}
        return true;
      } catch (e) { return false; }
    }
    function promoAnimListHtml() {
      const row = (title, sub, kind, id) => `
        <div style="background:#050505; border:1px solid #27272a; border-radius:8px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <div style="min-width:0;"><strong style="font-size:0.88rem;">${escapeHtml(title)}</strong><div style="font-size:0.76rem; color:#a1a1aa;">${escapeHtml(sub)}</div></div>
          <button class="btn btn-amber" type="button" style="padding:6px 10px; font-size:0.8rem; white-space:nowrap;" onclick="openPromoAnim('${kind}','${escAttr(String(id))}')">📣 Pedir animación</button>
        </div>`;
      const cs = combos.map(c => row(c.name + ' — ' + formatMoney(c.comboPrice), (c.items || []).map(i => i.qty + 'x ' + i.name).join(' + '), 'combo', c.id)).join('');
      const ds = promoActiveDiscounts().map(p => row(p.name, '-' + p.timedDiscount.percent + '% · ' + formatMoney(p.timedDiscount.promoPrice) + ' (antes ' + formatMoney(p.price) + ')', 'desc', p.code)).join('');
      return `<p style="font-size:0.84rem; color:#a1a1aa; margin-bottom:10px;">Elegí la promo. Se abre Claude con el pedido ya escrito (productos y precios); vos tocás enviar y después das el "dale" al video.</p>
        <h4 style="font-size:0.86rem; color:#c4b5fd; margin:8px 0 6px;">🎁 Combos / Packs</h4>${cs || '<div class="pm-sub" style="padding:4px 0 8px;">No hay combos cargados.</div>'}
        <h4 style="font-size:0.86rem; color:#38bdf8; margin:10px 0 6px;">⏰ Descuentos por tiempo activos</h4>${ds || '<div class="pm-sub" style="padding:4px 0;">No hay descuentos por tiempo activos.</div>'}`;
    }
    function openPromoAnimModal() { openPasoModal('promoAnimModal', '📣 Animación para estados', promoAnimListHtml(), 560); }
