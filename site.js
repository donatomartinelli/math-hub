// MATH-HUB // VETRINA, italiana (/) e inglese (/en/)
import { FlowField, FIELDS } from './app/field.js';

const en = document.documentElement.lang === 'en';
const base = new URL('./', import.meta.url).href;
const $ = (sel) => document.querySelector(sel);

// --- sfondo: gli stessi campi dell'app; un clic sull'equazione passa al successivo -----------
const ORDER = ['van-der-pol', 'pendolo', 'spirale', 'newton', 'dipolo', 'kepler'];
const ff = new FlowField($('.hero-field'), { mouse: document, density: 1 / 1500, maxParticles: 900, unit: 0.2, alpha: 0.8, fade: 0.05, vortex: 1.6 });
let at = 0;
const showField = () => {
    ff.set(ORDER[at]);
    if (ff.reduced) ff.drawStatic();
    $('.field-eq').textContent = `$ field --${ORDER[at]}\n${FIELDS[ORDER[at]].eq.replace(/\s{3}/, '\n')}`;
};
showField();
ff.start();
$('.field-eq').addEventListener('click', () => { at = (at + 1) % ORDER.length; showField(); });

// --- filmato: parte da solo, si ferma col pulsante; con "riduci movimento" resta fermo -------
const film = $('.film'), video = $('.film video');
const sync = () => {
    film.classList.toggle('paused', video.paused);
    $('.film-toggle').setAttribute('aria-label', video.paused ? (en ? 'Play the video' : 'Avvia il filmato') : (en ? 'Pause the video' : 'Ferma il filmato'));
};
video.addEventListener('play', sync);
video.addEventListener('pause', sync);
$('.film-toggle').addEventListener('click', () => (video.paused ? video.play() : video.pause()));
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});
sync();

// --- prova la ricerca -------------------------------------------------------------------------
$('.try').addEventListener('submit', (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim();
    location.href = `${base}app/#/cerca${q ? '?' + new URLSearchParams({ q }) : ''}`;
});

// --- numeri: quelli scritti nella pagina valgono finche' non arrivano i file che usa anche l'app ---
const NAMES = { analisi: 'Analysis', 'calcolo-scientifico': 'Scientific Computing', fisica: 'Physics 1', geometria: 'Geometry', 'meccanica-razionale': 'Classical Mechanics' };
const json = (path) => fetch(base + path).then(r => (r.ok ? r.json() : Promise.reject(r.status)));
Promise.all([json('library/manifest.json'), json('data/catalog.json')]).then(([man, cat]) => {
    const cell = (text) => { const td = document.createElement('td'); td.textContent = text; return td; };
    const rows = man.pdfs.map(p => {
        const a = document.createElement('a');
        a.href = `${base}app/#/dispense/${p.slug}`;
        a.textContent = (en && NAMES[p.slug]) || p.title;
        const name = document.createElement('td');
        name.append(a);
        const tr = document.createElement('tr');
        tr.append(name, cell(p.pages), cell(cat.entries.filter(e => e.course === p.slug).length || '-'));
        return tr;
    });
    $('.courses tbody').replaceChildren(...rows);
    const totals = { pages: man.pdfs.reduce((n, p) => n + (p.pages || 0), 0), entries: cat.entries.length };
    document.querySelectorAll('[data-n]').forEach(el => { el.textContent = totals[el.dataset.n]; });
}).catch(() => {});
