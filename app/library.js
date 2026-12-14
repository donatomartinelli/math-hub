// MATH-HUB // DISPENSE (PDF da math-pdf) + INDICE DEGLI ENUNCIATI (catalog.json da math-tex)
import { PDF_BASE_URL, CATALOG_URL } from './config.js';
import { texToHtml, renderMath, stmtName, setLabels } from './texlite.js';
import { PdfViewer } from './pdfviewer.js';
import { progress } from './progress.js';
import { RefPanel } from './refs.js';
import { loadIndex, parseQuery, searchIndex, snippet, norm } from './search.js';
import { notes } from './notes.js';
import { icon } from './icons.js';
import { desktop, downloadedContent } from './desktop.js';
import { el, num, plural } from './ui.js';
import { exportNotes, importNotes } from './settings.js';

const STUDY_KEY = 'mhStudy';
// il colore di ogni materia: un segno accanto al nome, o il fondo della riga (Impostazioni -> Aspetto)
const COLORS = { algebra: '#6f97c9', analisi: '#cf8a5c', 'calcolo-scientifico': '#5fa8a3', fisica: '#c9a64f', geometria: '#7fa872', 'meccanica-razionale': '#a587c4' };
const SPARE = ['#b8788a', '#7c8fbf', '#8fa35a', '#b59468'];

const PAGE_SIZE = 60;

export class Library {
    constructor() {
        this.manifest = null;   // { pdfs: [{ slug, title, file, pages, bytes, builtAt }] }
        this.catalog = null;    // { courses: [{slug,title}], entries: [...] }
        this.byLabel = new Map();
    }

    async load() {
        // un secondo tentativo: sul telefono una rete lenta o un cambio di rete fanno fallire la prima richiesta
        const get = (url) => fetch(url, { cache: 'no-store' }).then(r => r.ok ? r.json() : Promise.reject(r.status));
        const retry = (url) => get(url).catch(() => new Promise(r => setTimeout(r, 1500)).then(() => get(url)));
        const [man, cat] = await Promise.allSettled([retry(new URL('manifest.json', PDF_BASE_URL)), retry(CATALOG_URL)]);
        this.loaded = true;
        this.manifest = man.status === 'fulfilled' ? man.value : null;
        this.catalog = cat.status === 'fulfilled' ? cat.value : null;
        this.bundled = this.manifest;
        // programma per Windows: se dal sito sono gia' arrivate dispense piu' nuove di quelle dell'installer, si usano quelle
        const newer = desktop && this.manifest ? await downloadedContent(this.manifest) : null;
        if (newer) ({ manifest: this.manifest, catalog: this.catalog, blobs: this.blobs } = newer);
        if (!this.manifest) console.warn('manifest PDF non disponibile', man.reason);
        this.byLabel = new Map((this.catalog?.entries || []).filter(e => e.label).map(e => [e.label, e]));
        setLabels(this.byLabel);
    }

    // --- dati -------------------------------------------------------------------
    courses() {
        const list = this.catalog?.courses || [];
        const fromPdf = (this.manifest?.pdfs || []).map(p => ({ slug: p.slug, title: p.title }));
        const seen = new Set();
        return [...fromPdf, ...list].filter(c => !seen.has(c.slug) && seen.add(c.slug));
    }
    courseTitle(slug) { return this.courses().find(c => c.slug === slug)?.title || slug; }
    pdf(slug) { return this.manifest?.pdfs?.find(p => p.slug === slug) || null; }
    hasPdf(slug) { return !!this.pdf(slug); }
    pdfUrl(slug, page) {
        const p = this.pdf(slug);
        if (!p) return null;
        // la versione nell'URL: un PDF ricompilato ha un indirizzo nuovo, e la cache offline non serve quello vecchio
        const url = this.blobs?.get(p.sha256) || new URL(`pdf/${p.file}${p.sha256 ? '?v=' + p.sha256.slice(0, 12) : ''}`, PDF_BASE_URL).href;
        return page ? `${url}#page=${page}` : url;
    }
    // indice del testo delle dispense (generato dalla CI); la versione nell'URL come per i PDF
    searchUrl() {
        const s = this.manifest?.search;
        return this.blobs?.get(s?.sha256) || new URL(`${s?.file || 'search.json'}${s?.sha256 ? '?v=' + s.sha256.slice(0, 12) : ''}`, PDF_BASE_URL).href;
    }
    entries() { return this.catalog?.entries || []; }

