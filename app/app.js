// MATH-HUB // MAIN APPLICATION CONTROLLER (router a hash + moduli)
import { prefs } from './prefs.js';
import { Library } from './library.js';
import { renderHome } from './home.js';
import { start as arrange, stop as stopArranging, toggle as toggleArranging } from './arrange.js';
import { setDock, ORDER, SECTIONS } from './dock.js';
import { setupPalette, paletteOpen } from './palette.js';
import { setupSettings, openSettings, settingsOpen } from './settings.js';
import { setBackdrop } from './backdrop.js';
import { refreshGlass } from './glass.js';
import { renderGraph, pauseGraph } from './graph.js';
import { offline, install, registerServiceWorker, syncPdfs } from './offline.js';
import { desktop, updateContent, newerProgram } from './desktop.js';
import { el, toast, reduced } from './ui.js';
import { fillIcons, icon } from './icons.js';

const library = new Library();
const workspace = document.querySelector('.workspace');

window.addEventListener('DOMContentLoaded', async () => {
    fillIcons();
    startClock();
    registerServiceWorker();
    setupSettings(library);
    setupPalette(library);
    setupStatus();
    document.getElementById('btn-settings').addEventListener('click', () => openSettings());
    document.getElementById('btn-arrange').addEventListener('click', toggleArranging);
    document.addEventListener('keydown', onKey);
    const libraryReady = library.load(); // manifest PDF + catalogo
    window.addEventListener('hashchange', () => route());
    route();
    refreshGlass();
    await libraryReady; // la pagina funziona anche senza
    route();
    // sito: tutte le dispense in cache, per lo studio offline; programma: cerca dispense e versioni nuove
    const sync = desktop ? syncDesktop : () => syncPdfs(library);
    sync();
    addEventListener('online', sync);
});

function startClock() {
    const clock = document.getElementById('clock');
    const tick = () => { clock.textContent = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); };
    tick();
    setInterval(tick, 15000);
}

// E = disponi la home; gli altri tasti stanno in dock.js, palette.js, settings.js e nel lettore
function onKey(e) {
    if (e.key.toLowerCase() !== 'e' || e.ctrlKey || e.altKey || e.metaKey || paletteOpen() || settingsOpen()) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || current !== 'home') return;
    e.preventDefault();
    arrange();
}

// --- la nuvola in alto: dispense salvate, oppure senza rete ---------------------------
const net = document.getElementById('btn-net');
function showNet(state, name, text) {
    net.hidden = !state;
    net.dataset.state = state;
    net.replaceChildren(icon(name));
    net.title = text;
    net.setAttribute('aria-label', text);
}
let updateShown = false;
function setupStatus() {
    net.addEventListener('click', () => openSettings('dati'));
    offline.onChange(s => {
        if (!s.supported) { showNet(''); return; }
        const pdf = s.total ? `${s.saved} dispense su ${s.total} salvate` : '';
        if (!s.online) showNet('off', 'offline', `Senza rete${pdf ? `: ${pdf}` : ''}`);
        else if (s.busy) showNet('busy', 'sync', `Salvo le dispense: ${s.saved} su ${s.total}`);
        else if (s.total && s.saved === s.total) showNet('ok', 'cloudok', 'Pronta senza rete');
        else showNet('');
        if (s.updated.length) { toast(`Dispense aggiornate: ${s.updated.join(', ')}`); s.updated = []; }
        if (s.updateReady && !updateShown) {
            updateShown = true;
            toast('C’è una versione nuova di math-hub', { action: 'Ricarica', onAction: () => location.reload(), sticky: true });
        }
    });
}

// --- programma per Windows ----------------------------------------------------------
let programShown = false;
async function syncDesktop() {
    try {
        const titles = await updateContent(library, (n, tot) => showNet('busy', 'sync', `Scarico le dispense nuove: ${n} su ${tot}`));
        if (titles.length) toast(`Dispense aggiornate: ${titles.join(', ')}`, { action: 'Ricarica', onAction: () => location.reload(), sticky: true });
        const rel = programShown ? null : await newerProgram();
        if (rel) {
            programShown = true;
            toast(`math-hub ${rel.version} è disponibile`, { action: 'Scarica', onAction: () => window.open(rel.url, '_blank'), sticky: true });
        }
    } catch (err) { console.warn('aggiornamento', err); } // senza rete si studia lo stesso
    showNet('');
}

