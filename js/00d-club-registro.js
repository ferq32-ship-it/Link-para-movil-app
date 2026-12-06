    /* =========================================================
       REGISTRO AL CLUB PASO POR QR
       La página pública (la del QR) solo deja el registro en un buzón de Firebase.
       Acá la app (con la sesión del dueño) lo levanta, lo pasa a la lista de clientes
       y vacía el buzón. Nunca se pisan los datos de un cliente que ya existe.
       ========================================================= */
    const CLUB_MAILBOX = '/club_signups';
    let clubSignupsBusy = false;

    function clubCleanName(s) {
      return String(s == null ? '' : s).replace(/[<>"`]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
    }

    function clubSignupToCustomer(rec) {
      if (!rec || typeof rec !== 'object') return null;
      const dni = String(rec.dni == null ? '' : rec.dni);
      const phone = String(rec.phone == null ? '' : rec.phone);
      const name = clubCleanName(rec.name);
      if (!/^\d{6,9}$/.test(dni) || !/^\d{8,15}$/.test(phone) || name.length < 3 || rec.consent !== true) return null;
      const bd = String(rec.bd || ''), bm = String(rec.bm || '');
      const okBd = /^\d{2}$/.test(bd) && Number(bd) >= 1 && Number(bd) <= 31;
      const okBm = /^\d{2}$/.test(bm) && Number(bm) >= 1 && Number(bm) <= 12;
      return {
        dni, name, phone,
        birthday: (okBd && okBm) ? bd + '/' + bm : '',
        points: 0,
        visits: 0,
        registeredViaQr: true,
        promoOptIn: rec.promo === true,
        consentAt: new Date(Number(rec.createdAt) > 0 ? Number(rec.createdAt) : Date.now()).toISOString(),
        createdAt: new Date().toISOString()
      };
    }

    async function processClubSignups() {
      if (clubSignupsBusy) return 0;
      if (!(config.firebaseUrl || '').trim() || navigator.onLine === false) return 0;
      // Sin sesión del dueño no se puede leer el buzón (y está bien que sea así).
      if (!fbAuthConfigured() && !(config.firebaseSecret || '').trim()) return 0;
      clubSignupsBusy = true;
      try {
        if (fbAuthConfigured()) await fbEnsureToken();
        const sh = await fetch(fbRawUrl(CLUB_MAILBOX, 'shallow=true'), { cache: 'no-store' });
        if (!sh.ok) return 0;
        const shallow = (await sh.json()) || {};
        if (!Object.keys(shallow).length) return 0;
        const res = await fetch(fbRawUrl(CLUB_MAILBOX, 'orderBy=' + encodeURIComponent('"$key"') + '&limitToFirst=40'), { cache: 'no-store' });
        if (!res.ok) return 0;
        const data = (await res.json()) || {};
        const keys = Object.keys(data);
        const added = [];
        keys.forEach(k => {
          const cust = clubSignupToCustomer(data[k]);
          if (!cust) return;                                   // registro inválido: se descarta
          if (customers.some(c => String(c.dni) === cust.dni)) return; // ya existe: no se modifica
          customers.unshift(cust);
          added.push(cust);
        });
        // Primero se guarda acá y recién después se vacía el buzón: si algo falla, se reintenta sin perder a nadie.
        if (added.length) {
          saveData(KEYS.CUSTOMERS, customers);
          pushToCloud();
        }
        for (const k of keys) {
          try { await fetch(fbRawUrl(CLUB_MAILBOX + '/' + encodeURIComponent(k)), { method: 'DELETE' }); } catch (e) {}
        }
        if (added.length) {
          try { refreshAllActiveViews(); } catch (e) {}
          showToast('🆕 ' + added.length + (added.length === 1 ? ' cliente nuevo' : ' clientes nuevos') + ' del Club Paso (por QR)');
          notifyOwner('🆕 ' + (added.length === 1 ? 'Nuevo cliente' : added.length + ' clientes nuevos') + ' del Club Paso (QR)\n' +
            added.map(c => '• ' + c.name + ' · DNI ' + c.dni + ' · ' + c.phone + (c.promoOptIn ? ' · acepta promos' : '')).join('\n'));
        }
        return added.length;
      } catch (e) {
        return 0;
      } finally {
        clubSignupsBusy = false;
      }
    }

    setTimeout(processClubSignups, 8000);
    setInterval(processClubSignups, 20000);
