// MATH-HUB // GRAFO DELLE DIPENDENZE (ex MAPH)
// Nodi: enunciati con \label. Archi: \ref dall'enunciato (o dalla sua dimostrazione) verso un altro enunciato.
// Luminosita' del nodo proporzionale al grado, come in MAPH. Scelto un nodo, restano accesi lui e il suo vicinato;
// il pannello elenca cosa usa e da cosa e' usato, e lo apre nella dispensa o come scheda della modalita' studio.
import { texToHtml, renderMath } from './texlite.js';

// 3d-force-graph 1.73.4 (contiene three.js) copiato in vendor/: funziona offline
const LIB_URL = new URL('./vendor/3d-force-graph/3d-force-graph.min.js', import.meta.url).href;

let libPromise = null;
let graph = null;
let currentKey = null;
let selected = null;       // nodo scelto
let near = new Set();      // id del vicinato del nodo scelto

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
        id: e.label, name: e.title || e.label.replace(/_/g, ' '), type: e.type, entry: e,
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
    if (n.degree === 0) return '#262626';
    if (n.maxDeg <= 1) return '#ffffff';
    const L = 30 + ((n.degree - 1) / (n.maxDeg - 1)) * 70;
    return `hsl(0, 0%, ${L}%)`;
}

const linkOn = (l) => !selected || linkEnd(l.source) === selected.id || linkEnd(l.target) === selected.id;

function refresh() {
    graph?.nodeColor(graph.nodeColor()).linkColor(graph.linkColor()).linkWidth(graph.linkWidth());
}

const label = (e) => `${e.type}${e.number ? ' ' + e.number : ''}`;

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
    status.textContent = `${data.nodes.length} nodi · ${data.links.length} archi${data.links.length ? '' : ' (aggiungi \\ref tra enunciati per vedere le dipendenze)'}`;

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
                .nodeRelSize(3)
                .nodeColor(nodeColor)
                .linkColor(l => (linkOn(l) ? '#ffffff' : '#2a2a2a'))
                .linkOpacity(0.6)
                .linkWidth(l => (selected && linkOn(l) ? 1.4 : 0.6))
                .linkDirectionalArrowLength(3.5)
                .linkDirectionalArrowRelPos(1)
                .onBackgroundClick(unfocus);
        } catch (err) { status.textContent = `grafo 3d non disponibile su questo dispositivo (${err.message})`; return; }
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
    }
    if (focusLabel && selected?.id !== focusLabel) {
        const n = byId().get(focusLabel);
        if (n) { graph.controls().autoRotate = false; setTimeout(() => focus(n), 900); }
    }
}

// Fuori dalla pagina del grafo il rendering WebGL si ferma (risparmia CPU e batteria)
export function pauseGraph() { graph?.pauseAnimation(); }
