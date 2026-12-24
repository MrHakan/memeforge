// The right-hand column: the stack of layers, and settings for the selected one.

import Sortable from '../vendor/sortable.esm.js';
import { $, el, icon, upper } from './util.js';
import { TEXT_PRESETS } from './studio.js';
import { loadFont } from './fonts.js';
import { styleButton, swatches, dressSamples } from './panels.js';

const KIND_NAMES = { text: 'Text', sticker: 'Sticker', shape: 'Shape', drawing: 'Drawing', image: 'Picture', region: 'Effect', mask: 'Effect', group: 'Group' };
const SHAPE_NAMES = { rect: 'Box', ellipse: 'Oval', arrow: 'Arrow', bubble: 'Speech bubble', bar: 'Censor bar' };
const EFFECT_NAMES = { blur: 'Blur', pixelate: 'Pixelate', filter: 'Color' };
const MOTIONS = [['none', 'Still'], ['fade', 'Fade in'], ['slide', 'Slide in'], ['shake', 'Shake'], ['zoom', 'Zoom in']];

export function layerName({ obj, kind, name }) {
  if (kind === 'shape') return SHAPE_NAMES[name] || 'Shape';
  if (obj.mfRegion) return `${EFFECT_NAMES[obj.mfRegion.kind] || 'Effect'} ${obj.mfMask ? 'brush' : 'box'}`;
  return name || KIND_NAMES[kind] || 'Layer';
}

const heading = (text) => el('h3', { text });
const row = (...nodes) => el('div', { class: 'row' }, nodes);

function field(label, control) {
  return el('div', { class: 'field' }, [el('span', { text: label }), control]);
}

function slider(label, { min, max, step = 1, value, format = (v) => v, onInput, onDone }) {
  // Not an <output>: inside a label it would take the label for itself.
  const out = el('b', { class: 'value', text: format(value) });
  return el('label', { class: 'field' }, [
    el('span', {}, [label, out]),
    el('input', {
      type: 'range', min, max, step, value,
      onInput: (e) => { const v = parseFloat(e.target.value); out.textContent = format(v); onInput(v); },
      onChange: () => onDone?.(),
    }),
  ]);
}

/** A pressable button: an icon with a tooltip, or a word. */
function toggle(label, { on = false, glyph, onClick }) {
  return el('button', { class: 'toggle', type: 'button', title: label, 'aria-label': label, 'aria-pressed': String(on), onClick }, [glyph ? icon(glyph) : label]);
}

const tool = (label, glyph, onClick, id) => el('button', { class: 'icon-btn', type: 'button', title: label, 'aria-label': label, id, onClick }, [icon(glyph)]);

export class Inspector {
  constructor(studio, { captions, hooks }) {
    this.studio = studio;
    this.captions = captions;
    this.hooks = hooks;
    this.host = $('#inspector-body');
    this.list = $('#layer-list');
    this.openFolds = new Set();

    Sortable.create(this.list, {
      animation: 130,
      handle: '.layer-grip',
      ghostClass: 'sortable-ghost',
      onEnd: (e) => {
        const top = studio.canvas.getObjects().length - 1; // the list runs top layer first
        studio.reorder(top - e.oldIndex, top - e.newIndex);
      },
    });

    studio.addEventListener('frame', () => { if (!studio.playing) this.schedule(); });
    for (const evt of ['selection', 'layers', 'history', 'media']) studio.addEventListener(evt, () => this.schedule());
    this.render();
  }

