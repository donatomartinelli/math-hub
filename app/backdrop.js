// MATH-HUB // SFONDO: un campo vettoriale, o una funzione sul reticolo degli interi, dietro a tutta l'app.
// Da Cortex (js/modules/backdrop.js): qui stanno le impostazioni (Impostazioni -> Sfondo), il canvas e gli eventi;
// quello che si disegna e' in backdrop-engine.js, che gira in un worker cosi' l'app resta veloce.
// In piu' math-hub ha "Segue la materia": ogni dispensa ha il suo campo, e aprendola uno diventa l'altro.
import { prefs } from './prefs.js';
import { desktop } from './desktop.js';

const { min, max } = Math;
const E = () => window.CortexBackdropEngine;
const FIELDS = E().FIELDS, LATTICES = E().LATTICES;
// il programma per Windows non esegue formule scritte a mano (le sue regole di sicurezza vietano di creare codice)
const allowed = (names, own) => names.filter(n => !(desktop && n === own));
const FIELD_NAMES = allowed(Object.keys(FIELDS), 'personalizzato'), LATTICE_NAMES = allowed(Object.keys(LATTICES), 'custom');

// materia -> campo (slug dei PDF di math-tex), scheda -> campo
const BY_COURSE = {
    analisi: 'van-der-pol', algebra: 'lineare', geometria: 'sella',
    fisica: 'pendolo', 'meccanica-razionale': 'kepler', 'calcolo-scientifico': 'newton',
};
const BY_ROUTE = { home: 'pendolo', dispense: 'spirale', cerca: 'onde', enunciati: 'onde', grafo: 'duffing', note: 'vortici', docs: 'vortici' };

const LABELS = {
    pendolo: 'Pendolo', 'van-der-pol': 'Van der Pol', sella: 'Sella', spirale: 'Spirale', lineare: 'Lineare',
    kepler: 'Keplero', newton: 'Newton', vortici: 'Vortici', onde: 'Onde', duffing: 'Duffing', 'lotka-volterra': 'Lotka–Volterra',
    personalizzato: 'Il tuo', mono: 'Un colore', 'velocità': 'Due colori', direzione: 'Arcobaleno',
    vortice: 'Vortice', 'vortice inverso': 'Vortice inverso', attrattore: 'Attira', repulsore: 'Respinge', nessuno: 'Niente',
    esplosione: 'Scoppio', 'inverti verso': 'Inverte il verso',
    field: 'Campo vettoriale', lattice: 'Funzione sul reticolo',
    ripple: 'Increspatura', wave: 'Onda piana', product: 'Portauova', interference: 'Due sorgenti', gaussian: 'Colline', drum: 'Tamburo',
    chirp: 'Fase quadratica', gcd: 'Massimo comun divisore', saddle: 'Sella', custom: 'La tua',
    both: 'Rete e punti', mesh: 'Rete', points: 'Punti', stems: 'Punti su steli',
    up: 'La solleva', down: 'La preme', none: 'Niente',
    around: 'Attorno ai riquadri', through: 'Attraverso i riquadri',
};
const CYCLES = { field: FIELD_NAMES.filter(n => n !== 'personalizzato'), lattice: LATTICE_NAMES.filter(n => n !== 'custom') };

