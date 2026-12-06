    /* =========================================================
       QUICK STOCK IMPORTER FROM SUPPLIER TEXT MESSAGE
       ========================================================= */
    let parsedQuickStockRows = [];

    function openQuickTextStockModal() {
      document.getElementById('quickStockRawInput').value = '';
      document.getElementById('quickStockPreviewList').innerHTML = '';
      document.getElementById('quickStockParsedSummary').textContent = 'Pegá un texto para ver los productos detectados.';
      parsedQuickStockRows = [];
      document.getElementById('quickTextStockModal').classList.add('open');
      setTimeout(() => document.getElementById('quickStockRawInput').focus(), 80);
    }

    function normalizeTextMatch(str) {
      return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function findBestProductMatch(rawDesc) {
      const normDesc = normalizeTextMatch(rawDesc);
      if (!normDesc || products.length === 0) return null;
      const tokens = normDesc.split(' ').filter(t => t.length > 1);

      let bestProd = null;
      let bestScore = 0;

      products.forEach(p => {
        const normName = normalizeTextMatch(p.name);
        const normSup = normalizeTextMatch(p.supplier);
        const normCat = normalizeTextMatch(p.category);
        const combined = `${normName} ${normSup} ${normCat}`.trim();

        let score = 0;
        if (normName.includes(normDesc) || normDesc.includes(normName)) {
          score += 50;
        }
        tokens.forEach(tok => {
          if (normName.includes(tok)) score += 12;
          else if (combined.includes(tok)) score += 5;
        });

        if (score > bestScore) {
          bestScore = score;
          bestProd = p;
        }
      });

      return bestScore > 0 ? bestProd : products[0];
    }

    function parseQuickStockText() {
      const raw = document.getElementById('quickStockRawInput')?.value || '';
      const previewEl = document.getElementById('quickStockPreviewList');
      const summaryEl = document.getElementById('quickStockParsedSummary');

      // Split by newlines or commas while keeping each item clean
      const chunks = raw
        .split(/[,\n]+/)
        .map(s => s.trim())
        .filter(Boolean);

      parsedQuickStockRows = [];

      chunks.forEach((chunk, idx) => {
        // Match leading quantity (e.g., "11 barra de cereal..." or "11x barra...")
        const match = chunk.match(/^(\d+)\s*[xX*]?\s+(.+)$/);
        const qty = match ? Number(match[1]) : 1;
        const desc = (match ? match[2] : chunk).replace(/[,;.]+$/, '').trim();
        if (!desc || qty <= 0) return;

        const matchedProd = findBestProductMatch(desc);
        parsedQuickStockRows.push({
          idx,
          qty,
          rawDesc: desc,
          matchedCode: matchedProd ? matchedProd.code : ''
        });
      });

      if (parsedQuickStockRows.length === 0) {
        previewEl.innerHTML = '';
        summaryEl.textContent = 'No se detectaron cantidades y productos todavía.';
        return;
      }

      summaryEl.textContent = `Detectados ${parsedQuickStockRows.length} ${parsedQuickStockRows.length === 1 ? 'renglón' : 'renglones'}. Verificá y confirmá:`;

      previewEl.innerHTML = parsedQuickStockRows.map((row, i) => {
        const optionsHtml = products.map(p => `
          <option value="${escAttr(p.code)}" ${p.code === row.matchedCode ? 'selected' : ''}>
            ${p.name} (Stock actual: ${p.stock})
          </option>
        `).join('');

        return `
          <div style="background:#050505; border:1px solid #27272a; border-radius:10px; padding:10px 12px; display:grid; grid-template-columns: 74px 1.1fr 1.4fr; gap:8px; align-items:center;">
            <div>
              <label style="font-size:0.7rem; color:#a1a1aa; display:block;">Unidades</label>
              <input type="number" class="input-ctrl" style="padding:6px 8px; text-align:center; font-weight:700;" value="${row.qty}" onchange="updateParsedRowQty(${i}, this.value)" />
            </div>
            <div style="min-width:0;">
              <label style="font-size:0.7rem; color:#a1a1aa; display:block;">Texto leído</label>
              <div style="font-size:0.84rem; color:#fde68a; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${escAttr(row.rawDesc)}">${escapeHtml(row.rawDesc)}</div>
            </div>
            <div>
              <label style="font-size:0.7rem; color:#a1a1aa; display:block;">Producto en sistema</label>
              <select class="input-ctrl" style="padding:6px 8px; font-size:0.82rem;" onchange="updateParsedRowProduct(${i}, this.value)">
                ${optionsHtml}
              </select>
            </div>
          </div>
        `;
      }).join('');
    }

    function updateParsedRowQty(i, val) {
      if (!parsedQuickStockRows[i]) return;
      parsedQuickStockRows[i].qty = Math.max(0, Number(val || 0));
    }

    function updateParsedRowProduct(i, code) {
      if (!parsedQuickStockRows[i]) return;
      parsedQuickStockRows[i].matchedCode = code;
    }

    function applyQuickTextStock() {
      if (!parsedQuickStockRows || parsedQuickStockRows.length === 0) {
        showToast('Primero pegá o escribí el listado de mercadería', true);
        return;
      }

      let appliedCount = 0;
      let totalUnitsAdded = 0;

      parsedQuickStockRows.forEach(row => {
        if (!row.matchedCode || row.qty <= 0) return;
        const prod = products.find(p => p.code === row.matchedCode);
        if (!prod) return;
        prod.stock = Number(prod.stock || 0) + Number(row.qty);
        recordStockMovement(prod.code, Number(row.qty), 'ingreso mercadería');
        if (prod.stock > Number(prod.minStock || 0)) {
          prod.alertedLow = false;
        }
        appliedCount++;
        totalUnitsAdded += Number(row.qty);
      });

      if (appliedCount === 0) {
        showToast('No hubo unidades para sumar', true);
        return;
      }

      saveData(KEYS.PRODUCTS, products);
      pushToCloud();
      renderFoldersAndProducts();
      renderQuickButtons();
      renderLowStockIndicators();
      closeModal('quickTextStockModal');
      showToast(`✓ Sumadas ${totalUnitsAdded} unidades en ${appliedCount} ${appliedCount === 1 ? 'producto' : 'productos'}`);
    }
