// MATH-HUB // DOVE ERI RIMASTO: ultima pagina letta e segnalibri per ogni dispensa (solo su questo dispositivo)
const LAST_KEY = 'mhLastRead';      // { slug: { page, at } }
const BM_KEY = 'mhBookmarks';       // { slug: [{ page, label, at }] }

const read = (k) => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage pieno o bloccato */ } };

export const progress = {
    last(slug) { return read(LAST_KEY)[slug] || null; },

    setPage(slug, page) {
        const all = read(LAST_KEY);
        if (all[slug]?.page === page) return;
        all[slug] = { page, at: new Date().toISOString() };
        write(LAST_KEY, all);
    },

    // dispense lette, la piu' recente per prima
    recent() {
        return Object.entries(read(LAST_KEY)).map(([slug, v]) => ({ slug, ...v })).sort((a, b) => b.at.localeCompare(a.at));
    },

    bookmarks(slug) { return (read(BM_KEY)[slug] || []).slice().sort((a, b) => a.page - b.page); },

    toggleBookmark(slug, page, label = '') {
        const all = read(BM_KEY);
        const list = all[slug] || [];
        const i = list.findIndex(b => b.page === page);
        if (i >= 0) list.splice(i, 1);
        else list.push({ page, label, at: new Date().toISOString() });
        if (list.length) all[slug] = list; else delete all[slug];
        write(BM_KEY, all);
        return i < 0;
    },
};