const DEFAULTS = {
    on: true, scene: 'field', auto: true,
    field: 'pendolo', fx: 'sin(y) - 0.1*x', fy: '-sin(x) + 0.4*cos(t)',
    latFn: 'ripple', latF: 'cos(r/2 - t) * sin(m/6)', latN: 46, latHeight: 2.6, latSpeed: 1, latTurn: 1, latTilt: 38, latDraw: 'both', latMouse: 'up',
    particles: 1200, speed: 1, life: 200, fade: 0.06, width: 1, alpha: 0.75, zoom: 0.16,
    themeColor: true, colorMode: 'mono', color: '#ffffff', color2: '#4da3ff', arrows: false,
    mouse: 'vortice', strength: 1.6, radius: 0.25, click: 'nessuno',
    label: true, cycle: 0, morph: 12, fps: 45, show: 0.55, where: 'around',
};
const F = (c) => c.scene === 'field', L = (c) => c.scene === 'lattice';
const own = (c) => F(c) && !c.auto;
// cosa mostra Impostazioni -> Sfondo, in ordine (sec = titolo di un gruppo)
export const SCHEMA = [
    { sec: 'Cosa si muove' },
    { k: 'scene', t: 'select', l: 'Disegna', d: 'Particelle lungo un campo, oppure una superficie z = f(m, n, t) sugli interi m e n.', o: ['field', 'lattice'] },
    { k: 'auto', t: 'check', l: 'Segue la materia', d: 'Ogni dispensa ha il suo campo: Analisi il Van der Pol, Fisica il pendolo…', show: F },
    { k: 'field', t: 'select', l: 'Campo', o: FIELD_NAMES, show: own },
    { k: 'fx', t: 'text', l: "x' =", d: 'Il tuo campo. Puoi usare x, y, t, numeri e sin, cos, exp, sqrt…', show: (c) => own(c) && c.field === 'personalizzato' },
    { k: 'fy', t: 'text', l: "y' =", show: (c) => own(c) && c.field === 'personalizzato' },
    { k: 'latFn', t: 'select', l: 'Funzione', o: LATTICE_NAMES, show: L },
    { k: 'latF', t: 'text', l: 'f(m,n,t) =', d: 'Puoi usare m, n, t, r = |(m,n)|, gcd(m,n), numeri e sin, cos, exp, sqrt…', show: (c) => L(c) && c.latFn === 'custom' },
    { k: 'cycle', t: 'range', l: 'Cambia ogni', d: 'Secondi; 0 = mai.', min: 0, max: 300, step: 5, unit: 's', show: (c) => L(c) || !c.auto },
    { k: 'morph', t: 'range', l: 'Il cambio dura', d: "Uno diventa l'altro piano piano, niente sparisce. Quando lo scegli tu dura al massimo 4 s.", min: 0, max: 40, step: 1, unit: 's' },
    { k: 'label', t: 'check', l: "Mostra l'equazione", d: 'Piccola, nell’angolo in basso a destra. Sul telefono solo per qualche secondo quando cambia.' },
    { sec: 'Superficie', show: L },
    { k: 'latDraw', t: 'select', l: 'Disegnata come', o: ['both', 'mesh', 'points', 'stems'], show: L },
    { k: 'latN', t: 'range', l: 'Punti per lato', min: 16, max: 90, step: 2, show: L },
    { k: 'latHeight', t: 'range', l: 'Altezza', min: 0.4, max: 8, step: 0.2, show: L },
    { k: 'latSpeed', t: 'range', l: 'Velocità', min: 0.1, max: 3, step: 0.05, show: L },
    { k: 'latTurn', t: 'range', l: 'Rotazione', d: '0 = sta ferma.', min: 0, max: 5, step: 0.1, show: L },
    { k: 'latTilt', t: 'range', l: 'Vista da', d: 'Basso: di lato. Alto: da sopra.', min: 14, max: 80, step: 1, unit: '°', show: L },
    { sec: 'Particelle', show: F },
    { k: 'particles', t: 'range', l: 'Quante', min: 100, max: 6000, step: 100, show: F },
    { k: 'speed', t: 'range', l: 'Velocità', min: 0.1, max: 4, step: 0.05, show: F },
    { k: 'life', t: 'range', l: 'Vita', d: 'In fotogrammi.', min: 20, max: 800, step: 10, show: F },
    { k: 'fade', t: 'range', l: 'Scia che svanisce', min: 0.01, max: 0.4, step: 0.005, show: F },
    { k: 'zoom', t: 'range', l: 'Scala', min: 0.04, max: 0.5, step: 0.01, show: F },
    { k: 'arrows', t: 'check', l: 'Griglia di frecce', show: F },
    { sec: 'Linee e colori' },
    { k: 'where', t: 'select', l: 'Dove', d: 'Attorno ai riquadri: niente linee dietro a quello che leggi. Attraverso: il vetro lascia passare tutto.', o: ['around', 'through'] },
    { k: 'show', t: 'range', l: 'Quanto si vede', min: 0.15, max: 1, step: 0.05, pct: true },
    { k: 'width', t: 'range', l: 'Spessore', min: 0.5, max: 4, step: 0.1 },
    { k: 'alpha', t: 'range', l: 'Opacità delle linee', min: 0.1, max: 1, step: 0.05 },
    { k: 'themeColor', t: 'check', l: 'Colore del tema', d: 'Le linee hanno il colore del testo.' },
    { k: 'colorMode', t: 'select', l: 'Colorazione', d: 'Due colori: dal lento al veloce sul campo, dal basso all’alto sul reticolo.', o: ['mono', 'velocità', 'direzione'], show: (c) => !c.themeColor },
    { k: 'color', t: 'color', l: 'Colore', show: (c) => !c.themeColor },
    { k: 'color2', t: 'color', l: 'Secondo colore', show: (c) => !c.themeColor && c.colorMode === 'velocità' },
    { sec: 'Cursore' },
    { k: 'mouse', t: 'select', l: 'Effetto del cursore', o: ['vortice', 'vortice inverso', 'attrattore', 'repulsore', 'nessuno'], show: F },
    { k: 'latMouse', t: 'select', l: 'Effetto del cursore', o: ['up', 'down', 'none'], show: L },
    { k: 'strength', t: 'range', l: 'Forza', min: 0, max: 6, step: 0.1, show: (c) => (F(c) ? c.mouse !== 'nessuno' : c.latMouse !== 'none') },
    { k: 'radius', t: 'range', l: 'Raggio', min: 0.05, max: 1.5, step: 0.05, show: (c) => (F(c) ? c.mouse !== 'nessuno' : c.latMouse !== 'none') },
    { k: 'click', t: 'select', l: 'Al clic', o: ['esplosione', 'inverti verso', 'nessuno'], show: F },
    { sec: 'Prestazioni' },
    { k: 'fps', t: 'range', l: 'Fotogrammi al secondo', d: 'Al massimo 20 quando math-hub non è la finestra che stai usando, o a batteria.', min: 15, max: 144, step: 1 },
];

