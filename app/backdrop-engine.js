// --- js/modules/backdrop-engine.js ---
// What draws the background: a vector field, or a real function on the integer lattice.
//
// The same file runs in two places: in a Web Worker, so the background never slows the app down
// (js/modules/backdrop.js starts it with an OffscreenCanvas), and in the page, where the worker is
// not available and for the small animation of the focus card.
//
//   Field    particles follow (x', y') and leave trails. Changing the field never clears anything:
//            the new one grows inside the old one, (1 - s) F + s G, while the particles keep flowing.
//   Lattice  z = f(m, n, t) for integers m, n, seen from above as a net that moves. Changing the
//            function blends the two heights the same way.

(function (scope) {
    'use strict';
    const { sin, cos, exp, sqrt, hypot, tanh, atan2, PI, min, max, random, floor, ceil, pow, log } = Math;
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
    const smooth = (s) => { const x = clamp(s, 0, 1); return x * x * (3 - 2 * x); };

    // ------------------------------------------------------------------ vector fields
    // world coordinates, y up; each field writes its vector in o
    const vtx = (x, y, a, b, s, o) => { const dx = x - a, dy = y - b, r = dx * dx + dy * dy + 0.08; o[0] -= s * dy / r; o[1] += s * dx / r; };
    const FIELDS = {
        pendolo:       { eq: "x' = y   y' = -sin 1.4x - 0.15 y",        f: (x, y, t, o) => { o[0] = y; o[1] = -sin(x * 1.4) - 0.15 * y; } },
        'van-der-pol': { eq: "x' = y   y' = (1 - x²) y - x",             f: (x, y, t, o) => { o[0] = y; o[1] = (1 - x * x) * y - x; } },
        sella:         { eq: "x' = x   y' = -y",                        f: (x, y, t, o) => { o[0] = x; o[1] = -y; } },
        spirale:       { eq: "x' = -0.2x - y   y' = x - 0.2y",          f: (x, y, t, o) => { o[0] = -0.2 * x - y; o[1] = x - 0.2 * y; } },
        lineare:       { eq: "x' = A x,  A = [[0.3, -1], [1.2, -0.4]]", f: (x, y, t, o) => { o[0] = 0.3 * x - y; o[1] = 1.2 * x - 0.4 * y; } },
        kepler:        { eq: "r'' = -r/|r|³  (central field)",          f: (x, y, t, o) => { const r = pow(x * x + y * y + 0.05, 0.75); o[0] = -y / r - 0.08 * x; o[1] = x / r - 0.08 * y; } },
        newton:        { eq: "z' = -p(z)/p'(z),  p(z) = z³ - 1",         f: (x, y, t, o) => {
            const x2 = x * x - y * y, y2 = 2 * x * y;
            const px = x2 * x - y2 * y - 1, py = x2 * y + y2 * x;
            const qx = 3 * x2, qy = 3 * y2, d = qx * qx + qy * qy + 1e-9;
            o[0] = -(px * qx + py * qy) / d; o[1] = -(py * qx - px * qy) / d;
        } },
        vortici:       { eq: 'three point vortices',                   f: (x, y, t, o) => {
            o[0] = 0.15; o[1] = 0;
            vtx(x, y, -1.2, 0.4, 0.8, o); vtx(x, y, 1.1, -0.3, -0.9, o); vtx(x, y, 0, 1.1, 0.6, o);
        } },
        onde:          { eq: "x' = sin(y + t)   y' = cos(x - t)",        f: (x, y, t, o) => { o[0] = sin(y + t * 0.6); o[1] = cos(x - t * 0.4); } },
        duffing:       { eq: "x' = y   y' = x - x³ - 0.2 y",            f: (x, y, t, o) => { o[0] = y; o[1] = x - x * x * x - 0.2 * y; } },
        'lotka-volterra': { eq: "x' = x(1 - y)   y' = y(x - 1)",        f: (x, y, t, o) => { const u = x + 1, v = y + 1; o[0] = u * (1 - v); o[1] = v * (u - 1); } },
        personalizzato: { eq: '', f: null }
    };

    // ------------------------------------------------------------------ functions on the lattice
    // m, n integers around (0, 0); the height is about -1 … 1
    const gcd = (a, b) => { a = a < 0 ? -a : a; b = b < 0 ? -b : b; while (b) { const r = a % b; a = b; b = r; } return a; };
    const LATTICES = {
        ripple:       { eq: 'f(m,n) = cos(|(m,n)|/1.7 - t) / (1 + |(m,n)|/9)', f: (m, n, t) => { const r = sqrt(m * m + n * n); return 1.5 * cos(r / 1.7 - 1.4 * t) / (1 + r / 9); } },
        wave:         { eq: 'f(m,n) = cos(m/3 + n/5 - t)',                      f: (m, n, t) => 0.8 * cos(m / 3 + n / 5 - t) },
        product:      { eq: 'f(m,n) = sin(m/3 + t) cos(n/3)',                   f: (m, n, t) => sin(m / 3 + 0.8 * t) * cos(n / 3) },
        interference: { eq: 'f(m,n) = cos(|z-a| - t) + cos(|z-b| - t)',         f: (m, n, t) => {
            const a = sqrt((m - 8) * (m - 8) + n * n), b = sqrt((m + 8) * (m + 8) + n * n);
            return 0.55 * (cos(a / 1.5 - 1.3 * t) + cos(b / 1.5 - 1.3 * t));
        } },
        gaussian:     { eq: 'f(m,n) = exp(-|(m,n) - c(t)|² / 24)',              f: (m, n, t) => {
            const dx = m - 10 * cos(0.35 * t), dy = n - 7 * sin(0.53 * t), ex = m + 9 * cos(0.28 * t + 1), ey = n + 8 * sin(0.41 * t);
            return 1.7 * exp(-(dx * dx + dy * dy) / 24) - 1.2 * exp(-(ex * ex + ey * ey) / 30);
        } },
        drum:         { eq: 'f(m,n) = sin(m/5) sin(n/3) cos t + …',             f: (m, n, t) => 0.8 * (sin(m / 5) * sin(n / 3) * cos(0.9 * t) + sin(m / 3 + 1) * sin(n / 5 + 1) * cos(1.4 * t)) },
        chirp:        { eq: 'f(m,n) = cos(2π mn/64 + t)',                       f: (m, n, t) => 0.65 * cos(2 * PI * m * n / 64 + 0.7 * t) },
        gcd:          { eq: 'f(m,n) = cos(t - gcd(m,n))',                        f: (m, n, t, g) => 0.8 * cos(1.1 * t - g) * (g > 1 ? 1 : 0.35) },
        saddle:       { eq: 'f(m,n) = (m² - n²)/r² · cos t',                    f: (m, n, t) => (m * m - n * n) / (110 + 0.35 * (m * m + n * n)) * cos(0.6 * t) },
        custom:       { eq: '', f: null }
    };

    // Your own formulas: only numbers, the variables, operators and Math functions (the text can come
    // from a backup, so nothing else runs)
    const MATHS = ['sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2', 'sinh', 'cosh', 'tanh', 'exp', 'log', 'sqrt', 'cbrt', 'abs', 'pow', 'min', 'max', 'sign', 'floor', 'ceil', 'round', 'hypot', 'PI', 'E'];
    function compile(list, vars) {
        const ok = new Set([...MATHS, ...vars]);
        // x^3 is a power; a minus in front of it needs the 0 (JavaScript refuses -x ** 3)
        const src = list.map(s => String(s).replace(/\^/g, '**').replace(/(^|[(,])\s*-/g, '$1 0-'));
        src.forEach(s => {
            if (!/^[\w\s+\-*/().,]*$/.test(s)) throw new Error(`only numbers, ${vars.join(', ')} and maths`);
            (s.match(/[A-Za-z_]\w*/g) || []).forEach(w => { if (!ok.has(w)) throw new Error(`unknown: ${w}`); });
        });
        // eslint-disable-next-line no-new-func
        const fn = new Function(...vars, `with (Math) { return [${src.map(s => `(${s})`).join(', ')}]; }`);
        const args = vars.includes('gcd') ? [1, 2, 0, 2.2, gcd] : [0.3, -0.2, 0];
        const r = fn(...args);
        if (!Array.isArray(r) || r.some(v => typeof v !== 'number')) throw new Error('the result is not a number');
        return fn;
    }
    const compileField = (c) => { const fn = compile([c.fx, c.fy], ['x', 'y', 't']); return (x, y, t, o) => { const v = fn(x, y, t); o[0] = +v[0] || 0; o[1] = +v[1] || 0; }; };
    const compileLattice = (c) => { const fn = compile([c.latF], ['m', 'n', 't', 'r', 'gcd']); return (m, n, t) => clamp(+fn(m, n, t, sqrt(m * m + n * n), gcd)[0] || 0, -4, 4); };
    // '' = fine; otherwise what is wrong with the formula
    function check(c) {
        try {
            if (c.scene === 'lattice') { if (c.latFn === 'custom') compileLattice(c); } else if (c.field === 'personalizzato') compileField(c);
            return '';
        } catch (e) { return e.message; }
    }

    // ------------------------------------------------------------------ a blend that moves towards one item
    // Items keep their weight from where they are: picking a third one halfway through changes nothing abruptly
    function blend() {
        let items = [], from = [], at = 0, took = 0;
        return {
            list: () => items,
            settled: () => took <= 0 || at >= took,
            to(key, f, secs) {
                let it = items.find(x => x.key === key);
                if (it) it.f = f; else { it = { key, f, w: items.length ? 0 : 1 }; items.push(it); }
                items.forEach(x => { x.goal = x === it ? 1 : 0; });
                from = items.map(x => x.w);
                at = 0; took = secs;
                if (!(secs > 0)) { items = [it]; it.w = 1; from = [1]; }
            },
            step(dt) {
                if (took <= 0 || at >= took) return;
                at += dt;
                const s = smooth(at / took);
                items.forEach((x, i) => { x.w = from[i] + (x.goal - from[i]) * s; });
                if (at >= took) { items = items.filter(x => x.goal === 1); items.forEach(x => { x.w = 1; }); from = items.map(() => 1); }
            }
        };
    }

    const hexRgb = (h) => { const n = parseInt(String(h).replace('#', ''), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const TOP_SPEED = 4;             // a field never pushes faster than this: singularities stay calm
    const FRAME = 1 / 45;            // "life" and "fade" are counted in frames of this length, whatever the real rate
    const MIN_FADE_STEP = 0.12;

    // ------------------------------------------------------------------ the engine
    // canvas: an HTMLCanvasElement or an OffscreenCanvas. onLoad(0…1): how bright it is, now and then.
    function createEngine(canvas, opts = {}) {
        const ctx = canvas.getContext('2d');
        const raf = scope.requestAnimationFrame ? scope.requestAnimationFrame.bind(scope) : (fn) => setTimeout(() => fn(performance.now()), 16);
        const caf = scope.cancelAnimationFrame ? scope.cancelAnimationFrame.bind(scope) : clearTimeout;

        let cfg = null, color = '#ffffff';
        let W = 0, H = 0, D = 1, U = 1, t = 0, last = 0, rafId = 0, on = false, cap = 144;
        let breath = false, breathT = 0, breathK = 0;                      // 0 … 1, eased in and out
        let ptrScreen = null, ptr = null, ptrK = 0, sign = 1;
        let scene = 'field', veil = 0;                                     // veil: 0 … 1 while a scene comes in
        const fields = blend(), lattices = blend();
        const out = new Float64Array(2), acc = new Float64Array(2);

        // particles in flat arrays: no garbage while they run
        let N = 0, X = new Float32Array(0), Y = new Float32Array(0), L = new Float32Array(0);
        let palette = [], bands = 1;
        let fadeFrames = 0, fadeK = 1;
        let probe = null, probeCtx = null, probeT = 1.2;

        const spawn = (i) => { X[i] = (random() - 0.5) * (W + 20) / U; Y[i] = (random() - 0.5) * (H + 20) / U; L[i] = cfg.life * (0.2 + 0.8 * random()); };
        function setCount(n) {
            if (n === N) return;
            const grow = (a) => { const b = new Float32Array(n); b.set(a.subarray(0, min(N, n))); return b; };
            const old = N;
            X = grow(X); Y = grow(Y); L = grow(L); N = n;
            for (let i = old; i < n; i++) spawn(i);
        }

        function setPalette() {
            const c1 = hexRgb(cfg.themeColor ? color : cfg.color), c2 = hexRgb(cfg.color2), a = cfg.alpha;
            const mode = cfg.themeColor ? 'mono' : cfg.colorMode;
            bands = mode === 'mono' ? 1 : 16;
            const shade = (s) => (mode === 'velocità' ? c1.map((v, j) => floor(v + (c2[j] - v) * s)).join(',') : null);
            palette = Array.from({ length: bands }, (_, i) => {
                const s = bands > 1 ? i / (bands - 1) : 0;
                if (mode === 'mono') return (k) => `rgba(${c1.join(',')},${(a * k).toFixed(3)})`;
                if (mode === 'velocità') return (k) => `rgba(${shade(s)},${(a * k).toFixed(3)})`;
                return (k) => `hsla(${floor(i * 360 / bands)},85%,66%,${(a * k).toFixed(3)})`;
            });
        }

        // Trails fade by "Trail fade" per frame. On an 8-bit canvas a small fade never reaches zero
        // (a pixel at 8/255 × 0.94 rounds back to 8/255), so long trails piled up into a white haze
        // that hid the app. Fading every few frames by the same total amount keeps each step big
        // enough to round all the way down to nothing; the trails look the same.
        function setFade() {
            const f = clamp(cfg.fade, 0.001, 0.99);
            fadeK = f >= MIN_FADE_STEP ? 1 : ceil(log(1 - MIN_FADE_STEP) / log(1 - f));
        }

        const pickField = (c) => { if (c.field !== 'personalizzato') return (FIELDS[c.field] || FIELDS.pendolo).f; try { return compileField(c); } catch (e) { return (x, y, tt, o) => { o[0] = 0; o[1] = 0; }; } };
        const pickLattice = (c) => { if (c.latFn !== 'custom') return (LATTICES[c.latFn] || LATTICES.ripple).f; try { return compileLattice(c); } catch (e) { return () => 0; } };
        const keyOf = (c) => (c.field === 'personalizzato' ? `own:${c.fx}|${c.fy}` : c.field);
        const latKeyOf = (c) => (c.latFn === 'custom' ? `own:${c.latF}` : c.latFn);

        // secs: how long the change of field takes (0 = at once)
        function configure(next, themeColor, secs = 0) {
            const old = cfg;
            cfg = Object.assign({}, next);
            if (themeColor) color = themeColor;
            if (!old) { scene = cfg.scene; veil = 0; }
            if (!old || keyOf(old) !== keyOf(cfg)) fields.to(keyOf(cfg), pickField(cfg), old ? secs : 0);
            if (!old || latKeyOf(old) !== latKeyOf(cfg)) lattices.to(latKeyOf(cfg), pickLattice(cfg), old ? secs : 0);
            if (!old || old.latN !== cfg.latN) net = null;
            setPalette(); setFade();
            if (!W) return;
            U = min(W, H) * cfg.zoom;
            if (cfg.scene === 'field') setCount(cfg.particles | 0);
        }

        // The picture is kept through a resize: it stretches, then the particles carry on
        function size(w, h, d) {
            w = max(1, w); h = max(1, h); d = clamp(d || 1, 0.5, 2);
            if (w === W && h === H && d === D && canvas.width === floor(w * d)) return;
            let keep = null;
            if (W && canvas.width > 1 && typeof OffscreenCanvas !== 'undefined' && scene === 'field') {
                keep = new OffscreenCanvas(canvas.width, canvas.height);
                keep.getContext('2d').drawImage(canvas, 0, 0);
            }
            W = w; H = h; D = d;
            canvas.width = floor(W * D); canvas.height = floor(H * D);
            ctx.setTransform(D, 0, 0, D, 0, 0);
            if (keep) ctx.drawImage(keep, 0, 0, W, H);
            if (!cfg) return;
            U = min(W, H) * cfg.zoom;
            if (cfg.scene === 'field') setCount(cfg.particles | 0);
            for (let i = 0; i < N; i++) if (Math.abs(X[i] * U) > W / 2 + 10 || Math.abs(Y[i] * U) > H / 2 + 10) spawn(i);
        }

        // ---- field
        // the field (or the blend of two) + what the cursor does to it, into acc
        function F(x, y) {
            const list = fields.list();
            acc[0] = 0; acc[1] = 0;
            for (let i = 0; i < list.length; i++) {
                const it = list[i];
                if (it.w <= 0) continue;
                it.f(x, y, t, out);
                const m = hypot(out[0], out[1]);
                const k = m > TOP_SPEED ? it.w * TOP_SPEED / m : (m >= 0 ? it.w : 0);     // NaN → nothing
                if (k) { acc[0] += out[0] * k; acc[1] += out[1] * k; }
            }
            if (ptr && ptrK > 0 && cfg.mouse !== 'nessuno') {
                const dx = x - ptr[0], dy = y - ptr[1], s = cfg.strength * ptrK * sign / (dx * dx + dy * dy + cfg.radius * cfg.radius);
                if (cfg.mouse === 'vortice') { acc[0] -= s * dy; acc[1] += s * dx; }
                else if (cfg.mouse === 'vortice inverso') { acc[0] += s * dy; acc[1] -= s * dx; }
                else if (cfg.mouse === 'attrattore') { acc[0] -= s * dx; acc[1] -= s * dy; }
                else if (cfg.mouse === 'repulsore') { acc[0] += s * dx; acc[1] += s * dy; }
            }
        }

        function drawArrows(alpha) {
            const step = 30, c = hexRgb(cfg.themeColor ? color : cfg.color);
            ctx.strokeStyle = `rgba(${c.join(',')},${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = step / 2; i < W; i += step) for (let j = step / 2; j < H; j += step) {
                F((i - W / 2) / U, -(j - H / 2) / U);
                const m = hypot(acc[0], acc[1]);
                if (!m || !Number.isFinite(m)) continue;
                const l = 6 + 4 * tanh(m), ux = acc[0] / m, uy = -acc[1] / m;
                ctx.moveTo(i - ux * l / 2, j - uy * l / 2);
                ctx.lineTo(i + ux * l / 2, j + uy * l / 2);
                ctx.lineTo(i + ux * l / 2 - (ux * 3 - uy * 2), j + uy * l / 2 - (uy * 3 + ux * 2));
            }
            ctx.stroke();
        }

        function drawField(dt, strength) {
            // one slow breath every 12 s: the flow nearly rests, then goes again
            const b = 0.5 - 0.5 * cos(breathT * 2 * PI / 12);
            const pace = 1 + breathK * (0.25 + 1.15 * b - 1);
            const light = 1 + breathK * (0.55 + 0.45 * b - 1);

            fadeFrames += dt / FRAME;
            if (fadeFrames >= fadeK) {
                const a = 1 - pow(1 - clamp(cfg.fade, 0.001, 0.99), fadeFrames);
                fadeFrames = 0;
                ctx.globalCompositeOperation = 'destination-out';
                ctx.fillStyle = `rgba(0,0,0,${a})`;
                ctx.fillRect(0, 0, W, H);
                ctx.globalCompositeOperation = 'source-over';
                // redrawn here only, faint enough that it settles instead of piling up
                if (cfg.arrows && strength > 0) drawArrows(0.16 * a * strength);
            }
            if (strength <= 0) return;

            const h = 0.6 * dt * cfg.speed * pace, mode = cfg.themeColor ? 'mono' : cfg.colorMode;
            const paths = palette.map(() => new Path2D());
            const cx = W / 2, cy = H / 2, aged = dt / FRAME;
            for (let i = 0; i < N; i++) {
                const x = X[i], y = Y[i];
                F(x, y);
                F(x + 0.5 * h * acc[0], y + 0.5 * h * acc[1]);
                const vx = acc[0], vy = acc[1], nx = x + h * vx, ny = y + h * vy;
                const ex = cx + nx * U, ey = cy - ny * U;
                let k = 0;
                if (mode === 'velocità') k = min(bands - 1, (tanh(hypot(vx, vy) / 2.5) * bands) | 0);
                else if (mode === 'direzione') k = min(bands - 1, (((atan2(vy, vx) + PI) / (2 * PI)) * bands) | 0);
                const p = paths[k] || paths[0];
                p.moveTo(cx + x * U, cy - y * U); p.lineTo(ex, ey);
                X[i] = nx; Y[i] = ny; L[i] -= aged;
                if (L[i] < 0 || !(ex > -10 && ex < W + 10 && ey > -10 && ey < H + 10)) spawn(i);
            }
            ctx.lineWidth = cfg.width;
            ctx.lineCap = 'round';
            paths.forEach((p, i) => { ctx.strokeStyle = palette[i](strength * light); ctx.stroke(p); });
        }

        // ---- lattice
        // The nodes of a disc of the lattice, with what never changes: where they are, gcd(m, n), how faint near the rim
        let net = null, yaw = 0.6;
        function makeNet() {
            const R = cfg.latN / 2, span = floor(R), side = 2 * span + 1;
            const id = new Int32Array(side * side).fill(-1);
            const M = [], Q = [], G = [], E = [];
            for (let m = -span; m <= span; m++) for (let n = -span; n <= span; n++) {
                const r = hypot(m, n);
                if (r > R) continue;
                id[(m + span) * side + n + span] = M.length;
                M.push(m); Q.push(n); G.push(gcd(m, n)); E.push(smooth((R - r) / (0.45 * R)));
            }
            const edges = [];
            for (let i = 0; i < M.length; i++) {
                const a = M[i] + span, b = Q[i] + span;
                const right = a + 1 < side ? id[(a + 1) * side + b] : -1, up = b + 1 < side ? id[a * side + b + 1] : -1;
                if (right >= 0) edges.push(i, right);
                if (up >= 0) edges.push(i, up);
            }
            const n = M.length;
            return { R, n, m: Float32Array.from(M), q: Float32Array.from(Q), g: Float32Array.from(G), rim: Float32Array.from(E), edges: Int32Array.from(edges),
                sx: new Float32Array(n), sy: new Float32Array(n), z: new Float32Array(n), light: new Float32Array(n), size: new Float32Array(n), base: new Float32Array(n) };
        }

        const LIGHTS = 7;
        function drawLattice(dt, strength) {
            if (!net || net.R !== cfg.latN / 2) net = makeNet();
            const list = lattices.list();
            const b = 0.5 - 0.5 * cos(breathT * 2 * PI / 12);
            const swell = 1 + breathK * (0.45 + 0.75 * b - 1);
            yaw += dt * cfg.latTurn * 0.06;
            const R = net.R, tilt = cfg.latTilt * PI / 180, cp = cos(tilt), sp = sin(tilt), cw = cos(yaw), sw = sin(yaw);
            const dist = R * 1.3, f = (max(W, H * 1.15) / 2) * dist / (0.78 * R), cx = W / 2, cy = H * 0.45;
            const amp = cfg.latHeight * swell;

            // the cursor lifts (or presses) the net where it points
            let bm = 0, bn = 0, bump = 0;
            if (ptr && ptrK > 0 && cfg.latMouse !== 'none') {
                const u = (ptr[0] - cx) / f, v = (cy - ptr[1]) / f, den = sp - v * cp;
                if (den > 0.02) {
                    const py = v * dist / den, px = u * (dist + py * cp);
                    bm = px * cw + py * sw; bn = -px * sw + py * cw;
                    bump = (cfg.latMouse === 'down' ? -1 : 1) * cfg.strength * 0.9 * ptrK;
                }
            }
            const wide = 2 * pow(1.5 + cfg.radius * 10, 2);

            const { m, q, g, rim, sx, sy, z, light, size, base } = net;
            for (let i = 0; i < net.n; i++) {
                let h = 0;
                for (let k = 0; k < list.length; k++) if (list[k].w > 0) h += list[k].w * list[k].f(m[i], q[i], t * cfg.latSpeed, g[i]);
                let up = h * amp;
                if (bump) { const dx = m[i] - bm, dy = q[i] - bn; up += bump * exp(-(dx * dx + dy * dy) / wide); }
                const x = m[i] * cw - q[i] * sw, y = m[i] * sw + q[i] * cw;
                const depth = max(0.1, dist + y * cp - up * sp), s = f / depth;
                sx[i] = cx + x * s;
                sy[i] = cy - (up * cp + y * sp) * s;
                base[i] = cy - y * sp * f / max(0.1, dist + y * cp);
                z[i] = clamp(0.5 + h / 2.4, 0, 1);
                light[i] = rim[i] * (0.28 + 0.72 * z[i]) * clamp(1.4 - 0.6 * depth / dist, 0.15, 1);
                size[i] = clamp(s * 0.055, 0.7, 3.2);
            }

            ctx.clearRect(0, 0, W, H);
            const mode = cfg.themeColor ? 'mono' : cfg.colorMode;
            const hue = (v) => (bands === 1 ? 0 : min(bands - 1, (v * bands) | 0));
            const total = bands * LIGHTS;
            const draw = cfg.latDraw, nets = draw !== 'points' && draw !== 'stems' ? new Array(total) : null, dots = new Array(total), stems = draw === 'stems' ? new Array(total) : null;
            const slot = (arr, col, l) => { const i = col * LIGHTS + min(LIGHTS - 1, (l * LIGHTS) | 0); return arr[i] || (arr[i] = new Path2D()); };
            if (nets) {
                const e = net.edges;
                for (let i = 0; i < e.length; i += 2) {
                    const a = e[i], c = e[i + 1], l = (light[a] + light[c]) / 2;
                    if (l < 0.03) continue;
                    const p = slot(nets, hue((z[a] + z[c]) / 2), l);
                    p.moveTo(sx[a], sy[a]); p.lineTo(sx[c], sy[c]);
                }
            }
            if (draw !== 'mesh') for (let i = 0; i < net.n; i++) {
                if (light[i] < 0.03) continue;
                const d = size[i] * (draw === 'both' ? 0.8 : 1.25);
                slot(dots, hue(z[i]), light[i]).rect(sx[i] - d, sy[i] - d, 2 * d, 2 * d);
                if (stems) { const p = slot(stems, hue(z[i]), light[i] * 0.8); p.moveTo(sx[i], base[i]); p.lineTo(sx[i], sy[i]); }
            }
            const each = (arr, k, fn) => { if (arr) for (let i = 0; i < total; i++) if (arr[i]) { const l = ((i % LIGHTS) + 0.6) / LIGHTS; fn(arr[i], palette[mode === 'mono' ? 0 : floor(i / LIGHTS)](min(1, l * k) * strength)); } };
            ctx.lineWidth = max(0.5, cfg.width * 0.8);
            each(nets, 0.75, (p, c) => { ctx.strokeStyle = c; ctx.stroke(p); });
            each(stems, 0.9, (p, c) => { ctx.strokeStyle = c; ctx.stroke(p); });
            each(dots, 1.25, (p, c) => { ctx.fillStyle = c; ctx.fill(p); });
        }

        // ---- every frame
        function frame(now) {
            if (!on) return;
            rafId = raf(frame);
            if (!W || !cfg) { last = now; return; }
            if (now - last < 1000 / min(cfg.fps, cap) - 2) return;
            step(min(0.05, (now - last) / 1000));
            last = now;
        }
        function step(dt) {
            t += dt;
            breathK = clamp(breathK + (breath ? dt : -dt) / 2, 0, 1);
            if (breathK) breathT += dt; else breathT = 0;
            // cursor: followed softly, its effect fades in and out
            if (ptrScreen) {
                const lattice = scene === 'lattice';
                const gx = lattice ? ptrScreen[0] : (ptrScreen[0] - W / 2) / U, gy = lattice ? ptrScreen[1] : -(ptrScreen[1] - H / 2) / U;
                const k = 1 - pow(0.7, dt / FRAME);
                if (!ptr) ptr = [gx, gy]; else { ptr[0] += (gx - ptr[0]) * k; ptr[1] += (gy - ptr[1]) * k; }
                ptrK = min(1, ptrK + dt * 3);
            } else { ptrK = max(0, ptrK - dt * 1.5); if (!ptrK) ptr = null; }
            fields.step(dt); lattices.step(dt);
            // field ↔ lattice: one leaves, then the other comes in
            if (scene !== cfg.scene) {
                veil = max(0, veil - dt / 0.8);
                if (!veil) { scene = cfg.scene; ptr = null; ctx.clearRect(0, 0, W, H); if (scene === 'field') setCount(cfg.particles | 0); }
            } else veil = min(1, veil + dt / 1.2);
            if (scene === 'lattice') drawLattice(dt, smooth(veil)); else drawField(dt, smooth(veil));
            if (opts.onLoad && (probeT += dt) >= 2) { probeT = 0; measure(); }
        }

        // How bright the background is (0 – 1), from a 32×20 copy of it. css/base.css thickens the tint
        // under your panels as it grows, so the text stays readable whatever you set.
        function measure() {
            if (!probe) {
                probe = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(32, 20) : Object.assign(document.createElement('canvas'), { width: 32, height: 20 });
                probeCtx = probe.getContext('2d', { willReadFrequently: true });
            }
            probeCtx.clearRect(0, 0, 32, 20);
            probeCtx.drawImage(canvas, 0, 0, 32, 20);
            const d = probeCtx.getImageData(0, 0, 32, 20).data;
            let s = 0;
            for (let i = 0; i < d.length; i += 4) s += (d[i + 3] / 255) * (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
            opts.onLoad(s / (d.length / 4));
        }

        return {
            configure, size, step,
            run(want) {
                if (want === on) return;
                on = want;
                if (on) { last = performance.now(); rafId = raf(frame); } else caf(rafId);
            },
            clear() { if (W) ctx.clearRect(0, 0, W, H); veil = 0; },
            limit(fps) { cap = fps; },
            breathe(v) { breath = Boolean(v); },
            pointer(p) { ptrScreen = p; },
            click(x, y) {
                if (!cfg || cfg.click === 'nessuno' || scene !== 'field') return;
                if (cfg.click === 'inverti verso') { sign = -sign; return; }
                const wx = (x - W / 2) / U, wy = -(y - H / 2) / U;
                for (let i = 0; i < min(N, 220); i++) {
                    const k = (random() * N) | 0, a = random() * 2 * PI, r = random() * 0.35;
                    X[k] = wx + r * cos(a); Y[k] = wy + r * sin(a); L[k] = cfg.life * (0.5 + 0.5 * random());
                }
            },
            // for the tests
            peek: () => ({ scene, veil, weights: fields.list().map(i => [i.key, i.w]), latWeights: lattices.list().map(i => [i.key, i.w]), count: N, xs: X, breathK, at: (x, y) => { F(x, y); return [acc[0], acc[1]]; } })
        };
    }

    scope.CortexBackdropEngine = { createEngine, FIELDS, LATTICES, check, gcd };

    // ------------------------------------------------------------------ inside the worker
    if (typeof WorkerGlobalScope !== 'undefined' && scope instanceof WorkerGlobalScope) {
        let engine = null;
        scope.onmessage = (e) => {
            const d = e.data;
            if (d.do === 'start') engine = createEngine(d.canvas, { onLoad: (v) => scope.postMessage({ load: v }) });
            else if (engine && typeof engine[d.do] === 'function') engine[d.do](...(d.args || []));
        };
        scope.postMessage({ ready: true });
    }
})(typeof self !== 'undefined' ? self : globalThis);
