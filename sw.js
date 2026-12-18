const CACHE_NAME = 'sura-lite-v3';
const CORE = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
// Адреса должны совпадать с <script> и <link> в index.html
const LIBS = [
  'https://cdn.tailwindcss.com/3.4.17',
  'https://unpkg.com/lucide@1.94.0/dist/umd/lucide.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })));
    // no-cors: ответ «непрозрачный», но для <script> и <link> он подходит
    await Promise.all(LIBS.map(async (u) => {
      try { await cache.put(u, await fetch(u, { mode: 'no-cors' })); } catch (e) { /* докэшируется позже */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('sura-lite-') && k !== CACHE_NAME).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Библиотеки с фиксированной версией и шрифты: сначала кэш
  if (LIBS.includes(req.url) || url.hostname === 'fonts.gstatic.com') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const hit = await cache.match(req.url);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') cache.put(req.url, res.clone());
      return res;
    })());
    return;
  }

  // Облако, Gemini и всё чужое не трогаем: там нужны только свежие данные
  if (url.origin !== self.location.origin) return;

  // Свои файлы: сначала сеть, без сети — кэш
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch (e) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return cache.match('./index.html');
      throw e;
    }
  })());
});
