// MATH-HUB // MODALITA' STUDIO: i riferimenti (\ref) diventano schede accanto alla dispensa
// Un clic su un link interno non salta alla pagina: ritaglia dal PDF il pezzo citato (enunciato, definizione, sezione...)
// e lo mostra in una colonna a destra (sul telefono in un pannello dal basso). Le schede fissate restano anche dopo un riavvio.
//
// Il ritaglio parte dalla destinazione di hyperref (es. "thm.3.2") e arriva alla destinazione successiva della stessa
// pagina, oppure alla riga "Dimostrazione", oppure alla fine del testo della pagina (e prosegue su quella dopo).

const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v);
    }
    n.append(...children.filter(c => c !== null && c !== undefined));
    return n;
};

import { icon } from './icons.js';
import { stmtName } from './texlite.js';

const PIN_KEY = 'mhPinnedRefs';    // { slug: [{ dest, extra }] }
const KINDS = {
    thm: 'Teorema', teorema: 'Teorema', defn: 'Definizione', prop: 'Proposizione', lem: 'Lemma', cor: 'Corollario',
    corollario: 'Corollario', rem: 'Osservazione', exmp: 'Esempio', xca: 'Esercizio', chapter: 'Capitolo',
    section: 'Sezione', subsection: 'Sottosezione', 'paragraph*': 'Paragrafo', equation: 'Equazione',
};
// ancore che non chiudono un blocco (stanno dentro gli enunciati)
const INNER = new Set(['Item', 'page', 'Doc-Start', 'equation', 'figure', 'table', 'subfigure', 'AMS', 'Hfootnote', 'footnote', 'enumi', 'enumii', 'cite']);
const PROOF_RE = /^\s*(Dimostrazione|Dim\.|Proof)\b/i;
const MAX_FIRST = 340;   // altezza massima del primo ritaglio (punti PDF)
const MORE = 220;        // quanto aggiunge il pulsante +
const PAD = 3;
const ABOVE = 12;        // l'ancora di hyperref sta sulla prima riga: sopra c'e' ancora la cornice del riquadro
const BEFORE_NEXT = 10;  // ci si ferma un po' sopra l'ancora successiva (la sua cornice inizia prima)
const SIDE = 18;         // margine orizzontale, per le cornici dei riquadri

const readPins = () => { try { return JSON.parse(localStorage.getItem(PIN_KEY)) || {}; } catch { return {}; } };
const writePins = (v) => { try { localStorage.setItem(PIN_KEY, JSON.stringify(v)); } catch { /* niente */ } };

// negativo come nel lettore
const flip = (canvas) => {
    const ctx = canvas.getContext('2d');
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'difference'; ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.restore();
};

// --- geometria del documento (una volta per PDF) ---------------------------------------
class DocGeometry {
    constructor(doc) { this.doc = doc; this.anchors = null; this.pages = new Map(); }

    // ancore che chiudono un blocco, per pagina: [{ name, kind, top }] dall'alto in basso
    async boundaries(n) {
        if (!this.anchors) this.anchors = this.loadAnchors();
        return (await this.anchors).get(n) || [];
    }

    async loadAnchors() {
        const dests = await this.doc.getDestinations();
        const refIndex = new Map(), byPage = new Map();
        for (const [name, d] of Object.entries(dests)) {
            const kind = name.split('.')[0];
            if (INNER.has(kind) || !d || d[1]?.name !== 'XYZ' || d[3] == null) continue;
            const ref = d[0], key = typeof ref === 'number' ? `i${ref}` : `${ref.num}R${ref.gen}`;
            if (!refIndex.has(key)) refIndex.set(key, typeof ref === 'number' ? Promise.resolve(ref) : this.doc.getPageIndex(ref).catch(() => -1));
            const idx = await refIndex.get(key);
            if (idx < 0) continue;
            const list = byPage.get(idx + 1) || [];
            list.push({ name, kind, top: d[3] });
            byPage.set(idx + 1, list);
        }
        for (const list of byPage.values()) list.sort((a, b) => b.top - a.top);
        return byPage;
    }

