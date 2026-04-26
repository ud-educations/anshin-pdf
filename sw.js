/* ============================================================
   あんしんPDFサポーター — Service Worker v2
   キャッシュ戦略最適化版
============================================================ */
const CACHE_VERSION = 'anshin-pdf-v6'; // Phase3(final) updated
const STATIC_CACHE  = CACHE_VERSION + '-static';
const DYNAMIC_CACHE = CACHE_VERSION + '-dynamic';

// 必須キャッシュ（アプリ起動に必要）
const PRECACHE_STATIC = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './i18n.js',
  './kanji.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './ogp.png',
];

// 外部リソース（ネットワーク優先）
const NETWORK_FIRST = [
  'https://cdnjs.cloudflare.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
  'https://www.googletagmanager.com',
];

/* ── インストール ── */
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(STATIC_CACHE)
      .then(c => c.addAll(PRECACHE_STATIC))
      .then(() => self.skipWaiting())
      .catch(err => console.warn('SW install error:', err))
  );
});

/* ── アクティベート: 旧バージョンのキャッシュを削除 ── */
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(k => k !== STATIC_CACHE && k !== DYNAMIC_CACHE)
          .map(k => caches.delete(k))
      )
    ).then(() => self.clients.claim())
  );
});

/* ── フェッチ戦略 ── */
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = e.request.url;

  // 外部リソース: ネットワーク優先 → キャッシュフォールバック
  if (NETWORK_FIRST.some(origin => url.startsWith(origin))) {
    e.respondWith(networkFirstStrategy(e.request, DYNAMIC_CACHE));
    return;
  }

  // 静的アセット: キャッシュ優先 → ネットワーク → バックグラウンド更新
  e.respondWith(staleWhileRevalidate(e.request, STATIC_CACHE));
});

/* キャッシュ優先＋バックグラウンド更新 (Stale-While-Revalidate) */
async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const networkPromise = fetch(request).then(response => {
    if (response && response.status === 200) {
      cache.put(request, response.clone());
    }
    return response;
  }).catch(() => null);
  return cached || await networkPromise;
}

/* ネットワーク優先＋キャッシュフォールバック */
async function networkFirstStrategy(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response && response.status === 200 && response.type !== 'opaque') {
      const cache = await caches.open(cacheName);
      cache.put(request, response.clone());
    }
    return response;
  } catch(e) {
    const cached = await caches.match(request);
    return cached || new Response('Network error', { status: 503 });
  }
}

/* ── アップデート通知 (クライアントへメッセージ送信) ── */
self.addEventListener('message', e => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});
