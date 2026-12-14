// MATH-HUB // IL DOCK e il menu Altro, come in Cortex (js/core/navigator.js).
// Home e' sempre la prima; accanto stanno le sezioni che usi di piu', o quelle scelte in Impostazioni -> Aspetto.
// Il resto e' sotto Altro. Una pillola chiara scivola su dove sei.
import { el, reduced, isPhone, leave } from './ui.js';
import { icon } from './icons.js';
import { prefs } from './prefs.js';
import { refreshGlass } from './glass.js';
import { openPalette } from './palette.js';
import { openSettings } from './settings.js';

export const SECTIONS = {
    home: 'Home', dispense: 'Dispense', cerca: 'Cerca', enunciati: 'Enunciati', grafo: 'Grafo', note: 'Note', docs: 'Guida',
};
export const ORDER = Object.keys(SECTIONS);
export const hrefOf = (k) => (k === 'home' ? '#/' : `#/${k}`);

const USE_KEY = 'mhUse';
const uses = () => { try { return JSON.parse(localStorage.getItem(USE_KEY)) || {}; } catch { return {}; } };
function countUse(k) {
    if (k === 'home') return;
    const u = uses();
    // quello che usavi una volta pesa sempre meno
    for (const x of Object.keys(u)) u[x] *= 0.985;
    u[k] = (u[k] || 0) + 1;
    try { localStorage.setItem(USE_KEY, JSON.stringify(u)); } catch { /* niente */ }
}
let frozen = null;                 // l'ordine delle piu' usate si decide all'avvio: il dock non cambia sotto al dito
export const maxSlots = () => (isPhone() ? 3 : 5);
export function dockSections() {
    const rest = ORDER.filter(k => k !== 'home');
    const picked = prefs.get('dock').filter(k => rest.includes(k));
    if (!frozen) { const u = uses(); frozen = [...rest].sort((a, b) => (u[b] || 0) - (u[a] || 0)); }
    const chosen = (picked.length ? picked : frozen).slice(0, maxSlots());
    const slots = rest.filter(k => chosen.includes(k));
    return { slots, inMore: rest.filter(k => !slots.includes(k)) };
}

let here = 'home', built = '';
const nav = document.getElementById('dock');
const sheet = document.getElementById('more-sheet');

export function setDock(name) {
    if (name !== here) countUse(name);
    here = name;
    closeMore();
    render();
}

