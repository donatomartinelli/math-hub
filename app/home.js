// MATH-HUB // HOME: in cima cosa riprendere, sotto una tavola di schede che disponi tu (arrange.js), come Today in Cortex.
import { el, num, plural, isPhone } from './ui.js';
import { icon } from './icons.js';
import { prefs } from './prefs.js';
import { progress } from './progress.js';
import { notes } from './notes.js';
import { COLS, pack } from './cards.js';
import { texToHtml, renderMath, stmtName } from './texlite.js';

// Le schede: on = c'e' all'inizio, x = prima colonna, w = quante colonne (su 12)
export const CARDS = [
    { key: 'dispense', name: 'Dispense', about: 'Tutte, con quanto ne hai letto', on: true, x: 0, w: 7 },
    { key: 'segnalibri', name: 'Segnalibri', about: 'Le pagine che hai segnato', on: true, x: 7, w: 5 },
    { key: 'enunciato', name: 'Enunciato del giorno', about: 'Uno diverso ogni giorno, tra quelli fondamentali', on: true, x: 0, w: 7 },
    { key: 'note', name: 'Note recenti', about: 'Le ultime evidenziazioni', on: true, x: 7, w: 5 },
    { key: 'numeri', name: 'In numeri', about: 'Pagine, enunciati, note', on: false, x: 7, w: 5 },
    { key: 'cerca', name: 'Cerca nelle dispense', about: 'Una casella per cercare nel testo', on: false, x: 0, w: 7 },
    { key: 'recenti', name: 'Ultime letture', about: 'Dove eri, dalla più recente', on: false, x: 7, w: 5 },
];
export const nameOf = (key) => (key === 'now' ? 'Cosa riprendere' : CARDS.find(c => c.key === key)?.name || key);

let library = null, at = null, els = {}, host = null, eye = null, smoothT = 0;
const root = () => document.getElementById('home-body');

// ------------------------------------------------------------------ le schede scelte, in ordine
function list() {
    const saved = prefs.get('cards').filter(c => c && (c.key === 'now' || CARDS.some(d => d.key === c.key)));
    const out = saved.map(c => ({ ...c }));
    if (!out.some(c => c.key === 'now')) out.unshift({ key: 'now', on: true });
    for (const d of CARDS) if (!out.some(c => c.key === d.key)) out.push({ key: d.key, on: d.on, x: d.x, w: d.w, h: 0 });
    return out;
}
// Quello che arrange.js chiede alla home
export const board = {
    root, list,
    host: () => host,
    scroller: () => document.querySelector('.workspace'),
    at: () => at,
    top: () => root().querySelector('.home-top'),
    save(next) { prefs.set('cards', next); sync(); },
    show(next) { return layout(next || list()); },
    reset() { prefs.set('cards', []); sync(); },
};

// ------------------------------------------------------------------ disegno
export function renderHome(lib) {
    library = lib;
    const r = root();
    host = el('div', { class: 'board' });
    els = {}; at = null;
    r.replaceChildren(el('div', { class: 'home-top' }), host,
        el('button', { type: 'button', class: 'btn arrange-hint', onclick: () => import('./arrange.js').then(m => m.start()) }, icon('arrange'), 'Disponi'));
    eye?.disconnect();
    eye = new ResizeObserver((entries) => {
        if (!host.isConnected || !host.clientWidth || document.body.classList.contains('arr-holding')) return;
        if (entries.some(e => e.target === host) || !at || at.list.some(c => Math.abs((els[c.key]?.offsetHeight || 0) - at.heights[c.key]) > 1)) layout(list());
    });
    eye.observe(host);
    sync();
    // dalla prima volta in poi le schede scivolano quando cambiano posto
    clearTimeout(smoothT);
    smoothT = setTimeout(() => host.classList.add('is-smooth'), 120);
}

