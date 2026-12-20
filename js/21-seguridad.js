    /* =========================================================
       SEGURIDAD (v19, primera parte)
       - Apartado "🔒 Seguridad" para el dueño (Admin y Vista Dueño): todo se mira ahí, sin Telegram.
       - Conteo ciego del día, con productos "sensibles" que salen más seguido.
       - Cancelaciones (con hora exacta y equipo) y cancelaciones graves.
       - Socio sospechoso: el mismo DNI en muchas compras del mismo día.
       - Cierre de caja a ciegas (en 13-reportes) y arqueo sorpresa pedido desde el celular.
       ========================================================= */
    const SEC_DEFAULTS = { blindCount: false, blindCountN: 5, blindClose: true, graveAmount: 20000, dniMax: 4, blindCountSince: '' };
    function secCfg() { return { ...SEC_DEFAULTS, ...(config.sec && typeof config.sec === 'object' ? config.sec : {}) }; }
    function blindCloseOn() { return secCfg().blindClose !== false; }
    const CANCEL_KINDS = { COMPRA_CANCELADA: 'Compra cancelada', QUITAR_PRODUCTO: 'Producto quitado (✕)', RESTA_CANTIDAD: 'Una unidad menos (−)', QUITAR_ULTIMO: 'Quitar último (Supr)', VENTA_EN_ESPERA_DESCARTADA: 'Venta en espera descartada' };
    const SEC_SNOOZE_KEY = 'paso_sec_count_snooze_v1';

    function isCashierDevice() {
      if (document.body.classList.contains('customer-mode')) return false;
      if (document.getElementById('mobileOwnerView')?.style.display === 'flex') return false;
      return true;
    }
    function screenLocked() {
      return Boolean(document.getElementById('entryGateModal')?.classList.contains('open'));
    }
    function auditOfDay(kinds, dayStamp) {
      return auditLogs.filter(a => a && kinds.includes(a.kind) && a.isoDate && localDateStamp(new Date(a.isoDate)) === dayStamp);
    }
    function daysAgoStamp(n) { const d = new Date(); d.setDate(d.getDate() - n); return localDateStamp(d); }
    function secWhen(a) { const d = new Date(a.isoDate); return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' + (a.timeStr || d.toLocaleTimeString('es-AR')); }

    /* ---------- Conteo ciego ---------- */
    function blindCountDoneToday() {
      return auditOfDay(['CONTEO_CIEGO', 'CONTEO_SALTEADO'], localDateStamp(new Date())).length > 0;
    }
    function pickBlindCountProducts(n) {
      // v33: solo productos que hay (stock mayor a 0) y que ya tienen su código de barras.
      const pool = products.filter(p => p && p.code && !p.deleted && !p.noBarcode && Number(p.stock || 0) > 0);
      const chosen = [];
      const bag = pool.map(p => ({ p, w: p.sensitive ? 4 : 1 }));
      while (chosen.length < n && bag.length) {
        const total = bag.reduce((a, x) => a + x.w, 0);
        let r = Math.random() * total, idx = bag.length - 1;
        for (let i = 0; i < bag.length; i++) { r -= bag[i].w; if (r <= 0) { idx = i; break; } }
        chosen.push(bag[idx].p);
        bag.splice(idx, 1);
      }
      return chosen;
    }
    let blindCountList = [];
    let blindTyped = [], blindOpenAt = 0;
    // v33: los productos del conteo se sortean UNA vez por día (abrir y cerrar no cambia la lista).
    function blindDayList() {
      const n = Math.max(1, Math.min(30, Number(secCfg().blindCountN) || 5));
      // La lista se anota como un evento del registro (CONTEO_LISTA): así viaja a los otros equipos sin tocar la
      // configuración compartida (que se sube entera: la caja podría pisar un cambio del dueño).
      const today = localDateStamp(new Date());
      const evs = auditOfDay(['CONTEO_LISTA'], today).filter(a => Array.isArray(a.codes) && a.codes.length);
      const ev = evs.length ? evs.reduce((a, b) => (Number(a.id) <= Number(b.id) ? a : b)) : null;   // si hubo dos, vale la primera
      let list = ev ? ev.codes.map(c => products.find(p => String(p.code) === String(c))).filter(Boolean) : [];
      if (!list.length) {
        list = pickBlindCountProducts(n);
        if (list.length) {
          recordAuditEvent('CONTEO_LISTA', list.length + ' productos sorteados para el conteo de hoy', 0, { codes: list.map(p => String(p.code)) });
          try { pushToCloud(); } catch (e) {}
        }
      }
      return list;
    }
    function openBlindCount() {
      blindCountList = blindDayList();
      blindTyped = []; blindOpenAt = Date.now();
      if (!blindCountList.length) { showToast('No hay productos con stock para contar', true); return; }
      const rows = blindCountList.map((p, i) => `
        <div style="display:flex; gap:10px; align-items:center; padding:8px 0; border-bottom:1px solid #27272a;">
          <div style="flex:1; min-width:0;"><strong>${escapeHtml(p.name)}</strong><div style="font-size:0.74rem; color:#a1a1aa;">Código ${escapeHtml(p.code)}</div></div>
          <input class="input-ctrl" id="bc_${i}" type="number" min="0" inputmode="numeric" placeholder="¿Cuántos hay?" oninput="blindTyped[${i}] = Date.now()" style="width:120px; text-align:center;"/>
        </div>`).join('');
      openPasoModal('blindCountModal', '📦 Conteo del día', `
        <p style="font-size:0.86rem; color:#d4d4d8; margin-bottom:8px;">Contá cuántas unidades hay de cada producto <b>en la góndola y en el depósito</b>, y escribí el número. Si no hay ninguna, poné 0.</p>
        ${rows}
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-green" type="button" style="flex:1;" onclick="saveBlindCount()">✓ Guardar conteo</button>
          <button class="btn" type="button" onclick="closePasoModal('blindCountModal')">Después</button>
        </div>`, 520);
    }
    function saveBlindCount() {
      const items = [];
      for (let i = 0; i < blindCountList.length; i++) {
        const raw = String(document.getElementById('bc_' + i)?.value ?? '').trim();
        if (raw === '' || !(Number(raw) >= 0)) { showToast('Falta el número de ' + blindCountList[i].name, true); document.getElementById('bc_' + i)?.focus(); return; }
        const p = products.find(x => String(x.code) === String(blindCountList[i].code)) || blindCountList[i];
        const counted = Math.floor(Number(raw));
        // v33: se compara contra el stock del momento en que escribió el número: lo que se vendió (o entró)
        // después, mientras seguía contando, no sale como diferencia.
        const since = Number(blindTyped[i] || blindOpenAt || 0);
        const later = since ? stockMovements.reduce((a, m) => a + (m && String(m.code) === String(p.code) && Number(m.createdAt || 0) > since ? Number(m.delta || 0) : 0), 0) : 0;
        const expected = Math.max(0, Number(p.stock || 0) - later);
        const item = { code: String(p.code), name: p.name, expected, counted, diff: counted - expected, price: Number(p.price || 0) };
        if (later) item.moved = later;
        items.push(item);
      }
      const diffs = items.filter(x => x.diff !== 0);
      const lost = diffs.reduce((a, x) => a + Math.abs(x.diff) * x.price, 0);
      recordAuditEvent('CONTEO_CIEGO', items.length + ' productos contados' + (diffs.length ? ' · ' + diffs.length + ' con diferencia' : ' · todo bien'), lost, { items });
      try { pushToCloud(); } catch (e) {}
      closePasoModal('blindCountModal');
      showToast('✓ Conteo guardado. ¡Gracias!');
      renderSecTaskBanner();
    }
    // v33: cada diferencia del conteo se puede corregir desde acá. Se aplica la DIFERENCIA (no el número
    // contado), así lo vendido después del conteo se respeta. La diferencia original queda en el historial.
    function blindAdjusted(countId, code) {
      return auditLogs.find(a => a && a.kind === 'CONTEO_AJUSTE' && String(a.countId) === String(countId) && String(a.code) === String(code)) || null;
    }
    function blindDiffRowHtml(a, x) {
      const adj = blindAdjusted(a.id, x.code);
      const exists = products.some(p => String(p.code) === String(x.code));
      return `<div style="color:#fecaca; font-size:0.8rem; display:flex; gap:8px; align-items:center; flex-wrap:wrap; padding:2px 0;"><span>• ${escapeHtml(x.name)}: el sistema dice ${x.expected}, contó ${x.counted} (${x.diff > 0 ? '+' : ''}${x.diff})${x.moved ? ' <span style="color:#a1a1aa;">· hubo movimientos mientras contaba, ya tenidos en cuenta</span>' : ''}</span>
        ${adj ? `<span style="color:${adj.skip ? '#a1a1aa' : '#34d399'};">${adj.skip ? '· se dejó como estaba' : '✓ stock ajustado'}${adj.person ? ' por ' + escapeHtml(adj.person) : ''}</span>` : (exists ? `<button class="btn pm-small" type="button" onclick="blindAdjust('${escAttr(String(a.id))}','${escAttr(String(x.code))}')">Ajustar a lo contado</button>` : '')}</div>`;
    }
    function blindAdjust(countId, code) {
      const a = auditLogs.find(x => x && x.kind === 'CONTEO_CIEGO' && String(x.id) === String(countId));
      const it = a && (Array.isArray(a.items) ? a.items : []).find(x => String(x.code) === String(code));
      const p = products.find(x => String(x.code) === String(code));
      if (!a || !it || !p) { showToast('Ese conteo o ese producto ya no está', true); return; }
      if (blindAdjusted(countId, code)) { showToast('Esa diferencia ya se ajustó', true); return; }
      const diff = Number(it.diff || 0);
      if (!diff) return;
      // El movimiento lleva un número fijo (sale del conteo y del renglón): si dos equipos ajustan lo mismo, la
      // nube lo aplica una sola vez.
      const idx = Math.max(0, (Array.isArray(a.items) ? a.items : []).indexOf(it));
      const fixedId = Number(a.id) + 1 + idx;
      if (stockMovements.some(m => m && String(m.id) === String(fixedId))) { showToast('Esa diferencia ya se ajustó', true); return; }
      const now = Number(p.stock || 0), after = Math.max(0, now + diff);
      if (!confirm(`${p.name}\n\nEn el conteo: el sistema decía ${it.expected} y se contaron ${it.counted} (${diff > 0 ? '+' : ''}${diff}).\nStock ahora: ${now} → queda en ${after}.\n\n¿Ajustar el stock?`)) return;
      p.stock = after; p.updatedAt = Date.now();
      recordStockMovement(p.code, after - now, 'ajuste por conteo', fixedId);
      recordAuditEvent('CONTEO_AJUSTE', `${p.name}: ${diff > 0 ? '+' : ''}${diff} por el conteo (stock ${now} → ${after})`, Math.abs(diff) * Number(p.price || 0), { countId: String(countId), code: String(code), diff });
      saveData(KEYS.PRODUCTS, products);
      try { pushToCloud(); } catch (e) {}
      try { renderSecurityModal(); } catch (e) {}
      try { if (typeof renderDailyTab === 'function' && document.getElementById('dailyBody')) renderDailyTab(); } catch (e) {}
      showToast(`✓ Stock de ${p.name}: ${now} → ${after}`);
    }
    function snoozeBlindCount() {
      try { localStorage.setItem(SEC_SNOOZE_KEY, String(Date.now() + 30 * 60000)); } catch (e) {}
      renderSecTaskBanner();
    }
    function skipBlindCount() {
      const why = prompt('¿Por qué no se puede hacer el conteo hoy? (queda registrado para el dueño)');
      if (why === null) return;
      recordAuditEvent('CONTEO_SALTEADO', String(why).trim().slice(0, 140) || 'Sin motivo', 0);
      try { pushToCloud(); } catch (e) {}
      renderSecTaskBanner();
    }
    function renderSecTaskBanner() {
      const host = document.getElementById('secTaskBanner');
      if (!host) return;
      let snooze = 0;
      try { snooze = Number(localStorage.getItem(SEC_SNOOZE_KEY) || 0); } catch (e) {}
      const show = secCfg().blindCount && isCashierDevice() && !blindCountDoneToday() && Date.now() > snooze;
      if (!show) { host.style.display = 'none'; host.innerHTML = ''; return; }
      host.style.display = 'block';
      host.innerHTML = `
        <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap; background:rgba(56,189,248,0.1); border:1px solid rgba(56,189,248,0.55); border-radius:12px; padding:9px 12px; margin-bottom:8px;">
          <span style="font-size:1.2rem;">📦</span>
          <div style="flex:1; min-width:180px; font-weight:700; color:#fff;">Conteo del día: contá ${Number(secCfg().blindCountN) || 5} productos (unos minutos).</div>
          <button class="btn btn-amber" type="button" onclick="openBlindCount()">Contar ahora</button>
          <button class="btn" type="button" onclick="snoozeBlindCount()">Más tarde</button>
          <button class="btn" type="button" style="font-size:0.78rem;" onclick="skipBlindCount()">No puedo hoy</button>
        </div>`;
    }

    /* ---------- Arqueo sorpresa ---------- */
    function requestSurpriseCount() {
      if (!confirm('¿Pedirle a la caja que cuente el efectivo ahora? Le va a aparecer un aviso en la pantalla.')) return;
      const reqId = 'arq' + Date.now();
      recordAuditEvent('ARQUEO_PEDIDO', 'El dueño pidió contar el efectivo', 0, { reqId });
      try { pushToCloudNow(); } catch (e) { try { pushToCloud(); } catch (e2) {} }
      showToast('✓ Pedido enviado. El resultado aparece en Seguridad cuando lo cuenten.');
      try { if (document.getElementById('securityModal')) renderSecurityModal(); } catch (e) {}
    }
    function pendingSurpriseCount() {
      const since = Date.now() - 6 * 3600000;
      const done = new Set(auditLogs.filter(a => a && a.kind === 'ARQUEO_HECHO').map(a => a.reqId));
      return auditLogs.find(a => a && a.kind === 'ARQUEO_PEDIDO' && a.reqId && !done.has(a.reqId) && new Date(a.isoDate).getTime() > since) || null;
    }
    let surpriseShownFor = '', surpriseSnoozeUntil = 0;
    function checkSurpriseCount() {
      if (!isCashierDevice() || screenLocked()) return;
      const req = pendingSurpriseCount();
      if (!req) { if (document.getElementById('surpriseCountModal')) closePasoModal('surpriseCountModal'); return; }
      if (document.getElementById('surpriseCountModal')?.classList.contains('open')) return;
      if (surpriseShownFor === req.reqId && Date.now() < surpriseSnoozeUntil) return;
      surpriseShownFor = req.reqId;
      openPasoModal('surpriseCountModal', '💰 Arqueo pedido por el dueño', `
        <p style="font-size:0.92rem; color:#fff; margin-bottom:10px;">El dueño pidió contar el efectivo del cajón <b>ahora</b>. Contá todo (billetes y monedas) y escribí el total.</p>
        <input class="input-ctrl" id="surpriseCountInput" type="number" min="0" inputmode="numeric" placeholder="Total contado $" style="font-size:1.2rem; text-align:center;"/>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-green" type="button" style="flex:1;" onclick="saveSurpriseCount('${escAttr(req.reqId)}')">Enviar</button>
          <button class="btn" type="button" onclick="surpriseSnoozeUntil=Date.now()+3*60000; closePasoModal('surpriseCountModal')">Estoy cobrando (en 3 min)</button>
        </div>`, 440);
      surpriseSnoozeUntil = Date.now() + 3 * 60000;
      setTimeout(() => document.getElementById('surpriseCountInput')?.focus(), 80);
    }
    function saveSurpriseCount(reqId) {
      const raw = String(document.getElementById('surpriseCountInput')?.value || '').trim();
      if (raw === '' || !(Number(raw) >= 0)) { showToast('Escribí el total que contaste', true); return; }
      const counted = Math.round(Number(raw));
      const expected = computeOpenShift().expected;
      recordAuditEvent('ARQUEO_HECHO', 'Arqueo sorpresa', counted, { reqId, expected, counted, diff: counted - expected });
      try { pushToCloudNow(); } catch (e) { try { pushToCloud(); } catch (e2) {} }
      closePasoModal('surpriseCountModal');
      showToast('✓ Enviado. ¡Gracias!');
    }

    /* ---------- Socio sospechoso ---------- */
    function suspiciousDnis(days) {
      const max = Math.max(2, Number(secCfg().dniMax) || 4);
      const from = Date.now() - days * 86400000;
      const groups = {};
      sales.forEach(s => {
        if (!s || s.entryType || !s.customerDni || s.voidOf || s.voidedBy || !s.isoDate) return;
        const t = new Date(s.isoDate).getTime();
        if (t < from) return;
        const key = localDateStamp(new Date(s.isoDate)) + '|' + s.customerDni;
        const g = groups[key] || (groups[key] = { day: localDateStamp(new Date(s.isoDate)), dni: String(s.customerDni), name: s.customerName || '', n: 0, total: 0, first: t, last: t, devices: new Set() });
        g.n++; g.total += Number(s.total || 0); g.first = Math.min(g.first, t); g.last = Math.max(g.last, t);
        if (s.device) g.devices.add(s.device);
      });
      return Object.values(groups).filter(g => g.n >= max).sort((a, b) => b.last - a.last);
    }

    /* ---------- Apartado Seguridad ---------- */
    function secSection(title, body) {
      return `<div style="border-top:1px solid #27272a; padding-top:12px; margin-top:12px;"><h4 style="margin:0 0 8px; color:#fbbf24;">${title}</h4>${body}</div>`;
    }
    function secMoney(n) { return formatMoney(Math.round(Number(n || 0))); }
    function secDiffHtml(d) {
      const n = Number(d || 0);
      if (n === 0) return '<span style="color:#34d399;">exacto</span>';
      return n > 0 ? `<span style="color:#fbbf24;">sobran ${secMoney(n)}</span>` : `<span style="color:#fca5a5;">faltan ${secMoney(-n)}</span>`;
    }
    function securityHtml() {
      const c = secCfg();
      const box = 'background:#050505; border:1px solid #27272a; border-radius:10px; padding:8px 10px; margin-bottom:6px; font-size:0.84rem;';
      let html = `
        <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(200px,1fr)); gap:8px; font-size:0.84rem;">
          <label style="display:flex; gap:6px; align-items:center;"><input type="checkbox" id="secBlindCount" ${c.blindCount ? 'checked' : ''}/> Conteo ciego todos los días</label>
          <label style="display:flex; gap:6px; align-items:center;">Productos por conteo <input class="input-ctrl" id="secBlindCountN" type="number" min="1" max="30" value="${Number(c.blindCountN) || 5}" style="width:70px; padding:4px 6px;"/></label>
          <label style="display:flex; gap:6px; align-items:center;"><input type="checkbox" id="secBlindClose" ${c.blindClose !== false ? 'checked' : ''}/> Cierre de caja a ciegas</label>
          <label style="display:flex; gap:6px; align-items:center;">Cancelación grave desde $ <input class="input-ctrl" id="secGrave" type="number" min="0" value="${Number(c.graveAmount) || 0}" style="width:100px; padding:4px 6px;"/></label>
          <label style="display:flex; gap:6px; align-items:center;">Mismo DNI: avisar desde <input class="input-ctrl" id="secDniMax" type="number" min="2" value="${Number(c.dniMax) || 4}" style="width:60px; padding:4px 6px;"/> compras por día</label>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
          <button class="btn btn-amber" type="button" onclick="saveSecuritySettings()">Guardar ajustes</button>
          <button class="btn btn-green" type="button" onclick="requestSurpriseCount()">💰 Pedir arqueo sorpresa ahora</button>
        </div>`;

      // Arqueos
      const done = auditLogs.filter(a => a && a.kind === 'ARQUEO_HECHO');
      const reqs = auditLogs.filter(a => a && a.kind === 'ARQUEO_PEDIDO').slice(0, 15);
      html += secSection('💰 Arqueos sorpresa', reqs.length ? reqs.map(r => {
        const d = done.find(x => x.reqId === r.reqId);
        return `<div style="${box}">Pedido ${escapeHtml(secWhen(r))} → ${d ? `contado ${escapeHtml(secWhen(d))} en ${escapeHtml(d.device || '—')}: esperado ${secMoney(d.expected)}, contado ${secMoney(d.counted)} · ${secDiffHtml(d.diff)}` : '<span style="color:#a1a1aa;">esperando que lo cuenten…</span>'}</div>`;
      }).join('') : '<span style="color:#71717a; font-size:0.84rem;">Todavía no pediste ningún arqueo.</span>');

      // Cierres de turno con diferencia (últimos 30 días)
      const from30 = Date.now() - 30 * 86400000;
      const closes = sales.filter(s => s && s.entryType === 'SHIFT_CLOSE' && Number(s.diff || 0) !== 0 && new Date(s.isoDate).getTime() > from30).slice(0, 20);
      html += secSection('🧾 Cierres de turno con diferencia (30 días)', closes.length ? closes.map(s => `<div style="${box}">${escapeHtml(secWhen(s))} · ${escapeHtml(s.closedBy || '')} · esperado ${secMoney(s.systemCash)}, contado ${secMoney(s.countedCash)} · ${secDiffHtml(s.diff)}${s.note ? '<div style="color:#a1a1aa; font-size:0.78rem;">' + escapeHtml(s.note) + '</div>' : ''}</div>`).join('') : '<span style="color:#71717a; font-size:0.84rem;">Todos los cierres dieron justo.</span>');

      // Conteo ciego
      const counts = auditLogs.filter(a => a && (a.kind === 'CONTEO_CIEGO' || a.kind === 'CONTEO_SALTEADO')).slice(0, 20);
      let missing = [];
      if (c.blindCount && c.blindCountSince) {
        for (let i = 1; i <= 14; i++) {
          const day = daysAgoStamp(i);
          if (day < c.blindCountSince) break;
          if (!auditOfDay(['CONTEO_CIEGO', 'CONTEO_SALTEADO'], day).length) missing.push(day);
        }
      }
      const sens = products.filter(p => p && p.sensitive);
      let countBody = missing.length ? `<div style="${box} border-color:rgba(239,68,68,0.6); color:#fecaca;">Días sin conteo: ${missing.map(d => d.split('-').reverse().slice(0, 2).join('/')).join(', ')}</div>` : '';
      countBody += counts.length ? counts.map(a => {
        if (a.kind === 'CONTEO_SALTEADO') return `<div style="${box} color:#fbbf24;">${escapeHtml(secWhen(a))} · ${escapeHtml(a.device || '')} · no se hizo: ${escapeHtml(a.detail || '')}</div>`;
        const items = Array.isArray(a.items) ? a.items : [];
        const diffs = items.filter(x => Number(x.diff) !== 0);
        return `<div style="${box}">${escapeHtml(secWhen(a))} · ${escapeHtml(a.device || '')} · ${items.length} productos · ${diffs.length ? '<span style="color:#fca5a5;">' + diffs.length + ' con diferencia</span>' : '<span style="color:#34d399;">todo bien</span>'}
          ${diffs.map(x => blindDiffRowHtml(a, x)).join('')}</div>`;
      }).join('') : '<span style="color:#71717a; font-size:0.84rem;">Todavía no hay conteos.</span>';
      countBody += `<div style="margin-top:8px; font-size:0.82rem;"><b>Productos sensibles</b> (salen más seguido en el conteo): ${sens.length ? sens.map(p => `<span style="display:inline-block; background:#27272a; border-radius:8px; padding:2px 8px; margin:2px;">${escapeHtml(p.name)} <a href="#" onclick="toggleSensitive('${escAttr(p.code)}'); return false;" style="color:#fca5a5;">✕</a></span>`).join('') : '<span style="color:#71717a;">ninguno</span>'}</div>
        <input class="input-ctrl" id="secSensSearch" placeholder="Buscar producto para marcar como sensible (ej. fernet)" oninput="renderSensSearch()" style="margin-top:6px; padding:6px 8px;"/>
        <div id="secSensResults"></div>`;
      html += secSection('📦 Conteo ciego', countBody);

      // Cancelaciones
      const cancels = auditLogs.filter(a => a && CANCEL_KINDS[a.kind] && new Date(a.isoDate).getTime() > from30);
      const grave = cancels.filter(a => Number(a.amount || 0) >= (Number(c.graveAmount) || Infinity) && Number(c.graveAmount) > 0);
      const row = a => `<div style="${box}"><b>${escapeHtml(secWhen(a))}</b> · ${escapeHtml(a.device || '—')} · ${escapeHtml(CANCEL_KINDS[a.kind])} · <b>${secMoney(a.amount)}</b><div style="color:#a1a1aa; font-size:0.78rem; overflow-wrap:anywhere;">${escapeHtml(a.detail || '')}</div></div>`;
      let cBody = `<div style="font-weight:700; color:#fca5a5; margin-bottom:4px;">🚨 Cancelaciones graves (desde ${secMoney(c.graveAmount)})</div>` + (grave.length ? grave.slice(0, 30).map(row).join('') : '<div style="color:#71717a; font-size:0.84rem; margin-bottom:6px;">Ninguna.</div>');
      const byDay = {};
      cancels.forEach(a => { const d = localDateStamp(new Date(a.isoDate)); (byDay[d] = byDay[d] || []).push(a); });
      const days = Object.keys(byDay).sort().reverse();
      cBody += days.length ? days.map(d => {
        const list = byDay[d];
        const sum = list.reduce((x, a) => x + Number(a.amount || 0), 0);
        return `<details style="margin-top:6px;"><summary style="cursor:pointer; font-size:0.84rem;">${d.split('-').reverse().join('/')} · ${list.length} ${list.length === 1 ? 'movimiento' : 'movimientos'} · ${secMoney(sum)}</summary>${list.map(row).join('')}</details>`;
      }).join('') : '<div style="color:#71717a; font-size:0.84rem;">No hubo cancelaciones en los últimos 30 días.</div>';
      html += secSection('🧾 Cancelaciones (30 días)', cBody);

      // DNI sospechoso
      const sus = suspiciousDnis(30);
      html += secSection(`👤 Mismo DNI en ${Number(c.dniMax) || 4} o más compras del mismo día (30 días)`, sus.length ? sus.slice(0, 30).map(g => `<div style="${box}">${g.day.split('-').reverse().join('/')} · <b>${escapeHtml(g.name)}</b> (DNI ${escapeHtml(g.dni)}) · ${g.n} compras · ${secMoney(g.total)} · de ${new Date(g.first).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })} a ${new Date(g.last).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}${g.devices.size ? ' · ' + escapeHtml([...g.devices].join(', ')) : ''}</div>`).join('') : '<span style="color:#71717a; font-size:0.84rem;">Nada raro.</span>');
      return html;
    }
    function renderSecurityModal() {
      if (document.getElementById('securityModal')) setPasoModalBody('securityModal', securityHtml());
    }
    function openSecurityModal() {
      if (document.getElementById('securityModal')) { renderSecurityModal(); document.getElementById('securityModal').classList.add('open'); return; }
      openPasoModal('securityModal', '🔒 Seguridad', securityHtml(), 760);
    }
    function saveSecuritySettings() {
      const prev = secCfg();
      const num = (id, def) => { const v = Number(document.getElementById(id)?.value); return Number.isFinite(v) && v >= 0 ? Math.round(v) : def; };
      const blindCount = !!document.getElementById('secBlindCount')?.checked;
      config.sec = {
        ...prev,
        blindCount,
        blindCountN: Math.max(1, Math.min(30, num('secBlindCountN', 5))),
        blindClose: !!document.getElementById('secBlindClose')?.checked,
        graveAmount: num('secGrave', 20000),
        dniMax: Math.max(2, num('secDniMax', 4)),
        blindCountSince: blindCount ? (prev.blindCount && prev.blindCountSince ? prev.blindCountSince : localDateStamp(new Date())) : ''
      };
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      showToast('✓ Ajustes de seguridad guardados');
      renderSecurityModal();
      renderSecTaskBanner();
    }
    function renderSensSearch() {
      const q = stripAccents(String(document.getElementById('secSensSearch')?.value || '').trim().toLowerCase());
      const box = document.getElementById('secSensResults');
      if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      const found = products.filter(p => p && !p.deleted && (stripAccents(String(p.name || '').toLowerCase()).includes(q) || String(p.code).includes(q))).slice(0, 8);
      box.innerHTML = found.map(p => `<div style="display:flex; justify-content:space-between; gap:8px; padding:4px 0; font-size:0.82rem;"><span>${escapeHtml(p.name)}</span><button class="btn" type="button" style="padding:2px 9px; font-size:0.76rem;" onclick="toggleSensitive('${escAttr(p.code)}')">${p.sensitive ? 'Quitar' : '+ Sensible'}</button></div>`).join('') || '<div style="color:#71717a; font-size:0.8rem;">No encontré ese producto.</div>';
    }
    function toggleSensitive(code) {
      const p = products.find(x => String(x.code) === String(code));
      if (!p) return;
      p.sensitive = !p.sensitive;
      saveData(KEYS.PRODUCTS, products);
      try { pushToCloud(); } catch (e) {}
      const q = document.getElementById('secSensSearch')?.value || '';
      renderSecurityModal();
      const inp = document.getElementById('secSensSearch');
      if (inp) { inp.value = q; renderSensSearch(); }
    }

    setInterval(() => { try { renderSecTaskBanner(); checkSurpriseCount(); } catch (e) {} }, 20000);
    setTimeout(() => { try { renderSecTaskBanner(); } catch (e) {} }, 2000);
