// @ts-nocheck
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CatmullRomCurve3, DoubleSide, Group, MathUtils, Mesh, MeshBasicMaterial, MeshMatcapMaterial, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, SRGBColorSpace, Scene, TubeGeometry, Vector3, WebGLRenderer } from 'three';

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (c1, c2, t) => c1.map((v, i) => lerp(v, c2[i], t));
const rgb = (c) => `rgb(${c.map((v) => Math.round(v)).join(',')})`;

const THEMES = {
    dark: { bg: hex('#0c0805'), fg: hex('#ede8de'), mut: hex('#b3a898'), line: [226, 219, 202, 0.18] },
    light: { bg: hex('#e2dbca'), fg: hex('#20160e'), mut: hex('#5a4a3a'), line: [32, 22, 14, 0.24] },
};

export function init(root) {
    const $ = (s, c = root) => c.querySelector(s);
    const $$ = (s, c = root) => Array.from(c.querySelectorAll(s));
    const sx = $('.sx'), view = $('.sx-view'), sc = $('.sx-scroll'), canvas = $('.sx-gl');
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 1000, H = 700, mobile = false, alive = true;
    const mouse = { x: 0, y: 0, tx: 0, ty: 0, px: -999, py: -999 };
    const cleanups = [];
    const on = (t, e, f, o) => { t.addEventListener(e, f, o); cleanups.push(() => t.removeEventListener(e, f, o)); };

    /* ---------- layout vars ---------- */
    function measure() {
        W = view.clientWidth; H = view.clientHeight;
        mobile = W < 720;
        sx.classList.toggle('sx--m', mobile);
        sx.style.setProperty('--u', (W / 100) + 'px');
        sx.style.setProperty('--vh', (view.clientHeight) + 'px');
        H = view.clientHeight;
        cache();
        sizeGL();
        moveInd();
    }

    /* ---------- split text ---------- */
    $$('.split').forEach((el) => {
        const walk = (node) => {
            Array.from(node.childNodes).forEach((n) => {
                if (n.nodeType === 3) {
                    const frag = document.createDocumentFragment();
                    n.textContent.split(/(\s+)/).forEach((t) => {
                        if (!t) return;
                        if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(' ')); return; }
                        const w = document.createElement('span'); w.className = 'w';
                        const s = document.createElement('span'); s.textContent = t; w.appendChild(s); frag.appendChild(w);
                    });
                    node.replaceChild(frag, n);
                } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
            });
        };
        walk(el);
        $$('.w > span', el).forEach((s, i) => { s.style.transitionDelay = i * 70 + 'ms'; });
    });
    // hero name letters
    $$('.hero-name span').forEach((part) => {
        const t = part.textContent; part.textContent = '';
        [...t].forEach((c, i) => {
            const wm = document.createElement('span'); wm.className = 'wm';
            const ch = document.createElement('span'); ch.className = 'ch'; ch.textContent = c; ch.style.transitionDelay = (i * 55 + (part.classList.contains('hn-b') ? 380 : 0)) + 'ms';
            wm.appendChild(ch); part.appendChild(wm);
        });
    });
    // scrub words
    const scrub = $('#scrub'); let scrubWords = [];
    if (scrub) { const t = scrub.textContent; scrub.textContent = ''; t.split(' ').forEach((w) => { const s = document.createElement('span'); s.className = 'sw'; s.textContent = w + ' '; scrub.appendChild(s); }); scrubWords = $$('.sw', scrub); }
    // marquee duplicate
    const track = $('.marq-track'); if (track) track.innerHTML += track.innerHTML;

    /* ---------- section cache + theme ---------- */
    let secs = [], cacheH = 0;
    function cache() {
        secs = $$('[data-theme]').map((el) => ({ el, top: el.offsetTop, h: el.offsetHeight, theme: el.dataset.theme }));
        // marq is offsetParent-relative to .sx-scroll children? offsetTop is relative to nearest positioned ancestor (sections are position:relative inside scroll container)
        cacheH = sc.scrollHeight;
        const ids = ['home', 'about', 'experience', 'work', 'writing', 'skills', 'contact'];
        anchors = ids.map((id) => { const e = $('#' + id); return { id, top: e ? e.offsetTop : 0 }; });
    }
    let anchors = [];
    const cur = { bg: [...THEMES.dark.bg], fg: [...THEMES.dark.fg], mut: [...THEMES.dark.mut], line: [...THEMES.dark.line], t: 0 };
    function themeAt(y) {
        const mid = y + H * 0.5;
        let th = 'dark';
        for (const s of secs) if (mid >= s.top && mid < s.top + s.h) { th = s.theme; break; }
        return th;
    }
    function applyTheme(dt) {
        const th = THEMES[themeAt(sc.scrollTop)];
        const k = reduce ? 1 : 1 - Math.pow(0.0009, dt);
        ['bg', 'fg', 'mut', 'line'].forEach((key) => { cur[key] = cur[key].map((v, i) => lerp(v, th[key][i], k)); });
        sx.style.setProperty('--bg', rgb(cur.bg));
        sx.style.setProperty('--fg', rgb(cur.fg));
        sx.style.setProperty('--mut', rgb(cur.mut));
        sx.style.setProperty('--line', `rgba(${cur.line.slice(0, 3).map(Math.round).join(',')},${cur.line[3].toFixed(3)})`);
        const lum = (cur.bg[0] + cur.bg[1] + cur.bg[2]) / 3;
        cur.t = clamp((lum - 12) / (226 - 12)); // 0 dark -> 1 light
    }

    /* ---------- nav: go, dock, menu, fab ---------- */
    const dock = $('.sx-dock'), ind = $('.dk-ind'), dlinks = $$('.sx-dock a'), fab = $('.sx-fab'), ring = $('.fab-ring');
    function go(id) {
        const a = anchors.find((x) => x.id === id); if (!a) return;
        sx.classList.remove('menu-open');
        const to = id === 'home' ? 0 : a.top - (id === 'work' ? 0 : 0);
        smoothTo(to);
    }
    let anim = null;
    function smoothTo(to) {
        const from = sc.scrollTop, d = to - from, t0 = performance.now(), dur = clamp(Math.abs(d) / 2.2, 500, 1400);
        cancelAnimationFrame(anim);
        const step = (now) => { const p = clamp((now - t0) / dur); const e = p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; sc.scrollTop = from + d * e; if (p < 1) anim = requestAnimationFrame(step); };
        anim = requestAnimationFrame(step);
    }
    on(root, 'click', (e) => {
        const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); go(g.dataset.go); return; }
        if (e.target.closest('.burger')) { sx.classList.toggle('menu-open'); return; }
        if (e.target.closest('.sx-fab')) { smoothTo(0); return; }
        if (e.target.closest('.pip')) pipSay();
    });
    function moveInd() {
        const on_ = dlinks.find((a) => a.classList.contains('on')) || dlinks[0];
        if (!on_ || !on_.offsetWidth) { ind.style.opacity = '0'; return; }
        ind.style.opacity = '1';
        ind.style.width = on_.offsetWidth + 'px';
        ind.style.transform = `translateX(${on_.offsetLeft - 6}px)`;
    }
    let activeId = '';
    function updateNav() {
        const y = sc.scrollTop + H * 0.45; let id = 'home';
        for (const a of anchors) if (y >= a.top - 2) id = a.id;
        if (id !== activeId) { activeId = id; dlinks.forEach((a) => a.classList.toggle('on', a.dataset.go === id)); moveInd(); }
        const p = clamp(sc.scrollTop / Math.max(1, sc.scrollHeight - sc.clientHeight));
        ring.style.strokeDashoffset = 125.7 * (1 - p);
        fab.classList.toggle('show', sc.scrollTop > H * 0.6);
    }

    /* ---------- pip robot ---------- */
    const pip = $('.pip'), bubble = $('.pip-b');
    const lines = ['Hi!', 'Scroll down', 'Try the menu', 'Next.js + Three.js', 'Hire Anurag?'];
    let pi = 0;
    function pipSay() { pi = (pi + 1) % lines.length; bubble.textContent = lines[pi]; bubble.style.animation = 'none'; void bubble.offsetWidth; bubble.style.animation = 'pop 4s infinite'; }

    /* ---------- role scramble ---------- */
    const roleEl = $('#role'), roles = ['Full-Stack Engineer', 'Mobile Engineer', 'Secure Systems Builder'];
    let ri = 0;
    function scramble(el, to, dur = 900) {
        const from = el.textContent, len = Math.max(from.length, to.length), t0 = performance.now(), glyphs = '01<>/{}#%&*+=';
        const step = (now) => {
            const p = clamp((now - t0) / dur); let out = '';
            for (let i = 0; i < len; i++) {
                const resolve = i / len < p - 0.08;
                const c = to[i] || '';
                out += resolve ? c : (c === ' ' ? ' ' : (p < 1 ? glyphs[(Math.random() * glyphs.length) | 0] : c));
            }
            el.textContent = out;
            if (p < 1 && alive) requestAnimationFrame(step); else el.textContent = to;
        };
        requestAnimationFrame(step);
    }
    const roleTimer = setInterval(() => { ri = (ri + 1) % roles.length; if (!reduce) scramble(roleEl, roles[ri]); else roleEl.textContent = roles[ri]; }, 3200);
    cleanups.push(() => clearInterval(roleTimer));


    /* ---------- pixel lens on portrait ---------- */
    const img = $('.hero-img'), lens = $('.hero-lens'), lctx = lens.getContext('2d');
    const tiny = document.createElement('canvas'), tctx = tiny.getContext('2d');
    function lensPrep() {
        const r = img.getBoundingClientRect(); const w = Math.max(2, Math.round(r.width)), h = Math.max(2, Math.round(r.height));
        lens.width = w; lens.height = h; tiny.width = Math.max(2, Math.round(w / 13)); tiny.height = Math.max(2, Math.round(h / 13));
        if (img.complete && img.naturalWidth) { tctx.imageSmoothingEnabled = true; tctx.clearRect(0, 0, tiny.width, tiny.height); tctx.drawImage(img, 0, 0, tiny.width, tiny.height); }
    }
    img.addEventListener('load', lensPrep); cleanups.push(() => img.removeEventListener('load', lensPrep));
    let lensR = 0;
    function drawLens() {
        return; // pixel lens retired: the brace cursor is the only cursor everywhere
        if (sx.classList.contains('flying')) return;
        const w = lens.width, h = lens.height; lctx.clearRect(0, 0, w, h);
        const r = img.getBoundingClientRect();
        const x = (mouse.px - r.left) * (w / r.width), y = (mouse.py - r.top) * (h / r.height);
        const inside = x > 0 && x < w && y > 0 && y < h && sc.scrollTop < H * 0.9;
        lensR = lerp(lensR, inside ? 70 : 0, 0.18);
        if (lensR < 2) return;
        lctx.save(); lctx.beginPath(); lctx.arc(x, y, lensR, 0, Math.PI * 2); lctx.clip();
        lctx.imageSmoothingEnabled = false; lctx.drawImage(tiny, 0, 0, w, h);
        lctx.restore();
        lctx.strokeStyle = 'rgba(242,237,227,.85)'; lctx.lineWidth = 1.5; lctx.beginPath(); lctx.arc(x, y, lensR, 0, Math.PI * 2); lctx.stroke();
    }
    on(view, 'pointermove', (e) => { const r = view.getBoundingClientRect(); mouse.tx = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.ty = ((e.clientY - r.top) / r.height) * 2 - 1; mouse.px = e.clientX; mouse.py = e.clientY; });
    on(view, 'pointerleave', () => { mouse.px = -999; mouse.py = -999; });

    /* ---------- site-wide cursor (fine pointers only) ---------- */
    {
        // Brace cursor: italic { } hugging the point. Created lazily on the first real mouse/pen move, so touch never gets it.
        let bl = null, brc = null, dot = null, lab = null, cx = -100, cy = -100, rx = -100, ry = -100, shown = false, gap = 16, hid = 1, down = false, hot = false, pic = false;
        const HOT = 'a,button,[role="button"],.row,.wrow,.sk,.aw,.scard,.pip,.burger,.sx-fab,.pg-next,.pg-play,.pg-log-filters em,.pg-toc a,input,textarea,select';
        const mk = () => {
            const d = (cls, txt) => { const e = document.createElement('div'); e.className = cls; if (txt) e.textContent = txt; sx.appendChild(e); return e; };
            bl = d('cur-b', '{'); brc = d('cur-b', '}'); dot = d('cur-dot'); lab = d('cur-lab', 'VIEW');
            sx.classList.add('has-cur');
            cleanups.push(() => { [bl, brc, dot, lab].forEach((e) => e.remove()); sx.classList.remove('has-cur', 'cur-on'); });
            const tick = () => {
                if (!alive) return;
                rx = lerp(rx, cx, .22); ry = lerp(ry, cy, .22);
                gap = lerp(gap, hot ? 38 : down ? 11 : 16, .2); hid = lerp(hid, pic || !shown ? 0 : 1, .25);
                const col = sx.classList.contains('paged') ? '#ede8de' : 'var(--fg)';
                const sc2 = down ? .85 : 1;
                bl.style.transform = 'translate3d(' + (rx - gap) + 'px,' + ry + 'px,0) translate(-50%,-52%) scale(' + sc2 + ')';
                brc.style.transform = 'translate3d(' + (rx + gap) + 'px,' + ry + 'px,0) translate(-50%,-52%) scale(' + sc2 + ')';
                dot.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0) translate(-50%,-50%) scale(' + (hot ? 0 : 1) + ')';
                lab.style.transform = 'translate3d(' + rx + 'px,' + ry + 'px,0) translate(-50%,-50%)';
                lab.style.opacity = hot ? hid : 0;
                [bl, brc, dot, lab].forEach((e) => { e.style.color = col; if (e !== lab) e.style.opacity = hid; });
                dot.style.background = col;
                requestAnimationFrame(tick);
            };
            requestAnimationFrame(tick);
        };
        on(document, 'pointermove', (e) => {
            if (e.pointerType === 'touch') return;
            if (!bl) mk();
            cx = e.clientX; cy = e.clientY; if (!shown) { shown = true; rx = cx; ry = cy; sx.classList.add('cur-on'); }
            const t = e.target; hot = !!(t && t.closest && t.closest(HOT));
            const r = img.getBoundingClientRect();
            pic = false;
        });
        on(document.documentElement, 'mouseleave', () => { shown = false; });
        on(document, 'pointerdown', (e) => { if (e.pointerType !== 'touch') down = true; }); on(document, 'pointerup', () => { down = false; });
    }

    /* ---------- reveals ---------- */
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); if (e.target.dataset.count) countUp(e.target); } }), { root: sc, threshold: 0.2 });
    $$('.rv,.split').forEach((el) => io.observe(el));
    $$('[data-count]').forEach((el) => io.observe(el));
    function countUp(el) {
        const to = +el.dataset.count, suf = el.dataset.suffix || '', t0 = performance.now(), dur = 1500;
        const fmt = (v) => (el.dataset.plain ? String(v) : el.dataset.comma ? v.toLocaleString('en-US') : String(v).padStart(2, '0')) + suf;
        const step = (now) => { const p = clamp((now - t0) / dur), e = 1 - Math.pow(1 - p, 4); el.textContent = fmt(Math.round(to * e)); if (p < 1 && alive) requestAnimationFrame(step); };
        requestAnimationFrame(step);
    }

    /* ---------- three scene ---------- */
    let renderer = null, scene, camera, upp = 0.01, braceL, braceR, cube, dust, dustMat, cards = [], cardsGroup, glOK = false;
    try {
        renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
        glOK = true;
    } catch (err) { glOK = false; }
    function matcap() {
        const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
        const gr = g.createRadialGradient(100, 90, 8, 128, 128, 128);
        gr.addColorStop(0, '#fffaf0'); gr.addColorStop(.18, '#e2dbca'); gr.addColorStop(.5, '#a58a68'); gr.addColorStop(.78, '#412a16'); gr.addColorStop(1, '#0c0805');
        g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
        g.fillStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.ellipse(86, 70, 34, 14, -.6, 0, 7); g.fill();
        const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
    }
    function brace(dir) {
        const pts = [[.38, 1], [.1, .96], [0, .74], [0, .3], [-.12, .07], [-.4, 0], [-.12, -.07], [0, -.3], [0, -.74], [.1, -.96], [.38, -1]].map(([x, y]) => new Vector3(x * dir, y, 0));
        const curve = new CatmullRomCurve3(pts, false, 'catmullrom', .5);
        return new Mesh(new TubeGeometry(curve, 90, .11, 20, false), new MeshMatcapMaterial({ matcap: matcap() }));
    }
    function wrap(ctx, text, x, y, maxW, lh) { const words = text.split(' '); let line = ''; let yy = y; words.forEach((w) => { const t = line + w + ' '; if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, x, yy); line = w + ' '; yy += lh; } else line = t; }); ctx.fillText(line, x, yy); return yy; }
    function cardTexture(i, d) {
        const c = document.createElement('canvas'); c.width = 520; c.height = 680; const g = c.getContext('2d');
        const r = 36, rr = (x, y, w, h, rad) => { g.beginPath(); g.moveTo(x + rad, y); g.arcTo(x + w, y, x + w, y + h, rad); g.arcTo(x + w, y + h, x, y + h, rad); g.arcTo(x, y + h, x, y, rad); g.arcTo(x, y, x + w, y, rad); g.closePath(); };
        rr(0, 0, 520, 680, r); g.save(); g.clip();
        const gr = g.createLinearGradient(0, 0, 520, 680); gr.addColorStop(0, d.c1); gr.addColorStop(1, d.c2); g.fillStyle = gr; g.fillRect(0, 0, 520, 680);
        // blueprint-ish grid + big ring for depth
        g.strokeStyle = d.line; g.lineWidth = 1; for (let k = 0; k < 520; k += 40) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 680); g.stroke(); } for (let k = 0; k < 680; k += 40) { g.beginPath(); g.moveTo(0, k); g.lineTo(520, k); g.stroke(); }
        g.strokeStyle = d.ink; g.globalAlpha = .35; g.lineWidth = 2; g.beginPath(); g.arc(380, 200, 120, 0, 7); g.stroke(); g.beginPath(); g.arc(380, 200, 70, 0, 7); g.stroke(); g.globalAlpha = 1;
        g.fillStyle = d.ink; g.font = '500 22px "JetBrains Mono", monospace'; g.fillText(d.tag, 40, 62);
        g.font = '300 150px "Fraunces", serif'; g.globalAlpha = .9; g.fillText(String(i + 1).padStart(2, '0'), 36, 270); g.globalAlpha = 1;
        g.font = '400 50px "Fraunces", serif'; const y = wrap(g, d.title, 40, 400, 440, 56);
        g.font = '500 20px "JetBrains Mono", monospace'; g.globalAlpha = .75; let x = 40; d.tech.forEach((t) => { const w = g.measureText(t).width + 26; if (x + w > 490) return; g.strokeStyle = d.ink; g.lineWidth = 1.5; rr(x, 604, w, 40, 20); g.stroke(); g.fillText(t, x + 13, 631); x += w + 10; }); g.globalAlpha = 1;
        g.restore();
        rr(1, 1, 518, 678, r); g.strokeStyle = 'rgba(242,237,227,.28)'; g.lineWidth = 2; g.stroke();
        const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4; return t;
    }
    const CARD_DEFS = [
        { title: 'Real-Time Digital Signage', tag: 'DESKTOP', tech: ['Electron', 'Fastify'], c1: '#412a16', c2: '#20160e', ink: '#e2dbca', line: 'rgba(226,219,202,.07)' },
        { title: 'University Exam Software', tag: 'WEB', tech: ['React', 'Node'], c1: '#e2dbca', c2: '#c6b69f', ink: '#20160e', line: 'rgba(32,22,14,.08)' },
        { title: 'VidChat', tag: 'WEBRTC', tech: ['Socket.IO'], c1: '#20160e', c2: '#412a16', ink: '#f2ede3', line: 'rgba(226,219,202,.07)' },
        { title: 'Magic Notes', tag: 'OPEN SOURCE', tech: ['React', 'Firebase'], c1: '#c6b69f', c2: '#a58a68', ink: '#20160e', line: 'rgba(32,22,14,.09)' },
        { title: 'encrypt-decrypt', tag: 'NPM', tech: ['AES-256-GCM'], c1: '#412a16', c2: '#6b4a2c', ink: '#f2ede3', line: 'rgba(226,219,202,.08)' },
        { title: 'Student Information System', tag: 'CASE STUDY', tech: ['Next.js', 'Postgres'], c1: '#f2ede3', c2: '#e2dbca', ink: '#20160e', line: 'rgba(32,22,14,.08)' },
    ];
    const CARD_POS = [[-.37, -.05, .00, -.18, .12, -.06], [.36, -.22, .3, .2, -.14, .05], [-.4, .3, .5, .12, .2, .04], [.40, .26, .1, -.16, -.12, -.05], [.0, -.42, -.4, .1, .1, .02], [.02, .44, -.5, -.08, -.1, .03]];
    function buildScene() {
        scene = new Scene();
        camera = new PerspectiveCamera(40, 1, 0.1, 100); camera.position.z = 10;
        braceL = brace(1); braceR = brace(-1);
        const cm = new Mesh(new BoxGeometry(1, 1, 1), new MeshMatcapMaterial({ matcap: matcap() }));
        cube = cm;
        scene.add(braceL, braceR, cube);
        // dust
        const n = 520, pos = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - .5) * 22; pos[i * 3 + 1] = (Math.random() - .5) * 60; pos[i * 3 + 2] = (Math.random() - .5) * 8 - 1; }
        const geo = new BufferGeometry(); geo.setAttribute('position', new BufferAttribute(pos, 3));
        dustMat = new PointsMaterial({ size: .035, color: 0xe2dbca, transparent: true, opacity: .55, depthWrite: false });
        dust = new Points(geo, dustMat); scene.add(dust);
        cardsGroup = new Group(); scene.add(cardsGroup);
        const mk = () => {
            CARD_DEFS.forEach((d, i) => {
                const mat = new MeshBasicMaterial({ map: cardTexture(i, d), transparent: true, side: DoubleSide });
                const m = new Mesh(new PlaneGeometry(1, 680 / 520), mat); m.userData = { i, p: CARD_POS[i] }; cardsGroup.add(m); cards.push(m);
            });
        };
        const fonts = document.fonts;
        if (fonts && fonts.load) Promise.all([fonts.load('300 40px Fraunces'), fonts.load('400 40px Fraunces'), fonts.load('500 20px "JetBrains Mono"')]).then(() => { if (alive) mk(); }).catch(() => { if (alive) mk(); }); else mk();
    }
    function sizeGL() {
        if (!glOK) return;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(W, view.clientHeight, false);
        if (camera) { camera.aspect = W / view.clientHeight; camera.updateProjectionMatrix(); upp = 2 * Math.tan(MathUtils.degToRad(20)) * camera.position.z / view.clientHeight; }
    }
    // screen px (from view top-left) -> world
    const wx = (px) => (px - W / 2) * upp, wy = (py) => -(py - view.clientHeight / 2) * upp;

    const workEl = $('.work-stage');
    function frame(t, dt) {
        const s = sc.scrollTop, vh = view.clientHeight;
        mouse.x = lerp(mouse.x, mouse.tx, .06); mouse.y = lerp(mouse.y, mouse.ty, .06);
        if (!glOK || !scene) return;
        const T = t / 1000;
        // hero objects
        const heroVis = s < vh * 1.3;
        braceL.visible = braceR.visible = cube.visible = heroVis;
        if (heroVis) {
            const sc1 = mobile ? 0.55 : 1;
            const bs = (mobile ? 70 : 118) * upp;
            braceL.scale.setScalar(bs); braceR.scale.setScalar(bs);
            braceL.position.set(wx(mobile ? W * .1 : W * .2) + mouse.x * .35, wy(vh * (mobile ? .46 : .44) - s * .9) - mouse.y * .2 + Math.sin(T * .9) * .12, 0);
            braceR.position.set(wx(mobile ? W * .9 : W * .8) + mouse.x * .35, wy(vh * (mobile ? .28 : .36) - s * 1.05) - mouse.y * .2 + Math.cos(T * .8) * .12, 0);
            braceL.rotation.set(.15 + mouse.y * .25, T * .45 + mouse.x * .4, .06);
            braceR.rotation.set(-.1 + mouse.y * .25, -T * .4 + mouse.x * .4, -.05);
            cube.scale.setScalar((mobile ? 42 : 72) * upp);
            cube.position.set(wx(W * (mobile ? .2 : .84)) + mouse.x * .5, wy(vh * (mobile ? .8 : .78) - s * 1.2) - mouse.y * .3 + Math.sin(T * 1.1) * .15, .5);
            cube.rotation.set(T * .5 + mouse.y, T * .7 + mouse.x, 0);
        }
        // dust
        dust.position.y = s * upp * 0.35; dust.position.x = mouse.x * .2;
        dustMat.color.setRGB(lerp(.89, .125, cur.t), lerp(.86, .086, cur.t), lerp(.79, .055, cur.t)); dustMat.opacity = lerp(.55, .35, cur.t);
        // work cards
        const wTop = workEl ? workEl.offsetTop + workEl.offsetParent.offsetTop : 0;
        const secTop = $('#work').offsetTop;
        const stageTop = secTop + workEl.offsetTop, stageH = workEl.offsetHeight;
        const centerY = stageTop + stageH / 2 - s; // px from view top
        const prog = clamp(1 - (centerY + stageH / 2) / (vh + stageH), 0, 1); // 0 when below, 1 when passed
        const near = centerY > -stageH && centerY < vh + stageH;
        cardsGroup.visible = near;
        if (near) {
            const sizeW = (mobile ? 130 : 205);
            cards.forEach((m, k) => {
                const [fx, fy, z, rz, ry, rx] = m.userData.p;
                const phase = k * 1.7;
                const scr = (centerY - vh / 2) / vh; // -1..1 relative
                const px = W / 2 + fx * W * (mobile ? .9 : 1) + mouse.x * 18 * (1 + z) + Math.sin(T * .5 + phase) * 10;
                const py = centerY + fy * stageH * .9 + Math.cos(T * .6 + phase) * 14 + scr * (z + .8) * 140;
                m.position.set(wx(px), wy(py), z * 1.6);
                m.scale.setScalar(sizeW * upp * (1 + z * .12));
                m.rotation.set(rx + mouse.y * .25 + Math.sin(T * .4 + phase) * .06, ry + mouse.x * .35 + Math.sin(T * .35 + phase) * .1, rz + Math.sin(T * .3 + phase) * .05);
                m.material.opacity = clamp(1 - Math.abs(scr) * 0.9, 0, 1);
            });
        }
        renderer.render(scene, camera);
    }


    /* ---------- detail pages (per project / writing / experience) ---------- */
    const pageEl = $('.sx-page');
    const esc = (t) => t;
    const factsHTML = (f) => '<div class="pg-facts">' + f.map(([k, v]) => `<div class="pg-fact"><small>${k}</small><b>${v}</b></div>`).join('') + '</div>';
    const secHTML = (secs) => secs.map(([t, body, bullets], i) =>
        `<section class="pg-sec rv" id="pgsec-${i}"><div class="pg-sn">${String(i + 1).padStart(2, '0')}</div><div class="pg-sb"><h3>${t}</h3><p>${body}</p>${bullets ? '<ul>' + bullets.map((b) => `<li>${b}</li>`).join('') + '</ul>' : ''}</div></section>`).join('');
    const PAGES = {
        'p-hexmon': {
            crumb: 'Work / 01', kind: 'Next project', next: 'p-signage', nextTitle: 'Real-Time Digital Signage System',
            tags: ['Post-quantum', 'Zero-trust', 'Air-gapped', 'Deployed'],
            title: 'Quantum-Safe Secure Access Platform', sub: 'HexShield, HexVPN and HexDNS: a post-quantum secure access stack for air-gapped, high-security networks',
            facts: [['Role', 'Engineer, product end to end'], ['Company', 'Hexmon Technology'], ['Security', 'PQC grade, zero-trust'], ['Deployed', 'Air-gapped high-security facilities']],
            tldr: ['Three products, one platform: zero-trust access, PQC VPN, on-prem PQC DNS', 'Built for networks with no external dependency', 'I was part of the whole product, from first idea to running deployment', 'In use at air-gapped high-security facilities in India'],
            secs: [
                ['The Problem', 'Networks that cannot touch the public internet still need strong, modern access control, and today\'s encryption will not hold up against quantum computers.', ['Air-gapped environments cannot rely on cloud identity or external DNS', 'Long-lived secrets need post-quantum protection now', 'Access must be controlled by name and identity, not by open network reach']],
                ['The Platform', 'Three products that work together as one secure access stack.', ['<b>HexShield</b>: zero-trust layer that registers internal apps and checks every request against identity and policy', '<b>HexVPN</b>: post-quantum VPN for client access', '<b>HexDNS</b>: on-prem authoritative DNS with post-quantum grade certificates']],
                ['My Part', 'I was part of the product from start to finish, not one slice of it.', ['Product design', 'Research and study of post-quantum approaches', 'Planning', 'Implementation', 'Testing', 'Working with the team through delivery and deployment']],
                ['Source', 'HexShield is open to read on GitHub. HexVPN and HexDNS are not public.', ['<a href="https://github.com/anuragkmr45/HexShield" target="_blank" rel="noopener">github.com/anuragkmr45/HexShield</a>']],
            ],
            stack: ['Post-quantum crypto', 'Zero-trust', 'Node.js', 'PostgreSQL', 'Docker', 'mTLS', 'DNS', 'VPN'],
        },
        'p-signage': {
            media: '12:48', log: [['version', 'Dec 2026', 'v2.3 - interactive touch display support'],['deploy', 'Nov 2026', 'Fleet rollout: 2,000 additional devices'],['video', 'Nov 2026', 'Telemetry pipeline walkthrough (12:48)'],['manual', 'Oct 2026', 'Player install & provisioning guide (PDF)'],['event', 'Sep 2026', 'Enterprise launch with pilot customers']],
            crumb: 'Work / 02', kind: 'Next project', next: 'p-exam', nextTitle: 'University Online Exam Software',
            tags: ['Live', 'Enterprise', 'Real-time', 'Offline-first'],
            title: 'Real-Time Digital Signage System', sub: 'Enterprise-grade digital signage platform with offline-first architecture',
            facts: [['Role', 'Lead Full-Stack Engineer'], ['Timeline', '8 months'], ['Team', '5 engineers'], ['Platform', 'Desktop (Electron) + Web']],
            tldr: ['Offline-first Electron players that sync seamlessly when online', 'Real-time telemetry for 10,000+ devices', 'React CMS with drag-and-drop content scheduling', '99.9% uptime with automatic failover', 'Content deployment cut from hours to minutes'],
            secs: [
                ['Problem & Goal', 'Businesses needed a reliable way to manage digital displays across many locations without constant internet connectivity. Existing solutions were expensive, unreliable, and lacked real-time monitoring.', ['Existing solutions required constant connectivity', 'No visibility into device health across locations', 'Content updates took hours to propagate', 'High licensing costs for enterprise features']],
                ['Solution', 'A complete signage ecosystem with intelligent offline-first players and a cloud-based management platform.', ['Electron player app with SQLite for offline content storage', 'Resumable downloads for large media files', 'Real-time WebSocket channel for instant updates', 'React CMS with visual content scheduling', 'Prometheus-based monitoring with custom dashboards']],
                ['My Contribution', 'As lead full-stack engineer, I architected the core system and built its critical components.', ['Designed the offline-first architecture and sync protocol', 'Built the Electron player application from scratch', 'Implemented the real-time telemetry pipeline', 'Developed the content scheduling algorithm', 'Led code reviews and mentored junior developers']],
                ['Challenges & Solutions', 'A reliable offline-first system brought unique technical challenges.', ['Large video files on slow networks: chunked resumable downloads with integrity checks', 'Sync conflicts from offline edits: server-wins conflict resolution', 'Memory leaks in a long-running Electron app: aggressive GC and resource monitoring', 'Scaling WebSockets past 10k connections: Socket.IO cluster with sticky sessions']],
                ['Results & Impact', 'Deployed across multiple enterprise customers and running in production.', ['10,000+ active devices monitored in real-time', '99.9% system uptime maintained', 'Content deployment time cut from 4 hours to 5 minutes', '50% fewer support tickets through proactive monitoring', '1M+ media files delivered per month']],
            ],
            stack: ['React', 'Electron.js', 'TypeScript', 'Fastify', 'PostgreSQL', 'Socket.IO', 'Redis', 'MinIO', 'Prometheus'],
        },
        'p-exam': {
            media: '8:21', log: [['version', 'Nov 2026', 'v1.4 - proctoring v2'],['deploy', 'Oct 2026', 'Exam season 3: zero-downtime run'],['manual', 'Sep 2026', 'Admin portal handbook (PDF)']],
            crumb: 'Work / 03', kind: 'Next project', next: 'p-vidchat', nextTitle: 'VidChat',
            tags: ['Live', 'EdTech', 'High-scale'],
            title: 'University Online Exam Software', sub: 'Scalable examination platform for educational institutions',
            facts: [['Role', 'Lead Backend Engineer'], ['Timeline', '6 months'], ['Team', '4 engineers + 1 PM'], ['Platform', 'Web + Mobile (React Native)']],
            tldr: ['5,000+ concurrent exam sessions supported', 'Sub-100ms response times during peak load', 'Zero downtime across 3 consecutive exam seasons', 'Advanced anti-cheating measures', 'Auto-save prevents data loss on disconnection'],
            secs: [
                ['Overview', 'A comprehensive online examination system serving 5,000+ concurrent users with separate admin and student portals, advanced security features, and real-time proctoring capabilities.', null],
                ['Highlights', 'Built for the worst day of the year: exam day.', ['Aggressive caching with Memcached and Redis to survive peak load', 'Auto-save and reconnect recovery so no answer is ever lost', 'Role-based admin and student portals', 'Performance tuning to sub-100ms responses under full load']],
            ],
            stack: ['React', 'React Native', 'Node.js', 'PostgreSQL', 'Memcached', 'Redis'],
        },
        'p-vidchat': {
            media: '5:02', log: [['version', 'Aug 2026', 'v1.1 - ICE restart & reconnect'],['video', 'Aug 2026', 'NAT traversal explained (5:02)']],
            crumb: 'Work / 04', kind: 'Next project', next: 'p-magic', nextTitle: 'Magic Notes',
            tags: ['Solo', 'WebRTC', 'Real-time'],
            title: 'VidChat', sub: 'Real-time video calling with WebRTC',
            facts: [['Role', 'Solo Developer'], ['Timeline', '3 weeks'], ['Team', 'Just me'], ['Platform', 'Web']],
            tldr: ['Peer-to-peer video calls with no server relay', 'Screen sharing and text chat', 'Room-based connections with shareable links', 'Automatic ICE candidate gathering for NAT traversal', 'Responsive on mobile and desktop'],
            secs: [
                ['Overview', 'A peer-to-peer video calling application with screen sharing, text chat, and room-based communication, powered by WebRTC and Socket.IO.', null],
                ['Highlights', 'Small app, hard problems: NAT traversal and connection state.', ['WebRTC peer connections with Socket.IO signalling', 'Room links that anyone can join from a browser', 'Screen share as a second video track', 'Graceful reconnection and ICE restart handling']],
            ],
            stack: ['React', 'WebRTC', 'Socket.IO', 'Node.js', 'TypeScript'],
        },
        'p-magic': {
            media: '6:40', log: [['event', 'Dec 2026', '18th contributor merged'],['version', 'Nov 2026', 'Folders & course structure']],
            crumb: 'Work / 05', kind: 'Next project', next: 'p-encrypt', nextTitle: '@anuragkmr_45/encrypt-decrypt',
            tags: ['Open source', 'Maintainer', '18+ contributors'],
            title: 'Magic Notes', sub: 'Collaborative note-taking for students',
            facts: [['Role', 'Project Lead & Maintainer'], ['Timeline', 'Ongoing'], ['Team', '18+ contributors'], ['Platform', 'Web']],
            tldr: ['Open-source project with 18+ contributors', 'Real-time collaboration using Firebase', 'Rich text editor with markdown support', 'Organized folder structure for courses', 'Offline support with sync on reconnect'],
            secs: [
                ['Overview', 'An open-source note-taking application for students with real-time collaboration, rich text editing, and cross-device sync.', null],
                ['Highlights', 'Built in the open, with a community around it.', ['TipTap rich text editor with markdown shortcuts', 'Firebase realtime sync across devices', 'Course and semester folder organization', 'Reviewing and merging community contributions every week']],
            ],
            stack: ['React', 'TypeScript', 'Firebase', 'TipTap'],
        },
        'p-encrypt': {
            media: '4:15', log: [['version', 'Jul 2026', 'v1.0 on npm'],['manual', 'Jul 2026', 'API reference (docs)']],
            crumb: 'Work / 06', kind: 'Next project', next: 'p-signage', nextTitle: 'Real-Time Digital Signage System',
            tags: ['npm package', 'Security', 'Zero deps'],
            title: '@anuragkmr_45/encrypt-decrypt', sub: 'Lightweight encryption utility for Node.js',
            facts: [['Role', 'Solo Developer'], ['Timeline', '2 weeks'], ['Team', 'Just me'], ['Platform', 'Node.js']],
            tldr: ['AES-256-GCM with authenticated encryption', 'Secure key derivation using PBKDF2', 'Simple encrypt/decrypt API', 'Full TypeScript type definitions', 'Zero external dependencies'],
            secs: [
                ['Overview', 'An npm package providing simple AES-256-GCM encryption and decryption with secure defaults, for protecting sensitive data in Node.js applications.', null],
                ['Highlights', 'Secure by default, hard to misuse.', ['Authenticated encryption prevents tampering', 'PBKDF2 key derivation with sane iteration counts', 'One-line encrypt and decrypt calls', 'Ships with complete TypeScript types']],
            ],
            stack: ['Node.js', 'TypeScript', 'crypto'],
        },
        'w-exam': {
            author: 'Engineer, Hexmon Technology', listen: '11:20',
            crumb: 'Writing / Case study', kind: 'Next read', next: 'w-sis', nextTitle: 'Building a Secure Student Information System from Scratch',
            tags: ['Case study', 'Performance', 'EdTech'],
            title: 'Scaling a University Exam Platform to 5000+ Concurrent Users', sub: 'What it takes to keep sub-100ms responses on the one day failure is not an option',
            facts: [['Type', 'Case study'], ['Read', '8 min'], ['Topics', 'Caching, load, reliability'], ['Project', 'University Online Exam Software']],
            tldr: ['Exam day concentrates a semester of traffic into hours', 'Caching strategy mattered more than raw compute', 'Auto-save turned outages into non-events', 'Three exam seasons, zero downtime'],
            secs: [
                ['The challenge', 'Thousands of students start within the same fifteen minutes, every answer saves continuously, and any failure becomes front-page news for the institution. The platform had to stay fast at exactly peak load.', null],
                ['The approach', 'Measure first, then cache aggressively and protect the write path.', ['Layered caching with Memcached and Redis for reads', 'Auto-save with reconnect recovery on the write path', 'Load-tested to 5,000+ concurrent sessions before the season', 'Query tuning to keep p95 under 100ms']],
                ['The result', 'Sub-100ms responses at peak, and zero downtime across three consecutive exam seasons.', null],
            ],
            stack: ['Node.js', 'PostgreSQL', 'Memcached', 'Redis'],
        },
        'w-sis': {
            author: 'Engineer, Hexmon Technology', listen: '9:45',
            crumb: 'Writing / Case study', kind: 'Next read', next: 'w-apis', nextTitle: 'Building Secure APIs with Rate Limiting and CSRF Protection',
            tags: ['Case study', 'Security', 'Enterprise'],
            title: 'Building a Secure Student Information System from Scratch', sub: 'Architecture decisions behind an enterprise-grade SIS at Hexmon Technology',
            facts: [['Type', 'Case study'], ['Read', '7 min'], ['Topics', 'Security, RBAC, testing'], ['Project', 'Hexmon SIS']],
            tldr: ['Security was designed in, not bolted on', 'Argon2, JWT and granular RBAC from day one', 'Rate limiting and CSRF validation on every route', 'A full API test suite with mocked JWTs'],
            secs: [
                ['The challenge', 'A student information system holds the most sensitive data a university has. The brief: build it from zero, enterprise-grade, with a small team.', null],
                ['The approach', 'Next.js 15 and PostgreSQL, with security controls treated as features.', ['Argon2 password hashing and JWT authentication', 'Granular RBAC mapped to real university roles', 'Upstash Redis rate limiting and CSRF token validation', 'Vitest API suites with mocked JWTs and database queries']],
                ['The result', 'A launched, production SIS that the institution runs on daily.', null],
            ],
            stack: ['Next.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Vitest'],
        },
        'w-apis': {
            author: 'Engineer, Hexmon Technology', listen: '8:30',
            crumb: 'Writing / Article', kind: 'Next read', next: 'w-offline', nextTitle: 'Offline-First Architecture: Lessons from a Digital Signage System',
            tags: ['Article', 'Security', 'Node.js'],
            title: 'Building Secure APIs with Rate Limiting and CSRF Protection', sub: 'A practical guide to protecting your Node.js backend',
            facts: [['Type', 'Article'], ['Read', '6 min'], ['Topics', 'Rate limiting, CSRF'], ['Level', 'Intermediate']],
            tldr: ['Rate limiting stops abuse before it reaches your logic', 'CSRF tokens protect state-changing routes', 'Redis makes distributed rate limiting simple', 'Secure defaults beat optional hardening'],
            secs: [
                ['Why it matters', 'Every public API is one script away from abuse. Rate limiting and CSRF protection are the two controls that pay for themselves first.', null],
                ['The playbook', 'Concrete patterns you can ship today.', ['Sliding-window rate limiting backed by Redis', 'CSRF token validation on every mutating route', 'Argon2 for credentials, JWTs for sessions', 'Testing security middleware like any other feature']],
            ],
            stack: ['Node.js', 'Redis', 'Express', 'Fastify'],
        },
        'w-offline': {
            author: 'Engineer, Hexmon Technology', listen: '12:05',
            crumb: 'Writing / Article', kind: 'Next read', next: 'w-webrtc', nextTitle: 'Real-time Communication with WebRTC: A Practical Guide',
            tags: ['Article', 'Architecture', 'Offline-first'],
            title: 'Offline-First Architecture: Lessons from a Digital Signage System', sub: 'Designing for networks that fail, from a system that could not',
            facts: [['Type', 'Article'], ['Read', '9 min'], ['Topics', 'Offline-first, sync'], ['Level', 'Advanced']],
            tldr: ['Design for disconnection as the normal case', 'Local-first storage makes networks an optimization', 'Resumable transfers beat retries', 'Conflicts need a policy, not hope'],
            secs: [
                ['The lesson', 'Signage players live on the worst networks imaginable. Treating offline as the default, not the exception, changed every design decision for the better.', null],
                ['The patterns', 'What actually worked in production.', ['SQLite as the source of truth on the device', 'Chunked, resumable downloads with integrity checks', 'Server-wins conflict resolution for schedule edits', 'Sync as a background process, never a blocker']],
            ],
            stack: ['Electron', 'SQLite', 'WebSockets'],
        },
        'w-webrtc': {
            author: 'Engineer, Hexmon Technology', listen: '9:58',
            crumb: 'Writing / Article', kind: 'Next read', next: 'w-exam', nextTitle: 'Scaling a University Exam Platform to 5000+ Concurrent Users',
            tags: ['Article', 'WebRTC', 'Real-time'],
            title: 'Real-time Communication with WebRTC: A Practical Guide', sub: 'Peer connections, signalling, and the parts the tutorials skip',
            facts: [['Type', 'Article'], ['Read', '7 min'], ['Topics', 'WebRTC, signalling'], ['Level', 'Intermediate']],
            tldr: ['WebRTC is peer-to-peer, but signalling needs a server', 'ICE handles NAT traversal, mostly', 'Connection state is a state machine, respect it', 'Screen share is just another track'],
            secs: [
                ['The mental model', 'WebRTC moves media directly between browsers, but the peers still need a way to find each other. That introduction, called signalling, is your job.', null],
                ['The practice', 'Lessons from building VidChat.', ['Socket.IO as a minimal signalling channel', 'Automatic ICE candidate gathering for NAT traversal', 'ICE restart for dropped connections', 'Adding screen sharing as a second video track']],
            ],
            stack: ['WebRTC', 'Socket.IO', 'TypeScript'],
        },
        'e-hexmon': {
            crumb: 'Experience / 01', kind: 'Next role', next: 'e-cars24', nextTitle: 'Software Developer Intern, CARS24',
            tags: ['Current', 'Engineer'],
            title: 'Engineer', sub: 'Hexmon Technology',
            facts: [['Period', '2024 — Present'], ['Company', 'Hexmon Technology'], ['Focus', 'Enterprise systems'], ['Mode', 'Full-time']],
            tldr: ['Architected and launched a Student Information System from zero', 'Owned API security end to end', 'Built the API test culture with Vitest'],
            secs: [
                ['What I do', 'Building and launching secure enterprise systems from the ground up as a founding engineer.', ['Architected and launched a comprehensive SIS using Next.js 15, TypeScript, Redux Toolkit, TanStack Query, Drizzle ORM, and PostgreSQL', 'API security with Upstash Redis rate limiting, CSRF token validation, Argon2 hashing, JWT auth, and granular RBAC', 'Comprehensive API test suites using Vitest with mocked JWTs and database queries', 'Real-time features with WebSockets and efficient caching strategies']],
            ],
            stack: ['Next.js', 'TypeScript', 'PostgreSQL', 'Redis', 'Drizzle ORM', 'Vitest'],
        },
        'e-cars24': {
            crumb: 'Experience / 02', kind: 'Next role', next: 'e-udbha', nextTitle: 'Full-Stack Mobile App Developer, UDBHA',
            tags: ['Internship', 'Marketplace'],
            title: 'Software Developer Intern', sub: 'CARS24',
            facts: [['Period', '2024'], ['Company', 'CARS24'], ['Focus', 'C2C marketplace'], ['Mode', 'Internship']],
            tldr: ['Shipped C2C Sell & Buy journeys on consumer and CRM platforms', 'Worked inside a large Nx monorepo', 'Improved real-time chat, wallet, and notifications at scale'],
            secs: [
                ['What I did', 'Contributed to C2C marketplace platforms serving millions of users.', ['Developed C2C Classified Sell & Buy journeys using React.js, Next.js, and Redux Toolkit', 'Integrated complex API flows and admin features within an Nx Workspace monorepo', 'Enhanced real-time chat, wallet, and notification systems across the Dealer App ecosystem', 'Collaborated with cross-functional teams to ship features at scale']],
            ],
            stack: ['React', 'Next.js', 'Redux Toolkit', 'TypeScript', 'Nx'],
        },
        'e-udbha': {
            crumb: 'Experience / 03', kind: 'Next role', next: 'e-hexmon', nextTitle: 'Engineer, Hexmon Technology',
            tags: ['Mobile', 'React Native'],
            title: 'Full-Stack Mobile App Developer', sub: 'UDBHA',
            facts: [['Period', '2023 — 2024'], ['Company', 'UDBHA'], ['Focus', 'Mobile apps'], ['Mode', 'Full-time']],
            tldr: ['Held a consistent 60 FPS in production apps', 'Shipped AES-256 encrypted data handling', 'Built the reusable component library the team still uses'],
            secs: [
                ['What I did', 'Built high-performance mobile applications with secure data handling.', ['Optimized app performance to a consistent 60 FPS using React and Redux', 'Firebase integration with AES-256 encryption for in-app data protection', 'Reusable component libraries that improved development velocity across the team']],
            ],
            stack: ['React Native', 'Redux', 'Firebase', 'AES-256'],
        },
    };
    const LOG_ICON = { version: 'v', deploy: '&#9632;', video: '&#9654;', manual: '&#182;', event: '&#9679;' };
    const logHTML = (log) => log ? `<div class="pg-log"><div class="pg-log-head"><small>Project log</small><div class="pg-log-filters">${['All', 'Versions', 'Deployments', 'Videos', 'Manuals', 'Events'].map((f, i) => `<em class="${i === 0 ? 'on' : ''}">${f}</em>`).join('')}</div></div>${log.map(([type, date, text]) => `<div class="pg-log-row"><i class="lt-${type}">${LOG_ICON[type] || '&#9679;'}</i><div><b>${text}</b><span>${type} &middot; ${date}</span></div></div>`).join('')}</div>` : '';
    const mediaHTML = (d) => d.media ? `<div class="pg-media"><div class="pg-media-anim"><i></i><i></i><i></i><i></i></div><span class="pg-badge-live">${d.tags[0]}</span><span class="pg-badge-plat">${d.facts[3][1]}</span><div class="pg-play"><b>&#9654;</b></div><div class="pg-media-meta"><small>Watch the walkthrough</small><span>${d.media}</span></div><span class="pg-yt">on YouTube</span></div>` : '';
    const listenHTML = (d) => d.listen ? `<div class="pg-listen"><div class="pg-play sm"><b>&#9654;</b></div><div class="pg-wave">${Array.from({ length: 28 }, (_, i) => `<i style="height:${6 + Math.round(14 * Math.abs(Math.sin(i * 1.7)))}px"></i>`).join('')}</div><div class="pg-listen-meta"><small>Listen to this article</small><span>${d.listen} &middot; 1&times;</span></div></div>` : '';
    const authorHTML = (d) => d.author ? `<div class="pg-author"><i>{a}</i><div><b>Anurag Kumar</b><span>${d.author}</span></div></div>` : '';
    function pageHTML(d) {
        const tldrLabel = d.listen ? 'Key takeaways' : 'TL;DR';
        const stackLabel = d.listen ? 'References & topics' : 'Built with';
        const toc = [[tldrLabel, 'pgsec-tldr'], ...d.secs.map((sc, i) => [sc[0], 'pgsec-' + i])];
        if (d.log) toc.push(['Project log', 'pgsec-log']);
        toc.push([stackLabel, 'pgsec-stack']);
        const railHTML = `<aside class="pg-rail"><div class="pg-panel"><small>Quick facts</small>${d.facts.map(([k, v]) => `<div class="pg-qr"><span>${k}</span><b>${v}</b></div>`).join('')}</div><div class="pg-panel"><small>On this page</small><nav class="pg-toc">${toc.map(([t, id]) => `<a data-toc="${id}">${t}</a>`).join('')}</nav></div></aside>`;
        return `<div class="pg">
 <div class="pg-top"><button class="pg-back" data-pg-close>&larr; Back</button><span class="pg-crumb">${d.crumb}</span></div>
 <div class="pg-body">
  ${mediaHTML(d)}
  ${authorHTML(d)}
  <div class="pg-tags">${d.tags.map((t) => `<em>${t}</em>`).join('')}</div>
  <h1 class="pg-title">${d.title}</h1>
  <p class="pg-sub">${d.sub}</p>
  ${listenHTML(d)}
  <div class="pg-cols">
   <div class="pg-main">
    <div class="pg-tldr" id="pgsec-tldr"><small>${tldrLabel}</small><ul>${d.tldr.map((t) => `<li>${t}</li>`).join('')}</ul></div>
    ${secHTML(d.secs)}
    ${d.log ? logHTML(d.log).replace('class="pg-log"', 'class="pg-log" id="pgsec-log"') : ''}
    <div class="pg-stack" id="pgsec-stack"><small>${stackLabel}</small><div class="chips">${d.stack.map((t) => `<em>${t}</em>`).join('')}</div></div>
   </div>
   ${railHTML}
  </div>
  <a class="pg-next" data-pg-next="${d.next}"><small>${d.kind}</small><b>${d.nextTitle} <i>&nearr;</i></b></a>
 </div>
</div>`;
    }
    let pageOpen = null;
    function openPage(id) {
        const d = PAGES[id]; if (!d || !pageEl) return;
        pageOpen = id;
        pageEl.innerHTML = pageHTML(d);
        pageEl.scrollTop = 0;
        sx.classList.add('paged');
        pageEl.setAttribute('aria-hidden', 'false');
        const rv = pageEl.querySelectorAll('.rv'); rv.forEach((el) => el.classList.add('in'));
    }
    function closePage() {
        pageOpen = null;
        sx.classList.remove('paged');
        pageEl.setAttribute('aria-hidden', 'true');
        pageEl.innerHTML = '';
    }
    /* ---------- card fly-through: work row lifts to centre, camera dives in, page opens ---------- */
    const viewEl = $('.sx-view');
    let flying = false;
    function flyIntoPage(el, id) {
        const d = PAGES[id];
        if (reduce || flying || !viewEl || !d) { openPage(id); return; }
        flying = true;
        const vr = viewEl.getBoundingClientRect(), er = el.getBoundingClientRect();
        const W = vr.width, H = vr.height;
        const cw = Math.min(W * 0.72, 340), ch = cw * 0.62;
        const x0 = er.left - vr.left, y0 = er.top - vr.top;
        const title = (el.querySelector('h3') || {}).textContent || '';
        const num = (el.querySelector('b') || {}).textContent || '';
        const fx = document.createElement('div');
        fx.className = 'zfx';
        fx.innerHTML = '<div class="zfx-dim"></div><div class="zfx-br l">{</div><div class="zfx-br r">}</div><div class="zfx-streaks"></div><div class="zfx-card"><small>' + num + '</small><b>' + title + '</b></div>';
        viewEl.appendChild(fx);
        const card = fx.querySelector('.zfx-card'), dim = fx.querySelector('.zfx-dim');
        const bl = fx.querySelector('.zfx-br.l'), br = fx.querySelector('.zfx-br.r'), st = fx.querySelector('.zfx-streaks');
        let streaks = '';
        for (let k = 0; k < 22; k++) { const a = k / 22 * Math.PI * 2; streaks += '<i data-a="' + a + '" data-r="' + (0.4 + ((k * 37) % 10) / 10) + '"></i>'; }
        st.innerHTML = streaks;
        const sl = st.querySelectorAll('i');
        card.style.width = cw + 'px'; card.style.height = ch + 'px';
        const cx1 = W / 2 - cw / 2, cy1 = H / 2 - ch / 2;
        const sx0 = er.width / cw, sy0 = er.height / ch;
        const T = 950, LIFT = 0.32, OPEN = 0.78;
        const t0 = performance.now(); let opened = false;
        const eo = (x) => 1 - Math.pow(1 - x, 3), ei = (x) => x * x * x;
        function frame(now) {
            const t = Math.min(1, (now - t0) / T);
            const lift = eo(Math.min(1, t / LIFT));
            const dv = ei(Math.max(0, (t - LIFT) / (1 - LIFT)));
            const x = x0 + (cx1 - x0) * lift, y = y0 + (cy1 - y0) * lift;
            const scx = sx0 + (1 - sx0) * lift, scy = sy0 + (1 - sy0) * lift;
            const zoom = Math.exp(Math.log(Math.max(W, H) / cw * 2.6) * dv);
            card.style.transform = 'translate(' + x + 'px,' + y + 'px) perspective(900px) rotateY(' + (-8 * lift * (1 - dv)) + 'deg) scale(' + (scx * zoom) + ',' + (scy * zoom) + ')';
            card.style.opacity = t > OPEN ? Math.max(0, 1 - (t - OPEN) / (1 - OPEN)) : 1;
            dim.style.opacity = lift * 0.85 * (t > OPEN ? Math.max(0, 1 - (t - OPEN) / (1 - OPEN)) : 1);
            const bo = lift * (1 - Math.max(0, (t - 0.85) / 0.15));
            bl.style.opacity = br.style.opacity = bo;
            bl.style.transform = 'translateX(' + (-dv * W * 0.55) + 'px)'; br.style.transform = 'translateX(' + (dv * W * 0.55) + 'px)';
            bl.style.filter = br.style.filter = 'blur(' + (dv * 8) + 'px)';
            sl.forEach((n) => { const a = +n.dataset.a, r = +n.dataset.r, dist = (40 + dv * Math.max(W, H) * 0.9) * r, len = 8 + dv * 220;
                n.style.width = len + 'px'; n.style.opacity = dv > 0.02 ? 0.55 * bo : 0;
                n.style.transform = 'translate(' + (W / 2 + Math.cos(a) * dist) + 'px,' + (H / 2 + Math.sin(a) * dist * 0.6) + 'px) rotate(' + a + 'rad)'; });
            if (t >= OPEN && !opened) { opened = true; openPage(id); }
            if (t < 1) requestAnimationFrame(frame); else { fx.remove(); flying = false; }
        }
        requestAnimationFrame(frame);
    }
    $$('[data-pg]').forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); if (el.classList.contains('row')) flyIntoPage(el, el.dataset.pg); else openPage(el.dataset.pg); }));
    if (pageEl) pageEl.addEventListener('click', (e) => {
        if (e.target.closest('[data-pg-close]')) { closePage(); return; }
        const tocLink = e.target.closest('[data-toc]');
        if (tocLink) { const tgt = pageEl.querySelector('#' + tocLink.dataset.toc); if (tgt) { const top = tgt.getBoundingClientRect().top - pageEl.getBoundingClientRect().top + pageEl.scrollTop - 90; pageEl.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' }); } return; }
        const n = e.target.closest('[data-pg-next]'); if (n) { openPage(n.dataset.pgNext); }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pageOpen) closePage(); });

    /* ---------- spotlight hover (from the current site) ---------- */
    $$('.row,.wrow,.sk,.aw,.scard').forEach((el) => el.addEventListener('mousemove', (e) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }));

    /* ---------- per-frame DOM scroll effects ---------- */
    const aboutFig = $('.about-fig img'), aboutBox = $('.about-grid'), sCards = $$('.scard'), mq = $('.marq-track');
    const heroPic = $('.hero-pic'), fly = $('.fly'), flyIn = $('.fly-in'), flyBg = $('.fly-bg'), slotFig = $('.about-fig');
    // portrait flight: the hero portrait travels into the about card, so the image shows exactly once
    function flyUpdate() {
        if (!heroPic || !fly || !slotFig || !aboutFig) return;
        const rV = view.getBoundingClientRect(), rS = slotFig.getBoundingClientRect();
        let p = clamp((rV.bottom - rS.top) / (rV.height * .72));
        // mobile: tie the flight to scroll from the very first pixel, so the portrait glides
        // out of the hero with no pop-in (the slot only enters view much later)
        if (mobile) {
            const slotDoc = rS.top - rV.top + sc.scrollTop;
            p = clamp(sc.scrollTop / Math.max(1, slotDoc - rV.height * .28));
        }
        const landed = p >= .985, air = p > 0 && !landed;
        sx.classList.toggle('flying', p > 0);
        aboutFig.style.opacity = landed ? '1' : '0';
        if (!air) { fly.style.opacity = '0'; return; }
        const rH = heroPic.getBoundingClientRect();
        // shrink into a card first (over the first 45% of the travel), then travel as a card,
        // so every mid-scroll position reads intentional instead of a huge image covering the screen
        const tS = clamp(p / (mobile ? .26 : .15)), eS = tS * tS * (3 - 2 * tS);
        const e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        // travel as a SMALL card (half the slot size) for the whole journey, then grow
        // into the slot only at the very end, per the user's ask to keep it minimized
        const tG = clamp((p - .82) / .18), eG = tG * tG * (3 - 2 * tG);
        const wT = rS.width * lerp(.5, 1, eG), hT = rS.height * lerp(.5, 1, eG);
        const w = lerp(rH.width, wT, eS), h = lerp(rH.height, hT, eS);
        // keep the travel path inside the visible band: as the hero scrolls off, its live
        // rect goes negative, which would pin the card to the top bar; clamp it instead
        const x0 = rH.left + (rH.width - w) / 2;
        const y0 = clamp(rH.top + (rH.height - h) * .55, 96, rV.height * .34);
        const x = lerp(x0, rS.left, e) - rV.left, y = lerp(y0, rS.top, e) - rV.top;
        fly.style.opacity = '1';
        fly.style.transform = `translate(${x}px,${y}px) rotate(${reduce ? 0 : -5 * (1 - e)}deg)`;
        fly.style.width = w + 'px';
        fly.style.height = h + 'px';
        flyIn.style.borderRadius = (6 + 16 * eS) + 'px';
        flyBg.style.opacity = clamp((eS - .3) / .7);
    }
    let mqX = 0, lastS = 0;
    function domFx(dt) {
        const s = sc.scrollTop, vh = view.clientHeight;
        // marquee: autoplay + scroll velocity
        if (mq) { const half = mq.scrollWidth / 2; mqX -= (reduce ? 0 : 0.7) + Math.min(14, Math.abs(s - lastS) * 0.5); if (-mqX >= half) mqX += half; mq.style.transform = `translateX(${mqX}px)`; }
        lastS = s;
        // about fig reveal
        if (aboutFig) {
            const r = aboutBox.getBoundingClientRect(), vr = view.getBoundingClientRect();
            const p = clamp((vr.bottom - r.top - vh * .1) / (vh * .75));
            aboutFig.style.transform = `scale(${1 + .1 * (1 - p)})`;
            aboutFig.style.filter = `grayscale(${.5 * (1 - p)}) contrast(1.03)`;
            // scrub words
            if (scrubWords.length) {
                const sr = scrub.getBoundingClientRect();
                const pr = clamp((vr.bottom - sr.top - vh * .12) / (vh * .55 + sr.height * .4));
                const n = Math.floor(pr * (scrubWords.length + 1));
                scrubWords.forEach((w, i) => w.classList.toggle('on', i < n));
            }
        }
        flyUpdate();
        // stacking cards
        if (sCards.length) {
            const vr = view.getBoundingClientRect(); const topStick = mobile ? 76 : 96;
            sCards.forEach((c, i) => {
                let cover = 0;
                for (let j = i + 1; j < sCards.length; j++) { const rj = sCards[j].getBoundingClientRect(); const stuckJ = topStick; cover += clamp(1 - (rj.top - vr.top - stuckJ) / (sCards[j].offsetHeight * .9)); }
                const sc_ = 1 - Math.min(.12, cover * .045);
                c.style.transform = `scale(${sc_})`; c.style.filter = `brightness(${1 - Math.min(.35, cover * .12)})`;
            });
        }
    }

    /* ---------- boot ---------- */
    measure();
    if (glOK) { buildScene(); sizeGL(); }
    const ro = new ResizeObserver(() => measure()); ro.observe(view); cleanups.push(() => ro.disconnect());
    requestAnimationFrame(() => requestAnimationFrame(() => { sx.classList.add('ready'); lensPrep(); }));
    setTimeout(() => { cache(); moveInd(); lensPrep(); }, 600);
    setTimeout(() => { cache(); moveInd(); }, 2600);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { cache(); moveInd(); lensPrep(); });
    let last = performance.now();
    const loop = (now) => {
        if (!alive) return; const dt = Math.min(.05, (now - last) / 1000); last = now;
        applyTheme(dt); updateNav(); domFx(dt); drawLens(); frame(now, dt);
        requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    // expose for tests
    sx.__api = { go, sc, get glOK() { return glOK; } };
    return () => { alive = false; cleanups.forEach((f) => f()); if (renderer) renderer.dispose(); };
}