function render() {
    const { slots, inMore } = dockSections();
    const keys = ['home', ...slots];
    const sig = `${isPhone()}:${keys.join()}`;
    if (sig !== built || !nav.firstChild) {
        built = sig;
        const name = (k, label) => [icon(k, 20), el('span', { class: 'dock-name', text: label })];
        nav.replaceChildren(
            el('span', { class: 'dock-pill', 'aria-hidden': 'true' }),
            ...keys.map(k => el('a', { class: 'dock-item', href: hrefOf(k), 'data-sec': k, 'aria-label': SECTIONS[k], title: `${SECTIONS[k]} (Alt ${ORDER.indexOf(k) + 1})` }, ...name(k, SECTIONS[k]))),
            el('button', { class: 'dock-item', type: 'button', 'data-more': true, 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Altro', title: 'Altro', onclick: () => toggleMore() }, ...name('more', 'Altro')),
            el('button', { class: 'dock-item dock-cmd', type: 'button', 'aria-label': 'Cerca o scrivi un comando', title: 'Barra dei comandi (Ctrl K)', onclick: () => { closeMore(); openPalette(); } }, icon('command', 20)));
        nav._placed = false;
        refreshGlass();
    }
    const open = !sheet.hidden, onMore = open || inMore.includes(here);
    const more = nav.querySelector('[data-more]');
    // una sezione che sta sotto Altro: Altro dice il suo nome
    more.querySelector('.dock-name').textContent = !open && onMore ? SECTIONS[here] : 'Altro';
    more.setAttribute('aria-expanded', String(open));
    const icons = [...nav.querySelectorAll('.dock-item > .cx-i')], x = (n) => n.getBoundingClientRect().left;
    const before = icons.map(x), left = x(nav);
    nav.querySelectorAll('.dock-item:not(.dock-cmd)').forEach(b => {
        const on = b.dataset.sec ? !onMore && here === b.dataset.sec : onMore;
        b.classList.toggle('active', on);
        if (on && b.dataset.sec) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // le icone fanno posto al nome: ci scivolano insieme alla pillola
    if (nav._placed && !reduced()) {
        icons.forEach(n => n._slide?.cancel());
        const now = x(nav), after = icons.map(x);
        icons.forEach((n, i) => {
            const by = (before[i] - left) - (after[i] - now);
            if (Math.abs(by) > 0.5) n._slide = n.animate([{ transform: `translateX(${by}px)` }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(0.3, 0.9, 0.3, 1)' });
        });
    }
    placePill(!nav._placed);
    nav._placed = true;
}

// La pillola va al posto acceso: si allunga verso di lui, poi si richiude
function placePill(still = false) {
    const pill = nav.querySelector('.dock-pill'), on = nav.querySelector('.dock-item.active');
    if (!pill || !on || !on.offsetWidth) { if (pill) pill.style.opacity = on ? '' : '0'; return; }
    const to = { x: on.offsetLeft, w: on.offsetWidth }, was = pill._at;
    if (was && was.x === to.x && was.w === to.w) return;
    let from = was;
    if (was && pill._anim?.playState === 'running') {
        const p = pill.getBoundingClientRect(), n = nav.getBoundingClientRect();
        from = { x: p.left - n.left - nav.clientLeft, w: p.width };
    }
    pill._at = to;
    pill.style.opacity = '';
    pill.style.width = `${to.w}px`;
    pill.style.transform = `translateX(${to.x}px)`;
    pill._anim?.cancel();
    pill._anim = null;
    if (still || !from || !pill.animate || reduced()) return;
    const far = Math.abs(to.x - from.x), wide = Math.max(from.w, to.w) + Math.min(64, far * 0.4);
    const mid = (from.x + from.w / 2 + to.x + to.w / 2) / 2 + Math.sign(to.x - from.x) * far * 0.08 - wide / 2;
    pill._anim = pill.animate([
        { transform: `translateX(${from.x}px)`, width: `${from.w}px`, easing: 'cubic-bezier(0.45, 0, 0.7, 0.8)' },
        { transform: `translateX(${mid}px)`, width: `${wide}px`, offset: 0.4, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1.1)' },
        { transform: `translateX(${to.x}px)`, width: `${to.w}px` },
    ], { duration: 360 });
}
// il dock puo' nascere prima dei font o nascosto (lettore sul telefono): la pillola si rimette a posto
new ResizeObserver(() => placePill(true)).observe(nav);
document.fonts?.ready.then(() => placePill(true));

// --- Altro: un piccolo menu di vetro che cresce dal suo pulsante ---------------------------
function toggleMore() {
    if (!sheet.hidden) { closeMore(); return; }
    const { inMore } = dockSections();
    const item = (attrs, ic, label, hint) => el(attrs.href ? 'a' : 'button', { class: 'more-item', role: 'menuitem', ...(attrs.href ? {} : { type: 'button' }), ...attrs },
        icon(ic), el('span', { text: label }), hint && !isPhone() ? el('kbd', { text: hint }) : null);
    const act = (fn) => ({ onclick: () => { closeMore(); fn(); } });
    const panel = el('div', { class: 'more-panel', role: 'menu', 'aria-label': 'Altro' },
        ...inMore.map(k => item({ href: hrefOf(k), onclick: () => closeMore() }, k, SECTIONS[k])),
        inMore.length ? el('div', { class: 'more-sep', role: 'separator' }) : null,
        here === 'home' ? item(act(() => import('./arrange.js').then(m => m.start())), 'arrange', 'Disponi la home', 'E') : null,
        item(act(() => openSettings('aspetto')), 'look', 'Aspetto'),
        item(act(() => openSettings()), 'settings', 'Impostazioni', ','),
        item({ href: '../', onclick: () => closeMore() }, 'external', 'Presentazione'));
    sheet.replaceChildren(panel);
    sheet.hidden = false;
    const btn = nav.querySelector('[data-more]'), b = btn.getBoundingClientRect(), d = nav.getBoundingClientRect();
    const mid = b.left + b.width / 2, w = panel.offsetWidth, left = Math.max(12, Math.min(innerWidth - 12 - w, mid - w / 2));
    Object.assign(panel.style, { left: `${left}px`, bottom: `${innerHeight - d.top + 8}px`, maxHeight: `${Math.max(200, d.top - 24)}px`, transformOrigin: `${mid - left}px 100%` });
    render();
    panel.addEventListener('keydown', (e) => {
        const all = [...panel.querySelectorAll('.more-item')], i = all.indexOf(document.activeElement);
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1) + all.length) % all.length].focus(); }
        if (e.key === 'Tab') closeMore();
    });
    if (!isPhone()) panel.querySelector('.more-item').focus({ preventScroll: true });
}
export function closeMore(focusButton = false) {
    if (sheet.hidden) return;
    const panel = sheet.firstElementChild;
    if (panel) {
        // la copia che sfuma resta dov'era, il menu e' gia' chiuso
        const r = panel.getBoundingClientRect();
        Object.assign(panel.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, bottom: 'auto', width: `${r.width}px`, zIndex: 1190 });
        document.body.append(panel);
        leave(panel);
    }
    sheet.hidden = true;
    render();
    if (focusButton) nav.querySelector('[data-more]').focus({ preventScroll: true });
}
sheet.addEventListener('click', (e) => { if (e.target === sheet) closeMore(); });

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !sheet.hidden) { e.preventDefault(); closeMore(true); return; }
    // Alt+1 … Alt+7: le sezioni nell'ordine in cui stanno
    if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code)) {
        const k = ORDER[Number(e.code.slice(5)) - 1];
        if (k) { e.preventDefault(); location.hash = hrefOf(k); }
    }
});
prefs.onChange((k) => { if (k === 'dock' || k === 'phone' || k === '*') render(); if (['surface', 'corners', '*'].includes(k)) refreshGlass(); if (k === 'font' || k === 'density') setTimeout(() => placePill(true), 60); });
