// Layer movement, GIF loops, reusable parts, versions and arranging.
import * as fabric from '../vendor/fabric.min.mjs';
import { $, el, uid, toast, fileToDataUrl, loadImage } from './util.js';
import { EXTRA_PROPS } from './studio.js';
import { layerName } from './inspector.js';
import { getLibrary, putLibrary, deleteLibraryItem, getFontFiles } from './store.js';
import { addCustomFont, loadFont } from './fonts.js';

const field = (label, node) => el('label', { class: 'dialog-field' }, [label, node]);
const button = (id, name, fn) => el('button', { ...(id ? { id } : {}), type: 'button', class: 'btn', text: name, onClick: fn });
const hint = (text) => el('p', { class: 'hint', text });
const choose = (id, entries, value) => {
  const node = el('select', { id }, entries.map(([v, name]) => el('option', { value: v, text: name }))); node.value = value; return node;
};
const clone = (value) => JSON.parse(JSON.stringify(value));
const poseKeys = ['left', 'top', 'scaleX', 'scaleY', 'angle', 'opacity'];
const styleKeys = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fill', 'stroke', 'strokeWidth', 'charSpacing', 'lineHeight', 'textAlign', 'mfUpper', 'shadow'];

export class Creative {
  constructor(studio, bench) {
    this.studio = studio;
    this.bench = bench;
    $('#loop-open').onclick = () => bench.safe(() => this.loopDialog());
    $('#versions-open').addEventListener('click', () => bench.safe(() => this.versionDialog()));
    $('#arrange-open').onclick = () => bench.safe(() => this.arrangeDialog());
    this.installGuides();
    this.installParts();
  }

  requireAnimation() { this.bench.requireMedia(); if (!this.studio.isAnimated) throw new Error('Load a GIF first.'); }

  poseDialog() {
    this.requireAnimation();
    const s = this.studio;
    const obj = s.selected();
    if (!obj) throw new Error('Select a layer first.');
    s.pause();
    const current = s.pose(obj);
    const config = obj.mfAnimation?.kind === 'poses' ? obj.mfAnimation : {};
    const poses = { start: config.start || current, end: config.end || current };
    // name, and the range the field accepts; percentages are stored as fractions
    const fields = {
      left: ['X', -10000, 10000], top: ['Y', -10000, 10000], scaleX: ['Width %', 1, 10000], scaleY: ['Height %', 1, 10000], angle: ['Rotation °', -10000, 10000], opacity: ['Opacity %', 0, 100],
    };
    const isPercent = (key) => ['scaleX', 'scaleY', 'opacity'].includes(key);
    const columns = ['start', 'end'].map((role) => el('section', { class: 'pose-column' }, [
      el('h3', { text: role === 'start' ? 'Starts here' : 'Ends here' }),
      ...poseKeys.map((key) => this.bench.number(fields[key][0], `pose-${role}-${key}`, Number((poses[role][key] * (isPercent(key) ? 100 : 1)).toFixed(2)), fields[key][1], fields[key][2])),
      button(`pose-capture-${role}`, 'Use where it is now', () => {
        s.capturePose(role);
        this.bench.dialog.close();
        toast(role === 'start' ? 'Start saved. Move the layer, then set where it ends.' : 'End saved. Press play to see it move.', 'good');
      }),
    ]));
    const easing = choose('pose-easing', [['linear', 'Steady'], ['smooth', 'Smooth'], ['ease-in', 'Slow start'], ['ease-out', 'Slow finish']], config.easing || 'smooth');
    this.bench.openDialog('Move between two poses', [
      hint('Save where the layer starts, move it on the canvas, then save where it ends. Or type both below.'),
      el('div', { class: 'pose-columns' }, columns),
      field('Movement', easing),
      this.bench.number('Lasts (ms, 0 for as long as the layer shows)', 'pose-duration', config.duration || 0, 0, 10000),
      button('pose-remove', 'Remove the movement', () => { s.setAnimation({ kind: 'none' }); this.bench.dialog.close(); }),
    ], () => {
      const read = (role) => Object.fromEntries(poseKeys.map((key) => [key, +$(`#pose-${role}-${key}`).value / (isPercent(key) ? 100 : 1)]));
      s.setAnimation({ kind: 'poses', start: read('start'), end: read('end'), duration: +$('#pose-duration').value, easing: easing.value });
    });
  }

