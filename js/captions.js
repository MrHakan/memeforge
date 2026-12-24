// Where the words go.
//
// A layout is a list of boxes in fractions of the picture, so the same numbers
// place a preview on a thumbnail and real text on the canvas. Each box is
// [centre x, centre y, width, height, hint, options]; the hint says what
// usually goes there. Options: `dark` for black text on a white panel, `turn`
// for a tilt in degrees, `color`, `caps`, and `mock` for the SpongeBob voice.

import { upper } from './util.js';

const dark = { dark: true };
const rows = (x, w, h, ys, hints, options) => ys.map((y, i) => [x, y, w, h, hints[i], options]);

export const CLASSIC = {
  id: 'classic',
  name: 'Top and bottom',
  caps: true,
  boxes: [[0.5, 0.12, 0.94, 0.21, 'Top text'], [0.5, 0.88, 0.94, 0.21, 'Bottom text']],
};

// Layouts worth offering for any picture.
export const GENERIC = [
  CLASSIC,
  { id: 'right', name: 'Two on the right', boxes: rows(0.75, 0.46, 0.42, [0.25, 0.75], ['Not this', 'This'], dark) },
  { id: 'left', name: 'Four on the left', boxes: rows(0.25, 0.46, 0.21, [0.125, 0.375, 0.625, 0.875], ['Normal', 'Smart', 'Genius', 'Beyond'], dark) },
  { id: 'sides', name: 'Side by side', boxes: [[0.25, 0.88, 0.46, 0.2, 'This'], [0.75, 0.88, 0.46, 0.2, 'That']] },
];

