/* ゲーデル数化アプリ Service Worker — 完全オフライン動作（外部依存ゼロ） */
const CACHE = 'godel-v7';
const ASSETS = ['./', './index.html', './manifest.webmanifest',
  './icon.png?v=2', './icon-192.png?v=2', './apple-touch-icon.png?v=2', './favicon-32.png?v=2'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const save = (res) => {
    // 正常なレスポンスだけ保存（404・エラーをキャッシュしない）
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  };
  if (req.mode === 'navigate') {
    // ページ本体はネット優先で更新をすぐ届ける。ただし電波が弱く2.5秒待っても来なければ、
    // 保存済みの画面を先に出す（届いた新しい版は次に開いた時に使う）
    const isApp = ['./', './index.html'].some((u) => new URL(u, self.location).pathname === new URL(req.url).pathname);
    const saved = () => caches.match('./index.html');
    const net = fetch(req).then((res) => {
      if (!isApp || !res.ok) return res;
      const copy = res.clone();
      return caches.open(CACHE).then((c) => c.put('./index.html', copy)).then(() => res, () => res);
    });
    e.waitUntil(net.catch(() => {}));
    const slow = new Promise((r) => setTimeout(r, 2500)).then(saved).then((r) => (isApp && r) || net);
    e.respondWith(Promise.race([net, slow]).catch(() => saved()));
    return;
  }
  // その他（アイコン・manifest）はキャッシュ優先
  e.respondWith(caches.match(req).then((cached) => cached || fetch(req).then(save)));
});
