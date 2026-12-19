/* Service worker de Paso POS: permite abrir la caja sin internet.
   Con internet siempre toma la versión más nueva; sin internet usa la guardada. */
const CACHE = 'paso-pos-v32';
const ARCHIVOS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./css/styles.css",
  "./js/00-candado.js",
  "./js/00-arranque.js",
  "./js/00-core.js",
  "./js/00a-seguridad.js",
  "./js/00b-historial-y-control.js",
  "./js/00c-pedidos-tandas-etiquetas.js",
  "./js/00d-club-registro.js",
  "./js/00e-notas-ganadores-cumple.js",
  "./js/00f-qr-real.js",
  "./js/01-cloud-sync.js",
  "./js/02-telegram-alertas.js",
  "./js/04-fidelizacion-club.js",
  "./js/05-pantalla-doble-sync.js",
  "./js/06-caja.js",
  "./js/07-cobro.js",
  "./js/08-importador-stock.js",
  "./js/09-promos-retiros-admin.js",
  "./js/10-pin-etiquetas-catalogo.js",
  "./js/11-clientes-premios.js",
  "./js/12-proveedores.js",
  "./js/13-reportes-cierre-rotacion.js",
  "./js/14-vista-movil-dueno.js",
  "./js/15-segunda-pantalla.js",
  "./js/16-camara-movil.js",
  "./js/17-ventanas-y-lector.js",
  "./js/18-tarjeta-y-control.js",
  "./js/19-club-mes.js",
  "./js/20-espera-y-ultimo.js",
  "./js/21-seguridad.js",
  "./js/22-productos-celu.js",
  "./js/23-admin-menu.js",
  "./js/24-control-dia-y-barra.js",
  "./js/25-personas.js",
  "./js/26-v23-arreglos.js",
  "./js/27-pixel-motor.js",
  "./js/28-pantalla-cliente.js",
  "./js/29-clientes-y-canjes.js",
  "./js/30-resumen-negocio.js",
  "./js/31-v24-compra.js",
  "./js/32-v25-admin.js",
  "./js/33-v26-caja.js",
  "./js/34-v27-caja.js",
  "./js/35-v28-caja.js",
  "./js/36-v29-caja.js",
  "./js/37-v30-caja.js",
  "./js/38-v31-caja.js",
  "./js/39-v32-precios.js",
  "./paso-icon-192.png",
  "./paso-icon-512.png"
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => Promise.all(ARCHIVOS.map(url =>
      fetch(url, { cache: 'no-cache' }).then(res => { if (res && res.ok) return cache.put(url, res); }).catch(() => {})
    ))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase, Telegram, etc. no se tocan
  event.respondWith(
    new Promise(resolve => {
      let done = false;
      const fallback = () => caches.match(req.url, { ignoreSearch: true }).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : undefined));
      const timer = setTimeout(() => { if (!done) fallback().then(hit => { if (hit && !done) { done = true; resolve(hit); } }); }, 4000);
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(async res => {
        if (done) return;
        done = true; clearTimeout(timer);
        if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req.url, copy)); }
        // Una respuesta "redirigida" no puede entregarse a una navegación: se copia limpia.
        if (res && res.redirected && req.mode === 'navigate') {
          const body = await res.blob();
          resolve(new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers }));
        } else resolve(res);
      }).catch(() => {
        if (done) return;
        clearTimeout(timer);
        fallback().then(hit => { done = true; resolve(hit || new Response('Sin conexión', { status: 503 })); });
      });
    })
  );
});
