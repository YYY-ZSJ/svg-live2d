// Review package for a layered character SVG, before any animation work.
//   node review.mjs <character.svg> <original.png> [--out review]
// Writes into --out:
//   1_对照.png        original | SVG | difference (bright = differs)
//   2_分层.png        isolated layers for checking ownership and existing artwork
//   3_发缕.png        every strand (data-spine group) in its own colour, its spine drawn as a line, its id written at the tip
//   4_错位测试.png    exploratory offsets only. Measure actual poses before deciding on a repair.
//   结构检查.txt      layer order, required ids, transforms, embedded bitmaps, strands without spines, etc.
import fs from 'fs'; import path from 'path'; import { chromium } from 'playwright-core';
import {requireVectorArt, vectorSourceFromXml} from './vector-art.mjs';
import {detailRect, renderDetail} from './review-detail.mjs';
const args = process.argv.slice(2), take = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const details = [];
while (args.includes('--detail')) details.push(detailRect(take('--detail') ?? ''));
const out = take('--out', 'review'), [svgPath, origPath] = args;
if (!svgPath || !origPath) { console.error('usage: node review.mjs <character.svg> <original.png> [--out review] [--detail x,y,w,h]'); process.exit(2); }
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync);
const svgText = fs.readFileSync(svgPath, 'utf8'), origB64 = fs.readFileSync(origPath).toString('base64');
const browser = await chromium.launch({ executablePath: CHROME });
const page = await browser.newPage({ deviceScaleFactor: 1 });
try {
  requireVectorArt(await page.evaluate(vectorSourceFromXml, svgText));
} catch (error) {
  await browser.close();
  throw error;
}
fs.mkdirSync(out, { recursive: true });
await page.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;background:#fff"><div id="h">${svgText}</div><img id="o" src="data:image/png;base64,${origB64}" style="display:none"></body>`);
await page.waitForFunction(() => document.getElementById('o').complete);
if (process.env.SVG_LIVE2D_FONT)
  await (await import('./review-font.mjs')).loadReviewFont(page, process.env.SVG_LIVE2D_FONT);
