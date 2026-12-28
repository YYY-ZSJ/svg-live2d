// Render the puppet page with the installed Chrome.
//   node render.mjs video [--out out/试片_V1.mp4] [--fps 30] [--workers 4] [--q "k=v"]
//   node render.mjs still 0 1.5 3 [--q "amp=0"] [--prefix t_] [--out 检查图]
//   --project <directory> serves another project's page and rig using this renderer's installed dependencies.
// The page (index.html) exposes window.READY, window.DUR and window.render(t).
import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process'; import { fileURLToPath, pathToFileURL } from 'url';
import { chromium } from 'playwright-core';
import {requireVectorArt, vectorSourceFromXml} from './vector-art.mjs';
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(fs.existsSync);
const args = process.argv.slice(2), mode = args.shift();
const take = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : d; };
const ROOT = path.resolve(take('--project', path.dirname(fileURLToPath(import.meta.url))));
const { default: cfg } = await import(pathToFileURL(path.join(ROOT, 'rig.config.js')).href);
const [W, H] = cfg.view;
const encoder = process.env.SVG_LIVE2D_FFMPEG || 'ffmpeg';
const out = take('--out', mode === 'video' ? 'out/试片.mp4' : '检查图'), Q = take('--q', ''), FPS = +take('--fps', 30), WK = +take('--workers', 4), prefix = take('--prefix', 't_');
if (!Number.isFinite(FPS) || FPS <= 0 || !Number.isInteger(WK) || WK < 1)
  throw Error('帧率必须大于零，并行数必须是正整数。');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${srv.address().port}/${process.env.PAGE||"index.html"}?still=1${Q ? '&' + Q : ''}`;
const browser = await chromium.launch({ executablePath: CHROME, args: ['--hide-scrollbars'] });
try {
  const validationPage = await browser.newPage();
  const raw = fs.readFileSync(path.resolve(ROOT, cfg.svg), 'utf8');
  requireVectorArt(await validationPage.evaluate(vectorSourceFromXml, raw));
  await validationPage.close();
} catch (error) {
  await browser.close();
  srv.close();
  throw error;
}
async function open() {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.on('pageerror', e => { console.error('[pageerror]', e.message); process.exit(1); });
  page.on('console', m => { if (m.type() === 'error') console.error('[page]', m.text()); });
  await page.goto(url); await page.waitForFunction(() => window.READY === true, null, { timeout: 60000 }); return page;
}
if (mode === 'still') {
  fs.mkdirSync(out, { recursive: true }); const page = await open();
  for (const t of args) { await page.evaluate(t => window.render(t), +t); const f = path.join(out, `${prefix}${t}.png`); await page.screenshot({ path: f }); console.log(f); }
} else if (mode === 'video') {
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const probe = await open(); const DUR = await probe.evaluate(() => window.DUR); await probe.close();
  const TOTAL = Math.round(DUR * FPS), per = Math.ceil(TOTAL / WK), tmp = fs.mkdtempSync(path.join(path.dirname(path.resolve(out)), '.segs-')), t0 = Date.now();
  await Promise.all([...Array(WK)].map(async (_, w) => {
    const a = w * per, b = Math.min(TOTAL, a + per); if (a >= b) return;
    const page = await open();
    const ff = spawn(encoder, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'medium', '-crf', '14', '-pix_fmt', 'yuv420p', `seg_${w}.mp4`], { cwd: tmp, stdio: ['pipe', 'inherit', 'inherit'] });
    const closed = new Promise(r => ff.on('close', r));
    for (let f = a; f < b; f++) {
      await page.evaluate(t => window.render(t), f / FPS);
      const buf = await page.screenshot({ type: 'jpeg', quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if ((f - a) % 60 === 0) console.log(`w${w} ${f - a}/${b - a} ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); const code = await closed; await page.close();
    if (code !== 0) throw Error(`FFmpeg segment ${w} failed (${code})`);
  }));
  const list = [...Array(WK)].map((_, w) => `seg_${w}.mp4`).filter(f => fs.existsSync(path.join(tmp, f)));
  fs.writeFileSync(path.join(tmp, 'list.txt'), list.map(f => `file '${f}'`).join('\n'));
  await new Promise((r, j) => spawn(encoder, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'list.txt', '-c', 'copy', path.resolve(out)], { cwd: tmp, stdio: 'inherit' }).on('error', j).on('close', c => c ? j(new Error('concat failed')) : r()));
  fs.rmSync(tmp, { recursive: true, force: true }); console.log('done', out, ((Date.now() - t0) / 1000).toFixed(0) + 's');
} else { console.error('mode: video | still'); process.exit(2); }
await browser.close(); srv.close();