const KNOWN = [
  ['drake-wide', /^drakeposting/, rows(0.76, 0.44, 0.4, [0.25, 0.74], ['Not this', 'This'])],
  ['drake', /drake/, rows(0.75, 0.46, 0.42, [0.25, 0.75], ['Not this', 'This'], dark)],
  ['no-yes', /^no - yes/, rows(0.69, 0.56, 0.38, [0.265, 0.735], ['Not this', 'This'], dark)],
  ['pooh', /winnie the pooh/, rows(0.715, 0.53, 0.42, [0.25, 0.75], ['The plain way', 'The refined way'], dark)],
  ['buttons', /two buttons|daily struggle/, [
    [0.26, 0.17, 0.28, 0.1, 'One option', { dark: true, turn: -12 }], [0.56, 0.115, 0.24, 0.09, 'The other', { dark: true, turn: -9 }], [0.5, 0.91, 0.86, 0.1, 'Me'],
  ]],
  ['distracted', /distracted (boyfriend|girlfriend)/, [
    [0.3, 0.76, 0.3, 0.2, 'The new thing'], [0.56, 0.52, 0.26, 0.2, 'Me'], [0.83, 0.7, 0.26, 0.2, 'What I have'],
  ]],
  ['uno', /uno draw 25/, [[0.28, 0.4, 0.27, 0.19, 'Do the thing', dark], [0.74, 0.12, 0.46, 0.18, 'Me']]],
  ['always', /always has been/, [[0.37, 0.13, 0.6, 0.18, 'Wait, it’s all jokes?'], [0.8, 0.9, 0.38, 0.16, 'Always has been']]],
  ['padme', /anakin/, [[0.25, 0.42, 0.46, 0.13, 'I’m going to change the world'], [0.75, 0.42, 0.46, 0.13, 'For the better, right?'], [0.75, 0.92, 0.46, 0.13, 'For the better, right?']]],
  ['gru', /gru.?s plan/, [
    [0.385, 0.28, 0.185, 0.34, 'The plan', dark], [0.885, 0.28, 0.185, 0.34, 'Step two', dark], [0.385, 0.78, 0.185, 0.34, 'The part I missed', dark], [0.885, 0.78, 0.185, 0.34, 'The part I missed', dark],
  ]],
  ['exit', /exit 12/, [[0.325, 0.23, 0.17, 0.2, 'The sensible way'], [0.635, 0.23, 0.19, 0.2, 'The other way'], [0.5, 0.79, 0.34, 0.13, 'Me']]],
  ['handshake', /epic handshake/, [[0.17, 0.62, 0.3, 0.2, 'One side'], [0.84, 0.62, 0.28, 0.2, 'The other side'], [0.46, 0.13, 0.62, 0.17, 'What they agree on']]],
  ['balloon', /running away balloon/, [[0.24, 0.37, 0.34, 0.09, 'Me'], [0.8, 0.21, 0.32, 0.14, 'What I want', dark], [0.2, 0.82, 0.36, 0.12, 'What holds me back']]],
  ['pablo', /sad pablo/, [[0.5, 0.42, 0.9, 0.13, 'Waiting'], [0.25, 0.92, 0.46, 0.13, 'Still waiting'], [0.75, 0.92, 0.46, 0.13, 'Yep']]],
  ['yelling', /^woman yelling at cat$/, [[0.25, 0.115, 0.47, 0.2, 'The complaint', dark], [0.75, 0.115, 0.47, 0.2, 'The cat', dark]]],
  ['mind', /change my mind/, [[0.645, 0.7, 0.4, 0.17, 'Your hot take', { dark: true, turn: -4 }]]],
  ['safe', /marked safe/, [[0.5, 0.605, 0.86, 0.12, 'The thing you dodged', dark]]],
  ['trade', /trade offer/, [[0.22, 0.29, 0.38, 0.13, 'I receive this'], [0.75, 0.29, 0.38, 0.13, 'You receive this']]],
  ['mocking', /^mocking spongebob/, [[0.5, 0.12, 0.94, 0.21, 'you can’t just repeat what I say', { mock: true }], [0.5, 0.88, 0.94, 0.21, 'you can’t just repeat what I say', { mock: true }]]],
  ['bernie', /^bernie i am once again/, [[0.4, 0.1, 0.74, 0.17, 'Me, again'], [0.5, 0.925, 0.94, 0.12, 'For one more day to finish this']]],
  ['slap', /batman slapping/, [[0.25, 0.1, 0.42, 0.16, 'The bad opinion', dark], [0.76, 0.11, 0.42, 0.16, 'No', dark]]],
  ['zero', /^0 days without/, [[0.72, 0.38, 0.5, 0.2, 'The recurring problem', dark]]],
  ['pigeon', /is this a (pigeon|butterfly)/, [[0.28, 0.4, 0.42, 0.16, 'Me'], [0.82, 0.1, 0.34, 0.14, 'The thing'], [0.5, 0.91, 0.94, 0.14, 'Is this the other thing?']]],
  ['bike', /bike fall/, [[0.7, 0.12, 0.42, 0.1, 'Doing fine'], [0.27, 0.46, 0.36, 0.11, 'Me, for no reason'], [0.7, 0.76, 0.42, 0.1, 'Whose fault is this']]],
  ['window', /squidward (window|looking)/, [[0.2, 0.85, 0.38, 0.18, 'Me'], [0.72, 0.13, 0.54, 0.18, 'Everyone else']]],
  ['pool', /mother ignoring/, [[0.52, 0.13, 0.34, 0.08, 'The favorite'], [0.83, 0.42, 0.32, 0.08, 'The attention'], [0.23, 0.55, 0.4, 0.08, 'The ignored'], [0.55, 0.94, 0.8, 0.08, 'The forgotten']]],
  ['brain', /expanding brain|galaxy brain/, rows(0.245, 0.45, 0.21, [0.125, 0.375, 0.625, 0.875], ['Normal', 'Smart', 'Genius', 'Beyond'], dark)],
  ['doge', /buff doge/, [[0.23, 0.87, 0.44, 0.22, 'Back then', dark], [0.79, 0.87, 0.4, 0.22, 'Now', dark]]],
  ['same', /same picture/, [[0.27, 0.2, 0.32, 0.16, 'This', { dark: true, turn: 6 }], [0.77, 0.265, 0.34, 0.18, 'That', { dark: true, turn: 5 }]]],
  ['party', /they don.?t know/, [[0.65, 0.11, 0.62, 0.17, 'They don’t know', dark]]],
  ['curve', /bell curve|midwit/, [[0.15, 0.48, 0.28, 0.2, 'The simple take', dark], [0.5, 0.065, 0.92, 0.11, 'The overthought take', dark], [0.85, 0.4, 0.28, 0.2, 'The simple take', dark]]],
  ['soldier', /soldier protecting/, [[0.42, 0.55, 0.3, 0.14, 'What protects me'], [0.76, 0.72, 0.4, 0.12, 'Me'], [0.17, 0.12, 0.32, 0.16, 'The world']]],
  ['clown', /clown (applying )?makeup/, rows(0.28, 0.54, 0.21, [0.125, 0.375, 0.625, 0.875], ['It’ll be fine', 'They said soon', 'One more chance', 'This time for sure'], dark)],
  ['triple', /spider ?man triple/, [[0.2, 0.52, 0.3, 0.15, 'One'], [0.54, 0.34, 0.28, 0.15, 'Two'], [0.84, 0.58, 0.3, 0.15, 'Three']]],
  ['bus', /two guys on a bus/, [[0.2, 0.38, 0.38, 0.18, 'One way to see it'], [0.76, 0.33, 0.44, 0.18, 'The other way']]],
  ['dragon', /three-headed dragon/, [[0.17, 0.86, 0.31, 0.2, 'Serious'], [0.5, 0.86, 0.31, 0.2, 'Also serious'], [0.83, 0.86, 0.31, 0.2, 'This one']]],
  ['headaches', /types of headaches/, [[0.77, 0.67, 0.44, 0.07, 'Your fourth headache', dark]]],
  ['train', /train hitting/, [[0.62, 0.27, 0.6, 0.11, 'My plans'], [0.32, 0.8, 0.56, 0.12, 'What happened']]],
  ['flex', /flex tape/, [[0.74, 0.3, 0.46, 0.14, 'The problem'], [0.26, 0.26, 0.42, 0.13, 'Me'], [0.55, 0.77, 0.66, 0.13, 'My solution']]],
  ['boardroom', /boardroom/, [[0.61, 0.05, 0.52, 0.07, 'We need ideas', dark], [0.145, 0.405, 0.19, 0.045, 'Bad idea', dark], [0.41, 0.413, 0.16, 0.04, 'Same', dark], [0.745, 0.435, 0.26, 0.055, 'The good idea', dark]]],
  ['gull', /inhaling seagull/, rows(0.5, 0.94, 0.06, [0.205, 0.455, 0.71, 0.95], ['Me', 'Someone else', 'Breathing in', 'The reply'])],
  ['panik', /panik/, rows(0.245, 0.43, 0.28, [0.17, 0.5, 0.835], ['Bad news', 'Good news', 'Oh no'], dark)],
  ['reaper', /^grim reaper knocking door$/, [[0.63, 0.72, 0.32, 0.15, 'It comes for'], [0.41, 0.35, 0.24, 0.16, 'The last one'], [0.83, 0.35, 0.26, 0.16, 'The next one']]],
  ['scroll', /scroll of truth/, [[0.28, 0.7, 0.2, 0.22, 'The hard truth', dark]]],
  ['chopper', /^american chopper argument$/, rows(0.5, 0.94, 0.045, [0.17, 0.37, 0.57, 0.77, 0.965], ['A claim', 'A reply', 'Louder', 'Chair', 'The last word'])],
  ['domino', /domino effect/, [[0.6, 0.91, 0.62, 0.14, 'One small thing'], [0.21, 0.34, 0.2, 0.3, 'Everything after', dark]]],
  ['hannibal', /killed hannibal/, [[0.77, 0.34, 0.38, 0.1, 'Me'], [0.22, 0.4, 0.38, 0.1, 'The thing I did it to'], [0.5, 0.93, 0.94, 0.1, 'Who would do this?']]],
  ['paths', /two paths/, [[0.24, 0.33, 0.44, 0.1, 'The good option'], [0.76, 0.33, 0.44, 0.1, 'The bad option'], [0.5, 0.94, 0.7, 0.09, 'Me']]],
  ['reveal', /scooby doo/, [[0.18, 0.44, 0.34, 0.09, 'The new thing'], [0.82, 0.42, 0.34, 0.08, 'Me'], [0.18, 0.93, 0.34, 0.09, 'The old thing']]],
  ['pikachu', /surprised pikachu/, [[0.5, 0.2, 0.92, 0.34, 'Exactly what you’d expect', dark]]],
  ['bed', /thinking about other women/, [[0.25, 0.14, 0.46, 0.2, 'I bet he’s thinking about…'], [0.74, 0.14, 0.48, 0.2, 'What he’s thinking']]],
  ['whisper', /whisper and goosebumps/, [[0.5, 0.45, 0.92, 0.14, 'The whisper'], [0.5, 0.91, 0.92, 0.14, 'The goosebumps']]],
  ['bart', /^say the line bart/, rows(0.5, 0.94, 0.07, [0.3, 0.645, 0.955], ['Say the line!', 'The line', 'Yaaay!'])],
  ['harold', /hide the pain/, rows(0.5, 0.94, 0.1, [0.44, 0.94], ['When it goes well', 'When it doesn’t'])],
].map(([id, match, boxes]) => ({ id, match, boxes, name: 'Made for this template' }));

