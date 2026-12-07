    /* =========================================================
       ADMIN PIN RECOVERY VIA TELEGRAM
       ========================================================= */
    function recoverPinViaTelegram() {
      const mobile = document.getElementById('mobileOwnerView')?.style.display === 'flex';
      startTelegramRecovery('pin', () => {
        if (mobile) finishMobileUnlock();
        else { closeModal('pinModal'); openAdminPanel(); }
      });
    }

    const ENTRY_UNLOCKED_SESSION_KEY = 'paso_pos_entry_unlocked_v1';
    let entrySessionUnlocked = false;

    function unlockEntrySession() {
      entrySessionUnlocked = true;
      try { sessionStorage.setItem(ENTRY_UNLOCKED_SESSION_KEY, '1'); } catch (e) {}
      closeModal('entryGateModal');
      if (document.getElementById('mobileOwnerView')?.style.display !== 'flex') {
        focusScanner();
      }
      showToast('✓ Acceso concedido');
    }

    function openEntryGateModal() {
      if (params.get('screen') === 'cliente') return;
      applyRecoveryButtons();
      const inp = document.getElementById('entryCodeInput');
      if (inp) inp.value = '';
      const modal = document.getElementById('entryGateModal');
      if (modal) modal.classList.add('open');
      if (!config.entryCodeHash) {
        // Primer uso en este equipo: hay que crear el código de acceso.
        openSecretSetup('entry', { forced: true, onDone: unlockEntrySession });
        return;
      }
      setTimeout(() => document.getElementById('entryCodeInput')?.focus(), 80);
    }

    function verifyEntryAccessCode() {
      const inp = document.getElementById('entryCodeInput');
      const entered = String(inp?.value || '').trim();
      if (isSecretLocked('entry')) { if (inp) inp.value = ''; return; }
      if (entered && checkEntryCode(entered)) {
        if (config.mustChangeEntry) {
          openSecretSetup('entry', { forced: true, onDone: unlockEntrySession });
          return;
        }
        unlockEntrySession();
      } else {
        playBeep(false);
        showToast('Código de acceso incorrecto', true);
        if (inp) {
          inp.value = '';
          inp.focus();
        }
      }
    }

    function lockEntryScreenNow() {
      entrySessionUnlocked = false;
      try { sessionStorage.removeItem(ENTRY_UNLOCKED_SESSION_KEY); } catch (e) {}
      openEntryGateModal();
      showToast('🔒 Caja bloqueada');
    }

    function recoverEntryCodeViaTelegram() {
      startTelegramRecovery('entry', unlockEntrySession);
    }

    function changeEntryAccessCode() {
      openSecretSetup('entry', { forced: false });
    }

    /* =========================================================
       INTERNAL BARCODE LABEL 50x30mm GENERATOR & THERMAL PRINT
       ========================================================= */
    let currentLabelPrice = 0;

    // Code 128B encoding table
    const CODE128_PATTERNS = [
      "212222","222122","222221","121223","121322","131222","122213","122312","132212","221213",
      "221312","231212","112232","122132","122231","113222","123122","123221","223211","221132",
      "221231","213212","223112","312131","311222","321122","321221","312212","322112","322211",
      "212123","212321","232121","111323","131123","131321","112313","132113","132311","211313",
      "231113","231311","112133","112331","132131","113123","113321","133121","313121","211331",
      "231131","213113","213311","213131","311123","311321","331121","312113","312311","332111",
      "314111","221411","431111","111224","111422","121124","121421","141122","141221","112214",
      "112412","122114","122411","142112","142211","241211","221114","413111","241112","134111",
      "111242","121142","121241","114212","124112","124211","411212","421112","421211","212141",
      "214121","412121","111143","111341","131141","114113","114311","411113","411311","113141",
      "114131","311141","411131","211412","211214","211232","2331112"
    ];

    function encodeCode128B(text) {
      const clean = String(text || '').replace(/[^ -~]/g, '') || '2001';
      const codes = [104]; // Start Code B
      let checksum = 104;
      for (let i = 0; i < clean.length; i++) {
        const val = clean.charCodeAt(i) - 32;
        codes.push(val);
        checksum += val * (i + 1);
      }
      codes.push(checksum % 103);
      codes.push(106); // Stop
      return codes.map(c => CODE128_PATTERNS[c] || '').join('');
    }

    function openLabelPrintModal(code) {
      const p = products.find(x => x.code === code);
      document.getElementById('lblCodeInput').value = p ? p.code : (code || String(2001 + products.length));
      document.getElementById('lblNameInput').value = p ? p.name : 'Producto Interno';
      document.getElementById('lblCopiesInput').value = '1';
      currentLabelPrice = p ? Number(p.price || 0) : 0;
      document.getElementById('lblPriceText').textContent = formatMoney(currentLabelPrice);
      document.getElementById('lblShowPriceChk').checked = currentLabelPrice > 0;
      renderLabel50x30Preview();
      document.getElementById('labelPrintModal').classList.add('open');
    }

    function generateNextInternalCode() {
      let candidate = 2001;
      while (products.some(p => String(p.code) === String(candidate))) {
        candidate++;
      }
      document.getElementById('lblCodeInput').value = String(candidate);
      renderLabel50x30Preview();
    }

    function drawLabel50x30OnCanvas(canvas, code, name, price, showPrice) {
      const ctx = canvas.getContext('2d');
      const W = canvas.width;
      const H = canvas.height;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#000000';
      ctx.textAlign = 'center';

      // Brand header
      ctx.font = 'bold 13px sans-serif';
      ctx.fillText('PASO · MINI MARKET', W / 2, 18);

      // Product name
      ctx.font = 'bold 16px sans-serif';
      const truncName = String(name || '').slice(0, 28);
      ctx.fillText(truncName, W / 2, 38);

      // Price if enabled
      let barTop = 48;
      if (showPrice && price > 0) {
        ctx.font = '900 20px sans-serif';
        ctx.fillText(formatMoney(price), W / 2, 60);
        barTop = 68;
      }

      // Code 128 bars
      const pattern = encodeCode128B(code);
      let totalModules = 0;
      for (let i = 0; i < pattern.length; i++) totalModules += Number(pattern[i]);
      const quietZone = 20;
      const usableW = W - quietZone * 2;
      const moduleW = Math.max(1.4, usableW / totalModules);
      const actualW = totalModules * moduleW;
      let x = (W - actualW) / 2;
      const barH = H - barTop - 26;

      for (let i = 0; i < pattern.length; i++) {
        const w = Number(pattern[i]) * moduleW;
        if (i % 2 === 0) {
          ctx.fillRect(x, barTop, w, barH);
        }
        x += w;
      }

      // Human readable code
      ctx.font = 'bold 15px monospace';
      ctx.fillText(String(code || '2001'), W / 2, H - 8);
    }

    function renderLabel50x30Preview() {
      const canvas = document.getElementById('label50x30Canvas');
      if (!canvas) return;
      const code = document.getElementById('lblCodeInput').value.trim() || '2001';
      const name = document.getElementById('lblNameInput').value.trim();
      const showPrice = document.getElementById('lblShowPriceChk').checked;
      drawLabel50x30OnCanvas(canvas, code, name, currentLabelPrice, showPrice);
    }

    function copyLabelCodeText() {
      const code = document.getElementById('lblCodeInput').value.trim();
      if (!code) return;
      navigator.clipboard?.writeText(code).then(() => {
        showToast(`✓ Código "${code}" copiado para pegar en tu app de etiquetas`);
      }).catch(() => {
        showToast(`Código: ${code}`);
      });
    }

    function printLabel50x30() {
      renderLabel50x30Preview();
      const canvas = document.getElementById('label50x30Canvas');
      const dataUrl = canvas.toDataURL('image/png');
      const copies = Math.max(1, Math.min(100, Number(document.getElementById('lblCopiesInput').value || 1)));
      const imgsHtml = Array.from({ length: copies }).map(() =>
        `<div class="lbl-page"><img src="${dataUrl}" /></div>`
      ).join('');

      const win = window.open('', 'PasoEtiqueta50x30', 'width=420,height=420');
      if (!win) {
        showToast('Permití ventanas emergentes para imprimir la etiqueta', true);
        return;
      }
      win.document.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <title>Etiqueta 50x30mm</title>
          <style>
            @page { size: 50mm 30mm; margin: 0; }
            html, body { margin: 0; padding: 0; background: #fff; }
            .lbl-page { width: 50mm; height: 30mm; display: flex; align-items: center; justify-content: center; page-break-after: always; }
            .lbl-page img { width: 48mm; height: 28mm; object-fit: contain; }
          </style>
        </head>
        <body>
          ${imgsHtml}
          <script>
            window.onload = function() { window.print(); setTimeout(function(){ window.close(); }, 400); };
          <\/script>
        </body>
        </html>
      `);
      win.document.close();
    }

    function openPinModal() {
      applyRecoveryButtons();
      if (!config.pinHash) {
        // Primer uso: crear el PIN de administrador.
        openSecretSetup('pin', { forced: true, onDone: openAdminPanel });
        return;
      }
      document.getElementById('pinInput').value = '';
      document.getElementById('pinModal').classList.add('open');
      setTimeout(() => document.getElementById('pinInput').focus(), 80);
    }

    function verifyPin() {
      const input = document.getElementById('pinInput');
      const entered = String(input?.value || '').trim();
      if (isSecretLocked('pin')) { if (input) input.value = ''; return; }
      if (checkAdminPin(entered)) {
        closeModal('pinModal');
        if (config.mustChangePin) openSecretSetup('pin', { forced: true, onDone: openAdminPanel });
        else openAdminPanel();
      } else {
        try { playBeep(false); } catch (e) {}
        showToast('PIN incorrecto', true);
        if (input) { input.value = ''; input.focus(); }
      }
    }

    function openAdminPanel() {
      // Mostrar el panel antes de renderizar sus secciones: un error aislado
      // en una tabla no debe dejar al usuario sin respuesta al ingresar el PIN.
      document.getElementById('adminModal').classList.add('open');
      try { renderFoldersAndProducts(); } catch (e) { console.error('Error cargando productos del panel', e); }
      try { renderSales('shift'); } catch (e) { console.error('Error cargando ventas del panel', e); }
      try { renderBusinessSummary(); } catch (e) { console.error('Error cargando resumen del negocio', e); }
      try { renderAdminCustomers(); } catch (e) { console.error('Error cargando clientes del panel', e); }
      try { renderAdminPromos(); } catch (e) { console.error('Error cargando promociones del panel', e); }
      document.getElementById('pesosPerPointInput').value = config.pesosPerPoint || 100;
      if (document.getElementById('chanceStepPesosInput')) {
        document.getElementById('chanceStepPesosInput').value = config.chanceStepPesos !== undefined ? config.chanceStepPesos : 10000;
        const hm = document.getElementById('chanceHintMaxInput');
        if (hm) hm.value = config.chanceHintMax !== undefined ? config.chanceHintMax : 2000;
      }
      if (document.getElementById('birthdayMinSpendInput')) {
        document.getElementById('birthdayMinSpendInput').value = config.birthdayMinMonthlySpend !== undefined ? config.birthdayMinMonthlySpend : 30000;
      }
      document.getElementById('waBusinessPhoneInput').value = config.waBusinessPhone || '';
      try { fillMessageTemplateInputs(); } catch (e) {}
      try { fillBirthdayGiftInputs(); } catch (e) {}
      try { fillPrizePlanInputs(); renderClubWinners(); } catch (e) {}
      document.getElementById('waMinDeliveryInput').value = config.waMinDelivery || 10000;
      document.getElementById('mpAliasInput').value = config.mpAlias || '';
      if (document.getElementById('deviceNameInput')) document.getElementById('deviceNameInput').value = config.deviceName || '';
      if (document.getElementById('pointEnabledInput')) document.getElementById('pointEnabledInput').checked = Boolean(config.pointEnabled);
      if (document.getElementById('mpAutoEnabledInput')) {
        document.getElementById('mpAutoEnabledInput').checked = Boolean(config.mpAutoEnabled);
      }
      if (document.getElementById('mpFnUrlInput')) {
        document.getElementById('mpFnUrlInput').value = config.mpFnUrl || '';
      }
      fillFirebaseAuthInputs({ url: 'firebaseUrlInput', apiKey: 'firebaseApiKeyInput', email: 'firebaseEmailInput', pass: 'firebasePasswordInput' });
      document.getElementById('tgBotTokenInput').value = config.tgBotToken || '';
      document.getElementById('tgChatIdInput').value = config.tgChatId || '';
    }

    function switchAdminTab(tabId, btnEl) {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btnEl.classList.add('active');
      document.getElementById(tabId).classList.add('active');
      if (tabId === 'tabCustomers') renderAdminCustomers();
      if (tabId === 'tabRotation') renderBusinessSummary(activeBusinessSummaryDays || 7);
      if (tabId === 'tabRestock') renderRestockSuggestions();
    }

    /* =========================================================
       EXPORT CATALOG FOR WHATSAPP (CSV, WITHOUT PRODUCT PHOTOS)
       ========================================================= */
    function exportCatalogForWhatsapp() {
      const list = selectedCodes.size > 0
        ? products.filter(p => selectedCodes.has(p.code))
        : getFilteredProducts();
      if (list.length === 0) { showToast('No hay productos para exportar', true); return; }
      const rows = [['Codigo', 'Nombre', 'Proveedor', 'Subcategoria', 'Precio_ARS', 'Stock']];
      list.forEach(p => rows.push([p.code, `"${String(p.name || '').replace(/"/g, '""')}"`, `"${String(p.supplier || '').replace(/"/g, '""')}"`, `"${String(p.category || '').replace(/"/g, '""')}"`, p.price, p.stock]));
      const csv = rows.map(r => r.join(',')).join('\n');
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const aCsv = document.createElement('a'); aCsv.href = url;
      aCsv.download = `Catalogo_WhatsApp_Paso_${localDateStamp()}.csv`;
      document.body.appendChild(aCsv); aCsv.click(); document.body.removeChild(aCsv);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`✓ Exportados ${list.length} productos en CSV`);
    }