    color(slug) { return COLORS[slug] || SPARE[[...String(slug)].reduce((n, c) => n + c.charCodeAt(0), 0) % SPARE.length]; }
    // l'ultimo enunciato prima (o sulla) pagina n: dice a che punto sei
    statementNear(slug, n) {
        let best = null;
        for (const e of this.entries()) if (e.course === slug && e.page && e.page <= n && (!best || e.page >= best.page)) best = e;
        return best;
    }
    // la dispensa aperta su un enunciato, che resta fissato accanto
    linkTo(e) {
        if (!this.hasPdf(e.course)) return `#/enunciati?${new URLSearchParams({ q: stmtName(e), corso: e.course })}`;
        return `#/dispense/${e.course}${e.page ? `/${e.page}` : ''}${e.env && e.number ? `?ref=${encodeURIComponent(`${e.env}.${e.number}`)}` : ''}`;
    }

    // --- DISPENSE ---------------------------------------------------------------
    renderDispense(slug, page, query = new URLSearchParams()) {
        const list = document.getElementById('dispense-list');
        const viewer = document.getElementById('dispense-viewer');
        if (!slug) {
            viewer.classList.add('hidden');
            list.classList.remove('hidden');
            const pdfs = this.manifest?.pdfs || [];
            if (!pdfs.length) {
                list.replaceChildren(el('div', { class: 'pane' }, this.loaded ? this.missing('Le dispense non si caricano. ') : el('p', { class: 'empty', text: 'Carico le dispense…' })));
                return;
            }
            const day = (iso) => new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
            list.replaceChildren(
                el('div', { class: 'courses' }, ...pdfs.map(p => {
                    const n = this.entries().filter(e => e.course === p.slug).length;
                    const last = progress.last(p.slug), bms = progress.bookmarks(p.slug).length;
                    return el('a', { class: 'course pane', href: `#/dispense/${p.slug}`, style: `--c:${this.color(p.slug)}` },
                        el('div', { class: 'course-head' }, el('i', { class: 'mark' }), el('span', { text: p.title }), icon('right')),
                        el('div', { class: 'course-pages' }, el('strong', { text: num(p.pages) }), el('span', { text: 'pagine' })),
                        el('div', { class: 'course-foot' },
                            el('span', { class: 'bar' }, el('i', { style: `width:${last ? Math.max(1, last.page / p.pages * 100) : 0}%` })),
                            el('div', {}, el('span', { text: last ? `Sei a pagina ${num(last.page)}` : 'Non ancora aperta' }),
                                el('span', { text: [n && plural(n, 'enunciato', 'enunciati'), bms && plural(bms, 'segnalibro', 'segnalibri')].filter(Boolean).join(' · ') }))));
                })),
                el('p', { class: 'foot-note', text: `Compilate da LaTeX il ${day(this.manifest.generatedAt)} · math-tex ${(this.manifest.sourceCommit || '').slice(0, 7)}` }));
            return;
        }

        list.classList.add('hidden');
        viewer.classList.remove('hidden');
        const p = this.pdf(slug);
        const bar = document.getElementById('viewer-bar');
        const box = document.getElementById('pdf-viewer');
        bar.replaceChildren();
        if (!p) {
            bar.append(el('span', { text: this.loaded ? 'Questa dispensa non c’è.' : 'Apro la dispensa…' }), this.loaded ? el('a', { class: 'btn', href: '#/dispense', text: 'Tutte le dispense' }) : '');
            this.viewer?.close();
            return;
        }
        const raw = this.pdfUrl(slug);
        if (!this.viewer) this.setupViewer(box);
        // barra del lettore: indietro e titolo a sinistra, studio tra le icone; il resto nel menu ⋯
        this.studyBtn = el('button', { class: 'pdf-ib study-btn', type: 'button', title: 'Modalità studio: i riferimenti si aprono a lato (s)', 'aria-label': 'Modalità studio', onclick: () => this.setStudy(!this.study) }, icon('study'));
        this.viewer.setHost({
            left: [
                el('a', { class: 'pdf-ib', href: '#/dispense', title: 'Tutte le dispense', 'aria-label': 'Tutte le dispense' }, icon('back')),
                el('span', { class: 'pdf-title', text: p.title }),
            ],
            right: [this.studyBtn],
            menu: [
                { icon: 'sigma', label: 'Enunciati di questa dispensa', href: `#/enunciati?corso=${slug}` },
                { icon: 'graph', label: 'Grafo da questa pagina', href: `#/grafo?corso=${slug}`, onclick: (e) => { e.preventDefault(); this.graphHere(slug); } },
                ...(desktop ? [] : [{ icon: 'external', label: 'Apri il PDF', href: raw, target: '_blank' }]),
                { icon: 'download', label: 'Scarica il PDF', href: raw, download: p.file },
            ],
        });
        this.viewer.bookmarks = {
            list: () => progress.bookmarks(slug),
            toggle: (n) => progress.toggleBookmark(slug, n),
        };
        // la pagina corrente finisce nell'indirizzo senza riattivare il router (replaceState non genera hashchange)
        let t;
        this.viewer.onPage = (n) => {
            progress.setPage(slug, n);
            clearTimeout(t);
            t = setTimeout(() => {
                const target = `#/dispense/${slug}/${n}`;
                if (location.hash.startsWith(`#/dispense/${slug}`) && location.hash !== target) history.replaceState(null, '', target);
            }, 300);
        };
        const entries = this.entries().filter(e => e.course === slug);
        // ?ref=thm.1.4 (dal grafo): la dispensa si apre con quell'enunciato fissato nella colonna dei riferimenti
        const ref = query.get('ref');
        this.viewer.onOpen = async (doc) => {
            await this.refs.setDocument(doc, slug, entries);
            if (this.pendingRef) { this.refs.open(this.pendingRef, { pinned: true }); this.pendingRef = null; }
        };
        if (ref) {
            this.setStudy(true);
            if (this.viewer.doc && this.viewer.url === raw && this.refs.doc === this.viewer.doc) this.refs.open(ref, { pinned: true });
            else this.pendingRef = ref;
        }
        this.setStudy(this.study);
        // evidenziazioni e note di questa dispensa; "stale" = fatte su una versione precedente del PDF
        this.viewer.annotations = {
            list: () => notes.list(slug).map(x => ({ ...x, stale: x.sha !== p.sha256 })),
            add: (d) => notes.add({ ...d, slug, sha: p.sha256 }),
            update: (id, patch) => notes.update(id, patch.rects ? { ...patch, sha: p.sha256 } : patch),
            remove: (id) => notes.remove(id),
        };
        this.relocateNotes(slug, p);
        // la ricerca nel lettore usa il testo gia' estratto dalla CI, se corrisponde a questo PDF
        this.viewer.textSource = async () => {
            const idx = await loadIndex(this);
            const d = idx?.[slug];
            return d && d.sha256 === p.sha256 ? d.pages.map(x => x.low) : null;
        };
        // senza pagina nell'indirizzo si riprende da dove eri rimasto
        const opening = this.viewer.open(raw, parseInt(page, 10) || progress.last(slug)?.page || 1);
        // ?cerca=parole (da #/cerca): le parole restano evidenziate e n/Invio passano alle pagine seguenti
        const cerca = query.get('cerca');
        if (cerca) opening.then(() => {
            if (this.viewer.url !== raw) return;
            this.viewer.searchInput.value = cerca;
            this.viewer.search(cerca);
        });
    }