function normalize(raw) {
    const c = { ...DEFAULTS, ...(raw && typeof raw === 'object' ? raw : {}) };
    c.on = c.on === true;
    SCHEMA.forEach(it => {
        if (!it.k) return;
        if (it.t === 'range') { const v = Number(c[it.k]); c[it.k] = Number.isFinite(v) ? max(it.min, min(it.max, v)) : DEFAULTS[it.k]; }
        if (it.t === 'select' && !it.o.includes(c[it.k])) c[it.k] = DEFAULTS[it.k];
        if (it.t === 'check') c[it.k] = Boolean(c[it.k]);
        if (it.t === 'color' && !/^#[0-9a-f]{6}$/i.test(String(c[it.k]))) c[it.k] = DEFAULTS[it.k];
        if (it.t === 'text') c[it.k] = String(c[it.k] || '').slice(0, 160);
    });
    return c;
}
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------------ stato
let cfg = normalize(prefs.get('backdrop'));
let here = 'pendolo';              // il campo della materia o della scheda aperta
let canvas = null, labelEl = null, worker = null, local = null, booting = false;
let queue = [];                    // quello che si e' chiesto prima che il worker fosse pronto
let running = false, shownLoad = -1, cycleId = 0, labelId = 0, sizeId = 0, moveId = 0, move = null;
let onBattery = false;
navigator.getBattery?.().then(b => {
    const upd = () => { onBattery = !b.charging; pace(); };
    upd();
    b.addEventListener('chargingchange', upd);
}).catch(() => {});

// quello che si disegna davvero: con "segue la materia" il campo lo sceglie la pagina
const drawn = () => (F(cfg) && cfg.auto ? { ...cfg, field: here } : cfg);

function tell(what, ...args) {
    if (local) local[what](...args);
    else if (worker) worker.postMessage({ do: what, args });
    else queue.push([what, args]);
}
function newCanvas() {
    const old = document.getElementById('mh-backdrop');
    canvas = document.createElement('canvas');
    canvas.id = 'mh-backdrop';
    canvas.setAttribute('aria-hidden', 'true');
    if (old) old.replaceWith(canvas); else document.body.prepend(canvas);
}
function onLoad(v) {
    const load = min(1, v * cfg.show);
    if (Math.abs(load - shownLoad) < 0.02) return;      // ridare lo stile a tutta la pagina costa
    shownLoad = load;
    if (cfg.on) document.documentElement.style.setProperty('--field-load', load.toFixed(3));
}
function startLocal() {
    worker = null;
    if (!canvas) newCanvas();
    local = E().createEngine(canvas, { onLoad });
    queue.splice(0).forEach(([w, a]) => local[w](...a));
}
function boot() {
    if (booting) return;
    booting = true;
    labelEl = document.createElement('span');
    labelEl.id = 'mh-backdrop-label';
    labelEl.setAttribute('aria-hidden', 'true');
    document.body.prepend(labelEl);
    newCanvas();
    bindEvents();
    if (typeof Worker !== 'function' || typeof canvas.transferControlToOffscreen !== 'function') { startLocal(); return; }
    let w = null;
    try { w = new Worker(new URL('./backdrop-engine.js', import.meta.url)); } catch { startLocal(); return; }
    // niente worker (browser vecchio, senza rete alla prima visita): disegna la pagina
    const giveUp = setTimeout(() => { if (!worker && !local) { w.terminate(); startLocal(); } }, 4000);
    w.onerror = () => { if (!worker && !local) { clearTimeout(giveUp); w.terminate(); startLocal(); } };
    w.onmessage = (e) => {
        if (e.data.load !== undefined) { onLoad(e.data.load); return; }
        if (!e.data.ready || local) return;
        clearTimeout(giveUp);
        let off = null;
        try { off = canvas.transferControlToOffscreen(); } catch { w.terminate(); startLocal(); return; }
        worker = w;
        w.postMessage({ do: 'start', canvas: off }, [off]);
        queue.splice(0).forEach(([what, args]) => tell(what, ...args));
    };
}

// ------------------------------------------------------------------ eventi
const point = (p) => { move = p; if (!moveId) moveId = requestAnimationFrame(() => { moveId = 0; if (running) tell('pointer', move); }); };
function pace() { if (running) tell('limit', (!document.hasFocus() || onBattery) ? 20 : 144); }
function fit() { if (canvas) tell('size', innerWidth, innerHeight, window.devicePixelRatio || 1); }
function bindEvents() {
    // mentre la finestra cambia misura l'immagine si stira; si ridisegna quando si ferma
    addEventListener('resize', () => { clearTimeout(sizeId); sizeId = setTimeout(() => { if (running) fit(); }, 140); });
    document.addEventListener('pointermove', (e) => { if (running) point([e.clientX, e.clientY]); }, { passive: true });
    document.addEventListener('pointerdown', (e) => {
        if (!running) return;
        point([e.clientX, e.clientY]);
        if (e.target.closest?.('button, a, input, select, textarea, label, summary, [role="button"], .pdf-viewer, .graph-wrap')) return;
        if (F(cfg) && cfg.click !== 'nessuno') tell('click', e.clientX, e.clientY);
    }, { passive: true });
    const lift = (e) => { if (e.pointerType !== 'mouse') point(null); };
    document.addEventListener('pointerup', lift);
    document.addEventListener('pointercancel', lift);
    document.documentElement.addEventListener('mouseleave', () => point(null));
    addEventListener('blur', () => { point(null); pace(); });
    addEventListener('focus', pace);
    document.addEventListener('visibilitychange', () => { if (running) tell('run', !document.hidden); });
}

// il colore del testo come #rrggbb
function themeHex() {
    const probe = document.createElement('span');
    probe.style.color = 'var(--text-main)';
    document.body.appendChild(probe);
    const rgb = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g) || ['255', '255', '255'];
    probe.remove();
    return '#' + rgb.slice(0, 3).map(v => Math.round(Number(v)).toString(16).padStart(2, '0')).join('');
}