// Layouts that come with a template, by source and name. Those measured by hand
// above win for Imgflip's pictures; Memegen's are exact for its own.
const supplied = new Map();
const keyOf = (name, source) => `${source}:${name.toLowerCase()}`;
const byHand = (name) => KNOWN.find((layout) => layout.match.test(name.toLowerCase())) || null;

export function registerLayout({ name, source }, boxes, { fallback = false } = {}) {
  if (fallback && byHand(name)) return;
  supplied.set(keyOf(name, source), { id: 'template', name: 'Made for this template', boxes });
}

export const findLayout = (name = '', source = '') => supplied.get(keyOf(name, source)) || byHand(name);

/** How a box says a line: in capitals, mOcKiNgLy, or just as written. */
function voice(layout, slot, line) {
  const options = layout.boxes[slot]?.[5] || {};
  if (options.mock) return [...line.toLowerCase()].map((c, i) => (i % 2 ? upper(c) : c)).join('');
  return layout.caps || options.caps ? upper(line) : line;
}

/** Lines as one text, for comparing. */
export const flat = (lines) => lines.join('\n').trim();

/** The same words, whatever the capitals. */
export const sameWords = (a, b) => upper(a) === upper(b);

/** Split a joke into at most `count` boxes. Extra lines pile into the last. */
export function dealLines(lines, count) {
  if (lines.length <= count) return lines;
  return [...lines.slice(0, count - 1), lines.slice(count - 1).filter(Boolean).join('\n')];
}