    // testo della pagina: righe (y della linea di base, altezza, testo) e area utile
    async page(n) {
        if (this.pages.has(n)) return this.pages.get(n);
        const p = (async () => {
            const page = await this.doc.getPage(n);
            const [x0, y0, x1, y1] = page.view;
            const items = (await page.getTextContent()).items.filter(t => t.str && t.str.trim());
            const rows = items.map(t => ({ x: t.transform[4], y: t.transform[5], h: t.height || 9, w: t.width, s: t.str }));
            const H = y1 - y0;
            // intestazione (prima riga in alto) e numero di pagina (in basso) restano fuori
            const body = rows.filter(r => r.y < y1 - H * 0.07 && !(r.y < y0 + H * 0.08 && /^\s*\d+\s*$/.test(r.s)));
            const src = body.length ? body : rows;
            const left = Math.min(...src.map(r => r.x), x1), right = Math.max(...src.map(r => r.x + r.w), x0);
            return {
                page, rows, view: page.view,
                left: Math.max(x0, left - SIDE), right: Math.min(x1, right + SIDE),
                top: src.length ? Math.max(...src.map(r => r.y + r.h)) + PAD : y1,
                bottom: src.length ? Math.min(...src.map(r => r.y)) - PAD - 2 : y0,
            };
        })();
        this.pages.set(n, p);
        return p;
    }

    // dove finisce il blocco che parte a `top` sulla pagina n (null = continua sulla pagina dopo)
    async blockEnd(n, top, kind) {
        const pg = await this.page(n);
        const below = (await this.boundaries(n)).filter(b => b.top < top - ABOVE - 6).map(b => b.top + BEFORE_NEXT);
        const proof = kind === 'section' || kind === 'subsection' ? [] :
            pg.rows.filter(r => r.y + r.h < top - 4 && PROOF_RE.test(r.s)).map(r => r.y + r.h + PAD);
        const cands = [...below, ...proof];
        return cands.length ? Math.max(...cands) : null;
    }

    // pezzi di pagina da mostrare: [{ n, top, bottom }] (coordinate PDF, top > bottom)
    async slices(n, top, kind, extra = 0) {
        let budget = (kind === 'equation' ? 70 : MAX_FIRST) + extra;
        const out = [];
        let cur = n, from = top + ABOVE;
        for (let guard = 0; guard < 4 && budget > 20 && cur <= this.doc.numPages; guard++) {
            const pg = await this.page(cur);
            const start = Math.min(from, pg.top);
            // con + si va oltre la fine del blocco (es. per leggere la dimostrazione): conta solo lo spazio
            const end = kind === 'equation' || extra > 0 ? null : await this.blockEnd(cur, start, kind);
            const stop = Math.max(end ?? pg.bottom, start - budget, pg.bottom);
            if (start - stop > 4) out.push({ n: cur, top: start, bottom: stop });
            budget -= start - stop;
            // finito il blocco o finito lo spazio: basta; altrimenti si prosegue in cima alla pagina dopo
            if ((end != null && stop === end) || stop > pg.bottom + 1) break;
            cur++; from = Infinity;
        }
        return out;
    }
}

// --- pannello -----------------------------------------------------------------------------
export class RefPanel {
    constructor(root, { onGo, onGraph }) {
        this.root = root;
        this.onGo = onGo;          // (page, top) -> apre la dispensa li'
        this.onGraph = onGraph;    // (voce del catalogo) -> apre il grafo su quell'enunciato
        this.cards = [];           // [{ dest, extra, pinned, el, ... }]
        this.geo = null; this.doc = null; this.slug = null; this.catalog = []; this.invert = true;
        this.list = el('div', { class: 'refs-list' });
        this.count = el('span', { class: 'dim' });
        this.toggleBtn = el('button', { class: 'pdf-ib refs-toggle', type: 'button', title: 'Riduci il pannello', 'aria-label': 'Riduci il pannello', onclick: () => this.root.classList.toggle('collapsed') }, icon('down'));
        this.head = el('div', { class: 'refs-head' }, el('span', { class: 'refs-title', text: 'Riferimenti' }), this.count, this.toggleBtn);
        this.empty = el('p', { class: 'dim small refs-empty', text: 'Tocca un riferimento nella dispensa, per esempio il numero di un teorema: il pezzo citato compare qui. Con Ctrl e clic salti alla pagina.' });
        root.replaceChildren(this.head, this.empty, this.list);
        this.update();
    }

    // nuova dispensa aperta: ricarica le schede fissate
    async setDocument(doc, slug, catalogEntries) {
        if (doc === this.doc) return;
        this.doc = doc; this.slug = slug; this.catalog = catalogEntries || [];
        this.geo = new DocGeometry(doc);
        this.cards.forEach(c => c.el.remove());
        this.cards = [];
        for (const p of readPins()[slug] || []) await this.open(p.dest, { pinned: true, extra: p.extra || 0, restore: true });
        this.update();
    }

