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

const STUDY_KEY = 'mhStudy';

const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v);
    }
    n.append(...children.filter(c => c !== null && c !== undefined));
    return n;
};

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

    // --- HOME -------------------------------------------------------------------
    renderHome() {
        const root = document.getElementById('home-body');
        root.replaceChildren();
        const line = (cmd) => el('div', { class: 'term-cmd', text: `$ ${cmd}` });

        root.append(line('whoami'),
            el('p', { class: 'term-out', text: 'math-hub: appunti dei corsi universitari, dispense PDF e indice degli enunciati. Tutto generato dai sorgenti LaTeX di math-tex.' }));

        const recent = progress.recent().filter(r => this.hasPdf(r.slug)).slice(0, 3);
        if (recent.length) {
            root.append(line('continua'));
            const cl = el('ul', { class: 'term-list' });
            for (const r of recent) {
                const p = this.pdf(r.slug);
                cl.append(el('li', {},
                    el('a', { href: `#/dispense/${r.slug}/${r.page}`, text: `${p.title.toLowerCase().replace(/\s+/g, '-')}.pdf : pag ${r.page}` }),
                    el('span', { class: 'dim', text: r.at.slice(0, 10) })));
            }
            root.append(cl);
        }

        root.append(line('ls dispense/'));
        const ul = el('ul', { class: 'term-list' });
        const pdfs = this.manifest?.pdfs || [];
        if (!pdfs.length) ul.append(el('li', { class: 'dim', text: 'nessun pdf pubblicato ancora (in attesa della CI di math-tex)' }));
        for (const p of pdfs) {
            ul.append(el('li', {},
                el('a', { href: `#/dispense/${p.slug}`, text: `${p.title.toLowerCase().replace(/\s+/g, '-')}.pdf` }),
                el('span', { class: 'dim', text: [p.pages && `${p.pages} pag`, (p.builtAt || '').slice(0, 10)].filter(Boolean).join('  ') })));
        }
        root.append(ul);

        const entries = this.entries();
        const commit = (this.manifest?.sourceCommit || this.catalog?.sourceCommit || '').slice(0, 7) || '?';
        root.append(line('stat'),
            el('p', { class: 'term-out', text: `${pdfs.length} dispense · ${entries.length} enunciati · build math-tex@${commit}` }));

        root.append(line('help'));
        const help = [
            ['dispense', 'leggi i PDF completi'],
            ['cerca', 'cerca parole in tutte le dispense'],
            ['enunciati', 'cerca definizioni e teoremi'],
            ['note', 'evidenziazioni e note, da esportare'],
            ['grafo', 'mappa 3D delle dipendenze tra enunciati'],
            ['docs', 'come funziona il sito'],
        ];
        const hl = el('ul', { class: 'term-list' });
        for (const [r, d] of help) hl.append(el('li', {}, el('a', { href: `#/${r}`, text: r }), el('span', { class: 'dim', text: d })));
        root.append(hl, el('div', { class: 'term-cmd cursor', text: '$ ' }));
    }

    // --- DISPENSE ---------------------------------------------------------------
    renderDispense(slug, page, query = new URLSearchParams()) {
        const list = document.getElementById('dispense-list');
        const viewer = document.getElementById('dispense-viewer');
        if (!slug) {
            viewer.classList.add('hidden');
            list.classList.remove('hidden');
            list.replaceChildren();
            const pdfs = this.manifest?.pdfs || [];
            if (!pdfs.length) {
                list.append(el('p', { class: 'dim', text: `Nessun PDF disponibile: ${PDF_BASE_URL}manifest.json non raggiungibile.` }));
                return;
            }
            const ul = el('ul', { class: 'term-list big' });
            for (const p of pdfs) {
                const n = this.entries().filter(e => e.course === p.slug).length;
                const last = progress.last(p.slug), bms = progress.bookmarks(p.slug).length;
                ul.append(el('li', {},
                    el('a', { href: `#/dispense/${p.slug}`, text: p.title }),
                    el('span', { class: 'dim', text: [p.pages && `${p.pages} pag`, n && `${n} enunciati`, `${(p.bytes / 1e6).toLocaleString('it-IT', { maximumFractionDigits: 1 })} MB`, (p.builtAt || '').slice(0, 10)].filter(Boolean).join(' · ') }),
                    last || bms ? el('span', { class: 'dim small dispense-progress', text: [last && `ultima lettura: pag ${last.page}`, bms && `${bms} segnalibri`].filter(Boolean).join(' · ') }) : null));
            }
            list.append(ul);
            const commit = (this.manifest.sourceCommit || '').slice(0, 7);
            list.append(el('p', { class: 'dim small', text: `// build ${String(this.manifest.generatedAt || '').slice(0, 16).replace('T', ' ')} · math-tex@${commit}` }));
            return;
        }

        list.classList.add('hidden');
        viewer.classList.remove('hidden');
        const p = this.pdf(slug);
        const bar = document.getElementById('viewer-bar');
        const box = document.getElementById('pdf-viewer');
        bar.replaceChildren();
        if (!p) {
            bar.append(el('span', { class: 'dim', text: `dispensa "${slug}" non trovata` }), el('a', { href: '#/dispense', text: '[ indietro ]' }));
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
                el('span', { class: 'pdf-title', text: p.title.toLowerCase() }),
            ],
            right: [this.studyBtn],
            menu: [
                { icon: 'sigma', label: 'enunciati di questa dispensa', href: `#/enunciati?corso=${slug}` },
                { icon: 'graph', label: 'grafo da questa pagina', href: `#/grafo?corso=${slug}`, onclick: (e) => { e.preventDefault(); this.graphHere(slug); } },
                ...(desktop ? [] : [{ icon: 'external', label: 'apri il pdf', href: raw, target: '_blank' }]),
                { icon: 'download', label: 'scarica il pdf', href: raw, download: p.file },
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
        root.append(el('p', { class: 'dim small', text: `${results.length} ${results.length === 1 ? 'risultato' : 'risultati'}` }));

        const pageItems = results.slice((pag - 1) * PAGE_SIZE, pag * PAGE_SIZE);
        const ul = el('ul', { class: 'stmt-list' });
        for (const e of pageItems) ul.append(this.stmtItem(e, results.length <= 5));
        root.append(ul);

        const pages = Math.ceil(results.length / PAGE_SIZE);
        if (pages > 1) {
            const nav = el('div', { class: 'pager' });
            const link = (n, txt) => {
                const qs = new URLSearchParams(query); qs.set('p', n);
                return el('a', { href: `#/enunciati?${qs}`, text: txt });
            };
            if (pag > 1) nav.append(link(pag - 1, '[ < ]'));
            nav.append(el('span', { class: 'dim', text: ` ${pag}/${pages} ` }));
            if (pag < pages) nav.append(link(pag + 1, '[ > ]'));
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
        if (!this.manifest) { root.replaceChildren(el('p', { class: 'dim', text: 'manifest dei PDF non disponibile.' })); return; }
        const terms = parseQuery(q).filter(t => t.length >= 2);
        if (!terms.length) {
            const pages = pdfs.reduce((s, p) => s + (p.pages || 0), 0);
            root.replaceChildren(
                el('p', { class: 'dim', text: `Cerca nel testo di ${pdfs.length} dispense (${pages} pagine), anche offline.` }),
                el('p', { class: 'dim small', text: 'Più parole: pagine che le contengono tutte. Tra virgolette: la frase esatta. Maiuscole e accenti non contano.' }),
                el('ul', { class: 'term-list' }, ...['"spazio vettoriale"', 'weierstrass', 'serie convergente', 'autovalori'].map(x =>
                    el('li', {}, el('a', { href: `#/cerca?${new URLSearchParams({ q: x })}`, text: x })))));
            return;
        }
        if (!root.querySelector('.search-group')) root.replaceChildren(el('p', { class: 'dim cursor', text: 'carico l\'indice ' }));
        const idx = await loadIndex(this);
        if (token !== this.cercaToken) return;
        if (!idx) {
            root.replaceChildren(el('p', { class: 'dim', text: 'Indice di ricerca non disponibile: viene generato dalla CI di math-tex alla prossima build (library/search.json). Nel lettore resta la ricerca nel singolo pdf con /.' }));
            return;
        }
        const groups = searchIndex(idx, terms, pdfs.map(p => p.slug)).sort((a, b) => b.hits.length - a.hits.length);
        const totalPages = groups.reduce((s, g) => s + g.hits.length, 0);
        const needle = norm(q.replace(/"/g, ''));
        const stmts = this.entries().filter(e => (!corso || e.course === corso) && [e.title, e.body].some(v => v && norm(v).includes(needle))).length;

        const head = el('p', { class: 'dim small' }, `${totalPages} pagine in ${groups.length} dispense`);
        if (stmts) head.append(' · ', el('a', { href: `#/enunciati?${new URLSearchParams({ q: q.replace(/"/g, ''), ...(corso ? { corso } : {}) })}`, text: `${stmts} enunciati` }));
        const out = [head];
        const LIMIT = corso ? 300 : 12;
        const qs = encodeURIComponent(q);
        for (const g of groups) {
            const p = this.pdf(g.slug);
            const stale = idx[g.slug].sha256 !== p.sha256;
            const ul = el('ul', { class: 'search-hits' });
            for (const h of g.hits.slice(0, LIMIT)) {
                ul.append(el('li', {},
                    el('a', { href: `#/dispense/${g.slug}/${h.page}?cerca=${qs}`, class: 'search-page', text: `pag ${h.page}` }),
                    el('span', { class: 'search-snippet' }, ...snippet(h.text, terms))));
            }
            out.push(el('div', { class: 'search-group' },
                el('div', { class: 'search-group-head' },
                    el('a', { href: `#/dispense/${g.slug}`, class: 'search-course', text: p.title }),
                    el('span', { class: 'dim small', text: `${g.hits.length} pagine${stale ? ' · indice di una versione precedente' : ''}` })),
                ul,
                g.hits.length > LIMIT ? el('a', { class: 'small', href: `#/cerca?${new URLSearchParams({ q, corso: g.slug })}`, text: `[ tutte le ${g.hits.length} pagine ]` }) : null));
        }
        if (!groups.length) out.push(el('p', { class: 'dim', text: 'nessuna pagina contiene tutte le parole.' }));
        root.replaceChildren(...out);
    }

    setupCercaForm(form) {
        form.dataset.ready = '1';
        for (const p of this.manifest.pdfs) form.corso.append(el('option', { value: p.slug, text: p.title }));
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
        form.corso.addEventListener('change', () => go(false));
    }

    // --- NOTE (evidenziazioni di tutte le dispense) -----------------------------------
    renderNote(query) {
        const root = document.getElementById('note-body');
        const form = document.getElementById('note-form');
        if (!form.dataset.ready) this.setupNoteForm(form);
        const q = (query.get('q') || '').trim();
        if (document.activeElement !== form.q) form.q.value = q;
        const needle = norm(q);
        const all = notes.all();
        const list = all.filter(x => !needle || norm(`${x.text} ${x.note || ''}`).includes(needle));
        const title = (slug) => this.pdf(slug)?.title || slug;
        root.replaceChildren();
        if (!all.length) {
            root.append(el('p', { class: 'dim', text: 'Nessuna evidenziazione. Nel lettore seleziona del testo e scegli [ evidenzia ] o [ + nota ] (tasto h).' }),
                el('p', { class: 'dim small', text: 'Le note restano in questo browser: per passarle a un altro dispositivo usa [ esporta .json ] e poi [ importa ] di là.' }));
            return;
        }
        const withNote = all.filter(x => x.note).length;
        root.append(el('p', { class: 'dim small', text: `${all.length} evidenziazioni · ${withNote} con nota${needle ? ` · ${list.length} trovate` : ''} · salvate in questo browser` }));
        let slug = null, ul = null;
        for (const it of list) {
            if (it.slug !== slug) {
                slug = it.slug;
                ul = el('ul', { class: 'search-hits note-list' });
                root.append(el('div', { class: 'search-group' },
                    el('div', { class: 'search-group-head' },
                        el('a', { href: `#/dispense/${slug}`, text: `[ ${title(slug).toUpperCase()} ]` }),
                        el('span', { class: 'dim small', text: `${list.filter(x => x.slug === slug).length}` })),
                    ul));
            }
            const stale = this.pdf(it.slug) && it.sha !== this.pdf(it.slug).sha256 && !it.rects;
            ul.append(el('li', {},
                el('a', { href: `#/dispense/${it.slug}/${it.page}`, class: 'search-page', text: `pag ${it.page}` }),
                el('div', {},
                    el('div', { class: 'search-snippet', text: `«${it.text}»` }),
                    it.note ? el('div', { class: 'note-text', text: it.note }) : null,
                    stale ? el('div', { class: 'dim small', text: 'dispensa ricompilata: si riposiziona quando apri la pagina' }) : null)));
        }
    }

    setupNoteForm(form) {
        form.dataset.ready = '1';
        let t;
        form.q.addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => location.replace(`#/note${form.q.value.trim() ? '?' + new URLSearchParams({ q: form.q.value.trim() }) : ''}`), 200);
        });
        form.addEventListener('submit', (e) => e.preventDefault());
        const download = (name, type, text) => {
            const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        };
        const day = () => new Date().toISOString().slice(0, 10);
        form.querySelector('[data-act=md]').addEventListener('click', () =>
            download(`math-hub-note-${day()}.md`, 'text/markdown', notes.exportMarkdown(s => this.pdf(s)?.title || s)));
        form.querySelector('[data-act=json]').addEventListener('click', () =>
            download(`math-hub-note-${day()}.json`, 'application/json', notes.exportJson()));
        const file = form.querySelector('input[type=file]');
        form.querySelector('[data-act=import]').addEventListener('click', () => file.click());
        file.addEventListener('change', async () => {
            const f = file.files[0];
            file.value = '';
            if (!f) return;
            const info = document.getElementById('note-info');
            try {
                const { added, changed } = notes.importJson(await f.text());
                info.textContent = `importate: ${added} nuove, ${changed} aggiornate`;
            } catch (err) { info.textContent = `importazione non riuscita: ${err.message}`; }
            this.renderNote(new URLSearchParams(location.hash.split('?')[1] || ''));
        });
    }

    // catalogo assente: ancora in caricamento oppure richiesta fallita
    missing() {
        if (!this.loaded) return el('p', { class: 'dim cursor', text: 'caricamento catalogo ' });
        const p = el('p', { class: 'dim', text: 'catalog.json non disponibile. ' });
        p.append(el('a', { href: '#', text: '[ riprova ]', onclick: (e) => { e.preventDefault(); location.reload(); } }));
        return p;
    }

    stmtItem(e, open = false) {
        const head = el('summary', {},
            el('span', { class: 'stmt-type', text: `${e.type.toUpperCase()}${e.number ? ' ' + e.number : ''}` }),
            el('span', { class: 'stmt-title', text: stmtName(e) }),
            el('span', { class: 'dim', text: this.courseTitle(e.course) + (e.page ? ` · p.${e.page}` : '') }));
        const body = el('div', { class: 'stmt-body' });
        const det = el('details', {}, head, body);
        const fill = () => {
            if (body.dataset.done) return;
            body.dataset.done = '1';
            body.innerHTML = texToHtml(e.body || '');
            renderMath(body);
            const links = el('div', { class: 'stmt-links' });
            if (this.hasPdf(e.course)) links.append(el('a', { href: `#/dispense/${e.course}${e.page ? '/' + e.page : ''}`, text: `[ apri nel pdf${e.page ? ' a pag. ' + e.page : ''} ]` }));
            if (this.hasPdf(e.course) && e.env && e.number) links.append(el('a', { href: `#/dispense/${e.course}?ref=${encodeURIComponent(`${e.env}.${e.number}`)}`, text: '[ tieni a lato ]' }));
            if (e.label) links.append(el('a', { href: `#/grafo?corso=${e.course}&nodo=${encodeURIComponent(e.label)}`, text: '[ nel grafo ]' }));
            const deps = (e.refs || []).filter(r => this.byLabel.has(r));
            if (deps.length) links.append(el('span', { class: 'dim', text: `usa: ${deps.length}` }));
            body.append(links);
        };
        det.addEventListener('toggle', () => det.open && fill());
        if (open) { det.open = true; fill(); }
        return el('li', {}, det);
    }

    setupEnunciatiForm(form) {
        form.dataset.ready = '1';
        for (const c of this.courses()) form.corso.append(el('option', { value: c.slug, text: c.title }));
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
        form.corso.addEventListener('change', go);
        form.tipo.addEventListener('change', go);
    }
}