/* ---- fitting words to a box --------------------------------------------- */

const LINE = 1.05;
const REF = 100;
const widths = new Map();
let pen;

function width(word, family) {
  const key = `${family}|${word}`;
  if (!widths.has(key)) {
    pen ||= document.createElement('canvas').getContext('2d');
    pen.font = `${REF}px "${family}"`;
    if (widths.size > 4000) widths.clear();
    widths.set(key, pen.measureText(word).width / REF);
  }
  return widths.get(key);
}

/** Widths measured before the font arrived are wrong. Start over. */
export const forgetWidths = () => widths.clear();

function countLines(paragraphs, size, maxWidth, family) {
  const space = width(' ', family) * size;
  let lines = 0;
  for (const words of paragraphs) {
    let used = Infinity;
    for (const word of words) {
      const w = width(word, family) * size;
      if (w > maxWidth) return Infinity;
      if (used + space + w > maxWidth) { lines += 1; used = w; }
      else used += space + w;
    }
    if (!words.length) lines += 1;
  }
  return lines;
}

/**
 * The largest font size that keeps `text` inside a box. Everything is measured
 * in the same unit, normally the width of the picture.
 */
export function fitSize(text, maxWidth, maxHeight, ceiling = 0.105, family = 'Impact') {
  const paragraphs = text.split('\n').map((line) => line.split(/\s+/).filter(Boolean));
  let low = 0.004;
  let high = ceiling;
  for (let i = 0; i < 12; i += 1) {
    const mid = (low + high) / 2;
    if (countLines(paragraphs, mid, maxWidth * 0.96, family) * LINE * mid <= maxHeight) low = mid;
    else high = mid;
  }
  return low;
}

/** Boxes with words in them, ready to draw at any size. `ratio` is width / height. */
export function compose(layout, lines, ratio) {
  return dealLines(lines, layout.boxes.length).map((line, slot) => {
    if (!line?.trim()) return null;
    const [x, y, w, h, , options = {}] = layout.boxes[slot];
    const text = voice(layout, slot, line);
    return { slot, text, x, y, w, h, ink: inkFor(options), caps: !!(layout.caps || options.caps), turn: options.turn || 0, size: fitSize(text, w, h / ratio) };
  }).filter(Boolean);
}

