    /* =========================================================
       MOBILE CAMERA BARCODE SCANNER
       ========================================================= */
    let mobCamStream = null;
    let mobCamLoopTimer = null;
    let mobLastScannedCode = '';
    let mobLastScannedAt = 0;

    function handleCameraBarcodeScan(rawCode) {
      const cleanCode = String(rawCode || '').trim();
      if (!cleanCode) return;
      const prod = products.find(p => p.code.toLowerCase() === cleanCode.toLowerCase());
      if (!prod) {
        playBeep(false);
        openQuickNewBarcodeModal(cleanCode);
        return;
      }
      const addQty = consumeScanMultiplier();
      const existing = cart.find(item => item.code === prod.code);
      if (existing) {
        existing.qty += addQty;
      } else {
        cart.push({
          code: prod.code,
          name: prod.name,
          price: getEffectiveProductPrice(prod),
          qty: addQty
        });
      }
      qrActive = false;
      qrDisplayAmount = null;
      playBeep(true);
      renderCart();
      renderSelectedCustomerUI();
      broadcastState('CART_UPDATE');
      // Do NOT focus barcodeInput so on-screen keyboard stays hidden and camera stays visible
    }

    async function toggleMobileCameraScanner() {
      const box = document.getElementById('mobileCameraBox');
      if (!box) return;
      if (box.style.display === 'block') {
        stopMobileCameraScanner();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Este navegador no permite abrir la cámara', true);
        return;
      }
      try { document.getElementById('barcodeInput')?.blur(); } catch (e) {}
      const statusEl = document.getElementById('mobileCameraStatus');
      const videoEl = document.getElementById('mobileCameraVideo');
      box.style.display = 'block';
      if (statusEl) statusEl.textContent = 'Abriendo cámara trasera...';

      try {
        mobCamStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (videoEl) {
          videoEl.srcObject = mobCamStream;
          await videoEl.play();
        }
        const hasNativeDetector = ('BarcodeDetector' in window);
        const detector = hasNativeDetector
          ? new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'] })
          : null;

        if (statusEl) {
          statusEl.textContent = detector
            ? 'Cámara activa: apuntá al código (sin teclado al sumar).'
            : 'Cámara activa: si no lee automático, tocá el código o cargalo en el buscador.';
        }

        if (detector && videoEl) {
          mobCamLoopTimer = setInterval(async () => {
            if (!mobCamStream || videoEl.readyState < 2) return;
            try {
              const barcodes = await detector.detect(videoEl);
              if (barcodes && barcodes.length > 0) {
                const rawVal = String(barcodes[0].rawValue || '').trim();
                const nowMs = Date.now();
                if (rawVal && (rawVal !== mobLastScannedCode || (nowMs - mobLastScannedAt) > 1600)) {
                  mobLastScannedCode = rawVal;
                  mobLastScannedAt = nowMs;
                  handleCameraBarcodeScan(rawVal);
                  if (statusEl) statusEl.textContent = `✓ Escaneado: ${rawVal} — seguí apuntando`;
                }
              }
            } catch (e) {}
          }, 350);
        }
      } catch (err) {
        if (statusEl) {
          statusEl.textContent = 'No se pudo acceder a la cámara. Revisá permisos o usá el enlace HTTPS.';
        }
        showToast('No se pudo abrir la cámara en este dispositivo', true);
      }
    }

    function stopMobileCameraScanner() {
      if (mobCamLoopTimer) {
        clearInterval(mobCamLoopTimer);
        mobCamLoopTimer = null;
      }
      if (mobCamStream) {
        mobCamStream.getTracks().forEach(t => t.stop());
        mobCamStream = null;
      }
      const videoEl = document.getElementById('mobileCameraVideo');
      if (videoEl) videoEl.srcObject = null;
      const box = document.getElementById('mobileCameraBox');
      if (box) box.style.display = 'none';
    }

    let admProdCamStream = null;
    let admProdCamTimer = null;

    async function openAdminProdCamera() {
      const box = document.getElementById('adminProdCameraBox');
      if (!box) return;
      if (box.style.display === 'block') {
        stopAdminProdCamera();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Este navegador no permite abrir la cámara', true);
        return;
      }
      const statusEl = document.getElementById('adminProdCameraStatus');
      const videoEl = document.getElementById('adminProdCameraVideo');
      box.style.display = 'block';
      if (statusEl) statusEl.textContent = 'Abriendo cámara trasera...';

      try {
        admProdCamStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false
        });
        if (videoEl) {
          videoEl.srcObject = admProdCamStream;
          await videoEl.play();
        }
        const detector = ('BarcodeDetector' in window)
          ? new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'] })
          : null;

        if (statusEl) {
          statusEl.textContent = detector
            ? 'Apuntá al código para cargarlo en el campo...'
            : 'Cámara activa: si no lee automático, escribí o pegá el código.';
        }

        if (detector && videoEl) {
          admProdCamTimer = setInterval(async () => {
            if (!admProdCamStream || videoEl.readyState < 2) return;
            try {
              const barcodes = await detector.detect(videoEl);
              if (barcodes && barcodes.length > 0) {
                const rawVal = String(barcodes[0].rawValue || '').trim();
                if (rawVal) {
                  const codeInput = document.getElementById('prodCode');
                  if (codeInput) codeInput.value = rawVal;
                  playBeep(true);
                  showToast(`✓ Código leído: ${rawVal}`);
                  stopAdminProdCamera();
                  document.getElementById('prodName')?.focus();
                }
              }
            } catch (e) {}
          }, 350);
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = 'No se pudo acceder a la cámara. Revisá permisos.';
        showToast('No se pudo abrir la cámara', true);
      }
    }

    function stopAdminProdCamera() {
      if (admProdCamTimer) {
        clearInterval(admProdCamTimer);
        admProdCamTimer = null;
      }
      if (admProdCamStream) {
        admProdCamStream.getTracks().forEach(t => t.stop());
        admProdCamStream = null;
      }
      const videoEl = document.getElementById('adminProdCameraVideo');
      if (videoEl) videoEl.srcObject = null;
      const box = document.getElementById('adminProdCameraBox');
      if (box) box.style.display = 'none';
    }

  
