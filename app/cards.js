// MATH-HUB // DOVE VANNO LE SCHEDE: solo aritmetica, presa da Cortex (js/core/cards.js).
// Una tavola di 12 colonne. Una scheda ha la prima colonna (x), una larghezza in colonne (w) ed e' alta quanto
// quello che contiene; ognuna sta piu' in alto che puo'. home.js disegna con pack(), arrange.js sposta con place() e resize().

export const COLS = 12, MIN_W = 3;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ------------------------------------------------------------------
// The board
// ------------------------------------------------------------------
const across = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w;
const beside = (a, b) => a.y < b.y + b.h && b.y < a.y + a.h;

// cards: [{ key, x, w }] in order; heightOf(card) in pixels. One column when `single`
export function pack(cards, heightOf, { gap = 12, single = false } = {}) {
    const rects = {}, done = [];
    let height = 0;
    cards.forEach(c => {
        const r = single ? { key: c.key, x: 0, w: COLS } : { key: c.key, x: c.x, w: c.w };
        r.h = heightOf(c);
        r.y = done.reduce((y, d) => (across(r, d) ? Math.max(y, d.y + d.h + gap) : y), 0);
        done.push(r);
        rects[c.key] = r;
        height = Math.max(height, r.y + r.h);
    });
    return { rects, height };
}

// The order your eye follows: from the top down, left before right
export function inOrder(cards, rects) {
    return cards.slice().sort((a, b) => rects[a.key].y - rects[b.key].y || rects[a.key].x - rects[b.key].x);
}

// The column a card of that width goes to: the edges of the page and of the other cards pull it
export function column(want, w, others) {
    const top = COLS - w;
    const pulls = [0, top];
    others.forEach(o => pulls.push(o.x, o.x + o.w, o.x - w, o.x + o.w - w));
    const near = pulls.filter(x => x >= 0 && x <= top).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
    return Math.abs(near - want) <= 1.25 ? near : clamp(Math.round(want), 0, top);
}

// A card held at want = { x: columns (with decimals), y: pixels }: the new list of cards
export function place(cards, key, want, heightOf, { gap = 12, single = false } = {}) {
    const me = cards.find(c => c.key === key);
    if (!me) return cards;
    const others = cards.filter(c => c !== me);
    const moved = Object.assign({}, me, single ? {} : { x: column(want.x, me.w, others) });
    let best = null;
    for (let i = 0; i <= others.length; i++) {
        const list = [...others.slice(0, i), moved, ...others.slice(i)];
        const p = pack(list, heightOf, { gap, single });
        const off = Math.abs(p.rects[key].y - want.y);
        if (!best || off < best.off - 0.5) best = { off, list, rects: p.rects };
    }
    return single ? best.list : inOrder(best.list, best.rects);
}

// Pulling the right ('r') or left ('l') edge of a card to a column. The card that touches that edge
// gives or takes the room, down to its smallest width; pull further and it goes below.
export function resize(cards, key, edge, to, rects) {
    const me = cards.find(c => c.key === key);
    if (!me) return cards;
    const end = me.x + me.w, mine = rects[key];
    const right = edge === 'r';
    const touching = cards.filter(c => c !== me && rects[c.key] && beside(rects[c.key], mine) && (right ? c.x === end : c.x + c.w === me.x));
    let at = right ? clamp(Math.round(to), me.x + MIN_W, COLS) : clamp(Math.round(to), 0, end - MIN_W);
    const limit = right ? Math.min(...touching.map(c => c.x + c.w - MIN_W)) : Math.max(...touching.map(c => c.x + MIN_W));
    const over = touching.length && (right ? at > limit : at < limit);
    if (over && Math.abs(to - limit) < 1.6) at = limit;
    const share = touching.length > 0 && (right ? at <= limit : at >= limit);
    return cards.map(c => {
        if (c === me) return Object.assign({}, c, right ? { w: at - me.x } : { x: at, w: end - at });
        if (!share || !touching.includes(c)) return c;
        return Object.assign({}, c, right ? { x: at, w: c.x + c.w - at } : { w: at - c.x });
    });
}
