// MATH-HUB // SERVICE WORKER: app e dispense disponibili offline
// - guscio dell'app (html, js, css, font, librerie): servito dalla cache e aggiornato in sottofondo
// - catalog.json e manifest dei PDF: prima la rete, la cache se si e' offline
// - PDF: dalla cache (l'URL contiene ?v=<sha256>, quindi una versione nuova e' un URL nuovo; li scarica offline.js)
const SHELL = 'mh-shell-v8';
const DATA = 'mh-data';
const PDF = 'mh-pdf';

const KATEX_FONTS = ['AMS-Regular', 'Caligraphic-Bold', 'Caligraphic-Regular', 'Fraktur-Bold', 'Fraktur-Regular', 'Main-Bold',
    'Main-BoldItalic', 'Main-Italic', 'Main-Regular', 'Math-BoldItalic', 'Math-Italic', 'SansSerif-Bold', 'SansSerif-Italic',
    'SansSerif-Regular', 'Script-Regular', 'Size1-Regular', 'Size2-Regular', 'Size3-Regular', 'Size4-Regular', 'Typewriter-Regular']
    .map(f => `vendor/katex/fonts/KaTeX_${f}.woff2`);

const SHELL_FILES = [
    './', 'index.html', 'css/base.css', 'css/shell.css', 'css/pages.css', 'css/reader.css', 'css/settings.css', 'manifest.webmanifest',
    'app.js', 'arrange.js', 'backdrop.js', 'backdrop-engine.js', 'cards.js', 'config.js', 'desktop.js', 'dock.js', 'glass.js', 'graph.js', 'home.js', 'icons.js', 'library.js', 'notes.js',
    'offline.js', 'palette.js', 'pdfviewer.js', 'prefs.js', 'progress.js', 'refs.js', 'search.js', 'settings.js', 'texlite.js', 'ui.js',
    'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png',
    'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/3d-force-graph/3d-force-graph.min.js',
    'vendor/katex/katex.min.css', 'vendor/katex/katex.min.js', 'vendor/katex/contrib/auto-render.min.js', ...KATEX_FONTS,
    '../fonts/fonts.css', '../fonts/jetbrains-mono-latin-480c06.woff2', '../fonts/jetbrains-mono-latin-ext-ba1653.woff2',
    '../fonts/vt323-latin-bf1924.woff2', '../fonts/vt323-latin-ext-d700ec.woff2',
    '../fonts/space-mono-latin-0319ea.woff2', '../fonts/space-mono-latin-e04b1d.woff2', '../fonts/space-mono-latin-ext-1badec.woff2', '../fonts/space-mono-latin-ext-3c18ea.woff2',
];

self.addEventListener('install', (e) => {
    e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
    e.waitUntil((async () => {
        for (const k of await caches.keys()) if (k.startsWith('mh-shell-') && k !== SHELL) await caches.delete(k);
        await self.clients.claim();
    })());
});

// no-cache: chiede sempre al server se il file e' cambiato (304 se no), cosi' un aggiornamento del sito arriva
// alla visita successiva e non dopo la scadenza della cache HTTP
const fromNetwork = async (req, cacheName) => {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok && res.type !== 'opaque') (await caches.open(cacheName)).put(req, res.clone());
    return res;
};

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== location.origin) return;
    const path = url.pathname;

    // PDF: cache, altrimenti rete (e si salva)
    if (path.includes('/library/pdf/') || (path.endsWith('/library/search.json') && url.searchParams.has('v'))) {
        e.respondWith(caches.match(req, { cacheName: PDF }).then(hit => hit || fromNetwork(req, PDF)));
        return;
    }
    // dati che cambiano a ogni build: rete, poi cache (ignorando ?query)
    if (path.endsWith('/data/catalog.json') || path.endsWith('/library/manifest.json') || path.endsWith('/library/search.json')) {
        const key = url.origin + path;
        e.respondWith(fetch(req).then(async res => {
            if (res.ok) (await caches.open(DATA)).put(key, res.clone());
            return res;
        }).catch(() => caches.match(key, { cacheName: DATA }).then(hit => hit || Response.error())));
        return;
    }
    // pagine dell'app: rete, poi la copia in cache (l'app e' una sola pagina con router a hash)
    if (req.mode === 'navigate') {
        pendingUpdate = false; // una pagina nuova carica gia' i file aggiornati
        e.respondWith(fetch(req).catch(() => caches.match('index.html', { cacheName: SHELL })));
        return;
    }
    // resto del guscio: cache subito, aggiornamento in sottofondo; se il file e' cambiato la pagina lo viene a sapere
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
        const fresh = fromNetwork(req, SHELL).then(res => {
            if (hit && res.ok && changed(hit, res)) notifyUpdate();
            return res;
        }).catch(() => hit);
        if (hit) { e.waitUntil(fresh); return hit; }
        return fresh;
    }));
});

// stessa versione = stesso ETag (GitHub Pages) o stessa data di modifica (server locali)
const versionOf = (res) => res.headers.get('etag') || res.headers.get('last-modified');
const changed = (a, b) => { const va = versionOf(a), vb = versionOf(b); return !!va && !!vb && va !== vb; };

// La pagina puo' non essere ancora in ascolto quando ci si accorge del cambiamento (succede mentre carica):
// il service worker se lo ricorda e risponde quando la pagina chiede ("mh-hello").
let pendingUpdate = false, lastNotice = 0;
async function notifyUpdate() {
    pendingUpdate = true;
    if (Date.now() - lastNotice < 5000) return;
    lastNotice = Date.now();
    for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'mh-update' });
}
self.addEventListener('message', (e) => {
    if (e.data?.type === 'mh-hello' && pendingUpdate) e.source?.postMessage({ type: 'mh-update' });
});
