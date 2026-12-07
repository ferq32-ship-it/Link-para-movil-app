    /* =========================================================
       VENTANAS Y LECTOR (v17)
       - Esc, la ✕ o un toque afuera cierran la ventana del todo,
         y el botón la vuelve a abrir siempre.
       - La pantalla de bloqueo y los PIN obligatorios no se cierran así.
       - Si se escribió algo, pregunta antes de cerrar.
       - El lector de código de barras siempre escribe en el casillero de productos
         cuando no hay otro casillero en uso.
       ========================================================= */
    // Ventanas que se cierran sin preguntar aunque tengan algo escrito (son de paso).
    const MODAL_NO_CONFIRM = new Set(['cashModal', 'pinModal', 'qrModal', 'mixedModal', 'cashierStockModal', 'labelSettingsModal']);

    function isDesktopCaja() {
      return !(window.matchMedia && window.matchMedia('(max-width: 960px)').matches);
    }

    function openModalsList() {
      return Array.from(document.querySelectorAll('.modal-backdrop.open'));
    }

    // La ventana de más arriba: primero la del PIN, si no la última abierta.
    function topOpenModal() {
      const list = openModalsList();
      if (!list.length) return null;
      const secret = list.find(m => m.id === 'secretModal');
      return secret || list[list.length - 1];
    }

    function afterModalClosed() {
      setTimeout(() => {
        if (openModalsList().length) return;
        if (document.body.classList.contains('customer-mode')) return;
        if (document.getElementById('mobileOwnerView')?.style.display === 'flex') return;
        if (isDesktopCaja() && typeof focusScanner === 'function') focusScanner();
      }, 40);
    }

    // Cierra una ventana como si se tocara la ✕. Devuelve true si se cerró.
    function softCloseModal(el) {
      if (!el) return false;
      const id = el.id;
      if (id === 'entryGateModal') return false;               // pantalla de bloqueo: nunca
      if (id === 'secretModal') {                               // PIN: solo si se puede cancelar
        if (el.dataset.cancelable === '1') { closeSecretModal(); afterModalClosed(); return true; }
        return false;
      }
      if (id === 'qrModal') { cancelQrView(); return true; }    // cancela el QR en Mercado Pago
      if (id === 'mixedModal') { cancelMixedView(); return true; }
      if (id === 'cardModal' && typeof cancelCardView === 'function') { cancelCardView(); return true; }
      if (el.dataset.dirty === '1' && !MODAL_NO_CONFIRM.has(id)) {
        if (!confirm('¿Cerrar esta ventana? Se pierde lo que escribiste.')) return false;
      }
      if (el.dataset.dynamic === '1') el.remove();
      else el.classList.remove('open');
      el.dataset.dirty = '';
      afterModalClosed();
      return true;
    }

    // Marca la ventana como "con cambios" cuando se escribe algo adentro.
    document.addEventListener('input', (ev) => {
      const bd = ev.target && ev.target.closest ? ev.target.closest('.modal-backdrop') : null;
      if (bd) bd.dataset.dirty = '1';
    }, true);

    // Cada vez que una ventana se abre, arranca limpia.
    try {
      const mo = new MutationObserver(list => {
        list.forEach(m => {
          const el = m.target;
          if (el.classList && el.classList.contains('modal-backdrop') && el.classList.contains('open') && !(m.oldValue || '').includes('open')) {
            el.dataset.dirty = '';
          }
        });
      });
      mo.observe(document.body, { attributes: true, attributeFilter: ['class'], attributeOldValue: true, subtree: true });
    } catch (e) {}

    // Tocar afuera de la ventana (en el fondo oscuro) la cierra.
    let backdropDownTarget = null;
    document.addEventListener('mousedown', (ev) => {
      backdropDownTarget = (ev.target && ev.target.classList && ev.target.classList.contains('modal-backdrop')) ? ev.target : null;
    }, true);
    document.addEventListener('click', (ev) => {
      const t = ev.target;
      if (!t || !t.classList || !t.classList.contains('modal-backdrop')) return;
      if (backdropDownTarget !== t) return; // empezó adentro (por ej. al seleccionar texto)
      backdropDownTarget = null;
      softCloseModal(t);
    }, true);

    // Esc cierra la ventana de más arriba.
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (document.body.classList.contains('customer-mode')) return;
      const top = topOpenModal();
      e.preventDefault();
      e.stopImmediatePropagation();
      if (top) softCloseModal(top);
      else if (isDesktopCaja() && typeof focusScanner === 'function') focusScanner();
    }, true);

    // Lector siempre listo: si nadie está escribiendo en otro casillero,
    // lo que llega del lector (o del teclado) va al casillero de productos.
    document.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (document.body.classList.contains('customer-mode')) return;
      if (document.getElementById('mobileOwnerView')?.style.display === 'flex') return;
      if (document.getElementById('cashierView')?.style.display === 'none') return;
      const inp = document.getElementById('barcodeInput');
      if (!inp) return;
      const a = document.activeElement;
      if (a === inp) return;
      if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable)) return;
      if (openModalsList().length) return;
      if (e.key && e.key.length === 1) {
        inp.focus(); // la letra o el número cae en el casillero
      } else if (e.key === 'Enter' && a && a.tagName === 'BUTTON') {
        // Evita que un Enter del lector vuelva a "tocar" el último botón usado.
        e.preventDefault();
        inp.focus();
      }
    }, true);
