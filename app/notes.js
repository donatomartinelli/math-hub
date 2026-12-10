// MATH-HUB // EVIDENZIAZIONI E NOTE
// Salvate nel browser (localStorage "mhNotes"), per dispensa. Ogni voce ricorda il testo evidenziato e i
// rettangoli in frazioni della pagina (validi a ogni zoom) e l'impronta del PDF: se la dispensa viene
// ricompilata, il lettore la ritrova cercando il testo. Esporta / importa in JSON per passarle tra dispositivi.

const KEY = 'mhNotes';

const read = () => {
    try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v?.items) ? v.items : []; } catch { return []; }
};
let items = read();
const listeners = new Set();
const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ version: 1, items })); } catch (err) { console.warn('note non salvate', err); }
    listeners.forEach(fn => fn());
};
// un'altra scheda del browser ha cambiato le note
addEventListener('storage', (e) => { if (e.key === KEY) { items = read(); listeners.forEach(fn => fn()); } });

const byPos = (a, b) => a.page - b.page || (a.rects?.[0]?.[1] ?? 0) - (b.rects?.[0]?.[1] ?? 0);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export const notes = {
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    all() { return [...items].sort((a, b) => a.slug.localeCompare(b.slug) || byPos(a, b)); },
    list(slug) { return items.filter(x => x.slug === slug).sort(byPos); },
    get(id) { return items.find(x => x.id === id) || null; },
    add({ slug, sha, page, rects, text, note = '' }) {
        const now = new Date().toISOString();
        const it = { id: newId(), slug, sha, page, rects, text, note, created: now, updated: now };
        items.push(it); save();
        return it;
    },
    update(id, patch) {
        const it = items.find(x => x.id === id);
        if (!it) return null;
        Object.assign(it, patch, { updated: new Date().toISOString() });
        save();
        return it;
    },
    remove(id) { items = items.filter(x => x.id !== id); save(); },

    exportJson() { return JSON.stringify({ app: 'math-hub', version: 1, exported: new Date().toISOString(), items }, null, 2); },
    // unisce: a parita' di id vince la versione modificata piu' di recente
    importJson(text) {
        const data = JSON.parse(text);
        const incoming = Array.isArray(data) ? data : data?.items;
        if (!Array.isArray(incoming)) throw new Error('file non valido: manca "items"');
        let added = 0, changed = 0;
        for (const x of incoming) {
            if (!x?.id || !x.slug || !x.page || typeof x.text !== 'string') continue;
            const i = items.findIndex(y => y.id === x.id);
            if (i === -1) { items.push(x); added++; }
            else if ((x.updated || '') > (items[i].updated || '')) { items[i] = x; changed++; }
        }
        save();
        return { added, changed };
    },
    exportMarkdown(titleOf) {
        const out = [`# Note di math-hub`, '', `_esportate il ${new Date().toLocaleString('it-IT')}_`, ''];
        let slug = null;
        for (const x of this.all()) {
            if (x.slug !== slug) { slug = x.slug; out.push('', `## ${titleOf(slug)}`, ''); }
            out.push(`- **pag. ${x.page}** — «${x.text}»`);
            if (x.note) out.push(...x.note.split('\n').map(l => `  > ${l}`));
        }
        return out.join('\n') + '\n';
    },
};
