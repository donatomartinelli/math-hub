// MATH-HUB // DISPONI: le schede della home si staccano e le sposti tu. Da Cortex (js/core/arrange.js).
// Disponi (tasto E, o trascina una scheda per il titolo): mentre ne tieni una le altre fanno posto, un riquadro tratteggiato
// dice dove cade; i bordi laterali danno la larghezza, quello sotto l'altezza. Il dock diventa un vassoio: Aggiungi,
// Annulla, Ripristina, Fatto. Una scheda portata sul vassoio esce dalla pagina. Ogni cambiamento e' gia' salvato.
import { COLS, place, resize } from './cards.js';
import { board as home, CARDS, nameOf } from './home.js';
import { el, reduced, isPhone, leave } from './ui.js';
import { icon } from './icons.js';

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
let mode = false, tray = null, gallery = null;
let past = [];              // a cosa torna Annulla
let held = null;            // la scheda che hai in mano

export const arranging = () => mode;

// ------------------------------------------------------------------ la tavola
const board = {
    host: () => home.host(),
    scroller: () => home.scroller(),
    snapshot: () => home.list(),
    restore: (list) => home.save(list),
    // le schede in pagina nel loro ordine nuovo, poi quelle fuori
    whole(shown) {
        const all = home.list(), keys = new Set(shown.map(c => c.key));
        return [...all.filter(c => c.key === 'now'), ...shown, ...all.filter(c => c.key !== 'now' && !keys.has(c.key))];
    },
    lift() {
        const at = home.at();
        this.base = at.list.map(c => ({ ...c }));
        this.heights = { ...at.heights };
        this.list = this.base;
        this.opts = { gap: at.gap, single: at.single };
        this.sig = '';
    },
    over(key, box) {
        this.list = place(this.base, key, { x: box.left / home.at().col, y: box.top }, c => this.heights[c.key], this.opts);
        const sig = this.list.map(c => `${c.key}${c.x}`).join();
        if (sig !== this.sig) { this.sig = sig; this.now = home.show(this.whole(this.list)); }
        const r = this.now.rects[key];
        return { x: r.px, y: r.y, w: r.pw, h: r.h };
    },
    drop() { home.save(this.whole(this.list)); },
    cancel() { home.show(null); },
    hide(key) { home.save(home.list().map(c => (c.key === key ? { ...c, on: false } : c))); },
    add(key) {
        const all = home.list();
        if (key === 'now') { home.save(all.map(c => (c.key === key ? { ...c, on: true } : c))); return home.top(); }
        const card = { ...all.find(c => c.key === key), on: true }, at = home.at();
        // cade dove stai guardando, non in fondo alla pagina
        const seen = Math.max(0, this.scroller().getBoundingClientRect().top + 24 - this.host().getBoundingClientRect().top);
        const shown = at.list.filter(c => c.key !== key).map(c => ({ ...c }));
        home.save(this.whole(place([...shown, card], key, { x: card.x, y: seen }, c => at.heights[c.key] || card.h || 200, { gap: at.gap, single: at.single })));
        return home.at().els[key];
    },
    edges: () => (home.at() && !home.at().single ? ['l', 'r', 'b'] : []),
    hold(key) {
        this.lift();
        this.from = home.at();
        const e = this.from.els[key], h = e.style.height;
        e.style.height = '';
        this.natural = e.offsetHeight;
        e.style.height = h;
    },
    // il bordo di una scheda, tirato fino al puntatore
    pull(key, edge, x, y) {
        const at = this.from;
        if (edge === 'b') {
            const h = Math.max(120, Math.round((y - at.rects[key].y) / 20) * 20);
            this.list = this.base.map(c => (c.key === key ? { ...c, h: Math.abs(h - this.natural) < 16 ? 0 : h } : c));
        } else this.list = resize(this.base, key, edge, (x + at.gap / 2) / at.col, at.rects);
        home.show(this.whole(this.list));
    },
    nudge(key, dx, dy, size) {
        const at = home.at();
        let list = at.list.map(c => ({ ...c }));
        const me = list.find(c => c.key === key), i = list.indexOf(me);
        if (size) {
            if (dx) list = resize(list, key, 'r', me.x + me.w + dx, at.rects);
            if (dy && !at.single) me.h = Math.max(120, (me.h || at.rects[key].h) + dy * 40);
        } else if (dx && !at.single) me.x = Math.max(0, Math.min(COLS - me.w, me.x + dx));
        else if (dy) {
            let j = i + dy;
            while (list[j] && !at.single && !(list[j].x < me.x + me.w && me.x < list[j].x + list[j].w)) j += dy;
            if (!list[j]) return;
            list.splice(i, 1);
            list.splice(j, 0, me);
        }
        home.save(this.whole(list));
    },
};

