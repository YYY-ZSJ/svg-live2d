// Test film page. Page parameters: ?amp=0 still, ?blink=0..1, ?blink2=0..1, ?mouth=0..1, ?gx=&gy= fixed gaze, ?still (no live playback).
import { makePuppet } from './puppet.js';
import {requireVectorArt, vectorSourceFromXml} from './vector-art.mjs';
import cfg from './rig.config.js';
const TL = cfg.timeline, DUR = TL.dur, BEAT = TL.beat, [VW, VH] = cfg.view;
const stage = document.getElementById('stage'); stage.style.width = VW + 'px'; stage.style.height = VH + 'px'; stage.style.backgroundColor = cfg.background || '#fff';
const txt = await (await fetch(cfg.svg)).text();
try {
  requireVectorArt(vectorSourceFromXml(txt));
} catch (error) {
  stage.textContent = error.message;
  throw error;
}
const holder = document.getElementById('big'); holder.style.width = VW + 'px'; holder.style.height = VH + 'px'; holder.innerHTML = txt;
const svg = holder.querySelector('svg'); svg.setAttribute('width', VW); svg.setAttribute('height', VH); svg.style.overflow = 'visible';
const draw = makePuppet(svg, cfg);
const LID = TL.lid || [.4, .8, 1, 1, 1, .7, .35];
const blinkAt = (times, t) => { for (const b of times || []) { const f = Math.floor((t - b) * 30 + 1e-6); if (f >= 0 && f < LID.length) return LID[f]; } return 0; };
// talking: a new opening every ~0.15 s, eased from one to the next, and eased in and out at both ends of a stretch
const rnd = i => Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
function mouthAt(t) {
  const seg = (TL.talk || []).find(([a, b]) => t >= a - .2 && t < b + .2); if (!seg) return 1;
  const env = Math.min(1, Math.max(0, Math.min(t - seg[0] + .2, seg[1] + .2 - t) / .25));
  const u = t / .15, i = Math.floor(u), f = u - i, e = f * f * (3 - 2 * f), v = a => .5 + .5 * rnd(a);
  return 1 - env * (1 - (v(i) + (v(i + 1) - v(i)) * e));
}
// gaze: hold a point, then glance to the next in about 0.15 s. [time, x, y] in drawing px
const GAZE = TL.gaze || [[0, 0, 0]];
function gazeAt(t) {
  let i = GAZE.length - 1; while (i > 0 && GAZE[i][0] > t) i--;
  const a = GAZE[i], prev = GAZE[(i - 1 + GAZE.length) % GAZE.length], u = Math.min(1, Math.max(0, (t - a[0]) / .15)), e = u * u * (3 - 2 * u);
  return [prev[1] + (a[1] - prev[1]) * e, prev[2] + (a[2] - prev[2]) * e];
}
function render(t) {
  t = ((t % DUR) + DUR) % DUR;
  const Q = new URLSearchParams(location.search), q = (k, f) => Q.has(k) ? +Q.get(k) : f;
  draw({ t, beat: BEAT, blink: q('blink', blinkAt(TL.blink, t)), blink2: q('blink2', blinkAt(TL.blink2, t)), mouth: q('mouth', mouthAt(t)), gaze: [q('gx', gazeAt(t)[0]), q('gy', gazeAt(t)[1])], amp: q('amp', 1) });
}
window.DUR = DUR; window.render = render; render(0); window.READY = true;
if (!navigator.webdriver && !new URLSearchParams(location.search).has('still')) { const t0 = performance.now(); const tick = () => { render((performance.now() - t0) / 1000); requestAnimationFrame(tick); }; tick(); }