    // dispensa ricompilata: le pagine possono essere cambiate. Con l'indice di ricerca si sposta ogni nota
    // sulla pagina (piu' vicina alla vecchia) che contiene ancora il suo testo; li' il lettore ridisegna i rettangoli.
    async relocateNotes(slug, p) {
        const stale = notes.list(slug).filter(x => x.sha !== p.sha256 && x.relocated !== p.sha256);
        if (!stale.length) return;
        const idx = await loadIndex(this);
        const d = idx?.[slug];
        if (!d || d.sha256 !== p.sha256) return;
        const squash = (s) => s.replace(/\s+/g, '');
        const pages = d.pages.map(x => squash(x.low));
        for (const it of stale) {
            const key = squash(norm(it.text));
            let best = null;
            pages.forEach((t, i) => { if (t.includes(key) && (best === null || Math.abs(i + 1 - it.page) < Math.abs(best - it.page))) best = i + 1; });
            notes.update(it.id, { page: best ?? it.page, rects: null, relocated: p.sha256 });
        }
        if (this.viewer?.annotations) this.viewer.refreshNotes();
    }

    setupViewer(box) {
        this.viewer = new PdfViewer(box);
        // note cambiate altrove (pagina #/note, importazione, un'altra scheda): si ridisegnano
        notes.onChange(() => { if (!this.viewer.notePop) this.viewer.refreshNotes(); });
        this.refs = new RefPanel(document.getElementById('study-refs'), {
            onGo: (n, top) => this.viewer.goToPoint(n, top),
            onGraph: (e) => { location.hash = `#/grafo?corso=${e.course}&nodo=${encodeURIComponent(e.label)}`; },
        });
        this.refs.setInvert(this.viewer.invert);
        this.viewer.onInvert = (on) => this.refs.setInvert(on);
        this.viewer.extraKeys = { s: () => this.setStudy(!this.study) };
        this.viewer.fullscreenTarget = document.getElementById('study-wrap');
        try { this.study = JSON.parse(localStorage.getItem(STUDY_KEY) ?? 'true'); } catch { this.study = true; }
    }

