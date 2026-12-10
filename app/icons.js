// MATH-HUB // ICONE (SVG a tratto, angoli vivi come il resto dell'interfaccia)
// Disegnate qui invece di usare caratteri Unicode: su alcuni telefoni ☆ ⛶ ⌕ diventano emoji o mancano dal font.

const P = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    toc: '<path d="M4 6h16M4 12h16M4 18h10"/>',
    star: '<path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.8l6.1-.7z"/>',
    starOn: '<path fill="currentColor" d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.8l6.1-.7z"/>',
    study: '<path d="M3 4.5h18v15H3zM14.5 4.5v15M16.8 8.5h2M16.8 11.5h2M16.8 14.5h2"/>',
    more: '<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>',
    search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>',
    zoomIn: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M8 10.5h5M10.5 8v5"/>',
    zoomOut: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5M8 10.5h5"/>',
    fit: '<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>',
    contrast: '<circle cx="12" cy="12" r="8"/><path fill="currentColor" d="M12 4a8 8 0 0 1 0 16z"/>',
    tape: '<path d="M6 3v18M18 3v18M9 7h6M9 10.5h6M9 14h4"/>',
    pages: '<path d="M6 3h12v7.5H6zM6 13.5h12V21H6z"/>',
    fullscreen: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
    download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
    sigma: '<path d="M18 5H6l6 7-6 7h12"/>',
    graph: '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="12" cy="18" r="2.2"/><path d="M8.2 7.1l7.6-.9M7.2 9l3.7 7M17 8.1l-4 7.9"/>',
    note: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    pin: '<path d="M9 3h6l-1 6 4 4H6l4-4zM12 13v8"/>',
    pinOn: '<path fill="currentColor" d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
};

export function icon(name, size = 20) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('width', size); s.setAttribute('height', size);
    s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.7'); s.setAttribute('stroke-linecap', 'square');
    s.setAttribute('aria-hidden', 'true'); s.classList.add('ico');
    s.innerHTML = P[name] || '';
    return s;
}