function sync() {
    if (!host) return;
    const all = list(), shown = all.filter(c => c.on && c.key !== 'now');
    const top = board.top(), now = all.find(c => c.key === 'now').on;
    if (now && !top.firstChild) top.append(hero()); else if (!now) top.replaceChildren();
    for (const k of Object.keys(els)) if (!shown.some(c => c.key === k)) { eye.unobserve(els[k]); els[k].remove(); delete els[k]; }
    for (const c of shown) if (!els[c.key]) {
        const card = el('article', { class: 'card pane', 'data-card': c.key }, el('div', { class: 'card-body' }));
        try { CONTENT[c.key](card.firstChild); } catch (err) { console.warn('scheda', c.key, err); }
        els[c.key] = card;
        host.append(card);
        eye.observe(card);
    }
    // l'ordine nella pagina e' quello che leggi (e quello del tasto Tab)
    shown.forEach(c => { if (host.children[shown.indexOf(c)] !== els[c.key] && !document.body.classList.contains('arr-holding')) host.append(els[c.key]); });
    layout(all);
    document.dispatchEvent(new CustomEvent('mh-board'));
}

// quali schede dove, in pixel; restituisce { rects, ... } anche ad arrange.js
function layout(all) {
    const gap = 12, W = host.clientWidth, single = isPhone() || W < 720;
    const shown = all.filter(c => c.on && els[c.key]);
    const col = (W + gap) / COLS, heights = {};
    for (const c of shown) {
        const e = els[c.key], w = single ? W : c.w * col - gap;
        e.style.width = `${w}px`;
        e.classList.toggle('is-fixed', !single && c.h > 0);
        e.style.height = !single && c.h > 0 ? `${c.h}px` : '';
    }
    for (const c of shown) heights[c.key] = els[c.key].offsetHeight;
    const { rects, height } = pack(shown, c => heights[c.key], { gap, single });
    for (const c of shown) {
        const r = rects[c.key];
        r.px = single ? 0 : r.x * col;
        r.pw = single ? W : r.w * col - gap;
        if (!els[c.key].classList.contains('is-held')) els[c.key].style.transform = `translate(${r.px}px, ${r.y}px)`;
    }
    host.style.height = `${height}px`;
    at = { list: shown, els, heights, rects, col, gap, single };
    return at;
}

// ------------------------------------------------------------------ in cima: dove eri
function hero() {
    const pdfs = library.manifest?.pdfs || [];
    const last = progress.recent().find(r => library.hasPdf(r.slug));
    const head = el('div', { class: 'page-head' });
    const words = el('div');
    if (last) {
        const p = library.pdf(last.slug), here = library.statementNear(last.slug, last.page);
        const next = progress.recent().filter(r => library.hasPdf(r.slug) && r.slug !== last.slug)[0];
        words.append(
            el('h1', { class: 'page-title', text: `${p.title}, pagina ${num(last.page)}` }),
            el('p', { class: 'page-line', text: here ? `Eri a ${here.type} ${here.number || ''}${here.title ? ` · ${here.title}` : ''}`.trim() : `Letta l'ultima volta ${ago(last.at)}.` }),
            el('div', { class: 'lead-actions' },
                el('a', { class: 'btn btn-primary', href: `#/dispense/${last.slug}/${last.page}` }, icon('play'), 'Continua a leggere'),
                next ? el('a', { class: 'btn', href: `#/dispense/${next.slug}/${next.page}`, text: `${library.pdf(next.slug).title}, p. ${next.page}` }) : null,
                el('a', { class: 'btn', href: '#/dispense' }, 'Tutte le dispense')));
    } else {
        words.append(
            el('h1', { class: 'page-title', text: pdfs.length ? `${pdfs.length} dispense, pronte da leggere` : library.loaded ? 'Le dispense non si caricano' : 'Apro le dispense…' }),
            el('p', { class: 'page-line', text: pdfs.length ? 'Scegline una: la prossima volta riparti da dove eri.' : library.loaded ? 'Controlla la connessione e riprova.' : '' }),
            el('div', { class: 'lead-actions' },
                pdfs.length ? el('a', { class: 'btn btn-primary', href: '#/dispense' }, icon('dispense'), 'Apri le dispense')
                    : library.loaded ? el('button', { class: 'btn btn-primary', type: 'button', onclick: () => location.reload(), text: 'Riprova' }) : null,
                pdfs.length ? el('a', { class: 'btn', href: '#/enunciati', text: 'Sfoglia gli enunciati' }) : null));
    }
    const fact = (n, label, href) => el('a', { class: 'fact', href }, el('strong', { text: num(n) }), el('span', { text: label }));
    const count = notes.all().length;
    head.append(el('div', { class: 'lead' }, words, pdfs.length ? el('div', { class: 'facts' },
        fact(pdfs.reduce((s, p) => s + (p.pages || 0), 0), 'pagine', '#/dispense'),
        fact(library.entries().length, 'enunciati', '#/enunciati'),
        fact(count, count === 1 ? 'nota' : 'note', '#/note')) : null));
    if (last) head.append(strip(last));
    return head;
}
// tutta la dispensa su una riga: un clic porta a quel punto
function strip(last) {
    const p = library.pdf(last.slug), pc = (n) => `${Math.max(0, Math.min(1, (n - 1) / Math.max(1, p.pages - 1))) * 100}%`;
    const line = el('a', { class: 'strip', href: `#/dispense/${p.slug}/${last.page}`, style: `--c:${library.color(p.slug)}`, 'aria-label': `${p.title}: pagina ${last.page} di ${p.pages}`,
        onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); if (!e.clientX) return; e.preventDefault(); location.hash = `#/dispense/${p.slug}/${Math.round(1 + (e.clientX - r.left) / r.width * (p.pages - 1))}`; },
        onpointermove: (e) => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.title = `Pagina ${Math.round(1 + (e.clientX - r.left) / r.width * (p.pages - 1))}`; } },
        el('i', { class: 'strip-done', style: `width:${pc(last.page)}` }),
        ...progress.bookmarks(p.slug).map(b => el('i', { class: 'strip-mark', style: `left:${pc(b.page)}` })),
        el('i', { class: 'strip-now', style: `left:${pc(last.page)}` }));
    return el('div', { class: 'strip-wrap' }, line,
        el('div', { class: 'strip-ticks', 'aria-hidden': 'true' }, ...[0, 0.25, 0.5, 0.75, 1].map(k => el('span', { text: num(Math.round(1 + k * (p.pages - 1))) }))));
}
function ago(iso) {
    const d = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 864e5);
    return d <= 0 ? 'oggi' : d === 1 ? 'ieri' : d < 30 ? `${d} giorni fa` : new Date(iso).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' });
}