// --- ROUTER ----------------------------------------------------------------------
// #/                       home
// #/dispense[/slug[/pag]]  elenco PDF o visualizzatore
// #/dispense/slug?ref=thm.1.4  dispensa con quell'enunciato fissato nella colonna dei riferimenti
// #/cerca[?q=..&corso=..]   ricerca nel testo di tutte le dispense (risultato -> #/dispense/slug/pag?cerca=..)
// #/enunciati[?q=..]       indice di definizioni e teoremi
// #/grafo[?corso=..&nodo=..]  grafo 3D delle dipendenze
// #/note[?q=..]            evidenziazioni e note di tutte le dispense (esporta / importa)
// #/docs                   guida
const ROUTES = ORDER;

function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = raw.split('?');
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    const name = ROUTES.includes(parts[0]) ? parts[0] : 'home';
    return { name, args: parts.slice(1), query: new URLSearchParams(query) };
}

// le materie su una riga di schede, dove filtrano quello che vedi
const WITH_TABS = ['cerca', 'enunciati', 'grafo', 'note'];
function renderTabs(name, query) {
    const nav = document.getElementById('section-tabs');
    const courses = library.courses();
    nav.hidden = !WITH_TABS.includes(name) || !courses.length;
    if (nav.hidden) return;
    const now = query.get('corso') || '';
    const tab = (slug, title) => {
        const qs = new URLSearchParams(query);
        for (const k of ['p', 'nodo']) qs.delete(k);
        if (slug) qs.set('corso', slug); else qs.delete('corso');
        return el('a', { class: `section-tab${slug === now ? ' active' : ''}`, 'aria-current': slug === now ? 'page' : null, href: `#/${name}${qs.toString() ? `?${qs}` : ''}`, style: slug ? `--c:${library.color(slug)}` : null },
            slug ? el('i', { class: 'mark' }) : null, title);
    };
    const old = nav.querySelector('.tabs-list')?.scrollLeft || 0;
    const list = el('div', { class: 'tabs-list' }, tab('', 'Tutte'), ...courses.map(c => tab(c.slug, c.title)));
    nav.replaceChildren(list);
    // sul telefono non ci stanno tutte: quella scelta resta in vista
    list.scrollLeft = old;
    const on = list.querySelector('.active');
    if (on && (on.offsetLeft - list.offsetLeft < list.scrollLeft || on.offsetLeft + on.offsetWidth - list.offsetLeft > list.scrollLeft + list.clientWidth)) list.scrollLeft = on.offsetLeft - list.offsetLeft - (list.clientWidth - on.offsetWidth) / 2;
}

// una pagina entra dal lato in cui sta: da destra se vai a destra, da sinistra se torni
let current = null, enterT = 0;
function enterPage(from, to) {
    if (!from || from === to || reduced()) return;
    workspace.classList.remove('cx-enter');
    void workspace.offsetWidth;
    workspace.style.setProperty('--from', ORDER.indexOf(to) < ORDER.indexOf(from) ? '-36px' : '36px');
    workspace.classList.add('cx-enter');
    clearTimeout(enterT);
    enterT = setTimeout(() => workspace.classList.remove('cx-enter'), 420);
}

function route() {
    const { name, args, query } = parseHash();
    const reading = name === 'dispense' && !!args[0];
    const same = current === name;
    if (name !== 'home') stopArranging();
    document.querySelectorAll('[data-route]').forEach(sec => sec.classList.toggle('hidden', sec.dataset.route !== name));
    document.title = name === 'home' ? 'math-hub' : `${SECTIONS[name]} · math-hub`;
    document.body.classList.toggle('reading', reading);
    document.getElementById('btn-arrange').hidden = name !== 'home';
    renderTabs(name, query);
    setDock(name);

    if (name === 'home') renderHome(library);
    if (name === 'dispense') library.renderDispense(args[0], args[1], query);
    if (name === 'enunciati') library.renderEnunciati(query);
    if (name === 'cerca') library.renderCerca(query);
    if (name === 'note') library.renderNote(query);
    if (name === 'grafo') renderGraph(library, query.get('corso'), query.get('nodo'));
    else pauseGraph();
    // lo sfondo e' decorativo: un suo errore non deve mai fermare il resto
    try { setBackdrop(name, args, query); } catch (err) { console.warn('sfondo', err); }
    if (!same) enterPage(current, name);
    current = name;
    workspace.scrollTo(0, 0);
}
prefs.onChange((k) => { if (k === 'phone' && current === 'home') renderHome(library); });
