// MATH-HUB // RICERCA NEL TESTO DI TUTTE LE DISPENSE
// L'indice (library/search.json, testo di ogni pagina) lo genera la CI di math-tex con pdftotext.
// Si scarica una volta (e resta offline, come i PDF); la ricerca avviene tutta nel browser.

// minuscole e senza accenti: "proprieta" trova "proprietà". Su caratteri "normali" la lunghezza non cambia,
// cosi' le posizioni trovate nel testo normalizzato valgono anche nel testo originale.
export const norm = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "a b" -> due parole (devono esserci entrambe), "\"a b\"" -> una frase
export function parseQuery(q) {
    const terms = [];
    q.replace(/"([^"]+)"|(\S+)/g, (_, phrase, word) => { const t = norm((phrase || word).replace(/\s+/g, ' ').trim()); if (t) terms.push(t); });
    return [...new Set(terms)];
}

let index = null, loading = null, loadedUrl = null;

// { slug -> [{ raw, low }] } ; null se l'indice non c'e'
export function loadIndex(library) {
    const url = library.searchUrl();
    if (loadedUrl === url && (index || loading)) return index ? Promise.resolve(index) : loading;
    loadedUrl = url;
    loading = fetch(url).then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
    }).then(data => {
        index = Object.fromEntries((data.pdfs || []).map(p => [p.slug, {
            sha256: p.sha256,
            pages: p.pages.map(raw => {
                const low = norm(raw);
                return { raw: low.length === raw.length ? raw : low, low };
            }),
        }]));
        return index;
    }).catch(err => { console.warn('indice di ricerca non disponibile', err); loading = null; loadedUrl = null; return null; });
    return loading;
}

const count = (hay, t) => { let n = 0, i = 0; while ((i = hay.indexOf(t, i)) !== -1) { n++; i += t.length; } return n; };

// pagine in cui compaiono tutti i termini, raggruppate per dispensa
export function searchIndex(idx, terms, slugs) {
    const groups = [];
    for (const slug of slugs) {
        const d = idx[slug];
        if (!d) continue;
        const hits = [];
        d.pages.forEach((p, i) => {
            if (!terms.every(t => p.low.includes(t))) return;
            hits.push({ page: i + 1, score: terms.reduce((s, t) => s + count(p.low, t), 0), text: p });
        });
        if (hits.length) groups.push({ slug, hits, total: hits.reduce((s, h) => s + h.score, 0) });
    }
    return groups;
}

// estratto attorno alla prima occorrenza, con i termini evidenziati (nodi DOM, niente innerHTML)
export function snippet(p, terms, radius = 90) {
    let first = Infinity;
    for (const t of terms) { const i = p.low.indexOf(t); if (i !== -1 && i < first) first = i; }
    if (first === Infinity) first = 0;
    let a = Math.max(0, first - radius), b = Math.min(p.raw.length, first + radius * 2);
    if (a > 0) { const sp = p.raw.indexOf(' ', a); if (sp !== -1 && sp < first) a = sp + 1; }
    if (b < p.raw.length) { const sp = p.raw.lastIndexOf(' ', b); if (sp > first) b = sp; }
    const raw = p.raw.slice(a, b), low = p.low.slice(a, b);
    // intervalli da evidenziare
    const marks = [];
    for (const t of terms) { let i = 0; while ((i = low.indexOf(t, i)) !== -1) { marks.push([i, i + t.length]); i += t.length; } }
    marks.sort((x, y) => x[0] - y[0]);
    const out = [];
    if (a > 0) out.push('… ');
    let pos = 0;
    for (const [s, e] of marks) {
        if (s < pos) continue;
        if (s > pos) out.push(raw.slice(pos, s));
        const m = document.createElement('mark'); m.textContent = raw.slice(s, e); out.push(m);
        pos = e;
    }
    out.push(raw.slice(pos));
    if (b < p.raw.length) out.push(' …');
    return out;
}
