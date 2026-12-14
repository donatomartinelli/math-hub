// MATH-HUB // BARRA DEI COMANDI (Ctrl K): una riga sola per andare ovunque.
// "analisi 120" apre la dispensa a quella pagina, "weierstrass" trova gli enunciati, il resto si cerca nel testo.
import { el, isPhone, num } from './ui.js';
import { icon } from './icons.js';
import { norm } from './search.js';
import { stmtName } from './texlite.js';
import { progress } from './progress.js';
import { refreshGlass } from './glass.js';
import { openSettings } from './settings.js';
import { backdrop } from './backdrop.js';
import { SECTIONS, ORDER, hrefOf } from './dock.js';

const bar = document.getElementById('ask-bar');
const input = document.getElementById('ask-input');
const box = document.getElementById('ask-results');
const overlay = document.getElementById('ask-overlay');
let library = null, rows = [], at = 0, back = null;

const COMMANDS = [
    { icon: 'arrange', label: 'Disponi la home', hint: 'sposta, allarga, togli le schede', words: 'arrange disponi schede ordina', run: async () => { location.hash = '#/'; const m = await import('./arrange.js'); setTimeout(() => m.start(), 60); } },
    { icon: 'settings', label: 'Impostazioni', hint: ',', words: 'settings opzioni preferenze', run: () => openSettings() },
    { icon: 'look', label: 'Aspetto', hint: 'dock, vetro, angoli, caratteri', words: 'tema colori font vetro personalizza', run: () => openSettings('aspetto') },
    { icon: 'waves', label: 'Sfondo', hint: 'campo, particelle, colori', words: 'background campo vettoriale', run: () => openSettings('sfondo') },
    { icon: 'waves', label: 'Accendi o spegni lo sfondo', hint: '', words: 'background', run: () => backdrop.set('on', !backdrop.get().on) },
    { icon: 'data', label: 'Offline e dati', hint: 'dispense salvate, note', words: 'esporta importa installa cache', run: () => openSettings('dati') },
];

export function setupPalette(lib) {
    library = lib;
    input.addEventListener('focus', () => open());
    input.addEventListener('input', () => { at = 0; render(); });
    input.addEventListener('keydown', onKey);
    overlay.addEventListener('click', () => closePalette());
    bar.querySelector('.ask-close').addEventListener('click', () => closePalette());
    bar.addEventListener('click', (e) => { if (!bar.classList.contains('expanded') && e.target !== input) openPalette(); });
    box.addEventListener('pointerdown', (e) => e.preventDefault());      // il campo non perde il fuoco
    box.addEventListener('click', (e) => { const r = e.target.closest('[data-i]'); if (r) { e.preventDefault(); run(rows[+r.dataset.i]); } });
    box.addEventListener('pointermove', (e) => { const r = e.target.closest('[data-i]'); if (r && +r.dataset.i !== at) { at = +r.dataset.i; paint(false); } });
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (bar.classList.contains('expanded')) closePalette(); else openPalette(); }
    });
}

export function openPalette(text = '') {
    bar.classList.add('expanded');       // sul telefono la barra chiusa e' nascosta: prima compare, poi prende il fuoco
    if (text) input.value = text;
    if (document.activeElement === input) open(); else input.focus();
}
function open() {
    if (!overlay.hidden) return;
    if (!back) back = document.activeElement === input ? null : document.activeElement;
    bar.classList.add('expanded');
    overlay.hidden = false;
    box.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    at = 0;
    render();
    refreshGlass();
    setTimeout(refreshGlass, 260);
}
export function closePalette() {
    bar.classList.remove('expanded');
    overlay.hidden = true;
    box.hidden = true;
    input.value = '';
    input.setAttribute('aria-expanded', 'false');
    input.blur();
    refreshGlass();
    setTimeout(refreshGlass, 260);
}
export const paletteOpen = () => bar.classList.contains('expanded');

function run(r) {
    if (!r) return;
    closePalette();
    if (r.href) location.hash = r.href; else r.run();
}
function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (rows.length) at = (at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
        paint();
    }
    if (e.key === 'Enter') { e.preventDefault(); run(rows[at]); }
}

