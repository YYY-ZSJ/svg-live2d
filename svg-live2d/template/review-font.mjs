import { readFile } from 'node:fs/promises';

export async function loadReviewFont(page, file) {
  const data = await readFile(file, { encoding: 'base64' });
  await page.evaluate(async encoded => {
    const face = new FontFace('SVG Live2D CJK', 'url(data:font/otf;base64,' + encoded + ')');
    document.fonts.add(await face.load());
  }, data);
}
