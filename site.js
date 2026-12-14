// MATH-HUB // VETRINA, italiana (/) e inglese (/en/). Stesso disegno di quella di Cortex.
import { stmtName } from './app/texlite.js';

const en = document.documentElement.lang === 'en';
const base = new URL('./', import.meta.url).href;
const $ = (sel) => document.querySelector(sel);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const json = (path) => fetch(base + path).then(r => (r.ok ? r.json() : Promise.reject(r.status)));

// --- la barra: trova davvero, nello stesso catalogo dell'app; Invio apre la dispensa li' --------
const WORDS = en ? { empty: 'Try the name of a theorem', search: (q) => `Search “${q}” in every page`, page: 'page' }
    : { empty: 'Prova con il nome di un teorema', search: (q) => `Cerca «${q}» in tutte le pagine`, page: 'pagina' };
const EXAMPLES = ['rolle', 'analisi 120', 'gruppo quoziente', 'cauchy'];
const NAMES = { analisi: 'Analysis', 'calcolo-scientifico': 'Scientific Computing', fisica: 'Physics 1', geometria: 'Geometry', 'meccanica-razionale': 'Classical Mechanics' };
const line = $('#line'), answer = $('#answer'), [what, where] = answer.children;
let pdfs = [], entries = [], href = 'app/#/dispense/analisi/107?ref=thm.4.25';

const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const title = (slug) => (en && NAMES[slug]) || pdfs.find(p => p.slug === slug)?.title || slug;
function find(text) {
    const q = norm(text.trim());
    if (!q) return null;
    // "analisi 120": quella pagina
    const m = q.match(/^(.+?)\s+(\d+)$/);
    const pdf = m && pdfs.find(p => norm(p.title).startsWith(m[1]) || norm(title(p.slug)).startsWith(m[1]));
    if (pdf) { const n = Math.max(1, Math.min(pdf.pages, +m[2])); return [title(pdf.slug), `${WORDS.page} ${n}`, `app/#/dispense/${pdf.slug}/${n}`]; }
    const words = q.split(/\s+/);
    let best = null, top = 0;
    for (const e of entries) {
        if (!words.every(w => e.find.includes(w))) continue;
        const s = (e.find.startsWith(q) ? 4 : 0) + (e.title ? 2 : 0) + (e.type === 'Teorema' ? 1 : 0) + (e.page ? 1 : 0) - e.find.length / 200;
        if (!best || s > top) { best = e; top = s; }
    }
    if (best) return [`${best.type}${best.number ? ` ${best.number}` : ''}, ${best.name}`, `${title(best.course)}${best.page ? `, p. ${best.page}` : ''}`,
        best.page ? `app/#/dispense/${best.course}/${best.page}${best.env && best.number ? `?ref=${encodeURIComponent(`${best.env}.${best.number}`)}` : ''}` : `app/#/enunciati?${new URLSearchParams({ q: text.trim() })}`];
    return [WORDS.search(text.trim()), '', `app/#/cerca?${new URLSearchParams({ q: text.trim() })}`];
}
function show() {
    const r = find(line.value);
    what.textContent = r ? r[0] : WORDS.empty;
    where.textContent = r ? r[1] : '';
    href = r ? r[2] : '';
}
const go = () => { if (href) location.href = base + href; else line.focus(); };
$('#bar').addEventListener('submit', (e) => { e.preventDefault(); if (entries.length) show(); go(); });
answer.addEventListener('click', go);

// si scrive da sola finche' non la tocchi
let timer = 0, at = 0, n = 0;
const stop = () => { clearTimeout(timer); timer = -1; };
function type() {
    const s = EXAMPLES[at];
    line.value = s.slice(0, ++n);
    if (n < s.length) { timer = setTimeout(type, 70); return; }
    show();
    timer = setTimeout(() => { at = (at + 1) % EXAMPLES.length; n = 0; type(); }, 3000);
}
for (const text of EXAMPLES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.addEventListener('click', () => { stop(); line.value = text; show(); });
    $('#examples').append(b);
}
line.addEventListener('focus', () => { if (timer !== -1) { stop(); line.value = EXAMPLES[at]; if (entries.length) show(); line.select(); } });
line.addEventListener('input', () => { stop(); show(); });

