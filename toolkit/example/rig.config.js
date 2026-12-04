export default {
  svg: 'character.svg',
  canvas: [256, 256],
  view: [256, 256],
  background: '#ecf4ef',
  body: { anchor: [126, 201], topY: 45, sx: 0.012, sy: 0.018, dy: 5 },
  head: { pivot: [126, 146], swayDeg: 2, nod: 1.5, nodRange: [145, 55] },
  neckBlend: [142, 155],
  hair: { blend: [148, 205], rest: 0.35, lag: 2, lagRange: [150, 203] },
  layers: { back_hair: 'hair', body: 'head', mouth: 'head', eyes: 'head' },
  strands: { back_hair_R1: 12 },
  timeline: { dur: 3, beat: 0.75, blink: [1.1], gaze: [[0, 0, 0], [0.7, 1, 0], [2.1, 0, 0]] },
};