    setInvert(on) {
        this.invert = on;
        for (const c of this.cards) for (const cv of c.canvases) if (cv.inverted !== on) { flip(cv); cv.inverted = on; }
    }

    savePins() {
        const all = readPins();
        const pins = this.cards.filter(c => c.pinned && typeof c.dest === 'string').map(c => ({ dest: c.dest, extra: c.extra }));
        if (pins.length) all[this.slug] = pins; else delete all[this.slug];
        writePins(all);
    }

    update() {
        const n = this.cards.length;
        this.count.textContent = n ? `${n}` : '';
        this.empty.classList.toggle('hidden', n > 0);
        this.root.classList.toggle('has-cards', n > 0);
    }

    // voce del catalogo che corrisponde all'ancora (es. "thm.1.4" -> env thm, numero 1.4)
    entryFor(name, kind, n) {
        if (typeof name !== 'string') return null;
        const num = name.slice(name.indexOf('.') + 1);
        return this.catalog.find(x => x.env === kind && x.number === num) || this.catalog.find(x => x.number === num && x.page === n) || null;
    }

    // titolo: dal catalogo (tipo, numero, titolo), altrimenti dal nome dell'ancora
    describe(name, kind, n, e = this.entryFor(name, kind, n)) {
        if (typeof name !== 'string') return `Pagina ${n}`;
        const num = name.slice(name.indexOf('.') + 1);
        if (e) return `${e.type} ${num}${stmtName(e) ? ' · ' + stmtName(e) : ''}`;
        return `${KINDS[kind] || kind} ${num}`;
    }

    // apre (o porta in cima) la scheda di una destinazione
    async open(dest, { pinned = false, extra = 0, restore = false, from = null } = {}) {
        const doc = this.doc;
        if (!doc) return;
        const existing = this.cards.find(c => JSON.stringify(c.dest) === JSON.stringify(dest));
        if (existing) { if (pinned && !existing.pinned) this.pin(existing, true); this.list.prepend(existing.el); existing.el.classList.remove('folded'); this.flash(existing); return; }
        try {
            const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
            if (!explicit || doc !== this.doc) return;
            const n = (await doc.getPageIndex(explicit[0])) + 1;
            const kind = typeof dest === 'string' ? dest.split('.')[0] : '';
            const pg = await this.geo.page(n);
            const top = explicit[1]?.name === 'XYZ' && explicit[3] != null ? explicit[3] : pg.top;

            // la scheda non fissata piu' recente viene sostituita: e' un'anteprima
            if (!pinned && !restore) {
                const preview = this.cards.find(c => !c.pinned);
                if (preview) this.close(preview, false);
            }
            const card = { dest, kind, n, top, extra, pinned, canvases: [] };
            this.build(card);
            if (restore) this.list.append(card.el); else this.list.prepend(card.el);
            this.cards.push(card);
            this.update();
            if (from) { this.root.classList.remove('collapsed'); this.list.scrollTop = 0; this.flyFrom(from, card); }
            await this.draw(card);
            if (!restore) { this.root.classList.remove('collapsed'); this.list.scrollTop = 0; }
        } catch (err) { console.warn('riferimento', dest, err); }
    }