// ------------------------------------------------------------------ l'equazione nell'angolo
const slug = (v) => (LABELS[v] || v).toLowerCase().replace(/[^a-zà-ù0-9]+/g, '-');
const nameOf = (c) => (F(c) ? c.field : c.latFn);
const ITALIAN = { kepler: "r'' = -r/|r|³  (campo centrale)", vortici: 'tre vortici puntiformi' };
const equation = (name) => ITALIAN[name] || (FIELDS[name] || LATTICES[name] || { eq: '' }).eq;
function writeLabel(before, secs) {
    if (!labelEl) return;
    clearTimeout(labelId);
    const c = drawn();
    labelEl.hidden = !c.label || !c.on;
    // gli schermi piccoli non hanno un angolo vuoto: l'equazione compare e se ne va
    labelEl.style.animation = 'none';
    void labelEl.offsetWidth;
    labelEl.style.animation = '';
    labelEl.style.setProperty('--label-s', `${(secs || 0) + 6}s`);
    const mine = { personalizzato: `x' = ${c.fx}   y' = ${c.fy}`, custom: `f(m,n) = ${c.latF}` };
    const word = F(c) ? 'campo' : 'reticolo';
    const rest = () => { labelEl.textContent = `$ ${word} --${slug(nameOf(c))}   ${mine[nameOf(c)] || equation(nameOf(c))}`; };
    if (before && before !== nameOf(c) && secs > 0) {
        labelEl.textContent = `$ ${word} --${slug(before)} → ${slug(nameOf(c))}   (1 - s) ${F(c) ? 'F + s G' : 'f + s g'}`;
        labelId = setTimeout(rest, secs * 1000);
    } else rest();
}

