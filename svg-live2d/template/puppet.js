// Vector puppet engine. Every frame moves the points of every path and writes them back: the browser draws every stroke again,
// so lines keep their width and nothing is stretched as a picture. Clip paths, mask shapes, user-space gradients and patterns
// are carried by the part that uses them, so nothing slides out of its window. All character-specific numbers are in rig.config.js.
const NS = 'http://www.w3.org/2000/svg', D = Math.PI / 180, TAU = 2 * Math.PI;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { const k = clamp((x - a) / (b - a)); return k * k * (3 - 2 * k); };
const rot = (x, y, a, cx, cy) => { const c = Math.cos(a), s = Math.sin(a); return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]; };

// ---- path data: any SVG path -> absolute M L C Q Z (arcs become cubics, S/T become C/Q) ----
function a2c(x1, y1, rx, ry, ang, fa, fs, x2, y2) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return [[x1, y1, x2, y2, x2, y2]];
  rx = Math.abs(rx); ry = Math.abs(ry); const phi = ang * D, cs = Math.cos(phi), sn = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, xp = cs * dx + sn * dy, yp = -sn * dx + cs * dy;
  const lam = xp * xp / (rx * rx) + yp * yp / (ry * ry); if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp, den = rx * rx * yp * yp + ry * ry * xp * xp;
  let co = Math.sqrt(Math.max(0, num / den)); if (fa === fs) co = -co;
  const cxp = co * rx * yp / ry, cyp = -co * ry * xp / rx, cx = cs * cxp - sn * cyp + (x1 + x2) / 2, cy = sn * cxp + cs * cyp + (y1 + y2) / 2;
  const ang2 = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang2(1, 0, (xp - cxp) / rx, (yp - cyp) / ry); let dt = ang2((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!fs && dt > 0) dt -= TAU; if (fs && dt < 0) dt += TAU;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2))), d = dt / n, k = 4 / 3 * Math.tan(d / 4), out = [];
  const map = (ux, uy) => [cx + cs * rx * ux - sn * ry * uy, cy + sn * rx * ux + cs * ry * uy];
  for (let i = 0; i < n; i++) {
    const a1 = t1 + i * d, a2 = a1 + d, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2);
    out.push([...map(c1 - k * s1, s1 + k * c1), ...map(c2 + k * s2, s2 - k * c2), ...map(c2, s2)]);
  }
  return out;
}
function parse(d) {
  const tok = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || [], segs = [];
  let i = 0, cmd = '', x = 0, y = 0, sx = 0, sy = 0, lc = null, lq = null;
  const num = () => +tok[i++], isNum = () => i < tok.length && !/^[A-Za-z]$/.test(tok[i]);
  const flag = () => { const t = tok[i]; if (t.length > 1 && /^[01]/.test(t)) { tok[i] = t.slice(1); return +t[0]; } i++; return +t; };
  while (i < tok.length) {
    if (/^[A-Za-z]$/.test(tok[i])) cmd = tok[i++]; else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase(), ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { segs.push(['Z']); x = sx; y = sy; lc = lq = null; continue; }
    if (C === 'M') { x = ox + num(); y = oy + num(); sx = x; sy = y; segs.push(['M', x, y]); cmd = rel ? 'l' : 'L'; lc = lq = null; continue; }
    if (C === 'L') { x = ox + num(); y = oy + num(); segs.push(['L', x, y]); lc = lq = null; }
    else if (C === 'H') { x = ox + num(); segs.push(['L', x, y]); lc = lq = null; }
    else if (C === 'V') { y = oy + num(); segs.push(['L', x, y]); lc = lq = null; }
    else if (C === 'C') { const a = [ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num()]; segs.push(['C', ...a]); lc = [a[2], a[3]]; lq = null; x = a[4]; y = a[5]; }
    else if (C === 'S') { const c1 = lc ? [2 * x - lc[0], 2 * y - lc[1]] : [x, y], a = [ox + num(), oy + num(), ox + num(), oy + num()]; segs.push(['C', ...c1, ...a]); lc = [a[0], a[1]]; lq = null; x = a[2]; y = a[3]; }
    else if (C === 'Q') { const a = [ox + num(), oy + num(), ox + num(), oy + num()]; segs.push(['Q', ...a]); lq = [a[0], a[1]]; lc = null; x = a[2]; y = a[3]; }
    else if (C === 'T') { const c1 = lq ? [2 * x - lq[0], 2 * y - lq[1]] : [x, y], a = [ox + num(), oy + num()]; segs.push(['Q', ...c1, ...a]); lq = c1; lc = null; x = a[0]; y = a[1]; }
    else if (C === 'A') { const rx = num(), ry = num(), an = num(), fa = flag(), fs = flag(), x2 = ox + num(), y2 = oy + num(); for (const c of a2c(x, y, rx, ry, an, fa, fs, x2, y2)) segs.push(['C', ...c]); x = x2; y = y2; lc = lq = null; }
    if (!isNum() && i < tok.length && !/^[A-Za-z]$/.test(tok[i])) i++;
  }
  return segs;
}
const build = (segs, f) => segs.map(s => { if (s[0] === 'Z') return 'Z'; let o = s[0]; for (let k = 1; k < s.length; k += 2) { const p = f(s[k], s[k + 1]); o += p[0].toFixed(2) + ',' + p[1].toFixed(2) + ' '; } return o; }).join('');


