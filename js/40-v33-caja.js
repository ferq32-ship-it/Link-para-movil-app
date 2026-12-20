    /* =========================================================
       v33 · STOCK, PRECIOS, COMBOS, DESCUENTOS Y CONTEO (revisión del 20/12)
       1) Semáforo de recargo con cortes que pone el dueño (uno solo para toda la caja).
       2) Combos por porcentaje: el precio del combo sigue a los precios de sus productos, redondeado a $100;
          aviso en Control del día cuando un combo cambió de precio o quedó con recargo en rojo.
       3) Descuento por tiempo: respeta los tildes, guarda el % y el precio en promo sigue al precio.
       4) Cada venta anota cuánto se descontó por combo y por descuento por tiempo (para los informes).
       5) Conteo ciego: diferencias sin ajustar en Control del día.
       6) Pantalla del cliente: al abrirla con una compra empezada ya se ve completa.
       Lo demás de la v33 está en su lugar: 01 (productos por campo y combos en la nube), 12 (Editar, Nuevo,
       Deshacer), 39 (📥 Agregar mercadería), 21 (conteo), 07 y 00b (ventas y anulaciones).
       ========================================================= */

    /* ---------- 1) Semáforo de recargo ---------- */
    const SEM_DEFAULT = { red: 20, green: 35 };
    function semCuts() {
      const c = (typeof secCfg === 'function' ? secCfg() : (config.sec || {})) || {};
      let red = Number(c.semRed), green = Number(c.semGreen);
      if (!(red >= 0)) red = SEM_DEFAULT.red;
      if (!(green > red)) green = Math.max(SEM_DEFAULT.green, red + 1);
      return { red, green };
    }
    // Rojo por debajo de "red", verde desde "green", amarillo en el medio. pct = recargo sobre el costo.
    function semKind(pct) {
      if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return 'none';
      const v = Math.round(Number(pct) * 1e6) / 1e6, c = semCuts();
      return v < c.red ? 'red' : (v >= c.green ? 'green' : 'yellow');
    }
    const SEM_COLOR = { red: '#f87171', yellow: '#fbbf24', green: '#34d399', none: '' };
    function semSave() {
      const red = v32Num(document.getElementById('semRedInput')?.value), green = v32Num(document.getElementById('semGreenInput')?.value);
      if (!(red >= 0 && green > red && green < 1000)) { showToast('Poné dos números: el rojo más chico que el verde (ej: 20 y 35)', true); return; }
      config.sec = { ...secCfg(), semRed: Math.round(red * 10) / 10, semGreen: Math.round(green * 10) / 10 };
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast(`✓ Semáforo: rojo debajo de ${v32Pct(config.sec.semRed)}, verde desde ${v32Pct(config.sec.semGreen)}`);
      try { renderProfitability(); } catch (e) {}
      try { if (typeof renderBizV23 === 'function') renderBizV23(); } catch (e) {}
    }
    function semBoxHtml() {
      const c = semCuts();
      return `<div id="semBox" style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; background:#050505; border:1px solid #27272a; border-radius:10px; padding:8px 10px; margin:8px 0; font-size:0.84rem;">
        <b>Semáforo del recargo</b>
        <span>🔴 debajo de <input class="input-ctrl" id="semRedInput" type="text" inputmode="decimal" value="${String(c.red).replace('.', ',')}" style="width:62px; text-align:center; padding:5px;"/> %</span>
        <span>🟢 desde <input class="input-ctrl" id="semGreenInput" type="text" inputmode="decimal" value="${String(c.green).replace('.', ',')}" style="width:62px; text-align:center; padding:5px;"/> %</span>
        <button class="btn pm-small" type="button" onclick="semSave()">Guardar</button>
        <span class="pm-sub">En el medio queda 🟡. Vale para toda la caja.</span></div>`;
    }
    function semExplainText() {
      const c = semCuts();
      return `Recargo = (precio de venta − costo de compra) ÷ costo de compra. Rojo debajo de ${v32Pct(c.red)}, amarillo hasta ${v32Pct(c.green)}, verde desde ${v32Pct(c.green)} (los cortes se cambian acá arriba). El sugerido usa el recargo de la carpeta, de la marca o el propio del producto. Los productos sin costo cargado quedan pendientes de revisión.`;
    }
    if (typeof renderProfitability === 'function') {
      const _v33Profit = renderProfitability;
      renderProfitability = function () {
        const r = _v33Profit.apply(this, arguments);
        try {
          const body = document.getElementById('profitabilityBody');
          const table = body && body.closest('table');
          const wrap = table && table.parentElement;
          if (wrap) {
            const old = document.getElementById('semBox'); if (old) old.remove();
            wrap.insertAdjacentHTML('beforebegin', semBoxHtml());
            const note = wrap.nextElementSibling;
            if (note && /Recargo =/.test(note.textContent || '')) note.textContent = semExplainText();
          }
        } catch (e) { console.error(e); }
        return r;
      };
    }
    // El porcentaje que se escribe en 💲 Recargo (carpeta o marca), en "Recargo propio %" y en cada renglón de la
    // lista se pinta del color que le toca.
    document.addEventListener('input', e => {
      const t = e.target;
      if (!t || !t.id && !(t.dataset && t.dataset.f === 'pct')) return;
      if (t.id === 'v32MkPct' || t.id === 'v32ProdMarkup' || (t.dataset && t.dataset.f === 'pct')) semPaint(t);
    });
    function semPaint(el) {
      if (!el) return;
      const v = v32Num(el.value);
      const k = Number.isFinite(v) && String(el.value).trim() ? semKind(v) : 'none';
      el.style.color = SEM_COLOR[k] || '';
      el.style.borderColor = SEM_COLOR[k] || '';
      el.title = k === 'none' ? '' : ({ red: 'Recargo bajo (rojo)', yellow: 'Recargo para revisar (amarillo)', green: 'Recargo correcto (verde)' })[k];
    }
    // Al abrir esas ventanas, el número que ya traen también queda pintado.
    new MutationObserver(() => { ['v32MkPct', 'v32ProdMarkup'].forEach(id => { const el = document.getElementById(id); if (el && el.dataset.sem !== el.value) { el.dataset.sem = el.value; semPaint(el); } }); })
      .observe(document.body, { childList: true, subtree: true });

    /* ---------- 2) Combos por porcentaje ---------- */
    // comboNormalNow, comboPriceNow, cartCombos, timedPriceFor y timedPriceNow están en 00-core.js: la caja los usa
    // desde que arranca (antes de que cargue este archivo).
    let comboLastTyped = '';
    document.addEventListener('input', e => {
      const id = e.target && e.target.id;
      if (id === 'comboDiscountPctInput') comboLastTyped = 'pct';
      else if (id === 'comboPriceInput') comboLastTyped = 'price';
    });
    function comboCostNow(cb) {
      let sum = 0;
      for (const it of ((cb && cb.items) || [])) {
        const p = products.find(x => String(x.code) === String(it.code));
        if (!p || !(Number(p.purchaseCost) > 0)) return null;
        sum += Number(p.purchaseCost) * Number(it.qty || 1);
      }
      return sum;
    }
    // Pasa a % los combos viejos y anota cuando un combo cambió de precio (para el aviso al dueño).
    function v33CombosMaintain() {
      if (!Array.isArray(combos) || !combos.length) return false;
      let ch = false;
      combos.forEach(cb => {
        if (!cb || !Array.isArray(cb.items) || !cb.items.length) return;
        const sum = comboNormalNow(cb);
        if (!(sum > 0)) return;
        if (!(Number(cb.pct) > 0)) {
          const fixed = Number(cb.comboPrice || 0);
          if (fixed > 0 && fixed < sum) { cb.pct = (1 - fixed / sum) * 100; ch = true; } else return;
        }
        const now = comboPriceNow(cb), was = Number(cb.comboPrice || 0);
        if (now > 0 && now !== was) {
          // El aviso muestra el precio que el dueño vio por última vez (el de los carteles): si todavía no tocó
          // "✓ Visto", se conserva ese; si el precio vuelve a ese valor, el aviso se va solo.
          const pending = cb.priceAt && cb.priceWas !== undefined && Number(cb.priceAck || 0) < Number(cb.priceAt);
          if (!pending) cb.priceWas = was;
          cb.comboPrice = now; cb.priceAt = Date.now(); delete cb.priceAck;
          if (Number(cb.priceWas) === now) cb.priceAck = cb.priceAt;
          ch = true;
        }
      });
      if (ch) { saveData(KEYS.COMBOS, combos); try { pushToCloud(); } catch (e) {} try { v33RenderDaily(); } catch (e) {} }
      return ch;
    }
    function comboAck(id) {
      const cb = combos.find(c => c && String(c.id) === String(id)); if (!cb) return;
      cb.priceAck = cb.priceAt || Date.now();
      saveData(KEYS.COMBOS, combos); try { pushToCloud(); } catch (e) {}
      v33RenderDaily();
    }

    /* ---------- 3) Descuento por tiempo ---------- */
    // A qué productos va el descuento: los tildados; si no hay tildes, los de la vista (proveedor, carpeta, marca, buscador).
    function timedTargets() {
      let sel = null;
      try { if (typeof pmSel !== 'undefined' && pmSel && pmSel.size) sel = pmSel; } catch (e) {}
      if (sel) {
        const list = products.filter(p => sel.has(p.code));
        return { list, label: `${list.length} ${list.length === 1 ? 'producto tildado' : 'productos tildados'}`, all: false };
      }
      const list = getFilteredProducts();
      const all = list.length > 1 && list.length === products.length;
      return { list, label: all ? `TODO el catálogo (${list.length} productos)` : `${list.length} ${list.length === 1 ? 'producto' : 'productos'} de la vista actual`, all };
    }
    // El precio en promo guardado (lo usan los carteles y la animación) se mantiene al día con el precio.
    function v33TimedMaintain() {
      let ch = false;
      const now = Date.now();
      products.forEach(p => {
        const td = p && p.timedDiscount;
        if (!td || td.step === undefined || Number(td.expiresAt || 0) <= now) return;
        const promo = timedPriceNow(p);
        if (Number(td.promoPrice) !== promo) { p.timedDiscount = { ...td, promoPrice: promo }; p.updatedAt = now; ch = true; }
      });
      if (ch) { saveData(KEYS.PRODUCTS, products); try { pushToCloud(); } catch (e) {} }
      return ch;
    }

    /* ---------- 4) Cuánto se descontó en cada renglón de la venta ---------- */
    // Mismo recorrido que evaluateAppliedCombos (06): el ahorro de cada combo se reparte entre sus productos en
    // proporción a su precio. cd = descuento por combo del renglón ($), td = descuento por tiempo del renglón ($).
    function v33AnnotateDiscounts(list) {
      const rem = {}, cd = {};
      list.forEach(it => { rem[it.code] = (rem[it.code] || 0) + Number(it.qty || 0); });
      cartCombos().forEach(cb => {
        if (!cb.items || cb.items.length === 0) return;
        let maxTimes = Infinity, normal = 0;
        const parts = [];
        cb.items.forEach(req => {
          const avail = rem[req.code] || 0, q = Number(req.qty || 1);
          const times = Math.floor(avail / q);
          if (times < maxTimes) maxTimes = times;
          const ci = list.find(x => x.code === req.code);
          const po = products.find(x => x.code === req.code);
          const unit = ci ? Number(ci.price) : getEffectiveProductPrice(po);
          normal += unit * q; parts.push({ code: req.code, v: unit * q });
        });
        const price = comboPriceNow(cb);
        if (maxTimes > 0 && maxTimes < Infinity && normal > price) {
          cb.items.forEach(req => { rem[req.code] -= maxTimes * Number(req.qty || 1); });
          const saving = (normal - price) * maxTimes;
          parts.forEach(pt => { cd[pt.code] = (cd[pt.code] || 0) + (normal > 0 ? saving * pt.v / normal : 0); });
        }
      });
      list.forEach(it => {
        if (it.redeemPts) return;
        if (cd[it.code]) it.cd = Math.round(cd[it.code] * 100) / 100;
        const p = products.find(x => x.code === it.code);
        if (p && p.timedDiscount && Number(p.timedDiscount.expiresAt || 0) > Date.now() && Number(p.price) > Number(it.price)) {
          it.td = Math.round((Number(p.price) - Number(it.price)) * Number(it.qty || 0) * 100) / 100;
        }
      });
    }
    // Resumen del negocio: cuánto se descontó en el período.
    function v33DiscountsOf(days) {
      let dc = 0, dt = 0;
      const today = new Date();
      for (let i = 0; i < days; i++) {
        const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
        const key = localDateStamp(d);
        let st = dailyStats[key];
        if (i === 0 || !st) { try { const c = computeDayFromSales(key); if (c.stats.n > 0) st = c.stats; } catch (e) {} }
        if (st) { dc += Number(st.dc || 0); dt += Number(st.dt || 0); }
      }
      return { dc, dt };
    }
    if (typeof bizHtml === 'function') {
      const _v33Biz = bizHtml;
      bizHtml = function () {
        let h = _v33Biz.apply(this, arguments);
        try {
          const days = (typeof bizDays !== 'undefined' && Number(bizDays) > 0) ? Math.min(Number(bizDays), 186) : 7;
          const d = v33DiscountsOf(days);
          h += `<div class="ranking-card" id="v33DiscCard" style="margin-top:10px;"><h4>🏷️ Descuentos del período</h4>
            <div style="font-size:0.9rem; line-height:1.6;">Por combos: <b>${formatMoney(d.dc)}</b> · Por descuentos por tiempo: <b>${formatMoney(d.dt)}</b></div>
            <div class="pm-sub">Ya están restados de lo vendido y de lo recaudado por producto. El detalle por producto sale en 📊 Datos del mes.</div></div>`;
        } catch (e) { console.error(e); }
        return h;
      };
    }

    /* ---------- 5) Control del día: combos y diferencias del conteo ---------- */
    function blindSkip(countId, code) {
      if (blindAdjusted(countId, code)) return;
      const a = auditLogs.find(x => x && x.kind === 'CONTEO_CIEGO' && String(x.id) === String(countId));
      const it = a && (Array.isArray(a.items) ? a.items : []).find(x => String(x.code) === String(code));
      if (!it) return;
      recordAuditEvent('CONTEO_AJUSTE', `${it.name}: la diferencia del conteo (${Number(it.diff) > 0 ? '+' : ''}${it.diff}) se dejó sin ajustar`, 0, { countId: String(countId), code: String(code), diff: 0, skip: true });
      try { pushToCloud(); } catch (e) {}
      try { renderSecurityModal(); } catch (e) {}
      v33RenderDaily();
    }
    function v33PendingCountDiffs() {
      const from = Date.now() - 14 * 86400000, out = [];
      auditLogs.forEach(a => {
        if (!a || a.kind !== 'CONTEO_CIEGO' || Date.parse(a.isoDate || '') < from) return;
        (Array.isArray(a.items) ? a.items : []).forEach(x => { if (Number(x.diff) !== 0 && !blindAdjusted(a.id, x.code)) out.push({ a, x }); });
      });
      return out;
    }
    function v33RenderDaily() {
      const body = document.getElementById('dailyBody');
      if (!body) return;
      let host = document.getElementById('dailyV33');
      if (!host) {
        host = document.createElement('div'); host.id = 'dailyV33';
        const ref = document.getElementById('dailyReview');
        if (ref) ref.insertAdjacentElement('afterend', host); else body.appendChild(host);
      }
      let html = '';
      const changed = (combos || []).filter(c => c && c.priceAt && c.priceWas !== undefined && Number(c.priceAck || 0) < Number(c.priceAt));
      if (changed.length) {
        html += `<div class="mob-card" style="border-color:#7c3aed;"><strong style="color:#c4b5fd;">🎁 Combos que cambiaron de precio (${changed.length})</strong>
          <div class="pm-sub" style="margin:4px 0 6px;">Cambió el precio de alguno de sus productos. Actualizá los carteles y los estados que ya publicaste.</div>
          ${changed.map(c => `<div style="display:flex; justify-content:space-between; gap:8px; align-items:center; padding:6px 0; border-top:1px solid #27272a; font-size:0.88rem;"><span><b>${escapeHtml(c.name)}</b>: ${formatMoney(c.priceWas)} → <b style="color:#fbbf24;">${formatMoney(comboPriceNow(c))}</b></span><button class="btn pm-small" type="button" onclick="comboAck('${escAttr(String(c.id))}')">✓ Visto</button></div>`).join('')}</div>`;
      }
      const redCombos = (combos || []).map(c => { const cost = c ? comboCostNow(c) : null; const price = c ? comboPriceNow(c) : 0; return cost > 0 && price > 0 ? { c, cost, price, pct: (price - cost) / cost * 100 } : null; }).filter(x => x && semKind(x.pct) === 'red');
      if (redCombos.length) {
        html += `<div class="mob-card" style="border-color:#b91c1c;"><strong style="color:#fca5a5;">🔴 Combos con recargo bajo (${redCombos.length})</strong>
          ${redCombos.map(x => `<div style="padding:5px 0; border-top:1px solid #27272a; font-size:0.86rem;"><b>${escapeHtml(x.c.name)}</b>: se cobra ${formatMoney(x.price)} y cuesta ${formatMoney(x.cost)} · recargo ${v32Pct(x.pct)}${x.price < x.cost ? ' <b style="color:#fca5a5;">(por debajo del costo)</b>' : ''}</div>`).join('')}
          <div class="pm-sub" style="margin-top:6px;">Se cambia en Productos y Stock → Más herramientas → 🎁 Combos / Packs (borrar y volver a armar con otro descuento).</div></div>`;
      }
      const diffs = v33PendingCountDiffs();
      if (diffs.length) {
        html += `<div class="mob-card" style="border-color:#b45309;"><strong style="color:#fbbf24;">📦 Diferencias del conteo sin resolver (${diffs.length})</strong>
          <div class="pm-sub" style="margin:4px 0 6px;">Primero averiguá por qué falta o sobra. Después ajustá el stock a lo contado o dejalo como está. La diferencia queda siempre en el historial.</div>
          ${diffs.slice(0, 30).map(({ a, x }) => `<div style="padding:6px 0; border-top:1px solid #27272a; font-size:0.86rem;">
            <div><b>${escapeHtml(x.name)}</b> · ${escapeHtml(a.dateStr || '')} ${escapeHtml(String(a.timeStr || '').slice(0, 5))}${a.person ? ' · ' + escapeHtml(a.person) : ''}</div>
            <div>El sistema decía <b>${x.expected}</b>, se contaron <b>${x.counted}</b> <span style="color:${Number(x.diff) < 0 ? '#fca5a5' : '#34d399'};">(${Number(x.diff) > 0 ? 'sobran ' + x.diff : 'faltan ' + Math.abs(x.diff)}${Number(x.diff) < 0 ? ' · ' + formatMoney(Math.abs(x.diff) * Number(x.price || 0)) : ''})</span></div>
            <div style="display:flex; gap:6px; margin-top:4px; flex-wrap:wrap;"><button class="btn btn-amber pm-small" type="button" onclick="blindAdjust('${escAttr(String(a.id))}','${escAttr(String(x.code))}')">Ajustar a lo contado</button><button class="btn pm-small" type="button" onclick="blindSkip('${escAttr(String(a.id))}','${escAttr(String(x.code))}')">Dejar como está</button></div></div>`).join('')}</div>`;
      }
      host.innerHTML = html;
    }
    if (typeof renderDailyTab === 'function') {
      const _v33RenderDaily = renderDailyTab;
      renderDailyTab = function () { const r = _v33RenderDaily.apply(this, arguments); try { v33CombosMaintain(); v33RenderDaily(); } catch (e) { console.error(e); } return r; };
    }

    /* ---------- Mantenimiento: combos y promos al día con los precios ---------- */
    function v33Maintain() {
      if (document.body.classList.contains('customer-mode')) return;   // la pantalla del cliente no calcula nada
      try { v33CombosMaintain(); } catch (e) { console.error(e); }
      try { v33TimedMaintain(); } catch (e) { console.error(e); }
    }
    setInterval(v33Maintain, 30000);
    setTimeout(v33Maintain, 2500);
    // Después de aplicar una lista o un recargo, enseguida (sin esperar los 30 s).
    if (typeof v32ApplyList === 'function') { const _a = v32ApplyList; v32ApplyList = function () { const r = _a.apply(this, arguments); setTimeout(v33Maintain, 50); return r; }; }
    if (typeof saveProduct === 'function') { const _s = saveProduct; saveProduct = function () { const r = _s.apply(this, arguments); setTimeout(v33Maintain, 50); return r; }; }

    /* ---------- 6) Pantalla del cliente: abrirla con una compra empezada ---------- */
    // Antes se veía "pelada" (lista simple) hasta el próximo escaneo: el estado guardado se aplicaba con la
    // pantalla vieja, antes de que cargara la vista nueva. Se vuelve a aplicar una vez con todo cargado.
    try {
      if (new URLSearchParams(window.location.search).get('screen') === 'cliente') {
        setTimeout(() => { try { const st = loadData(KEYS.LIVE_STATE, null); if (st) applyCustomerState(st); } catch (e) { console.error(e); } }, 0);
      }
    } catch (e) {}
