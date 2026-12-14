// MATH-HUB // IMPOSTAZIONI: la stessa pagina di Cortex (js/core/settings-page.js).
// Ogni scelta si vede subito e resta su questo dispositivo; non c'e' niente da salvare.
import { el, leave, toast, num, plural, isPhone } from './ui.js';
import { icon } from './icons.js';
import { prefs, DEFAULTS } from './prefs.js';
import { backdrop, SCHEMA } from './backdrop.js';
import { offline, install } from './offline.js';
import { desktop } from './desktop.js';
import { notes } from './notes.js';
import { SECTIONS, ORDER, dockSections, maxSlots } from './dock.js';

let library = null, overlay = null, section = 'aspetto', detail = false, back = null;
export const setupSettings = (lib) => { library = lib; };
export const settingsOpen = () => !!overlay;

const PAGES = {
    aspetto: ['look', 'Aspetto', pageLook],
    sfondo: ['waves', 'Sfondo', pageBackdrop],
    lettore: ['dispense', 'Lettore', pageReader],
    dati: ['data', 'Offline e dati', pageData],
    tasti: ['keyboard', 'Tasti', pageKeys],
    info: ['docs', 'Informazioni', pageInfo],
};

// ------------------------------------------------------------------ mattoni
const row = (label, desc, control, stack = false) => el('div', { class: `cx-row${stack ? ' is-stack' : ''}` },
    el('div', { class: 'cx-row-text' }, el('div', { text: label }), desc ? el('div', { class: 'cx-row-desc', text: desc }) : null),
    control ? el('div', { class: 'cx-row-control' }, ...[control].flat()) : null);
const group = (title, rows, note) => el('section', { class: 'cx-group' },
    title ? el('h3', { class: 'cx-group-title', text: title }) : null,
    el('div', { class: 'cx-group-body' }, ...rows.filter(Boolean)), note ? el('p', { class: 'cx-group-note', text: note }) : null);
const toggle = (label, on, set) => el('label', { class: 'cx-switch' },
    el('input', { type: 'checkbox', 'aria-label': label, checked: on, onchange: (e) => set(e.target.checked) }), el('span'));
