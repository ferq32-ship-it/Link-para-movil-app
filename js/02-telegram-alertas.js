    /* =========================================================
       TELEGRAM LOW-STOCK AUTOMATIC ALERTS
       ========================================================= */
    async function sendTelegramMessage(text) {
      const token = (config.tgBotToken || '').trim();
      const chatId = (config.tgChatId || '').trim();
      if (!token || !chatId) return false;
      try {
        const res = await fetchT(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text })
        });
        return res.ok;
      } catch (e) {
        return false;
      }
    }

    async function checkAndNotifyLowStock(soldItems) {
      let anyNewAlert = false;
      const lines = [];

      soldItems.forEach(item => {
        const prod = products.find(p => p.code === item.code);
        if (!prod) return;
        const min = Number(prod.minStock || 0);
        if (min > 0 && prod.stock <= min && !prod.alertedLow) {
          prod.alertedLow = true;
          anyNewAlert = true;
          lines.push(`• ${prod.name}: quedan ${prod.stock} un. (Mínimo: ${min}) [${prod.supplier}]`);
        }
      });

      if (anyNewAlert) {
        saveData(KEYS.PRODUCTS, products);
        if (config.tgBotToken && config.tgChatId) {
          const msg = `⚠️ ALERTA DE STOCK BAJO — Paso Minimercado\n\n${lines.join('\n')}`;
          sendTelegramMessage(msg);
        }
      }
    }

    async function testTelegramAlert() {
      const token = document.getElementById('tgBotTokenInput')?.value.trim() || config.tgBotToken;
      const chatId = document.getElementById('tgChatIdInput')?.value.trim() || config.tgChatId;
      if (!token || !chatId) {
        showToast('Completá el Bot Token y el Chat ID de Telegram primero', true);
        return;
      }
      config.tgBotToken = token;
      config.tgChatId = chatId;
      saveData(KEYS.CONFIG, config);
      const ok = await sendTelegramMessage('✅ Prueba exitosa: Paso Bebidas y Mini Market conectado a tu celular.');
      if (ok) showToast('✓ Mensaje de prueba enviado a tu Telegram');
      else showToast('Error al enviar a Telegram. Verificá Token y Chat ID.', true);
    }
