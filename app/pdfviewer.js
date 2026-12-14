// MATH-HUB // LETTORE PDF NATIVO (pdf.js su canvas, colori invertiti)
// Pagine disegnate solo quando entrano in vista, livello di testo selezionabile, link interni,
// indice dai segnalibri del PDF, ricerca, zoom e scorciatoie da tastiera.
// pdf.js 4.10.38 copiato in vendor/ (serve offline e nell'app per Windows)
import { norm, parseQuery } from './search.js';
import { icon } from './icons.js';

const PDFJS_BASE = new URL('./vendor/pdfjs/', import.meta.url).href;
let pdfjsPromise = null;
const loadPdfjs = () => pdfjsPromise ||= import(`${PDFJS_BASE}pdf.min.mjs`).then(lib => {
    lib.GlobalWorkerOptions.workerSrc = `${PDFJS_BASE}pdf.worker.min.mjs`;
    return lib;
});

const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage non disponibile */ } }
};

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

const KEEP_RENDERED = 10;      // pagine disegnate tenute in memoria
const MAX_CANVAS_PX = 16e6;    // limite di pixel per canvas (zoom alti su schermi densi)
const ZOOM_STEP = 1.15;

// negativo dei pixel del canvas: 'difference' con il bianco inverte i colori e rifarlo li ripristina
const flip = (canvas) => {
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
};

export class PdfViewer {
    constructor(root) {
        this.root = root;
        this.url = null;
        this.doc = null;
        this.pages = [];           // [{ div, canvas, text, links, w, h, task, rendered }]
        this.base = null;          // dimensioni della pagina 1 a scala 1 (punti PDF)
        this.scale = 1;
        this.fit = store.get('pdfFit', true);
        this.invert = store.get('pdfInvert', true);
        this.tape = store.get('pdfTape', true);   // nastro: pagine saldate, senza intestazioni e margini
        this.crop = null;                          // ritaglio del nastro per pagine dispari/pari (punti PDF)
        this.current = 1;
        this.index = null;         // testo di ogni pagina, per la ricerca
        this.hits = [];
        this.query = '';
        this.onPage = null;        // callback(page) quando cambia la pagina corrente
        this.bookmarks = null;     // { list(): [{page, label}], toggle(page): void } fornito da chi usa il lettore
        // evidenziazioni e note, salvate da chi usa il lettore:
        // { list(): [{id, page, rects:[[x,y,w,h] in frazioni della pagina], text, note, stale}], add({page, rects, text}), update(id, patch), remove(id) }
        this.annotations = null;
        this.onRef = null;         // modalita' studio: (dest) -> true se il link interno e' stato gestito (scheda a lato)
        this.onInvert = null;      // (on) quando si passa tra negativo e bianco
        this.onOpen = null;        // (doc) quando un PDF e' pronto
        this.extraKeys = null;     // altre scorciatoie { tasto: fn }
        this.fullscreenTarget = null; // elemento da mettere a schermo intero (default: il lettore)
        this.build();
    }

