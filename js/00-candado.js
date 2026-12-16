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

    /* ---------- v30 · Candado de conexiones (Content-Security-Policy) ----------
       La caja solo puede conectarse con lo que usa: su propia página, la nube de Paso, el login de Google,
       la función de Mercado Pago y Telegram. Si alguna vez se colara un programa trucho, no podría mandar
       datos a otro lado. (GitHub Pages no deja poner cabeceras, por eso va acá: una vez puesta, no se puede aflojar.) */
    (function pasoSetCsp() {
      try {
        if (document.querySelector('meta[http-equiv="Content-Security-Policy"]')) return;
        const connect = ["'self'", 'https://' + PASO_FB_HOST, 'https://identitytoolkit.googleapis.com', 'https://securetoken.googleapis.com',
          'https://us-central1-pasominimarket.cloudfunctions.net', 'https://api.telegram.org'];
        if (PASO_LOCAL_TEST) connect.push('https://demo-default-rtdb.firebaseio.com');
        const csp = [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob: https://*.mercadopago.com https://*.mlstatic.com",
          "media-src 'self' data: blob:",
          "font-src 'self' data:",
          'connect-src ' + connect.join(' '),
          "worker-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'self'"
        ].join('; ');
        const m = document.createElement('meta');
        m.httpEquiv = 'Content-Security-Policy';
        m.content = csp;
        (document.head || document.documentElement).prepend(m);
        window.__pasoCspBlocked = [];
        document.addEventListener('securitypolicyviolation', e => {
          try { window.__pasoCspBlocked.push((e.violatedDirective || '') + ' ' + (e.blockedURI || '') + ' @' + (e.sourceFile || '').split('/').pop() + ':' + (e.lineNumber || '')); console.warn('Paso: conexión bloqueada', e.violatedDirective, e.blockedURI); } catch (err) {}
        });
      } catch (e) {}
    })();
