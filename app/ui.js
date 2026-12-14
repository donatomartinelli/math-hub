// MATH-HUB // PEZZI COMUNI: costruire nodi, avvisi, uscite animate
import { icon } from './icons.js';

export const el = (tag, attrs = {}, ...children) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
    }
    n.append(...children.filter(c => c !== null && c !== undefined && c !== false));
    return n;
};

const still = window.matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => still.matches;
export const isPhone = () => document.documentElement.classList.contains('is-phone');
export const num = (n) => Number(n || 0).toLocaleString('it-IT');
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

// avviso in basso, sopra al dock; con action ha un pulsante, con sticky resta finche' non lo chiudi
export function toast(text, { action, onAction, sticky = false } = {}) {
    const t = el('div', { class: 'toast', role: 'status' }, el('span', { text }));
    if (action) t.append(el('button', { type: 'button', class: 'btn', text: action, onclick: () => { t.remove(); onAction?.(); } }));
    if (sticky) t.append(el('button', { type: 'button', class: 'icon-btn', title: 'Chiudi', 'aria-label': 'Chiudi', onclick: () => t.remove() }, icon('close', 16)));
    let box = document.querySelector('.toasts');
    if (!box) document.body.append(box = el('div', { class: 'toasts' }));
    box.append(t);
    if (!sticky) setTimeout(() => leave(t), 6000);
}

// quello che si chiude sfuma invece di sparire; per l'app e' gia' chiuso (non si clicca piu')
export function leave(n) {
    if (!n?.isConnected) return;
    if (reduced() || !n.animate) { n.remove(); return; }
    n.inert = true;
    n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'cubic-bezier(0.4, 0, 1, 1)', fill: 'forwards' }).finished.finally(() => n.remove());
}