  loopDialog() {
    this.requireAnimation();
    this.bench.openDialog('Loop', [
      field('Play forward, then backward', el('input', { id: 'loop-pingpong', type: 'checkbox' })),
      this.bench.number('Hold the last frame (ms)', 'loop-hold', 0, 0, 5000),
      this.bench.number('Fade back to the start over (frames, 0 for none)', 'loop-transition', 0, 0, 60),
      this.bench.number('Length of each fade frame (ms)', 'loop-delay', 40, 10, 1000),
      hint('This adds frames to the end. Layers follow along, and Undo takes it all back.'),
    ], () => this.studio.loopFrames({ pingpong: $('#loop-pingpong').checked, hold: +$('#loop-hold').value, transition: +$('#loop-transition').value, delay: +$('#loop-delay').value }));
  }

  arrangeDialog() {
    this.bench.requireMedia();
    const s = this.studio;
    const selected = new Set(s.canvas.getActiveObjects());
    s.canvas.discardActiveObject();
    const layers = s.layers();
    const list = el('div', { class: 'arrange-list' }, layers.map((layer, i) => field(layerName(layer), el('input', { type: 'checkbox', 'data-object': i, checked: selected.has(layer.obj) }))));
    const action = choose('arrange-action', [
      ['left', 'Line up left edges'], ['right', 'Line up right edges'], ['top', 'Line up top edges'], ['bottom', 'Line up bottom edges'],
      ['center-x', 'Line up centers, side to side'], ['center-y', 'Line up centers, top to bottom'],
      ['canvas-x', 'Center on the picture, side to side'], ['canvas-y', 'Center on the picture, top to bottom'],
      ['distribute-x', 'Equal gaps across'], ['distribute-y', 'Equal gaps down'], ['group', 'Group'], ['ungroup', 'Ungroup'],
    ], 'left');
    this.bench.openDialog('Arrange layers', [
      list, field('Do this', action), hint('You can also Shift-click layers on the canvas and use the buttons on the right.'),
    ], () => {
      const picked = [...list.querySelectorAll('input:checked')].map((n) => layers[+n.dataset.object].obj);
      if (action.value === 'group') s.groupLayers(picked);
      else if (action.value === 'ungroup') { if (picked.length !== 1) throw new Error('Choose one group.'); s.ungroupLayer(picked[0]); }
      else s.arrange(picked, action.value);
    });
  }

  installGuides() {
    const s = this.studio;
    this.guides = el('canvas', { class: 'creative-guides', 'aria-hidden': 'true', hidden: true }); s.canvas.upperCanvasEl.parentElement.append(this.guides);
    s.addEventListener('guides', () => {
      this.guides.width = s.canvas.width; this.guides.height = s.canvas.height;
      this.guides.style.width = s.canvas.upperCanvasEl.style.width; this.guides.style.height = s.canvas.upperCanvasEl.style.height; this.guides.hidden = false;
      const ctx = this.guides.getContext('2d'), g = s.snapGuides || {}; ctx.strokeStyle = '#ff2d95'; ctx.lineWidth = 1.5 / s.displayScale;
      if (g.x != null) { ctx.beginPath(); ctx.moveTo(g.x, 0); ctx.lineTo(g.x, this.guides.height); ctx.stroke(); }
      if (g.y != null) { ctx.beginPath(); ctx.moveTo(0, g.y); ctx.lineTo(this.guides.width, g.y); ctx.stroke(); }
    });
    s.canvas.on('mouse:up', () => { this.guides.hidden = true; });
    for (const name of ['media', 'frame', 'view']) s.addEventListener(name, () => { this.guides.hidden = true; });
  }

