// MATH-HUB // MAIN APPLICATION CONTROLLER (router a hash + moduli)
import { Library } from './library.js';
import { setBackdrop } from './backdrop.js';
import { renderGraph, pauseGraph } from './graph.js';
import { offline, install, registerServiceWorker, syncPdfs } from './offline.js';

const library = new Library();

window.addEventListener('DOMContentLoaded', async () => {
    startClock();
    registerServiceWorker();
    setupStatus();
    const libraryReady = library.load(); // manifest PDF + catalogo
    window.addEventListener('hashchange', route);
    route();
    await libraryReady; // la pagina funziona anche senza
    route();
    syncPdfs(library); // tutte le dispense in cache, per lo studio offline
    addEventListener('online', () => syncPdfs(library));
});

function startClock() {
    const el = document.getElementById('clock');
    const tick = () => { el.textContent = new Date().toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }); };
    tick();
    setInterval(tick, 15000);
}

// --- barra in alto: stato offline e installazione ----------------------------------
function setupStatus() {
    const net = document.getElementById('net-status');
    const btn = document.getElementById('btn-install');
    offline.onChange(s => {
        if (!s.supported) { net.textContent = ''; return; }
        const pdf = s.total ? `${s.saved}/${s.total}` : '';
        net.textContent = !s.online ? `OFFLINE ${pdf}` : s.busy ? `SCARICO ${pdf}` : s.total && s.saved === s.total ? 'OFFLINE ✓' : '';
        net.title = s.total ? `${s.saved} dispense su ${s.total} disponibili senza rete` : '';
        // forma corta per il telefono (vedi style.css)
        net.dataset.short = !s.online ? `⌁ ${pdf}` : s.busy ? `↓ ${pdf}` : s.total && s.saved === s.total ? '✓' : '';
        if (s.updated.length) { toast(`dispense aggiornate: ${s.updated.join(', ').toLowerCase()}`); s.updated = []; }
        if (s.updateReady && !updateShown) {
            updateShown = true;
            toast('nuova versione di math-hub', { action: '[ ricarica ]', onAction: () => location.reload(), sticky: true });
        }
    });
    const refresh = () => btn.classList.toggle('hidden', !install.available || install.standalone);
    install.onChange = refresh;
    refresh();
    btn.addEventListener('click', () => install.prompt());
}

let updateShown = false;

// avviso in basso a destra; con action ha un pulsante, con sticky resta finche' non lo chiudi
function toast(text, { action, onAction, sticky = false } = {}) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.append(`// ${text} `);
    const btn = (label, fn) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'pdf-btn'; b.textContent = label;
        b.addEventListener('click', fn);
        return b;
    };
    if (action) t.append(btn(action, () => { t.remove(); onAction?.(); }));
    if (sticky) t.append(btn('[ × ]', () => t.remove()));
    document.body.append(t);
    if (!sticky) setTimeout(() => t.remove(), 6000);
}

// --- ROUTER ----------------------------------------------------------------------
// #/                       home
// #/dispense[/slug[/pag]]  elenco PDF o visualizzatore
// #/dispense/slug?ref=thm.1.4  dispensa con quell'enunciato fissato nella colonna dei riferimenti
// #/cerca[?q=..&corso=..]   ricerca nel testo di tutte le dispense (risultato -> #/dispense/slug/pag?cerca=..)
// #/enunciati[?q=..]       indice di definizioni e teoremi
// #/grafo[?corso=..&nodo=..]  grafo 3D delle dipendenze
// #/note[?q=..]            evidenziazioni e note di tutte le dispense (esporta / importa)
// #/docs
const ROUTES = ['home', 'dispense', 'cerca', 'enunciati', 'grafo', 'note', 'docs'];

function parseHash() {
    const raw = location.hash.replace(/^#\/?/, '');
    const [path, query = ''] = raw.split('?');
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    const name = ROUTES.includes(parts[0]) ? parts[0] : 'home';
    return { name, args: parts.slice(1), query: new URLSearchParams(query) };
}

function route() {
    const { name, args, query } = parseHash();
    document.querySelectorAll('[data-route]').forEach(sec => sec.classList.toggle('hidden', sec.dataset.route !== name));
    document.querySelectorAll('.nav-link').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
    document.getElementById('prompt-path').textContent = name === 'home' ? '~' : `~/${[name, ...args].join('/')}`;
    document.title = name === 'home' ? 'math-hub' : `${name} · math-hub`;
    document.body.classList.toggle('reading', name === 'dispense' && !!args[0]);

    if (name === 'home') library.renderHome();
    if (name === 'dispense') library.renderDispense(args[0], args[1], query);
    if (name === 'enunciati') library.renderEnunciati(query);
    if (name === 'cerca') library.renderCerca(query);
    if (name === 'note') library.renderNote(query);
    if (name === 'grafo') renderGraph(library, query.get('corso'), query.get('nodo'));
    else pauseGraph();
    // lo sfondo e' decorativo: un suo errore non deve mai fermare il resto
    try { setBackdrop(name, args, query); } catch (err) { console.warn('sfondo', err); }
    window.scrollTo(0, 0);
}
