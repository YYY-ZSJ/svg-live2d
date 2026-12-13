// 从可动组导出底稿、采色蒙版，或把同一局部的三个绘制阶段与原图并排。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  out: { type: 'string' }, reference: { type: 'string' }, crop: { type: 'string' }
} });
const [mode, svgPath, id] = positionals;
if (!['sample', 'compare'].includes(mode) || !svgPath || !/^[A-Za-z_][\w.-]*$/.test(id ?? '') || !values.out)
  throw Error('用法：node surface.mjs sample|compare 分层.svg 部件id --out 目录 [--reference 原图.png --crop x,y,w,h]');
if (mode === 'compare' && !values.reference) throw Error('四阶段对照需要 --reference 原图.png');
const crop = values.crop?.split(',').map(Number);
if (crop && (crop.length !== 4 || !crop.every(Number.isInteger) || crop[2] <= 0 || crop[3] <= 0))
  throw Error('裁框使用原图像素，格式为 x,y,宽,高。');
const reference = mode === 'compare' ? fs.readFileSync(values.reference).toString('base64') : null;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.resolve(svgPath)).href);
  if (process.env.SVG_LIVE2D_FONT)
    await (await import('./review-font.mjs')).loadReviewFont(page, process.env.SVG_LIVE2D_FONT);
  const images = await page.evaluate(async ({ mode, id, crop, reference }) => {
    const svg = document.documentElement, box = svg.viewBox.baseVal;
    const width = box.width, height = box.height, part = svg.getElementById(id);
    if (box.x || box.y || !Number.isInteger(width) || !Number.isInteger(height) || !width || !height)
      throw Error('底稿需要与原图一致的整数画布，viewBox 从 0 0 开始。');
    if (!part || part.localName !== 'g') throw Error('找不到可动组 ' + id);
    // The fitted paths are in canvas coordinates and will be inserted inside this group.
    const rootMatrix = svg.getScreenCTM(), partMatrix = part.getScreenCTM();
    if (!rootMatrix || !partMatrix || ['a','b','c','d','e','f'].some(key => rootMatrix[key] !== partMatrix[key]))
      throw Error('部件 ' + id + ' 与画布坐标不一致。请在副本中把该组及祖先的变换应用到路径后再校色，避免材质二次偏移。');
    const canvas = (w, h) => {
      const c = document.createElementNS('http://www.w3.org/1999/xhtml', 'canvas');
      c.width = w; c.height = h; return c;
    };
    async function decoded(url) {
      const image = new Image(); image.src = url; await image.decode(); return image;
    }
    async function raster(copy) {
      copy.setAttribute('width', width); copy.setAttribute('height', height);
      const xml = new XMLSerializer().serializeToString(copy);
      const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
      try {
        const out = canvas(width, height);
        out.getContext('2d').drawImage(await decoded(url), 0, 0);
        return out;
      } finally { URL.revokeObjectURL(url); }
    }
    function isolated(front) {
      const copy = svg.cloneNode(true), selected = copy.getElementById(id);
      if (front) selected.style.display = 'none';
      else selected.querySelector(':scope > g[data-paint-owner="'+id+'"]')?.remove();
      for (let branch = selected; branch !== copy; branch = branch.parentElement) {
        let before = true;
        for (const sibling of branch.parentElement.children) {
          if (sibling === branch) { before = false; continue; }
          if (sibling.matches('defs,style,title,desc,metadata')) continue;
          if (!front || before) sibling.style.display = 'none';
        }
      }
      return copy;
    }
    if (mode === 'sample') {
      const base = await raster(isolated(false)), front = await raster(isolated(true));
      const ctx = front.getContext('2d'), mask = ctx.getImageData(0, 0, width, height);
      const own = base.getContext('2d').getImageData(0, 0, width, height).data;
      for (let i = 0; i < own.length; i += 4) {
        const visibility = own[i+3] * (1 - mask.data[i+3]/255);
        mask.data[i] = mask.data[i+1] = mask.data[i+2] = visibility;
        mask.data[i+3] = 255;
      }
      ctx.putImageData(mask, 0, 0);
      return { '整形': base.toDataURL(), '可见': front.toDataURL() };
    }
    const bounds = part.getBBox();
    const x = Math.max(0, Math.floor(bounds.x)), y = Math.max(0, Math.floor(bounds.y));
    const [sx, sy, w, h] = crop ?? [x, y, Math.min(width, Math.ceil(bounds.x+bounds.width))-x,
                                           Math.min(height, Math.ceil(bounds.y+bounds.height))-y];
    if (sx < 0 || sy < 0 || w <= 0 || h <= 0 || sx+w > width || sy+h > height)
      throw Error('所选局部须位于原图画布内。');
    const scale = Math.min(3, 440/w, 340/h), dw = Math.max(1,Math.round(w*scale)), dh = Math.max(1,Math.round(h*scale));
    const cell = Math.max(154, dw), sheet = canvas((cell+8)*4+8, dh+44), pen = sheet.getContext('2d');
    pen.fillStyle = '#211d28'; pen.fillRect(0,0,sheet.width,sheet.height);
    pen.fillStyle = '#eee9f0'; pen.font = '16px "SVG Live2D CJK", "Microsoft YaHei", sans-serif';
    const titles = ['矢量底稿','加入原画渐变','补回亮边与墨线','参考原图'];
    const original = await decoded('data:image/png;base64,' + reference);
    if (original.naturalWidth !== width || original.naturalHeight !== height) throw Error('对照原图与底稿尺寸不一致。');
    for (const [i, title] of titles.entries()) {
      let image = original;
      if (i < 3) {
        const copy = svg.cloneNode(true);
        const paint = copy.getElementById(id).querySelector(':scope > g[data-paint-owner="'+id+'"]');
        if (!paint) throw Error('找不到该部件的校色层，请先用 fit_surface.py 合入底稿。');
        for (const el of paint.querySelectorAll('[data-paint-stage]'))
          if (i === 0 || (i === 1 && el.dataset.paintStage === 'detail')) el.style.display = 'none';
        image = await raster(copy);
      }
      const left = 8 + i*(cell+8);
      pen.fillText(title, left, 24);
      pen.drawImage(image, sx,sy,w,h, left+(cell-dw)/2,36,dw,dh);
    }
    return { '校色对照': sheet.toDataURL() };
  }, { mode, id, crop, reference });
  fs.mkdirSync(values.out, { recursive: true });
  for (const [label, url] of Object.entries(images)) {
    const dest = path.join(values.out, id+'_'+label+'.png');
    fs.writeFileSync(dest, Buffer.from(url.split(',')[1], 'base64'));
    console.log(dest);
  }
} finally { await browser.close(); }