function startCycle() {
    clearInterval(cycleId);
    if (!running || !(cfg.cycle > 0) || (F(cfg) && cfg.auto)) return;
    cycleId = setInterval(() => {
        if (document.hidden) return;
        const key = F(cfg) ? 'field' : 'latFn', list = CYCLES[cfg.scene];
        set(key, list[(list.indexOf(cfg[key]) + 1) % list.length], { save: false, secs: cfg.morph });
    }, max(cfg.cycle, cfg.morph + 2) * 1000);
}

// ------------------------------------------------------------------ acceso / spento
function sync() {
    const want = cfg.on && !reduced(), root = document.documentElement;
    root.toggleAttribute('data-backdrop', want);
    root.toggleAttribute('data-through', want && cfg.where === 'through');
    if (!cfg.on) { root.style.removeProperty('--field-load'); shownLoad = -1; }
    if (!want) {
        if (running) { running = false; clearInterval(cycleId); tell('run', false); tell('clear'); }
        if (canvas) canvas.hidden = true;
        writeLabel();
        return;
    }
    boot();
    canvas.hidden = false;
    canvas.style.opacity = String(cfg.show);
    tell('configure', drawn(), themeHex(), 0);
    fit();
    const was = running;
    running = true;
    pace();
    if (!was) { tell('run', !document.hidden); startCycle(); }
    writeLabel();
}

// una scelta cambiata in Impostazioni: si vede subito e resta salvata
function set(k, v, opts = {}) {
    const before = nameOf(drawn());
    cfg = normalize({ ...cfg, [k]: v });
    if (opts.save !== false) prefs.set('backdrop', cfg);
    if (k === 'on' || k === 'where') { sync(); return; }
    if (!running) return;
    const changes = ['field', 'latFn', 'fx', 'fy', 'latF', 'auto'].includes(k);
    const secs = !changes ? 0 : opts.secs !== undefined ? opts.secs : min(4, cfg.morph);
    tell('configure', drawn(), themeHex(), secs);
    if (k === 'show') canvas.style.opacity = String(cfg.show);
    if (['cycle', 'morph', 'scene', 'auto'].includes(k) || (changes && opts.save !== false)) startCycle();
    if (changes || k === 'label' || k === 'scene') writeLabel(k === 'scene' ? null : before, secs);
}

export const backdrop = {
    set, get: () => ({ ...cfg }), reset() { cfg = normalize({}); prefs.set('backdrop', {}); sync(); },
    label: (v) => LABELS[v] || v, reduced,
    error: () => E().check(drawn()),
};

// il router dice dove sei: il campo diventa quello della materia o della scheda
export function setBackdrop(route, args = [], query = new URLSearchParams()) {
    const course = (route === 'dispense' && args[0]) || query.get('corso') || '';
    const before = nameOf(drawn()), was = here;
    here = BY_COURSE[course] || BY_ROUTE[route] || 'pendolo';
    if (!running) { sync(); return; }
    if (here === was || !F(cfg) || !cfg.auto) return;
    const secs = min(4, cfg.morph);
    tell('configure', drawn(), themeHex(), secs);
    writeLabel(before, secs);
}

prefs.onChange((k) => {
    if (k === 'theme' && running && cfg.themeColor) tell('configure', drawn(), themeHex(), 0);
    if (k === '*') { cfg = normalize(prefs.get('backdrop')); sync(); }
});
