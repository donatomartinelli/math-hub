// MATH-HUB // OFFLINE E INSTALLAZIONE
// Registra il service worker, scarica in cache tutte le dispense del manifest (e solo quelle),
// segnala versioni nuove e offre il pulsante di installazione quando il browser lo permette.
import { desktop } from './desktop.js';

const PDF_CACHE = 'mh-pdf';
const VERSIONS_KEY = 'mhPdfVersions';

const listeners = new Set();
export const offline = {
    state: { supported: !desktop && 'serviceWorker' in navigator && 'caches' in window, saved: 0, total: 0, busy: false, updated: [], online: navigator.onLine, updateReady: false },
    onChange(fn) { listeners.add(fn); fn(this.state); },
    set(patch) { Object.assign(this.state, patch); listeners.forEach(fn => fn(this.state)); },
};

export function registerServiceWorker() {
    if (!offline.state.supported) return;
    navigator.serviceWorker.register('sw.js').catch(err => console.warn('service worker', err));
    // versione nuova dell'app: file del guscio cambiati sul server, oppure un service worker nuovo che prende il controllo
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('message', (e) => { if (e.data?.type === 'mh-update') offline.set({ updateReady: true }); });
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) offline.set({ updateReady: true }); });
    // chiede al service worker se nel frattempo ha visto file nuovi (ripetuto: i controlli finiscono dopo il caricamento)
    const hello = () => navigator.serviceWorker.controller?.postMessage({ type: 'mh-hello' });
    [0, 3000, 10000].forEach(ms => setTimeout(hello, ms));
    addEventListener('online', () => offline.set({ online: true }));
    addEventListener('offline', () => offline.set({ online: false }));
}

// Scarica le dispense mancanti; toglie dalla cache le versioni vecchie e le materie sparite
export async function syncPdfs(library) {
    if (!offline.state.supported || !library.manifest?.pdfs?.length || offline.state.busy) return;
    const pdfs = library.manifest.pdfs;
    const wanted = new Map(pdfs.map(p => [library.pdfUrl(p.slug), p]));
    const cache = await caches.open(PDF_CACHE);

    // indice della ricerca: si tiene con i PDF (stesso criterio: versione nell'URL), ma non conta tra le dispense
    const searchUrl = library.manifest.search?.sha256 ? library.searchUrl() : null;
    for (const req of await cache.keys()) if (!wanted.has(req.url) && req.url !== searchUrl) await cache.delete(req);

    let prev = {};
    try { prev = JSON.parse(localStorage.getItem(VERSIONS_KEY)) || {}; } catch { /* niente */ }
    const updated = pdfs.filter(p => prev[p.slug] && prev[p.slug] !== p.sha256).map(p => p.title);

    const missing = [];
    for (const url of wanted.keys()) if (!(await cache.match(url))) missing.push(url);
    offline.set({ total: wanted.size, saved: wanted.size - missing.length, busy: missing.length > 0 });

    for (const url of missing) {
        if (!navigator.onLine) break;
        try {
            const res = await fetch(url);
            if (res.ok) await cache.put(url, res);
            offline.set({ saved: offline.state.saved + 1 });
        } catch (err) { console.warn('offline: download fallito', url, err); }
    }
    if (searchUrl && navigator.onLine && !(await cache.match(searchUrl))) {
        try { const res = await fetch(searchUrl); if (res.ok) await cache.put(searchUrl, res); }
        catch (err) { console.warn('offline: indice di ricerca non scaricato', err); }
    }
    const done = offline.state.saved === wanted.size;
    if (done) localStorage.setItem(VERSIONS_KEY, JSON.stringify(Object.fromEntries(pdfs.map(p => [p.slug, p.sha256]))));
    offline.set({ busy: false, updated: done ? updated : [] });
}

// --- installazione ----------------------------------------------------------------------
let deferred = null;
export const install = {
    available: false,
    standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    ios: /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    onChange: null,
    async prompt() {
        if (!deferred) return false;
        deferred.prompt();
        const { outcome } = await deferred.userChoice;
        deferred = null; this.available = false; this.onChange?.();
        return outcome === 'accepted';
    },
};
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; install.available = true; install.onChange?.(); });
addEventListener('appinstalled', () => { deferred = null; install.available = false; install.standalone = true; install.onChange?.(); });
