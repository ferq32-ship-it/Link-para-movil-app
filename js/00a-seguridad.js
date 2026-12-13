    /* =========================================================
       SEGURIDAD
       - PIN y código de acceso guardados con hash (nunca en texto plano)
       - Bloqueo temporal tras varios intentos fallidos
       - Recuperación por Telegram con código de un solo uso
       - Login seguro a Firebase (cuenta de email) en vez de clave secreta
       - Respaldos y nube sin PIN ni token de Telegram
       ========================================================= */

    /* ---------- SHA-256 (JS puro, funciona en http, https y file://) ---------- */
    const SHA256_K = (() => {
      const k = []; let n = 2;
      while (k.length < 64) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) { if (n % d === 0) { prime = false; break; } }
        if (prime) k.push(Math.floor((Math.cbrt(n) % 1) * 4294967296) >>> 0);
        n++;
      }
      return new Uint32Array(k);
    })();
    const SHA256_H0 = (() => {
      const h = []; let n = 2;
      while (h.length < 8) {
        let prime = true;
        for (let d = 2; d * d <= n; d++) { if (n % d === 0) { prime = false; break; } }
        if (prime) h.push(Math.floor((Math.sqrt(n) % 1) * 4294967296) >>> 0);
        n++;
      }
      return h;
    })();

    function sha256Bytes(bytes) {
      const H = Uint32Array.from(SHA256_H0);
      const len = bytes.length;
      const padded = new Uint8Array(((len + 9 + 63) >> 6) << 6);
      padded.set(bytes);
      padded[len] = 0x80;
      const dv = new DataView(padded.buffer);
      dv.setUint32(padded.length - 8, Math.floor(len / 0x20000000));
      dv.setUint32(padded.length - 4, (len << 3) >>> 0);
      const w = new Uint32Array(64);
      for (let off = 0; off < padded.length; off += 64) {
        for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4);
        for (let i = 16; i < 64; i++) {
          const a = w[i - 15], b = w[i - 2];
          const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
          const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
          w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
        for (let i = 0; i < 64; i++) {
          const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
          const ch = (e & f) ^ (~e & g);
          const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
          const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
          const mj = (a & b) ^ (a & c) ^ (b & c);
          const t2 = (S0 + mj) >>> 0;
          h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
        }
        H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
        H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
      }
      const out = new Uint8Array(32);
      const odv = new DataView(out.buffer);
      for (let i = 0; i < 8; i++) odv.setUint32(i * 4, H[i]);
      return out;
    }

    function utf8Bytes(str) { return new TextEncoder().encode(String(str)); }
    function bytesToHex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
    function randomHex(nBytes) {
      const arr = new Uint8Array(nBytes);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(arr);
      else for (let i = 0; i < nBytes; i++) arr[i] = Math.floor(Math.random() * 256);
      return bytesToHex(arr);
    }

    /* ---------- Hash con sal e iteraciones ---------- */
    const SECRET_ITERATIONS = 20000;

    function deriveSecretHash(secret, saltHex) {
      const salt = utf8Bytes(saltHex);
      const sec = utf8Bytes(secret);
      const seed = new Uint8Array(salt.length + sec.length);
      seed.set(salt); seed.set(sec, salt.length);
      let h = sha256Bytes(seed);
      for (let i = 0; i < SECRET_ITERATIONS; i++) {
        const buf = new Uint8Array(32 + seed.length);
        buf.set(h); buf.set(seed, 32);
        h = sha256Bytes(buf);
      }
      return bytesToHex(h);
    }

    function hashSecret(secret) {
      const salt = randomHex(16);
      return 's1$' + salt + '$' + deriveSecretHash(String(secret), salt);
    }

    function verifySecretHash(secret, stored) {
      const parts = String(stored || '').split('$');
      if (parts.length !== 3 || parts[0] !== 's1') return false;
      const calc = deriveSecretHash(String(secret), parts[1]);
      let diff = calc.length ^ parts[2].length;
      for (let i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ (parts[2].charCodeAt(i) || 0);
      return diff === 0;
    }

    /* ---------- Reglas para PIN / códigos nuevos ---------- */
    const WEAK_SECRETS = ['1234', '0000', '1111', '2222', '3333', '4444', '5555', '6666', '7777', '8888', '9999',
      '123456', '654321', '000000', '111111', '222222', '333333', '444444', '555555', '666666', '777777', '888888',
      '999999', '121212', '123123', '112233', '12345678', '1234567', 'password', 'admin', 'paso', 'paso1234'];

    function isWeakSecret(value) {
      return WEAK_SECRETS.includes(String(value || '').trim().toLowerCase());
    }

    function validateNewSecret(value, kind) {
      const v = String(value || '').trim();
      if (kind === 'pin') {
        if (!/^\d{6,12}$/.test(v)) return 'El PIN debe tener entre 6 y 12 números.';
      } else if (!/^\d{6,12}$/.test(v)) {
        return 'El código debe tener entre 6 y 12 números (solo números).';
      }
      if (isWeakSecret(v) || /^(.)\1+$/.test(v)) return 'Es demasiado fácil de adivinar. Elegí otro.';
      return '';
    }

    /* ---------- Bloqueo por intentos fallidos ---------- */
    const LOCK_STORAGE_KEY = 'paso_pos_lock_v1';

    function readLocks() {
      try { return JSON.parse(localStorage.getItem(LOCK_STORAGE_KEY) || '{}') || {}; } catch (e) { return {}; }
    }
    function writeLocks(obj) {
      try { localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(obj)); } catch (e) {}
    }
    // Devuelve true (y avisa) si el acceso sigue bloqueado.
    function isSecretLocked(scope) {
      const st = readLocks()[scope];
      if (st && st.until && Date.now() < st.until) {
        const secs = Math.ceil((st.until - Date.now()) / 1000);
        try { playBeep(false); } catch (e) {}
        showToast('Demasiados intentos. Esperá ' + (secs >= 60 ? Math.ceil(secs / 60) + ' min' : secs + ' s') + ' para volver a probar.', true);
        return true;
      }
      return false;
    }
    function registerSecretFailure(scope) {
      const all = readLocks();
      const st = all[scope] || { fails: 0, until: 0 };
      st.fails = Number(st.fails || 0) + 1;
      if (st.fails >= 5) st.until = Date.now() + Math.min(900, 30 * Math.pow(2, st.fails - 5)) * 1000;
      all[scope] = st;
      writeLocks(all);
    }
    function registerSecretSuccess(scope) {
      const all = readLocks();
      if (all[scope]) { delete all[scope]; writeLocks(all); }
    }

    /* ---------- Chequeo de PIN y código de acceso ---------- */
    function checkAdminPin(entered) {
      const scope = 'pin';
      if (isSecretLocked(scope)) return false;
      const ok = !!config.pinHash && verifySecretHash(String(entered || '').trim(), config.pinHash);
      if (ok) registerSecretSuccess(scope); else registerSecretFailure(scope);
      return ok;
    }
    function checkEntryCode(entered) {
      const scope = 'entry';
      if (isSecretLocked(scope)) return false;
      const ok = !!config.entryCodeHash && verifySecretHash(String(entered || '').trim(), config.entryCodeHash);
      if (ok) registerSecretSuccess(scope); else registerSecretFailure(scope);
      return ok;
    }

    /* ---------- Ventana genérica (se arma sola, sin tocar el HTML) ---------- */
    function closeSecretModal() {
      const old = document.getElementById('secretModal');
      if (old) old.remove();
    }

    // opts: { title, text, fields:[{label, inputmode}], okText, cancelable, onOk(values) -> '' (ok) o texto de error }
    function openSecretModal(opts) {
      closeSecretModal();
      const wrap = document.createElement('div');
      wrap.className = 'modal-backdrop open';
      wrap.id = 'secretModal';
      wrap.dataset.cancelable = opts.cancelable ? '1' : '';
      wrap.style.setProperty('z-index', '400', 'important');
      wrap.style.setProperty('background', 'rgba(5,5,5,0.97)', 'important');
      const box = document.createElement('div');
      box.className = 'modal-box';
      box.style.cssText = 'max-width:380px; text-align:center;';
      const h = document.createElement('h3');
      h.textContent = opts.title || '';
      h.style.marginBottom = '8px';
      const p = document.createElement('p');
      p.textContent = opts.text || '';
      p.style.cssText = 'color:#a1a1aa; font-size:0.86rem; margin-bottom:14px; line-height:1.45;';
      box.appendChild(h); box.appendChild(p);
      const inputs = [];
      (opts.fields || []).forEach(f => {
        const lab = document.createElement('label');
        lab.textContent = f.label;
        lab.style.cssText = 'display:block; text-align:left; font-size:0.78rem; color:#a1a1aa; margin-bottom:4px;';
        const inp = document.createElement('input');
        inp.type = 'text'; inp.classList.add('paso-mask'); inp.setAttribute('data-lpignore', 'true');
        inp.autocomplete = 'off';
        inp.className = 'input-ctrl';
        if (f.inputmode) inp.setAttribute('inputmode', f.inputmode);
        inp.style.cssText = 'text-align:center; font-size:1.25rem; letter-spacing:0.2em; margin-bottom:12px;';
        inputs.push(inp);
        box.appendChild(lab); box.appendChild(inp);
      });
      const err = document.createElement('div');
      err.style.cssText = 'color:#f87171; font-size:0.82rem; min-height:18px; margin-bottom:8px;';
      box.appendChild(err);
      const submit = () => {
        const msg = opts.onOk(inputs.map(i => i.value));
        if (msg) { err.textContent = msg; inputs.forEach(i => { i.value = ''; }); if (inputs[0]) inputs[0].focus(); }
        else closeSecretModal();
      };
      const okBtn = document.createElement('button');
      okBtn.className = 'btn btn-white btn-lg';
      okBtn.style.width = '100%';
      okBtn.type = 'button';
      okBtn.textContent = opts.okText || 'Guardar';
      okBtn.onclick = submit;
      box.appendChild(okBtn);
      if (opts.cancelable) {
        const cBtn = document.createElement('button');
        cBtn.className = 'btn';
        cBtn.style.cssText = 'width:100%; margin-top:8px;';
        cBtn.type = 'button';
        cBtn.textContent = 'Cancelar';
        cBtn.onclick = closeSecretModal;
        box.appendChild(cBtn);
      }
      inputs.forEach(i => i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); submit(); } }));
      wrap.appendChild(box);
      document.body.appendChild(wrap);
      setTimeout(() => { if (inputs[0]) inputs[0].focus(); }, 80);
    }

    /* ---------- Crear / cambiar PIN o código de acceso ---------- */
    function openSecretSetup(kind, opts = {}) {
      const isPin = kind === 'pin';
      openSecretModal({
        title: opts.forced
          ? (isPin ? '🔑 Creá tu PIN de administrador' : '🔐 Creá tu código de acceso')
          : (isPin ? '🔑 Cambiar PIN de administrador' : '🔐 Cambiar código de acceso'),
        text: opts.forced
          ? (isPin
              ? 'Por seguridad tenés que elegir un PIN nuevo (6 a 12 números). No uses fechas ni números repetidos.'
              : 'Por seguridad tenés que elegir un código de acceso nuevo (6 a 12 números).')
          : (isPin ? 'Elegí un PIN nuevo (6 a 12 números).' : 'Elegí un código nuevo (6 a 12 números).'),
        fields: [
          { label: isPin ? 'PIN nuevo' : 'Código nuevo', inputmode: 'numeric' },
          { label: 'Repetilo', inputmode: 'numeric' }
        ],
        okText: 'Guardar',
        cancelable: !opts.forced,
        onOk: (vals) => {
          const a = String(vals[0] || '').trim();
          const b = String(vals[1] || '').trim();
          const problem = validateNewSecret(a, kind);
          if (problem) return problem;
          if (a !== b) return 'No coinciden. Escribilo de nuevo.';
          if (isPin) { config.pinHash = hashSecret(a); config.mustChangePin = false; }
          else { config.entryCodeHash = hashSecret(a); config.mustChangeEntry = false; }
          registerSecretSuccess(isPin ? 'pin' : 'entry');
          saveData(KEYS.CONFIG, config);
          pushToCloud();
          showToast(isPin ? '✓ PIN guardado' : '✓ Código de acceso guardado');
          if (typeof opts.onDone === 'function') setTimeout(opts.onDone, 0);
          return '';
        }
      });
    }

    /* ---------- Acciones que solo puede hacer el dueño (pide el PIN) ---------- */
    function requirePinThen(action) {
      if (!config.pinHash) { openSecretSetup('pin', { forced: true, onDone: action }); return; }
      if (isSecretLocked('pin')) return;
      openSecretModal({
        title: '🔒 PIN del dueño',
        text: 'Esta acción necesita el PIN de administrador.',
        fields: [{ label: 'PIN', inputmode: 'numeric' }],
        okText: 'Continuar',
        cancelable: true,
        onOk: (vals) => {
          if (isSecretLocked('pin')) return 'Bloqueado temporalmente.';
          if (checkAdminPin(String(vals[0] || '').trim())) { setTimeout(action, 0); return ''; }
          return 'PIN incorrecto.';
        }
      });
    }

    /* ---------- Recuperación por Telegram (código de un solo uso) ---------- */
    const RESET_CODE_KEY = 'paso_pos_reset_code_v1';

    // Solo el celular del dueño (donde se cargó Telegram desde la vista del dueño) puede recuperar claves.
    function applyRecoveryButtons() {
      const allowed = Boolean(config.ownerPhone);
      [['pinRecoverBtn', 'pinRecoverHint'], ['entryRecoverBtn', 'entryRecoverHint'], ['mobPinRecoverBtn', 'mobPinRecoverHint']].forEach(([b, hnt]) => {
        const be = document.getElementById(b), he = document.getElementById(hnt);
        if (be) be.style.display = allowed ? '' : 'none';
        if (he) he.style.display = allowed ? 'none' : 'block';
      });
    }

    async function startTelegramRecovery(kind, onDone) {
      if (!config.ownerPhone) {
        showToast('Por seguridad, las claves solo se recuperan desde el celular del dueño.', true);
        return;
      }
      const token = (config.tgBotToken || '').trim();
      const chatId = (config.tgChatId || '').trim();
      if (!token || !chatId) {
        showToast('Este equipo no tiene Telegram configurado. Hacé la recuperación desde la PC donde cargaste el bot.', true);
        return;
      }
      const all = readLocks();
      const last = all.tgsend && all.tgsend.at ? Number(all.tgsend.at) : 0;
      if (Date.now() - last < 60000) {
        showToast('Esperá un minuto antes de pedir otro código.', true);
        return;
      }
      all.tgsend = { at: Date.now() };
      writeLocks(all);
      const buf = new Uint32Array(1);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(buf); else buf[0] = Math.floor(Math.random() * 4294967296);
      const code = String(100000 + (buf[0] % 900000));
      try {
        localStorage.setItem(RESET_CODE_KEY, JSON.stringify({ kind, hash: hashSecret(code), exp: Date.now() + 10 * 60000 }));
      } catch (e) {}
      showToast('Enviando código a tu Telegram…');
      const label = kind === 'pin' ? 'PIN de administrador' : 'código de acceso';
      const ok = await sendTelegramMessage(`🔐 Recuperación de ${label} — Paso Minimercado\n\nTu código de un solo uso es: ${code}\nVence en 10 minutos. Si no lo pediste vos, ignorá este mensaje.`);
      if (!ok) {
        showToast('No se pudo enviar por Telegram. Revisá internet y los datos del bot.', true);
        return;
      }
      openSecretModal({
        title: '📲 Revisá tu Telegram',
        text: 'Te mandamos un código de 6 números. Escribilo acá para crear uno nuevo.',
        fields: [{ label: 'Código recibido', inputmode: 'numeric' }],
        okText: 'Continuar',
        cancelable: true,
        onOk: (vals) => {
          if (isSecretLocked('reset')) return 'Bloqueado temporalmente.';
          let saved = null;
          try { saved = JSON.parse(localStorage.getItem(RESET_CODE_KEY) || 'null'); } catch (e) {}
          const valid = saved && saved.kind === kind && Date.now() < saved.exp && verifySecretHash(String(vals[0] || '').trim(), saved.hash);
          if (!valid) { registerSecretFailure('reset'); return 'Código incorrecto o vencido.'; }
          registerSecretSuccess('reset');
          try { localStorage.removeItem(RESET_CODE_KEY); } catch (e) {}
          setTimeout(() => openSecretSetup(kind, { forced: true, onDone }), 0);
          return '';
        }
      });
    }

    /* ---------- Config compartida con la nube y respaldos (sin secretos) ---------- */
    // Estas claves nunca viajan a la nube ni salen en los respaldos .json
    const LOCAL_ONLY_CONFIG_KEYS = ['tgBotToken', 'firebaseSecret', 'fbRefreshToken', 'pin', 'entryCode', 'ownerPhone'];

    function buildSharedConfig() {
      return {
        pinHash: config.pinHash || '',
        entryCodeHash: config.entryCodeHash || '',
        mustChangePin: Boolean(config.mustChangePin),
        mustChangeEntry: Boolean(config.mustChangeEntry),
        mpAlias: config.mpAlias,
        pesosPerPoint: config.pesosPerPoint,
        waBusinessPhone: config.waBusinessPhone,
        waMinDelivery: config.waMinDelivery,
        birthdayMinMonthlySpend: config.birthdayMinMonthlySpend,
        supplierMsgTemplate: config.supplierMsgTemplate || '',
        clubWelcomeTemplate: config.clubWelcomeTemplate || '',
        prizePlan: (config.prizePlan && typeof config.prizePlan === 'object') ? config.prizePlan : {},
        bdayGiftCap: Number(config.bdayGiftCap || 0),
        bdayGiftFixed: String(config.bdayGiftFixed || ''),
        chanceStepPesos: config.chanceStepPesos !== undefined ? Number(config.chanceStepPesos) : 10000,
        chanceHintMax: config.chanceHintMax !== undefined ? Number(config.chanceHintMax) : 2000,
        sec: config.sec && typeof config.sec === 'object' ? { ...config.sec } : {},
        // v23: personas con código propio, código general apagado, % de devolución de canjes, animaciones
        people: Array.isArray(config.people) ? config.people.map(x => ({ ...x })) : [],
        peopleN: Array.isArray(config.people) ? config.people.length : 0,
        legacyEntryOff: Boolean(config.legacyEntryOff),
        rewardPct: config.rewardPct !== undefined ? Number(config.rewardPct) : 4,
        animOn: config.animOn !== false,
        animShuffle: Boolean(config.animShuffle),
        packHint: config.packHint !== false,
        speedMeter: Boolean(config.speedMeter),
        clubUrl: String(config.clubUrl || '')
      };
    }

    function configForBackup() {
      const copy = { ...config };
      LOCAL_ONLY_CONFIG_KEYS.forEach(k => { delete copy[k]; });
      delete copy.pinHash; delete copy.entryCodeHash;
      return copy;
    }

    // Al restaurar un respaldo, se conservan los secretos de ESTE equipo.
    function configFromBackup(importedCfg) {
      const base = { ...DEFAULT_CONFIG, ...(importedCfg || {}) };
      LOCAL_ONLY_CONFIG_KEYS.forEach(k => { delete base[k]; });
      delete base.pinHash; delete base.entryCodeHash;
      ['pinHash', 'entryCodeHash', 'mustChangePin', 'mustChangeEntry', 'tgBotToken', 'firebaseSecret', 'fbRefreshToken', 'fbApiKey', 'fbEmail', 'ownerPhone'].forEach(k => {
        if (config[k] !== undefined) base[k] = config[k];
      });
      return base;
    }

    /* ---------- Migración de instalaciones anteriores (PIN en texto plano) ---------- */
    function migrateSecretsOnLoad() {
      let changed = false;
      if (Object.prototype.hasOwnProperty.call(config, 'pin')) {
        const old = String(config.pin == null ? '' : config.pin).trim();
        if (!config.pinHash && old) { config.pinHash = hashSecret(old); config.mustChangePin = isWeakSecret(old); }
        delete config.pin; changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(config, 'entryCode')) {
        const old = String(config.entryCode == null ? '' : config.entryCode).trim();
        if (!config.entryCodeHash && old) { config.entryCodeHash = hashSecret(old); config.mustChangeEntry = isWeakSecret(old); }
        delete config.entryCode; changed = true;
      }
      if (changed) saveData(KEYS.CONFIG, config);
    }

    // fetch con tiempo máximo: una conexión colgada no debe dejar la sincronización esperando para siempre.
    function fetchT(url, opts = {}, ms = 15000) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), ms);
      return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(timer));
    }

    /* ---------- Login seguro a Firebase (cuenta de email, sin clave secreta) ---------- */
    const FB_AUTH = { idToken: '', exp: 0, pending: null };

    function fbAuthConfigured() {
      return Boolean((config.fbApiKey || '').trim() && (config.fbRefreshToken || '').trim());
    }

    function fbInvalidateToken() { FB_AUTH.idToken = ''; FB_AUTH.exp = 0; }

    function fbFriendlyError(code) {
      const c = String(code || '');
      if (/EMAIL_NOT_FOUND|INVALID_PASSWORD|INVALID_LOGIN_CREDENTIALS/.test(c)) return 'Email o contraseña incorrectos.';
      if (/API_KEY|API key/i.test(c)) return 'La API Key de Firebase no es válida.';
      if (/TOO_MANY_ATTEMPTS/.test(c)) return 'Demasiados intentos. Esperá unos minutos.';
      if (/USER_DISABLED/.test(c)) return 'Esa cuenta está deshabilitada en Firebase.';
      if (/OPERATION_NOT_ALLOWED/.test(c)) return 'Falta activar "Correo y contraseña" en Firebase Authentication.';
      return 'No se pudo iniciar sesión en Firebase (' + c + ').';
    }

    async function fbSignInWithPassword(apiKey, email, password) {
      const res = await fetchT('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, returnSecureToken: true })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(fbFriendlyError(data && data.error && data.error.message));
      FB_AUTH.idToken = data.idToken;
      FB_AUTH.exp = Date.now() + Number(data.expiresIn || 3600) * 1000;
      return { refreshToken: data.refreshToken, idToken: data.idToken };
    }

    async function fbEnsureToken() {
      if (!fbAuthConfigured()) return '';
      if (FB_AUTH.idToken && Date.now() < FB_AUTH.exp - 120000) return FB_AUTH.idToken;
      if (!FB_AUTH.pending) {
        FB_AUTH.pending = (async () => {
          try {
            const res = await fetchT('https://securetoken.googleapis.com/v1/token?key=' + encodeURIComponent(config.fbApiKey.trim()), {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(config.fbRefreshToken.trim())
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              fbInvalidateToken();
              const code = data && data.error && data.error.message;
              if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND/.test(String(code))) {
                config.fbRefreshToken = '';
                saveData(KEYS.CONFIG, config);
              }
              throw new Error(String(code || res.status));
            }
            FB_AUTH.idToken = data.id_token;
            FB_AUTH.exp = Date.now() + Number(data.expires_in || 3600) * 1000;
            if (data.refresh_token && data.refresh_token !== config.fbRefreshToken) {
              config.fbRefreshToken = data.refresh_token;
              saveData(KEYS.CONFIG, config);
            }
            return FB_AUTH.idToken;
          } finally { FB_AUTH.pending = null; }
        })();
      }
      return FB_AUTH.pending;
    }

    function fbAuthStatusText() {
      if (!(config.firebaseUrl || '').trim()) return 'Sin nube configurada (modo local).';
      if (fbAuthConfigured()) return '🔒 Conectado con cuenta segura' + (config.fbEmail ? ' (' + config.fbEmail + ')' : '') + '.';
      if ((config.firebaseSecret || '').trim()) return '⚠️ Usa la clave secreta antigua (no recomendado). Ingresá con una cuenta de email para más seguridad.';
      return '⚠️ Sin cuenta: funciona solo si la base está abierta, y eso es inseguro. Configurá email y contraseña.';
    }

    function refreshFbAuthStatus() {
      ['fbAuthStatus', 'mobFbAuthStatus'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = fbAuthStatusText();
      });
    }

    // ids = { url, apiKey, email, pass } con los ids de los inputs de cada pantalla
    async function connectFirebaseFromInputs(ids) {
      const val = id => String(document.getElementById(id)?.value || '');
      const newUrl = val(ids.url).trim();
      if (newUrl && !pasoFbAllowed(newUrl)) { showToast('🔒 Esta caja solo se conecta a la nube de Paso.', true); return false; }
      config.firebaseUrl = newUrl;
      const apiKey = val(ids.apiKey).trim();
      const email = val(ids.email).trim();
      const pass = val(ids.pass);
      if (apiKey !== (config.fbApiKey || '') || email !== (config.fbEmail || '')) {
        config.fbRefreshToken = '';
        fbInvalidateToken();
      }
      config.fbApiKey = apiKey;
      config.fbEmail = email;
      if (apiKey && email && pass) {
        try {
          const r = await fbSignInWithPassword(apiKey, email, pass);
          config.fbRefreshToken = r.refreshToken;
          config.firebaseSecret = '';
          const passEl = document.getElementById(ids.pass);
          if (passEl) passEl.value = '';
          showToast('✓ Sesión segura iniciada en Firebase');
        } catch (e) {
          saveData(KEYS.CONFIG, config);
          refreshFbAuthStatus();
          showToast(e.message || 'No se pudo iniciar sesión en Firebase', true);
          return false;
        }
      } else if (apiKey && email && !config.fbRefreshToken) {
        showToast('Escribí la contraseña de tu cuenta de Firebase para iniciar sesión.', true);
      }
      saveData(KEYS.CONFIG, config);
      refreshFbAuthStatus();
      return true;
    }

    function fillFirebaseAuthInputs(ids) {
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
      set(ids.url, config.firebaseUrl || '');
      set(ids.apiKey, config.fbApiKey || '');
      set(ids.email, config.fbEmail || '');
      set(ids.pass, '');
      refreshFbAuthStatus();
    }

    // Se ejecuta una vez al cargar: pasa el PIN viejo (texto plano) a hash.
    migrateSecretsOnLoad();