  /** Renders are coalesced into a frame: rebuilding this panel from inside a
   *  blur handler (which is where "commit on change" fires) throws. */
  schedule() {
    if (this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      this.render();
    });
  }

  render() {
    this.renderLayers();
    this.renderSelection();
  }

  /* ---------------- layers ---------------- */

  renderLayers() {
    const { studio } = this;
    const layers = studio.layers().reverse();
    $('#layer-count').textContent = layers.length || '';
    $('#arrange-open').hidden = layers.length < 2;
    $('#clear-btn').hidden = !layers.length;
    if (!layers.length) {
      this.list.replaceChildren(el('p', { class: 'empty-note', text: 'Text, stickers and drawings stack up here.' }));
      return;
    }
    const active = new Set(studio.canvas.getActiveObjects());
    this.list.replaceChildren(...layers.map((layer) => {
      const { obj, kind } = layer;
      // Switched off by hand, as opposed to not being on this frame of the GIF.
      const frame = studio.media?.frames?.[studio.frameIndex]?.id;
      const hidden = { ...obj.mfBase, ...obj.mfOverrides?.[frame] }.visible === false;
      const name = layerName(layer);
      return el('div', { class: `layer${active.has(obj) ? ' is-on' : ''}${hidden ? ' is-hidden' : ''}${obj.visible === false ? ' is-away' : ''}`, style: { '--k': `var(--k-${kind})` } }, [
        el('span', { class: 'layer-grip', title: 'Drag to restack' }, [icon('grip')]),
        el('button', { class: 'layer-open', type: 'button', title: `${KIND_NAMES[kind] || 'Layer'}: ${name}`, onClick: () => this.select(obj) }, [el('span', { text: name })]),
        tool(hidden ? `Show ${name}` : `Hide ${name}`, hidden ? 'eye-off' : 'eye', () => {
          obj.set('visible', hidden);
          studio.rememberObject(obj, ['visible']);
          studio.applyFrame();
          studio.paintMedia();
          studio.commit();
          studio.emit('layers');
        }),
      ]);
    }));
  }

  select(obj) {
    const { studio } = this;
    studio.setDrawing('none');
    studio.canvas.setActiveObject(obj);
    studio.canvas.requestRenderAll();
    studio.emit('selection');
  }

  /* ---------------- the selected layer ---------------- */

  renderSelection() {
    const { studio, host } = this;
    const obj = studio.selected();
    const several = studio.canvas.getActiveObjects().length > 1;

    // Don't yank a control out from under someone mid-drag or mid-sentence.
    const focused = document.activeElement;
    const busy = focused && host.contains(focused) && (focused.tagName === 'TEXTAREA' || ['range', 'color'].includes(focused.type));
    if (busy && obj === this.current) return;
    this.current = obj;

    const scroll = host.scrollTop;
    host.hidden = !obj && !several;
    host.replaceChildren();
    if (several) this.renderSeveral();
    else if (obj) this.renderOne(obj);
    host.scrollTop = scroll;
  }

  renderSeveral() {
    const { studio } = this;
    const objects = studio.canvas.getActiveObjects().slice();
    const act = (label, glyph, action) => tool(label, glyph, () => this.hooks.safe(() => studio.arrange(objects, action)));
    this.host.append(
      el('div', { class: 'insp-head' }, [
        el('h2', { text: `${objects.length} layers` }),
        tool('Delete', 'trash', () => studio.removeSelected()),
      ]),
      el('button', { class: 'btn btn-block', type: 'button', onClick: () => this.hooks.safe(() => studio.groupLayers(objects)) }, [icon('group'), 'Group']),
      heading('Line up'),
      el('div', { class: 'toggles' }, [
        act('Left edges', 'edge-left', 'left'), act('Centers, side to side', 'center-x', 'center-x'),
        act('Top edges', 'edge-top', 'top'), act('Centers, top to bottom', 'center-y', 'center-y'),
        ...(objects.length > 2 ? [act('Equal gaps across', 'space-x', 'distribute-x'), act('Equal gaps down', 'space-y', 'distribute-y')] : []),
      ]),
    );
  }

  renderOne(obj) {
    const { studio, host } = this;
    const isText = obj.text != null && obj.mfKind !== 'sticker';
    const kind = obj.mfKind || (isText ? 'text' : 'shape');
    const restack = (method) => () => { studio.canvas[method](obj); studio.commit(); studio.emit('layers'); };

    host.append(el('div', { class: 'insp-head' }, [
      el('h2', { text: KIND_NAMES[kind] || 'Layer' }),
      tool('Bring to front', 'front', restack('bringObjectToFront')),
      tool('Send to back', 'back', restack('sendObjectToBack')),
      tool('Duplicate (Ctrl+D)', 'copy', () => studio.duplicateSelected()),
      tool('Delete', 'trash', () => studio.removeSelected()),
    ]));

    if (isText) this.renderText(obj);
    else if (kind === 'shape') this.renderShape(obj);
    else if (kind === 'sticker') this.renderSticker(obj);
    else if (obj.mfRegion) this.renderEffect(obj);
    else if (kind === 'group') {
      host.append(el('button', { class: 'btn btn-block', type: 'button', onClick: () => this.hooks.safe(() => studio.ungroupLayer(obj)) }, [icon('group'), 'Ungroup']));
    }
    if (studio.isAnimated) this.renderTiming(obj);
    host.append(this.fold('Position', [
      el('div', { class: 'toggles' }, [
        toggle('Center side to side', { glyph: 'center-x', onClick: () => studio.alignSelected('x') }),
        toggle('Center top to bottom', { glyph: 'center-y', onClick: () => studio.alignSelected('y') }),
        toggle('Flip sideways', { glyph: 'flip-x', on: !!obj.flipX, onClick: () => studio.update({ flipX: !obj.flipX }) }),
        toggle('Flip upside down', { glyph: 'flip-y', on: !!obj.flipY, onClick: () => studio.update({ flipY: !obj.flipY }) }),
        toggle(obj.lockMovementX ? 'Unlock position' : 'Lock position', {
          glyph: obj.lockMovementX ? 'lock' : 'unlock',
          on: !!obj.lockMovementX,
          onClick: () => studio.update({ lockMovementX: !obj.lockMovementX, lockMovementY: !obj.lockMovementY }),
        }),
      ]),
      this.live('Opacity', 'opacity', { min: 10, max: 100, value: Math.round((obj.opacity ?? 1) * 100), format: (v) => `${v}%`, map: (v) => v / 100 }),
      this.live('Rotation', 'angle', { min: -180, max: 180, value: Math.round(((obj.angle || 0) + 540) % 360 - 180), format: (v) => `${v}°` }),
    ], !isText));
  }

  /** A slider that previews while dragging and records one step on release. */
  live(label, prop, { map = (v) => v, extra = () => ({}), ...options }) {
    return slider(label, {
      ...options,
      onInput: (v) => this.studio.update({ [prop]: map(v), ...extra(v) }, { commit: false }),
      onDone: () => this.studio.commit(),
    });
  }

  color(label, prop, value, extra) {
    const { studio } = this;
    const pick = (color, commit) => studio.update({ [prop]: color, ...extra?.() }, { commit });
    return field(label, row(
      el('input', { type: 'color', value: hex(value), 'aria-label': `${label} color`, onInput: (e) => pick(e.target.value, false), onChange: () => studio.commit() }),
      el('div', { class: 'swatches' }, swatches((color) => pick(color, true))),
    ));
  }

  /** A section that remembers whether you left it open. */
  fold(title, nodes, open = false) {
    const key = title.toLowerCase();
    const node = el('details', { class: 'fold', open: open || this.openFolds.has(key) }, [el('summary', { text: title }), el('div', { class: 'stack' }, nodes)]);
    node.addEventListener('toggle', () => { if (node.open) this.openFolds.add(key); else this.openFolds.delete(key); });
    return node;
  }

  renderText(obj) {
    const { studio, host } = this;
    const area = el('textarea', {
      rows: 2,
      'aria-label': 'Words',
      onInput: (e) => {
        studio.update({ text: obj.mfUpper ? upper(e.target.value) : e.target.value }, { commit: false });
        if (obj.mfFit) this.captions.refit(obj);
      },
      onChange: () => studio.commit(),
    });
    area.value = obj.text || '';
    dressSamples();

    const align = (value, glyph) => toggle(`Align ${value}`, { glyph: `align-${glyph}`, on: obj.textAlign === value, onClick: () => studio.update({ textAlign: value }) });
    const outlineWidth = () => (obj.strokeWidth > 0 ? {} : { strokeWidth: Math.max(1, obj.fontSize * 0.08) });

    host.append(
      area,
      el('button', { class: 'btn btn-block font-pick', type: 'button', title: 'Change font', onClick: () => this.hooks.onPickFont() }, [
        el('span', { text: obj.fontFamily, style: { fontFamily: `"${obj.fontFamily}"` } }), icon('chevron'),
      ]),
      el('div', { class: 'styles' }, Object.keys(TEXT_PRESETS).map((name) => styleButton(name, (n) => this.applyTextPreset(obj, n)))),
      this.live('Size', 'fontSize', { min: 8, max: Math.max(260, Math.ceil(obj.fontSize * obj.scaleY)), value: Math.round(obj.fontSize * obj.scaleY), format: (v) => `${v}px`, map: (v) => v / (obj.scaleY || 1), extra: () => { obj.mfFit = null; return {}; } }),
      el('div', { class: 'toggles' }, [
        toggle('AA', { on: !!obj.mfUpper, onClick: () => studio.update({ mfUpper: !obj.mfUpper }) }),
        toggle('Bold', { on: obj.fontWeight === 'bold', onClick: () => studio.update({ fontWeight: obj.fontWeight === 'bold' ? 'normal' : 'bold' }) }),
        toggle('Italic', { on: obj.fontStyle === 'italic', onClick: () => studio.update({ fontStyle: obj.fontStyle === 'italic' ? 'normal' : 'italic' }) }),
        toggle('Shadow', { on: !!obj.shadow, onClick: () => studio.update({ shadow: obj.shadow ? null : 'rgba(0,0,0,0.6) 0px 4px 14px' }) }),
      ]),
      el('div', { class: 'toggles' }, [align('left', 'left'), align('center', 'center'), align('right', 'right'), toggle('Fit to box', { onClick: () => this.captions.fit(obj) })]),
      this.color('Fill', 'fill', obj.fill),
      this.color('Outline', 'stroke', obj.stroke || '#000000', outlineWidth),
      this.live('Outline thickness', 'strokeWidth', { min: 0, max: 40, step: 0.5, value: Math.round((obj.strokeWidth || 0) * 2) / 2, format: (v) => `${v}px`, extra: () => ({ stroke: obj.stroke || '#000000' }) }),
      this.fold('Spacing', [
        this.live('Between lines', 'lineHeight', { min: 0.7, max: 2, step: 0.05, value: obj.lineHeight || 1.05, format: (v) => v.toFixed(2) }),
        this.live('Between letters', 'charSpacing', { min: -100, max: 800, step: 10, value: obj.charSpacing || 0, format: (v) => `${Math.round(v / 10)}` }),
      ]),
    );
  }

  renderSticker(obj) {
    this.host.append(this.live('Size', 'scaleX', { min: 5, max: 300, value: Math.round((obj.scaleX || 1) * 100), format: (v) => `${v}%`, map: (v) => v / 100, extra: (v) => ({ scaleY: v / 100 }) }));
  }

  renderShape(obj) {
    const { studio } = this;
    this.host.append(
      this.color('Fill', 'fill', obj.fill || '#ff2d2d'),
      el('button', { class: 'btn', type: 'button', text: obj.fill ? 'Remove the fill' : 'Fill it in', onClick: () => studio.update({ fill: obj.fill ? '' : '#ff2d2d', ...(obj.fill && !obj.stroke ? { stroke: '#ff2d2d', strokeWidth: 4 } : {}) }) }),
      this.color('Outline', 'stroke', obj.stroke || '#ffffff'),
      this.live('Outline thickness', 'strokeWidth', { min: 0, max: 40, step: 0.5, value: obj.strokeWidth || 0, format: (v) => `${v}px`, extra: () => ({ stroke: obj.stroke || '#ffffff' }) }),
    );
  }

  renderEffect(obj) {
    const { studio } = this;
    const region = obj.mfRegion;
    const change = (patch, commit) => studio.update({ mfRegion: { ...obj.mfRegion, ...patch } }, { commit });
    const dial = (label, key, min, max, fallback, unit) => slider(label, {
      min, max, value: region[key] ?? fallback, format: (v) => `${v}${unit}`, onInput: (v) => change({ [key]: v }, false), onDone: () => studio.commit(),
    });
    this.host.append(
      el('div', { class: 'seg', role: 'group', 'aria-label': 'Effect' }, Object.entries(EFFECT_NAMES).map(([kind, name]) => el('button', {
        type: 'button', 'data-effect': kind, 'aria-pressed': String(region.kind === kind), text: name, onClick: () => change({ kind }, true),
      }))),
      ...(region.kind === 'filter' ? [dial('Saturation', 'saturate', 0, 400, 0, '%'), dial('Contrast', 'contrast', 0, 300, 100, '%')] : [dial('Strength', 'strength', 1, 100, 12, '')]),
      ...(obj.mfMask ? [this.live('Brush size', 'mfMaskWidth', { min: 1, max: 100, value: obj.mfMaskWidth || obj.strokeWidth, format: (v) => `${v}px`, extra: (v) => ({ strokeWidth: v }) })] : []),
    );
  }

  /** GIFs only: when the layer shows, and how it moves. */
  renderTiming(obj) {
    const { studio } = this;
    const { frames } = studio.media;
    const shown = obj.mfFrameIds ? frames.map((f, i) => (obj.mfFrameIds.includes(f.id) ? i : -1)).filter((i) => i >= 0) : [0, frames.length - 1];
    const number = (label, value) => el('input', { type: 'number', min: 1, max: frames.length, value, 'aria-label': label });
    const from = number('First frame', (shown[0] ?? studio.frameIndex) + 1);
    const to = number('Last frame', (shown.at(-1) ?? studio.frameIndex) + 1);
    const apply = () => studio.setLayerRange(+from.value - 1, +to.value - 1);
    from.addEventListener('change', apply);
    to.addEventListener('change', apply);

    const motion = obj.mfAnimation;
    const set = (patch) => this.hooks.safe(() => studio.setAnimation({ kind: 'none', duration: 500, strength: 20, ...motion, ...patch }));
    const kind = el('select', { 'aria-label': 'Motion', onChange: (e) => set({ kind: e.target.value }) }, [
      ...MOTIONS.map(([value, text]) => el('option', { value, text })),
      ...(motion?.kind === 'poses' ? [el('option', { value: 'poses', text: 'Between two poses' })] : []),
    ]);
    kind.value = motion?.kind || 'none';
    const simple = motion && !['none', 'poses'].includes(motion.kind);

    this.host.append(
      heading('On the timeline'),
      el('button', {
        class: 'btn btn-block', type: 'button', id: 'inspector-all-frames', text: 'Use this look on every frame',
        title: 'Copies how the layer looks right now to the whole GIF, replacing per-frame edits and motion',
        onClick: () => studio.applyLayerToAllFrames(obj),
      }),
      field('Show from frame', row(from, 'to', to)),
      field('Motion', kind),
      ...(simple ? [
        slider('Lasts', { min: 50, max: 5000, step: 50, value: motion.duration, format: (v) => `${(v / 1000).toFixed(2)}s`, onInput: () => {}, onDone: () => {} }),
        slider(motion.kind === 'zoom' ? 'Zoom' : 'Distance', { min: 1, max: 100, value: motion.strength, format: (v) => (motion.kind === 'zoom' ? `${v}%` : `${v}px`), onInput: () => {}, onDone: () => {} }),
      ].filter((node, i) => !(motion.kind === 'fade' && i === 1)).map((node, i) => {
        node.querySelector('input').addEventListener('change', (e) => set({ [i ? 'strength' : 'duration']: +e.target.value }));
        return node;
      }) : []),
      el('button', { class: 'btn btn-block', type: 'button', id: 'poses-open', onClick: () => this.hooks.onPoses() }, [icon('motion'), 'Move between two poses']),
    );
  }

  async applyTextPreset(obj, name) {
    const preset = TEXT_PRESETS[name];
    if (!preset || !obj) return;
    const { strokeWidth, ...rest } = preset;
    await loadFont(preset.fontFamily);
    this.studio.update({ ...rest, strokeWidth: Math.max(0, obj.fontSize * strokeWidth) }, { commit: false });
    if (obj.mfFit) this.captions.refit(obj);
    this.studio.commit();
    this.render();
  }
}

function hex(color) {
  if (typeof color !== 'string' || !color.startsWith('#')) return '#ffffff';
  if (color.length === 4) return `#${[...color.slice(1)].map((c) => c + c).join('')}`;
  return color.slice(0, 7);
}
