// MATH-HUB // LaTeX -> HTML leggero per mostrare gli enunciati (la matematica la disegna KaTeX)
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// --- nomi degli enunciati -----------------------------------------------------------------
// Un enunciato su tre non ha titolo nel LaTeX: il nome si ricava dalla \label (a1_defn_insieme_parti -> "Insieme parti")
// e, se manca anche quella, dalle prime parole del testo.
const ACCENTED = /\b(?!finita\b|infinita\b|definita\b|implicita\b|esplicita\b)([a-z]{2,}i)ta\b/g;
export function stmtName(e) {
    if (e.title) return e.title;
    if (e.label) {
        const s = e.label.replace(/^[a-z]+\d*_[a-z]+_/, '').replace(/_/g, ' ')
            .replace(ACCENTED, '$1tà').replace(/\bproprieta\b/g, 'proprietà').replace(/\bpiu\b/g, 'più');
        return s.charAt(0).toUpperCase() + s.slice(1);
    }
    const plain = (e.body || '').replace(/%[^\n]*/g, '').replace(/\\(?:textbf|emph|textit|underline)\{([^{}]*)\}/g, '$1')
        .split(/\$|\\/)[0].replace(/\s+/g, ' ').trim();
    return plain.length > 72 ? plain.slice(0, 72).replace(/\s\S*$/, '') + ' …' : plain;
}

// \ref{a1_thm_x} nel testo -> il numero dell'enunciato, come nel PDF (la mappa la riempie library.js)
let byLabel = new Map();
export const setLabels = (map) => { byLabel = map; };
const refText = (l) => byLabel.get(l)?.number || l.replace(/_/g, ' ');

export function texToHtml(tex) {
    // Le parti matematiche vanno protette prima di toccare il testo
    const math = [];
    const keep = (m) => { math.push(m); return `\u0000${math.length - 1}\u0000`; };
    let s = tex
        .replace(/\\begin\{(equation|align|gather|multline)\*?\}([\s\S]*?)\\end\{\1\*?\}/g,
            (_, env, body) => keep(`\\[\\begin{${env === 'equation' ? 'aligned' : 'aligned'}}${body.replace(/\\label\{[^}]*\}/g, '').replace(/\\(nonumber|notag)/g, '')}\\end{aligned}\\]`))
        .replace(/\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$[^$]*?\$/g, keep);

    s = esc(s)
        .replace(/%[^\n]*/g, '')
        .replace(/\\(?:textbf|emph|textit|underline)\{([^{}]*)\}/g, (m, t) => m.startsWith('\\textbf') ? `<b>${t}</b>` : `<i>${t}</i>`)
        .replace(/\\(?:ref|cref|eqref)\{([^}]*)\}/g, (_, l) => `<a class="tex-ref" href="#/enunciati?q=${encodeURIComponent(l)}">${refText(l)}</a>`)
        .replace(/\\begin\{enumerate\}(\[[^\]]*\])?/g, '<ol>').replace(/\\end\{enumerate\}/g, '</ol>')
        .replace(/\\begin\{itemize\}(\[[^\]]*\])?/g, '<ul>').replace(/\\end\{itemize\}/g, '</ul>')
        .replace(/\\item\s*(\[[^\]]*\])?/g, '<li>')
        .replace(/\\begin\{[a-zA-Z*]+\}|\\end\{[a-zA-Z*]+\}/g, '')
        .replace(/\\(?:noindent|medskip|smallskip|bigskip|newline|par)\b/g, ' ')
        .replace(/\\\\/g, '<br>')
        .replace(/\n\s*\n/g, '<br><br>');

    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => esc(math[+i]));
}

export function renderMath(el) {
    if (!window.renderMathInElement) return;
    window.renderMathInElement(el, {
        delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '$', right: '$', display: false },
            { left: '\\(', right: '\\)', display: false }
        ],
        throwOnError: false
    });
}
