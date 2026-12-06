    /* =========================================================
       WHATSAPP ORDERS (MIN $10.000 FOR DELIVERY)
       ========================================================= */
    function openWhatsappOrderModal() {
      if (cart.length === 0) {
        showToast('Primero escaneá o agregá los productos del pedido en la caja', true);
        return;
      }
      renderWhatsappOrderPreview();
      document.getElementById('whatsappOrderModal').classList.add('open');
    }

    function renderWhatsappOrderPreview() {
      const mode = document.getElementById('waDeliveryMode')?.value || 'envio';
      const addr = (document.getElementById('waCustomerAddress')?.value || '').trim();
      const minDelivery = Number(config.waMinDelivery || 10000);
      const total = getCartTotal();
      const statusEl = document.getElementById('waMinimumStatus');
      const areaEl = document.getElementById('waOrderTextArea');

      if (mode === 'envio') {
        if (total >= minDelivery) {
          statusEl.style.background = 'rgba(16,185,129,0.14)';
          statusEl.style.color = '#34d399';
          statusEl.textContent = `✓ Cumple mínimo de envío (${formatMoney(minDelivery)}). Total: ${formatMoney(total)}`;
        } else {
          const faltan = minDelivery - total;
          statusEl.style.background = 'rgba(239,68,68,0.16)';
          statusEl.style.color = '#fca5a5';
          statusEl.textContent = `⚠️ Faltan ${formatMoney(faltan)} para alcanzar el mínimo de envío (${formatMoney(minDelivery)})`;
        }
      } else {
        statusEl.style.background = 'rgba(0,158,227,0.16)';
        statusEl.style.color = '#38bdf8';
        statusEl.textContent = `🏪 Retiro en local sin monto mínimo · Total: ${formatMoney(total)}`;
      }

      const lines = [
        `*PEDIDO PASO — BEBIDAS Y MINI MARKET*`,
        mode === 'envio' ? `🛵 Modalidad: Envío con cadete (Mín. ${formatMoney(minDelivery)})` : `🏪 Modalidad: Retiro en local`,
        addr ? `📍 Cliente / Dirección: ${addr}` : '',
        `------------------`
      ];

      cart.forEach(item => {
        lines.push(`• ${item.qty}x ${item.name} — ${formatMoney(item.price * item.qty)}`);
      });

      lines.push(`------------------`);
      lines.push(`*TOTAL MERCADERÍA: ${formatMoney(total)}*`);
      if (mode === 'envio') {
        lines.push(total >= minDelivery ? `(Envío a coordinar con cadete)` : `(AVISO: No alcanza el mínimo de ${formatMoney(minDelivery)} para envío)`);
      }

      if (areaEl) areaEl.value = lines.filter(Boolean).join('\n');
    }

    function copyWhatsappOrderText() {
      const txt = document.getElementById('waOrderTextArea')?.value || '';
      if (!txt) return;
      navigator.clipboard?.writeText(txt).then(() => {
        showToast('✓ Pedido copiado para pegar en WhatsApp');
      }).catch(() => {
        showToast('Seleccioná y copiá el texto del recuadro');
      });
    }

    function sendWhatsappOrderLink() {
      const txt = encodeURIComponent(document.getElementById('waOrderTextArea')?.value || '');
      const phone = String(config.waBusinessPhone || '').replace(/\D/g, '');
      const url = phone ? `https://wa.me/${phone}?text=${txt}` : `https://wa.me/?text=${txt}`;
      window.open(url, '_blank');
    }

    function loadOrderItemsToCashierCart() {
      closeModal('whatsappOrderModal');
      renderCart();
      showToast('Pedido listo en caja para cobrar y descontar stock');
      focusScanner();
    }

    function saveWhatsappConfig() {
      config.waBusinessPhone = String(document.getElementById('waBusinessPhoneInput')?.value || '').replace(/\D/g, '');
      const minVal = Number(document.getElementById('waMinDeliveryInput')?.value || 10000);
      config.waMinDelivery = minVal > 0 ? minVal : 10000;
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      showToast('✓ Configuración de WhatsApp y envío guardada');
    }