const seg = (label, options, now, set) => {
    const box = el('div', { class: 'cx-seg', role: 'group', 'aria-label': label });
    const paint = (v) => box.childNodes.forEach(b => { const on = b.dataset.v === v; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
    options.forEach(([v, t]) => box.append(el('button', { type: 'button', 'data-v': v, text: t, onclick: () => { paint(v); set(v); } })));
    paint(String(now));
    return box;
};
const range = (label, it, now, set) => {
    const say = (v) => (it.pct ? `${Math.round(v * 100)}%` : `${num(v)}${it.unit ? ` ${it.unit}` : ''}`);
    const out = el('span', { class: 'cx-range-val', text: say(now) });
    return el('span', { class: 'cx-inline' }, el('input', { type: 'range', class: 'cx-range', 'aria-label': label, min: it.min, max: it.max, step: it.step, value: now,
        oninput: (e) => { const v = Number(e.target.value); out.textContent = say(v); set(v); } }), out);
};
const btn = (label, fn, cls = '') => el('button', { type: 'button', class: `cx-btn ${cls}`, onclick: fn }, label);
const tile = (active, title, prev, set) => el('button', { type: 'button', class: `cx-theme${active ? ' active' : ''}`, 'aria-pressed': String(active), onclick: set }, prev, title);

// ------------------------------------------------------------------ aspetto
function pageLook() {
    const set = (k) => (v) => prefs.set(k, v);
    const redo = (k) => (v) => { prefs.set(k, v); repaint(); };
    const p = (k) => prefs.get(k);
    // il dock: le piu' usate, oppure quelle che accendi tu
    const { slots } = dockSections(), picked = p('dock').length > 0, top = maxSlots();
    const pick = (k) => {
        const next = slots.includes(k) ? slots.filter(x => x !== k) : [...slots, k];
        if (next.length) redo('dock')(next);
    };
    const prevTheme = (name, style) => el('span', { class: `cx-theme-prev${name === 'glass' ? ' is-glass' : ''}`, style }, el('b', { text: '12:04' }), el('i'), el('span', { text: 'pagina 120' }));
    const prevSurface = (name) => el('span', { class: `cx-surface-prev is-${name}` }, el('i'));
    return [
        group('Dock', [row(picked ? 'Quelle che hai scelto' : 'Quelle che usi di più', picked ? `Al massimo ${top}; le altre sono sotto Altro.` : 'Le altre sono sotto Altro. Tocca una sezione per scegliere tu.',
            [el('div', { class: 'cx-picks' }, ...ORDER.filter(k => k !== 'home').map(k => {
                const on = slots.includes(k);
                return el('button', { type: 'button', class: `cx-pick${on ? ' active' : ''}`, 'aria-pressed': String(on), disabled: !on && slots.length >= top, onclick: () => pick(k) }, icon(k, 14), SECTIONS[k]);
            })), picked ? btn('Torna alle più usate', () => redo('dock')([]), 'is-quiet') : null].filter(Boolean), true)]),
        group('Riquadri e menu', [
            row('Tema', '', el('div', { class: 'cx-themes' },
                tile(p('theme') === 'terminal', 'Terminale', prevTheme('terminal', '--tb:#000;--tf:#fff;--td:#8f8f8f'), () => redo('theme')('terminal')),
                tile(p('theme') === 'glass', 'Vetro', prevTheme('glass', '--tb:#10141c;--tf:#f3f6fb;--td:#a9b3c4'), () => redo('theme')('glass'))), true),
            row('Di cosa sono fatti', '', el('div', { class: 'cx-themes cx-surfaces' },
                ...[['liquid', 'Vetro liquido'], ['frosted', 'Satinato'], ['solid', 'Pieno']].map(([v, t]) => tile(p('surface') === v, t, prevSurface(v), () => redo('surface')(v)))), true),
            p('surface') === 'solid' ? null : row('Quanto è limpido', '', range('Quanto è limpido', { min: 0, max: 1, step: 0.05, pct: true }, p('clear'), set('clear'))),
            row('Angoli', '', seg('Angoli', [['square', 'Vivi'], ['soft', 'Morbidi'], ['round', 'Tondi']], p('corners'), set('corners'))),
            row('Colori delle materie', '', seg('Colori delle materie', [['quiet', 'Segni'], ['full', 'Blocchi'], ['mono', 'Nessuno']], p('colours'), set('colours'))),
        ]),
        group('Testo e misure', [
            row('Carattere', 'VT323 scrive le cifre grandi, JetBrains Mono tutto il resto.', seg('Carattere', [['vt323', 'VT323'], ['jetbrains', 'JetBrains'], ['space', 'Space Mono'], ['classic', 'Di sistema']], p('font'), set('font'))),
            row('Larghezza', '', seg('Larghezza', [['centered', 'Al centro'], ['full', 'Tutta']], p('width'), set('width'))),
            row('Spaziatura', '', seg('Spaziatura', [['comfortable', 'Comoda'], ['compact', 'Stretta']], p('density'), set('density'))),
        ]),
        el('div', { class: 'cx-actions' }, btn("Ripristina l'aspetto", () => { prefs.reset(['theme', 'surface', 'clear', 'corners', 'colours', 'font', 'width', 'density', 'dock']); repaint(); }, 'is-quiet is-danger')),
    ];
}

// ------------------------------------------------------------------ sfondo
const PROBLEMS = [[/^only numbers, (.*) and maths$/, 'si possono usare solo numeri, $1 e funzioni'], [/^unknown: (.*)$/, 'non conosco “$1”'], [/^the result is not a number$/, 'il risultato non è un numero']];
const problem = () => { const e = backdrop.error(); for (const [re, t] of PROBLEMS) if (re.test(e)) return e.replace(re, t); return e; };
function pageBackdrop() {
    const c = backdrop.get();
    const out = [group('', [row('Sfondo', backdrop.reduced() ? 'Il sistema chiede di ridurre il movimento: resta spento.' : 'Si muove piano dietro a tutto; il cursore lo smuove.', toggle('Sfondo', c.on, (v) => { backdrop.set('on', v); repaint(); }))])];
    if (!c.on) return out;
    let title = '', rows = [];
    const flush = () => { if (rows.length) out.push(group(title, rows)); rows = []; };
    // cambiare questi mostra o nasconde altre righe
    const REDO = ['scene', 'auto', 'field', 'latFn', 'mouse', 'latMouse', 'themeColor', 'colorMode'];
    for (const it of SCHEMA) {
        if (it.sec) { flush(); title = it.sec; continue; }
        if (it.show && !it.show(c)) continue;
        const set = (v) => { backdrop.set(it.k, v); if (REDO.includes(it.k)) repaint(); };
        let control;
        if (it.t === 'check') control = toggle(it.l, c[it.k], set);
        else if (it.t === 'range') control = range(it.l, it, c[it.k], set);
        else if (it.t === 'color') control = el('input', { type: 'color', class: 'cx-color', value: c[it.k], 'aria-label': it.l, oninput: (e) => backdrop.set(it.k, e.target.value) });
        else if (it.t === 'text') {
            const warn = el('span', { class: 'cx-warn small', role: 'status', text: problem() });
            control = [el('input', { class: 'cx-input', type: 'text', value: c[it.k], spellcheck: 'false', autocomplete: 'off', 'aria-label': it.l, oninput: (e) => { backdrop.set(it.k, e.target.value); warn.textContent = problem(); } }), warn];
        } else if (it.o.length <= 4) control = seg(it.l, it.o.map(v => [v, backdrop.label(v)]), c[it.k], set);
        else control = el('select', { class: 'cx-select', 'aria-label': it.l, onchange: (e) => set(e.target.value) }, ...it.o.map(v => el('option', { value: v, text: backdrop.label(v), selected: v === c[it.k] })));
        // scelte lunghe: sotto al testo, non strette accanto
        rows.push(row(it.l, it.d, control, it.t === 'text' || (it.o?.length <= 4 && it.o.map(v => backdrop.label(v)).join('').length > 24)));
    }
    flush();
    out.push(el('div', { class: 'cx-actions' }, btn('Ripristina lo sfondo', () => { backdrop.reset(); repaint(); }, 'is-quiet is-danger')));
    return out;
}

// ------------------------------------------------------------------ lettore (le stesse scelte del menu ⋯ del lettore)
const stored = (k, d) => { try { return JSON.parse(localStorage.getItem(k) ?? JSON.stringify(d)); } catch { return d; } };
function pageReader() {
    const v = library.viewer;
    const put = (k, live) => (on) => { if (v) live(on); else localStorage.setItem(k, JSON.stringify(on)); };
    return [group('Pagine', [
        row('Nastro continuo', 'Le pagine una sotto l’altra, senza intestazioni e margini.', toggle('Nastro continuo', v ? v.tape : stored('pdfTape', true), put('pdfTape', (on) => v.setTape(on)))),
        row('Pagine in negativo', 'Testo chiaro su fondo nero.', toggle('Pagine in negativo', v ? v.invert : stored('pdfInvert', true), put('pdfInvert', (on) => v.setInvert(on)))),
        row('Modalità studio', 'I riferimenti si aprono in una colonna accanto alla dispensa.', toggle('Modalità studio', library.study ?? stored('mhStudy', true), put('mhStudy', (on) => library.setStudy(on)))),
    ])];
}

// ------------------------------------------------------------------ offline e dati
function save(name, type, text) {
    const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const day = () => new Date().toISOString().slice(0, 10);
export const exportNotes = {
    md: () => save(`math-hub-note-${day()}.md`, 'text/markdown', notes.exportMarkdown(s => library.pdf(s)?.title || s)),
    json: () => save(`math-hub-note-${day()}.json`, 'application/json', notes.exportJson()),
};
export function importNotes(done) {
    el('input', { type: 'file', accept: '.json,application/json', onchange: async (e) => {
        const f = e.target.files[0];
        if (!f) return;
        try {
            const { added, changed } = notes.importJson(await f.text());
            toast(`Importate: ${plural(added, 'nuova', 'nuove')}, ${plural(changed, 'aggiornata', 'aggiornate')}`);
        } catch (err) { toast(`Importazione non riuscita: ${err.message}`); }
        done?.();
    } }).click();
}
function pageData() {
    const s = offline.state;
    const state = desktop ? 'Le dispense sono dentro al programma: si leggono anche senza rete.'
        : !s.supported ? 'Questo browser non può salvare le dispense.'
            : s.busy ? `Le sto salvando: ${s.saved} di ${s.total}.`
                : s.total ? `${s.saved} su ${s.total} salvate su questo dispositivo${s.saved === s.total ? ': puoi studiare senza rete.' : '.'}` : 'Si salvano da sole al primo avvio.';
    const count = notes.all().length;
    return [
        group('Senza rete', [
            row('Dispense', state),
            desktop ? null : row('Installa math-hub', install.standalone ? 'È già installata.' : install.available ? 'Con la sua icona e una finestra sua.' : install.ios ? 'In Safari: Condividi, poi Aggiungi alla schermata Home.' : 'Dal menu del browser: Installa app.',
                install.available && !install.standalone ? btn('Installa', () => install.prompt()) : null),
        ]),
        group('Note', [
            row('Esporta', count ? `${plural(count, 'evidenziazione', 'evidenziazioni')} su questo dispositivo.` : 'Non ci sono ancora note.', count ? [btn('Testo (.md)', exportNotes.md), btn('Copia completa (.json)', exportNotes.json)] : null),
            row('Importa', 'Da un file .json: si uniscono a quelle che hai, senza doppioni.', btn('Scegli il file', () => importNotes(repaint))),
        ]),
        group('La home', [row('Schede', 'Disponile con Disponi; da qui tornano com’erano all’inizio.', btn('Ripristina', () => { prefs.set('cards', DEFAULTS.cards); if (location.hash.length <= 2) dispatchEvent(new HashChangeEvent('hashchange')); toast('Le schede sono tornate com’erano'); }, 'is-quiet is-danger'))]),
    ];
}

// ------------------------------------------------------------------ tasti
function pageKeys() {
    const keys = (title, list) => group(title, list.map(([k, t]) => row(t, '', k.split(' ').map(x => el('kbd', { text: x })))));
    return [
        keys('Ovunque', [['Ctrl K', 'Barra dei comandi'], ['Alt 1…7', 'Vai a una sezione'], [',', 'Impostazioni'], ['E', 'Disponi la home'], ['Esc', 'Chiudi']]),
        keys('Nel lettore', [['N P', 'Pagina avanti, pagina indietro'], ['G', 'Vai a una pagina'], ['/', 'Cerca nel PDF'], ['T', 'Indice, segnalibri e note'], ['B', 'Segnalibro'], ['H', 'Evidenzia la selezione'],
            ['S', 'Modalità studio'], ['+ - 0', 'Ingrandisci, riduci, adatta'], ['V', 'Nastro o pagine separate'], ['I', 'Negativo o bianco'], ['F', 'Schermo intero']]),
    ];
}

// ------------------------------------------------------------------ informazioni
function pageInfo() {
    const m = library.manifest, link = (href, t) => el('a', { class: 'cx-btn', href, target: '_blank', rel: 'noopener', text: t });
    return [
        group('math-hub', [
            row('Dispense', m ? `Compilate il ${new Date(m.generatedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}, math-tex ${String(m.sourceCommit || '').slice(0, 7)}.` : 'Non disponibili adesso.'),
            desktop ? row('Programma per Windows', `Versione ${desktop.version}`) : null,
            row('Come funziona', 'Dispense, modalità studio, grafo, ricerca, offline.', el('a', { class: 'cx-btn', href: '#/docs', onclick: () => closeSettings(), text: 'Apri la guida' })),
            row('Codice', 'Aperto, su GitHub.', link('https://github.com/DonatoMartinelli/math-hub', 'GitHub')),
            row('Autore', 'Donato Martinelli', link('https://donatomartinelli.github.io/', 'Il sito')),
        ]),
        group('Fatto con', [row('pdf.js, KaTeX, 3d-force-graph', 'Per leggere le dispense, scrivere le formule e disegnare il grafo.'), row('Lucide', 'Le icone (licenza ISC).'), row('JetBrains Mono, VT323, Space Mono', 'I caratteri (SIL Open Font License).')]),
    ];
}

// ------------------------------------------------------------------ la finestra
export function openSettings(to) {
    if (to && PAGES[to]) section = to;
    detail = !!to;
    if (overlay) { repaint(); return; }
    back = document.activeElement;
    overlay = el('div', { class: 'cx-settings-overlay', onclick: (e) => { if (e.target === overlay) closeSettings(); } });
    document.body.append(overlay);
    draw();
    overlay.querySelector('.cx-nav-item.active')?.focus({ preventScroll: true });
}
export function closeSettings() {
    if (!overlay) return;
    const o = overlay;
    overlay = null;
    leave(o);
    back?.focus?.({ preventScroll: true });
}
function go(k) { section = k; detail = true; draw(); overlay.querySelector(isPhone() ? '.cx-back' : '.cx-nav-item.active')?.focus({ preventScroll: true }); }
// ridisegna la sezione aperta senza perdere il punto in cui eri
function repaint() {
    if (!overlay) return;
    const main = overlay.querySelector('.cx-main'), y = main?.scrollTop || 0;
    const name = overlay.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    draw();
    const now = overlay.querySelector('.cx-main');
    now.scrollTop = y;
    if (name) now.querySelector(`[aria-label="${CSS.escape(name)}"]`)?.focus({ preventScroll: true });
}
function draw() {
    const [, title, page] = PAGES[section];
    // Sfondo: la finestra si fa da parte, cosi' vedi quello che cambi
    overlay.classList.toggle('is-peek', section === 'sfondo' && (detail || !isPhone()));
    overlay.replaceChildren(el('div', { class: `cx-settings${detail ? ' is-detail' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Impostazioni' },
        el('div', { class: 'cx-head' },
            el('button', { type: 'button', class: 'icon-btn cx-back', 'aria-label': 'Indietro', onclick: () => { detail = false; draw(); } }, icon('back')),
            el('div', { class: 'cx-title' }, el('span', { class: 'cx-title-root', text: 'Impostazioni' }), el('span', { class: 'cx-title-sec', text: title })),
            el('button', { type: 'button', class: 'icon-btn', title: 'Chiudi (Esc)', 'aria-label': 'Chiudi', onclick: () => closeSettings() }, icon('close'))),
        el('div', { class: 'cx-body' },
            el('nav', { class: 'cx-nav', 'aria-label': 'Sezioni delle impostazioni' }, ...Object.entries(PAGES).map(([k, [ic, t]]) =>
                el('button', { type: 'button', class: `cx-nav-item${k === section ? ' active' : ''}`, 'aria-current': k === section ? 'page' : null, onclick: () => go(k) }, icon(ic, 16), t, el('span', { class: 'cx-nav-chev' }, icon('right', 16))))),
            el('div', { class: 'cx-main' }, el('h2', { class: 'cx-main-title', text: title }), ...page()))));
}

document.addEventListener('keydown', (e) => {
    if (overlay) {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (detail && isPhone()) { detail = false; draw(); } else closeSettings(); }
        // il Tab resta nella finestra
        if (e.key === 'Tab') {
            const all = [...overlay.querySelectorAll('button:not(:disabled), a[href], input, select')].filter(n => n.offsetParent);
            const first = all[0], last = all[all.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
        return;
    }
    if (e.key === ',' && !e.ctrlKey && !e.altKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); openSettings(); }
}, true);
offline.onChange(() => { if (overlay && section === 'dati') repaint(); });