// ------------------------------------------------------------------ cosa offre per quello che hai scritto
function find(q) {
    const groups = [];
    const pdfs = library.manifest?.pdfs || [];
    const n = norm(q.trim());
    const open = (p, page) => ({ icon: 'dispense', label: p.title + (page ? `, pagina ${page}` : ''), hint: page ? `di ${num(p.pages)}` : `${num(p.pages)} pagine`, href: `#/dispense/${p.slug}${page ? `/${page}` : ''}` });
    if (!n) {
        const recent = progress.recent().filter(r => library.hasPdf(r.slug)).slice(0, 3);
        if (recent.length) groups.push(['Continua', recent.map(r => ({ ...open(library.pdf(r.slug), r.page), icon: 'play' }))]);
        groups.push(['Vai a', ORDER.map((k, i) => ({ icon: k, label: SECTIONS[k], hint: `Alt ${i + 1}`, href: hrefOf(k) }))]);
        groups.push(['Comandi', COMMANDS]);
        return groups;
    }
    // "analisi 120", "pag 12 fisica": un nome e un numero
    const page = parseInt((n.match(/\b\d+\b/) || [])[0], 10) || null;
    const words = n.replace(/\b(pag|pagina|p)\b\.?/g, ' ').replace(/\b\d+\b/g, ' ').split(/\s+/).filter(Boolean);
    const named = words.length ? pdfs.filter(p => words.every(w => norm(p.title).split(/\s+/).some(t => t.startsWith(w)))) : [];
    if (named.length) groups.push(['Dispense', named.map(p => open(p, page && page <= p.pages ? page : null))]);
    else if (page && !words.length) {
        const last = progress.recent().map(r => library.pdf(r.slug)).find(p => p && page <= p.pages);
        if (last) groups.push(['Dispense', [open(last, page)]]);
    }
    const all = n.split(/\s+/);
    const hit = (s) => all.every(w => s.includes(w));
    const secs = ORDER.filter(k => hit(norm(SECTIONS[k]))).map(k => ({ icon: k, label: SECTIONS[k], hint: 'sezione', href: hrefOf(k) }));
    if (secs.length) groups.push(['Vai a', secs]);
    if (n.length >= 2) {
        const found = library.entries().map(e => {
            const name = norm(`${e.type} ${e.number || ''} ${e.title || ''}`);
            if (!hit(name)) return null;
            return { e, score: (e.title && norm(e.title).startsWith(n) ? 0 : 1) + (e.fondamentale ? 0 : 0.5) + (e.title ? 0 : 2) };
        }).filter(Boolean).sort((a, b) => a.score - b.score).slice(0, 7);
        if (found.length) groups.push(['Enunciati', found.map(({ e }) => ({
            icon: 'enunciati', label: stmtName(e), hint: `${e.type}${e.number ? ` ${e.number}` : ''} · ${library.courseTitle(e.course)}`,
            href: e.env && e.number && library.hasPdf(e.course) ? `#/dispense/${e.course}${e.page ? `/${e.page}` : ''}?ref=${encodeURIComponent(`${e.env}.${e.number}`)}` : `#/enunciati?${new URLSearchParams({ q: stmtName(e), corso: e.course })}`,
        }))]);
        const qs = new URLSearchParams({ q: q.trim() });
        groups.push(['Cerca', [
            { icon: 'search', label: `«${q.trim()}» nel testo delle dispense`, hint: '', href: `#/cerca?${qs}` },
            { icon: 'enunciati', label: `«${q.trim()}» negli enunciati`, hint: '', href: `#/enunciati?${qs}` },
        ]]);
    }
    const cmds = COMMANDS.filter(c => hit(norm(`${c.label} ${c.words}`)));
    if (cmds.length) groups.push(['Comandi', cmds]);
    return groups;
}
function render() {
    rows = [];
    const out = [];
    for (const [title, items] of find(input.value)) {
        out.push(el('div', { class: 'palette-group', text: title }));
        for (const r of items) {
            out.push(el(r.href ? 'a' : 'div', { class: 'palette-item', role: 'option', id: `ask-${rows.length}`, 'data-i': rows.length, ...(r.href ? { href: r.href, tabindex: -1 } : {}) },
                icon(r.icon), el('b', { text: r.label }), r.hint ? el('span', { text: r.hint }) : null));
            rows.push(r);
        }
    }
    if (!isPhone()) out.push(el('div', { class: 'palette-foot', text: '↑ ↓ per scegliere · Invio per aprire · “analisi 120” va a pagina 120' }));
    box.replaceChildren(...out);
    paint();
}
function paint(scroll = true) {
    box.querySelectorAll('[data-i]').forEach(r => {
        const on = +r.dataset.i === at;
        r.classList.toggle('active', on);
        r.setAttribute('aria-selected', String(on));
        if (on && scroll) r.scrollIntoView({ block: 'nearest' });
    });
    if (rows.length) input.setAttribute('aria-activedescendant', `ask-${at}`); else input.removeAttribute('aria-activedescendant');
}
