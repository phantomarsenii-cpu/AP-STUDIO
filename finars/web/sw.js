// Работа без интернета. Сначала сеть (всегда свежая версия), при обрыве — сохранённое. Данные человека здесь не лежат.
const NAME = 'finars-web-4'
const FILES = ['./', 'index.html', 'css/app.css', 'css/looks.css', 'css/heroes.css', 'manifest.webmanifest', ...['app', 'backup', 'bank', 'bill', 'bills', 'core', 'count', 'documents', 'entry', 'forms', 'funnel', 'icons', 'lock', 'looks', 'mesh', 'money', 'news', 'paper', 'pit', 'recap', 'reports', 'shop', 'stock', 'store', 'strings', 'ui', 'voice', 'xlsx', 'zip'].map(n => `js/${n}.js`), 'img/bill.html', ...['logo', 'logo_reference', 'qr_download', 'wave_top', 'wave_bottom_left', 'wave_bottom_right', 'icon-180', 'icon-192'].map(n => `img/${n}.png`)]
addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => skipWaiting())))
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('finars-web-') && n !== NAME).map(n => caches.delete(n)))).then(() => clients.claim())))
addEventListener('fetch', e => {
  const r = e.request
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return
  e.respondWith(fetch(r).then(a => { if (a.ok) { const c = a.clone(); e.waitUntil(caches.open(NAME).then(s => s.put(r, c))) } return a }).catch(() => caches.match(r, { ignoreSearch: true }).then(a => a ?? Response.error())))
})