// ------------------------------------------------------------------ dentro e fuori
const onHome = () => !document.querySelector('[data-route="home"]').classList.contains('hidden') && home.at();
export function start() {
    if (mode || !onHome()) return;
    past = [];
    mode = true;
    document.body.classList.add('arranging');
    openTray();
    dress();
    paintButton();
}
export function stop() {
    if (!mode) return;
    if (held) letGo(false);
    closeGallery();
    mode = false;
    document.body.classList.remove('arranging');
    document.querySelectorAll('.arr-cover').forEach(c => c.remove());
    const t = tray;
    tray = null;
    leave(t);
    home.show(null);
    paintButton();
}
export const toggle = () => (mode ? stop() : start());
const paintButton = () => document.getElementById('btn-arrange')?.setAttribute('aria-pressed', String(mode));
const remember = () => { past.push(board.snapshot()); if (past.length > 40) past.shift(); paintTray(); };
function undo() {
    if (!past.length || held) return;
    board.restore(past.pop());
    paintTray();
}

// quello che copre una scheda mentre la pagina e' smontata: tieni la scheda, non quello che c'e' dentro
function cover(host, key, edges, fixed = false) {
    if (!host || host.querySelector(':scope > .arr-cover')) return;
    const name = nameOf(key);
    host.append(el('div', { class: `arr-cover${fixed ? ' is-fixed' : ''}`, 'data-arr': key, tabindex: 0, role: 'group',
        'aria-label': fixed ? `${name}. Canc la toglie dalla pagina` : `${name}. Le frecce la spostano, Maiusc e frecce la ridimensionano, Canc la toglie dalla pagina` },
        el('span', { class: 'arr-name', text: name }),
        el('button', { type: 'button', class: 'arr-x', tabindex: -1, 'aria-label': `Togli ${name} dalla pagina` }, icon('close', 14)),
        ...edges.map(e => el('i', { class: `arr-edge is-${e}`, 'data-edge': e }))));
}
function dress() {
    if (!mode) return;
    const at = home.at();
    cover(home.top().querySelector('.page-head'), 'now', [], true);
    at.list.forEach(c => cover(at.els[c.key], c.key, board.edges()));
}
document.addEventListener('mh-board', dress);
function takeOff(key) {
    const before = board.snapshot();
    board.hide(key);
    past.push(before);
    paintTray();
}