for (const [index, rect] of details.entries()) {
  const url = await page.evaluate(renderDetail, rect);
  fs.writeFileSync(path.join(out, '局部'+(index+1)+'_原图与SVG_4x.png'), Buffer.from(url.split(',')[1], 'base64'));
}
const report = await page.evaluate(async browserVersion => {
  const svg = document.querySelector('#h svg'), vb = svg.viewBox.baseVal, W = Math.round(vb.width || svg.width.baseVal.value), H = Math.round(vb.height || svg.height.baseVal.value);
  svg.setAttribute('width', W); svg.setAttribute('height', H);
  svg.querySelectorAll('animate, animateTransform, set').forEach(a => a.remove());
  const layers = [...svg.children].filter(e => e.tagName === 'g');
  const toImg = async () => { const s = new XMLSerializer().serializeToString(svg), im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); await im.decode(); return im; };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  const checker = (g, x, y, w, h, s = 12) => { for (let j = 0; j < h; j += s) for (let i = 0; i < w; i += s) { g.fillStyle = ((i + j) / s) % 2 ? '#d9dde3' : '#f4f6f8'; g.fillRect(x + i, y + j, Math.min(s, w - i), Math.min(s, h - j)); } };
  const label = (g, text, x, y, size = 22) => { g.font = `bold ${size}px "SVG Live2D CJK", "Microsoft YaHei", "PingFang SC", sans-serif`; g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(text, x, y); g.fillStyle = '#222'; g.fillText(text, x, y); };
  const out = {};
  const orig = document.getElementById('o'), full = await toImg();
  function comparePixels(a, b, diff) {
    const tile = 64, limit = 3, threshold = 8, cols = Math.ceil(W / tile);
    const windows = Array.from({length: cols * Math.ceil(H / tile)}, (_, i) => ({
      x: i % cols * tile, y: Math.floor(i / cols) * tile, over: 0, sum: 0
    }));
    let changed = 0, alphaChanged = 0, peak = 0, rgbSum = 0, alphaSum = 0, over = 0;
    for (let i = 0; i < a.length; i += 4) {
      const aa = a[i+3], ab = b[i+3];
      let d = Math.abs(aa - ab);
      alphaSum += d;
      if (d) alphaChanged++;
      for (let k = 0; k < 3; k++) {
        const delta = Math.abs(Math.round(a[i+k] * aa / 255) - Math.round(b[i+k] * ab / 255));
        rgbSum += delta;
        d = Math.max(d, delta);
      }
      diff[i+3] = 255;
      if (!d) continue;
      changed++;
      peak = Math.max(peak, d);
      const pixel = i / 4;
      const win = windows[Math.floor(pixel / (W * tile)) * cols + Math.floor(pixel % W / tile)];
      win.sum += d;
      if (d > threshold) { over++; win.over++; }
      diff[i] = Math.min(255, d * 3);
      diff[i+1] = diff[i] * .5;
    }
    const sameSize=orig.naturalWidth===W&&orig.naturalHeight===H;
    const lines = [(sameSize?'原尺寸':'原图 '+orig.naturalWidth+'×'+orig.naturalHeight+' 已缩放，仅供定位')+
      ' · 预乘 RGBA 不同 '+changed+'/'+(W*H)+' 像素，透明度不同 '+alphaChanged+'，最大通道差 '+peak+'/255',
      `预乘 RGB MAE ${(rgbSum / (3 * W * H)).toFixed(4)}/255，Alpha MAE ${(alphaSum / (W * H)).toFixed(4)}/255，最大通道差 >${threshold}/255 共 ${over} 像素`];
    if (!changed) return lines;
    const sx = (vb.width || W) / W, sy = (vb.height || H) / H;
    lines.push(`优先复核 ${tile}×${tile} 像素网格，按超出阈值的像素数、逐像素最大通道差之和降序排列`);
    windows.sort((a,b) => b.over - a.over || b.sum - a.sum);
    for (const {x,y,sum,over} of windows.slice(0, limit)) {
      if (!sum) break;
      const rect = [vb.x + x*sx, vb.y + y*sy, Math.min(tile, W-x)*sx, Math.min(tile, H-y)*sy];
      lines.push(`--detail ${rect.join(',')}  ·  >${threshold}/255 共 ${over} 像素，差值之和 ${sum}`);
    }
    return lines;
  }
  // 1. original | svg | difference
  { const [c, g] = canvas(W * 3, H + 40); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(orig, 0, 40, W, H); g.drawImage(full, W, 40, W, H);
    const [, ga] = canvas(W, H), [, gb] = canvas(W, H);
    ga.drawImage(orig, 0, 0, W, H); gb.drawImage(full, 0, 0, W, H);
    const A = ga.getImageData(0, 0, W, H), B = gb.getImageData(0, 0, W, H), Dd = g.createImageData(W, H);
    out.comparison = comparePixels(A.data, B.data, Dd.data);
    g.putImageData(Dd, W * 2, 40); label(g, '原图', 10, 28); label(g, '分层 SVG', W + 10, 28); label(g, 'RGBA 差异 ×3', W * 2 + 10, 28); out.compare = c.toDataURL('image/png'); }
  // 2. each layer alone
  { const n = layers.length, cols = Math.min(6, n), rows = Math.ceil(n / cols), s = 360 / W, cw = Math.round(W * s), chh = Math.round(H * s);
    const displays=layers.map(l=>l.style.display);
    const [c, g] = canvas(cols * (cw + 10), rows * (chh + 40)); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < n; i++) {
      layers.forEach((l, j) => l.style.display = j === i ? displays[j] : 'none');
      const im = await toImg(), x = (i % cols) * (cw + 10), y = Math.floor(i / cols) * (chh + 40) + 34;
      checker(g, x, y, cw, chh); g.drawImage(im, x, y, cw, chh); label(g, `${String(i + 1).padStart(2, '0')} ${layers[i].id}`, x + 4, y - 8, 18);
    }
    layers.forEach((l,j) => l.style.display = displays[j]); out.layers = c.toDataURL('image/png'); }
  // 3. strands coloured, spines drawn
  { const strands = [...svg.querySelectorAll('[data-spine]')], [c, g] = canvas(W, H); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.globalAlpha = .25; g.drawImage(full, 0, 0, W, H); g.globalAlpha = 1;
    const keep = new Set(strands); const backup = [];
    for (const [i, s] of strands.entries()) {
      const col = `hsl(${(i * 137.5) % 360} 70% 55%)`;
      for (const p of s.querySelectorAll('path')) { backup.push([p, p.getAttribute('fill'), p.getAttribute('stroke'), p.getAttribute('opacity')]); if (p.getAttribute('fill') !== 'none') p.setAttribute('fill', col); else p.setAttribute('stroke', col); p.removeAttribute('opacity'); }
    }
    const hidden = []; for (const el of svg.querySelectorAll('path')) if (![...keep].some(s => s.contains(el))) { hidden.push([el, el.style.display]); el.style.display = 'none'; }
    const im = await toImg(); g.globalAlpha = .85; g.drawImage(im, 0, 0, W, H); g.globalAlpha = 1;
    for (const [el, d] of hidden) el.style.display = d; for (const [p, f, s, o] of backup) { f === null ? p.removeAttribute('fill') : p.setAttribute('fill', f); s === null ? p.removeAttribute('stroke') : p.setAttribute('stroke', s); o === null ? p.removeAttribute('opacity') : p.setAttribute('opacity', o); }
    for (const s of strands) { const pts = s.getAttribute('data-spine').trim().split(/\s+/).map(q => q.split(',').map(Number)); g.strokeStyle = '#111'; g.lineWidth = 2; g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); g.fillStyle = '#111'; g.beginPath(); g.arc(pts[0][0], pts[0][1], 4, 0, 7); g.fill(); const e = pts[pts.length - 1]; label(g, s.id.replace(/^back_hair_|^bangs_/, ''), e[0] + 4, e[1] + 4, 15); }
    out.strands = c.toDataURL('image/png'); out.strandCount = strands.length; }
  // 4. displacement test: odd layers 10 px left, even layers 10 px right, then vertically
  { const savedTransforms = layers.map(layer => layer.getAttribute('transform'));
    const [c, g] = canvas(W * 2, H); for (const [k, [dx, dy]] of [[10, 0], [0, 10]].entries()) {
      layers.forEach((l, j) => l.setAttribute('transform', `translate(${j % 2 ? -dx : dx} ${j % 2 ? -dy : dy}) ${savedTransforms[j] ?? ''}`));
      const im = await toImg(); checker(g, k * W, 0, W, H); g.drawImage(im, k * W, 0, W, H); label(g, k ? '上下错位' : '左右错位', k * W + 10, 30);
    } layers.forEach((layer, j) => savedTransforms[j] === null ? layer.removeAttribute('transform') : layer.setAttribute('transform', savedTransforms[j])); out.shift = c.toDataURL('image/png'); }
  // structure report
  const ids = new Set([...svg.querySelectorAll('[id]')].map(e => e.id)), need = ['eyes', 'eye_whites', 'irises_pupils', 'eye_highlights', 'upper_lashes', 'lower_lashes', 'eyebrows', 'mouth', 'oral_cavity', 'upper_lip', 'lower_lip'];
  const strandGroups = [...svg.querySelectorAll('g')].filter(g => /^(back_hair|bangs|tail|hair|ponytail|side_hair)_/.test(g.id) && !/_base$/.test(g.id) && g.parentElement && layers.includes(g.parentElement));
  const eyes = svg.querySelector('#eyes');
  const siblings = eyes && [...eyes.parentElement.children].filter(el => el.tagName === 'g');
  out.text = [
    `画布 ${W}×${H}`,
    ...out.comparison,
    `对照环境 · Chromium ${browserVersion} · Canvas 2D，设备像素比 ${devicePixelRatio}`,
    '视觉还原 · 在原尺寸和四倍细节核对轮廓、墨线、纹理、光影与背景。返修可见偏差，用相同坐标复测。',
    '真正可编辑 · 资源检查通过。另需验证各表面能独立改节点、改色、撤销并重开。',
    '结构正确 · 检查部件归属 → 检查遮挡关系 → 检查连接与绑定 → 确定补画范围 → 补画 → 动态验证。',
    '动态完整 · 错位图仅供定位。按约定极限、组合、回程和循环接点试摆，合并后件真实缺口，补后同范围复查。',
    `顶层图层（从下到上）：${layers.map(l => l.id).join(' → ')}`,
    `所属组内眼部图层是否排在最后：${eyes ? (siblings.at(-1) === eyes ? '是' : '请核对眼部遮挡') : '无 eyes 组'}`,
    `缺少的必要 id：${need.filter(i => !ids.has(i)).join(', ') || '无'}`,
    `transform 属性数：${svg.querySelectorAll('[transform]').length}（含 Studio 组变换，模板路径按原画坐标核对）`,
    `<image> 位图数：${svg.querySelectorAll('image').length}（应为 0）`,
    `带 data-spine 的发缕/飘带：${out.strandCount}`,
    `头发子组但没有 data-spine：${strandGroups.filter(g => !g.hasAttribute('data-spine')).map(g => g.id).join(', ') || '无'}`,
    `眼部遮罩（按原画和实际动作复核）：${[...svg.querySelectorAll('#eyes [mask], #eyes[mask]')].map(e => e.id || e.getAttribute('mask')).join(', ') || '无'}`,
    `path 数：${svg.querySelectorAll('path').length}`,
  ].join('\n');
  return out;
}, browser.version());
const save = (name, url) => fs.writeFileSync(path.join(out, name), Buffer.from(url.split(',')[1], 'base64'));
save('1_对照.png', report.compare); save('2_分层.png', report.layers); save('3_发缕.png', report.strands); save('4_错位测试.png', report.shift);
fs.writeFileSync(path.join(out, '结构检查.txt'), report.text + '\n');
console.log(report.text); console.log('->', out);
await browser.close();
