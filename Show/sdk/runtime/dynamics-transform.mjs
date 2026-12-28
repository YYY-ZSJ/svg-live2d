// Append the spring in source-local coordinates, keeping the original DOM relationships and IDs.
// This lets a referenced group, its clip, strokes and painted children move together.
function sourceTransform(el) {
  const attribute=el.getAttribute('transform');
  el.setAttribute('transform','translate(12.5 7.25)');
  const computed=getComputedStyle(el).transform;
  if (attribute===null) el.removeAttribute('transform'); else el.setAttribute('transform',attribute);
  const probe=new DOMMatrix(computed==='none'?undefined:computed);
  return Math.abs(probe.e-12.5)<1e-6 && Math.abs(probe.f-7.25)<1e-6;
}

const cssMatrix=m=>'matrix('+[m.a,m.b,m.c,m.d,m.e,m.f].join(',')+')';
const localMatrix=el=>DOMMatrix.fromMatrix(el.parentElement.getScreenCTM()).inverse().multiply(DOMMatrix.fromMatrix(el.getScreenCTM()));

function bindCss(el) {
  let installed, previous, priority;
  return matrix=>{
    if (installed && el.style.getPropertyValue('transform')===installed) {
      if (previous) el.style.setProperty('transform',previous,priority); else el.style.removeProperty('transform');
    }
    installed=null;
    if (!matrix) return;
    previous=el.style.getPropertyValue('transform');priority=el.style.getPropertyPriority('transform');
    const desired=localMatrix(el).multiply(new DOMMatrix(matrix));
    if (![desired.a,desired.b,desired.c,desired.d,desired.e,desired.f].every(Number.isFinite)) return;
    // SVG transform-origin and transform-box can add an offset to a CSS matrix.
    // Read that offset in the actual viewport, so percentages and nested transforms keep their meaning.
    el.style.setProperty('transform',cssMatrix(desired),'important');
    const measured=localMatrix(el), corrected=DOMMatrix.fromMatrix(desired);
    corrected.e+=desired.e-measured.e;corrected.f+=desired.f-measured.f;
    el.style.setProperty('transform',cssMatrix(corrected),'important');
    installed=el.style.getPropertyValue('transform');
  };
}

export function bindSpringTransform(el) {
  if (!sourceTransform(el)) return bindCss(el);
  let previous=null, installed=null;
  return matrix=>{
    const current=el.getAttribute('transform');
    if (installed===null || current!==installed) previous=current;
    if (matrix) {
      installed=(previous?previous+' ':'')+'matrix('+matrix.join(' ')+')';
      if(current!==installed)el.setAttribute('transform',installed);
    } else {
      if (installed!==null) {
        if (previous===null) el.removeAttribute('transform'); else el.setAttribute('transform',previous);
      }
      installed=null;
    }
  };
}
