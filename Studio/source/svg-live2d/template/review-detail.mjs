// Rectangles are in SVG user coordinates; the reference covers the same artboard.
export function detailRect(spec) {
  const values = spec.split(',').map(value => value.trim() ? Number(value) : NaN);
  if (values.length !== 4 || !values.every(Number.isFinite) || values[2] <= 0 || values[3] <= 0)
    throw Error('--detail 需要 x,y,宽,高，宽高必须大于零');
  return values;
}

export async function renderDetail([x, y, w, h]) {
  const svg = document.querySelector('#h svg').cloneNode(true);
  const view = svg.viewBox.baseVal;
  const width = view.width || svg.width.baseVal.value, height = view.height || svg.height.baseVal.value;
  const original = document.getElementById('o');
  const pw = Math.ceil(w * 4), ph = Math.ceil(h * 4);
  const canvas = document.createElement('canvas');
  canvas.width = 2 * pw; canvas.height = ph;
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, ph);
  g.drawImage(original, (x - view.x) * original.naturalWidth / width,
    (y - view.y) * original.naturalHeight / height, w * original.naturalWidth / width,
    h * original.naturalHeight / height, 0, 0, pw, ph);
  svg.setAttribute('viewBox', [x, y, w, h].join(' '));
  svg.setAttribute('width', pw); svg.setAttribute('height', ph);
  svg.querySelectorAll('animate, animateTransform, set').forEach(node => node.remove());
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode(); g.drawImage(image, pw, 0, pw, ph);
  return canvas.toDataURL('image/png');
}