    // grafo centrato sull'enunciato della pagina corrente (o sull'ultimo prima di questa)
    graphHere(slug) {
        const n = this.viewer?.current || 1;
        const withLabel = this.entries().filter(e => e.course === slug && e.label && e.page);
        const here = withLabel.filter(e => e.page === n);
        const before = withLabel.filter(e => e.page < n).sort((a, b) => b.page - a.page);
        const e = here[0] || before[0];
        location.hash = `#/grafo?corso=${slug}${e ? '&nodo=' + encodeURIComponent(e.label) : ''}`;
    }

    // modalita' studio: colonna dei riferimenti accanto alla dispensa
    setStudy(on) {
        const changed = on !== this.study;
        this.study = on;
        try { localStorage.setItem(STUDY_KEY, JSON.stringify(on)); } catch { /* niente */ }
        document.body.classList.toggle('study-on', on);
        document.getElementById('study-wrap').classList.toggle('on', on);
        this.viewer.onRef = on ? (dest, from) => { this.refs.open(dest, { from }); return true; } : null;
        if (this.studyBtn) {
            this.studyBtn.classList.toggle('on', on);
            this.studyBtn.setAttribute('aria-pressed', String(on));
        }
        if (changed) requestAnimationFrame(() => this.viewer.relayout());
    }

    // --- ENUNCIATI --------------------------------------------------------------
    renderEnunciati(query) {
        const root = document.getElementById('enunciati-body');
        const q = (query.get('q') || '').trim();
        const corso = query.get('corso') || '';
        const tipo = query.get('tipo') || '';
        const pag = Math.max(1, parseInt(query.get('p') || '1', 10));

        const form = document.getElementById('enunciati-form');
        if (!form.dataset.ready && this.catalog) this.setupEnunciatiForm(form);
        form.q.value = q; form.corso.value = corso; form.tipo.value = tipo;

        const needle = q.toLowerCase();
        const results = this.entries().filter(e =>
            (!corso || e.course === corso) && (!tipo || e.type === tipo) &&
            (!needle || [stmtName(e), e.label, e.body, e.type].some(v => v && v.toLowerCase().includes(needle))));

        root.replaceChildren();
        if (!this.catalog) { root.append(this.missing()); return; }
        root.append(el('p', { class: 'count', role: 'status', text: results.length ? plural(results.length, 'enunciato', 'enunciati') : 'Nessun enunciato con queste parole.' }));
        if (!results.length) return;

        const pageItems = results.slice((pag - 1) * PAGE_SIZE, pag * PAGE_SIZE);
        const ul = el('ul', { class: 'stmt-list' });
        for (const e of pageItems) ul.append(this.stmtItem(e, results.length <= 5));
        root.append(el('div', { class: 'pane' }, ul));

        const pages = Math.ceil(results.length / PAGE_SIZE);
        if (pages > 1) {
            const nav = el('div', { class: 'pager' });
            const link = (n, txt) => {
                const qs = new URLSearchParams(query); qs.set('p', n);
                return el('a', { class: 'btn is-icon', href: `#/enunciati?${qs}`, title: txt, 'aria-label': txt }, icon(n < pag ? 'back' : 'right'));
            };
            if (pag > 1) nav.append(link(pag - 1, 'Pagina precedente'));
            nav.append(el('span', { text: `${pag} di ${pages}` }));
            if (pag < pages) nav.append(link(pag + 1, 'Pagina successiva'));
            root.append(nav);
        }
    }