// ------------------------------------------------------------------ una scheda in mano
// Si rimpicciolisce un po' se e' grande e segue il puntatore; le altre fanno posto
function pick(el, key, x, y) {
    const s = board, host = s.host(), r = el.getBoundingClientRect(), hr = host.getBoundingClientRect();
    const scale = Math.max(0.4, Math.min(1, 320 / r.height));
    const gx = Math.max(0, Math.min(r.width, x - r.left)), gy = Math.max(0, Math.min(r.height, y - r.top));
    s.lift(key);
    held = { s, el, key, x, y, w: r.width, h: r.height, gx, gy, scale, before: s.snapshot(), bin: false };
    el.classList.add('is-held');
    el.style.transformOrigin = '0 0';
    el.style.transform = 'none';
    el.style.translate = `${r.left - hr.left}px ${r.top - hr.top}px`;
    held.slot = document.createElement('div');
    held.slot.className = 'arr-slot';
    host.appendChild(held.slot);
    document.body.classList.add('arr-holding');
    if (tray) tray.classList.add('is-bin');
    closeGallery();
    requestAnimationFrame(() => { if (held && held.el === el) { el.style.scale = String(scale); follow(); } });
    follow();
    drift();
}
function follow() {
    const h = held;
    if (!h) return;
    const hr = h.s.host().getBoundingClientRect();
    const left = h.x - hr.left - h.gx * h.scale, top = h.y - hr.top - h.gy * h.scale;
    h.el.style.translate = `${left}px ${top}px`;
    // dove starebbe a grandezza naturale: centrata su quella piccola, con la stessa cima
    const at = h.s.over(h.key, { left: left + h.w * h.scale / 2 - h.w / 2, top, px: h.x - hr.left, py: h.y - hr.top });
    h.slot.style.cssText = `width:${at.w}px;height:${at.h}px;transform:translate(${at.x}px, ${at.y}px)`;
    const t = tray ? tray.getBoundingClientRect() : null;
    h.bin = Boolean(t && h.x > t.left - 8 && h.x < t.right + 8 && h.y > t.top - 12);
    if (tray) tray.classList.toggle('is-over', h.bin);
    h.el.classList.toggle('is-leaving', h.bin);
    h.slot.hidden = h.bin;
}
// Vicino alla cima o al fondo la pagina scorre da sola; e se cambia lunghezza, la scheda ti resta in mano
function drift() {
    const h = held, sc = h && h.s.scroller();
    if (!sc) return;
    // presa vicino a un bordo non fa scorrere la pagina: solo se la porti verso quel bordo
    const y0 = h.y;
    let top = null, canUp = false, canDown = false;
    const step = () => {
        if (held !== h) return;
        const now = h.s.host().getBoundingClientRect().top;
        if (top !== null && now !== top) follow();
        top = h.s.host().getBoundingClientRect().top;
        const r = sc.getBoundingClientRect(), up = h.y - (r.top + 72), down = h.y - (r.bottom - 120);
        if (up >= 0 || h.y < y0 - 24) canUp = true;
        if (down <= 0 || h.y > y0 + 24) canDown = true;
        const by = up < 0 && canUp ? Math.max(-16, up / 5) : down > 0 && canDown && !h.bin ? Math.min(16, down / 5) : 0;
        if (by) sc.scrollTop += by;
        requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
function letGo(keep = true) {
    const h = held;
    if (!h) return;
    held = null;
    const from = h.el.getBoundingClientRect();
    h.slot.remove();
    h.el.classList.remove('is-held', 'is-leaving');
    h.el.style.translate = h.el.style.scale = h.el.style.transformOrigin = '';
    document.body.classList.remove('arr-holding');
    if (tray) tray.classList.remove('is-bin', 'is-over');
    h.el.style.transition = 'none';
    if (keep && h.bin) { h.s.cancel(); h.el.style.transition = ''; takeOff(h.key); return; }
    if (keep) { past.push(h.before); h.s.drop(); paintTray(); } else h.s.cancel();
    // dalla mano si posa al suo posto
    const to = h.el.getBoundingClientRect();
    requestAnimationFrame(() => { h.el.style.transition = ''; });
    if (!reduced() && to.width && h.el.animate) {
        h.el.animate([
            { transformOrigin: '0 0', translate: `${from.left - to.left}px ${from.top - to.top}px`, scale: String(from.width / to.width), zIndex: 30 },
            { transformOrigin: '0 0', translate: '0 0', scale: '1', zIndex: 30 }
        ], { duration: 260, easing: EASE });
    }
}

// Un gesto alla volta, da quando premi a quando lasci
function track(e, { move, up }) {
    const id = e.pointerId;
    const onMove = (ev) => { if (ev.pointerId === id) move(ev); };
    const done = (ok) => (ev) => {
        if (ev.pointerId !== id) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        up(ok);
    };
    const onUp = done(true), onCancel = done(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
}
// Premere diventa tenere: col mouse appena si muove, col dito se resta fermo un momento
function press(e, { wait, slack, begin }) {
    const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType === 'touch';
    let on = false, off = false, timer = 0;
    const go = (x, y) => { on = begin(x, y) !== false; if (!on) off = true; };
    if (touch) timer = setTimeout(() => { if (!off) { if (navigator.vibrate) try { navigator.vibrate(10); } catch (err) { /* non permesso */ } go(x0, y0); } }, wait);
    track(e, {
        move(ev) {
            if (off) return;
            if (!on) {
                if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < slack) return;
                if (touch) { off = true; clearTimeout(timer); return; }         // era uno scorrimento
                go(x0, y0);
                if (!on) return;
            }
            if (held) { held.x = ev.clientX; held.y = ev.clientY; follow(); }
        },
        up(ok) {
            clearTimeout(timer);
            if (on && held) {
                letGo(ok);
                // il clic che chiude il gesto non e' un clic su quello che c'e' sotto
                const eat = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
                window.addEventListener('click', eat, { capture: true, once: true });
                setTimeout(() => window.removeEventListener('click', eat, true), 80);
            }
            off = true;
        }
    });
}

// il bordo di una scheda
function stretch(e, c, edge) {
    const key = c.dataset.arr, before = board.snapshot(), card = c.parentElement;
    board.hold(key);
    card.classList.add('is-sized');
    document.body.classList.add(edge === 'b' ? 'arr-sizing-y' : 'arr-sizing-x');
    let moved = false;
    track(e, {
        move(ev) {
            const hr = board.host().getBoundingClientRect();
            moved = true;
            board.pull(key, edge, ev.clientX - hr.left, ev.clientY - hr.top);
        },
        up(ok) {
            card.classList.remove('is-sized');
            document.body.classList.remove('arr-sizing-x', 'arr-sizing-y');
            if (!moved) return;
            if (ok) { past.push(before); board.drop(); paintTray(); } else board.cancel();
        },
    });
}

const NOT_A_GRIP = 'button, a, input, textarea, select, summary, label';
document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || held || !(e.target instanceof Element)) return;
    if (!mode) {
        // ogni giorno: una scheda si prende dal titolo
        const card = e.target.closest('.board > .card');
        if (!card || isPhone() || e.pointerType === 'touch' || !e.target.closest('.card-body > .pane-head:first-child') || e.target.closest(NOT_A_GRIP)) return;
        press(e, { wait: 0, slack: 6, begin(x, y) { start(); if (!mode) return false; pick(card, card.dataset.card, x, y); return true; } });
        return;
    }
    const c = e.target.closest('.arr-cover');
    if (!c || e.target.closest('.arr-x')) return;
    const edge = e.target.closest('.arr-edge');
    if (edge) { e.preventDefault(); stretch(e, c, edge.dataset.edge); return; }
    if (c.classList.contains('is-fixed')) return;
    press(e, {
        wait: e.target.closest('.arr-name') ? 0 : 150, slack: e.pointerType === 'touch' ? 8 : 4,
        begin(x, y) { pick(c.parentElement, c.dataset.arr, x, y); return true; },
    });
});
// mentre un dito tiene una scheda la pagina non deve scorrere sotto
document.addEventListener('touchmove', (e) => { if (held && e.cancelable) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', (e) => { if (held || (mode && e.target.closest?.('.arr-cover'))) e.preventDefault(); });

document.addEventListener('click', (e) => {
    if (!mode || !(e.target instanceof Element)) return;
    const x = e.target.closest('.arr-x');
    if (x) { takeOff(x.parentElement.dataset.arr); return; }
    if (gallery && !gallery.contains(e.target) && !tray.contains(e.target)) closeGallery();
});

// mentre disponi, i tasti sono tutti per le schede
document.addEventListener('keydown', (e) => {
    if (!mode) return;
    if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (held) letGo(false); else if (gallery) closeGallery(true); else stop();
        return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopPropagation(); undo(); return; }
    const c = document.activeElement?.closest('.arr-cover');
    if (!c || e.ctrlKey || e.altKey || e.metaKey) return;
    const key = c.dataset.arr, dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); takeOff(key); return; }
    if (!dir || c.classList.contains('is-fixed')) return;
    e.preventDefault(); e.stopPropagation();
    remember();
    board.nudge(key, dir[0], dir[1], e.shiftKey);
    document.querySelector(`.arr-cover[data-arr="${key}"]`)?.focus();
}, true);

