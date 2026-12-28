// Character rig settings. Everything that depends on the drawing lives here; puppet.js and main.js stay the same for every character.
// Coordinates are SVG canvas pixels. The values below are the 粉发少女 example (1122×1402, kneeling, V-sign hands): replace them for a new character.
export default {
  svg: 'character.svg',
  canvas: [1122, 1402],
  view: [1080, 1350],                 // page / video size (same aspect as the canvas)
  background: '#fcf1f5',              // page colour behind the character (a light grid is drawn on it, see index.html)

  // ---- whole-body motion ----
  body: { anchor: [560, 1390], topY: 760, sx: .005, sy: .009, dy: 4 },          // anchor = what touches the floor; topY = where the bounce reaches full strength
  head: { pivot: [545, 470], swayDeg: 2.2, nod: 1.8, nodRange: [450, 150] },    // pivot = middle of the neck; nodRange = chin y .. crown y
  neckBlend: [445, 505],                                                        // head above the first y, body below the second (for the 'neck' function)
  hair: { blend: [430, 760], rest: .55, lag: 3, lagRange: [380, 760] },          // long hair rests partly on the back lower down, and lags the head

  // ---- which deformation each top-level layer uses: static | body | neck | head | hair | skirt | arm:<i> | hand:<i> | flutter:<name> ----
  layers: {
    floor_shadow: 'static', back_hair: 'hair', leg_back: 'body', leg_front: 'body', skirt: 'skirt', body: 'neck',
    arm_right: 'arm:1', arm_left: 'arm:0', arm_left_upper: 'arm:0', hand_left: 'hand:0', hand_right: 'hand:1',
    face: 'head', bangs: 'head', ahoge: 'head', mouth: 'head', ribbon: 'head', hair_ornament: 'flutter:ornament', eyes: 'head',
  },
  arms: [      // each arm turns about its shoulder; its hand also wags about the wrist (sign flips the direction)
    { shoulder: [465, 480], deg: 1.6, phase: 1.2, wrist: [385, 440], handDeg: 4, handPhase: .4, sign: 1 },
    { shoulder: [718, 505], deg: 1.6, phase: 2.6, wrist: [1025, 600], handDeg: 4, handPhase: 1.6, sign: -1 },
  ],
  skirt: { waistY: 790, hemY: 1070, cx: 560, sway: 6, flare: .014, lift: 2.2 },
  flutters: { ornament: { center: [615, 125], deg: 2.5, phase: 1.1, on: 'head' } },
  // laces / ribbons hanging from a knot: paths tagged data-dangle="<name>" in the SVG
  dangles: { front: { knot: [487, 1128], deg: 9, phase: 0, reach: 170, wave: 55 }, back: { knot: [412, 1160], deg: 9, phase: 1.9, reach: 170, wave: 55 } },

  // ---- single strands: groups with data-spine; tip swing in degrees (>= 11 counts as a thin strand and unfurls more) ----
  strands: {
    back_hair_L1: 13, back_hair_L2: 13, back_hair_L3: 9, back_hair_L4: 9, back_hair_L5: 8, back_hair_L6: 4, back_hair_L7: 4,
    back_hair_R1: 13, back_hair_R2: 12, back_hair_R3: 10, back_hair_R4: 12, back_hair_R5: 13, back_hair_R6: 10, back_hair_R6b: 12, back_hair_R7: 11, back_hair_R8: 9, back_hair_R9: 9,
    bangs_B1: 5, bangs_B2: 3, bangs_B3: 3, bangs_B4: 3, bangs_B5: 5, bangs_B6: 5, bangs_B7: 5, bangs_B8: 2.5, bangs_B9: 2.5, bangs_B10: 2.5,
    ahoge: 12, ribbon_short: 12, ribbon_long: 15,
  },

  // ---- face ----
  eyes: {
    // eyes drawn the standard way (eye_whites / upper_lashes / lower_lashes / irises_pupils / eye_highlights) blink by lid scanning (st.blink)
    // an eye drawn with SMIL open/shut keyframes (animate[data-blink]) blinks by keyframe interpolation (st.blink2)
    show: { wink_closed: 'none', left_eye_open: 'none', left_eye_blink: 'inline' },   // display overrides at start
    unmask: 'left_open_face_window|left_brow_fringe_window|left_blink_lash_mask',     // masks that hide eye parts under hair: removed, eyes stay on top
    gaze2: '#left_open_iris, #left_open_glints',                                      // iris parts of the keyframed eye that follow the gaze
    browSplitX: 500, browBlink2Side: 'left',                                          // brows left of x follow blink2, right of x follow blink (or the reverse)
  },
  mouth: { foldFrom: .55, corners: 2 },        // the opening folds up below this fraction of the upper-lip box; corners stay put

  // ---- the 8 s loop ----
  timeline: {
    dur: 8, beat: 4 / 3,
    blink: [],                                   // times for the scanned eye(s); empty = never blinks
    blink2: [1.3, 4.6, 4.95, 7.1],               // times for the keyframed eye
    lid: [.4, .8, 1, 1, 1, .7, .35],             // closing per frame at 30 fps
    talk: [[2.0, 3.6], [5.6, 6.8]],
    gaze: [[0, 0, 0], [0.9, -3, .5], [2.3, -3, .5], [2.5, 0, 0], [3.6, 0, 0], [3.8, 3, -1], [5.2, 3, -1], [5.4, 1.5, 1], [6.5, 1.5, 1], [6.7, 0, 0]],
  },
};