/* ---- words on the canvas ------------------------------------------------ */

const LIGHT_INK = { fill: '#ffffff', stroke: '#000000' };
const DARK_INK = { fill: '#111111', stroke: '' };
const inkFor = ({ dark, color }) => (dark ? DARK_INK : color ? { fill: color, stroke: '#000000' } : LIGHT_INK);
/** What a box decides about looks. `mfAuto` remembers it on the layer, so a new
 *  picture can tell its own choices from ones made by hand and leave those be. */
const looks = (box, fontSize) => ({
  ...box.ink,
  strokeWidth: box.ink.stroke ? Math.max(1, fontSize * 0.08) : 0,
  mfUpper: box.caps,
  mfAuto: { fill: box.ink.fill, caps: box.caps },
});
const isOurInk = ({ fill, stroke, mfAuto }) => (mfAuto ? fill === mfAuto.fill : [LIGHT_INK, DARK_INK].some((ink) => fill === ink.fill && (stroke || '') === ink.stroke));

export class Captions {
  constructor(studio) {
    this.studio = studio;
    this.current = null;
    studio.addEventListener('media', () => { this.current = null; });
    studio.canvas.on('text:changed', ({ target }) => {
      if (target?.mfFit) { this.refit(target); studio.commit('typing'); }
    });
    // Resizing by hand means "I want it this big". Stop adjusting it.
    studio.canvas.on('object:modified', ({ target, action }) => {
      if (target?.mfFit && /^(scale|resiz)/.test(action || '')) target.mfFit = null;
    });
  }

  /** Shrink or grow a caption so its words keep filling the same box. */
  refit(obj) {
    const { studio } = this;
    const unit = studio.canvas.width;
    const size = fitSize(obj.text, (obj.width * obj.scaleX) / unit, obj.mfFit, undefined, obj.fontFamily) * unit;
    const fontSize = Math.max(6, size / obj.scaleY);
    obj.set({ fontSize, strokeWidth: obj.stroke ? Math.max(1, fontSize * (obj.strokeWidth / obj.fontSize)) : 0 });
    studio.rememberObject(obj, ['text', 'fontSize', 'strokeWidth']);
    obj.setCoords();
    studio.canvas.requestRenderAll();
  }

  /** Put a caption back in its box, or size loose text to the picture. */
  fit(obj) {
    const box = this.layout.boxes[obj.mfSlot];
    if (!box) { this.studio.fitText(); return; }
    const [x, y, w, h, , options] = box;
    obj.set(this.geometry({ x, y, w, h, size: 0.05, turn: options?.turn || 0 }));
    this.studio.rememberObject(obj);
    this.refit(obj);
    this.studio.commit();
    this.studio.emit('layers');
  }

  /** The picture's own rectangle on the canvas, without padding. */
  get frame() {
    const { studio } = this;
    const pad = studio.paddingPixels;
    const place = studio.imagePlacement;
    return { left: pad.left + place.x, top: pad.top + place.y, width: place.width, height: place.height };
  }

  /** Text layers that belong to a caption box, in box order. */
  slots() {
    return this.studio.canvas.getObjects()
      .filter((obj) => Number.isInteger(obj.mfSlot) && obj.text != null)
      .sort((a, b) => a.mfSlot - b.mfSlot);
  }

  lines() {
    const lines = [];
    for (const obj of this.slots()) lines[obj.mfSlot] = obj.text;
    return Array.from(lines, (line) => line ?? '');
  }

  get layout() {
    const { media } = this.studio;
    return this.current || findLayout(media?.name, media?.source) || CLASSIC;
  }

  /** Change the words without touching where they sit or how they look. */
  write(lines) {
    const slots = this.slots();
    if (lines.some((line) => line.trim())) { this.sync(this.layout, lines); return; }
    // Mid-rewrite. Keep the layers, and their styling, for the next words.
    this.studio.batch(() => slots.forEach((obj) => {
      obj.set('text', '');
      this.studio.rememberObject(obj, ['text']);
    }), 'joke');
  }

  /** Drop captions that were left without words. */
  tidy() {
    const empty = this.slots().filter((obj) => !obj.text.trim());
    if (empty.length) this.studio.batch(() => this.studio.canvas.remove(...empty));
  }

