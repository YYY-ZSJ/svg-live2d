// Accepts Studio's source tree. Reference images are stored outside the drawing.
function externalPaint(value) {
  // Skip comments and quoted CSS strings, except for the argument of an actual url().
  const tokens = /\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(@import\b)|((?:-webkit-)?image-set\()|url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi;
  for (const match of value.matchAll(tokens)) {
    if (match[1] || match[2]) return true;
    const target = match[3] ?? match[4] ?? match[5];
    if (target !== undefined && !target.trim().startsWith('#')) return true;
  }
  return false;
}

export function vectorArtIssues(source, provenance) {
  const issues = [];
  const paintOwners = new Set(), definitions = new Map();
  if (provenance?.reconstruction?.method === 'visible pixel-cell boundary contours' ||
      source.svg[1]['data-svg-live2d-draft'] === 'pixel-cell') {
    issues.push({at: '/svg', code:'pixel-cell-draft', reason: '这是按像素格分色的分析草稿。请按部件重绘轮廓、墨线、渐变与纹理后再交付母版。'});
  }
  function visit(node, fallback, parent) {
    const [name, attrs, ...children] = node;
    const tag = name.split(':').at(-1);
    if (['metadata', 'title', 'desc'].includes(tag)) return;
    const at = attrs.id ? '#' + attrs.id : fallback;
    const hrefs = Object.entries(attrs).filter(([key]) => key.split(':').at(-1) === 'href');
    let reason;
    if (tag === 'image') reason = '画稿中含有图片元素，请用可编辑形状重绘此部件';
    else if (tag === 'script' || ('xml:base' in attrs && attrs['xml:base'].trim()))
      reason = '母版需要独立、可检查的矢量内容';
    else if (['animate','set'].includes(tag) && /^(?:.*:)?href$/i.test(attrs.attributeName ?? '') &&
      [attrs.to, attrs.from, ...(attrs.values ?? '').split(';')].some(v => v?.trim() && !v.trim().startsWith('#')))
      reason = '动画会引用母版以外的资源';
    else if (tag === 'foreignObject') reason = '画稿中含有非 SVG 内容';
    else if (tag !== 'a' && hrefs.some(([, value]) => value.trim() && !value.trim().startsWith('#')))
      reason = '图形依赖文件外的资源，请将所需矢量形状画入母版';
    else {
      const paint = Object.values(attrs).filter(value => /url\(|@import|image-set\(/i.test(value));
      if (tag === 'style') paint.push(children.filter(child => typeof child === 'string').join(''));
      if (paint.some(externalPaint))
        reason = '样式引用了母版以外的资源';
    }
    if ('data-paint-owner' in attrs) {
      const owner = attrs['data-paint-owner'], container = parent?.[0].split(':').at(-1);
      // fit_surface.py can also write the paint group alone, before it is merged into a part.
      const standalone = parent === source.svg && attrs.id === 'fit_' + owner &&
        !parent.some(other => other !== node && Array.isArray(other) && other[0].split(':').at(-1) === 'g') &&
        children.some(child => Array.isArray(child) && child[1]['data-paint-stage'] === 'wash');
      if (owner && container === 'defs') {
        if (!definitions.has(owner)) definitions.set(owner, at);
      } else if (owner && tag === 'g' && (standalone || (container === 'g' && parent[1].id === owner))) {
        paintOwners.add(owner);
      } else reason ??= '材质组与所属部件不匹配，请核对 data-paint-owner 和父组 ID';
    }
    if (reason) issues.push({at, reason});
    let index = 0;
    for (const child of children) {
      if (Array.isArray(child)) visit(child, at + '/' + child[0] + '[' + (++index) + ']', node);
    }
  }
  if (source.processingInstructions?.some(pi => pi.target === 'xml-stylesheet'))
    issues.push({at: 'xml-stylesheet', reason: '请将绘画样式写入 SVG 母版'});
  visit(source.svg, '/svg');
  for (const [owner, at] of definitions) {
    if (!paintOwners.has(owner)) issues.push({at, reason: '材质定义缺少对应的材质组，请核对部件 ' + owner});
  }
  return issues;
}

export function requireVectorArt(source, {allowDraft=false}={}) {
  const issues = vectorArtIssues(source).filter(issue=>!allowDraft || issue.code!=='pixel-cell-draft');
  if (issues.length) throw Error('纯矢量母版检查发现 ' + issues.length + ' 项问题\n' +
    issues.slice(0, 6).map(({at, reason}) => at + ' · ' + reason).join('\n'));
}

// Kept self-contained for the isolated browser page used by the review and render tools.
export function vectorSourceFromXml(xml) {
  const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
  if (doc.documentElement.localName !== 'svg' || doc.querySelector('parsererror')) throw Error('无法解析 SVG 母版');
  function tree(el) {
    const attrs = Object.fromEntries(Array.from(el.attributes, attr => [attr.name, attr.value]));
    const children = Array.from(el.children, tree);
    if (el.localName === 'style') children.push(el.textContent);
    return [el.tagName, attrs, ...children];
  }
  return {svg: tree(doc.documentElement), processingInstructions: Array.from(doc.childNodes)
    .filter(node => node.nodeType === 7).map(node => ({target: node.target}))};
}
