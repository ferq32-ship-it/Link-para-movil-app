    /* =========================================================
       v29 · CAJA (tanda del 13/12)
       1) Montos con punto de miles al escribir + aviso "¿Te dio $200.000?"
       2) Aviso de versión nueva (se actualiza sola si la caja está libre)
       3) Lector: si escribe en la pantalla del cliente, igual llega a la caja
       4) Reinicio de datos: también borra ventas en espera y lo de "Pidieron y no hay"
       5) 🚫 No suman puntos (productos y carpetas) desde Clientes y Puntos
       6) Fotos de los premios del mes para la página del Club Paso
       7) 🙋 Pidieron y no hay (botón de la cajera + lista en Admin)
       8) Tendencia de la semana (reposición y "Lo que sube y lo que baja")
       9) 📊 Datos del mes (planilla .xlsx para descargar)
       10) Carpetas parejas: sugerencias al crear y unificar parecidas
       11) Copia completa una vez por mes en la carpeta de la PC
       ========================================================= */
    const PASO_BUILD = 'paso-pos-v33';
    const V29_CUSTOMER = /[?&]screen=cliente/.test(location.search);

    function v29Norm(s) {
      return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
    }
    function v29Esc(s) { return (typeof escapeHtml === 'function') ? escapeHtml(s) : String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
    function v29Attr(s) { return (typeof escAttr === 'function') ? escAttr(s) : v29Esc(s); }
    function v29Money(n) { return (typeof formatMoney === 'function') ? formatMoney(n) : '$ ' + Math.round(Number(n || 0)).toLocaleString('es-AR'); }

    /* ---------- 1) Montos con punto de miles ---------- */
    // El casillero muestra "20.000" pero el programa sigue leyendo "20000" (como antes).
    const V29_MONEY_IDS = ['cashReceivedInput', 'mixCashInput', 'mixQrInput', 'prodPrice', 'shiftFloatInput', 'shiftNextFloatInput',
      'shiftCountedCash', 'qnbPrice', 'comboPriceInput', 'cashOutAmountInput', 'chanceStepPesosInput', 'chanceHintMaxInput',
      'birthdayMinSpendInput', 'bdayGiftCapInput', 'paperTotalInput', 'surpriseCountInput', 'bizCostInput', 'ccCost', 'secGrave', 'ldPrice'];
    const V29_MONEY_CLASSES = ['rcv-pay', 'ord-pay'];
    const V29_NATIVE_VALUE = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    function v29GroupDigits(d) { return String(d).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
    // Texto que se ve → número que lee el programa ("1.234,5" → "1234.5").
    function v29MoneyRaw(shown) {
      const t = String(shown == null ? '' : shown).trim();
      const neg = t.startsWith('-') ? '-' : '';   // como antes: se puede escribir un número negativo
      const s = t.replace(/\./g, '').replace(/[^\d,]/g, '');
      if (!s) return '';
      const i = s.indexOf(',');
      if (i < 0) return neg + s.replace(/^0+(?=\d)/, '');
      const ent = s.slice(0, i).replace(/^0+(?=\d)/, '') || '0', dec = s.slice(i + 1).replace(/,/g, '').slice(0, 2);
      return neg + (dec ? ent + '.' + dec : ent);
    }
    // Número que escribe el programa → texto que se ve ("1234.5" → "1.234,5").
    function v29MoneyShow(raw) {
      const s = String(raw == null ? '' : raw).trim();
      if (!s) return '';
      const n = Number(s);
      if (!isFinite(n)) return '';
      const neg = n < 0, a = Math.abs(n);
      const ent = Math.floor(a + 1e-9), dec = Math.round((a - ent) * 100);
      return (neg ? '-' : '') + v29GroupDigits(String(ent)) + (dec ? ',' + String(dec).padStart(2, '0').replace(/0$/, '') : '');
    }
    // Mientras se escribe: solo números y una coma; se agrupan de a tres.
    function v29MoneyTyped(shown) {
      const neg = String(shown || '').trim().startsWith('-') ? '-' : '';
      const s = String(shown || '').replace(/\./g, '').replace(/[^\d,]/g, '');
      const i = s.indexOf(',');
      let ent = i < 0 ? s : s.slice(0, i);
      ent = ent.replace(/^0+(?=\d)/, '');
      const dec = i < 0 ? null : s.slice(i + 1).replace(/,/g, '').slice(0, 2);
      return neg + v29GroupDigits(ent) + (dec === null ? '' : ',' + dec);
    }
    function v29IsMoneyInput(el) {
      if (!el || el.tagName !== 'INPUT') return false;
      if (V29_MONEY_IDS.includes(el.id)) return true;
      return V29_MONEY_CLASSES.some(c => el.classList.contains(c)) || el.dataset.money === '1';
    }
    function v29EnhanceMoney(el) {
      if (!el || el.__v29Money || !v29IsMoneyInput(el)) return;
      el.__v29Money = true;
      const raw0 = V29_NATIVE_VALUE.get.call(el);
      try { el.type = 'text'; } catch (e) {}
      el.setAttribute('inputmode', 'numeric');
      el.setAttribute('autocomplete', 'off');
      Object.defineProperty(el, 'value', {
        configurable: true,
        get() { return v29MoneyRaw(V29_NATIVE_VALUE.get.call(this)); },
        set(v) { V29_NATIVE_VALUE.set.call(this, v29MoneyShow(v)); }
      });
      V29_NATIVE_VALUE.set.call(el, v29MoneyShow(raw0));
      // Se reformatea apenas se escribe, antes que cualquier otro aviso del casillero.
      el.addEventListener('input', () => {
        const shown = V29_NATIVE_VALUE.get.call(el);
        const next = v29MoneyTyped(shown);
        if (next === shown) return;
        const pos = el.selectionStart == null ? shown.length : el.selectionStart;
        const sig = shown.slice(0, pos).replace(/[^\d,-]/g, '').length;
        V29_NATIVE_VALUE.set.call(el, next);
        let p = 0, seen = 0;
        while (p < next.length && seen < sig) { if (/[\d,-]/.test(next[p])) seen++; p++; }
        try { el.setSelectionRange(p, p); } catch (e) {}
      }, true);
    }
    function v29EnhanceMoneyIn(root) {
      try {
        V29_MONEY_IDS.forEach(id => { const el = (root && root.querySelector) ? root.querySelector('#' + id) : document.getElementById(id); if (el) v29EnhanceMoney(el); });
        (root || document).querySelectorAll('input.rcv-pay, input.ord-pay, input[data-money="1"]').forEach(v29EnhanceMoney);
      } catch (e) {}
    }
    if (!V29_CUSTOMER) {
      v29EnhanceMoneyIn(document);
      document.addEventListener('focusin', e => { if (v29IsMoneyInput(e.target)) v29EnhanceMoney(e.target); }, true);
      // Ventanas que se arman al momento (ventas en papel, recepción, costos…): se preparan al abrir.
      if (typeof openPasoModal === 'function') {
        const _baseOpenPasoModal29 = openPasoModal;
        openPasoModal = function (id) {
          const r = _baseOpenPasoModal29.apply(this, arguments);
          try { v29EnhanceMoneyIn(document.getElementById(id)); } catch (e) {}
          return r;
        };
      }
      if (typeof setPasoModalBody === 'function') {
        const _baseSetPasoModalBody29 = setPasoModalBody;
        setPasoModalBody = function (id) {
          const r = _baseSetPasoModalBody29.apply(this, arguments);
          try { v29EnhanceMoneyIn(document.getElementById(id)); } catch (e) {}
          return r;
        };
      }
      ['renderPaperList', 'paperRender', 'renderPaperSales'].forEach(fn => {
        if (typeof window[fn] === 'function') {
          const base = window[fn];
          window[fn] = function () { const r = base.apply(this, arguments); try { v29EnhanceMoneyIn(document); } catch (e) {} return r; };
        }
      });
    }

    /* ---------- 1b) "¿Te dio $200.000?" (un cero de más) ---------- */
    let v29BigCashOk = false;
    function v29BigCashCheck(method) {
      if (method !== 'Efectivo' || v29BigCashOk) return false;
      const modal = document.getElementById('cashModal');
      if (!modal || !modal.classList.contains('open')) return false;
      const raw = document.getElementById('cashReceivedInput')?.value;
      if (raw === '' || raw == null) return false;
      const paid = Number(raw || 0), total = getCartTotal();
      return paid > 50000 && total > 0 && paid > total * 10;
    }
    function v29AskBigCash() {
      const paid = Number(document.getElementById('cashReceivedInput')?.value || 0);
      openPasoModal('bigCashModal', '⚠️ Revisá el monto', `
        <p style="font-size:1.15rem; margin-bottom:6px;">¿Te dio <b style="color:#fbbf24;">${v29Money(paid)}</b>?</p>
        <p class="pm-sub" style="margin-bottom:14px;">La compra es de ${v29Money(getCartTotal())}. Fijate que no sobre un cero.</p>
        <div style="display:flex; gap:8px;">
          <button class="btn btn-lg" type="button" id="bigCashFix" style="flex:1;" onclick="v29BigCashFix()">No, corregir</button>
          <button class="btn btn-green btn-lg" type="button" style="flex:1;" onclick="v29BigCashYes()">Sí, me dio ${v29Money(paid)}</button>
        </div>`, 420);
      setTimeout(() => document.getElementById('bigCashFix')?.focus(), 40);
    }
    function v29BigCashFix() {
      closePasoModal('bigCashModal');
      const inp = document.getElementById('cashReceivedInput');
      if (inp) { inp.focus(); try { inp.select(); } catch (e) {} }
    }
    function v29BigCashYes() {
      closePasoModal('bigCashModal');
      v29BigCashOk = true;
      try { return finalizeSale('Efectivo'); } finally { setTimeout(() => { v29BigCashOk = false; }, 0); }
    }
    if (!V29_CUSTOMER && typeof finalizeSale === 'function') {
      const _baseFinalize29 = finalizeSale;
      finalizeSale = function (method) {
        if (v29BigCashCheck(method)) { v29AskBigCash(); return Promise.resolve(); }
        return _baseFinalize29.apply(this, arguments);
      };
    }

    /* ---------- 2) Versión nueva ---------- */
    let v29NewBuild = '', v29LastInput = Date.now();
    if (!V29_CUSTOMER) {
      ['keydown', 'pointerdown', 'input'].forEach(ev => document.addEventListener(ev, () => { v29LastInput = Date.now(); }, true));
    }
    function v29CajaLibre() {
      try {
        if (Array.isArray(cart) && cart.length) return false;
        if (typeof saleFinalizing !== 'undefined' && saleFinalizing) return false;
        if (document.querySelector('.modal-backdrop.open')) return false;
        const a = document.activeElement;
        if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && a.id !== 'barcodeInput' && V29_NATIVE_VALUE.get.call(a)) return false;
      } catch (e) { return false; }
      return Date.now() - v29LastInput > 60000;
    }
    function v29ShowUpdateBar() {
      if (document.getElementById('v29UpdBar')) return;
      const bar = document.createElement('div');
      bar.id = 'v29UpdBar';
      bar.innerHTML = '🔄 Hay una versión nueva de la caja <button class="btn btn-green" type="button" onclick="location.reload()">Actualizar</button>';
      document.body.appendChild(bar);
    }
    async function v29CheckVersion() {
      if (V29_CUSTOMER || window.__pasoBench || !navigator.onLine) return;
      try {
        const r = await fetch('./sw.js?v=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) return;
        const m = (await r.text()).match(/const CACHE\s*=\s*'([^']+)'/);
        if (!m || !/^paso-pos-v\d+/.test(m[1]) || m[1] === PASO_BUILD) return;
        v29NewBuild = m[1];
        if (v29CajaLibre()) { location.reload(); return; }
        v29ShowUpdateBar();
      } catch (e) {}
    }
    if (!V29_CUSTOMER) {
      setInterval(() => {
        if (v29NewBuild) { if (v29CajaLibre()) location.reload(); }
        else v29CheckVersion();
      }, 5 * 60000);
      setTimeout(v29CheckVersion, 45000);
      document.addEventListener('visibilitychange', () => { if (!document.hidden && !v29NewBuild) v29CheckVersion(); });
    }

    /* ---------- 3) Lector que escribe en la pantalla del cliente ---------- */
    if (V29_CUSTOMER) {
      // La pantalla del cliente no calcula nada: solo le pasa a la caja lo que escribió el lector.
      let buf = '', last = 0;
      document.addEventListener('keydown', e => {
        const now = Date.now();
        if (e.key && e.key.length === 1) {
          if (now - last > 250) buf = '';
          buf += e.key; last = now;
        } else if (e.key === 'Enter') {
          if (buf.length >= 3 && now - last < 250 && window.opener) {
            try { window.opener.postMessage({ type: 'PASO_SCAN', code: buf }, location.origin); } catch (err) {}
          }
          buf = '';
        }
      }, true);
      // Después de ponerse en pantalla completa, le devuelve el foco a la caja (si el navegador lo deja).
      document.addEventListener('fullscreenchange', () => {
        if (!document.fullscreenElement || !window.opener) return;
        setTimeout(() => { try { window.opener.focus(); } catch (e) {} }, 400);
      });
    } else {
      let v29RelayHintAt = 0;
      window.addEventListener('message', ev => {
        const d = ev.data;
        if (!d || d.type !== 'PASO_SCAN' || ev.origin !== location.origin) return;
        const code = String(d.code || '').trim().slice(0, 64);
        const inp = document.getElementById('barcodeInput');
        if (!code || !inp) return;
        if (document.querySelector('.modal-backdrop.open')) { showToast('El lector escribió en la pantalla del cliente. Cerrá la ventana abierta y escaneá de nuevo.', true); return; }
        inp.value = code;
        inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        if (Date.now() - v29RelayHintAt > 5 * 60000) { v29RelayHintAt = Date.now(); showToast('Tip: tocá una vez la caja para que el lector escriba directo acá'); }
        try { window.focus(); } catch (e) {}
      });
    }

    /* ---------- 4) Reinicio de datos: lo que faltaba ---------- */
    const ASKED_KEY = 'paso_pos_asked_v1', ASKED_UNSENT_KEY = 'paso_pos_asked_unsent_v1';
    function v29ResetExtras(cloud) {
      try { if (Array.isArray(heldSales)) { heldSales.length = 0; saveData(HELD_KEY, heldSales); if (typeof updateHoldButtons === 'function') updateHoldButtons(); } } catch (e) {}
      try { localStorage.removeItem('paso_pos_cart_wip_v1'); } catch (e) {}
      try { removeData('paso_pos_cart_wip_v1'); } catch (e) {}
      askedList = []; askedUnsent = {};
      try { saveData(ASKED_KEY, []); saveData(ASKED_UNSENT_KEY, {}); } catch (e) {}
      try { config.askedMerge = { v: Date.now(), m: {}, solo: [] }; saveData(KEYS.CONFIG, config); } catch (e) {}
      if (cloud) { try { const u = fbRawUrl('/club_premios'); if (u) fetchT(u, { method: 'DELETE' }); } catch (e) {} }
    }

    /* ---------- 5) 🚫 No suman puntos ---------- */
    function noPtsCfg() {
      const n = config.noPts && typeof config.noPts === 'object' ? config.noPts : {};
      const arr = x => Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.values(x) : []);
      return { v: Number(n.v || 0), c: arr(n.c).map(String), f: arr(n.f).map(String) };
    }
    function noPtsSave(n) {
      config.noPts = { v: Date.now(), c: Array.from(new Set(n.c)), f: Array.from(new Set(n.f)) };
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
    }
    function noPtsFolderKey(sup, cat) { return cat ? 'C|' + sup + '|' + cat : 'S|' + sup; }
    function isNoPtsProduct(p) {
      if (!p) return false;
      const n = noPtsCfg();
      if (!n.c.length && !n.f.length) return false;
      if (n.c.includes(String(p.code))) return true;
      const sup = p.supplier || '', cat = p.category || '';
      return n.f.includes(noPtsFolderKey(sup, '')) || n.f.includes(noPtsFolderKey(sup, cat));
    }
    // Parte de la compra que sí suma puntos (los descuentos se reparten en proporción).
    function pointsEligibleRatio() {
      const n = noPtsCfg();
      if ((!n.c.length && !n.f.length) || !Array.isArray(cart) || !cart.length) return 1;
      const byCode = new Map(products.map(p => [String(p.code), p]));
      let all = 0, ok = 0;
      cart.forEach(it => {
        const v = Number(it.price || 0) * Number(it.qty || 0);
        all += v;
        if (!isNoPtsProduct(byCode.get(String(it.code)))) ok += v;
      });
      return all > 0 ? Math.max(0, Math.min(1, ok / all)) : 1;
    }
    if (typeof calculateEarnedPoints === 'function') {
      const _baseEarned29 = calculateEarnedPoints;
      calculateEarnedPoints = function (totalPesos) {
        return _baseEarned29(Number(totalPesos || 0) * pointsEligibleRatio());
      };
    }
    function renderNoPtsV29() {
      const rewardsSec = document.getElementById('cvRewards');
      if (!rewardsSec) return;
      let sec = document.getElementById('cvNoPts');
      if (!sec) {
        sec = document.createElement('section');
        sec.className = 'cv-sec'; sec.id = 'cvNoPts';
        rewardsSec.insertAdjacentElement('afterend', sec);
      }
      const n = noPtsCfg();
      const byCode = new Map(products.map(p => [String(p.code), p]));
      const chips = [
        ...n.f.map(k => { const [t, sup, cat] = k.split('|'); return { k, kind: 'f', label: t === 'S' ? '📁 ' + sup + ' (todo)' : '📁 ' + sup + ' › ' + cat }; }),
        ...n.c.map(c => ({ k: c, kind: 'c', label: '🏷️ ' + ((byCode.get(c) || {}).name || c) }))
      ];
      const tree = folders.map(f => {
        const supOn = n.f.includes(noPtsFolderKey(f.name, ''));
        return `<details class="v29-np-sup"><summary><label onclick="event.stopPropagation()"><input type="checkbox" ${supOn ? 'checked' : ''} onchange="noPtsToggleFolder('${v29Attr(f.name)}','',this.checked)"/> ${v29Esc(f.name)} <span class="pm-sub">(todo el proveedor)</span></label></summary>
          ${(f.subfolders || []).map(s => `<label class="v29-np-sub"><input type="checkbox" ${supOn || n.f.includes(noPtsFolderKey(f.name, s)) ? 'checked' : ''} ${supOn ? 'disabled' : ''} onchange="noPtsToggleFolder('${v29Attr(f.name)}','${v29Attr(s)}',this.checked)"/> ${v29Esc(s)}</label>`).join('')}
        </details>`;
      }).join('');
      sec.innerHTML = `<h4 class="cv-h">🚫 No suman puntos</h4>
        <div class="pm-sub" style="margin-bottom:8px;">Para lo que deja muy poca ganancia (cigarrillos, recargas…). Se cobran normal, pero no suman puntos. Las chances del sorteo se siguen contando por el total de la compra.</div>
        <div class="v29-chips">${chips.length ? chips.map(x => `<span class="v29-chip">${v29Esc(x.label)} <button type="button" aria-label="Quitar" onclick="noPtsRemove('${x.kind}','${v29Attr(x.k)}')">✕</button></span>`).join('') : '<span class="pm-sub">Todavía todo suma puntos.</span>'}</div>
        <input class="input-ctrl" id="noPtsSearch" placeholder="🔍 Agregar un producto (nombre o código)" autocomplete="off" oninput="noPtsSearch()" style="margin:8px 0 4px;"/>
        <div id="noPtsResults"></div>
        <details style="margin-top:6px;"><summary style="cursor:pointer; color:#a1a1aa; font-size:0.86rem;">Elegir carpetas (proveedor o subcarpeta)</summary>${tree || '<div class="pm-sub">No hay carpetas.</div>'}</details>`;
    }
    function noPtsSearch() {
      const q = v29Norm(document.getElementById('noPtsSearch')?.value || '');
      const box = document.getElementById('noPtsResults');
      if (!box) return;
      if (q.length < 2) { box.innerHTML = ''; return; }
      const n = noPtsCfg();
      const found = products.filter(p => p && !p.deleted && (v29Norm(p.name).includes(q) || String(p.code).includes(q))).slice(0, 8);
      box.innerHTML = found.map(p => `<div class="cv-rw" style="cursor:pointer;" onclick="noPtsAddProduct('${v29Attr(p.code)}')"><span>${v29Esc(p.name)}</span><span class="pm-sub">${isNoPtsProduct(p) || n.c.includes(String(p.code)) ? 'ya no suma' : '+ agregar'}</span></div>`).join('') || '<div class="pm-sub">No encontré ese producto.</div>';
    }
    function noPtsAddProduct(code) {
      const n = noPtsCfg();
      if (!n.c.includes(String(code))) n.c.push(String(code));
      noPtsSave(n); renderNoPtsV29();
      showToast('✓ Ese producto ya no suma puntos');
    }
    function noPtsToggleFolder(sup, cat, on) {
      const n = noPtsCfg(), k = noPtsFolderKey(sup, cat);
      n.f = n.f.filter(x => x !== k);
      if (on) n.f.push(k);
      noPtsSave(n); renderNoPtsV29();
    }
    function noPtsRemove(kind, k) {
      const n = noPtsCfg();
      if (kind === 'c') n.c = n.c.filter(x => x !== k); else n.f = n.f.filter(x => x !== k);
      noPtsSave(n); renderNoPtsV29();
    }
    if (typeof renderRewardsV23 === 'function') {
      const _baseRenderRewards29 = renderRewardsV23;
      renderRewardsV23 = function () {
        const r = _baseRenderRewards29.apply(this, arguments);
        try { renderNoPtsV29(); } catch (e) { console.error(e); }
        return r;
      };
    }

    /* ---------- Configuración que viaja entre equipos (nube) ---------- */
    if (typeof buildSharedConfig === 'function') {
      const _baseShared29 = buildSharedConfig;
      buildSharedConfig = function () {
        const o = _baseShared29.apply(this, arguments);
        const n = noPtsCfg();
        o.noPts = { v: n.v, c: n.c, f: n.f };
        const a = askedCfg();
        o.askedMerge = { v: a.v, m: a.m, solo: a.solo };
        return o;
      };
    }
    if (typeof applyShared === 'function') {
      const _baseApplyShared29 = applyShared;
      applyShared = function (rec, ctx) {
        let skip = true;
        try { skip = isDirty('shared', buildSharedConfig()) && snapOf('shared').cfg !== undefined; } catch (e) {}
        const r = _baseApplyShared29.apply(this, arguments);
        if (skip) return r;
        // Lo nuevo de v29 se aplica después y se actualiza la "huella" con la misma cuenta que usa la sincronización.
        try {
          const s = stripMeta(rec);
          const arr = x => Array.isArray(x) ? x : (x && typeof x === 'object' ? Object.values(x) : []);
          let changed = false;
          if (s.noPts && typeof s.noPts === 'object' && s.noPts.v !== undefined) { config.noPts = { v: Number(s.noPts.v || 0), c: arr(s.noPts.c).map(String), f: arr(s.noPts.f).map(String) }; changed = true; }
          if (s.askedMerge && typeof s.askedMerge === 'object' && s.askedMerge.v !== undefined) {
            const m = {};
            Object.entries(s.askedMerge.m || {}).forEach(([k, v]) => { m[askedKeyFromCloud(k)] = askedKeyFromCloud(v); });
            config.askedMerge = { v: Number(s.askedMerge.v || 0), m, solo: arr(s.askedMerge.solo).map(askedKeyFromCloud) };
            changed = true;
          }
          if (changed) {
            saveData(KEYS.CONFIG, config);
            if (snapOf('shared').cfg !== 'repush') snapOf('shared').cfg = hashStr(stableStr(cloudClone(buildSharedConfig())));
          }
        } catch (e) {}
        return r;
      };
    }

    /* ---------- 6) Fotos de los premios del mes ---------- */
    // Van a un lugar de la nube que la página del club puede leer (solo los premios, nada de socios).
    const PRIZE_SLOTS = [['p1', 'prize1Input', '1.º del sorteo'], ['p2', 'prize2Input', '2.º del sorteo'], ['p3', 'prize3Input', '3.º del sorteo'], ['fid', 'prizeFidInput', '1.º del ranking']];
    let v29PrizeDoc = null, v29PrizeDocAt = 0;
    async function v29LoadPrizeDoc(force) {
      if (!cloudOn()) return null;
      if (!force && v29PrizeDoc && Date.now() - v29PrizeDocAt < 60000) return v29PrizeDoc;
      try {
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const u = fbRawUrl('/club_premios');
        const r = await fetchT(u, { cache: 'no-store' });
        v29PrizeDoc = r.ok ? (await r.json()) : null;
        v29PrizeDocAt = Date.now();
      } catch (e) {}
      return v29PrizeDoc;
    }
    function v29PrizePeriod() { return clubEffYm(clubCurYm()); }
    function v29PrizeTexts() {
      const p = prizePlan(clubCurYm());
      return { p1: p.p1 || '', p2: p.p2 || '', p3: p.p3 || '', fid: p.fid || '' };
    }
    async function v29WritePrizeDoc(patchImgs) {
      if (!cloudOn()) return false;
      try {
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const ym = v29PrizePeriod();
        const cur = await v29LoadPrizeDoc(true);
        const same = cur && cur.ym === ym;
        const t = v29PrizeTexts();
        const doc = { ym, label: clubMonthLabel(clubCurYm()), at: Date.now() };
        PRIZE_SLOTS.forEach(([k]) => {
          const img = patchImgs && Object.prototype.hasOwnProperty.call(patchImgs, k) ? patchImgs[k] : (same && cur[k] && cur[k].img) || '';
          doc[k] = { t: String(t[k] || '').slice(0, 120), img: img || '' };
        });
        const r = await fetchT(fbRawUrl('/club_premios'), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(doc) });
        if (r.ok) { v29PrizeDoc = doc; v29PrizeDocAt = Date.now(); }
        return r.ok;
      } catch (e) { return false; }
    }
    function v29ResizeImage(file, maxSide) {
      return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
          const s = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let q = 0.78, out = c.toDataURL('image/jpeg', q);
          while (out.length > 260000 && q > 0.4) { q -= 0.1; out = c.toDataURL('image/jpeg', q); }
          URL.revokeObjectURL(img.src);
          resolve(out);
        };
        img.onerror = () => reject(new Error('imagen'));
        img.src = URL.createObjectURL(file);
      });
    }
    function v29PickPrizePhoto(slot) {
      if (!cloudOn()) { showToast('Las fotos de los premios necesitan la nube conectada', true); return; }
      const t = v29PrizeTexts();
      if (!t[slot]) { showToast('Primero escribí y guardá el nombre de ese premio', true); return; }
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        showToast('Subiendo la foto…');
        try {
          const data = await v29ResizeImage(f, 900);
          const ok = await v29WritePrizeDoc({ [slot]: data });
          showToast(ok ? '✓ Foto guardada: ya se ve en la página del club' : 'No se pudo subir la foto. Revisá la conexión.', !ok);
        } catch (e) { showToast('No se pudo leer esa imagen', true); }
        v29RenderPrizePhotoBtns();
      };
      inp.click();
    }
    async function v29RemovePrizePhoto(slot) {
      const ok = await v29WritePrizeDoc({ [slot]: '' });
      showToast(ok ? '✓ Foto quitada' : 'No se pudo quitar la foto', !ok);
      v29RenderPrizePhotoBtns();
    }
    async function v29RenderPrizePhotoBtns() {
      if (V29_CUSTOMER) return;
      PRIZE_SLOTS.forEach(([k, id]) => {
        const inp = document.getElementById(id);
        if (!inp || document.getElementById('v29ph_' + k)) return;
        const span = document.createElement('span');
        span.id = 'v29ph_' + k; span.className = 'v29-ph';
        inp.insertAdjacentElement('afterend', span);
      });
      const doc = cloudOn() ? await v29LoadPrizeDoc(false) : null;
      const same = doc && doc.ym === v29PrizePeriod();
      PRIZE_SLOTS.forEach(([k, , label]) => {
        const el = document.getElementById('v29ph_' + k);
        if (!el) return;
        const img = same && doc[k] && doc[k].img;
        el.innerHTML = img
          ? `<img src="${img}" alt="Foto del premio ${v29Attr(label)}"/><button class="btn" type="button" title="Cambiar foto" onclick="v29PickPrizePhoto('${k}')">📷</button><button class="btn btn-red" type="button" title="Quitar foto" onclick="v29RemovePrizePhoto('${k}')">✕</button>`
          : `<button class="btn" type="button" title="Foto para la página del club" onclick="v29PickPrizePhoto('${k}')">📷 Foto</button>`;
      });
    }
    if (typeof savePrizePlan === 'function') {
      const _baseSavePrize29 = savePrizePlan;
      savePrizePlan = function () {
        const r = _baseSavePrize29.apply(this, arguments);
        if (cloudOn()) { v29WritePrizeDoc(null).then(() => v29RenderPrizePhotoBtns()); }
        return r;
      };
    }
    if (typeof fillPrizePlanInputs === 'function') {
      const _baseFillPrize29 = fillPrizePlanInputs;
      fillPrizePlanInputs = function () {
        const r = _baseFillPrize29.apply(this, arguments);
        try { v29RenderPrizePhotoBtns(); } catch (e) {}
        return r;
      };
    }

    /* ---------- 7) 🙋 Pidieron y no hay ---------- */
    let askedList = loadData(ASKED_KEY, []);
    if (!Array.isArray(askedList)) askedList = [];
    let askedUnsent = loadData(ASKED_UNSENT_KEY, {});
    if (!askedUnsent || typeof askedUnsent !== 'object') askedUnsent = {};
    let askedPulledAt = 0;
    function askedCfg() {
      const a = config.askedMerge && typeof config.askedMerge === 'object' ? config.askedMerge : {};
      return { v: Number(a.v || 0), m: (a.m && typeof a.m === 'object') ? { ...a.m } : {}, solo: Array.isArray(a.solo) ? a.solo.slice() : Object.values(a.solo || {}) };
    }
    // Las claves son solo letras, números y espacios (Firebase las acepta tal cual).
    function askedKeyFromCloud(k) { return String(k || ''); }
    function askedSaveCfg(a) {
      const m = {};
      Object.entries(a.m).forEach(([k, v]) => { if (k && v && k !== v) m[k] = v; });
      config.askedMerge = { v: Date.now(), m, solo: Array.from(new Set(a.solo)) };
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
    }
    const ASKED_STOP = new Set(['de', 'del', 'la', 'el', 'los', 'las', 'x', 'y', 'con', 'un', 'una', 'unos', 'por', 'para', 'sin', 'en', 'al', 'o', 'a', 'que']);
    // "Fernet Branca 1 litro" → ['branca', 'fernet', '1l']
    function askedTokens(text) {
      let s = v29Norm(text);
      // Las medidas quedan en una sola palabra sin puntos ("1,5 litros" → "1p5l"), para comparar y para la nube.
      s = s.replace(/(\d+(?:[.,]\d+)?)\s*(?:litros?|lts?|l)\b/g, (m, n) => n.replace(/[.,]/, 'p') + 'l')
        .replace(/(\d+(?:[.,]\d+)?)\s*(?:ml|cc|cm3)\b/g, (m, n) => n.replace(/[.,]/, 'p') + 'ml')
        .replace(/(\d+(?:[.,]\d+)?)\s*(?:kilos?|kgs?|kg)\b/g, (m, n) => n.replace(/[.,]/, 'p') + 'kg')
        .replace(/(\d+(?:[.,]\d+)?)\s*(?:gramos?|grs?|g)\b/g, (m, n) => n.replace(/[.,]/, 'p') + 'g')
        .replace(/\b1000ml\b/g, '1l');
      return s.replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && !ASKED_STOP.has(w))
        .map(w => (w.length > 3 && /s$/.test(w) && !/\d/.test(w)) ? w.slice(0, -1) : w);
    }
    function askedIsSize(w) { return /^\d+(p\d+)?(l|ml|kg|g)?$/.test(w); }
    function askedCore(tokens) { return tokens.filter(w => !askedIsSize(w)); }
    function askedKey(text) { return askedTokens(text).slice().sort().join(' '); }
    function askedLev1(a, b) {
      if (a === b) return true;
      if (a.length < 5 || b.length < 5 || Math.abs(a.length - b.length) > 1) return false;
      let i = 0, j = 0, d = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++d > 1) return false;
        if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
      }
      return d + (a.length - i) + (b.length - j) <= 1;
    }
    function askedSubset(small, big) { return small.length > 0 && small.every(w => big.some(x => askedLev1(w, x))); }
    // Agrupa lo anotado: mismo producto escrito distinto queda en un solo renglón.
    function askedGroups(list) {
      const cfg = askedCfg();
      const solo = new Set(cfg.solo);
      const byKey = new Map();
      (list || askedList).forEach(e => {
        if (!e || !e.t) return;
        const k = askedKey(e.t);
        if (!k) return;
        if (!byKey.has(k)) byKey.set(k, { key: k, core: askedCore(k.split(' ')), entries: [] });
        byKey.get(k).entries.push(e);
      });
      const keys = Array.from(byKey.keys());
      const parent = new Map(keys.map(k => [k, k]));
      const find = k => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
      const join = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
      for (let i = 0; i < keys.length; i++) {
        for (let j = i + 1; j < keys.length; j++) {
          const a = byKey.get(keys[i]), b = byKey.get(keys[j]);
          if (solo.has(a.key) || solo.has(b.key)) continue;
          if (askedSubset(a.core, b.core) || askedSubset(b.core, a.core)) join(a.key, b.key);
        }
      }
      Object.entries(cfg.m).forEach(([a, b]) => { if (byKey.has(a) && byKey.has(b)) join(a, b); });
      const groups = new Map();
      keys.forEach(k => {
        const r = find(k);
        if (!groups.has(r)) groups.set(r, { keys: [], entries: [] });
        const g = groups.get(r);
        g.keys.push(k); g.entries.push(...byKey.get(k).entries);
      });
      const since30 = Date.now() - 30 * 86400000;
      return Array.from(groups.values()).map(g => {
        // Nombre del renglón: lo más completo que se escribió.
        const best = g.keys.map(k => byKey.get(k)).sort((x, y) => (y.core.length - x.core.length) || (y.key.length - x.key.length) || (y.entries.length - x.entries.length))[0];
        const label = String(best.entries[best.entries.length - 1].t).trim();
        const matched = g.entries.filter(e => e.m);
        const product = askedMatchProduct(label);
        let status;
        if (matched.length) status = matched.some(e => Number(e.s || 0) <= 0) ? 'nostock' : 'have';
        else status = product ? 'nowhave' : 'no';
        return {
          id: g.keys.slice().sort()[0], keys: g.keys, label: label.charAt(0).toUpperCase() + label.slice(1),
          n: g.entries.length, n30: g.entries.filter(e => Number(e.ts || 0) >= since30).length,
          last: Math.max(...g.entries.map(e => Number(e.ts || 0))), status, product
        };
      }).sort((a, b) => (b.n - a.n) || (b.last - a.last));
    }
    let askedProdIdx = null, askedProdIdxAt = 0;
    function askedMatchProduct(text) {
      const core = askedCore(askedTokens(text));
      if (!core.length) return null;
      if (!askedProdIdx || Date.now() - askedProdIdxAt > 60000) {
        askedProdIdx = products.filter(p => p && !p.deleted && p.name).map(p => ({ p, t: askedCore(askedTokens(p.name)) }));
        askedProdIdxAt = Date.now();
      }
      let best = null;
      askedProdIdx.forEach(x => {
        if (!askedSubset(core, x.t)) return;
        if (!best || x.t.length < best.t.length) best = x;
      });
      return best ? best.p : null;
    }
    function askedRecord(text) {
      const t = String(text || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (t.length < 2) return null;
      const p = askedMatchProduct(t);
      const e = { id: String(Date.now()) + String(Math.floor(Math.random() * 900 + 100)), t, ts: Date.now() };
      if (p) { e.m = String(p.code); e.s = Number(p.stock || 0); }
      askedList.push(e);
      if (askedList.length > 4000) askedList.splice(0, askedList.length - 4000);
      saveData(ASKED_KEY, askedList);
      askedUnsent[e.id] = 1; saveData(ASKED_UNSENT_KEY, askedUnsent);
      askedFlush();
      return e;
    }
    let askedFlushing = false;
    async function askedFlush() {
      if (askedFlushing || !cloudOn() || !Object.keys(askedUnsent).length) return;
      askedFlushing = true;
      try {
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        const byId = new Map(askedList.map(e => [String(e.id), e]));
        const patch = {};
        Object.keys(askedUnsent).slice(0, 200).forEach(id => { const e = byId.get(id); if (e) patch[id] = e; else delete askedUnsent[id]; });
        if (Object.keys(patch).length) {
          const r = await fbJson('PATCH', '/asked', patch);
          if (r.ok) { Object.keys(patch).forEach(id => delete askedUnsent[id]); }
        }
        saveData(ASKED_UNSENT_KEY, askedUnsent);
      } catch (e) {} finally { askedFlushing = false; }
    }
    async function askedPull(force) {
      if (!cloudOn() || (!force && Date.now() - askedPulledAt < 60000)) return false;
      askedPulledAt = Date.now();
      try {
        if (typeof fbAuthConfigured === 'function' && fbAuthConfigured()) await fbEnsureToken();
        await askedFlush();
        const r = await fbJson('GET', '/asked');
        if (!r.ok) return false;
        const remote = r.json && typeof r.json === 'object' ? Object.values(r.json) : [];
        const have = new Set(askedList.map(e => String(e.id)));
        let added = 0;
        remote.forEach(e => { if (e && e.id && e.t && !have.has(String(e.id))) { askedList.push(e); have.add(String(e.id)); added++; } });
        if (added) { askedList.sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0)); saveData(ASKED_KEY, askedList); }
        return added > 0;
      } catch (e) { return false; }
    }
    if (!V29_CUSTOMER) setInterval(() => { try { askedFlush(); } catch (e) {} }, 60000);

    // Ventana de la cajera: escribe o toca algo que ya se anotó antes.
    function openAskedModal() {
      openPasoModal('askedModal', '🙋 Pidieron y no hay', `
        <p class="pm-sub" style="margin-bottom:8px;">¿Qué pidió el cliente que no tenemos? Si ya aparece abajo, tocalo.</p>
        <input class="input-ctrl" id="askedInput" placeholder="Ej: Fernet Branca 1 litro" autocomplete="off" maxlength="60"
          oninput="askedSuggest()" onkeydown="if(event.key==='Enter'){event.preventDefault(); askedSave();}" style="font-size:1.1rem; margin-bottom:8px;"/>
        <div id="askedSugs" class="v29-sugs"></div>
        <button class="btn btn-green btn-lg" type="button" style="width:100%; margin-top:8px;" onclick="askedSave()">Anotar</button>`, 440);
      askedSuggest();
      setTimeout(() => document.getElementById('askedInput')?.focus(), 50);
    }
    function askedSuggest() {
      const box = document.getElementById('askedSugs');
      if (!box) return;
      const q = askedCore(askedTokens(document.getElementById('askedInput')?.value || ''));
      let gs = askedGroups();
      if (q.length) gs = gs.filter(g => q.every(w => askedTokens(g.label).some(x => x.startsWith(w) || askedLev1(w, x))));
      box.innerHTML = gs.slice(0, 6).map(g => `<button type="button" class="btn v29-sug" onclick="askedSave('${v29Attr(g.label)}')">${v29Esc(g.label)} <span class="pm-sub">· ${g.n} ${g.n === 1 ? 'vez' : 'veces'}</span></button>`).join('');
    }
    function askedSave(text) {
      const t = text != null ? text : (document.getElementById('askedInput')?.value || '');
      const e = askedRecord(t);
      if (!e) { showToast('Escribí qué pidió el cliente', true); return; }
      closePasoModal('askedModal');
      const g = askedGroups().find(x => x.keys.includes(askedKey(e.t)));
      showToast('✓ Anotado: ' + (g ? g.label + ' (' + g.n + (g.n === 1 ? ' vez)' : ' veces)') : e.t));
      try { focusScanner(); } catch (err) {}
    }
    function askedInsertButton() {
      if (V29_CUSTOMER || document.getElementById('btnAsked')) return;
      const anchor = document.getElementById('btnHeldSales');
      if (!anchor) return;
      const b = document.createElement('button');
      b.className = 'btn'; b.id = 'btnAsked'; b.type = 'button';
      b.title = 'Anotar algo que pidió un cliente y no tenemos';
      b.textContent = '🙋 Pidieron y no hay';
      b.onclick = () => openAskedModal();
      anchor.insertAdjacentElement('beforebegin', b);
    }
    askedInsertButton();

    // Lista para el dueño (Admin → Resumen del negocio y celular → Ventas).
    let askedSel = new Set(), askedShowAll = false;
    const ASKED_STATUS = {
      no: ['🔴', 'No lo traemos'],
      nostock: ['🟡', 'Lo tenemos, estaba sin stock'],
      have: ['🟢', 'Lo tenemos (¿no lo encontró?)'],
      nowhave: ['🟢', 'Ya lo traemos']
    };
    function askedCardHtml() {
      const gs = askedGroups();
      const shown = askedShowAll ? gs : gs.slice(0, 10);
      const rows = shown.map(g => {
        const st = ASKED_STATUS[g.status] || ASKED_STATUS.no;
        const extra = (g.status === 'nowhave' || g.status === 'have' || g.status === 'nostock') && g.product ? ' · ' + v29Esc(g.product.name) : '';
        return `<div class="bz-top v29-ask">
          <label class="v29-ask-l"><input type="checkbox" ${askedSel.has(g.id) ? 'checked' : ''} onchange="askedToggleSel('${v29Attr(g.id)}', this.checked)"/>
            <div><b>${v29Esc(g.label)}</b><div class="pm-sub">${st[0]} ${st[1]}${extra}${g.n30 !== g.n ? ' · ' + g.n30 + ' en 30 días' : ''}</div></div></label>
          <span class="v29-ask-n">${g.n} ${g.n === 1 ? 'vez' : 'veces'}</span>
          ${g.keys.length > 1 ? `<button class="btn" type="button" title="Separar lo que se juntó solo" onclick="askedSplit('${v29Attr(g.id)}')">✂️</button>` : ''}
        </div>`;
      }).join('');
      return `<div class="bz-card" id="v29AskedCard"><div class="bz-h">🙋 Pidieron y no hay</div>
        ${gs.length ? `<div class="pm-sub" style="margin-bottom:6px;">Lo que anotó la cajera, sumado. Lo escrito parecido se junta solo; marcá dos o más y tocá "Juntar" si quedaron separados.</div>${rows}
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;">
            <button class="btn btn-white" type="button" ${askedSel.size >= 2 ? '' : 'disabled'} onclick="askedJoinSel()">🔗 Juntar marcados</button>
            ${gs.length > 10 ? `<button class="btn" type="button" onclick="askedShowAll=!askedShowAll; v29RerenderCards()">${askedShowAll ? 'Ver solo los 10 primeros' : 'Ver todos (' + gs.length + ')'}</button>` : ''}
          </div>` : '<div class="pm-sub">Todavía no anotaron nada. La cajera lo hace con el botón "🙋 Pidieron y no hay" de la caja.</div>'}
      </div>`;
    }
    function askedToggleSel(id, on) { if (on) askedSel.add(id); else askedSel.delete(id); v29RerenderCards(); }
    function askedJoinSel() {
      const gs = askedGroups().filter(g => askedSel.has(g.id));
      if (gs.length < 2) return;
      const a = askedCfg();
      const target = gs[0].keys[0];
      const solo = new Set(a.solo);
      gs.forEach(g => g.keys.forEach(k => { if (k !== target) a.m[k] = target; }));
      a.solo = Array.from(solo);
      askedSaveCfg(a);
      askedSel.clear();
      v29RerenderCards();
      showToast('✓ Juntados en un solo renglón');
    }
    function askedSplit(id) {
      const g = askedGroups().find(x => x.id === id);
      if (!g) return;
      const a = askedCfg();
      g.keys.forEach(k => { delete a.m[k]; Object.keys(a.m).forEach(x => { if (a.m[x] === k) delete a.m[x]; }); });
      a.solo = Array.from(new Set([...a.solo, ...g.keys]));
      askedSaveCfg(a);
      v29RerenderCards();
      showToast('✓ Separados');
    }

    /* ---------- 8) Tendencia de la semana ---------- */
    // Semana = los últimos 7 días completos (sin hoy) contra los 7 anteriores. Solo si vendió 5 o más en alguna.
    function weekUnits(code, offset) {
      let q = 0;
      for (let i = 1 + offset; i <= 7 + offset; i++) {
        const st = dailyStats[daysAgoStamp(i)];
        const v = st && st.i && st.i[code];
        if (v) q += Number(v[0] || 0);
      }
      return q;
    }
    function restockTrend(code) {
      if (typeof dailyStats === 'undefined') return null;
      const now = weekUnits(String(code), 0), before = weekUnits(String(code), 7);
      if (Math.max(now, before) < 5) return null;
      let pct;
      if (before <= 0) pct = 100; else pct = Math.round((now - before) / before * 100);
      if (pct === 0) return { now, before, pct: 0, factor: 1, why: '' };
      const adj = Math.max(-30, Math.min(30, pct));
      const why = (adj > 0 ? '+' : '−') + Math.abs(adj) + '% ' + (adj > 0 ? 'porque viene subiendo' : 'porque viene bajando');
      return { now, before, pct, factor: 1 + adj / 100, why };
    }
    function trendChipHtml(t) {
      if (!t || !t.pct) return '';
      const up = t.pct > 0;
      return ` · <span class="v29-trend ${up ? 'up' : 'down'}" title="Esta semana ${t.now}, la anterior ${t.before}">${up ? '▲ +' : '▼ −'}${Math.abs(t.pct)}%</span>${t.why ? ' <span class="pm-sub">(pedido ' + v29Esc(t.why) + ')</span>' : ''}`;
    }
    function trendCardHtml() {
      const codes = new Set();
      for (let i = 1; i <= 14; i++) { const st = dailyStats[daysAgoStamp(i)]; if (st && st.i) Object.keys(st.i).forEach(c => { if (!String(c).startsWith('CANJE:')) codes.add(c); }); }
      const byCode = new Map(products.map(p => [String(p.code), p]));
      const rows = [];
      codes.forEach(c => {
        const t = restockTrend(c);
        if (!t || !t.pct) return;
        const p = byCode.get(String(c));
        rows.push({ name: (p && p.name) || (typeof dailyNames !== 'undefined' && dailyNames[c]) || c, ...t });
      });
      const up = rows.filter(r => r.pct > 0).sort((a, b) => (b.pct - a.pct) || (b.now - a.now)).slice(0, 5);
      const down = rows.filter(r => r.pct < 0).sort((a, b) => (a.pct - b.pct) || (b.before - a.before)).slice(0, 5);
      const line = r => `<div class="bz-top"><span>${v29Esc(r.name)}</span><span class="v29-trend ${r.pct > 0 ? 'up' : 'down'}">${r.pct > 0 ? '▲ +' : '▼ −'}${Math.abs(r.pct)}% <span class="pm-sub">(${r.before} → ${r.now})</span></span></div>`;
      return `<div class="bz-card" id="v29TrendCard"><div class="bz-h">📈 Lo que sube y lo que baja</div>
        <div class="pm-sub" style="margin-bottom:6px;">Unidades de los últimos 7 días contra los 7 anteriores (solo productos con 5 o más).</div>
        ${up.length || down.length ? `${up.length ? '<div class="pm-sub" style="margin-top:4px;"><b>Suben</b></div>' + up.map(line).join('') : ''}${down.length ? '<div class="pm-sub" style="margin-top:8px;"><b>Bajan</b></div>' + down.map(line).join('') : ''}` : '<div class="pm-sub">Todavía no hay dos semanas de ventas para comparar.</div>'}
      </div>`;
    }

    /* ---------- 9) 📊 Datos del mes (planilla .xlsx) ---------- */
    let v29DataYm = '';
    function v29MonthsList() {
      const out = [], d = new Date();
      for (let i = 0; i < 12; i++) { const x = new Date(d.getFullYear(), d.getMonth() - i, 1); out.push(x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0')); }
      return out;
    }
    const V29_MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    function v29MonthName(ym) { const [y, m] = ym.split('-').map(Number); return V29_MONTHS[m - 1] + ' ' + y; }
    function dataCardHtml() {
      const ms = v29MonthsList();
      if (!v29DataYm) v29DataYm = ms[0];
      return `<div class="bz-card" id="v29DataCard"><div class="bz-h">📊 Datos del mes</div>
        <div class="pm-sub" style="margin-bottom:8px;">Planilla para descargar (se abre con Excel o Google Sheets): ventas por producto, por categoría (todos los proveedores juntos), por proveedor, por día y hora, lo que se compra junto y lo que pidieron y no hay. Sin datos de los socios.</div>
        <div style="display:flex; gap:6px; flex-wrap:wrap;">
          <select class="input-ctrl" id="v29DataMonth" style="flex:1; min-width:150px;" onchange="v29DataYm=this.value">${ms.map(m => `<option value="${m}" ${m === v29DataYm ? 'selected' : ''}>${v29MonthName(m)}</option>`).join('')}</select>
          <button class="btn btn-green" type="button" onclick="downloadMonthData()">⬇️ Descargar planilla</button>
        </div>
        <button class="btn" type="button" style="width:100%; margin-top:8px;" onclick="openFolderTidy()">🧹 Revisar carpetas parecidas</button>
      </div>`;
    }
    // Ventas del mes: las que están en el equipo más las archivadas (sin repetir).
    async function v29SalesOfMonth(ym) {
      let arch = [];
      try { arch = await salesArchiveAll(); } catch (e) { arch = []; }
      const seen = new Set(), out = [];
      sales.concat(arch).forEach(s => {
        if (!s || s.entryType || !s.isoDate || seen.has(String(s.id))) return;
        if (localYM(s.isoDate) !== ym) return;
        seen.add(String(s.id)); out.push(s);
      });
      return out;
    }
    function v29Category(p) { return String((p && p.category) || 'General').trim() || 'General'; }
    // Para sumar categorías de distintos proveedores: "Gaseosa", "gaseosas " y "Gaseosas" son la misma.
    function v29CatKey(c) { return askedTokens(c).join(' ') || v29Norm(c); }
    function buildMonthData(list, ym) {
      const byCode = new Map(products.map(p => [String(p.code), p]));
      const voided = new Set(list.filter(s => s.voidOf).map(s => String(s.voidOf)));
      const prod = new Map(), cats = new Map(), sups = new Map(), supCat = new Map(), pairs = new Map();
      const grid = Array.from({ length: 24 }, () => new Array(7).fill(0)), gridTk = Array.from({ length: 24 }, () => new Array(7).fill(0));
      let tot = 0, tk = 0, cash = 0, qr = 0, cost = 0, validTk = 0, dcTot = 0, dtTot = 0;
      const catNames = new Map();
      list.forEach(s => {
        const total = Number(s.total || 0);
        tot += total; tk += s.voidOf ? -1 : 1;
        if (s.paymentMethod === 'Efectivo') cash += total;
        else if (s.paymentMethod === 'Mixto') { cash += Number(s.cashAmount || 0); qr += Number(s.qrAmount || 0); }
        else qr += total;
        const t = new Date(s.isoDate), dow = (t.getDay() + 6) % 7, h = t.getHours();
        grid[h][dow] += total; gridTk[h][dow] += s.voidOf ? -1 : 1;
        const codes = new Set();
        (s.items || []).forEach(it => {
          const code = String(it.code || ''); if (!code || code.startsWith('CANJE:')) return;
          const q = Number(it.qty || 0), rev = Number(it.price || 0) * q - Number(it.cd || 0);   // v33: neto del combo
          const dcIt = Number(it.cd || 0), dtIt = Number(it.td || 0); dcTot += dcIt; dtTot += dtIt;
          const p = byCode.get(code);
          const unitCost = Math.max(0, Number((p && p.purchaseCost) || 0));
          const name = (p && p.name) || it.name || code;
          const sup = (p && p.supplier) || 'Sin proveedor', cat = v29Category(p || { category: it.category });
          const ck = v29CatKey(cat);
          if (!catNames.has(ck)) catNames.set(ck, cat);
          const add = (m, k, base) => { const r = m.get(k) || Object.assign({ q: 0, rev: 0, cost: 0, costKnown: 0, dc: 0, dt: 0 }, base); r.q += q; r.rev += rev; r.dc += dcIt; r.dt += dtIt; r.cost += unitCost * q; if (unitCost > 0) r.costKnown += rev; m.set(k, r); return r; };
          add(prod, code, { code, name, sup, cat });
          add(cats, ck, { cat });
          add(sups, sup, { sup });
          add(supCat, sup + '\u0000' + cat, { sup, cat });
          cost += unitCost * q;
          if (!s.voidOf && q > 0) codes.add(code);
        });
        if (!s.voidOf && !voided.has(String(s.id))) {
          validTk++;
          const arr = Array.from(codes).sort();
          for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) {
            const k = arr[i] + '|' + arr[j]; pairs.set(k, (pairs.get(k) || 0) + 1);
          }
        }
      });
      const nameOf = c => ((byCode.get(c) || {}).name) || (typeof dailyNames !== 'undefined' && dailyNames[c]) || c;
      const gain = r => r.costKnown > 0 ? Math.round(r.costKnown - r.cost) : '';
      const sheets = [];
      sheets.push({ name: 'Resumen', cols: [34, 18], rows: [
        ['Datos del mes', v29MonthName(ym)],
        ['Total vendido', Math.round(tot)], ['Tickets', tk], ['Ticket promedio', tk > 0 ? Math.round(tot / tk) : 0],
        ['Efectivo', Math.round(cash)], ['QR / tarjeta', Math.round(qr)],
        ['Costo de lo vendido (con costo cargado)', Math.round(cost)],
        ['Productos distintos vendidos', prod.size],
        ['Descontado por combos (ya restado del total)', Math.round(dcTot)], ['Descontado por descuentos por tiempo (ya restado)', Math.round(dtTot)],
        ['Descargado', new Date().toLocaleString('es-AR')]
      ], money: [1] });
      const prodRows = Array.from(prod.values()).sort((a, b) => b.rev - a.rev);
      sheets.push({ name: 'Productos', cols: [16, 38, 22, 22, 10, 14, 14, 10, 14, 14], header: ['Código', 'Producto', 'Proveedor', 'Categoría', 'Unidades', 'Vendido $', 'Ganancia $', 'Recargo %', 'Desc. combos $', 'Desc. por tiempo $'],
        rows: prodRows.map(r => [r.code, r.name, r.sup, r.cat, r.q, Math.round(r.rev), gain(r), r.costKnown > 0 && r.cost > 0 ? Math.round((r.costKnown - r.cost) / r.cost * 100) : '', Math.round(r.dc) || '', Math.round(r.dt) || '']), money: [5, 6, 8, 9] });
      const catRows = Array.from(cats.values()).sort((a, b) => b.rev - a.rev);
      sheets.push({ name: 'Categorías', cols: [28, 10, 14, 14, 10], header: ['Categoría (todos los proveedores)', 'Unidades', 'Vendido $', 'Ganancia $', '% del total'],
        rows: catRows.map(r => [r.cat, r.q, Math.round(r.rev), gain(r), tot > 0 ? Math.round(r.rev / tot * 1000) / 10 : 0]), money: [2, 3] });
      const supRows = Array.from(sups.values()).sort((a, b) => b.rev - a.rev);
      sheets.push({ name: 'Proveedores', cols: [28, 10, 14, 14, 10], header: ['Proveedor', 'Unidades', 'Vendido $', 'Ganancia $', '% del total'],
        rows: supRows.map(r => [r.sup, r.q, Math.round(r.rev), gain(r), tot > 0 ? Math.round(r.rev / tot * 1000) / 10 : 0]), money: [2, 3] });
      const scRows = Array.from(supCat.values()).sort((a, b) => a.sup.localeCompare(b.sup, 'es') || b.rev - a.rev);
      sheets.push({ name: 'Proveedor y categoría', cols: [26, 26, 10, 14], header: ['Proveedor', 'Categoría', 'Unidades', 'Vendido $'],
        rows: scRows.map(r => [r.sup, r.cat, r.q, Math.round(r.rev)]), money: [3] });
      const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
      const hrs = []; for (let h = 0; h < 24; h++) if (grid[h].some(v => v)) hrs.push(h);
      sheets.push({ name: 'Días y horas $', cols: [12, 12, 12, 12, 12, 12, 12, 12, 13], header: ['Hora', ...days, 'Total'],
        rows: hrs.map(h => [String(h).padStart(2, '0') + ' a ' + String(h + 1).padStart(2, '0') + ' h', ...grid[h].map(v => Math.round(v)), Math.round(grid[h].reduce((a, b) => a + b, 0))])
          .concat([['Total', ...days.map((d, i) => Math.round(grid.reduce((a, r) => a + r[i], 0))), Math.round(tot)]]), money: [1, 2, 3, 4, 5, 6, 7, 8] });
      sheets.push({ name: 'Días y horas tickets', cols: [12, 10, 10, 10, 10, 10, 10, 10, 10], header: ['Hora', ...days, 'Total'],
        rows: hrs.map(h => [String(h).padStart(2, '0') + ' a ' + String(h + 1).padStart(2, '0') + ' h', ...gridTk[h], gridTk[h].reduce((a, b) => a + b, 0)]) });
      const pairRows = Array.from(pairs.entries()).filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 60);
      sheets.push({ name: 'Se compran juntos', cols: [36, 36, 12, 14], header: ['Producto', 'Con', 'Veces juntos', '% de los tickets'],
        rows: pairRows.map(([k, n]) => { const [a, b] = k.split('|'); return [nameOf(a), nameOf(b), n, validTk > 0 ? Math.round(n / validTk * 1000) / 10 : 0]; }) });
      const [y, m] = ym.split('-').map(Number);
      const from = new Date(y, m - 1, 1).getTime(), to = new Date(y, m, 1).getTime();
      const askedRows = askedGroups(askedList.filter(e => Number(e.ts || 0) >= from && Number(e.ts || 0) < to));
      sheets.push({ name: 'Pidieron y no hay', cols: [36, 10, 32], header: ['Pidieron', 'Veces', 'Estado'],
        rows: askedRows.map(g => [g.label, g.n, (ASKED_STATUS[g.status] || ASKED_STATUS.no)[1] + (g.product ? ': ' + g.product.name : '')]) });
      return sheets;
    }
    async function downloadMonthData() {
      const ym = document.getElementById('v29DataMonth')?.value || v29DataYm || v29MonthsList()[0];
      showToast('Armando la planilla…');
      try {
        if (cloudOn()) { try { await askedPull(true); } catch (e) {} }
        const list = await v29SalesOfMonth(ym);
        const sheets = buildMonthData(list, ym);
        const blob = xlsxBuild(sheets);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'Datos_del_mes_Paso_' + ym + '_' + fileStamp() + '.xlsx';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        showToast(list.length ? '✓ Planilla de ' + v29MonthName(ym) + ' descargada (' + list.length + ' tickets)' : 'No hay ventas en ' + v29MonthName(ym) + ' (se descargó igual, vacía)');
      } catch (e) { console.error(e); showToast('No se pudo armar la planilla', true); }
    }
    // Planilla .xlsx armada acá mismo (un zip sin comprimir con las hojas en XML).
    const V29_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; } return t; })();
    function v29Crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = V29_CRC[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function v29Zip(files) {
      const enc = new TextEncoder(), parts = [], central = [];
      let offset = 0;
      const u16 = n => [n & 0xFF, (n >>> 8) & 0xFF], u32 = n => [n & 0xFF, (n >>> 8) & 0xFF, (n >>> 16) & 0xFF, (n >>> 24) & 0xFF];
      files.forEach(f => {
        const name = enc.encode(f.name), data = enc.encode(f.data), crc = v29Crc32(data);
        const local = new Uint8Array([0x50, 0x4B, 0x03, 0x04, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
        parts.push(local, name, data);
        central.push(new Uint8Array([0x50, 0x4B, 0x01, 0x02, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
        offset += local.length + name.length + data.length;
      });
      const cdSize = central.reduce((a, b) => a + b.length, 0);
      const end = new Uint8Array([0x50, 0x4B, 0x05, 0x06, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), ...u16(0)]);
      return new Blob([...parts, ...central, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    }
    function v29Xml(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
    function v29Col(i) { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
    function xlsxBuild(sheets) {
      const files = [];
      const names = sheets.map((s, i) => v29Xml(String(s.name).replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31) || 'Hoja' + (i + 1)));
      files.push({ name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') + '</Types>' });
      files.push({ name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' });
      files.push({ name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + names.map((n, i) => `<sheet name="${n}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets></workbook>' });
      files.push({ name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') + `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` });
      // Estilos: 0 normal, 1 títulos en negrita con fondo, 2 plata con punto de miles.
      files.push({ name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot; #,##0"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE5E7EB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' });
      sheets.forEach((s, si) => {
        const money = new Set(s.money || []);
        const all = (s.header ? [s.header] : []).concat(s.rows || []);
        const rowsXml = all.map((row, ri) => {
          const isHead = s.header && ri === 0;
          return `<row r="${ri + 1}">` + row.map((v, ci) => {
            const ref = v29Col(ci) + (ri + 1);
            if (v === '' || v == null) return '';
            if (!isHead && typeof v === 'number' && isFinite(v)) return `<c r="${ref}"${money.has(ci) ? ' s="2"' : ''}><v>${v}</v></c>`;
            return `<c r="${ref}" t="inlineStr"${isHead ? ' s="1"' : ''}><is><t xml:space="preserve">${v29Xml(v)}</t></is></c>`;
          }).join('') + '</row>';
        }).join('');
        const cols = (s.cols || []).map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('');
        const pane = s.header ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : '';
        files.push({ name: `xl/worksheets/sheet${si + 1}.xml`, data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' + pane + (cols ? '<cols>' + cols + '</cols>' : '') + '<sheetData>' + rowsXml + '</sheetData></worksheet>' });
      });
      return v29Zip(files);
    }

    /* ---------- Tarjetas nuevas en el Resumen del negocio (PC) y en Ventas (celular) ---------- */
    function v29CardsHtml() {
      let h = '';
      try { h += askedCardHtml(); } catch (e) { console.error(e); }
      try { h += trendCardHtml(); } catch (e) { console.error(e); }
      try { h += dataCardHtml(); } catch (e) { console.error(e); }
      return h;
    }
    if (typeof bizHtml === 'function') {
      const _baseBizHtml29 = bizHtml;
      bizHtml = function () {
        const base = _baseBizHtml29.apply(this, arguments);
        // Al final del resumen: lo pedido, lo que sube y baja, y la planilla del mes.
        return base + v29CardsHtml();
      };
    }
    function v29MobileCards() {
      const tab = document.getElementById('mobTabRotation');
      if (!tab) return;
      let host = document.getElementById('v29MobCards');
      if (!host) { host = document.createElement('div'); host.id = 'v29MobCards'; host.className = 'v29-mob'; tab.appendChild(host); }
      host.innerHTML = v29CardsHtml();
    }
    if (typeof renderMobileRotation === 'function') {
      const _baseMobRot29 = renderMobileRotation;
      renderMobileRotation = function () {
        const r = _baseMobRot29.apply(this, arguments);
        try { v29MobileCards(); } catch (e) { console.error(e); }
        askedPull(false).then(ch => { if (ch) v29RerenderCards(); });
        return r;
      };
    }
    function v29RerenderCards() {
      try { if (document.getElementById('bizV23') && typeof renderBizV23 === 'function') renderBizV23(); } catch (e) {}
      try { if (document.getElementById('v29MobCards')) v29MobileCards(); } catch (e) {}
    }
    if (typeof renderBizV23 === 'function') {
      const _baseRenderBiz29 = renderBizV23;
      renderBizV23 = function () {
        const r = _baseRenderBiz29.apply(this, arguments);
        askedPull(false).then(ch => { if (ch) _baseRenderBiz29(); });
        return r;
      };
    }

    /* ---------- 10) Carpetas parejas ---------- */
    function v29CatSuggestions(supplierName, typed) {
      const all = new Map();
      folders.forEach(f => (f.subfolders || []).forEach(s => {
        if (!s || s === 'General') return;
        const k = v29CatKey(s);
        const cur = all.get(k) || { name: s, sups: [], n: 0 };
        cur.sups.push(f.name); cur.n++;
        all.set(k, cur);
      }));
      const mine = new Set(((folders.find(f => f.name === supplierName) || {}).subfolders || []).map(v29CatKey));
      const q = v29Norm(typed || '');
      return Array.from(all.entries()).filter(([k]) => !mine.has(k)).map(([k, v]) => ({ k, ...v }))
        .filter(x => !q || v29Norm(x.name).includes(q) || v29CatKey(typed) === x.k)
        .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'es')).slice(0, 12);
    }
    function v29SimilarCat(typed, exceptSup) {
      const k = v29CatKey(typed), t = askedTokens(typed);
      let hit = null;
      folders.forEach(f => (f.subfolders || []).forEach(s => {
        if (hit || s === typed) return;
        const k2 = v29CatKey(s);
        if (k2 === k || (t.length === 1 && askedTokens(s).length === 1 && askedLev1(t[0], askedTokens(s)[0]))) hit = { name: s, sup: f.name };
      }));
      return hit;
    }
    if (typeof promptNewSubfolder === 'function') {
      const _basePromptSub29 = promptNewSubfolder;
      promptNewSubfolder = function (supplierName) {
        window.__v29SubSup = supplierName;
        openPasoModal('newSubModal', 'Nueva carpeta en ' + supplierName, `
          <p class="pm-sub" style="margin-bottom:8px;">Escribila igual que en los otros proveedores, así después se suma todo junto (por ejemplo "Gaseosas" de Coca-Cola y de otro distribuidor).</p>
          <input class="input-ctrl" id="newSubInput" placeholder="Ej: Gaseosas, Aguas, Galletitas" autocomplete="off" oninput="v29SubSuggest()" onkeydown="if(event.key==='Enter'){event.preventDefault(); v29SubCreate();}" style="margin-bottom:8px;"/>
          <div id="newSubWarn"></div>
          <div id="newSubSugs" class="v29-sugs"></div>
          <button class="btn btn-green btn-lg" type="button" style="width:100%; margin-top:8px;" onclick="v29SubCreate()">Crear carpeta</button>`, 440);
        v29SubSuggest();
        setTimeout(() => document.getElementById('newSubInput')?.focus(), 50);
      };
      window.__v29BasePromptSub = _basePromptSub29;
    }
    function v29SubSuggest() {
      const sup = window.__v29SubSup;
      const typed = document.getElementById('newSubInput')?.value || '';
      const sugs = v29CatSuggestions(sup, typed);
      const box = document.getElementById('newSubSugs');
      if (box) box.innerHTML = sugs.length ? '<div class="pm-sub" style="margin-bottom:4px;">Ya usás estos nombres en otros proveedores:</div>' + sugs.map(s => `<button type="button" class="btn v29-sug" onclick="v29SubCreate('${v29Attr(s.name)}')">${v29Esc(s.name)} <span class="pm-sub">· ${v29Esc(s.sups.slice(0, 2).join(', '))}${s.sups.length > 2 ? '…' : ''}</span></button>`).join('') : '';
      const warn = document.getElementById('newSubWarn');
      const sim = typed.trim().length >= 3 ? v29SimilarCat(typed.trim(), sup) : null;
      if (warn) warn.innerHTML = sim && sim.name !== typed.trim() ? `<div class="cv-warn" style="background:rgba(245,197,66,0.12); border:1px solid #f5c542; border-radius:10px; padding:8px 10px; margin-bottom:8px; font-size:0.86rem;">Ya existe "<b>${v29Esc(sim.name)}</b>" en ${v29Esc(sim.sup)}. <button class="btn btn-amber" type="button" onclick="v29SubCreate('${v29Attr(sim.name)}')">Usar "${v29Esc(sim.name)}"</button></div>` : '';
    }
    function v29SubCreate(name) {
      const sup = window.__v29SubSup;
      const clean = String(name != null ? name : (document.getElementById('newSubInput')?.value || '')).trim().replace(/\s+/g, ' ');
      if (!clean) { showToast('Escribí el nombre de la carpeta', true); return; }
      const supObj = folders.find(f => f.name === sup);
      if (!supObj) return;
      if (supObj.subfolders.some(s => s.toLowerCase() === clean.toLowerCase())) { showToast('Esa carpeta ya existe en este proveedor', true); return; }
      closePasoModal('newSubModal');
      snapshotCatalogState(`crear subcarpeta "${clean}" en ${sup}`);
      supObj.subfolders.push(clean);
      saveData(KEYS.FOLDERS, folders);
      try { pushToCloud(); } catch (e) {}
      activeFilter = { type: 'SUPPLIER_CAT', supplier: sup, category: clean };
      renderFoldersAndProducts();
      showToast(`✓ Carpeta "${clean}" creada en ${sup}`);
    }
    // Grupos de carpetas escritas distinto que son la misma ("Gaseosa", "gaseosas ", "Gaseosas").
    function v29FolderGroups() {
      const g = new Map();
      folders.forEach(f => (f.subfolders || []).forEach(s => {
        if (!s || s === 'General') return;
        const k = v29CatKey(s);
        if (!g.has(k)) g.set(k, new Map());
        const names = g.get(k);
        if (!names.has(s)) names.set(s, []);
        names.get(s).push(f.name);
      }));
      // Una letra de diferencia también ("Galletitas" / "Galletiitas").
      const keys = Array.from(g.keys());
      for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) {
        const a = keys[i], b = keys[j];
        if (!g.has(a) || !g.has(b)) continue;
        const ta = a.split(' '), tb = b.split(' ');
        if (ta.length === tb.length && ta.every((w, x) => askedLev1(w, tb[x]))) {
          g.get(b).forEach((sups, n) => { if (!g.get(a).has(n)) g.get(a).set(n, []); g.get(a).get(n).push(...sups); });
          g.delete(b);
        }
      }
      return Array.from(g.values()).filter(m => m.size > 1).map(m => Array.from(m.entries()).map(([name, sups]) => ({ name, sups, count: products.filter(p => p && sups.includes(p.supplier) && p.category === name).length })));
    }
    function openFolderTidy() {
      const gs = v29FolderGroups();
      openPasoModal('folderTidyModal', '🧹 Carpetas parecidas', gs.length ? `
        <p class="pm-sub" style="margin-bottom:10px;">Estas carpetas parecen la misma escrita distinto. Elegí cómo querés que se llame y quedan todas iguales (en cada proveedor; los productos no cambian de proveedor).</p>
        ${gs.map((g, i) => `<div class="bz-card" style="margin-bottom:8px;">${g.map(x => `<div class="bz-top"><span><b>${v29Esc(x.name)}</b> <span class="pm-sub">${v29Esc(x.sups.join(', '))} · ${x.count} prod.</span></span><button class="btn btn-white" type="button" onclick="v29UnifyFolders(${i}, '${v29Attr(x.name)}')">Usar este</button></div>`).join('')}</div>`).join('')}`
        : '<p class="pm-sub">No encontré carpetas parecidas. Están todas parejas. 👌</p>', 520);
    }
    function v29UnifyFolders(idx, target) {
      const g = v29FolderGroups()[idx];
      if (!g) return;
      snapshotCatalogState(`unificar carpetas como "${target}"`);
      let moved = 0;
      g.forEach(x => {
        if (x.name === target) return;
        x.sups.forEach(sup => {
          const f = folders.find(ff => ff.name === sup);
          if (!f) return;
          const has = f.subfolders.includes(target);
          f.subfolders = has ? f.subfolders.filter(s => s !== x.name) : f.subfolders.map(s => s === x.name ? target : s);
          products.forEach(p => { if (p && p.supplier === sup && p.category === x.name) { p.category = target; p.updatedAt = Date.now(); moved++; } });
        });
      });
      saveData(KEYS.FOLDERS, folders);
      saveData(KEYS.PRODUCTS, products);
      try { pushToCloud(); } catch (e) {}
      try { renderFoldersAndProducts(); } catch (e) {}
      showToast(`✓ Carpetas unificadas como "${target}"${moved ? ' · ' + moved + ' productos' : ''}`);
      openFolderTidy();
    }
    function v29InsertTidyButton() {
      if (V29_CUSTOMER || document.getElementById('btnFolderTidy')) return;
      const btn = Array.from(document.querySelectorAll('button')).find(b => /promptNewSupplier\(\)/.test(b.getAttribute('onclick') || ''));
      if (!btn) return;
      const b = document.createElement('button');
      b.className = 'btn'; b.id = 'btnFolderTidy'; b.type = 'button';
      b.textContent = '🧹 Carpetas parecidas';
      b.title = 'Juntar carpetas que son la misma escrita distinto';
      b.onclick = () => openFolderTidy();
      btn.insertAdjacentElement('afterend', b);
    }
    v29InsertTidyButton();

    /* ---------- 11) Copia completa una vez por mes en la carpeta ---------- */
    const BK_FULL_MONTH_KEY = 'paso_pos_bk_full_month_v1';
    let v29FullBusy = false;
    async function v29SaveFullMonthlyToFolder() {
      const ym = localYM(new Date());
      if (v29FullBusy || localStorage.getItem(BK_FULL_MONTH_KEY) === ym) return false;
      v29FullBusy = true;
      try { return await v29SaveFullMonthlyInner(ym); } finally { v29FullBusy = false; }
    }
    async function v29SaveFullMonthlyInner(ym) {
      const h = await getBackupDir();
      if (!h || !(await dirPermissionOk(h, false))) return false;
      let archived = [];
      try { archived = await salesArchiveAll(); } catch (e) { archived = []; }
      const saved = sales;
      const have = new Set(saved.map(s => String(s && s.id)));
      const all = saved.concat(archived.filter(s => s && !have.has(String(s.id)))).sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
      let obj;
      try { sales = all; obj = buildFullBackupObject(); } finally { sales = saved; }
      try {
        const name = 'Copia_COMPLETA_Paso_' + ym + '_' + fileStamp() + '.json';
        const fh = await h.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(JSON.stringify(obj));
        await w.close();
        localStorage.setItem(BK_FULL_MONTH_KEY, ym);
        return true;
      } catch (e) { return false; }
    }
    if (typeof saveBackupToFolder === 'function') {
      const _baseSaveFolder29 = saveBackupToFolder;
      saveBackupToFolder = async function () {
        const r = await _baseSaveFolder29.apply(this, arguments);
        if (r) { try { await v29SaveFullMonthlyToFolder(); } catch (e) {} }
        return r;
      };
    }
