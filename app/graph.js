// MATH-HUB // GRAFO DELLE DIPENDENZE (ex MAPH)
// Nodi: enunciati con \label. Archi: \ref dall'enunciato (o dalla sua dimostrazione) verso un altro enunciato.
// Luminosita' del nodo proporzionale al grado, come in MAPH. Scelto un nodo, restano accesi lui e il suo vicinato;
// il pannello elenca cosa usa e da cosa e' usato, e lo apre nella dispensa o come scheda della modalita' studio.
import { texToHtml, renderMath, stmtName } from './texlite.js';

// 3d-force-graph 1.73.4 (contiene three.js) copiato in vendor/: funziona offline
const LIB_URL = new URL('./vendor/3d-force-graph/3d-force-graph.min.js', import.meta.url).href;

let libPromise = null;
let graph = null;
let currentKey = null;
let selected = null;       // nodo scelto
let near = new Set();      // id del vicinato del nodo scelto
let showAll = false;       // anche gli enunciati che non citano e non sono citati

function loadLib() {
    if (window.ForceGraph3D) return Promise.resolve();
    libPromise ??= new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = LIB_URL;
        s.onload = resolve;
        s.onerror = () => { libPromise = null; reject(new Error('3d-force-graph non caricato')); };
        document.head.appendChild(s);
    });
    return libPromise;
}

const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v);
    }
    n.append(...children.filter(c => c !== null && c !== undefined));
    return n;
};

function buildData(entries, course) {
    const nodesSrc = entries.filter(e => e.label && (!course || e.course === course));
    const ids = new Set(nodesSrc.map(e => e.label));
    const links = [];
    for (const e of nodesSrc) {
        for (const r of e.refs || []) if (ids.has(r)) links.push({ source: r, target: e.label });
    }
    const degree = Object.fromEntries(nodesSrc.map(e => [e.label, 0]));
    const uses = Object.fromEntries(nodesSrc.map(e => [e.label, []]));
    const usedBy = Object.fromEntries(nodesSrc.map(e => [e.label, []]));
    for (const l of links) { degree[l.source]++; degree[l.target]++; uses[l.target].push(l.source); usedBy[l.source].push(l.target); }
    const maxDeg = Math.max(1, ...Object.values(degree));
    const nodes = nodesSrc.map(e => ({
        id: e.label, name: stmtName(e), type: e.type, entry: e,
        degree: degree[e.label], maxDeg, uses: uses[e.label], usedBy: usedBy[e.label],
    }));
    return { nodes, links };
}

const linkEnd = (x) => (typeof x === 'object' ? x.id : x);

function nodeColor(n) {
    if (selected) {
        if (n === selected) return '#ffffff';
        if (near.has(n.id)) return '#bdbdbd';
        return '#1c1c1c';
    }
    if (n.degree === 0) return '#3a3a3a';
    if (n.maxDeg <= 1) return '#ffffff';
    const L = 62 + Math.sqrt((n.degree - 1) / (n.maxDeg - 1)) * 38;
    return `hsl(0, 0%, ${L}%)`;
}

const visible = (n) => showAll || n.degree > 0 || n === selected;
const linkOn = (l) => !selected || linkEnd(l.source) === selected.id || linkEnd(l.target) === selected.id;

function refresh() {
    graph?.nodeVisibility(graph.nodeVisibility()).nodeColor(graph.nodeColor()).linkColor(graph.linkColor()).linkWidth(graph.linkWidth());
}

const label = (e) => `${e.type}${e.number ? ' ' + e.number : ''}`;

// centro = mediana dei nodi piu' collegati; distanza = quanto basta per vederne l'85%
function frameCluster() {
    const ns = graph.graphData().nodes.filter(n => n.degree > 1 && Number.isFinite(n.x));
    if (ns.length < 3) return;
    const at = (arr, q) => arr.sort((a, b) => a - b)[Math.floor(arr.length * q)];
    const c = { x: at(ns.map(n => n.x), 0.5), y: at(ns.map(n => n.y), 0.5), z: at(ns.map(n => n.z), 0.5) };
    const r = at(ns.map(n => Math.hypot(n.x - c.x, n.y - c.y, n.z - c.z)), 0.85);
    graph.cameraPosition({ x: c.x, y: c.y, z: c.z + r * 1.9 }, c, 900);
}