const MLS_A = 1.5;

// makePuppet(svgRoot, cfg) -> draw(st). cfg = rig.config.js. st: { t, beat, blink (scanned eyes), blink2 (keyframed eye), mouth 0..1, gaze [x, y], amp }
export function makePuppet(svg, cfg) {
  const [CW, CH] = cfg.canvas, EYC = cfg.eyes || {};
  const $ = id => svg.querySelector('#' + CSS.escape(id));
  // an eye drawn with SMIL open/shut keyframes (animate[data-blink]): read the two keyframes of every lid shape, then drop the SMIL
  const KEYED = new Map(), TOKS = /[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:e[-+]?\d+)?|[a-z]/gi;
  for (const an of svg.querySelectorAll('animate[data-blink]')) {
    const v = an.getAttribute('values').split(';'), from = v[+an.dataset.openIndex].match(TOKS), to = v[+an.dataset.shutIndex].match(TOKS);
    if (from.length !== to.length) continue;
    const tg = { name: an.getAttribute('attributeName'), startAt: +(an.dataset.blinkStart || 0), from: from.map(x => isNaN(+x) ? x : +x), to: to.map(Number) };
    (KEYED.get(an.parentElement) || KEYED.set(an.parentElement, []).get(an.parentElement)).push(tg);
  }
  const lerpTarget = (tg, k) => { const ph = clamp((k - tg.startAt) / (1 - tg.startAt)); return tg.from.map((a, i) => typeof a === 'string' ? a : a + (tg.to[i] - a) * ph); };
  svg.querySelectorAll('animate, animateTransform, set').forEach(a => a.remove());
  for (const [id, disp] of Object.entries(EYC.show || {})) { const e = svg.getElementById(id); if (e) { e.style.display = disp; e.removeAttribute('display'); } }
  // eyes, lashes and brows stay on top of everything: drop masks that cut them out under the hair (eye-opening clips stay)
  if (EYC.unmask) { const re = new RegExp(EYC.unmask); for (const el of svg.querySelectorAll('#eyes, #eyes *')) if (re.test(el.getAttribute('mask') || '')) el.removeAttribute('mask'); }
  const LAYERS = [...svg.children].filter(e => e.tagName === 'g');
  const items = [], owned = new Set();
  const subOf = (el, g) => { let s = el; while (s.parentElement && s.parentElement !== g && s !== g) s = s.parentElement; return s; };
  for (const g of LAYERS) for (const el of g.querySelectorAll('path')) { owned.add(el); items.push({ el, layer: g.id, sub: subOf(el, g).id, segs: parse(el.getAttribute('d')) }); }
  // clip paths / masks: their own shapes move with the element that uses them (strand clips with the strand, others with the layer)
  const refId = v => (v && v.match(/url\(#([^)]+)\)/) || [])[1];
  const claim = (target, layer, sub, seen = new Set()) => {
    if (!target || seen.has(target)) return; seen.add(target);
    if (target.getAttribute('clipPathUnits') === 'objectBoundingBox' || target.getAttribute('maskContentUnits') === 'objectBoundingBox') return;
    for (const el of target.querySelectorAll('path')) if (!owned.has(el)) { owned.add(el); items.push({ el, layer, sub, segs: parse(el.getAttribute('d')) }); }
    for (const el of [target, ...target.querySelectorAll('*')]) for (const a of ['clip-path', 'mask']) claim(svg.getElementById(refId(el.getAttribute(a))), layer, sub, seen);
  };
  const gradRefs = [];
  for (const g of LAYERS) for (const el of [g, ...g.querySelectorAll('*')]) {
    const s = subOf(el, g), sub = s.hasAttribute && s.hasAttribute('data-spine') ? s.id : '__clip';
    for (const a of ['clip-path', 'mask']) claim(svg.getElementById(refId(el.getAttribute(a))), g.id, sub);
    for (const a of ['fill', 'stroke']) { const gr = svg.getElementById(refId(el.getAttribute(a))); if (gr && gr.getAttribute('gradientUnits') === 'userSpaceOnUse' && !gradRefs.some(r => r.gr === gr)) gradRefs.push({ gr, layer: g.id, sub: s.hasAttribute('data-spine') ? s.id : subOf(el, g).id }); }
  }
  // user-space gradients: their anchor points ride along as a two-point "path"
  for (const { gr, layer, sub } of gradRefs) {
    const lin = gr.tagName === 'linearGradient', keys = lin ? ['x1', 'y1', 'x2', 'y2'] : ['cx', 'cy', 'fx', 'fy'];
    const v = keys.map(k => gr.hasAttribute(k) ? +gr.getAttribute(k) : NaN); if (!lin) { if (isNaN(v[2])) v[2] = v[0]; if (isNaN(v[3])) v[3] = v[1]; }
    if (v.some(isNaN)) continue;
    items.push({ grad: gr, keys, layer, sub, segs: [['M', v[0], v[1]], ['L', v[2], v[3]]] });
  }

  // ---- scanned eyes (eye_whites + upper_lashes): per column, the lower edge of the upper lash and the bottom of the white; one entry per eye ----
  const EYE = []; let lidPath = null, balls = null;
  if ($('eye_whites') && $('upper_lashes')) {
    const whites = [...$('eye_whites').querySelectorAll('path')], lashes = [...$('upper_lashes').querySelectorAll('path')];
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const cg = cv.getContext('2d', { willReadFrequently: true });
    for (const w of whites) cg.fill(new Path2D(w.getAttribute('d')));
    const px = cg.getImageData(0, 0, CW, CH).data, solid = (x, y) => px[(y * CW + x) * 4 + 3] > 128;
    cg.clearRect(0, 0, CW, CH); for (const l of lashes) cg.fill(new Path2D(l.getAttribute('d')));
    const lx = cg.getImageData(0, 0, CW, CH).data, lash = (x, y) => lx[(y * CW + x) * 4 + 3] > 128;
    const smooth = (a, r) => { const n = a.length, o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, k = 0; for (let j = -r; j <= r; j++) { s += a[clamp(i + j, 0, n - 1)]; k++; } o[i] = s / k; } return o; };
    // group the whites into eyes by horizontal gaps
    const boxes = whites.map(w => w.getBBox()).filter(b => b.width > 2).sort((a, b) => a.x - b.x), groups = [];
    for (const b of boxes) { const g = groups[groups.length - 1]; if (g && b.x < g.x1 + 15) { g.x1 = Math.max(g.x1, b.x + b.width); g.y0 = Math.min(g.y0, b.y); g.y1 = Math.max(g.y1, b.y + b.height); } else groups.push({ x0: b.x, x1: b.x + b.width, y0: b.y, y1: b.y + b.height }); }
    for (const G of groups) {
      const EX0 = Math.floor(G.x0) - 4, EX1 = Math.ceil(G.x1) + 4, EY0 = Math.floor(G.y0) - 40, EY1 = Math.ceil(G.y1) + 12;
      const cols = []; for (let x = EX0; x < EX1; x++) { let t = -1, b = -1; for (let y = EY0; y < EY1; y++) if (solid(x, y)) { if (t < 0) t = y; b = y; } if (t >= 0) { let u = t; while (u < b && lash(x, u)) u++; cols.push([x, u, b]); } }
      if (!cols.length) continue;
      const x0 = cols[0][0], x1 = cols[cols.length - 1][0], n = x1 - x0 + 1, top = new Float32Array(n), bot = new Float32Array(n);
      for (const [x, t, b] of cols) { top[x - x0] = t; bot[x - x0] = b; }
      for (let i = 1; i < n; i++) if (!top[i]) { top[i] = top[i - 1]; bot[i] = bot[i - 1]; }
      const lb = smooth(top, 2), bo = smooth(bot, 2);
      const th = []; for (let i = 0; i < n; i += 2) { const x = x0 + i, yb = Math.round(lb[i]); let y = yb; while (y > EY0 && lash(x, y - 1)) y--; if (yb - y > 2) th.push(yb - y); }
      th.sort((a, b) => a - b); const T = th[Math.floor(th.length * .45)] || 5;
      const gaps = [...bo].map((b, i) => b - lb[i]).sort((a, b) => a - b), drop = gaps[Math.floor(gaps.length * .5)] * .62;
      EYE.push({ x0, x1, lb, bot: bo, drop, T, cx: (x0 + x1) / 2, hw: (x1 - x0) / 2, EY0, EY1 });
    }
    // clip: the eyeballs show only between the lids; irises and highlights stay inside the whites
    const defs = document.createElementNS(NS, 'defs'); svg.insertBefore(defs, svg.firstChild);
    const mkClip = id => { const c = document.createElementNS(NS, 'clipPath'); c.id = id; defs.appendChild(c); return c; };
    const lidClip = mkClip('lidClip'); lidPath = document.createElementNS(NS, 'path'); lidClip.appendChild(lidPath);
    const whiteClip = mkClip('whiteClip'); for (const w of whites) { const u = document.createElementNS(NS, 'path'); u.setAttribute('d', w.getAttribute('d')); whiteClip.appendChild(u); items.push({ el: u, layer: 'eyes', sub: 'eye_whites', segs: parse(u.getAttribute('d')) }); }
    balls = document.createElementNS(NS, 'g'); $('eyes').insertBefore(balls, $('eye_whites'));
    balls.appendChild($('eye_whites')); const inner = document.createElementNS(NS, 'g'); inner.setAttribute('clip-path', 'url(#whiteClip)'); balls.appendChild(inner);
    for (const id of ['irises_pupils', 'eye_highlights']) if ($(id)) inner.appendChild($(id));
  }
  const eyeAt = x => EYE.reduce((a, E) => !a || Math.abs(x - E.cx) < Math.abs(x - a.cx) ? E : a, null);

  // ---- single strands (groups with data-spine): bend along the spine, skin the strand to it with rigid MLS ----
  const AMP = cfg.strands || {}, STR = {}; let si = 0; const M = 64;
  for (const g of svg.querySelectorAll('[data-spine]')) {
    if (!(g.id in AMP)) continue;
    const raw = g.getAttribute('data-spine').trim().split(/\s+/).map(p => p.split(',').map(Number)), Q = [raw[0], ...raw, raw[raw.length - 1]], sp = [];
    for (let i = 1; i < Q.length - 2; i++) for (let k = 0; k < 24; k++) { const t = k / 24, a = Q[i - 1], b = Q[i], c = Q[i + 1], d = Q[i + 2];
      sp.push([0, 1].map(j => .5 * (2 * b[j] + (-a[j] + c[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (-a[j] + 3 * b[j] - 3 * c[j] + d[j]) * t * t * t))); }
    sp.push(raw[raw.length - 1]);
    const cum = [0]; for (let i = 1; i < sp.length; i++) cum.push(cum[i - 1] + Math.hypot(sp[i][0] - sp[i - 1][0], sp[i][1] - sp[i - 1][1]));
    const L = cum[cum.length - 1] || 1;
    const at = u => { const d = clamp(u) * L; let lo = 1, hi = sp.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < d) lo = mid + 1; else hi = mid; } const i = lo, f = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [sp[i - 1][0] + (sp[i][0] - sp[i - 1][0]) * f, sp[i - 1][1] + (sp[i][1] - sp[i - 1][1]) * f]; };
    const P = []; for (let m = 0; m <= M; m++) P.push(at(m / M));
    const A0 = new Float32Array(M + 1); for (let m = 0; m <= M; m++) { const a = P[Math.min(m, M - 1)], b = P[Math.min(m, M - 1) + 1]; let v = Math.atan2(b[1] - a[1], b[0] - a[0]); if (m) { while (v - A0[m - 1] > Math.PI) v -= TAU; while (v - A0[m - 1] < -Math.PI) v += TAU; } A0[m] = v; }
    STR[g.id] = { amp: AMP[g.id], ph: 1.7 * si++, P, L, A0, unf: AMP[g.id] >= 11 ? .42 : .26, C: new Float32Array((M + 1) * 2), TH: new Float32Array(M + 1) };
  }
  const at = (E, a, x) => a[clamp(Math.round(x) - E.x0, 0, a.length - 1)];
  const MC = cfg.mouth || {}, ub = $('upper_lip') ? $('upper_lip').getBBox() : null;
  const MTOP = ub ? ub.y + ub.height * (MC.foldFrom ?? .55) : 0, MCX = ub ? ub.x + ub.width / 2 : 0, MHW = ub ? ub.width / 2 : 1;
  // user-space patterns (woven textures): each element gets its own copy, carried each frame by the local affine of its part
  const PATS = [];
  for (const g of LAYERS) for (const el of [g, ...g.querySelectorAll('*')]) {
    const pat = svg.getElementById(refId(el.getAttribute('fill'))); if (!pat || pat.tagName !== 'pattern' || pat.getAttribute('patternUnits') !== 'userSpaceOnUse') continue;
    const cp = pat.cloneNode(true); cp.id = pat.id + '_m' + PATS.length; pat.parentNode.appendChild(cp); el.setAttribute('fill', `url(#${cp.id})`);
    const bb = el.getBBox(); PATS.push({ pat: cp, layer: g.id, sub: subOf(el, g).id, cx: bb.x + bb.width / 2, cy: bb.y + bb.height / 2 });
  }
  for (const it of items) if (it.el) {
    if (it.el.dataset && it.el.dataset.dangle) it.dangle = it.el.dataset.dangle;          // laces hanging from a knot
    const tgs = KEYED.get(it.el); if (tgs) { it.keyD = tgs.find(g => g.name === 'd'); it.keyO = tgs.find(g => g.name === 'opacity'); }
    if (EYC.gaze2 && it.el.closest(EYC.gaze2)) it.gaze2 = true;
  }
  const write = (it, f) => {
    if (it.grad) { const p = f(it.segs[0][1], it.segs[0][2]), q = f(it.segs[1][1], it.segs[1][2]); [p[0], p[1], q[0], q[1]].forEach((v, i) => it.grad.setAttribute(it.keys[i], v.toFixed(2))); return; }
    it.el.setAttribute('d', build(it.segs, f));
  };
  const BC = cfg.body, HC = cfg.head, HR = cfg.hair, SK = cfg.skirt, NB = cfg.neckBlend;

  return function draw(st) {
    const t = st.t, A = st.amp ?? 1, B = st.beat || 4 / 3, k = clamp(st.blink || 0), k2 = clamp(st.blink2 || 0), m = clamp(st.mouth ?? 1), gz = st.gaze || [0, 0];
    const bph = TAU * t / B, d = (1 - Math.cos(bph)) / 2, Om = TAU * t / (2 * B);
    const sway = Math.sin(Om), late = Math.sin(Om - .9);
    // body: anchored where it touches the floor; a small dip and rebound on the beat
    const [AX, AY] = BC.anchor, sx = 1 + BC.sx * A * d, sy = 1 - BC.sy * A * d, dy = BC.dy * A * d;
    const body = (x, y) => [AX + (x - AX) * sx, AY + (y - AY) * sy + dy * ss(AY, BC.topY, y)];
    // head: turns about the neck and nods on the beat
    const [NX, NY] = HC.pivot, n0 = body(NX, NY), ha = A * HC.swayDeg * D * sway, nod = A * HC.nod * d;
    const head = (x, y) => { const r = rot(x, y, ha, NX, NY); return [r[0] + n0[0] - NX, r[1] + n0[1] - NY + nod * ss(HC.nodRange[0], HC.nodRange[1], y)]; };
    const neck = (x, y) => { const h = head(x, y), b = body(x, y), w = ss(NB[0], NB[1], y); return [h[0] + (b[0] - h[0]) * w, h[1] + (b[1] - h[1]) * w]; };
    // the hair mass: on the head at the top, resting partly on the back lower down, lagging the head a little
    const hair = (x, y) => { const h = head(x, y), b = body(x, y), f = HR.rest * ss(HR.blend[0], HR.blend[1], y), lag = A * HR.lag * ss(HR.lagRange[0], HR.lagRange[1], y) * late; return [h[0] + (b[0] - h[0]) * f - lag, h[1] + (b[1] - h[1]) * f]; };
    const BASE = { static: (x, y) => [x, y], body, neck, head, hair };
    const flutter = F => { const on = BASE[F.on || 'head'], a = A * F.deg * D * Math.sin(bph + F.phase); return (x, y) => { const p = on(x, y), c = on(F.center[0], F.center[1]); return rot(p[0], p[1], a, c[0], c[1]); }; };
    // arms: each turns a little about its shoulder; the hand also wags about the wrist
    const ARM = (cfg.arms || []).map(R => { const a = A * R.deg * D * Math.sin(Om + R.phase), w = (R.sign ?? 1) * A * R.handDeg * D * Math.sin(bph + R.handPhase); const arm = (x, y) => body(...rot(x, y, a, R.shoulder[0], R.shoulder[1])); return { arm, hand: (x, y) => arm(...rot(x, y, w, R.wrist[0], R.wrist[1])) }; });
    // the skirt: hangs from the waist; the hem swings a beat late and flares a little on each bounce
    const skirt = SK ? (x, y) => {
      const w = ss(SK.waistY, SK.hemY, y), sw = A * SK.sway * Math.pow(w, 1.4) * Math.sin(Om - .8), fl = 1 + SK.flare * A * w * Math.sin(bph - 1.2);
      return body(SK.cx + (x - SK.cx) * fl + sw, y + A * SK.lift * w * Math.sin(bph - 1.5));
    } : body;
    // a lace hanging from its knot: turns about the knot, more and later further down, so it whips like a string
    const dangle = which => { const K = cfg.dangles[which]; return (x, y) => { const dd = Math.hypot(x - K.knot[0], y - K.knot[1]), a = A * K.deg * D * ss(0, K.reach, dd) * Math.sin(2 * Om - dd / K.wave - K.phase); return body(...rot(x, y, a, K.knot[0], K.knot[1])); }; };
    const FN = {};
    for (const [id, kind] of Object.entries(cfg.layers || {})) {
      const [name, arg] = kind.split(':');
      FN[id] = name === 'arm' ? ARM[+arg].arm : name === 'hand' ? ARM[+arg].hand : name === 'flutter' ? flutter(cfg.flutters[arg]) : name === 'skirt' ? skirt : BASE[name] || body;
    }
    // blink of the scanned eye(s): the upper lash comes down as one piece onto where the lids meet; the lower lash rises a little
    const inEye = (E, x, y) => x > E.x0 - 30 && x < E.x1 + 30 && y > E.EY0 - 25 && y < E.EY1 + 15;
    const lid = (x, y) => {
      const E = eyeAt(x); if (!E || !inEye(E, x, y)) return [x, y];
      const l = at(E, E.lb, clamp(x, E.x0, E.x1)), h = l - y, T = E.T;
      const h2 = h <= 0 ? h * (1 - .3 * k) : h <= T ? h * (1 - .2 * k) : T * (1 - .2 * k) + (h - T);
      const e = clamp(Math.abs(x - E.cx) / E.hw, 0, 1), bend = k * 2 * e * e;
      if (h < 0) {
        const xx = clamp(x, E.x0, E.x1), bo = at(E, E.bot, xx), up = l + k * E.drop, dn = bo - k * (bo - l - E.drop);
        const y2 = bo - l > 2 && y <= bo ? up + (y - l) / (bo - l) * (dn - up) : Math.max(up, dn) + (y - Math.max(bo, l)) * (1 - .5 * k);
        return [x, y2 + bend];
      }
      return [x, l + k * E.drop - h2 + bend];
    };
    const low = (x, y) => { const E = eyeAt(x); if (!E || !inEye(E, x, y)) return [x, y]; const xx = clamp(x, E.x0, E.x1); return [x, y - k * .85 * (at(E, E.bot, xx) - at(E, E.lb, xx) - E.drop)]; };
    // mouth: below the upper lip line the opening folds up, most in the middle, the corners stay where they are
    const MO = (x, y) => { const e = 1 - Math.pow(clamp(Math.abs(x - MCX) / (MHW + (MC.corners ?? 2))), 2), s = 1 - (1 - m) * .85 * e; return head(x, y > MTOP ? MTOP + (y - MTOP) * s : y); };
    const browK = x => { const left = x <= (EYC.browSplitX ?? -1e9); return (EYC.browBlink2Side === 'left') === left ? k2 : k; };
    const SUB = {
      upper_lashes: (x, y) => head(...lid(x, y)), lower_lashes: (x, y) => head(...low(x, y)),
      eyebrows: (x, y) => head(x, y + 1.5 * browK(x)),
      irises_pupils: (x, y) => head(x + gz[0], y + gz[1]), eye_highlights: (x, y) => head(x + gz[0], y + gz[1]),
      oral_cavity: MO, tongue: MO, lower_lip: MO,
    };
    for (const S of Object.values(STR)) {      // each strand's bent spine for this frame
      const amp = A * S.amp * D, m0 = Math.round(.3 * M);
      for (let j = 0; j <= M; j++) {
        const u = j / M;
        let th = amp * (.8 * Math.pow(u, 1.2) * Math.sin(Om - 2.4 * u - S.ph) + .45 * Math.pow(u, 2.2) * Math.sin(2 * Om - 5 * u + S.ph * 1.3) + .35 * Math.pow(u, 3) * Math.sin(3 * Om - 8 * u + S.ph * .7));
        const open = S.unf * A * (.5 + .5 * Math.sin(Om - 2.6 * u - S.ph * .8)) * ss(.3, .7, u);
        th -= (S.A0[j] - S.A0[m0]) * open; S.TH[j] = th;
      }
      S.C[0] = S.P[0][0]; S.C[1] = S.P[0][1];
      for (let j = 0; j < M; j++) { const dx = S.P[j + 1][0] - S.P[j][0], dy = S.P[j + 1][1] - S.P[j][1], a = (S.TH[j] + S.TH[j + 1]) / 2, c = Math.cos(a), sn = Math.sin(a); S.C[2 * j + 2] = S.C[2 * j] + dx * c - dy * sn; S.C[2 * j + 3] = S.C[2 * j + 1] + dx * sn + dy * c; }
    }
    for (const it of items) {
      const S = STR[it.sub], base = FN[it.layer] || body;
      if (S) {
        // rigid moving least squares: spine samples are handles (rest P -> bent C); every point takes the best rotation + shift of the nearby handles
        write(it, (x, y) => {
          let sw = 0, px = 0, py = 0, qx = 0, qy = 0;
          for (let j = 0; j <= M; j += 2) { const dx = S.P[j][0] - x, dy = S.P[j][1] - y, w = 1 / Math.pow(dx * dx + dy * dy + 4, MLS_A); sw += w; px += w * S.P[j][0]; py += w * S.P[j][1]; qx += w * S.C[2 * j]; qy += w * S.C[2 * j + 1]; }
          px /= sw; py /= sw; qx /= sw; qy /= sw; let c1 = 0, s1 = 0;
          for (let j = 0; j <= M; j += 2) { const dx = S.P[j][0] - x, dy = S.P[j][1] - y, w = 1 / Math.pow(dx * dx + dy * dy + 4, MLS_A), ax = S.P[j][0] - px, ay = S.P[j][1] - py, bx = S.C[2 * j] - qx, by = S.C[2 * j + 1] - qy; c1 += w * (ax * bx + ay * by); s1 += w * (ax * by - ay * bx); }
          const l = Math.hypot(c1, s1) || 1, co = c1 / l, si = s1 / l, vx = x - px, vy = y - py;
          return base(qx + vx * co - vy * si, qy + vx * si + vy * co);
        });
        continue;
      }
      if (it.keyO) it.el.setAttribute('opacity', lerpTarget(it.keyO, k2)[0].toFixed(3));
      if (it.keyD) { it.segs = parse(lerpTarget(it.keyD, k2).join(' ')); write(it, base); continue; }
      if (it.gaze2) { write(it, (x, y) => head(x + gz[0], y + gz[1])); continue; }
      if (it.dangle) { write(it, dangle(it.dangle)); continue; }
      write(it, SUB[it.sub] || base);
    }
    // lid clip for the scanned eyes, carried by the head
    if (lidPath) {
      let dd = '';
      for (const E of EYE) {
        const up = [], dn = [];
        for (let x = E.x0; x <= E.x1; x += 2) { const i = x - E.x0, u = E.lb[i] + k * E.drop + 1.2 * k, b = E.bot[i] - k * (E.bot[i] - E.lb[i] - E.drop) + 4 * (1 - k); up.push(head(x, Math.min(u, b))); dn.push(head(x, b)); }
        dd += 'M' + up.map(p => p.join(',')).join('L') + 'L' + dn.reverse().map(p => p.join(',')).join('L') + 'Z';
      }
      lidPath.setAttribute('d', k >= .98 ? 'M0,0Z' : dd);
      balls.setAttribute('clip-path', k > 0 ? 'url(#lidClip)' : 'none');
      if ($('lower_lashes')) $('lower_lashes').setAttribute('opacity', (1 - .85 * k).toFixed(3));
    }
    for (const P of PATS) {
      const f = SUB[P.sub] || FN[P.layer] || body, p0 = f(P.cx, P.cy), px = f(P.cx + 10, P.cy), py = f(P.cx, P.cy + 10);
      const a = (px[0] - p0[0]) / 10, b = (px[1] - p0[1]) / 10, c = (py[0] - p0[0]) / 10, dd = (py[1] - p0[1]) / 10;
      P.pat.setAttribute('patternTransform', `matrix(${[a, b, c, dd, p0[0] - a * P.cx - c * P.cy, p0[1] - b * P.cx - dd * P.cy].map(v => v.toFixed(5)).join(' ')})`);
    }
  };
}