// ------------------------------------------------------------------ il vassoio, al posto del dock, e cosa si puo' aggiungere
function openTray() {
    const b = (cls, text, fn, attrs = {}) => el('button', { type: 'button', class: `dock-item ${cls}`, onclick: fn, ...attrs }, ...(Array.isArray(text) ? text : [text]));
    tray = el('div', { class: 'dock arr-tray', role: 'toolbar', 'aria-label': 'Disponi la home' },
        b('is-add', [icon('plus'), 'Aggiungi'], () => (gallery ? closeGallery() : openGallery()), { 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }),
        b('is-undo', [icon('undo')], undo, { 'aria-label': 'Annulla', title: 'Annulla (Ctrl Z)' }),
        b('', 'Ripristina', () => { closeGallery(); remember(); home.reset(); }),
        b('is-done', 'Fatto', stop),
        el('span', { class: 'arr-bin', 'aria-hidden': 'true', text: 'Lasciala qui per toglierla' }));
    document.body.append(tray);
    paintTray();
}
function paintTray() {
    const b = tray?.querySelector('.is-undo');
    if (b) b.disabled = !past.length;
}
function openGallery() {
    const here = new Set(home.list().filter(c => c.on).map(c => c.key));
    const off = [...(here.has('now') ? [] : [{ key: 'now', name: nameOf('now'), about: 'La dispensa aperta per ultima, in cima' }]), ...CARDS.filter(d => !here.has(d.key))];
    gallery = el('div', { class: 'more-panel arr-gallery', role: 'dialog', 'aria-label': 'Aggiungi alla home' },
        el('h3', { text: off.length ? 'Schede da aggiungere' : 'Tutte le schede sono già nella home.' }),
        el('div', { class: 'arr-items' }, ...off.map(i => el('button', { type: 'button', class: 'arr-item', onclick: () => add(i.key) }, el('strong', { text: i.name }), el('span', { text: i.about })))));
    document.body.append(gallery);
    tray.querySelector('.is-add').setAttribute('aria-expanded', 'true');
    gallery.querySelector('.arr-item')?.focus({ preventScroll: true });
}
function add(key) {
    remember();
    closeGallery();
    const card = board.add(key);
    if (!card) return;
    card.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' });
    card.classList.add('is-new');
    setTimeout(() => card.classList.remove('is-new'), 900);
}
function closeGallery(back = false) {
    if (!gallery) return;
    gallery.remove();
    gallery = null;
    const b = tray?.querySelector('.is-add');
    if (b) { b.setAttribute('aria-expanded', 'false'); if (back) b.focus(); }
}
