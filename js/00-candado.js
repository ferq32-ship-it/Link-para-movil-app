    /* =========================================================
       v24 · CANDADO (anti-copia)
       La caja solo arranca en la dirección de Paso y solo se conecta a la nube de Paso.
       No pide contraseñas ni internet: mira la dirección de la página y la de la nube.
       ========================================================= */
    const PASO_HOME_HOST = 'ferq32-ship-it.github.io';
    const PASO_HOME_PATH = '/link-para-movil-app';
    const PASO_FB_HOST = 'pasominimarket-default-rtdb.firebaseio.com';
    const PASO_LOCAL_TEST = ['localhost', '127.0.0.1'].includes(location.hostname);
    function pasoHomeOk() {
      if (PASO_LOCAL_TEST) return true;
      return location.hostname.toLowerCase() === PASO_HOME_HOST && location.pathname.toLowerCase().startsWith(PASO_HOME_PATH);
    }
    function pasoFbAllowed(url) {
      if (!url) return true;
      try {
        const h = new URL(String(url).trim()).hostname.toLowerCase();
        if (h === PASO_FB_HOST || /^pasominimarket(-default-rtdb)?\.[a-z0-9-]+\.firebasedatabase\.app$/.test(h)) return true;
        return PASO_LOCAL_TEST && h === 'demo-default-rtdb.firebaseio.com';
      } catch (e) { return false; }
    }
    if (!pasoHomeOk()) {
      try { window.stop(); } catch (e) {}
      const lockHtml = '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Paso</title></head>' +
        '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0b0b0b;color:#e4e4e7;font-family:system-ui,sans-serif;text-align:center;padding:24px;">' +
        '<div><div style="font-size:3rem;">🔒</div><h1 style="font-size:1.4rem;">Este programa es de Paso — Bebidas y Mini Market</h1>' +
        '<p style="color:#a1a1aa;">No está autorizado para funcionar en esta dirección.</p></div></body>';
      const showLock = () => { document.documentElement.innerHTML = lockHtml; };
      showLock(); setTimeout(showLock, 0); setTimeout(showLock, 300);
      throw new Error('Paso: dirección no autorizada');
    }
