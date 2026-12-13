// MATH-HUB // PROGRAMMA PER WINDOWS (desktop/)
// Le dispense sono dentro l'installer. Quando c'e' rete il programma guarda se sul sito ne sono uscite di nuove:
// scarica solo i PDF cambiati, li controlla con lo sha256 del manifest e li usa dal riavvio successivo (o subito,
// con [ ricarica ]). Nel browser questo modulo non fa niente: li' ci pensano sw.js e offline.js.
export const desktop = window.__MATH_HUB_DESKTOP__ || null; // { version }, scritto da desktop/src-tauri/src/main.rs

const SITE = 'https://donatomartinelli.github.io/math-hub/';
const RELEASES = 'https://api.github.com/repos/DonatoMartinelli/math-hub/releases/latest';
const CACHE = 'mh-content';
const CURRENT = `${SITE}desktop/current.json`; // { manifest, catalog } dell'ultimo aggiornamento completo
const blobKey = (sha) => `${SITE}desktop/${sha}`;

// file descritti da un manifest: i PDF e l'indice della ricerca
const filesOf = (m) => [...m.pdfs.map(p => ({ sha: p.sha256, url: `${SITE}library/pdf/${p.file}?v=${p.sha256.slice(0, 12)}`, title: p.title })),
    ...(m.search?.sha256 ? [{ sha: m.search.sha256, url: `${SITE}library/${m.search.file || 'search.json'}?v=${m.search.sha256.slice(0, 12)}` }] : [])];

const sha256 = async (buf) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
const getJson = async (url) => { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };

// contenuti scaricati piu' nuovi di quelli dell'installer: { manifest, catalog, blobs: sha -> indirizzo }, altrimenti null
export async function downloadedContent(bundled) {
    try {
        const cache = await caches.open(CACHE);
        const cur = await (await cache.match(CURRENT))?.json();
        if (!cur || cur.manifest.generatedAt <= bundled.generatedAt) return null;
        const own = new Set(filesOf(bundled).map(f => f.sha));
        const blobs = new Map();
        for (const f of filesOf(cur.manifest)) {
            if (own.has(f.sha)) continue;
            const hit = await cache.match(blobKey(f.sha));
            if (!hit) return null; // aggiornamento incompleto: si resta su quello dell'installer
            blobs.set(f.sha, URL.createObjectURL(await hit.blob()));
        }
        return { ...cur, blobs };
    } catch (err) { console.warn('contenuti scaricati', err); return null; }
}

// cerca dispense nuove sul sito; restituisce i titoli di quelle cambiate ([] = niente di nuovo)
export async function updateContent(library, onProgress) {
    if (!navigator.onLine || !library.manifest) return [];
    const manifest = await getJson(`${SITE}library/manifest.json`);
    if (manifest.generatedAt <= library.manifest.generatedAt) return [];
    const catalog = await getJson(`${SITE}data/catalog.json`);
    if (catalog.sourceCommit !== manifest.sourceCommit) return []; // pubblicazione a meta': alla prossima
    const cache = await caches.open(CACHE);
    const have = new Set([...filesOf(library.bundled), ...filesOf(library.manifest)].map(f => f.sha));
    const wanted = filesOf(manifest).filter(f => !have.has(f.sha));
    let n = 0;
    for (const f of wanted) {
        onProgress?.(n++, wanted.length);
        if (await cache.match(blobKey(f.sha))) continue;
        const r = await fetch(f.url);
        if (!r.ok) throw new Error(`${f.url}: HTTP ${r.status}`);
        const buf = await r.arrayBuffer();
        if (await sha256(buf) !== f.sha) throw new Error(`${f.url}: contenuto diverso da quello del manifest`);
        await cache.put(blobKey(f.sha), new Response(buf, { headers: { 'content-type': r.headers.get('content-type') || 'application/octet-stream' } }));
    }
    await cache.put(CURRENT, new Response(JSON.stringify({ manifest, catalog })));
    // via i file che non servono piu' ne' alla versione nuova ne' a quella aperta adesso
    const keep = new Set([CURRENT, ...filesOf(manifest).map(f => blobKey(f.sha)), ...filesOf(library.manifest).map(f => blobKey(f.sha))]);
    for (const req of await cache.keys()) if (!keep.has(req.url)) await cache.delete(req);
    return wanted.filter(f => f.title).map(f => f.title);
}

// versione piu' nuova del programma: { version, url } oppure null
export async function newerProgram() {
    const r = await fetch(RELEASES, { headers: { accept: 'application/vnd.github+json' } });
    if (!r.ok) return null;
    const rel = await r.json();
    const num = (v) => v.replace(/^v/, '').split('.').map(Number);
    const a = num(rel.tag_name || ''), b = num(desktop.version);
    const i = [0, 1, 2].find(k => (a[k] || 0) !== (b[k] || 0));
    return i !== undefined && (a[i] || 0) > (b[i] || 0) ? { version: rel.tag_name.replace(/^v/, ''), url: rel.html_url } : null;
}