// ------------------------------------------------------------------ cosa c'e' nelle schede
const headOf = (title, extra) => el('div', { class: 'pane-head' }, el('span', { text: title }), extra || null);
const empty = (text) => el('p', { class: 'empty', text });
const rowOf = (slug, href, title, sub, right) => el('li', {}, el('a', { class: 'row', href, style: `--c:${library.color(slug)}` },
    el('i', { class: 'mark' }), el('span', { class: 'row-main' }, el('b', { text: title }), sub ? el('small', { text: sub }) : null), right ? el('small', { text: right }) : null));
const more = (href, label) => el('a', { class: 'icon-btn', href, title: label, 'aria-label': label }, icon('right', 16));

const CONTENT = {
    dispense(box) {
        const pdfs = library.manifest?.pdfs || [];
        box.append(headOf('Dispense', more('#/dispense', 'Tutte le dispense')));
        if (!pdfs.length) { box.append(empty(library.loaded ? 'Nessuna dispensa disponibile.' : 'Carico…')); return; }
        box.append(el('ul', { class: 'rows' }, ...pdfs.map(p => {
            const last = progress.last(p.slug);
            return rowOf(p.slug, `#/dispense/${p.slug}${last ? `/${last.page}` : ''}`, p.title, null, last ? `${num(last.page)} / ${num(p.pages)}` : `${num(p.pages)} pagine`);
        })));
    },
    segnalibri(box) {
        box.append(headOf('Segnalibri'));
        const all = (library.manifest?.pdfs || []).flatMap(p => progress.bookmarks(p.slug).map(b => ({ ...b, p }))).sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 8);
        if (!all.length) { box.append(empty('Ancora nessuno. Nel lettore premi B, o il segnalibro in alto.')); return; }
        box.append(el('ul', { class: 'rows' }, ...all.map(b => {
            const s = library.statementNear(b.p.slug, b.page);
            return rowOf(b.p.slug, `#/dispense/${b.p.slug}/${b.page}`, b.label || (s ? `${s.type} ${s.number || ''} ${s.title || ''}`.trim() : `Pagina ${b.page}`), null, `p. ${b.page}`);
        })));
    },
    note(box) {
        const all = notes.all().filter(x => library.hasPdf(x.slug)).sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
        box.append(headOf('Note recenti', all.length ? more('#/note', 'Tutte le note') : null));
        if (!all.length) { box.append(empty('Nel lettore seleziona una frase: la evidenzi o ci scrivi una nota, e la ritrovi qui.')); return; }
        box.append(el('ul', { class: 'rows' }, ...all.slice(0, 5).map(x => rowOf(x.slug, `#/dispense/${x.slug}/${x.page}`, x.note || x.text, x.note ? x.text : null, `p. ${x.page}`))));
    },
    enunciato(box) {
        const pool = library.entries().filter(e => e.fondamentale && e.body);
        const all = pool.length ? pool : library.entries().filter(e => e.title && e.body);
        // lo stesso per tutto il giorno
        let i = Math.floor(Date.now() / 864e5) % Math.max(1, all.length);
        const draw = () => {
            const e = all[i];
            const title = el('a', { class: 'quote-name', href: library.linkTo(e), text: stmtName(e) });
            const body = el('div', { class: 'quote' });
            body.innerHTML = texToHtml(e.body);
            const other = el('button', { class: 'icon-btn', type: 'button', title: 'Un altro', 'aria-label': 'Un altro enunciato', onclick: () => { i = (i + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length; draw(); } }, icon('shuffle', 16));
            box.replaceChildren(headOf('Enunciato del giorno', other),
                title, el('small', { class: 'dim', text: `${e.type}${e.number ? ` ${e.number}` : ''} · ${library.courseTitle(e.course)}` }), body,
                el('div', { class: 'card-links' }, el('a', { class: 'btn', href: library.linkTo(e) }, icon('dispense', 16), 'Nella dispensa'),
                    e.label ? el('a', { class: 'btn', href: `#/grafo?corso=${e.course}&nodo=${encodeURIComponent(e.label)}` }, icon('grafo', 16), 'Nel grafo') : null));
            renderMath(body);
        };
        if (all.length) draw(); else box.append(headOf('Enunciato del giorno'), empty(library.loaded ? 'Il catalogo degli enunciati non è disponibile.' : 'Carico…'));
    },
    numeri(box) {
        const pdfs = library.manifest?.pdfs || [], by = {};
        library.entries().forEach(e => { by[e.type] = (by[e.type] || 0) + 1; });
        const fig = (n, t) => el('div', { class: 'figure' }, el('strong', { text: num(n) }), el('span', { text: t }));
        const words = { Definizione: 'definizioni', Teorema: 'teoremi', Proposizione: 'proposizioni', Lemma: 'lemmi', Corollario: 'corollari' };
        box.append(headOf('In numeri'), el('div', { class: 'figures', style: 'padding-top:12px' }, fig(pdfs.reduce((s, p) => s + (p.pages || 0), 0), 'pagine'),
            ...Object.entries(words).filter(([k]) => by[k]).map(([k, t]) => fig(by[k], t))));
    },
    cerca(box) {
        const form = el('form', { class: 'card-search', onsubmit: (e) => { e.preventDefault(); const q = form.q.value.trim(); if (q) location.hash = `#/cerca?${new URLSearchParams({ q })}`; } },
            el('input', { class: 'field', type: 'search', name: 'q', placeholder: 'Parole o "frase esatta"', 'aria-label': 'Cerca nel testo delle dispense' }),
            el('button', { class: 'btn is-icon', type: 'submit', title: 'Cerca', 'aria-label': 'Cerca', style: 'min-height:40px;width:40px' }, icon('search')));
        box.append(headOf('Cerca nelle dispense'), form);
    },
    recenti(box) {
        const all = progress.recent().filter(r => library.hasPdf(r.slug));
        box.append(headOf('Ultime letture'), all.length ? el('ul', { class: 'rows' }, ...all.map(r => rowOf(r.slug, `#/dispense/${r.slug}/${r.page}`, library.pdf(r.slug).title, `pagina ${r.page}`, ago(r.at)))) : empty('Qui compaiono le dispense che apri.'));
    },
};