    // --- CERCA (testo di tutte le dispense) ---------------------------------------
    async renderCerca(query) {
        const root = document.getElementById('cerca-body');
        const form = document.getElementById('cerca-form');
        const q = (query.get('q') || '').trim();
        const corso = query.get('corso') || '';
        if (!form.dataset.ready && this.manifest) this.setupCercaForm(form);
        if (document.activeElement !== form.q) form.q.value = q;
        form.corso.value = corso;
        const token = this.cercaToken = {};

        const pdfs = (this.manifest?.pdfs || []).filter(p => !corso || p.slug === corso);
        if (!this.manifest) { root.replaceChildren(el('div', { class: 'pane' }, this.missing('Le dispense non si caricano. '))); return; }
        const terms = parseQuery(q).filter(t => t.length >= 2);
        if (!terms.length) {
            const pages = pdfs.reduce((s, p) => s + (p.pages || 0), 0);
            root.replaceChildren(el('div', { class: 'pane' },
                el('div', { class: 'pane-head' }, el('span', { text: corso ? `${num(pages)} pagine di ${this.courseTitle(corso)}` : `${num(pages)} pagine, ${pdfs.length} dispense` })),
                el('p', { class: 'empty', text: 'Più parole: le pagine che le contengono tutte. Tra virgolette: la frase esatta. Maiuscole e accenti non contano.' }),
                el('div', { class: 'picks' }, ...['"spazio vettoriale"', 'weierstrass', 'serie convergente', 'autovalori'].map(x =>
                    el('a', { class: 'btn', href: `#/cerca?${new URLSearchParams({ q: x, ...(corso ? { corso } : {}) })}`, text: x })))));
            return;
        }
        if (!root.querySelector('.group')) root.replaceChildren(el('p', { class: 'count', text: 'Carico l’indice…' }));
        const idx = await loadIndex(this);
        if (token !== this.cercaToken) return;
        if (!idx) {
            root.replaceChildren(el('div', { class: 'pane' }, el('p', { class: 'empty', text: 'L’indice per cercare in tutte le dispense non è disponibile adesso. Dentro una dispensa puoi cercare con /.' })));
            return;
        }
        const groups = searchIndex(idx, terms, pdfs.map(p => p.slug)).sort((a, b) => b.hits.length - a.hits.length);
        const totalPages = groups.reduce((s, g) => s + g.hits.length, 0);
        const needle = norm(q.replace(/"/g, ''));
        const stmts = this.entries().filter(e => (!corso || e.course === corso) && [e.title, e.body].some(v => v && norm(v).includes(needle))).length;

        const head = el('p', { class: 'count', role: 'status' }, totalPages ? `${plural(totalPages, 'pagina', 'pagine')} in ${plural(groups.length, 'dispensa', 'dispense')}` : 'Nessuna pagina contiene tutte le parole.');
        if (stmts) head.append(' · ', el('a', { href: `#/enunciati?${new URLSearchParams({ q: q.replace(/"/g, ''), ...(corso ? { corso } : {}) })}`, text: plural(stmts, 'enunciato', 'enunciati') }));
        const out = [head];
        const LIMIT = corso ? 300 : 12;
        const qs = encodeURIComponent(q);
        for (const g of groups) {
            const p = this.pdf(g.slug);
            const stale = idx[g.slug].sha256 !== p.sha256;
            const ul = el('ul', { class: 'hits' });
            for (const h of g.hits.slice(0, LIMIT)) {
                ul.append(el('li', {},
                    el('a', { href: `#/dispense/${g.slug}/${h.page}?cerca=${qs}`, class: 'search-page', text: `p. ${h.page}` }),
                    el('span', { class: 'search-snippet' }, ...snippet(h.text, terms))));
            }
            out.push(el('div', { class: 'group pane' },
                el('div', { class: 'pane-head' },
                    el('a', { href: `#/dispense/${g.slug}`, style: `--c:${this.color(g.slug)}` }, el('i', { class: 'mark' }), p.title),
                    el('small', { text: `${plural(g.hits.length, 'pagina', 'pagine')}${stale ? ' · indice di una versione precedente' : ''}` })),
                ul,
                g.hits.length > LIMIT ? el('a', { class: 'btn more-hits', href: `#/cerca?${new URLSearchParams({ q, corso: g.slug })}`, text: `Tutte le ${num(g.hits.length)} pagine` }) : null));
        }
        root.replaceChildren(...out);
    }

    setupCercaForm(form) {
        form.dataset.ready = '1';
        const go = (replace) => {
            const qs = new URLSearchParams();
            if (form.q.value.trim()) qs.set('q', form.q.value.trim());
            if (form.corso.value) qs.set('corso', form.corso.value);
            const target = `#/cerca${qs.toString() ? '?' + qs : ''}`;
            if (location.hash === target) return;
            if (replace) location.replace(target); else location.hash = target;
        };
        let t;
        form.q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => go(true), 250); });
        form.addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(t); go(false); });
    }

    // --- NOTE (evidenziazioni di tutte le dispense) -----------------------------------
    renderNote(query) {
        const root = document.getElementById('note-body');
        const form = document.getElementById('note-form');
        if (!form.dataset.ready) this.setupNoteForm(form);
        const q = (query.get('q') || '').trim();
        if (document.activeElement !== form.q) form.q.value = q;
        const needle = norm(q);
        const corso = query.get('corso') || '';
        const all = notes.all().filter(x => !corso || x.slug === corso);
        form.corso.value = corso;
        const list = all.filter(x => !needle || norm(`${x.text} ${x.note || ''}`).includes(needle));
        const title = (slug) => this.pdf(slug)?.title || slug;
        root.replaceChildren();
        if (!all.length) {
            root.append(el('div', { class: 'pane' }, el('p', { class: 'empty', text: 'Ancora niente qui. Nel lettore seleziona una frase e scegli Evidenzia o Nota.' }),
                el('p', { class: 'empty', text: 'Le note restano su questo dispositivo: per portarle su un altro usa Copia, e di là Importa.' })));
            return;
        }
        const withNote = all.filter(x => x.note).length;
        root.append(el('p', { class: 'count', role: 'status', text: `${plural(all.length, 'evidenziazione', 'evidenziazioni')}, ${withNote} con una nota${needle ? ` · ${plural(list.length, 'trovata', 'trovate')}` : ''}` }));
        let slug = null, ul = null;
        for (const it of list) {
            if (it.slug !== slug) {
                slug = it.slug;
                ul = el('ul', { class: 'hits note-list' });
                root.append(el('div', { class: 'group pane' },
                    el('div', { class: 'pane-head' },
                        el('a', { href: `#/dispense/${slug}`, style: `--c:${this.color(slug)}` }, el('i', { class: 'mark' }), title(slug)),
                        el('small', { text: `${list.filter(x => x.slug === slug).length}` })),
                    ul));
            }
            const stale = this.pdf(it.slug) && it.sha !== this.pdf(it.slug).sha256 && !it.rects;
            ul.append(el('li', {},
                el('a', { href: `#/dispense/${it.slug}/${it.page}`, class: 'search-page', text: `p. ${it.page}` }),
                el('div', {},
                    el('div', { class: 'search-snippet', text: `«${it.text}»` }),
                    it.note ? el('div', { class: 'note-text', text: it.note }) : null,
                    stale ? el('div', { class: 'dim small', text: 'Dispensa ricompilata: si rimette a posto quando apri la pagina.' }) : null)));
        }
    }

    setupNoteForm(form) {
        form.dataset.ready = '1';
        let t;
        form.q.addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => {
                const qs = new URLSearchParams({ ...(form.q.value.trim() ? { q: form.q.value.trim() } : {}), ...(form.corso.value ? { corso: form.corso.value } : {}) });
                location.replace(`#/note${qs.toString() ? '?' + qs : ''}`);
            }, 200);
        });
        form.addEventListener('submit', (e) => e.preventDefault());
        form.querySelector('[data-act=md]').addEventListener('click', exportNotes.md);
        form.querySelector('[data-act=json]').addEventListener('click', exportNotes.json);
        form.querySelector('[data-act=import]').addEventListener('click', () => importNotes(() => this.renderNote(new URLSearchParams(location.hash.split('?')[1] || ''))));
    }

    // catalogo assente: ancora in caricamento oppure richiesta fallita
    missing(text = 'Il catalogo degli enunciati non si carica. ') {
        if (!this.loaded) return el('p', { class: 'empty', text: 'Carico…' });
        return el('p', { class: 'empty' }, text, el('button', { class: 'btn', type: 'button', text: 'Riprova', onclick: () => location.reload() }));
    }

    stmtItem(e, open = false) {
        const head = el('summary', {}, icon('right', 14),
            el('span', { class: 'stmt-type', text: `${e.type}${e.number ? ' ' + e.number : ''}` }),
            el('span', { class: 'stmt-title', text: stmtName(e) }),
            el('span', { class: 'stmt-where', style: `--c:${this.color(e.course)}` }, el('i', { class: 'mark' }), this.courseTitle(e.course) + (e.page ? `, p. ${e.page}` : '')));
        const body = el('div', { class: 'stmt-body' });
        const det = el('details', {}, head, body);
        const fill = () => {
            if (body.dataset.done) return;
            body.dataset.done = '1';
            body.innerHTML = texToHtml(e.body || '');
            renderMath(body);
            const links = el('div', { class: 'stmt-links' });
            if (this.hasPdf(e.course)) links.append(el('a', { class: 'btn', href: `#/dispense/${e.course}${e.page ? '/' + e.page : ''}` }, icon('dispense', 16), `Apri${e.page ? ' a pagina ' + e.page : ''}`));
            if (this.hasPdf(e.course) && e.env && e.number) links.append(el('a', { class: 'btn', href: `#/dispense/${e.course}?ref=${encodeURIComponent(`${e.env}.${e.number}`)}` }, icon('study', 16), 'Tieni a lato'));
            if (e.label) links.append(el('a', { class: 'btn', href: `#/grafo?corso=${e.course}&nodo=${encodeURIComponent(e.label)}` }, icon('grafo', 16), 'Nel grafo'));
            const deps = (e.refs || []).filter(r => this.byLabel.has(r));
            if (deps.length) links.append(el('span', { class: 'dim', text: `Usa ${plural(deps.length, 'altro enunciato', 'altri enunciati')}` }));
            body.append(links);
        };
        det.addEventListener('toggle', () => det.open && fill());
        if (open) { det.open = true; fill(); }
        return el('li', {}, det);
    }

    setupEnunciatiForm(form) {
        form.dataset.ready = '1';
        const types = [...new Set(this.entries().map(e => e.type))].sort();
        for (const t of types) form.tipo.append(el('option', { value: t, text: t }));
        const go = () => {
            const qs = new URLSearchParams();
            if (form.q.value.trim()) qs.set('q', form.q.value.trim());
            if (form.corso.value) qs.set('corso', form.corso.value);
            if (form.tipo.value) qs.set('tipo', form.tipo.value);
            const target = `#/enunciati${qs.toString() ? '?' + qs : ''}`;
            if (location.hash !== target) location.hash = target;
        };
        form.addEventListener('submit', (ev) => { ev.preventDefault(); go(); });
        form.tipo.addEventListener('change', go);
    }
}
