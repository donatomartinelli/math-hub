// MATH-HUB // LE TUE SCELTE: aspetto, dock, sfondo, schede della home. Restano su questo dispositivo.
// L'aspetto finisce come attributi su <html>, che css/base.css legge (gli stessi nomi di Cortex).
const KEY = 'mhPrefs';
const PHONE = '(max-width: 767px)';

export const DEFAULTS = {
    theme: 'terminal',        // terminal | glass
    surface: 'liquid',        // liquid | frosted | solid
    clear: 0.5,               // quanto e' limpido il vetro, 0 - 1
    corners: 'soft',          // square | soft | round
    colours: 'quiet',         // quiet | full | mono
    font: 'vt323',            // vt323 | jetbrains | space | classic
    width: 'centered',        // centered | full
    density: 'comfortable',   // comfortable | compact
    dock: [],                 // sezioni scelte; vuoto = le piu' usate
    cards: [],                // home: [{ key, on, x, w, h }]; vuoto = com'e' all'inizio
    backdrop: {},             // vedi backdrop.js
};
const OPTIONS = {
    theme: ['terminal', 'glass'], surface: ['liquid', 'frosted', 'solid'], corners: ['square', 'soft', 'round'],
    colours: ['quiet', 'full', 'mono'], font: ['vt323', 'jetbrains', 'space', 'classic'], width: ['centered', 'full'], density: ['comfortable', 'compact'],
};

function read() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* niente */ }
    const p = { ...DEFAULTS, ...raw };
    for (const [k, list] of Object.entries(OPTIONS)) if (!list.includes(p[k])) p[k] = DEFAULTS[k];
    const c = Number(p.clear);
    p.clear = Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : DEFAULTS.clear;
    for (const k of ['dock', 'cards']) if (!Array.isArray(p[k])) p[k] = [];
    if (!p.backdrop || typeof p.backdrop !== 'object') p.backdrop = {};
    return p;
}

let now = read();
const listeners = new Set();
const phone = window.matchMedia(PHONE);

export function applyLook() {
    const root = document.documentElement, d = root.dataset;
    const put = (k, v, none) => { if (v === none) delete d[k]; else d[k] = v; };
    put('theme', now.theme, 'terminal');
    put('font', now.font, 'vt323');
    d.surface = now.surface; d.corners = now.corners; d.colours = now.colours; d.width = now.width; d.density = now.density;
    root.toggleAttribute('data-frost', now.surface === 'frosted');
    root.style.setProperty('--clear', now.clear);
    root.classList.toggle('is-phone', phone.matches);
}

export const prefs = {
    get: (k) => now[k],
    set(k, v) {
        now = { ...now, [k]: v };
        try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* storage pieno o bloccato */ }
        applyLook();
        listeners.forEach(fn => fn(k, v));
    },
    // torna com'era all'inizio (solo queste chiavi)
    reset(keys) { keys.forEach(k => this.set(k, DEFAULTS[k])); },
    onChange(fn) { listeners.add(fn); },
};

phone.addEventListener('change', () => { applyLook(); listeners.forEach(fn => fn('phone', phone.matches)); });
// un'altra finestra ha cambiato qualcosa
addEventListener('storage', (e) => { if (e.key === KEY) { now = read(); applyLook(); listeners.forEach(fn => fn('*')); } });
applyLook();
