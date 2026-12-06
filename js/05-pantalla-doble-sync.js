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
        customerInfo: cust ? {
          name: cust.name,
          dni: cust.dni,
          points: cust.points,
          earnedNow
        } : null,
        extra,
        config,
        promos,
        timestamp: Date.now()
      };
      saveData(KEYS.LIVE_STATE, payload);
      if (channel) channel.postMessage(payload);
    }

    // Un solo contexto de audio para todos los pitidos: crear uno por escaneo demora y termina trabando el sonido.
    let beepCtx = null;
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

    function escAttr(str) {
      return String(str || '').replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/"/g, '&quot;');
    }

    function getLowStockProducts() {
      return products.filter(p => Number(p.minStock || 0) > 0 && Number(p.stock) <= Number(p.minStock));
    }

    let lastShownLowStockKey = '';

    function renderLowStockIndicators() {
      const lows = getLowStockProducts();
      const banner = document.getElementById('adminLowStockBanner');
      const bannerText = document.getElementById('adminLowStockBannerText');
      if (banner && bannerText) {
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

      if (discreetBox && discreetText) {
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

    function renderQrInto(containerEl, textOrImage) {
      containerEl.innerHTML = '';
      if (config.mpQrImage) {
        const img = document.createElement('img');
        img.src = config.mpQrImage;
        img.alt = 'QR Mercado Pago';
        containerEl.appendChild(img);
        return;
      }
      const canvas = document.createElement('canvas');
      canvas.width = 215;
      canvas.height = 215;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 215, 215);
      ctx.fillStyle = '#050505';

      const size = 25;
      const cell = Math.floor(180 / size);
      const offset = 17;

      function drawFinder(r, c) {
        ctx.fillRect(offset + c * cell, offset + r * cell, 7 * cell, 7 * cell);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(offset + (c + 1) * cell, offset + (r + 1) * cell, 5 * cell, 5 * cell);
        ctx.fillStyle = '#050505';
        ctx.fillRect(offset + (c + 2) * cell, offset + (r + 2) * cell, 3 * cell, 3 * cell);
      }

      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      let hash = 0;
      const seedStr = String(textOrImage || 'paso.minimarket.mp');
      for (let i = 0; i < seedStr.length; i++) {
        hash = ((hash << 5) - hash) + seedStr.charCodeAt(i);
        hash |= 0;
      }

      for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
          const inTL = r < 8 && c < 8;
          const inTR = r < 8 && c >= size - 8;
          const inBL = r >= size - 8 && c < 8;
          if (inTL || inTR || inBL) continue;
          const v = Math.abs(Math.sin((r * 31 + c * 17 + hash) * 0.73));
          if (v > 0.48) {
            ctx.fillRect(offset + c * cell, offset + r * cell, cell - 1, cell - 1);
          }
        }
      }

      containerEl.appendChild(canvas);
      const caption = document.createElement('div');
      caption.style.fontSize = '0.76rem';
      caption.style.fontWeight = '700';
      caption.style.marginTop = '5px';
      caption.style.color = '#050505';
      caption.textContent = 'Alias: ' + (config.mpAlias || 'paso.minimarket.mp');
      containerEl.appendChild(caption);
    }
