    /* =========================================================
       DUAL SCREEN REAL-TIME SYNC
       ========================================================= */
    const channel = ('BroadcastChannel' in window) ? new BroadcastChannel('paso_pos_channel') : null;

    function broadcastState(eventType = 'UPDATE', extra = {}) {
      const cust = getSelectedCustomer();
      const earnedNow = calculateEarnedPoints(getCartTotal());
      const payload = {
        eventType,
        cart,
        qrActive,
        qrDisplayAmount,
        mpQrPayload: activeMpQrPayload,
        mpPending,
        cardActive: (typeof cardActive !== 'undefined') ? cardActive : false,
        cardAmount: (typeof cardAmount !== 'undefined') ? cardAmount : 0,
        customerInfo: cust ? {
          name: cust.name,
          firstName: cust.firstName || String(cust.name || '').trim().split(/\s+/)[0] || '',
          dni: cust.dni,
          points: cust.points,
          chances: (typeof chancesFor === 'function') ? chancesFor(cust, localYM(new Date())) : Number(cust.chances || 0),
          earnedNow,
          chanceNeed: chanceNeedFor(getCartTotal(), cust),
          ...((typeof canjesForScreen === 'function') ? canjesForScreen(cust) : {})
        } : null,
        extra,
        // La config y las promos NO viajan en cada escaneo (pesan mucho por las fotos): la pantalla del
        // cliente las lee de este mismo navegador y se entera sola cuando cambian.
        timestamp: Date.now()
      };
      saveData(KEYS.LIVE_STATE, payload);
      if (channel) channel.postMessage(payload);
    }

    // Un solo contexto de audio para todos los pitidos: crear uno por escaneo demora y termina trabando el sonido.
    let beepCtx = null;
    // Se prepara con el primer toque o tecla (el navegador no deja antes), así el primer producto suena al instante.
    function warmBeep() {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!beepCtx) beepCtx = new AC();
        if (beepCtx.state === 'suspended') beepCtx.resume();
        if (!beepCtx._warm) {
          beepCtx._warm = true;
          const osc = beepCtx.createOscillator(), gain = beepCtx.createGain();
          gain.gain.value = 0;
          osc.connect(gain); gain.connect(beepCtx.destination);
          osc.start(); osc.stop(beepCtx.currentTime + 0.02);
        }
      } catch (e) {}
    }
    ['pointerdown', 'keydown'].forEach(ev => document.addEventListener(ev, warmBeep, { capture: true, passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && beepCtx && beepCtx.state === 'suspended') { try { beepCtx.resume(); } catch (e) {} } });
    function playBeep(ok = true) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        if (!beepCtx) beepCtx = new AC();
        const ctx = beepCtx;
        if (ctx.state === 'suspended') ctx.resume();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = ok ? 'sine' : 'sawtooth';
        osc.frequency.value = ok ? 920 : 240;
        gain.gain.value = 0.08;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + (ok ? 0.09 : 0.22));
        osc.onended = () => { try { osc.disconnect(); gain.disconnect(); } catch (e) {} };
      } catch (e) {}
    }

    function showToast(msg, isError = false) {
      const el = document.getElementById('toastMsg');
      el.textContent = msg;
      el.className = 'toast show' + (isError ? ' error' : '');
      clearTimeout(el._timer);
      el._timer = setTimeout(() => { el.classList.remove('show'); }, 2800);
    }

    function formatMoney(num) {
      return '$ ' + Number(num || 0).toLocaleString('es-AR');
    }

    // Para poner un texto dentro de onclick="fn('…')": primero se protege para JavaScript y después para HTML.
    // (v30: también &, < y >, si no "&#39;" se convertía en una comilla y cortaba el texto.)
    function escAttr(str) {
      return String(str == null ? '' : str)
        .replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n|\r|\u2028|\u2029/g, ' ')
        .replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function getLowStockProducts() {
      return products.filter(p => Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock));
    }

    let lastShownLowStockKey = '';

    function renderLowStockIndicators() {
      const lows = getLowStockProducts();
      const banner = document.getElementById('adminLowStockBanner');
      const bannerText = document.getElementById('adminLowStockBannerText');
      if (banner && bannerText && !banner.dataset.off) {
        if (lows.length > 0) {
          banner.style.display = 'flex';
          bannerText.textContent = `⚠️ Atención: ${lows.length} ${lows.length === 1 ? 'producto tiene' : 'productos tienen'} stock por debajo del mínimo.`;
        } else {
          banner.style.display = 'none';
        }
      }

      const badge = document.getElementById('cashierLowCountBadge');
      const discreetBox = document.getElementById('cashierDiscreetAlert');
      const discreetText = document.getElementById('cashierDiscreetAlertText');

      if (badge) {
        if (lows.length > 0) {
          badge.style.display = 'inline-block';
          badge.textContent = lows.length;
        } else {
          badge.style.display = 'none';
        }
      }

      if (discreetBox && discreetText && !discreetBox.dataset.off) {
        if (lows.length === 0) {
          discreetBox.style.display = 'none';
          lastShownLowStockKey = '';
        } else {
          const first = lows[0];
          const keyNow = lows.map(x => `${x.code}:${x.stock}`).join('|');
          if (lows.length === 1) {
            discreetText.textContent = `📦 Quedan solamente ${first.stock} ${Number(first.stock) === 1 ? 'unidad' : 'unidades'} de ${first.name}.`;
          } else {
            discreetText.textContent = `📦 Hay ${lows.length} productos con poco stock (ej: ${first.name}, quedan ${first.stock}).`;
          }
          if (keyNow !== lastShownLowStockKey) {
            lastShownLowStockKey = keyNow;
            discreetBox.style.display = 'block';
            clearTimeout(discreetBox._hideTimer);
            discreetBox._hideTimer = setTimeout(() => {
              discreetBox.style.display = 'none';
            }, 9000);
          }
        }
      }

      if (document.getElementById('cashierStockModal')?.classList.contains('open')) {
        renderCashierLowStockModalList();
      }
    }

    function openCashierStockModal() {
      renderCashierLowStockModalList();
      document.getElementById('cashierStockModal').classList.add('open');
    }

    function renderCashierLowStockModalList() {
      const lows = getLowStockProducts();
      const wrap = document.getElementById('cashierLowStockList');
      if (!wrap) return;
      if (lows.length === 0) {
        wrap.innerHTML = `<div style="text-align:center; color:#a1a1aa; padding:24px; background:#050505; border-radius:10px; border:1px solid #27272a;">Todo el stock está por encima del mínimo.</div>`;
        return;
      }
      wrap.innerHTML = lows.map(p => `
        <div style="background:#050505; border:1px solid rgba(245,158,11,0.35); border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <div>
            <strong style="font-size:0.95rem; color:#ffffff;">${escapeHtml(p.name)}</strong>
            <div style="font-size:0.78rem; color:#a1a1aa; margin-top:2px;">${p.supplier || ''} › ${p.category || ''} · Mínimo: ${p.minStock}</div>
          </div>
          <span class="badge badge-low" style="font-size:0.86rem; padding:5px 10px;">
            Quedan ${p.stock} ${Number(p.stock) === 1 ? 'unidad' : 'unidades'}
          </span>
        </div>
      `).join('');
    }

    // ¿Es el texto de un QR de Mercado Pago (con el monto adentro)?
    function isMpQrPayload(t) {
      return typeof t === 'string' && /^000201/.test(t);
    }

    // Dibuja el QR: el de Mercado Pago con el monto (real), o si no hay, la foto del QR fijo del local.
    // Nunca dibuja un QR "de mentira": si no hay nada configurado, lo dice.
    function renderQrInto(containerEl, payload) {
      if (!containerEl) return;
      containerEl.innerHTML = '';
      if (isMpQrPayload(payload)) {
        try {
          containerEl.appendChild(PasoQR.toCanvas(payload, 360));
          return;
        } catch (e) { console.error('QR:', e); }
      }
      if (payload === 'loading') {
        const d = document.createElement('div');
        d.className = 'qr-missing';
        d.textContent = '⏳ Generando QR con el monto...';
        containerEl.appendChild(d);
        return;
      }
      if (config.mpQrImage) {
        const img = document.createElement('img');
        img.src = config.mpQrImage;
        img.alt = 'QR Mercado Pago';
        containerEl.appendChild(img);
      } else {
        const d = document.createElement('div');
        d.className = 'qr-missing';
        d.textContent = 'No hay QR cargado. Subí la foto de tu QR de Mercado Pago en Ajustes.';
        containerEl.appendChild(d);
      }
      if ((config.mpAlias || '').trim()) {
        const a = document.createElement('div');
        a.className = 'qr-alias';
        a.textContent = 'Alias: ' + config.mpAlias.trim();
        containerEl.appendChild(a);
      }
    }