  installParts() {
    $('#part-save').onclick = () => this.bench.safe(() => this.savePart());
    $('#part-style-save').onclick = () => this.bench.safe(() => this.savePart(true));
    const input = $('#part-file');
    $('#part-upload').onclick = () => input.click();
    input.onchange = () => this.bench.safe(async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const { img } = await loadImage(await fileToDataUrl(file));
      const obj = new fabric.FabricImage(img, { mfKind: 'image', mfName: file.name, originX: 'center', originY: 'center' });
      obj.scale(Math.min(1, 600 / Math.max(obj.width, obj.height)));
      await this.storePart([obj], $('#part-name').value.trim() || file.name.replace(/\.[^.]+$/, ''));
      await this.renderParts();
    });
    this.renderParts();
    this.studio.stageEl.addEventListener('dragover', (e) => { if ([...e.dataTransfer.types].includes('text/x-memeforge-part')) e.preventDefault(); });
    this.studio.stageEl.addEventListener('drop', (e) => {
      const id = e.dataTransfer.getData('text/x-memeforge-part'); if (!id) return;
      e.preventDefault(); e.stopPropagation();
      const b = this.studio.canvas.upperCanvasEl.getBoundingClientRect();
      this.bench.safe(() => this.addPart(id, { x: (e.clientX - b.left) * this.studio.canvas.width / b.width, y: (e.clientY - b.top) * this.studio.canvas.height / b.height }));
    });
  }

  async renderParts() {
    const entries = await getLibrary('parts');
    const host = $('#part-list');
    host.replaceChildren(...entries.map((item) => {
      const card = el('article', { class: 'part-card', draggable: 'true', 'data-part': item.id, title: 'Drag onto the picture, or press Add' }, [
        item.thumb ? el('img', { src: item.thumb, alt: '' }) : null,
        el('strong', { text: item.name }),
        el('small', { text: item.kind === 'style' ? 'Text style' : 'Layers' }),
        el('div', { class: 'btn-row' }, [
          button('', item.kind === 'style' ? 'Apply' : 'Add', () => this.bench.safe(() => this.addPart(item.id))),
          button('', 'Delete', () => this.bench.safe(async () => {
            await deleteLibraryItem('parts', item.id);
            await this.renderParts();
            toast(`Deleted “${item.name}”.`, '', { label: 'Undo', run: async () => { await putLibrary('parts', item); await this.renderParts(); } });
          })),
        ]),
      ]);
      card.ondragstart = (e) => { e.dataTransfer.setData('text/x-memeforge-part', item.id); e.dataTransfer.effectAllowed = 'copy'; };
      return card;
    }));
  }

  async partThumbnail(objects) {
    const copies = await fabric.util.enlivenObjects(objects.map((o) => o.toObject(EXTRA_PROPS)));
    const bounds = copies.map((o) => o.getBoundingRect());
    const left = Math.min(...bounds.map((b) => b.left)), top = Math.min(...bounds.map((b) => b.top));
    const width = Math.max(1, Math.max(...bounds.map((b) => b.left + b.width)) - left), height = Math.max(1, Math.max(...bounds.map((b) => b.top + b.height)) - top);
    const factor = Math.min(200 / width, 130 / height, 1);
    const canvas = new fabric.StaticCanvas(document.createElement('canvas'), { width: 220, height: 150, enableRetinaScaling: false, renderOnAddRemove: false });
    try {
      for (const obj of copies) { obj.set({ left: (obj.left - left) * factor + (220 - width * factor) / 2, top: (obj.top - top) * factor + (150 - height * factor) / 2, scaleX: obj.scaleX * factor, scaleY: obj.scaleY * factor }); canvas.add(obj); }
      canvas.renderAll(); return canvas.toDataURL({ format: 'png' });
    } finally { await canvas.dispose(); }
  }

  async storePart(objects, name) {
    const entries = objects.map((o) => o.toObject(EXTRA_PROPS));
    await putLibrary('parts', { id: uid(), name, kind: 'part', objects: entries, thumb: await this.partThumbnail(objects), fontFiles: await getFontFiles() });
  }

  async savePart(style = false) {
    this.bench.requireMedia(); const s = this.studio, picked = s.canvas.getActiveObjects().slice();
    if (!picked.length) throw new Error('Select a layer first.');
    s.pause(); s.canvas.discardActiveObject();
    const name = $('#part-name').value.trim() || (style ? 'My text style' : 'My part');
    if (style) {
      const obj = picked[0]; if (obj.text == null) throw new Error('Select a text layer to save its style.');
      const props = Object.fromEntries(styleKeys.filter((k) => obj[k] !== undefined).map((k) => [k, clone(obj[k])]));
      await putLibrary('parts', { id: uid(), name, kind: 'style', style: props, fontFiles: await getFontFiles() });
    } else await this.storePart(picked, name);
    if (picked.length === 1) s.canvas.setActiveObject(picked[0]); $('#part-name').value = ''; await this.renderParts(); toast(`Saved “${name}” to your parts.`, 'good');
  }

  async addPart(id, point) {
    this.bench.requireMedia(); const item = (await getLibrary('parts')).find((p) => p.id === id);
    if (!item) throw new Error('That part is no longer saved.');
    for (const entry of item.fontFiles || []) await addCustomFont(new File([entry.blob], entry.name));
    const s = this.studio, selected = s.selected(); s.pause(); s.canvas.discardActiveObject();
    if (item.kind === 'style') {
      const target = (selected?.text != null ? selected : null) || s.canvas.getObjects().find((obj) => obj.text != null) || s.addText('Your text');
      s.canvas.setActiveObject(target); await loadFont(item.style.fontFamily); s.update(item.style); return target;
    }
    const objects = await fabric.util.enlivenObjects(item.objects);
    const strip = (obj) => {
      for (const key of ['mfBase', 'mfOverrides', 'mfFrameIds', 'mfStart', 'mfEnd', 'mfAnimation', 'mfCell', 'mfSlot', 'mfFit', 'mfAuto']) delete obj[key]; obj._motion = null;
      if (obj.type === 'group') { obj.set('objectCaching', false); obj.getObjects().forEach(strip); }
      obj.mfBase = s.objectProps(obj);
    };
    objects.forEach(strip);
    for (const family of new Set([...s.walkObjects(objects)].map((o) => o.fontFamily).filter(Boolean))) await loadFont(family);
    let root = objects[0];
    if (objects.length > 1) { root = new fabric.Group(objects, { objectCaching: false, mfKind: 'group', mfName: item.name, layoutManager: new fabric.LayoutManager(new fabric.FixedLayout()) }); for (const obj of objects) { obj.mfBase = s.objectProps(obj); } }
    const b = root.getBoundingRect(), target = point || { x: s.canvas.width / 2, y: s.canvas.height / 2 };
    root.set({ left: root.left + target.x - b.left - b.width / 2, top: root.top + target.y - b.top - b.height / 2 }); delete root.mfBase;
    s.canvas.add(root); s.canvas.setActiveObject(root); s.applyFrame(); s.paintMedia(); s.emit('layers'); s.emit('selection'); return root;
  }

  versionKind() { return `versions.${this.bench.hooks.getProjectId()}`; }

  async saveVersion(name) {
    this.bench.requireMedia(); this.studio.pause();
    const scale = Math.min(1, 480 / Math.max(this.studio.canvas.width, this.studio.canvas.height));
    const item = { id: uid(), name: name.trim() || 'Version', at: Date.now(), project: this.studio.toProject(this.bench.hooks.projectTitle.value), fontFiles: await getFontFiles(), thumb: await fileToDataUrl(await this.studio.toBlob({ type: 'image/png', scale })) };
    await putLibrary(this.versionKind(), item, 20); return item;
  }

  async restoreVersion(id) {
    const item = (await getLibrary(this.versionKind())).find((v) => v.id === id);
    if (!item) throw new Error('That version is no longer saved.');
    const projectId = this.bench.hooks.getProjectId(); await this.saveVersion(`Before restoring ${item.name}`);
    const ok = await this.bench.hooks.openProject({ ...item.project, id: projectId, fontFiles: item.fontFiles });
    if (!ok) throw new Error('That version could not be restored.');
    this.bench.dialog.close(); return true;
  }

  async versionDialog() {
    this.bench.requireMedia();
    const entries = await getLibrary(this.versionKind());
    const name = el('input', { id: 'version-name', type: 'text', placeholder: 'Name this version', maxlength: 100, 'aria-label': 'Version name' });
    const left = choose('version-left', [['current', 'Right now'], ...entries.map((v) => [v.id, v.name])], 'current');
    const right = choose('version-right', entries.map((v) => [v.id, v.name]), entries[0]?.id || '');
    const compare = el('div', { id: 'version-compare', class: 'version-compare' });
    const list = el('div', { class: 'version-list' }, entries.map((item) => el('article', { class: 'version-card', 'data-version': item.id }, [
      el('strong', { text: item.name }), el('small', { text: new Date(item.at).toLocaleString() }),
      button('', 'Restore', () => this.bench.safe(() => this.restoreVersion(item.id))),
      button('', 'Delete', () => this.bench.safe(async () => { await deleteLibraryItem(this.versionKind(), item.id); await this.versionDialog(); })),
    ])));
    const preview = async (value) => {
      if (value === 'current') return { name: 'Right now', project: this.studio.toProject(this.bench.hooks.projectTitle.value), thumb: await fileToDataUrl(await this.studio.toBlob({ scale: Math.min(1, 480 / Math.max(this.studio.canvas.width, this.studio.canvas.height)) })) };
      return entries.find((v) => v.id === value);
    };
    const showBoth = async () => {
      const items = await Promise.all([preview(left.value), preview(right.value)]);
      if (items.some((v) => !v)) throw new Error('Save a version first.');
      compare.replaceChildren(...items.map((v) => {
        const state = JSON.parse(v.project.state);
        const frames = state.timeline?.length || 1;
        return el('figure', {}, [el('figcaption', { text: v.name }), el('img', { src: v.thumb, alt: v.name }), el('small', { text: `${state.objects.length} ${state.objects.length === 1 ? 'layer' : 'layers'}${frames > 1 ? `, ${frames} frames` : ''}` })]);
      }));
    };
    this.bench.openDialog('Versions', [
      hint('Keep up to 20 versions of this meme on this device. Restoring one saves what you have now first.'),
      name, button('version-save', 'Save this version', () => this.bench.safe(async () => { await this.saveVersion(name.value); await this.versionDialog(); })), list,
      ...(entries.length ? [field('Compare', left), field('with', right), button('versions-compare', 'Compare side by side', () => this.bench.safe(showBoth)), compare] : []),
    ], () => {}, 'Done');
  }
}