    // il riferimento cliccato "vola" nella colonna lungo un arco, poi la scheda si assesta (follow-through)
    flyFrom(fromEl, card) {
        const a = fromEl.getBoundingClientRect(), b = card.el.getBoundingClientRect();
        if (!a.width || !b.width || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const g = el('div', { class: 'ref-ghost' });
        Object.assign(g.style, { left: `${a.left}px`, top: `${a.top}px`, width: `${a.width}px`, height: `${a.height}px` });
        document.body.append(g);
        const dx = b.left - a.left, dy = b.top - a.top, sx = b.width / a.width, sy = Math.max(1, 90 / a.height);
        const lift = -Math.min(180, 60 + Math.abs(dx) * 0.25);
        g.animate([
            { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
            { transform: `translate(${dx * 0.5}px, ${dy * 0.5 + lift}px) scale(${(1 + sx) / 2}, ${(1 + sy) / 2})`, opacity: 0.8, offset: 0.5 },
            { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0 }],
        { duration: 440, easing: 'cubic-bezier(.4, 0, .2, 1)' }).finished.finally(() => g.remove());
        card.el.animate([
            { opacity: 0, transform: 'translateY(-10px) scale(0.97)' },
            { opacity: 1, transform: 'translateY(3px) scale(1.01)', offset: 0.7 },
            { opacity: 1, transform: 'none' }],
        { duration: 360, delay: 260, easing: 'cubic-bezier(.2, .8, .2, 1)', fill: 'backwards' });
    }

    build(card) {
        const btn = (name, title, fn) => el('button', { class: 'pdf-ib ref-ib', type: 'button', title, 'aria-label': title, onclick: fn }, icon(name, 18));
        card.pinBtn = btn('pin', 'Tieni questa scheda (resta anche dopo un riavvio)', () => {
            this.pin(card, !card.pinned);
            card.pinBtn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35) rotate(-18deg)', offset: 0.45 }, { transform: 'scale(1)' }], { duration: 360, easing: 'cubic-bezier(.2,.8,.2,1)' });
        });
        const entry = this.entryFor(card.dest, card.kind, card.n);
        card.body = el('div', { class: 'ref-body' });
        card.el = el('article', { class: 'ref-card' },
            el('header', { class: 'ref-head' },
                el('button', { class: 'ref-title', type: 'button', title: 'Riduci o espandi', onclick: () => card.el.classList.toggle('folded') }, icon('down', 14), el('span', { text: this.describe(card.dest, card.kind, card.n, entry) })),
                el('span', { class: 'ref-actions' },
                    card.pinBtn,
                    btn('plus', 'Mostra di più (anche la dimostrazione)', () => { card.extra += MORE; this.draw(card); if (card.pinned) this.savePins(); }),
                    el('button', { class: 'ref-page', type: 'button', title: 'Vai a questa pagina nella dispensa', text: `p. ${card.n}`, onclick: () => this.onGo(card.n, card.top) }),
                    entry?.label && this.onGraph ? btn('graph', 'Vicinato nel grafo delle dipendenze', () => this.onGraph(entry)) : null,
                    btn('close', 'Chiudi', () => this.close(card)))),
            card.body);
        this.pin(card, card.pinned, false);
    }

    pin(card, on, save = true) {
        card.pinned = on;
        card.pinBtn.replaceChildren(icon(on ? 'pinOn' : 'pin', 18));
        card.pinBtn.title = on ? 'Fissata: resta anche dopo un riavvio (clic per sfissare)' : 'Tieni questa scheda (resta anche dopo un riavvio)';
        card.pinBtn.classList.toggle('pinned-on', on);
        card.el.classList.toggle('pinned', on);
        if (save) this.savePins();
    }

    close(card, save = true) {
        if (save && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const node = card.el;
            node.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateX(24px)' }], { duration: 160, easing: 'cubic-bezier(.4,0,1,1)' })
                .finished.finally(() => node.remove());
        } else card.el.remove();
        this.cards = this.cards.filter(c => c !== card);
        if (save && card.pinned) this.savePins();
        this.update();
    }

    flash(card) { card.el.classList.remove('flash'); void card.el.offsetWidth; card.el.classList.add('flash'); }

    async draw(card) {
        const doc = this.doc, geo = this.geo;
        const slices = await geo.slices(card.n, card.top, card.kind, card.extra);
        const width = Math.max(240, this.list.clientWidth - 2 || card.body.clientWidth || 360);
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const canvases = [];
        for (const s of slices) {
            const pg = await geo.page(s.n);
            const cssScale = width / (pg.right - pg.left);
            const vp = pg.page.getViewport({ scale: cssScale * dpr });
            const [ox, oy] = vp.convertToViewportPoint(pg.left, s.top);
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil((pg.right - pg.left) * cssScale * dpr);
            canvas.height = Math.ceil((s.top - s.bottom) * cssScale * dpr);
            canvas.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
            const ctx = canvas.getContext('2d', { alpha: false });
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
            await pg.page.render({ canvasContext: ctx, viewport: vp, transform: [1, 0, 0, 1, -ox, -oy] }).promise;
            if (doc !== this.doc) return;
            if (this.invert) flip(canvas);
            canvas.inverted = this.invert;
            canvas.title = `pagina ${s.n}`;
            canvases.push(canvas);
        }
        card.canvases = canvases;
        card.body.replaceChildren(...canvases.flatMap((c, i) => i ? [el('div', { class: 'ref-cut dim small', text: `pagina ${slices[i].n}` }), c] : [c]));
    }
}