  geometry(box) {
    const { frame } = this;
    const size = box.size * frame.width;
    return {
      left: frame.left + frame.width * box.x,
      top: frame.top + frame.height * box.y,
      width: frame.width * box.w,
      angle: box.turn,
      scaleX: 1,
      scaleY: 1,
      originX: 'center',
      originY: 'center',
      fontSize: Math.max(6, size),
      mfFit: (box.h * frame.height) / this.studio.canvas.width,
    };
  }

  /** Start over with one text layer per box. Without `lines`, the hints stand in. */
  place(layout, lines) {
    const { studio } = this;
    if (!studio.hasMedia || !layout) return;
    const hints = layout.boxes.map((box) => box[4]);
    const words = [lines, hints].find((list) => list?.some((line) => line?.trim())) || hints.map(() => 'Your text');
    studio.batch(() => {
      studio.canvas.remove(...this.slots());
      this.sync(layout, words);
      const [first] = this.slots();
      if (first) studio.canvas.setActiveObject(first);
    });
  }

  /** Make the captions match `lines`: add what is new, drop what is gone. With
   *  `move`, also put each one in its box and dress it the way the box asks. */
  sync(layout, lines, { move = false } = {}) {
    const { studio, frame } = this;
    this.current = layout;
    const boxes = compose(layout, lines, frame.width / frame.height);
    const slots = new Map(this.slots().map((obj) => [obj.mfSlot, obj]));
    studio.batch(() => {
      studio.canvas.remove(...[...slots.values()].filter((obj) => !boxes.some((box) => box.slot === obj.mfSlot)));
      for (const box of boxes) {
        const obj = slots.get(box.slot);
        const geometry = this.geometry(box);
        const look = looks(box, geometry.fontSize);
        if (!obj) { studio.addText(box.text, { ...geometry, ...look, mfSlot: box.slot }); continue; }

        const patch = {};
        if (move) {
          Object.assign(patch, geometry);
          const { fill, stroke, strokeWidth, mfUpper, mfAuto } = look;
          if (isOurInk(obj)) Object.assign(patch, { fill, stroke, strokeWidth });
          if (!obj.mfAuto || !!obj.mfUpper === obj.mfAuto.caps) patch.mfUpper = mfUpper;
          obj.mfAuto = mfAuto;
        }
        patch.text = patch.mfUpper ?? obj.mfUpper ? upper(box.text) : box.text;
        obj.set(patch);
        studio.rememberObject(obj, Object.keys(patch));
        if (obj.mfFit) this.refit(obj);
        obj.setCoords();
      }
    }, 'joke');
  }

  /** Rearrange: keep the words already written, hint at the rest. */
  arrange(layout) {
    const lines = this.lines();
    this.place(layout, layout.boxes.map((box, i) => lines[i] || box[4]));
  }

  /** A new picture arrived: move the words into its boxes. `written` is the joke
   *  as typed, before any picture put it in capitals or folded lines together. */
  reflow(layout, written = []) {
    const lines = this.lines();
    if (!lines.length) { this.current = layout; return; }
    const same = sameWords(flat(lines), flat(written));
    this.sync(layout, same ? written : lines.map((line, i) => (written[i] && sameWords(line, written[i]) ? written[i] : line)), { move: true });
  }

  /** A white strip above the picture with black words in it. */
  strip(line = 'Your caption') {
    const { studio } = this;
    if (!studio.hasMedia) return null;
    return studio.batch(() => {
      const height = Math.max(studio.paddingPixels.top, Math.round(studio.contentRect.height * 0.2));
      studio.setPad({ top: height, color: '#ffffff', unit: 'px' });
      const width = studio.canvas.width;
      return studio.addText(line, {
        left: width / 2,
        top: studio.paddingPixels.top / 2,
        width: width * 0.94,
        fontSize: Math.max(12, fitSize(line, 0.94, (height * 0.84) / width, 0.075, 'Archivo') * width),
        fontFamily: 'Archivo',
        fontWeight: 'bold',
        mfFit: (height * 0.84) / width,
        fill: '#111111',
        stroke: '',
        strokeWidth: 0,
        mfUpper: false,
      });
    });
  }
}