// i numeri scritti nella pagina valgono finche' non arrivano i file che usa anche l'app
Promise.all([json('library/manifest.json'), json('data/catalog.json')]).then(([man, cat]) => {
    pdfs = man.pdfs;
    entries = cat.entries.map(e => { const name = stmtName(e); return { ...e, name, find: norm(name) }; });
    for (const p of pdfs) {
        const card = $(`.courses a[href$="/${p.slug}"]`), k = entries.filter(e => e.course === p.slug).length;
        if (!card) continue;
        card.querySelector('strong').textContent = p.pages;
        const st = card.querySelector('.st');
        if (st && k) st.textContent = `${k} ${en ? 'statements' : 'enunciati'}`;
    }
    const totals = { pages: pdfs.reduce((s, p) => s + (p.pages || 0), 0), entries: entries.length };
    document.querySelectorAll('[data-n]').forEach(x => { x.textContent = totals[x.dataset.n]; });
    if (timer === -1) show();
    else if (!still) timer = setTimeout(() => { at = 1; n = 0; type(); }, 2600);
}).catch(() => {});

// --- il filmato: parte da solo quando lo vedi; con "riduci movimento" resta fermo ---------------
const film = $('.film'), video = $('.film video');
let held = still;
const sync = () => {
    film.classList.toggle('paused', video.paused);
    $('.film-toggle').setAttribute('aria-label', video.paused ? (en ? 'Play the video' : 'Avvia il filmato') : (en ? 'Pause the video' : 'Ferma il filmato'));
};
video.addEventListener('play', sync);
video.addEventListener('pause', sync);
$('.film-toggle').addEventListener('click', () => { held = !video.paused; if (held) video.pause(); else video.play(); });
new IntersectionObserver(([e]) => { if (!e.isIntersecting) video.pause(); else if (!held) video.play().catch(() => {}); }, { threshold: 0.25 }).observe(video);
sync();

// --- l'aspetto: un pulsante, una schermata ------------------------------------------------------
const picks = [...document.querySelectorAll('[data-look]')];
picks.forEach(b => b.addEventListener('click', () => picks.forEach(x => {
    const on = x === b;
    x.setAttribute('aria-pressed', String(on));
    document.getElementById(x.dataset.look).hidden = !on;
})));

// --- dietro al titolo: il campo di Van der Pol, quello dell'app quando leggi Analisi -------------
const c = $('.field'), g = c.getContext('2d');
let dots = [], W = 0, H = 0, raf = 0;
const place = (p) => { p.x = Math.random() * W; p.y = Math.random() * H; p.life = 80 + Math.random() * 200; return p; };
function step() {
    g.fillStyle = 'rgba(0,0,0,.045)';
    g.fillRect(0, 0, W, H);
    g.lineWidth = 1;
    for (const p of dots) {
        const u = (p.x / W - 0.8) * 3.2, v = (p.y / H - 0.5) * 3;
        const a = -v, b = u - u * u * u * 0.28 + 0.15 * v, k = Math.hypot(a, b) + 0.25;
        const x = p.x + a / k * 1.2, y = p.y + b / k * 1.2;
        g.strokeStyle = `rgba(242,242,240,${Math.max(0.02, Math.min(0.5, (p.x / W - 0.4) * 0.9))})`;
        g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x, y); g.stroke();
        p.x = x; p.y = y;
        if (--p.life < 0 || x < 0 || x > W || y < 0 || y > H) place(p);
    }
}
const loop = () => { step(); raf = requestAnimationFrame(loop); };
new ResizeObserver(() => {
    const r = c.getBoundingClientRect();
    if (Math.round(r.width) === W && Math.abs(r.height - H) < 120) return;   // la barra dell'indirizzo del telefono va e viene
    W = c.width = Math.round(r.width); H = c.height = Math.round(r.height);
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    dots = Array.from({ length: Math.min(1100, Math.round(W * 0.8)) }, () => place({}));
    if (still) for (let i = 0; i < 160; i++) step();
}).observe(c);
if (!still) new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); if (e.isIntersecting) loop(); }).observe(c);