    // --- interfaccia ------------------------------------------------------------
    build() {
        const ib = (name, label, fn, cls = '') =>
            el('button', { class: `pdf-ib ${cls}`, type: 'button', title: label, 'aria-label': label, onclick: fn }, icon(name));
        this.pageInput = el('input', { class: 'pdf-page-input', type: 'text', inputmode: 'numeric', 'aria-label': 'Pagina', value: '1' });
        this.pageTotal = el('span', { class: 'pdf-page-total', text: '/ -' });
        this.zoomLabel = el('span', { class: 'pdf-zoom', text: '100%' });
        this.searchInput = el('input', { class: 'pdf-search', type: 'search', placeholder: 'Cerca nel PDF', 'aria-label': 'Cerca nel PDF', enterkeyhint: 'search' });
        this.searchInfo = el('span', { class: 'pdf-search-info' });
        this.searchBox = el('span', { class: 'pdf-searchbox' },
            ib('search', 'Cerca nel PDF (/)', () => this.openSearch(), 'pdf-search-btn'), this.searchInput, this.searchInfo);
        this.outlineBtn = ib('toc', 'Indice, segnalibri e note (t)', () => this.toggleOutline());
        this.bmBtn = ib('star', 'Segnalibro su questa pagina (b)', () => this.toggleBookmark(), 'pdf-star');
        this.menuBtn = ib('more', 'Altro: zoom, vista, colori…', () => this.toggleMenu());
        this.menuBtn.setAttribute('aria-haspopup', 'menu');
        this.hostLeft = el('span', { class: 'pdf-bar-left' });
        this.hostRight = el('span', { class: 'pdf-bar-host' });
        // in vista solo quello che si usa leggendo (frequenza d'uso); il resto sta nel menu ⋯
        this.bar = el('div', { class: 'pdf-bar', role: 'toolbar', 'aria-label': 'Lettore PDF' },
            this.hostLeft,
            el('label', { class: 'pdf-pagebox', title: 'Pagina: scrivi un numero e Invio (g)' }, this.pageInput, this.pageTotal),
            this.searchBox,
            el('span', { class: 'pdf-bar-right' }, this.outlineBtn, this.bmBtn, this.hostRight, this.menuBtn));

        const item = (name, label, kbd, fn) => {
            const b = el('button', { class: 'pdf-menu-item', type: 'button', role: 'menuitem', onclick: fn },
                icon(name, 18), el('span', { class: 'pdf-menu-label', text: label }), kbd ? el('kbd', { text: kbd }) : null);
            b.setIcon = (n) => b.firstChild.replaceWith(icon(n, 18));
            b.setLabel = (t) => { b.querySelector('.pdf-menu-label').textContent = t; };
            return b;
        };
        this.fitBtn = ib('fit', 'Adatta alla larghezza (0)', () => this.fitWidth());
        this.modeItem = item('pages', '', 'v', () => this.setTape(!this.tape));
        this.invertItem = item('contrast', '', 'i', () => this.setInvert(!this.invert));
        this.menuHost = el('div', { class: 'pdf-menu-host' });
        this.menu = el('div', { class: 'pdf-menu hidden', role: 'menu' },
            el('div', { class: 'pdf-menu-zoom' },
                ib('zoomOut', 'Riduci (-)', () => this.zoom(1 / ZOOM_STEP)), this.zoomLabel,
                ib('zoomIn', 'Ingrandisci (+)', () => this.zoom(ZOOM_STEP)), this.fitBtn),
            this.modeItem, this.invertItem,
            item('fullscreen', 'Schermo intero', 'f', () => { this.closeMenu(); this.toggleFullscreen(); }),
            this.menuHost);

        this.bmBox = el('div', { class: 'pdf-bookmarks' });
        this.notesBox = el('div', { class: 'pdf-bookmarks pdf-notes' });
        this.toc = el('div');
        this.outline = el('nav', { class: 'pdf-outline hidden', 'aria-label': 'Indice del PDF' }, this.bmBox, this.notesBox, this.toc);
        this.pagesBox = el('div', { class: 'pdf-pages' });
        this.status = el('div', { class: 'pdf-status dim' });
        this.scroller = el('div', { class: 'pdf-scroll', tabindex: '0' }, this.status, this.pagesBox);
        this.main = el('div', { class: 'pdf-main' }, this.bar, this.menu, this.scroller);
        this.shell = el('div', { class: 'pdf-shell' }, this.outline, this.main);
        this.root.replaceChildren(this.shell);
        this.setInvert(this.invert);
        this.setTape(this.tape, false);

        // la barra si nasconde scendendo (si legge) e torna risalendo
        let lastTop = 0;
        this.scroller.addEventListener('scroll', () => {
            const top = this.scroller.scrollTop, d = top - lastTop;
            if (Math.abs(d) < 8) return;
            if (performance.now() < this.jumpUntil) { lastTop = top; return; }   // un salto a una pagina non e' "scendere"
            const busy = !this.menu.classList.contains('hidden') || this.bar.contains(document.activeElement);
            this.main.classList.toggle('bar-hidden', d > 0 && top > 120 && !busy);
            lastTop = top;
        }, { passive: true });
        this.bar.addEventListener('pointerenter', () => this.main.classList.remove('bar-hidden'));

        // zoom col pizzico: ctrl+rotella e trackpad sul computer, due dita sul telefono (anteprima fluida, ridisegno alla fine)
        let wheelF = 1, wheelRaf = 0;
        this.scroller.addEventListener('wheel', e => {
            if (!e.ctrlKey || !this.doc) return;
            e.preventDefault();
            wheelF *= Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) * 0.004);
            if (!wheelRaf) wheelRaf = requestAnimationFrame(() => { wheelRaf = 0; const f = wheelF; wheelF = 1; this.zoom(f); });
        }, { passive: false });
        const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
        let pinch = null;
        this.scroller.addEventListener('touchstart', e => {
            if (e.touches.length !== 2 || !this.doc) return;
            const r = this.scroller.getBoundingClientRect();
            const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top + this.scroller.scrollTop;
            pinch = { d: dist(e.touches), f: 1 };
            this.pagesBox.style.transformOrigin = `50% ${cy}px`;
        }, { passive: true });
        this.scroller.addEventListener('touchmove', e => {
            if (!pinch || e.touches.length !== 2) return;
            e.preventDefault();
            pinch.f = Math.max(0.5, Math.min(3, dist(e.touches) / pinch.d));
            this.pagesBox.style.transform = `scale(${pinch.f})`;
        }, { passive: false });
        const endPinch = () => {
            if (!pinch) return;
            const f = pinch.f; pinch = null;
            this.pagesBox.style.transform = '';
            if (Math.abs(f - 1) > 0.04) this.zoom(f);
        };
        this.scroller.addEventListener('touchend', e => { if (e.touches.length < 2) endPinch(); });
        this.scroller.addEventListener('touchcancel', endPinch);
        // il menu si chiude cliccando altrove
        document.addEventListener('pointerdown', e => {
            if (!this.menu.classList.contains('hidden') && !this.menu.contains(e.target) && !this.menuBtn.contains(e.target)) this.closeMenu();
        });
        this.searchInput.addEventListener('blur', () => { if (!this.searchInput.value) this.searchBox.classList.remove('open'); });

        this.pageInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
                e.preventDefault();
                const n = parseInt((this.pageInput.value.match(/\d+/) || [])[0], 10);
                this.goTo(n || this.current, false);
                this.flashAt(this.pages[this.current - 1], 0);
                this.scroller.focus({ preventScroll: true });
            }
            if (e.key === 'Escape') { this.pageInput.value = this.current; this.scroller.focus({ preventScroll: true }); }
        });
        this.pageInput.addEventListener('focus', () => this.pageInput.select());
        this.searchInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); this.search(this.searchInput.value, e.shiftKey ? -1 : 1); }
            if (e.key === 'Escape') { this.searchInput.blur(); this.scroller.focus({ preventScroll: true }); }
        });
        this.searchInput.addEventListener('input', () => { if (!this.searchInput.value) this.clearSearch(); });

        let ticking = false;
        this.scroller.addEventListener('scroll', () => {
            if (ticking) return;
            ticking = true;
            requestAnimationFrame(() => { ticking = false; this.trackPage(); this.renderNear(); });
        }, { passive: true });

        this.observer = new IntersectionObserver(entries => {
            for (const e of entries) if (e.isIntersecting) this.renderPage(+e.target.dataset.page);
        }, { root: this.scroller, rootMargin: '120% 0px' });

        let resizeTimer;
        new ResizeObserver(() => {
            if (!this.doc || !this.fit) return;
            clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => this.relayout(), 120);
        }).observe(this.scroller);

        document.addEventListener('keydown', e => this.onKey(e));
        addEventListener('resize', () => this.measureTop());

        // selezione di testo -> Evidenzia, Nota; clic su un'evidenziazione -> la sua nota
        const keep = { onpointerdown: e => e.preventDefault() };   // il clic non deve far perdere la selezione
        this.selPop = el('div', { class: 'pdf-pop pdf-selpop hidden', role: 'toolbar' },
            el('button', { class: 'pdf-btn', type: 'button', title: 'Evidenzia (h)', ...keep, onclick: () => this.highlightSelection(false) }, icon('mark', 16), 'Evidenzia'),
            el('button', { class: 'pdf-btn', type: 'button', title: 'Evidenzia e scrivi una nota', ...keep, onclick: () => this.highlightSelection(true) }, icon('note', 16), 'Nota'));
        let selTimer;
        document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(() => this.onSelection(), 200); });
        this.pagesBox.addEventListener('click', e => this.onPageClick(e));
        document.addEventListener('fullscreenchange', () => {
            const t = this.fullscreenTarget || this.root;
            t.classList.toggle('is-fullscreen', document.fullscreenElement === t);
        });
    }

    visible() { return this.root.offsetParent !== null || !!document.fullscreenElement?.contains(this.root); }

    onKey(e) {
        if (!this.doc || !this.visible() || e.ctrlKey || e.metaKey || e.altKey) return;
        const t = e.target.tagName;
        if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT') return;
        const keys = {
            n: () => this.goTo(this.current + 1), p: () => this.goTo(this.current - 1),
            '+': () => this.zoom(ZOOM_STEP), '=': () => this.zoom(ZOOM_STEP), '-': () => this.zoom(1 / ZOOM_STEP),
            0: () => this.fitWidth(), v: () => this.setTape(!this.tape),
            i: () => this.setInvert(!this.invert), t: () => this.toggleOutline(), f: () => this.toggleFullscreen(),
            b: () => this.toggleBookmark(), h: () => this.highlightSelection(false),
            Escape: () => { this.closeNote(); this.closeMenu(); this.selPop.classList.add('hidden'); },
            g: () => this.pageInput.focus(), '/': () => this.openSearch(),
            Home: () => this.goTo(1), End: () => this.goTo(this.pages.length),
        };
        const fn = keys[e.key] || this.extraKeys?.[e.key];
        if (fn) { e.preventDefault(); fn(); }
    }

    setInvert(on) {
        this.invert = on;
        store.set('pdfInvert', on);
        this.shell.classList.toggle('pdf-invert', on);
        for (const p of this.pages) if (p.rendered && p.inverted !== on) { flip(p.canvas); p.inverted = on; }
        this.invertItem.setLabel(on ? 'Pagine bianche' : 'Pagine in negativo');
        this.onInvert?.(on);
    }

    toggleOutline(force) {
        const show = force ?? this.outline.classList.contains('hidden');
        this.outline.classList.toggle('hidden', !show);
        this.outlineBtn.classList.toggle('on', show);
        if (this.fit) this.relayout();
    }

    // --- barra, menu, vista ----------------------------------------------------------
    setHost({ left = [], right = [], menu = [] } = {}) {
        this.hostLeft.replaceChildren(...left);
        this.hostRight.replaceChildren(...right);
        this.menuHost.replaceChildren(...(menu.length ? [el('div', { class: 'pdf-menu-sep' })] : []), ...menu.map(m => {
            const a = el(m.href ? 'a' : 'button', { class: 'pdf-menu-item', role: 'menuitem', ...(m.href ? { href: m.href } : { type: 'button' }),
                ...(m.target ? { target: m.target, rel: 'noopener' } : {}), ...(m.download ? { download: m.download } : {}) },
                icon(m.icon, 18), el('span', { class: 'pdf-menu-label', text: m.label }), m.kbd ? el('kbd', { text: m.kbd }) : null);
            a.addEventListener('click', (e) => { m.onclick?.(e); this.closeMenu(); });
            return a;
        }));
    }

    toggleMenu(force) {
        const show = force ?? this.menu.classList.contains('hidden');
        this.menu.classList.toggle('hidden', !show);
        this.menuBtn.classList.toggle('on', show);
        this.menuBtn.setAttribute('aria-expanded', String(show));
        if (show) this.main.classList.remove('bar-hidden');
    }
    closeMenu() { this.toggleMenu(false); }

    openSearch() {
        this.searchBox.classList.add('open');
        this.main.classList.remove('bar-hidden');
        this.searchInput.focus();
        this.searchInput.select();
    }

    fitWidth() { this.fit = true; store.set('pdfFit', true); this.relayout(); }

    // nastro (pagine saldate, margini tagliati) o pagine separate
    setTape(on, relayout = true) {
        this.tape = on;
        store.set('pdfTape', on);
        this.shell.classList.toggle('pdf-tape', on);
        this.modeItem.setIcon(on ? 'pages' : 'tape');
        this.modeItem.setLabel(on ? 'Pagine separate' : 'Nastro continuo');
        if (relayout && this.doc) this.relayout();
    }

    toggleFullscreen() {
        if (document.fullscreenElement) document.exitFullscreen();
        else (this.fullscreenTarget || this.root).requestFullscreen?.().catch(() => {});
    }

    // --- apertura ---------------------------------------------------------------
    measureTop() {
        const top = Math.round(this.root.getBoundingClientRect().top + window.scrollY);
        if (top >= 0) document.documentElement.style.setProperty('--viewer-top', `${top}px`);
    }

    async open(url, page = 1) {
        requestAnimationFrame(() => this.measureTop());
        if (url === this.url && this.doc) { this.goTo(page || 1, false); return; }
        this.close();
        this.url = url;
        this.status.textContent = 'Apro il PDF…';
        this.status.classList.remove('hidden');
        try {
            const lib = this.lib = await loadPdfjs();
            // file intero in una richiesta (niente Range): cosi' il service worker lo serve dalla cache offline.
            // I PDF di LaTeX incorporano tutti i font: cmaps e standard_fonts non servono.
            const task = lib.getDocument({ url, disableRange: true, disableStream: true });
            this.loadingTask = task;
            task.onProgress = ({ loaded, total }) => {
                if (total) this.status.textContent = `Apro il PDF… ${Math.round(loaded / total * 100)}%`;
            };
            const doc = await task.promise;
            if (this.url !== url) { doc.destroy(); return; }
            this.doc = doc;
            const first = await doc.getPage(1);
            const vp = first.getViewport({ scale: 1 });
            this.base = { w: vp.width, h: vp.height };
            this.pageTotal.textContent = `/ ${doc.numPages}`;
            this.status.textContent = 'Preparo le pagine…';
            this.crop = await this.computeCrop(doc).catch(() => null);
            if (this.url !== url) return;
            this.pages = Array.from({ length: doc.numPages }, (_, i) => this.makePage(i + 1));
            this.pagesBox.append(...this.pages.map(p => p.div));
            this.status.classList.add('hidden');
            this.computeScale();
            this.layout();
            this.pages.forEach(p => this.observer.observe(p.div));
            this.goTo(page || 1, false);
            this.loadOutline();
            this.refreshNotes();
            this.onOpen?.(doc);
        } catch (err) {
            if (this.url !== url) return;
            console.error(err);
            this.status.textContent = `Non riesco ad aprire il PDF (${err?.message || err}). Dal menu ⋯ puoi aprirlo nel browser o scaricarlo.`;
        }
    }

    close() {
        this.loadingTask?.destroy();
        this.pages.forEach(p => { p.task?.cancel(); this.observer.unobserve(p.div); });
        this.doc?.destroy();
        this.doc = null; this.url = null; this.pages = []; this.index = null; this.hits = []; this.query = '';
        this.pagesBox.replaceChildren();
        this.toc.replaceChildren();
        this.notesBox.replaceChildren();
        this.closeNote(); this.selPop.classList.add('hidden');
        this.searchInput.value = ''; this.searchInfo.textContent = '';
    }

    makePage(n) {
        const canvas = el('canvas');
        const text = el('div', { class: 'textLayer' });
        const links = el('div', { class: 'pdf-links' });
        const hl = el('div', { class: 'pdf-hl' });
        // box = pagina intera; clip = la parte visibile (nel nastro senza intestazione e margini)
        const box = el('div', { class: 'pdf-page-box' }, canvas, hl, text, links);
        const clip = el('div', { class: 'pdf-page-clip' }, box);
        const div = el('div', { class: 'pdf-page', 'data-page': n }, clip, el('span', { class: 'pdf-page-num', text: String(n) }));
        return { n, div, clip, box, canvas, hl, text, links, w: this.base.w, h: this.base.h, task: null, rendered: false, scale: 0 };
    }

    // --- scala e impaginazione --------------------------------------------------
    // parte visibile della pagina, in punti PDF dall'angolo in alto a sinistra
    cropOf(p) {
        const c = this.tape && this.crop ? this.crop[p.n % 2] : null;
        if (!c) return { x: 0, y: 0, w: p.w, h: p.h };
        return { x: c.x, y: c.y, w: Math.min(c.w, p.w - c.x), h: Math.min(c.h, p.h - c.y) };
    }

    computeScale() {
        if (!this.fit) return;
        const avail = this.scroller.clientWidth - (this.tape ? 8 : 32);
        const w = this.tape && this.crop ? this.crop[1].w : this.base.w;
        // nel nastro i margini tagliati diventano testo piu' grande (sul telefono); sul computer stessa dimensione del testo
        this.scale = Math.max(0.3, Math.min(avail / w, 1000 / this.base.w));
    }

    layoutPage(p) {
        const c = this.cropOf(p), s = this.scale;
        p.div.style.width = `${Math.floor(c.w * s)}px`;
        p.div.style.height = `${Math.floor(c.h * s)}px`;
        p.div.style.setProperty('--scale-factor', s);
        p.box.style.width = `${Math.floor(p.w * s)}px`;
        p.box.style.height = `${Math.floor(p.h * s)}px`;
        p.box.style.transform = `translate(${-c.x * s}px, ${-c.y * s}px)`;
    }

    layout() {
        for (const p of this.pages) this.layoutPage(p);
        this.zoomLabel.textContent = `${Math.round(this.scale * 100)}%`;
        this.fitBtn.classList.toggle('on', this.fit);
    }

    // da y nella pagina intera (pixel alla scala corrente) a y nel riquadro visibile
    yVisible(p, y) { return y - this.cropOf(p).y * this.scale; }

    // Ritaglio del nastro, stimato su un campione di pagine: intestazione (riga in alto ripetuta, staccata dal testo),
    // numero di pagina in basso, margini laterali (diversi tra pagine pari e dispari nei libri fronte-retro).
    async computeCrop(doc) {
        const N = doc.numPages;
        const sample = [];
        // coppie di pagine consecutive: servono sia pari sia dispari (margini sfalsati nei libri fronte-retro)
        for (let n = 2; n < N && sample.length < 18; n += Math.max(2, Math.floor(N / 9))) sample.push(n, n + 1);
        const pages = [];
        for (const n of sample) {
            const page = await doc.getPage(n);
            if (doc !== this.doc) return null;
            const rows = (await page.getTextContent()).items.filter(t => t.str && t.str.trim())
                .map(t => ({ x: t.transform[4], y: t.transform[5], h: Math.max(4, t.height || 9), w: t.width, s: t.str }));
            if (rows.length > 3) pages.push({ n, view: page.view, rows });
        }
        if (pages.length < 3) return null;
        const [x0, y0, x1, y1] = pages[0].view, H = y1 - y0;
        const mode = (vals) => {
            const c = new Map();
            for (const v of vals) { const k = Math.round(v); c.set(k, (c.get(k) || 0) + 1); }
            let best = null, bn = 0;
            for (const [k] of c) { const m = vals.filter(v => Math.abs(v - k) <= 2).length; if (m > bn) { best = k; bn = m; } }
            return { v: best, share: bn / vals.length };
        };
        const median = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
        const lines = pages.map(pg => [...new Set(pg.rows.map(r => Math.round(r.y)))].sort((a, b) => b - a));
        // intestazione: stessa riga in alto su molte pagine, ben staccata dalla riga sotto
        const tops = lines.map(l => l[0]);
        const head = mode(tops);
        const gap = median(lines.filter(l => Math.abs(l[0] - head.v) <= 2 && l.length > 1).map(l => l[0] - l[1]));
        const hasHead = head.share >= 0.4 && head.v > y1 - 0.12 * H && gap >= 18;
        // numero di pagina in basso: riga fatta solo di cifre, sempre alla stessa altezza
        const lows = pages.map(pg => pg.rows.reduce((a, r) => (r.y < a.y ? r : a)));
        const foot = mode(lows.map(r => r.y));
        const hasFoot = foot.share >= 0.4 && foot.v < y0 + 0.1 * H && lows.filter(r => /^\s*\d+\s*$/.test(r.s)).length >= lows.length * 0.4;
        const isBody = (r) => !(hasHead && Math.abs(r.y - head.v) <= 2) && !(hasFoot && Math.abs(r.y - foot.v) <= 2 && /^\s*\d+\s*$/.test(r.s));
        const body = pages.map(pg => ({ ...pg, rows: pg.rows.filter(isBody) })).filter(pg => pg.rows.length);
        const bodyTop = Math.max(...body.map(pg => Math.max(...pg.rows.map(r => r.y + r.h))));
        const bodyBottom = Math.min(...body.map(pg => Math.min(...pg.rows.map(r => r.y))));
        // sopra il testo resta spazio per le cornici dei riquadri, ma mai l'intestazione (e la riga sotto di lei)
        let top = Math.min(y1, bodyTop + 14);
        if (hasHead) top = Math.min(top, head.v - 6);
        let bottom = Math.max(y0, bodyBottom - 14);
        if (hasFoot) bottom = Math.max(bottom, foot.v + 12);
        // margini: dove inizia e finisce la maggior parte delle righe (testo giustificato), non la riga piu' sporgente
        const side = (k) => {
            const pgs = body.filter(pg => pg.n % 2 === k && pg.rows.length >= 5);
            if (!pgs.length) return null;
            // pdf.js da' pezzi di riga: si raggruppano per riga (stessa y) e si guarda dove inizia e finisce ognuna
            const ends = (pg) => {
                const byLine = new Map();
                for (const r of pg.rows) {
                    const k = Math.round(r.y / 2);
                    const L = byLine.get(k) || { l: Infinity, r: -Infinity };
                    L.l = Math.min(L.l, r.x); L.r = Math.max(L.r, r.x + r.w);
                    byLine.set(k, L);
                }
                // quasi tutte le righe dentro (10° e 90° percentile): meglio un margine in piu' che una formula tagliata
                const q = (arr, f) => { const b = [...arr].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * f))]; };
                const ls = [...byLine.values()];
                return { l: q(ls.map(x => x.l), 0.1), r: q(ls.map(x => x.r), 0.9) };
            };
            const e = pgs.map(ends);
            return { l: median(e.map(x => x.l)), r: median(e.map(x => x.r)) };
        };
        const s0 = side(0) || side(1), s1 = side(1) || side(0);
        if (!s0) return null;
        const PADX = matchMedia('(max-width: 767px)').matches ? 8 : 24;   // sul telefono ogni punto conta
        const w = Math.min(x1 - x0, Math.max(s0.r - s0.l, s1.r - s1.l) + 2 * PADX);
        const h = top - bottom;
        if (h < 0.5 * H || w < 0.4 * (x1 - x0)) return null;
        const at = (sd) => ({ x: Math.max(0, Math.min(x1 - x0 - w, sd.l - PADX - x0)), y: y1 - top, w, h });
        return { 0: at(s0), 1: at(s1) };
    }

    // ricalcola le dimensioni mantenendo la posizione di lettura
    relayout() {
        if (!this.doc) return;
        const p = this.pages[this.current - 1];
        const frac = p ? (this.scroller.scrollTop - p.div.offsetTop) / p.div.offsetHeight : 0;
        this.computeScale();
        this.layout();
        if (p) this.scroller.scrollTop = p.div.offsetTop + frac * p.div.offsetHeight;
        this.renderNear();
    }

    zoom(f) {
        this.fit = false;
        store.set('pdfFit', false);
        this.scale = Math.max(0.3, Math.min(5, this.scale * f));
        this.relayout();
    }

    renderNear() {
        const top = this.scroller.scrollTop, bottom = top + this.scroller.clientHeight;
        for (const p of this.pages) {
            const a = p.div.offsetTop, b = a + p.div.offsetHeight;
            if (b > top - this.scroller.clientHeight && a < bottom + this.scroller.clientHeight) this.renderPage(p.n);
        }
    }

    trackPage() {
        const mid = this.scroller.scrollTop + this.scroller.clientHeight / 3;
        let lo = 0, hi = this.pages.length - 1;
        while (lo < hi) {
            const m = (lo + hi + 1) >> 1;
            if (this.pages[m].div.offsetTop <= mid) lo = m; else hi = m - 1;
        }
        const n = lo + 1;
        if (n !== this.current) {
            this.current = n;
            if (document.activeElement !== this.pageInput) this.pageInput.value = n;
            this.emitPage(n);
        }
    }

    emitPage(n) {
        this.onPage?.(n);
        this.refreshBookmarks();
    }

    // --- segnalibri (salvati da chi usa il lettore) ----------------------------------
    toggleBookmark() {
        if (!this.doc || !this.bookmarks) return;
        this.bookmarks.toggle(this.current);
        this.refreshBookmarks();
        // feedback esagerato: la stella "salta" (anticipazione, schiacciamento, assestamento)
        this.bmBtn.animate([
            { transform: 'scale(1)' }, { transform: 'scale(0.8)', offset: 0.15 },
            { transform: 'scale(1.45) rotate(-14deg)', offset: 0.5 }, { transform: 'scale(0.94) rotate(4deg)', offset: 0.78 },
            { transform: 'scale(1) rotate(0)' }], { duration: 460, easing: 'cubic-bezier(.2,.8,.2,1)' });
    }

    // mette a fuoco un punto della pagina: una banda di luce che si accende e si spegne (pagina saltata, nota, risultato)
    flashAt(p, y) {
        if (!p) return;
        const band = el('div', { class: 'pdf-flash' });
        band.style.top = `${Math.max(0, y - 10)}px`;
        p.div.append(band);
        band.animate([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.4,0,.2,1)' })
            .finished.finally(() => band.remove());
    }

    refreshBookmarks() {
        const list = this.bookmarks?.list() || [];
        const on = list.some(b => b.page === this.current);
        if (this.bmBtn.dataset.on !== String(on)) {
            this.bmBtn.replaceChildren(icon(on ? 'starOn' : 'star'));
            this.bmBtn.dataset.on = String(on);
        }
        this.bmBtn.classList.toggle('on', on);
        this.bmBox.replaceChildren();
        if (!list.length) return;
        this.bmBox.append(el('div', { class: 'pdf-outline-title', text: 'Segnalibri' }),
            el('ul', { class: 'depth-0' }, ...list.map(b => el('li', {},
                el('a', { href: '#', text: `Pagina ${b.page}${b.label ? ' · ' + b.label : ''}`, onclick: e => { e.preventDefault(); this.goTo(b.page, false); } })))));
    }

    goTo(n, smooth = true, yInPage = 0) {
        if (!this.pages.length) return;
        n = Math.max(1, Math.min(this.pages.length, n | 0));
        const p = this.pages[n - 1];
        this.jumpUntil = performance.now() + (smooth ? 900 : 200);
        this.main.classList.remove('bar-hidden');
        this.scroller.scrollTo({ top: p.div.offsetTop - this.bar.offsetHeight - 12 + yInPage, behavior: smooth ? 'smooth' : 'auto' });
        this.current = n;
        this.pageInput.value = n;
        this.emitPage(n);
        this.renderPage(n);
    }

    // --- disegno ----------------------------------------------------------------
    async renderPage(n) {
        const p = this.pages[n - 1];
        if (!p || !this.doc || p.scale === this.scale || p.task) return;
        const doc = this.doc, scale = this.scale;
        try {
            const page = await doc.getPage(n);
            if (doc !== this.doc) return;
            const vp = page.getViewport({ scale });
            const vp1 = page.getViewport({ scale: 1 });
            if (Math.abs(vp1.width - p.w) > 0.5 || Math.abs(vp1.height - p.h) > 0.5) {
                p.w = vp1.width; p.h = vp1.height;
                this.layoutPage(p);
            }
            const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_CANVAS_PX / (vp.width * vp.height)));
            const canvas = document.createElement('canvas');
            canvas.width = Math.floor(vp.width * dpr);
            canvas.height = Math.floor(vp.height * dpr);
            canvas.style.width = `${Math.floor(vp.width)}px`;
            canvas.style.height = `${Math.floor(vp.height)}px`;
            p.task = page.render({
                canvasContext: canvas.getContext('2d', { alpha: false }),
                viewport: vp,
                transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
            });
            await p.task.promise;
            p.task = null;
            if (doc !== this.doc || scale !== this.scale) { this.renderPage(n); return; }
            if (this.invert) flip(canvas);
            p.inverted = this.invert;
            p.canvas.replaceWith(canvas);
            p.canvas = canvas;
            p.rendered = true;
            p.scale = scale;
            p.div.classList.add('ready');
            this.renderText(p, page, vp);
            this.renderLinks(p, page, vp);
            this.evict();
        } catch (err) {
            p.task = null;
            if (err?.name !== 'RenderingCancelledException') console.warn('pagina', n, err);
        }
    }

    async renderText(p, page, vp) {
        p.text.replaceChildren();
        const layer = new this.lib.TextLayer({ textContentSource: page.streamTextContent(), container: p.text, viewport: vp });
        await layer.render();
        if (this.query) this.highlight(p);
        this.drawNotes(p);
    }

    async renderLinks(p, page, vp) {
        const annots = await page.getAnnotations({ intent: 'display' });
        p.links.replaceChildren();   // dopo l'attesa: due disegni vicini non devono lasciare i link doppi
        for (const a of annots) {
            if (a.subtype !== 'Link' || (!a.dest && !a.url)) continue;
            const [x1, y1, x2, y2] = vp.convertToViewportRectangle(a.rect);
            const link = el('a', { class: 'pdf-link' });
            Object.assign(link.style, {
                left: `${Math.min(x1, x2)}px`, top: `${Math.min(y1, y2)}px`,
                width: `${Math.abs(x2 - x1)}px`, height: `${Math.abs(y2 - y1)}px`,
            });
            if (a.url) Object.assign(link, { href: a.url, target: '_blank', rel: 'noopener' });
            else {
                link.href = '#';
                link.title = 'Ctrl e clic: vai alla pagina';
                link.addEventListener('click', e => {
                    e.preventDefault();
                    // in modalita' studio il riferimento si apre a lato; ctrl/cmd+clic salta come sempre
                    if (!(e.ctrlKey || e.metaKey) && this.onRef?.(a.dest, link)) return;
                    this.followDest(a.dest);
                });
            }
            p.links.append(link);
        }
    }

    async goToPoint(n, top) {
        if (!this.doc) return;
        const page = await this.doc.getPage(n);
        const p = this.pages[n - 1];
        const y = top == null ? 0 : Math.max(0, this.yVisible(p, page.getViewport({ scale: this.scale }).convertToViewportPoint(0, top)[1]) - 24);
        this.goTo(n, false, y);
        if (top != null) this.flashAt(p, y + 24);
    }

    async followDest(dest) {
        try {
            const explicit = typeof dest === 'string' ? await this.doc.getDestination(dest) : dest;
            if (!explicit) return;
            const n = (await this.doc.getPageIndex(explicit[0])) + 1;
            let y = 0;
            if (explicit[1]?.name === 'XYZ' && explicit[3] != null) {
                const page = await this.doc.getPage(n);
                y = Math.max(0, this.yVisible(this.pages[n - 1], page.getViewport({ scale: this.scale }).convertToViewportPoint(0, explicit[3])[1]) - 24);
            }
            this.goTo(n, false, y);
        } catch (err) { console.warn('link', err); }
    }

    unrender(p) {
        p.task?.cancel(); p.task = null;
        p.rendered = false; p.scale = 0;
        p.div.classList.remove('ready');
        const blank = document.createElement('canvas');
        p.canvas.replaceWith(blank); p.canvas = blank;
        p.text.replaceChildren(); p.links.replaceChildren();
    }

    evict() {
        const done = this.pages.filter(p => p.rendered);
        if (done.length <= KEEP_RENDERED) return;
        done.sort((a, b) => Math.abs(b.n - this.current) - Math.abs(a.n - this.current));
        done.slice(0, done.length - KEEP_RENDERED).forEach(p => this.unrender(p));
    }

    // --- indice -----------------------------------------------------------------
    async loadOutline() {
        const doc = this.doc;
        const items = await doc.getOutline().catch(() => null);
        if (doc !== this.doc) return;
        this.toc.replaceChildren();
        if (!items?.length) {
            this.toc.append(el('p', { class: 'dim small', text: 'Questo PDF non ha un indice.' }));
            return;
        }
        const list = (arr, depth) => el('ul', { class: `depth-${depth}` }, ...arr.map(it => el('li', {},
            el('a', {
                href: '#', text: it.title,
                onclick: e => {
                    e.preventDefault();
                    if (it.dest) this.followDest(it.dest);
                    else if (it.url) window.open(it.url, '_blank', 'noopener');
                    if (window.matchMedia('(max-width: 767px)').matches) this.toggleOutline(false);
                }
            }),
            depth < 2 && it.items?.length ? list(it.items, depth + 1) : null)));
        this.toc.append(el('div', { class: 'pdf-outline-title', text: 'Indice' }), list(items, 0));
    }

    // --- ricerca ----------------------------------------------------------------
    async buildIndex() {
        if (this.index) return this.index;
        // testo gia' estratto dalla CI (library/search.json): niente da indicizzare qui
        const given = await this.textSource?.().catch(() => null);
        if (given && given.length === this.doc?.numPages) return (this.index = given);
        const doc = this.doc, out = [];
        for (let i = 1; i <= doc.numPages; i++) {
            if (doc !== this.doc) return null;
            if (i % 20 === 1) this.searchInfo.textContent = `Leggo ${i}/${doc.numPages}`;
            const page = await doc.getPage(i);
            const tc = await page.getTextContent();
            out.push(norm(tc.items.map(t => t.str).join(' ').replace(/\s+/g, ' ')));
        }
        this.index = out;
        return out;
    }

    async search(raw, dir = 1) {
        const terms = parseQuery(raw);
        const q = terms.join(' ');
        if (!q || !this.doc) { this.clearSearch(); return; }
        if (q !== this.query) {
            const index = await this.buildIndex();
            if (!index) return;
            this.query = q; this.terms = terms;
            this.hits = index.flatMap((t, i) => terms.every(w => t.includes(w)) ? [i + 1] : []);
            this.pages.filter(p => p.rendered).forEach(p => this.highlight(p));
        }
        if (!this.hits.length) { this.searchInfo.textContent = 'Nessun risultato'; return; }
        const len = this.hits.length;
        let k;
        if (q !== this.lastQ) { k = this.hits.findIndex(n => n >= this.current); if (k < 0) k = 0; }
        else k = (this.hitCursor + dir + len) % len;
        this.lastQ = q; this.hitCursor = k;
        this.searchInfo.textContent = `${k + 1}/${this.hits.length} · p. ${this.hits[k]}`;
        this.goTo(this.hits[k], false);
    }

    clearSearch() {
        this.query = ''; this.terms = []; this.hits = []; this.lastQ = undefined; this.hitCursor = 0;
        this.searchInfo.textContent = '';
        this.pages.forEach(p => p.text.querySelectorAll('.hit').forEach(s => s.classList.remove('hit')));
    }

    highlight(p) {
        p.text.querySelectorAll('.hit').forEach(s => s.classList.remove('hit'));
        if (!this.query || !this.hits.includes(p.n)) return;
        for (const span of p.text.querySelectorAll('span')) {
            const t = norm(span.textContent.replace(/\s+/g, ' '));
            if (this.terms.some(w => t.includes(w))) span.classList.add('hit');
        }
    }

    // --- evidenziazioni e note ---------------------------------------------------------
    noteItems(n) { return (this.annotations?.list() || []).filter(x => n == null || x.page === n); }

    // ridisegna le evidenziazioni di tutte le pagine disegnate e l'elenco nel pannello
    refreshNotes() {
        for (const p of this.pages) if (p.rendered) this.drawNotes(p);
        this.renderNotesList();
    }

    drawNotes(p) {
        p.hl.replaceChildren();
        const found = [];
        for (const it of this.noteItems(p.n)) {
            // PDF ricompilato (o rettangoli mancanti): si ritrova il testo nel livello di testo della pagina
            if ((it.stale || !it.rects?.length) && p.text.childElementCount) {
                const rects = this.anchorText(p, it.text);
                if (rects) { found.push([it.id, rects]); it.rects = rects; it.stale = false; }
            }
            if (!it.rects?.length || it.stale) continue;
            it.rects.forEach(([x, y, w, h], i) => {
                const box = el('div', { class: `pdf-hl-box${it.note ? ' has-note' : ''}`, 'data-id': it.id });
                Object.assign(box.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
                if (i === 0 && it.note) box.append(el('span', { class: 'pdf-hl-pin', text: '✎' }));
                p.hl.append(box);
            });
        }
        // salvate dopo il disegno: il salvataggio fa ridisegnare chi ascolta le modifiche
        for (const [id, rects] of found) this.annotations.update(id, { rects, page: p.n });
        if (found.length) this.renderNotesList();
    }

    // rettangoli (in frazioni della pagina) di una selezione, uniti per riga
    rectsFromRange(range, pageDiv) {
        const pr = pageDiv.getBoundingClientRect();
        const raw = [...range.getClientRects()]
            .map(r => ({ l: Math.max(r.left, pr.left), t: Math.max(r.top, pr.top), r: Math.min(r.right, pr.right), b: Math.min(r.bottom, pr.bottom) }))
            .filter(r => r.r - r.l > 1 && r.b - r.t > 1 && r.b - r.t < pr.height * 0.08)
            .sort((a, b) => a.t - b.t || a.l - b.l);
        const lines = [];
        for (const r of raw) {
            const mid = (r.t + r.b) / 2;
            const L = lines.find(x => Math.abs((x.t + x.b) / 2 - mid) < Math.min(x.b - x.t, r.b - r.t) * 0.6 && r.l <= x.r + 8 && r.r >= x.l - 8);
            if (L) { L.l = Math.min(L.l, r.l); L.r = Math.max(L.r, r.r); L.t = Math.min(L.t, r.t); L.b = Math.max(L.b, r.b); }
            else lines.push({ ...r });
        }
        return lines.map(r => [(r.l - pr.left) / pr.width, (r.t - pr.top) / pr.height, (r.r - r.l) / pr.width, (r.b - r.t) / pr.height]
            .map(v => Math.round(v * 1e5) / 1e5));
    }

    // cerca il testo (senza spazi, maiuscole e accenti) nel livello di testo della pagina e ne restituisce i rettangoli
    anchorText(p, text) {
        const key = [...norm(text)].filter(c => !/\s/.test(c)).join('');
        if (key.length < 2) return null;
        let s = '';
        const map = [];
        const walker = document.createTreeWalker(p.text, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const t = node.data;
            // per caratteri, non per unita' UTF-16: le lettere matematiche del PDF (𝑎) occupano due unita'
            for (let i = 0; i < t.length;) {
                const ch = String.fromCodePoint(t.codePointAt(i));
                for (const c of norm(ch)) if (!/\s/.test(c)) { s += c; map.push([node, i, i + ch.length]); }
                i += ch.length;
            }
        }
        const at = s.indexOf(key);
        if (at === -1) return null;
        const range = document.createRange();
        const [n1, i1] = map[at], [n2, , e2] = map[at + key.length - 1];
        range.setStart(n1, i1); range.setEnd(n2, e2);
        const rects = this.rectsFromRange(range, p.box);
        return rects.length ? rects : null;
    }

    // selezione corrente dentro una pagina del lettore -> { p, rects, text } (solo la prima pagina se ne attraversa piu' d'una)
    currentSelection() {
        const sel = window.getSelection();
        if (!this.annotations || !sel || sel.isCollapsed || !sel.rangeCount) return null;
        let range = sel.getRangeAt(0);
        const pageOf = (node) => (node?.nodeType === 1 ? node : node?.parentElement)?.closest?.('.pdf-page');
        const div = pageOf(range.startContainer);
        if (!div || !this.pagesBox.contains(div)) return null;
        const p = this.pages[+div.dataset.page - 1];
        if (!p) return null;
        if (pageOf(range.endContainer) !== div) {
            range = range.cloneRange();
            range.setEndAfter(p.text.lastChild || p.text);
        }
        // testo della selezione: i <br> di pdf.js tra le righe diventano spazi (Range.toString li ignora)
        let raw = '';
        const walker = document.createTreeWalker(p.text, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!range.intersectsNode(node)) continue;
            if (node.nodeType === 1) { if (node.tagName === 'BR') raw += ' '; continue; }
            const from = node === range.startContainer ? range.startOffset : 0;
            const to = node === range.endContainer ? range.endOffset : node.data.length;
            raw += node.data.slice(from, to);
        }
        // NFKC: le lettere matematiche del PDF (𝑎) diventano testo normale (a), leggibile nelle note esportate
        const text = raw.normalize('NFKC').replace(/\s+/g, ' ').trim();
        const rects = this.rectsFromRange(range, p.box);
        return text && rects.length ? { p, rects, text } : null;
    }

    onSelection() {
        const s = this.currentSelection();
        if (!s) { this.selPop.classList.add('hidden'); return; }
        const [x, y, w, h] = s.rects[s.rects.length - 1];
        s.p.div.append(this.selPop);
        this.selPop.classList.remove('hidden');
        this.placePop(this.selPop, s.p, x + w, y + h);
    }

    // posiziona un riquadro sotto il punto (frazioni della pagina), dentro i bordi della pagina
    placePop(pop, p, fx, fy) {
        const W = p.div.clientWidth, H = p.div.clientHeight;
        const c = this.cropOf(p), s = this.scale;
        const px = fx * p.w * s - c.x * s, py = fy * p.h * s - c.y * s;
        const left = Math.max(4, Math.min(W - pop.offsetWidth - 4, px - pop.offsetWidth / 2));
        let top = py + 6;
        if (top + pop.offsetHeight > H - 4) top = Math.max(4, py - pop.offsetHeight - 30);
        Object.assign(pop.style, { left: `${left}px`, top: `${top}px` });
    }

    highlightSelection(withNote) {
        const s = this.currentSelection();
        if (!s) return;
        const it = this.annotations.add({ page: s.p.n, rects: s.rects, text: s.text });
        window.getSelection().removeAllRanges();
        this.selPop.classList.add('hidden');
        this.drawNotes(s.p);
        this.renderNotesList();
        // l'evidenziazione appena fatta "si posa" sulla pagina
        s.p.hl.querySelectorAll(`[data-id="${it.id}"]`).forEach((b, i) => b.animate(
            [{ transform: 'scaleY(1.9)', opacity: 0 }, { transform: 'scaleY(0.85)', opacity: 1, offset: 0.6 }, { transform: 'scaleY(1)' }],
            { duration: 320, delay: i * 30, easing: 'cubic-bezier(.2,.8,.2,1)' }));
        if (withNote) this.openNote(it.id);
    }

    onPageClick(e) {
        if (e.target.closest('.pdf-pop')) return;
        if (!window.getSelection()?.isCollapsed) return;
        const div = e.target.closest('.pdf-page');
        if (!div) return;
        const r = this.pages[+div.dataset.page - 1].box.getBoundingClientRect();
        const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
        const hit = this.noteItems(+div.dataset.page).find(it => !it.stale && it.rects?.some(([x, y, w, h]) => fx >= x && fx <= x + w && fy >= y - 0.003 && fy <= y + h + 0.003));
        if (hit) this.openNote(hit.id);
        else this.closeNote();
    }

    openNote(id) {
        const it = this.noteItems().find(x => x.id === id);
        if (!it) return;
        const p = this.pages[it.page - 1];
        this.closeNote();
        const area = el('textarea', { class: 'pdf-note-text', rows: '4', placeholder: 'Scrivi una nota. Si salva da sola.', 'aria-label': 'Nota' });
        area.value = it.note || '';
        let t;
        area.addEventListener('input', () => {
            clearTimeout(t);
            t = setTimeout(() => { this.annotations.update(id, { note: area.value.trim() }); this.drawNotes(p); this.renderNotesList(); }, 300);
        });
        area.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); area.blur(); this.closeNote(); } });
        const quote = it.text.length > 180 ? it.text.slice(0, 180) + '…' : it.text;
        const pop = this.notePop = el('div', { class: 'pdf-pop pdf-notepop', 'data-id': id },
            el('div', { class: 'pdf-notepop-head' },
                el('span', { text: `Nota, pagina ${it.page}` }),
                el('button', { class: 'icon-btn', type: 'button', title: 'Chiudi (Esc)', 'aria-label': 'Chiudi', onclick: () => this.closeNote() }, icon('close', 16))),
            el('blockquote', { class: 'pdf-note-quote', text: quote }),
            area,
            el('div', { class: 'pdf-notepop-actions' },
                el('button', { class: 'pdf-btn', type: 'button', onclick: () => navigator.clipboard?.writeText(it.text) }, icon('copy', 16), 'Copia il testo'),
                el('button', { class: 'pdf-btn danger', type: 'button', onclick: () => {
                    clearTimeout(t);
                    this.annotations.remove(id); this.closeNote(); this.drawNotes(p); this.renderNotesList();
                } }, icon('trash', 16), 'Elimina')));
        // in caso di modifica in corso, al click altrove la nota si salva subito
        pop.flush = () => { if (t) { clearTimeout(t); this.annotations.update(id, { note: area.value.trim() }); this.renderNotesList(); } };
        p.div.append(pop);
        const last = it.rects?.[it.rects.length - 1] || [0.1, 0.1, 0.8, 0.02];
        this.placePop(pop, p, last[0] + last[2] / 2, last[1] + last[3]);
        area.focus({ preventScroll: true });
    }

    closeNote() {
        if (!this.notePop) return;
        this.notePop.flush?.();
        const id = this.notePop.dataset.id;
        this.notePop.remove(); this.notePop = null;
        const it = this.noteItems().find(x => x.id === id);
        if (it) { const p = this.pages[it.page - 1]; if (p?.rendered) this.drawNotes(p); }
    }

    goToNote(it) {
        const p = this.pages[it.page - 1];
        if (!p) return;
        const y = this.yVisible(p, (it.rects?.[0]?.[1] || 0) * p.h * this.scale);
        this.goTo(it.page, false, Math.max(0, y - 80));
        this.flashAt(p, y);
    }

    renderNotesList() {
        const list = this.noteItems();
        this.notesBox.replaceChildren();
        if (!list.length) return;
        const short = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);
        this.notesBox.append(el('div', { class: 'pdf-outline-title', text: `Evidenziazioni (${list.length})` }),
            el('ul', { class: 'depth-0' }, ...list.map(it => el('li', { class: it.stale ? 'stale' : '' },
                el('a', {
                    href: '#', title: it.stale ? 'Dispensa ricompilata: testo non ancora ritrovato in questa pagina' : it.text,
                    onclick: e => { e.preventDefault(); this.goToNote(it); if (!it.stale) setTimeout(() => this.openNote(it.id), 250); },
                }, el('span', { class: 'dim', text: `p. ${it.page}${it.stale ? ' ?' : ''} · ` }), short(it.text, 70)),
                it.note ? el('div', { class: 'pdf-note-line', text: short(it.note, 90) }) : null))));
    }
}
