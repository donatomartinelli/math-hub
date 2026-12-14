// MATH-HUB // VETRO LIQUIDO: il bordo del dock e della barra dei comandi piega quello che c'e' dietro, come una lente.
// Da Cortex (js/core/glass.js): un filtro SVG (feDisplacementMap) usato come backdrop-filter; la mappa e' un'immagine del
// riquadro disegnata qui, grigia al centro e con una spinta verso l'interno vicino al bordo. Solo Chromium puo' usarla
// (programma per Windows, Chrome, Edge): gli altri tengono la sfocatura di css/shell.css.

const PANES = ['#dock', '#ask-bar'];
const BEZEL = 18;          // how far from the edge the glass bends, in pixels
const PUSH = 26;           // by how much at the very edge
const NS = 'http://www.w3.org/2000/svg';
const root = document.documentElement;
const can = /Chrome\//.test(navigator.userAgent) && window.CSS && CSS.supports('backdrop-filter', 'url(#a)');
const asks = (q) => Boolean(window.matchMedia && window.matchMedia(q).matches);
const drawn = new Map();   // element → the size its map was drawn for
let defs = null;

function on() {
    return can && root.dataset.surface === 'liquid'
        && !asks('(prefers-reduced-transparency: reduce)') && !asks('(prefers-reduced-motion: reduce)');
}

// red = how much to the side, green = how much up or down; 128 = stay where you are
function drawMap(w, h, r) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h), px = img.data;
    for (let y = 0, i = 0; y < h; y++) {
        for (let x = 0; x < w; x++, i += 4) {
            // the nearest point of the straight part: from there the corner is a circle
            const cx = Math.max(r, Math.min(w - r, x + 0.5)), cy = Math.max(r, Math.min(h - r, y + 0.5));
            let dx = x + 0.5 - cx, dy = y + 0.5 - cy, d;
            if (dx || dy) { const l = Math.hypot(dx, dy); d = r - l; dx /= l; dy /= l; } else {
                const left = x + 0.5, right = w - left, up = y + 0.5, down = h - up;
                d = Math.min(left, right, up, down);
                dx = d === left ? -1 : d === right ? 1 : 0;
                dy = dx ? 0 : d === up ? -1 : 1;
            }
            const k = d < 0 ? 0 : Math.max(0, 1 - d / BEZEL) ** 2;
            px[i] = 128 - dx * k * 127;
            px[i + 1] = 128 - dy * k * 127;
            px[i + 2] = 128;
            px[i + 3] = 255;
        }
    }
    g.putImageData(img, 0, 0);
    return c.toDataURL();
}
const el = (name, attrs) => { const e = document.createElementNS(NS, name); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };

function lens(pane) {
    const w = Math.round(pane.offsetWidth), h = Math.round(pane.offsetHeight);
    if (!w || !h || w * h > 900 * 700) return;                       // hidden, or too big to be worth it
    const r = Math.min(Math.round(parseFloat(getComputedStyle(pane).borderTopLeftRadius) || 0), Math.floor(Math.min(w, h) / 2));
    const size = `${w}x${h}x${r}`;
    if (drawn.get(pane) === size) return;
    drawn.set(pane, size);
    if (!defs) {
        const svg = el('svg', { width: 0, height: 0, 'aria-hidden': 'true', style: 'position:absolute;pointer-events:none' });
        defs = svg.appendChild(el('defs', {}));
        document.body.appendChild(svg);
    }
    // a new id for each size: the browser keeps the old picture for the same one
    const old = pane.dataset.lens && document.getElementById(pane.dataset.lens);
    const id = `mh-lens-${pane.id}-${size}`;
    if (old && old.id !== id) old.remove();
    if (!document.getElementById(id)) {
        const f = el('filter', { id, x: 0, y: 0, width: w, height: h, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
        f.append(
            el('feGaussianBlur', { in: 'SourceGraphic', stdDeviation: 5, result: 'soft' }),
            el('feImage', { href: drawMap(w, h, r), x: 0, y: 0, width: w, height: h, preserveAspectRatio: 'none', result: 'map' }),
            el('feDisplacementMap', { in: 'soft', in2: 'map', scale: PUSH * 2, xChannelSelector: 'R', yChannelSelector: 'G' })
        );
        defs.appendChild(f);
    }
    pane.dataset.lens = id;
    pane.style.setProperty('--lens', `url(#${id})`);
}
function clear(pane) {
    if (!pane.dataset.lens) return;
    document.getElementById(pane.dataset.lens)?.remove();
    delete pane.dataset.lens;
    pane.style.removeProperty('--lens');
    drawn.delete(pane);
}

let queued = 0;
const watcher = typeof ResizeObserver === 'function' ? new ResizeObserver(() => refreshGlass()) : null;
const watched = new Set();
export function refreshGlass() {
    if (!can || !document.body) return;
    clearTimeout(queued);
    // after the pane has stopped growing: the command bar opens with a transition
    queued = setTimeout(() => {
        const ok = on();
        PANES.forEach(sel => {
            const pane = document.querySelector(sel);
            if (!pane) return;
            if (watcher && !watched.has(pane)) { watched.add(pane); watcher.observe(pane); }
            if (ok) lens(pane); else clear(pane);
        });
    }, 60);
}