export async function renderGraph(library, course, focusLabel) {
    const box = document.getElementById('graph-canvas');
    const panel = document.getElementById('graph-panel');
    const status = document.getElementById('graph-status');
    const select = document.getElementById('graph-course');

    if (!select.dataset.ready && library.catalog) {
        select.dataset.ready = '1';
        for (const c of library.courses()) select.append(el('option', { value: c.slug, text: c.title }));
        select.addEventListener('change', () => { location.hash = select.value ? `#/grafo?corso=${select.value}` : '#/grafo'; });
    }
    select.value = course || '';

    if (!library.catalog) { status.replaceChildren(library.missing()); return; }
    const data = buildData(library.entries(), course);
    const linked = data.nodes.filter(n => n.degree > 0).length;
    status.textContent = data.links.length
        ? `${linked} enunciati collegati da ${data.links.length} citazioni`
        : 'nessuna citazione tra gli enunciati di questo corso';
    const all = document.getElementById('graph-all');
    all.closest('label').classList.toggle('hidden', linked === data.nodes.length);
    document.getElementById('graph-all-n').textContent = data.nodes.length - linked;
    all.onchange = () => { showAll = all.checked; refresh(); };
    if (!data.links.length) { showAll = all.checked = true; }

    try { await loadLib(); } catch (err) { status.textContent = err.message; return; }

    const byId = () => new Map(graph.graphData().nodes.map(n => [n.id, n]));

    const focus = (n, fly = true) => {
        selected = n;
        near = new Set([...n.uses, ...n.usedBy]);
        refresh();
        showNode(n);
        if (fly) {
            const r = 1 + 120 / Math.hypot(n.x || 1, n.y || 1, n.z || 1);
            graph.cameraPosition({ x: (n.x || 1) * r, y: (n.y || 1) * r, z: (n.z || 1) * r }, n, 1200);
        }
        const target = `#/grafo?${new URLSearchParams({ ...(course ? { corso: course } : {}), nodo: n.id })}`;
        if (location.hash !== target) history.replaceState(null, '', target);
    };

    const unfocus = () => {
        selected = null; near = new Set();
        panel.classList.add('hidden');
        refresh();
    };

    const showNode = (n) => {
        const e = n.entry;
        const nodes = byId();
        const item = (id) => {
            const m = nodes.get(id);
            return m ? el('li', {}, el('a', { href: '#', text: `${label(m.entry)} · ${m.name}`, onclick: (ev) => { ev.preventDefault(); focus(m); } })) : null;
        };
        const list = (title, ids) => ids.length ? el('div', { class: 'graph-near' }, el('div', { class: 'dim small', text: `${title} (${ids.length})` }), el('ul', {}, ...ids.map(item))) : null;
        const body = el('div', { class: 'stmt-body' });
        body.innerHTML = texToHtml(e.body || '');
        const links = el('div', { class: 'stmt-links' });
        if (library.hasPdf(e.course)) {
            if (e.env && e.number) links.append(el('a', { href: `#/dispense/${e.course}?ref=${encodeURIComponent(`${e.env}.${e.number}`)}`, title: 'Apri la dispensa con questo enunciato fissato nella colonna dei riferimenti', text: '[ tieni a lato ]' }));
            links.append(el('a', { href: `#/dispense/${e.course}${e.page ? '/' + e.page : ''}`, text: `[ apri nel pdf${e.page ? ' p.' + e.page : ''} ]` }));
        }
        links.append(el('a', { href: '#', text: '[ × ]', onclick: (ev) => { ev.preventDefault(); unfocus(); } }));
        panel.replaceChildren(
            el('div', { class: 'stmt-type', text: `${label(e).toUpperCase()} · ${library.courseTitle(e.course)}` }),
            el('div', { class: 'stmt-title', text: n.name }),
            body,
            list('usa', n.uses),
            list('usato da', n.usedBy),
            links);
        panel.classList.remove('hidden');
        renderMath(body);
    };

    const key = course || '*';
    if (!graph) {
        try {
            graph = window.ForceGraph3D()(box)
                .backgroundColor('#000000')
                .showNavInfo(false)
                .nodeLabel(n => `${label(n.entry)} · ${n.name}`)
                .nodeRelSize(4)
                .nodeOpacity(1)
                .nodeVisibility(visible)
                .nodeColor(nodeColor)
                .linkColor(l => (linkOn(l) ? '#ffffff' : '#2a2a2a'))
                .linkOpacity(0.75)
                .linkWidth(l => (selected && linkOn(l) ? 1.8 : 0.9))
                .linkDirectionalArrowLength(3.5)
                .linkDirectionalArrowRelPos(1)
                .onBackgroundClick(unfocus);
        } catch (err) { status.textContent = `grafo 3d non disponibile su questo dispositivo (${err.message})`; return; }
        graph.lights().forEach(l => { l.intensity *= 2.2; }); // i grigi dei nodi uscivano quasi neri
        const resize = () => graph.width(box.clientWidth).height(box.clientHeight);
        new ResizeObserver(resize).observe(box);
        resize();
        graph.controls().autoRotate = true;
        graph.controls().autoRotateSpeed = 0.4;
    }
    graph.resumeAnimation();
    graph.onNodeClick(n => { graph.controls().autoRotate = false; focus(n); });
    if (currentKey !== key) {
        currentKey = key;
        selected = null; near = new Set();
        panel.classList.add('hidden');
        graph.graphData(data);
        // inquadra il gruppo piu' fitto: le coppie sparse intorno porterebbero la camera troppo lontano
        if (data.links.length) setTimeout(() => { if (currentKey === key && !selected) frameCluster(); }, 2600);
    }
    if (focusLabel && selected?.id !== focusLabel) {
        const n = byId().get(focusLabel);
        if (n) { graph.controls().autoRotate = false; setTimeout(() => focus(n), 900); }
    }
}

// Fuori dalla pagina del grafo il rendering WebGL si ferma (risparmia CPU e batteria)
export function pauseGraph() { graph?.pauseAnimation(); }
