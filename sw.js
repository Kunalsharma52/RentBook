const CACHE = 'rentbook-v5';

const FILES = [
    'index',
    'login',
    'register',
    'rooms',
    'tenants',
    'payments',
    'rent',
    'expenses',
    'properties',
    'reports',
    'settings'
]
    .map(n => n + '.html')
    .concat(
        'assets/app.css',
        'assets/app.js',
        'assets/auth.css',
        'manifest.json'
    );

self.addEventListener('install', e =>
    e.waitUntil(
        caches.open(CACHE)
            .then(c => c.addAll(FILES))
            .then(() => self.skipWaiting())
    )
);

self.addEventListener('activate', e =>
    e.waitUntil(
        caches.keys()
            .then(keys =>
                Promise.all(
                    keys
                        .filter(k => k !== CACHE)
                        .map(k => caches.delete(k))
                )
            )
            .then(() => self.clients.claim())
    )
);

// Network first, cached copy when offline.

self.addEventListener('fetch', e => {
    if (
        e.request.method !== 'GET' ||
        new URL(e.request.url).origin !== location.origin
    ) {
        return;
    }

    e.respondWith(
        fetch(e.request)
            .then(res => {
                if (res.ok) {
                    const copy = res.clone();

                    caches.open(CACHE)
                        .then(c => c.put(e.request, copy));
                }

                return res;
            })
            .catch(() =>
                caches.match(e.request, {
                    ignoreSearch: true
                })
            )
    );
});