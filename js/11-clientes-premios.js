    /* =========================================================
       CUSTOMERS, POINTS & REWARDS
       ========================================================= */
    function savePointsRule() {
      const val = Number(document.getElementById('pesosPerPointInput').value);
      if (!val || val <= 0) {
        showToast('Ingresá un monto en pesos válido (ej: 100)', true);
        return;
      }
      const chanceStep = Number(document.getElementById('chanceStepPesosInput')?.value || 10000);
      const bdayMin = Number(document.getElementById('birthdayMinSpendInput')?.value || 30000);
      config.pesosPerPoint = val;
      config.chanceStepPesos = chanceStep >= 0 ? chanceStep : 10000;
      const hintRaw = document.getElementById('chanceHintMaxInput')?.value;
      if (hintRaw !== undefined) { const hm = Number(hintRaw); config.chanceHintMax = hm >= 0 ? Math.round(hm) : 2000; }
      config.birthdayMinMonthlySpend = bdayMin >= 0 ? bdayMin : 30000;
      saveData(KEYS.CONFIG, config);
      pushToCloud();
      renderSelectedCustomerUI();
      renderUpcomingBirthdaysBox();
      showToast(`✓ Regla guardada: 1 pto / $${val} · 1 chance / $${config.chanceStepPesos} · Mín. cumple ${formatMoney(config.birthdayMinMonthlySpend)}`);
    }

    function adjustCustomerChances(dni, delta) {
      const c = customers.find(x => String(x.dni) === String(dni));
      if (!c) return;
      rolloverCustomerChances(c);
      c.chances = Math.max(0, Number(c.chances || 0) + Number(delta || 0));
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      renderAdminCustomers();
    }

    // Desde la v18 las chances se reinician solas al empezar cada mes (con la chance gratis).
    function resetAllCustomerChances() {
      showToast('Las chances se reinician solas el día 1 de cada mes, con 1 chance gratis para cada socio.');
    }

    let lastDrawnRaffleWinners = [];
    let raffleAnimTimer = null;
    let raffleSparksAnimId = null;

    function playSlotTickSound(finalLock = false) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = finalLock ? 'triangle' : 'square';
        osc.frequency.value = finalLock ? 660 : 320;
        gain.gain.value = finalLock ? 0.08 : 0.03;
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + (finalLock ? 0.14 : 0.035));
      } catch (e) {}
    }

    function runSimpleSparksOverlay(canvasId, durationMs = 3500) {
      if (raffleSparksAnimId) {
        cancelAnimationFrame(raffleSparksAnimId);
        raffleSparksAnimId = null;
      }
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const startTs = performance.now();
      const bursts = [];

      function spawnBurst() {
        const cx = canvas.width * (0.2 + Math.random() * 0.6);
        const cy = canvas.height * (0.2 + Math.random() * 0.45);
        const palette = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#ffffff'];
        const col = palette[Math.floor(Math.random() * palette.length)];
        const sparks = [];
        for (let i = 0; i < 16; i++) {
          const ang = (Math.PI * 2 * i) / 16 + (Math.random() * 0.25);
          const spd = 1.6 + Math.random() * 3.4;
          sparks.push({ x: cx, y: cy, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, r: 2.5 + Math.random() * 2.5 });
        }
        bursts.push({ born: performance.now(), col, sparks });
      }

      spawnBurst();
      let lastSpawn = performance.now();

      function step(now) {
        const elapsed = now - startTs;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (elapsed < durationMs - 600 && now - lastSpawn > 550) {
          spawnBurst();
          lastSpawn = now;
        }
        for (let b = bursts.length - 1; b >= 0; b--) {
          const age = now - bursts[b].born;
          const alpha = Math.max(0, 1 - age / 1100);
          if (alpha <= 0) {
            bursts.splice(b, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = bursts[b].col;
          ctx.fillStyle = bursts[b].col;
          ctx.lineWidth = 2;
          bursts[b].sparks.forEach(sp => {
            const px = sp.x + sp.vx * (age * 0.045);
            const py = sp.y + sp.vy * (age * 0.045) + 0.00018 * age * age;
            ctx.beginPath();
            ctx.moveTo(px - sp.r * 1.4, py);
            ctx.lineTo(px + sp.r * 1.4, py);
            ctx.moveTo(px, py - sp.r * 1.4);
            ctx.lineTo(px, py + sp.r * 1.4);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(px, py, sp.r * 0.6, 0, Math.PI * 2);
            ctx.fill();
          });
          ctx.restore();
        }
        if (elapsed < durationMs || bursts.length > 0) {
          raffleSparksAnimId = requestAnimationFrame(step);
        } else {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          raffleSparksAnimId = null;
        }
      }
      raffleSparksAnimId = requestAnimationFrame(step);
    }

    // Muestra el sorteo del mes (el que ya se hizo solo al cerrar el mes) o lo hace si todavía no se hizo.
    // redo = true: rehacer (solo si no se entregó ningún premio de ese sorteo).
    function runWeightedMonthlyRaffle(redo) {
      const box = document.getElementById('monthlyRaffleResultsBox');
      if (!box) return;
      if (raffleAnimTimer) {
        clearTimeout(raffleAnimTimer);
        raffleAnimTimer = null;
      }
      const ymTarget = raffleTargetYm();
      let winners;
      if (!redo && raffleWinnersOf(ymTarget).length) {
        winners = raffleWinnersForShow(ymTarget);
      } else {
        const curYm = localYM(new Date());
        if (!redo && ymTarget === curYm && !confirm('El sorteo de ' + formatMonthLabelEs(curYm) + ' se hace solo el día 1 del mes que viene.\n\nSi sorteás ahora, estos ganadores quedan como los oficiales del mes. ¿Sortear igual?')) return;
        const drawInfo = getRafflePoolForDraw();
        if (!drawInfo) return;
        const pool = drawInfo.pool;
        if (pool.length === 0) {
          box.innerHTML = `<span style="color:#fca5a5;">⚠️ No hay socios con chances en ${escapeHtml(formatMonthLabelEs(drawInfo.ym))}.</span>`;
          return;
        }
        winners = drawRaffleWinners(pool);
        try { recordRaffleWinners(winners, drawInfo.ym); } catch (e) {}
      }
      const namePool = customers.map(c => c.name || 'Cliente').filter(Boolean);
      lastDrawnRaffleWinners = winners;
      const medals = ['🥇 1.er Lugar', '🥈 2.do Lugar', '🥉 3.er Lugar'];
      const lockedWinners = [];

      function drawRaffleBox(spinningText = '', activeSlotIdx = -1) {
        const slotsHtml = medals.map((mLabel, idx) => {
          const locked = lockedWinners[idx];
          if (locked) {
            return `
              <div style="background:#08070d; border:1px solid rgba(196,181,253,0.45); border-radius:10px; padding:10px 12px;">
                <div style="font-size:0.78rem; font-weight:800; color:#c4b5fd;">${mLabel}</div>
                <div style="font-size:1rem; font-weight:800; color:#ffffff; margin-top:2px;">${escapeHtmlLite(locked.cust.name)}</div>
                <div style="font-size:0.78rem; color:#fbbf24; margin-top:2px;">
                  DNI ${escapeHtmlLite(locked.cust.dni)} · <strong>${locked.chances} chances</strong> (${locked.pctShare}% del pozo)
                </div>
              </div>
            `;
          }
          if (idx === activeSlotIdx) {
            return `
              <div style="background:#171226; border:1.5px solid #f59e0b; border-radius:10px; padding:10px 12px;">
                <div style="font-size:0.78rem; font-weight:800; color:#fbbf24;">${mLabel} · TAC...</div>
                <div style="font-size:1.05rem; font-weight:900; color:#fde68a; margin-top:2px; letter-spacing:0.02em;">${escapeHtmlLite(spinningText)}</div>
                <div style="font-size:0.74rem; color:#a1a1aa; margin-top:2px;">Girando bolillero...</div>
              </div>
            `;
          }
          return `
            <div style="background:#08070d; border:1px dashed #27272a; border-radius:10px; padding:10px 12px; opacity:0.65;">
              <div style="font-size:0.78rem; font-weight:700; color:#a1a1aa;">${mLabel}</div>
              <div style="font-size:0.92rem; font-weight:700; color:#71717a; margin-top:2px;">Esperando turno...</div>
            </div>
          `;
        }).join('');

        box.innerHTML = `
          <div style="position:relative;">
            <canvas id="raffleSparksCanvas" width="520" height="220" style="position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:4;"></canvas>
            <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap:10px; position:relative; z-index:2;">
              ${slotsHtml}
            </div>
          </div>
        `;
      }

      function spinDeceleratingSlot(slotIdx, onDone) {
        if (slotIdx >= winners.length) {
          onDone();
          return;
        }
        const target = winners[slotIdx];
        const totalSteps = 18;
        let step = 0;

        function tick() {
          step++;
          if (step >= totalSteps) {
            lockedWinners[slotIdx] = target;
            playSlotTickSound(true);
            drawRaffleBox('', -1);
            raffleAnimTimer = setTimeout(() => {
              spinDeceleratingSlot(slotIdx + 1, onDone);
            }, 2200);
            return;
          }
          const randName = namePool[Math.floor(Math.random() * namePool.length)] || target.cust.name;
          playSlotTickSound(false);
          drawRaffleBox(randName, slotIdx);
          const progress = step / totalSteps;
          const delayMs = Math.round(45 + Math.pow(progress, 2.4) * 260);
          raffleAnimTimer = setTimeout(tick, delayMs);
        }

        tick();
      }

      spinDeceleratingSlot(0, () => {
        runSimpleSparksOverlay('raffleSparksCanvas', 3500);
        const ws = raffleWinnersOf(ymTarget);
        if (ws.length && !ws.some(w => w.delivered)) {
          box.insertAdjacentHTML('beforeend', `<div style="margin-top:10px; font-size:0.78rem; color:#a1a1aa;">Sorteo de ${escapeHtml(formatMonthLabelEs(ymTarget))}. <button class="btn" type="button" style="padding:3px 9px; font-size:0.74rem;" onclick="runWeightedMonthlyRaffle(true)">↺ Rehacer sorteo</button></div>`);
        }
        showToast(`🎲 Sorteo completado (${winners.length} ganador${winners.length === 1 ? '' : 'es'})`);
      });
    }

    async function downloadVerticalRaffleVideo() {
      // El video usa los ganadores ya sorteados (no se vuelve a sortear).
      const ymTarget = raffleTargetYm();
      let winners = raffleWinnersForShow(ymTarget);
      if (!winners.length) {
        runWeightedMonthlyRaffle();
        winners = raffleWinnersForShow(ymTarget);
      }
      if (!winners.length) {
        showToast('No hay ganadores del sorteo de ' + formatMonthLabelEs(ymTarget) + ' para el video', true);
        return;
      }

      if (typeof MediaRecorder === 'undefined') {
        showToast('Tu navegador no soporta grabar video en el dispositivo', true);
        return;
      }

      const vCanvas = document.createElement('canvas');
      vCanvas.width = 540;
      vCanvas.height = 960;
      const ctx = vCanvas.getContext('2d');
      const stream = vCanvas.captureStream ? vCanvas.captureStream(30) : null;
      if (!stream) {
        showToast('No se pudo iniciar la captura de video vertical', true);
        return;
      }

      const mimeTypes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
      const chosenMime = mimeTypes.find(m => MediaRecorder.isTypeSupported(m)) || '';
      const recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      const chunks = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const btn = document.getElementById('btnDownloadRaffleVideo');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '⏳ Grabando 9:16...';
      }
      showToast('🎬 Generando video vertical para redes...');

      const namePool = customers.map(c => c.name || 'Cliente').filter(Boolean);
      const medals = ['1.er LUGAR', '2.do LUGAR', '3.er LUGAR'];
      const sparks = [];
      let currentHeadline = 'SORTEO CLUB PASO';
      let currentSub = 'Chances Mensuales';
      let revealCount = 0;

      function addSparks(cx, cy) {
        const cols = ['#fbbf24', '#38bdf8', '#34d399', '#f472b6', '#ffffff'];
        const c = cols[Math.floor(Math.random() * cols.length)];
        for (let i = 0; i < 18; i++) {
          const a = (Math.PI * 2 * i) / 18;
          const sp = 2.5 + Math.random() * 5;
          sparks.push({ x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, col: c });
        }
      }

      function renderVerticalFrame() {
        ctx.fillStyle = '#050505';
        ctx.fillRect(0, 0, vCanvas.width, vCanvas.height);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(270, 125, 46, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.font = '900 22px Arial, sans-serif';
        ctx.fillText('PASO', 270, 125);
        ctx.font = '700 8px Arial, sans-serif';
        ctx.fillText('MINIMARKET', 270, 140);

        ctx.font = '800 24px Arial, sans-serif';
        ctx.fillStyle = '#fbbf24';
        ctx.fillText('SORTEO MENSUAL · CHANCES', 270, 215);

        ctx.fillStyle = '#121118';
        ctx.strokeStyle = '#8b5cf6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(42, 245, 456, 130, 16);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fde68a';
        ctx.font = '900 28px Arial, sans-serif';
        ctx.fillText(String(currentHeadline).slice(0, 26), 270, 302);
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '600 16px Arial, sans-serif';
        ctx.fillText(String(currentSub).slice(0, 42), 270, 340);

        for (let i = 0; i < 3; i++) {
          const yTop = 410 + i * 145;
          const w = winners[i];
          const isRevealed = i < revealCount && w;
          ctx.fillStyle = isRevealed ? '#110e1b' : '#0b0b0d';
          ctx.strokeStyle = isRevealed ? '#c4b5fd' : '#27272a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(42, yTop, 456, 122, 14);
          ctx.fill();
          ctx.stroke();

          ctx.textAlign = 'left';
          ctx.fillStyle = isRevealed ? '#c4b5fd' : '#71717a';
          ctx.font = '800 16px Arial, sans-serif';
          ctx.fillText(medals[i], 64, yTop + 32);

          ctx.fillStyle = isRevealed ? '#ffffff' : '#52525b';
          ctx.font = '900 24px Arial, sans-serif';
          ctx.fillText(isRevealed ? String(w.cust.name).slice(0, 24) : '---', 64, yTop + 66);

          ctx.fillStyle = isRevealed ? '#fbbf24' : '#52525b';
          ctx.font = '700 15px Arial, sans-serif';
          ctx.fillText(isRevealed ? `DNI ${w.cust.dni} · ${w.chances} chances (${w.pctShare}%)` : 'Esperando...', 64, yTop + 98);
        }

        for (let sIdx = sparks.length - 1; sIdx >= 0; sIdx--) {
          const sp = sparks[sIdx];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.vy += 0.08;
          sp.life -= 0.025;
          if (sp.life <= 0) {
            sparks.splice(sIdx, 1);
            continue;
          }
          ctx.save();
          ctx.globalAlpha = Math.max(0, sp.life);
          ctx.fillStyle = sp.col;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      const drawLoop = setInterval(renderVerticalFrame, 33);
      recorder.start();

      const waitMs = (ms) => new Promise(res => setTimeout(res, ms));

      for (let slot = 0; slot < winners.length; slot++) {
        const w = winners[slot];
        currentSub = `Buscando ${medals[slot]}...`;
        const steps = 14;
        for (let st = 1; st <= steps; st++) {
          currentHeadline = namePool[Math.floor(Math.random() * namePool.length)] || w.cust.name;
          const p = st / steps;
          await waitMs(Math.round(50 + Math.pow(p, 2.2) * 210));
        }
        currentHeadline = `✓ ${w.cust.name}`;
        currentSub = `${medals[slot]} · ${w.chances} chances`;
        revealCount = slot + 1;
        addSparks(270, 470 + slot * 145);
        await waitMs(1800);
      }

      currentHeadline = '¡FELICITACIONES!';
      currentSub = 'Gracias por comprar en Paso Minimarket';
      const sparkInterval = setInterval(() => {
        addSparks(120 + Math.random() * 300, 220 + Math.random() * 480);
      }, 550);
      await waitMs(3500);
      clearInterval(sparkInterval);

      await new Promise(resolve => {
        recorder.onstop = resolve;
        recorder.stop();
      });
      clearInterval(drawLoop);

      const ext = (recorder.mimeType || '').includes('mp4') ? 'mp4' : 'webm';
      const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Sorteo_Paso_9x16_${localDateStamp()}.${ext}`;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 300);

      if (btn) {
        btn.disabled = false;
        btn.textContent = '🎬 Descargar Video';
      }
      showToast(`✓ Video vertical (${ext.toUpperCase()}) descargado`);
    }

    function saveCustomerFromAdmin() {
      const dni = cleanDni(document.getElementById('admCustDni').value);
      const name = document.getElementById('admCustName').value.trim();
      const phone = document.getElementById('admCustPhone').value.trim();
      const rawBday = (document.getElementById('admCustBday')?.value || '').trim();
      const birthday = rawBday ? normalizeBirthdayDDMM(rawBday) : '';
      const pts = Number(document.getElementById('admCustPts').value || 0);

      if (!dni || dni.length < 6 || !name) {
        showToast('Completá DNI válido y nombre del cliente', true);
        return;
      }
      if (rawBday && !birthday) {
        showToast('Cumpleaños inválido: usá formato DD/MM (ej: 15/08)', true);
        return;
      }

      const idx = customers.findIndex(c => c.dni === dni);
      if (idx >= 0) {
        customers[idx].name = name;
        customers[idx].phone = phone;
        if (birthday) customers[idx].birthday = birthday;
        customers[idx].points = pts;
      } else {
        customers.unshift({
          dni,
          name,
          phone,
          birthday,
          points: pts,
          visits: 0,
          createdAt: new Date().toISOString()
        });
      }

      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      renderAdminCustomers();
      document.getElementById('admCustDni').value = '';
      document.getElementById('admCustName').value = '';
      document.getElementById('admCustPhone').value = '';
      if (document.getElementById('admCustBday')) document.getElementById('admCustBday').value = '';
      document.getElementById('admCustPts').value = '';
      showToast('✓ Cliente guardado');
    }

    function adjustCustomerPoints(dni, delta) {
      const c = customers.find(x => x.dni === dni);
      if (!c) return;
      c.points = Math.max(0, Number(c.points || 0) + delta);
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      renderAdminCustomers();
      renderSelectedCustomerUI();
    }

    function deleteCustomer(dni) {
      if (!confirm('¿Eliminar este cliente y su historial de puntos?')) return;
      customers = customers.filter(c => c.dni !== dni);
      if (selectedCustomerDni === dni) selectedCustomerDni = null;
      saveData(KEYS.CUSTOMERS, customers);
      pushToCloud();
      renderAdminCustomers();
      renderSelectedCustomerUI();
      showToast('Cliente eliminado');
    }

    function addRewardItem() {
      const title = document.getElementById('newRewardTitle').value.trim();
      const pointsCost = Number(document.getElementById('newRewardPts').value);
      if (!title || !pointsCost || pointsCost <= 0) {
        showToast('Completá nombre del premio y puntos requeridos', true);
        return;
      }
      rewards.push({ id: 'rew_' + Date.now(), title, pointsCost });
      saveData(KEYS.REWARDS, rewards);
      pushToCloud();
      renderAdminCustomers();
      document.getElementById('newRewardTitle').value = '';
      document.getElementById('newRewardPts').value = '';
      showToast('✓ Premio agregado al catálogo');
    }

    function deleteRewardItem(id) {
      rewards = rewards.filter(r => r.id !== id);
      saveData(KEYS.REWARDS, rewards);
      pushToCloud();
      renderAdminCustomers();
    }

    function renderAdminCustomers() {
      renderWeeklyPointsRanking();
      renderMonthlyPointsRanking();
      try { renderClubWinners(); } catch (e) {}
      renderUpcomingBirthdaysBox();
      const q = (document.getElementById('adminCustSearch')?.value || '').trim().toLowerCase();
      const countEl = document.getElementById('totalCustomersCount');
      if (countEl) countEl.textContent = customers.length;

      const filtered = !q
        ? []
        : customers.filter(c =>
            stripAccents(c.name).includes(stripAccents(q)) || c.dni.includes(cleanDni(q) || q)
          );

      const tbody = document.getElementById('adminCustomersBody');
      if (tbody) {
        tbody.innerHTML = filtered.length === 0
          ? `<tr><td colspan="5" style="text-align:center; color:#71717a; padding:20px;">${!q ? 'Escribí un nombre o DNI en el buscador para ver o gestionar un cliente.' : 'No se encontraron clientes con esa búsqueda.'}</td></tr>`
          : filtered.map(c => {
            const subInfo = [
              c.phone ? `📱 ${c.phone}` : '',
              c.birthday ? `🎂 ${c.birthday}` : ''
            ].filter(Boolean).join(' · ');
            return `
            <tr>
              <td style="font-family:monospace; color:#a1a1aa;">${escapeHtml(c.dni)}</td>
              <td style="cursor:pointer;" onclick="openCustomerProfileModal('${escAttr(c.dni)}')" title="Tocá para ver Top 3 de consumo y promedio mensual">
                <strong style="text-decoration:underline; text-decoration-color:rgba(255,255,255,0.28);">${escapeHtml(c.name)}</strong>
                ${subInfo ? `<div style="font-size:0.75rem; color:#a1a1aa;">${subInfo}</div>` : ''}
              </td>
              <td>
                <span class="badge badge-pts" style="font-size:0.84rem;">${c.points} pts</span>
                <div style="font-size:0.74rem; color:#c4b5fd; margin-top:2px;">🎟️ ${Number(c.chances || 0)} chances</div>
              </td>
              <td>${c.visits || 0}</td>
              <td>
                <button class="btn" style="padding:4px 8px; font-size:0.78rem;" onclick="openCustomerProfileModal('${escAttr(c.dni)}')" title="Ver Top 3 consumo y promedio mensual">👁️</button>
                <button class="btn" style="padding:4px 8px; font-size:0.78rem;" onclick="adjustCustomerChances('${escAttr(c.dni)}', 1)" title="Sumar 1 chance">+1🎟️</button>
                <button class="btn" style="padding:4px 8px; font-size:0.78rem;" onclick="adjustCustomerPoints('${escAttr(c.dni)}', 10)">+10</button>
                <button class="btn" style="padding:4px 8px; font-size:0.78rem;" onclick="adjustCustomerPoints('${escAttr(c.dni)}', -10)">-10</button>
                <button class="btn btn-red" style="padding:4px 8px; font-size:0.78rem;" onclick="deleteCustomer('${escAttr(c.dni)}')">✕</button>
              </td>
            </tr>
          `;
          }).join('');
      }

      const rewBody = document.getElementById('adminRewardsBody');
      if (rewBody) {
        rewBody.innerHTML = rewards.map(r => `
          <tr>
            <td style="font-weight:600;">${escapeHtml(r.title)}</td>
            <td><span class="badge badge-pts">${r.pointsCost} pts</span></td>
            <td style="text-align:right;">
              <button class="btn btn-red" style="padding:4px 8px; font-size:0.78rem;" onclick="deleteRewardItem('${escAttr(r.id)}')">✕</button>
            </td>
          </tr>
        `).join('');
      }

      const redBody = document.getElementById('adminRedemptionsBody');
      if (redBody) {
        redBody.innerHTML = redemptions.length === 0
          ? `<tr><td colspan="4" style="text-align:center; color:#71717a; padding:16px;">Sin canjes realizados aún.</td></tr>`
          : redemptions.slice(0, 20).map(rd => `
            <tr>
              <td style="font-size:0.8rem; color:#a1a1aa;">${rd.dateStr} ${rd.timeStr}</td>
              <td>${escapeHtml(rd.customerName)} (${escapeHtml(rd.dni)})</td>
              <td>${escapeHtml(rd.rewardTitle)}</td>
              <td style="color:#fbbf24; font-weight:700;">-${rd.pointsUsed}</td>
            </tr>
          `).join('');
      }
    }
