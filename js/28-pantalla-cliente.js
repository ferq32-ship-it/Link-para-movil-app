    /* =========================================================
       v23 · PANTALLA DEL CLIENTE PIXEL (3 momentos) + ANIMACIONES EN ADMIN
       (a) sin compra: animaciones a pantalla completa
       (b) apenas se escanea: la compra a pantalla completa (letra clara + toques pixel)
       (c) al terminar: "¡GRACIAS FERNANDO!" con los puntos, ~3 segundos, y vuelve
       Las placas de texto y las fotos/videos se reemplazan por animaciones.
       ========================================================= */
    function pxTokens(txt) {
      return String(txt || '')
        .replace(/\{PESOS_PUNTO\}/g, '$' + Number(config.pesosPerPoint || 100).toLocaleString('es-AR'))
        .replace(/\{PESOS_CHANCE\}/g, '$' + Number(config.chanceStepPesos || 10000).toLocaleString('es-AR'));
    }
    // Los textos de las incluidas siguen las reglas cargadas (1 pto cada $X, 1 chance cada $Y).
    (function () {
      try {
        const t = PASO_INCLUDED_ANIMS.find(a => a.id === 'incl-ticket');
        t.capas[3].alternar[0].texto = 'CADA {PESOS_CHANCE}';
        PASO_INCLUDED_ANIMS.find(a => a.id === 'incl-puntos').capas[5].texto = '1 PTO CADA {PESOS_PUNTO}';
      } catch (e) {}
    })();
    const _basePxText = pxText;
    pxText = function (ctx, str, x, y, color, k, center, shadow) { return _basePxText(ctx, pxTokens(str), x, y, color, k, center, shadow); };

    /* ---------- Lista de reproducción ---------- */
    const DAY_KEYS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
    const ANIM_SPEC_CACHE = new Map();
    function animSpecOf(rec) {
      if (!rec) return null;
      let spec = null;
      if (rec.builtin) spec = PASO_INCLUDED_ANIMS.find(a => a.id === rec.builtin) || null;
      else {
        const key = rec.id + '|' + String(rec.data || '').length;
        if (ANIM_SPEC_CACHE.has(key)) spec = ANIM_SPEC_CACHE.get(key);
        else { try { spec = pxUnpackSpec(JSON.parse(rec.data || 'null')); } catch (e) { spec = null; } ANIM_SPEC_CACHE.set(key, spec); }
      }
      return spec;
    }
    const _basePxTextNum = pxTextNum;
    pxTextNum = function (ctx, str, x, y, color, k, center, shadow) { return _basePxTextNum(ctx, pxTokens(str), x, y, color, k, center, shadow); };
    function animAllowedNow(rec, now) {
      if (!rec || rec.on === false) return false;
      const d = now || new Date();
      const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
      if (rec.from && rec.to) { if (rec.from <= rec.to ? (hm < rec.from || hm >= rec.to) : (hm < rec.from && hm >= rec.to)) return false; }
      if (Array.isArray(rec.days) && rec.days.length && !rec.days.includes(DAY_KEYS[d.getDay()])) return false;
      const iso = localDateStamp(d);
      if (rec.dateFrom && iso < rec.dateFrom) return false;
      if (rec.dateTo && iso > rec.dateTo) return false;
      return true;
    }
    function animPlaylist() {
      const list = pasoAnims.filter(r => r && r.id).sort((a, b) => Number(a.order || 0) - Number(b.order || 0)).filter(r => animAllowedNow(r));
      let out = [];
      list.forEach(r => { const spec = animSpecOf(r); if (!spec) return; for (let i = 0; i < Math.max(1, Math.min(3, Number(r.freq || 1))); i++) out.push({ rec: r, spec }); });
      if (!out.length) out = PASO_INCLUDED_ANIMS.map(spec => ({ rec: { id: spec.id, secs: spec.segundos }, spec }));
      if (config.animShuffle) {
        for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
        for (let i = 1; i < out.length; i++) if (out[i].rec.id === out[i - 1].rec.id) { const j = (i + 1) % out.length; [out[i], out[j]] = [out[j], out[i]]; }
      } else if (out.length > 2) {
        // con frecuencia ×2/×3, que la repetida no salga pegada
        const byId = {}; out.forEach(x => (byId[x.rec.id] = byId[x.rec.id] || []).push(x));
        const ids = Object.keys(byId), spread = [];
        let left = true;
        while (left) { left = false; ids.forEach(id => { const x = byId[id].shift(); if (x) { spread.push(x); left = true; } }); }
        out = spread;
      }
      return out;
    }

    /* ---------- (a) animaciones en la pantalla del cliente ---------- */
    let custPlayer = null, custPlayIdx = 0, custPlayTimer = null, custPlaylist = [];
    function custNextAnim() {
      clearTimeout(custPlayTimer);
      if (!custPlayer) return;
      if (!custPlaylist.length || custPlayIdx >= custPlaylist.length) { custPlaylist = animPlaylist(); custPlayIdx = 0; }
      const it = custPlaylist[custPlayIdx++];
      if (!it) return;
      custPlayer.setSpec(it.spec, { still: config.animOn === false });
      const secs = Math.max(3, Math.min(60, Number(it.rec.secs || it.spec.segundos || 8)));
      custPlayTimer = setTimeout(custNextAnim, secs * 1000);
    }
    startPromoLoop = function () {
      const stage = document.getElementById('custPromoStage');
      if (!stage) return;
      clearInterval(promoInterval);
      if (custPlayer) custPlayer.stop();
      clearTimeout(custPlayTimer);
      stage.innerHTML = '<canvas id="pxStageCanvas" width="160" height="90" aria-label="Promociones de Paso"></canvas>';
      stage.style.background = '#050505';
      custPlayer = new PixelPlayer(document.getElementById('pxStageCanvas'));
      custPlayer.start();
      custPlaylist = []; custPlayIdx = 0;
      custNextAnim();
    };
    renderCurrentPromo = function () { /* reemplazado por las animaciones */ };
    function custReloadAnims() { custPlaylist = []; custPlayIdx = 0; if (custPlayer) custNextAnim(); }

    /* ---------- (b) la compra a pantalla completa ---------- */
    function custFirstName(info) {
      if (!info) return '';
      return String(info.firstName || String(info.name || '').trim().split(/\s+/)[0] || '').trim();
    }
    let custHeadPlayer = null, custTotalPlayer = null, custThanksPlayer = null;
    function ensureCustPixelParts() {
      const cart = document.getElementById('custCartStage');
      if (!cart || document.getElementById('pxHeadCanvas')) return;
      cart.insertAdjacentHTML('afterbegin', '<canvas id="pxHeadCanvas" class="px-head" width="320" height="14" aria-label="Paso Minimarket"></canvas>');
      const sum = document.querySelector('#custCartStage .cust-summary-box');
      if (sum) {
        sum.insertAdjacentHTML('afterbegin', `
          <div id="custSocioBox" class="px-socio" style="display:none;">
            <div class="px-socio-row"><canvas class="px-ico" width="8" height="8" data-ico="coin"></canvas><span id="custSocioPts"></span></div>
            <div class="px-socio-row"><canvas class="px-ico" width="10" height="8" data-ico="ticket"></canvas><span id="custSocioChances"></span></div>
            <div id="custSocioHint" class="px-socio-hint"></div>
          </div>
          <div id="custCanjeBox" class="px-canje" style="display:none;"></div>`);
        sum.insertAdjacentHTML('beforeend', '<canvas id="pxTotalCanvas" class="px-total" width="160" height="34" aria-label="Total"></canvas>');
      }
      document.querySelectorAll('canvas.px-ico').forEach(c => {
        const g = c.getContext('2d'), P = pxDraw(g);
        if (c.dataset.ico === 'coin') pxCoin(P, 1, 1, 0);
        else { P(0, 0, 10, 8, '#8a5a00'); P(1, 1, 8, 6, '#f5c542'); P(0, 3, 1, 2, '#0b0b24'); P(9, 3, 1, 2, '#0b0b24'); P(3, 2, 4, 1, '#b07a00'); P(3, 5, 4, 1, '#b07a00'); }
      });
      custHeadPlayer = new PixelPlayer(document.getElementById('pxHeadCanvas'));
      custHeadPlayer.ctx = document.getElementById('pxHeadCanvas').getContext('2d');
      custHeadPlayer.draw = function (t) {
        const g = this.ctx, P = pxDraw(g);
        P(0, 0, 320, 14, '#16164a'); P(0, 13, 320, 1, '#ffd23f');
        pxText(g, 'PASO', 6, 3, '#ffd23f', 1, false, '#7a2a00'); pxText(g, 'MINIMARKET', 34, 3, '#ffffff', 1, false);
        for (let i = 0; i < 3; i++) pxCoin(P, 290 + i * 9, 4, Math.floor(t * 6) + i);
      };
      custHeadPlayer.spec = { fps: 8 };
      custTotalPlayer = new PixelPlayer(document.getElementById('pxTotalCanvas'));
      custTotalPlayer.draw = function (t) {
        const g = this.ctx, P = pxDraw(g);
        g.clearRect(0, 0, 160, 34); P(0, 0, 160, 34, '#0b0b24'); P(0, 0, 160, 1, '#2c2c5a');
        pxText(g, 'TOTAL', 4, 4, '#4ee6c0', 1, false);
        const s = this.totalTxt || '$0';
        let k = 3; while (k > 1 && pxTextWidth(s, k) > 152) k--;
        pxText(g, s, 156 - pxTextWidth(s, k), k === 3 ? 9 : 14, Math.floor(t * 1.5) % 2 ? '#ffd23f' : '#ffe680', k, false, '#7a2a00');
      };
      custTotalPlayer.spec = { fps: 6 };
    }
    function startCartPlayers() {
      [custHeadPlayer, custTotalPlayer].forEach(p => { if (!p) return; p.still = config.animOn === false; p.draw(0); p.start(); });
    }
    function stopCartPlayers() { [custHeadPlayer, custTotalPlayer].forEach(p => p && p.stop()); }

    function custMoney(n) { return '$' + Math.round(Number(n || 0)).toLocaleString('es-AR'); }

    const _baseApplyCustomerState = applyCustomerState;
    applyCustomerState = function (state) {
      if (!state) return;
      ensureCustPixelParts();
      if (state.eventType === 'SALE_COMPLETED') {
        document.getElementById('custCartStage')?.classList.remove('active');
        const ps = document.getElementById('custPromoStage'); if (ps) ps.style.display = 'none';
        document.getElementById('custThanksStage')?.classList.add('active');
        showThanksPixel(state);
        return;
      }
      const inCart = !!(state.cart && state.cart.length);
      // v25: mientras está el "gracias", la caja vacía no lo corta; el primer producto del cliente siguiente, sí.
      if (custThanksPlayer) {
        if (!inCart) return;
        clearTimeout(thanksTimeout); custThanksPlayer.stop(); custThanksPlayer = null;
        document.getElementById('custThanksStage')?.classList.remove('active');
      }
      _baseApplyCustomerState(state);
      document.body.classList.toggle('px-cart-open', inCart);
      if (!inCart) { stopCartPlayers(); if (custPlayer) custPlayer.start(); return; }
      if (custPlayer) custPlayer.stop();
      // v24: la lista, el total y el ahorro vienen calculados de la caja (state.extra.view).
      const view = (state.extra && state.extra.view) || null;
      if (view && typeof custRenderView === 'function') custRenderView(view);
      else {
        const rows = document.querySelectorAll('#custItemsList .cust-row');
        state.cart.forEach((it, i) => {
          if (!it || !Number(it.redeemPts) || !rows[i]) return;
          rows[i].classList.add('cust-row-canje');
          const sub = rows[i].querySelector('.cust-row-sub');
          if (sub) sub.innerHTML = `🎁 CANJE · −${Number(it.redeemPts) * Number(it.qty || 1)} pts`;
        });
      }
      // Total en pixel: el de la caja
      const total = view ? Number(view.total || 0) : Number(document.getElementById('custTotalVal')?.dataset.v || 0);
      if (custTotalPlayer) custTotalPlayer.totalTxt = custMoney(total);
      // Socio: puntos, chances y lo que puede canjear
      const info = state.customerInfo;
      const sb = document.getElementById('custSocioBox'), cb = document.getElementById('custCanjeBox');
      const badge = document.getElementById('custLoyaltyBadge');
      if (badge) badge.style.display = 'none';
      if (info && sb) {
        const redeem = view ? Number(view.redeemPts || 0) : 0;
        const ptsNow = view && view.pointsNow != null ? Number(view.pointsNow) : Number(info.points || 0);
        const ptsLeft = view && view.pointsLeft != null ? Number(view.pointsLeft) : ptsNow;
        // v26: tarjeta del socio más simple: nombre y puntos en grande; abajo lo que suma esta compra y las chances.
        document.getElementById('custSocioPts').innerHTML = `<span class="px-socio-name">${escapeHtml(custFirstName(info))} · <b class="px-gold">${(redeem ? ptsLeft : ptsNow).toLocaleString('es-AR')} pts</b></span>` +
          (redeem ? ` <span class="px-dim">(canje −${redeem.toLocaleString('es-AR')})</span>` : '');
        const ch = Number(info.chances || 0);
        document.getElementById('custSocioChances').innerHTML = (info.earnedNow ? `+${Number(info.earnedNow).toLocaleString('es-AR')} pts con esta compra · ` : '') + `🎟 <b class="px-gold">${ch}</b> chance${ch === 1 ? '' : 's'}`;
        const need = Number(info.chanceNeed || 0);
        document.getElementById('custSocioHint').textContent = need > 0 && !state.qrActive && !state.cardActive ? `Te faltan ${custMoney(need)} para otra chance` : '';
        sb.style.display = '';
        const can = Array.isArray(info.canjes) ? info.canjes : [];
        if (cb && !state.qrActive && !state.cardActive && (can.length || info.canjeNext)) {
          cb.innerHTML = can.length
            ? `<div class="px-canje-t">🎁 PODÉS CANJEAR</div>` + can.slice(0, 3).map(r => `<div class="px-canje-r"><span>${escapeHtml(r.title)}</span><b>${Number(r.pts).toLocaleString('es-AR')}</b></div>`).join('') +
              (Number(info.canjeMore || 0) > 0 ? `<div class="px-canje-more">y ${Number(info.canjeMore)} ${Number(info.canjeMore) === 1 ? 'opción' : 'opciones'} más · 👉 pedile la lista a la cajera</div>` : '')
            : `<div class="px-canje-t">🎁 PREMIOS</div><div class="px-canje-r"><span>Te faltan ${Number(info.canjeNext.missing).toLocaleString('es-AR')} pts para ${escapeHtml(info.canjeNext.title)}</span></div>`;
          cb.style.display = '';
        } else if (cb) cb.style.display = 'none';
      } else {
        if (sb) sb.style.display = 'none';
        if (cb) cb.style.display = 'none';
      }
      const hintOld = document.getElementById('custChanceHint'); if (hintOld) hintOld.style.display = 'none';
      if (typeof custRenderExtras === 'function') custRenderExtras(state, view);
      startCartPlayers();
    };

    /* ---------- (c) ¡GRACIAS NOMBRE! ---------- */
    function showThanksPixel(state) {
      const stage = document.getElementById('custThanksStage');
      if (!stage) return;
      stopCartPlayers();
      // Si entra otra venta antes de que termine el "gracias", el anterior se apaga (si no, quedaba
      // dibujando para siempre en segundo plano y la pantalla se iba poniendo lenta).
      if (custThanksPlayer) { custThanksPlayer.stop(); custThanksPlayer = null; }
      document.body.classList.remove('px-cart-open');
      stage.innerHTML = '<canvas id="pxThanksCanvas" width="160" height="90" aria-label="Gracias por tu compra"></canvas>';
      const ls = state.extra && state.extra.loyaltySummary;
      const canjes = (state.extra && Array.isArray(state.extra.canjes)) ? state.extra.canjes : [];
      const cash = (state.extra && state.extra.cash) || null;
      const hasCash = !!(cash && cash.change > 0);
      const canjePts = Number((state.extra && state.extra.canjePts) || 0);
      if (hasCash) stage.insertAdjacentHTML('beforeend', `<div class="px-thanks-cash" id="pxThanksCash"><div>Pagaste con ${escapeHtml(custMoney(cash.paid))}</div><div class="px-cash-big">TU VUELTO ${escapeHtml(custMoney(cash.change))}</div></div>`);
      const name = ls ? pxNormalize(String(ls.firstName || String(ls.name || '').trim().split(/\s+/)[0] || '')) : '';
      // v26: si esta compra le sumó chances, primero el festejo "¡SUBISTE DE NIVEL!" (2 s), un giro de carta (0,5 s) y después el gracias.
      const upCh = ls ? Number(ls.earnedChances || 0) : 0;
      const fest = upCh > 0 && config.animOn !== false;
      const FE = fest ? 2.0 : 0, FL = fest ? 0.5 : 0;
      const cashEl = document.getElementById('pxThanksCash');
      if (cashEl && FE) cashEl.style.opacity = '0';
      custThanksPlayer = new PixelPlayer(document.getElementById('pxThanksCanvas'));
      const off = document.createElement('canvas'); off.width = 160; off.height = 90; const go = off.getContext('2d');
      const stars = Array.from({ length: 34 }, () => ({ x: Math.random() * 160, y: Math.random() * 90, v: 0.3 + Math.random() * 1.1 }));
      const t0 = performance.now();
      const drawStars = (P, dt) => stars.forEach(s2 => { s2.x -= s2.v * dt * 6; if (s2.x < 0) { s2.x = 160; s2.y = Math.random() * 90; } P(s2.x, s2.y, 1, 1, s2.v > 1 ? '#ffffff' : '#5a5a9a'); });
      const festejo = (g, t, dt) => {
        const P = pxDraw(g); P(0, 0, 160, 90, '#0b0b24'); drawStars(P, dt);
        const col = Math.floor(t * 6) % 2 ? '#ffd23f' : '#ffffff';
        pxText(g, '¡SUBISTE DE NIVEL!', 80, 10 - (1 - Math.min(1, t / 0.3)) * 14, col, 1, true, '#7a2a00');
        const bx = 20, by = 30, bw = 120, bh = 10, fill = Math.min(1, Math.max(0, (t - 0.25) / 0.45));
        P(bx - 1, by - 1, bw + 2, bh + 2, '#4ee6c0'); P(bx, by, bw, bh, '#06261f'); P(bx, by, bw * fill, bh, '#4ee6c0');
        for (let i = 1; i < 12; i++) P(bx + i * 10, by, 1, bh, '#06261f');
        if (fill >= 1 && Math.floor(t * 8) % 2) P(bx, by, bw, bh, '#b8fff0');
        if (t > 0.75) { const up = Math.min(1, (t - 0.75) / 0.25); pxText(g, '+' + upCh + (upCh === 1 ? ' CHANCE' : ' CHANCES'), 80, 50 + (1 - up) * 8, Math.floor(t * 5) % 2 ? '#4ee6c0' : '#ffffff', 2, true, '#02130f'); }
        if (t > 1.2 && ls.chancesNow != null) pxText(g, 'AHORA TENES ' + Number(ls.chancesNow || 0), 80, 74, '#ffffff', 1, true);
      };
      const gracias = (g, t, dt) => {
        const P = pxDraw(g); P(0, 0, 160, 90, '#0b0b24'); drawStars(P, dt);
        const col = Math.floor(t * 4) % 2 ? '#ffd23f' : '#ffffff';
        const line1 = name ? '¡GRACIAS ' + name + '!' : '¡GRACIAS!';
        let k = 2; if (pxTextWidth(line1, 2) > 154) k = 1;
        if (k === 1 && pxTextWidth(line1, 1) > 156) pxText(g, '¡GRACIAS!', 80, 12, col, 2, true, '#7a2a00');
        else pxText(g, line1, 80, k === 2 ? 12 : 16, col, k, true, '#7a2a00');
        pxText(g, 'POR TU COMPRA', 80, 32, '#ffffff', 1, true);
        // El vuelto va aparte, grande y en letra clara (cuadro amarillo); acá solo puntos y canje, en líneas cortas.
        let y = hasCash ? 38 : 48;
        const fit = (txt, yy, color, sh) => { if (pxTextWidth(txt, 1) > 156) txt = txt.slice(0, 25); pxText(g, txt, 80, yy, color, 1, true, sh); };
        if (ls) {
          const up = Math.min(1, t / 1.2);
          if (Number(ls.earnedPoints || 0) > 0) { fit('+' + ls.earnedPoints + ' PTS', y + 10 - up * 10, '#4ee6c0'); y += 10; }
          if (canjePts > 0) { fit('CANJE -' + canjePts.toLocaleString('es-AR') + ' PTS', y, '#ff5d8f'); y += 10; }
          if (t > 1.2) fit('TOTAL ' + Number(ls.newBalance || 0).toLocaleString('es-AR') + ' PTS', y, '#ffffff');
        } else if (canjePts > 0) fit('CANJE -' + canjePts.toLocaleString('es-AR') + ' PTS', y, '#ff5d8f');
      };
      custThanksPlayer.draw = function () {
        const t = (performance.now() - t0) / 1000;
        const dt = Math.max(0, Math.min(0.5, t - (this.__lt || 0))); this.__lt = t;
        const g = this.ctx; g.imageSmoothingEnabled = false;
        let sx = 1;
        if (t < FE) festejo(go, t, dt);
        else if (t < FE + FL) { const p = (t - FE) / FL; sx = Math.abs(Math.cos(p * Math.PI)); if (p < 0.5) festejo(go, FE, dt); else gracias(go, 0, dt); }
        else { gracias(go, t - FE - FL, dt); if (cashEl && cashEl.style.opacity === '0') cashEl.style.opacity = '1'; }
        g.fillStyle = '#05051a'; g.fillRect(0, 0, 160, 90);
        const w = Math.max(1, Math.round(160 * sx)), sh = Math.round((1 - sx) * 6);
        g.drawImage(off, 0, 0, 160, 90, Math.round((160 - w) / 2), sh, w, 90 - sh * 2);
      };
      custThanksPlayer.spec = { fps: 12 };
      custThanksPlayer.still = config.animOn === false;
      custThanksPlayer.draw(); custThanksPlayer.start();
      clearTimeout(thanksTimeout);
      thanksTimeout = setTimeout(() => {
        stage.classList.remove('active');
        if (custThanksPlayer) { custThanksPlayer.stop(); custThanksPlayer = null; }
        const promo = document.getElementById('custPromoStage'); if (promo) promo.style.display = 'flex';
        if (custPlayer) custPlayer.start();
      }, (FE + FL) * 1000 + (hasCash ? 6000 : 5000));
    }

    /* ---------- Pantalla completa: si se sale, aviso grande para volver ---------- */
    function setupFullscreenHelp() {
      const hint = document.getElementById('custFullscreenHint');
      if (hint) { hint.textContent = 'Tocá la pantalla o apretá F11 para verla completa'; hint.classList.add('px-fs-pill'); document.body.appendChild(hint); }
      document.addEventListener('fullscreenchange', () => {
        const big = document.getElementById('pxFsHint');
        if (document.fullscreenElement) { if (big) big.remove(); return; }
        if (!big && document.body.classList.contains('customer-mode')) {
          const d = document.createElement('div');
          d.id = 'pxFsHint';
          d.textContent = 'Tocá acá o apretá F11 para pantalla completa';
          document.body.appendChild(d);
          setTimeout(() => d && d.remove(), 8000);
        }
      });
    }

    // La pantalla del cliente escucha cambios de animaciones y del interruptor.
    window.addEventListener('storage', (ev) => {
      if (!document.body.classList.contains('customer-mode')) return;
      if (ev.key === ANIMS_KEY && ev.newValue) {
        try { const list = JSON.parse(ev.newValue); if (Array.isArray(list)) { pasoAnims.length = 0; list.forEach(x => pasoAnims.push(x)); custReloadAnims(); } } catch (e) {}
      }
      if (ev.key === KEYS.CONFIG) setTimeout(custReloadAnims, 50);
    });
    if (params.get('screen') === 'cliente') {
      document.body.classList.add('pxv23');
      // La pantalla arranca antes de que cargue este archivo: se reinicia con las animaciones.
      const restart = () => { try { startPromoLoop(); } catch (e) {} };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(restart, 0)); else setTimeout(restart, 0);
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setupFullscreenHelp); else setupFullscreenHelp();
    }

    /* =========================================================
       ADMIN → 🎬 Promos 2da pantalla (animaciones)
       ========================================================= */
    function animsSave() {
      saveData(ANIMS_KEY, pasoAnims);
      try { pushToCloud(); } catch (e) {}
      renderAnimsAdmin();
    }
    function animsEnsureIncluded() {
      if (pasoAnims.length || config.animsSeeded) return;
      PASO_INCLUDED_ANIMS.forEach((a, i) => pasoAnims.push({ id: a.id, builtin: a.id, name: a.nombre, on: true, secs: a.segundos, freq: 1, order: i, added: Date.now() }));
      config.animsSeeded = true;
      saveData(KEYS.CONFIG, config);
      saveData(ANIMS_KEY, pasoAnims);
    }
    function animsHtml() {
      const list = pasoAnims.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      const dayChips = (r) => DAY_KEYS.map(d => `<label class="anim-day"><input type="checkbox" ${(!r.days || !r.days.length || r.days.includes(d)) ? 'checked' : ''} onchange="animDaysChange('${escAttr(r.id)}')" data-day="${d}"/>${d === 'mie' ? 'mié' : (d === 'sab' ? 'sáb' : d)}</label>`).join('');
      return `
        <div class="adm-sec">
          <label class="anim-switch"><input type="checkbox" id="animOnSwitch" ${config.animOn !== false ? 'checked' : ''} onchange="animToggleAll(this.checked)"/> <b>Animaciones: ${config.animOn !== false ? 'sí' : 'no'}</b></label>
          <div class="pm-sub" style="margin:4px 0 10px;">Si algún día la caja anda lenta, apagalas: la pantalla muestra cada placa quieta.</div>
          <label class="anim-switch"><input type="checkbox" ${config.animShuffle ? 'checked' : ''} onchange="animShuffleChange(this.checked)"/> Orden mezclado</label>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin:12px 0;">
            <button class="btn btn-green" type="button" onclick="document.getElementById('animFileInput').click()">⬆️ Subir animación o paquete</button>
            <input type="file" id="animFileInput" accept=".json,application/json,text/plain" style="display:none;" onchange="animFileChosen(this)"/>
            ${list.length ? `<button class="btn" type="button" onclick="animDownloadAll()">⬇ Descargar todas</button>` : ''}
          </div>
          <div class="pm-sub" id="animSpace" style="margin:-4px 0 12px;">💾 Animaciones: ${animKb(animsBytes())} de ${animKb(ANIM_MAX_TOTAL)}</div>
          ${list.length ? list.map(r => `
            <div class="anim-card" data-anim="${escapeHtml(r.id)}">
              <div style="display:flex; gap:10px; align-items:center;">
                <canvas class="anim-thumb" width="160" height="90" data-prev="${escapeHtml(r.id)}"></canvas>
                <div style="flex:1; min-width:0;">
                  <label class="anim-switch"><input type="checkbox" ${r.on !== false ? 'checked' : ''} onchange="animSet('${escAttr(r.id)}','on',this.checked)"/> <b>${escapeHtml(r.name || 'Animación')}</b></label>
                  <div class="anim-grid">
                    <label>Segundos <input class="input-ctrl" type="number" min="3" max="60" value="${Number(r.secs || 8)}" onchange="animSet('${escAttr(r.id)}','secs',this.value)"/></label>
                    <label>Frecuencia <select class="input-ctrl" onchange="animSet('${escAttr(r.id)}','freq',this.value)">
                      <option value="1" ${Number(r.freq || 1) === 1 ? 'selected' : ''}>normal</option><option value="2" ${Number(r.freq) === 2 ? 'selected' : ''}>más seguido ×2</option><option value="3" ${Number(r.freq) === 3 ? 'selected' : ''}>mucho más ×3</option></select></label>
                  </div>
                </div>
              </div>
              <details class="anim-more"><summary>Horario, días y fechas</summary>
                <div class="anim-grid">
                  <label>Desde las <input class="input-ctrl" type="time" value="${escAttr(r.from || '')}" onchange="animSet('${escAttr(r.id)}','from',this.value)"/></label>
                  <label>Hasta las <input class="input-ctrl" type="time" value="${escAttr(r.to || '')}" onchange="animSet('${escAttr(r.id)}','to',this.value)"/></label>
                  <label>Desde el día <input class="input-ctrl" type="date" value="${escAttr(r.dateFrom || '')}" onchange="animSet('${escAttr(r.id)}','dateFrom',this.value)"/></label>
                  <label>Hasta el día <input class="input-ctrl" type="date" value="${escAttr(r.dateTo || '')}" onchange="animSet('${escAttr(r.id)}','dateTo',this.value)"/></label>
                </div>
                <div class="anim-days" data-days="${escapeHtml(r.id)}">${dayChips(r)}</div>
              </details>
              <div style="display:flex; gap:8px; margin-top:8px;">
                <button class="btn" type="button" onclick="animPreview('${escAttr(r.id)}')">▶ Ver</button>
                <button class="btn" type="button" onclick="animMove('${escAttr(r.id)}',-1)" aria-label="Subir">▲</button>
                <button class="btn" type="button" onclick="animMove('${escAttr(r.id)}',1)" aria-label="Bajar">▼</button>
                <button class="btn btn-red" type="button" style="margin-left:auto;" onclick="animDelete('${escAttr(r.id)}')">Borrar</button>
              </div>
              <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap; align-items:center;">
                <button class="btn" type="button" style="margin-left:auto;" onclick="animDownload('${escAttr(r.id)}')">⬇ Descargar</button>
                <button class="btn" type="button" onclick="animVideo('${escAttr(r.id)}')">📱 Video para celu</button>
              </div>
            </div>`).join('') : '<div class="pm-sub">No hay animaciones cargadas: la pantalla muestra las 3 incluidas.</div>'}
        </div>`;
    }
    function renderAnimsAdmin() {
      const tab = document.getElementById('tabPromos');
      if (!tab) return;
      let host = document.getElementById('animsAdmin');
      if (!host) {
        host = document.createElement('div');
        host.id = 'animsAdmin';
        Array.from(tab.children).forEach(ch => { ch.style.display = 'none'; ch.dataset.oldPromos = '1'; });
        tab.insertBefore(host, tab.firstChild);
      }
      animsEnsureIncluded();
      host.innerHTML = animsHtml();
      host.querySelectorAll('canvas[data-prev]').forEach(c => {
        const r = pasoAnims.find(x => x.id === c.dataset.prev);
        const spec = r && animSpecOf(r);
        if (!spec) return;
        const p = new PixelPlayer(c); p.setSpec(spec, { still: true });
      });
    }
    function animFind(id) { return pasoAnims.find(r => r.id === id); }
    function animSet(id, key, val) {
      const r = animFind(id); if (!r) return;
      if (key === 'secs') val = Math.max(3, Math.min(60, Math.round(Number(val) || 8)));
      if (key === 'freq') val = Math.max(1, Math.min(3, Number(val) || 1));
      r[key] = val; r.upd = Date.now();
      saveData(ANIMS_KEY, pasoAnims);
      try { pushToCloud(); } catch (e) {}
      if (key === 'on') renderAnimsAdmin();
    }
    function animDaysChange(id) {
      const box = document.querySelector(`.anim-days[data-days="${CSS.escape(id)}"]`);
      if (!box) return;
      const days = Array.from(box.querySelectorAll('input')).filter(i => i.checked).map(i => i.dataset.day);
      animSet(id, 'days', days.length === 7 ? [] : days);
    }
    function animToggleAll(on) {
      config.animOn = !!on;
      saveData(KEYS.CONFIG, config);
      try { pushToCloud(); } catch (e) {}
      renderAnimsAdmin();
      showToast(on ? '✓ Animaciones prendidas' : 'Animaciones apagadas: las placas quedan quietas');
    }
    function animShuffleChange(on) { config.animShuffle = !!on; saveData(KEYS.CONFIG, config); try { pushToCloud(); } catch (e) {} }
    function animMove(id, dir) {
      const list = pasoAnims.slice().sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
      const i = list.findIndex(r => r.id === id), j = i + dir;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      list.forEach((r, k) => { r.order = k; });
      animsSave();
    }
    function animDelete(id) {
      const r = animFind(id); if (!r) return;
      pasoConfirm({
        title: `¿Borrar "${r.name || 'la animación'}"?`,
        text: 'Deja de mostrarse en la pantalla del cliente de todas las cajas.',
        okText: 'Sí, borrar', cancelText: 'No', danger: true,
        onOk: () => { const k = pasoAnims.findIndex(x => x.id === id); if (k >= 0) pasoAnims.splice(k, 1); animsSave(); }
      });
    }
    let animPreviewPlayer = null;
    function animPreview(id, specOverride, title) {
      const r = id ? animFind(id) : null;
      const spec = specOverride || (r && animSpecOf(r));
      if (!spec) return;
      openPasoModal('animPreviewModal', '▶ ' + (title || (r && r.name) || spec.nombre || 'Animación'), '<canvas id="animPreviewCanvas" width="160" height="90" style="width:100%; image-rendering:pixelated; border-radius:8px; background:#000;"></canvas>', 720);
      if (animPreviewPlayer) animPreviewPlayer.stop();
      animPreviewPlayer = new PixelPlayer(document.getElementById('animPreviewCanvas'));
      animPreviewPlayer.setSpec(spec); animPreviewPlayer.start();
    }

    /* ---------- Subir un archivo (animación sola o paquete) ---------- */
    // Se aceptan SOLO datos: se revisa todo y se descarta lo que no está en el formato.
    const ANIM_LAYER_TYPES = new Set(['rect', 'lineas', 'estrellas', 'confeti', 'monedas', 'burbujas', 'texto', 'dibujo', 'ticket', 'barra', 'brillo']);
    const ANIM_MAX_FRAMES = 120, ANIM_MAX_TOTAL = 2 * 1024 * 1024;   // v28: 2 MB (la memoria chica ya no guarda las ventas)
    let animCleanWarn = [];
    function cleanColor(c) { return typeof c === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(c.trim()) ? c.trim() : null; }
    function cleanAnimSpec(a) {
      if (!a || typeof a !== 'object' || !Array.isArray(a.capas)) return null;
      const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
      if (a.capas.length > 40) animCleanWarn.push(`tiene ${a.capas.length} capas (se usan 40)`);
      const capas = a.capas.slice(0, 40).map(L => {
        if (!L || !ANIM_LAYER_TYPES.has(L.tipo)) return null;
        const out = { tipo: L.tipo };
        ['x', 'y', 'w', 'h', 'escala', 'cantidad', 'velocidad', 'cada', 'alternarCada', 'letras', 'ciclo', 'desde', 'hasta', 'cadaCuadro', 'alto', 'ancho', 'giro', 'segmentos', 'fase', 'tam', 'dura'].forEach(k => { if (L[k] !== undefined) out[k] = num(L[k], -500, 500, 0); });
        ['texto', 'dorso'].forEach(k => { if (L[k] !== undefined) out[k] = String(L[k]).slice(0, 40); });
        ['color', 'color2', 'sombra', 'fondo', 'borde', 'corte', 'agujero'].forEach(k => { const c = cleanColor(L[k]); if (c) out[k] = c; });
        ['centrado', 'escribir', 'nitido'].forEach(k => { if (L[k] !== undefined) out[k] = !!L[k]; });
        if (Array.isArray(L.colores)) out.colores = L.colores.map(cleanColor).filter(Boolean).slice(0, 8);
        if (Array.isArray(L.parpadeo)) out.parpadeo = L.parpadeo.map(cleanColor).filter(Boolean).slice(0, 6);
        if (Array.isArray(L.visible)) out.visible = L.visible.slice(0, 2).map(v => num(v, 0, 600, 0));
        if (Array.isArray(L.zonaX)) out.zonaX = L.zonaX.slice(0, 2).map(v => num(v, -20, 180, 0));
        if (Array.isArray(L.alternar)) out.alternar = L.alternar.slice(0, 8).map(x => ({ texto: String((x && x.texto) || '').slice(0, 40), ...(cleanColor(x && x.color) ? { color: cleanColor(x.color) } : {}) }));
        if (L.rebote && typeof L.rebote === 'object') out.rebote = { alto: num(L.rebote.alto, 0, 90, 8), velocidad: num(L.rebote.velocidad, 0, 20, 3), fase: num(L.rebote.fase, -10, 10, 0) };
        if (L.mover && typeof L.mover === 'object') out.mover = { vx: num(L.mover.vx, -200, 200, 0), vy: num(L.mover.vy, -200, 200, 0), vuelta: L.mover.vuelta !== false };
        if (L.subir && typeof L.subir === 'object') out.subir = { px: num(L.subir.px, 0, 90, 12), segundos: num(L.subir.segundos, 0.1, 30, 1) };
        // v28: "detalle": 2 = cuadraditos finos (menos pixelado): el dibujo puede tener el doble de filas y columnas.
        if (L.tipo === 'dibujo' && Number(L.detalle) === 2) out.detalle = 2;
        const dk = out.detalle === 2 ? 2 : 1;
        const rowsOk = (rows) => Array.isArray(rows) ? rows.slice(0, 90 * dk).map(r => String(r).slice(0, 160 * dk)) : null;
        if (L.filas) out.filas = rowsOk(L.filas);
        if (Array.isArray(L.cuadros)) {
          if (L.cuadros.length > ANIM_MAX_FRAMES) animCleanWarn.push(`un dibujo tiene ${L.cuadros.length} cuadros (se usan ${ANIM_MAX_FRAMES})`);
          out.cuadros = L.cuadros.slice(0, ANIM_MAX_FRAMES).map(rowsOk).filter(Boolean);
        }
        if (L.paleta && typeof L.paleta === 'object') { out.paleta = {}; Object.keys(L.paleta).slice(0, 30).forEach(k => { const c = cleanColor(L.paleta[k]); if (k.length === 1 && c) out.paleta[k] = c; }); }
        return out;
      }).filter(Boolean);
      if (!capas.length) return null;
      const spec = { nombre: String(a.nombre || 'Animación').slice(0, 50), segundos: num(a.segundos, 3, 60, 8), fps: num(a.fps, 4, 15, 12), fondo: cleanColor(a.fondo) || '#0b0b24', capas };
      if (Number(a.detalle) === 2) spec.detalle = 2;
      return spec;
    }
    function animsBytes() { return (pasoAnims || []).reduce((a, r) => a + String(r.data || '').length, 0); }
    function animKb(n) { return n >= 1024 * 1024 ? (n / 1048576).toFixed(2).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function animFileChosen(input) {
      const f = input.files && input.files[0];
      input.value = '';
      if (!f) return;
      if (f.size > 1500000) { showToast('El archivo es muy grande para animaciones (máx. 1,5 MB).', true); return; }
      const rd = new FileReader();
      rd.onload = () => {
        let data = null;
        try { data = JSON.parse(String(rd.result || '')); } catch (e) { showToast('Ese archivo no es una animación de Paso (no se pudo leer).', true); return; }
        const raw = Array.isArray(data && data.animaciones) ? data.animaciones : [data];
        animCleanWarn = [];
        const items = raw.map(a0 => {
          const a = pxUnpackSpec(a0);
          const spec = cleanAnimSpec(a);
          if (!spec) return null;
          const h = a.horario || {}, fe = a.fechas || {};
          const days = Array.isArray(a.dias) ? a.dias.map(d => String(d).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').slice(0, 3)).filter(d => DAY_KEYS.includes(d)) : [];
          const okTime = (v) => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : '';
          const okDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
          return { spec, secs: spec.segundos, freq: Math.max(1, Math.min(3, Number(a.frecuencia || 1))), from: okTime(h.desde), to: okTime(h.hasta), days, dateFrom: okDate(fe.desde), dateTo: okDate(fe.hasta) };
        }).filter(Boolean);
        if (!items.length) { showToast('No encontré animaciones válidas en ese archivo.', true); return; }
        const pkgName = String((data && (data.paquete || data.nombre)) || items[0].spec.nombre).slice(0, 50);
        const packed = items.map(it => JSON.stringify(pxPackSpec(it.spec)));
        const add = (replace) => {
          const keep = replace ? 0 : animsBytes();
          const extra = packed.reduce((a, s) => a + s.length, 0);
          if (keep + extra > ANIM_MAX_TOTAL) { showToast(`No entra: las animaciones ocuparían ${animKb(keep + extra)} (máximo ${animKb(ANIM_MAX_TOTAL)}). Borrá alguna o subí otras más cortas.`, true); return; }
          if (replace) pasoAnims.splice(0, pasoAnims.length);
          let ord = pasoAnims.reduce((m, r) => Math.max(m, Number(r.order || 0) + 1), 0);
          items.forEach((it, ii) => {
            pasoAnims.push({ id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: it.spec.nombre, pkg: pkgName, on: true, secs: it.secs, freq: it.freq, from: it.from, to: it.to, days: it.days, dateFrom: it.dateFrom, dateTo: it.dateTo, order: ord++, data: packed[ii], added: Date.now() });
          });
          if (data && data.orden === 'mezclado') config.animShuffle = true;
          config.animsSeeded = true;
          saveData(KEYS.CONFIG, config);
          animsSave();
          closePasoModal('animUploadModal');
          showToast(`✓ ${items.length} animaci${items.length === 1 ? 'ón cargada' : 'ones cargadas'}`);
        };
        const body = openPasoModal('animUploadModal', '⬆️ ' + pkgName, `
          <p class="pm-sub" style="margin-bottom:8px;">${items.length} animaci${items.length === 1 ? 'ón' : 'ones'} · ocupa${items.length === 1 ? '' : 'n'} ${animKb(packed.reduce((a, s) => a + s.length, 0))}. Así se ven:</p>
          ${animCleanWarn.length ? `<div class="cv-warn" style="margin-bottom:8px;">⚠️ Ojo: ${escapeHtml(animCleanWarn.slice(0, 3).join(' · '))}. Puede verse distinta a lo pensado.</div>` : ''}
          <canvas id="animUploadCanvas" width="160" height="90" style="width:100%; image-rendering:pixelated; border-radius:8px; background:#000;"></canvas>
          <div id="animUploadNames" class="pm-sub" style="margin:6px 0 12px;">${items.map((it, i) => `<a href="#" onclick="animUploadShow(${i}); return false;" style="color:#38bdf8; margin-right:10px;">${escapeHtml(it.spec.nombre)}</a>`).join('')}</div>
          ${pasoAnims.length ? `<div style="display:flex; gap:8px;"><button class="btn btn-lg" type="button" style="flex:1;" id="animAddBtn">Sumar a las que hay</button><button class="btn btn-green btn-lg" type="button" style="flex:1;" id="animReplaceBtn">Reemplazar las que hay</button></div>`
            : `<button class="btn btn-green btn-lg" type="button" style="width:100%;" id="animAddBtn">Cargar</button>`}`, 720);
        window.__animUploadItems = items;
        animUploadShow(0);
        const a1 = body.querySelector('#animAddBtn'), a2 = body.querySelector('#animReplaceBtn');
        if (a1) a1.onclick = () => add(false);
        if (a2) a2.onclick = () => add(true);
      };
      rd.readAsText(f);
    }
    function animUploadShow(i) {
      const it = (window.__animUploadItems || [])[i];
      const c = document.getElementById('animUploadCanvas');
      if (!it || !c) return;
      if (animPreviewPlayer) animPreviewPlayer.stop();
      animPreviewPlayer = new PixelPlayer(c); animPreviewPlayer.setSpec(it.spec); animPreviewPlayer.start();
    }

    // Al abrir la sección de Promos, se dibuja la lista nueva.
    if (typeof switchAdminTab === 'function') {
      const _baseSwitchAdminTab28 = switchAdminTab;
      switchAdminTab = function (tabId, btn) {
        const r = _baseSwitchAdminTab28(tabId, btn);
        if (tabId === 'tabPromos') { try { renderAnimsAdmin(); } catch (e) { console.error(e); } }
        if (tabId !== 'tabPromos' && animPreviewPlayer) { animPreviewPlayer.stop(); }
        return r;
      };
    }
