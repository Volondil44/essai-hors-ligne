var CACHE = 'essai-v1';
var FICHIERS = [
  'index.html',
  'style.css',
  'app.js',
  'manifest.webmanifest',
  'icon-180.png',
  'icon-512.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) { return cache.addAll(FICHIERS); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (noms) {
      return Promise.all(noms.filter(function (n) { return n !== CACHE; })
        .map(function (n) { return caches.delete(n); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var requete = event.request;
  if (requete.method !== 'GET') { return; }
  event.respondWith(
    caches.match(requete, { ignoreSearch: true }).then(function (trouve) {
      if (trouve) { return trouve; }
      return fetch(requete).catch(function () {
        if (requete.mode === 'navigate') { return caches.match('index.html'); }
        return Response.error();
      });
    })
  );
});
