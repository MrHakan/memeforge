// The bench itself: project files, dialogs, zoom and pan, cropping, collages
// and the right-click menu.

import { $, $$, el, toast, downloadBlob, slug, uid, clamp, fileToDataUrl, loadImage } from './util.js';
import { getFontFiles, addFontFile, putLibrary } from './store.js';
import { addCustomFont } from './fonts.js';

const MAX_PROJECT_BYTES = 64 * 1024 * 1024;

export class Workbench {
  constructor(studio, hooks) {
    this.studio = studio;
    this.hooks = hooks;
    this.dialog = $('#editor-dialog');
    this.menu = $('#context-menu');
    this.pointers = new Map();
    this.studio.snapping = true;
    this.safe = this.safe.bind(this);
    this.wireDialog();
    this.wireProjects();
    this.wireView();
    this.wirePointer();
    this.wireContext();
  }

  /** Run something that may fail, and say what went wrong if it does. */
  async safe(action) {
    try {
      return await action();
    } catch (error) {
      if (error.name !== 'AbortError') toast(error.message || 'That did not work.', 'bad');
      return undefined;
    }
  }

  requireMedia() { if (!this.studio.hasMedia) throw new Error('Load a picture or GIF first.'); }

  /* ---------------- dialogs ---------------- */

  wireDialog() {
    $('#editor-cancel').onclick = () => this.dialog.close();
    $('#editor-form').onsubmit = (e) => {
      e.preventDefault();
      this.safe(async () => { await this.dialogApply?.(); this.dialog.close(); });
    };
  }

  openDialog(title, nodes, apply, label = 'Apply') {
    $('#editor-title').textContent = title;
    $('#editor-dialog-body').replaceChildren(...nodes);
    $('#editor-apply').textContent = label;
    $('#editor-apply').disabled = false;
    $('#editor-cancel').hidden = label === 'Done';
    this.dialogApply = apply;
    if (!this.dialog.open) this.dialog.showModal();
  }

  number(label, id, value, min = 0, max = 2000) {
    return el('label', { class: 'dialog-field' }, [label, el('input', { id, type: 'number', value, min, max, step: 'any', required: true })]);
  }

  /* ---------------- project files ---------------- */

  wireProjects() {
    const { projectTitle } = this.hooks;
    for (const button of $$('#project-menu button')) button.addEventListener('click', () => $('#project-menu').hidePopover());
    $('#project-new').onclick = () => this.hooks.newProject();
    $('#project-rename').onclick = () => {
      const input = el('input', { id: 'rename-input', type: 'text', value: projectTitle.value, required: true, maxlength: 120, 'aria-label': 'Meme name' });
      this.openDialog('Rename', [input], () => {
        projectTitle.value = input.value;
        projectTitle.dispatchEvent(new Event('input'));
      }, 'Rename');
      input.select();
    };
    $('#project-download').onclick = () => this.safe(() => this.downloadProject());
    $('#project-open').onclick = () => $('#project-file').click();
    $('#project-file').onchange = (e) => this.safe(async () => {
      const file = e.target.files[0];
      try { if (file) await this.openFile(file); } finally { e.target.value = ''; }
    });
    $('#template-save').onclick = () => this.safe(() => this.saveTemplate());
    $('#url-import').onsubmit = (e) => { e.preventDefault(); this.safe(() => this.importLink()); };
  }

  async openFile(file) {
    if (file.size > MAX_PROJECT_BYTES) throw new Error('That project file is over 64 MB.');
    let project;
    try { project = JSON.parse(await file.text()); } catch { throw new Error('That is not a MemeForge project file.'); }
    this.validateProject(project);
    project.fontFiles = await Promise.all((project.fonts || []).map(async (font) => {
      if (typeof font.name !== 'string' || typeof font.data !== 'string' || !font.data.startsWith('data:')) throw new Error('A font in that project is damaged.');
      const blob = await (await fetch(font.data)).blob();
      const fontFile = new File([blob], font.name);
      await addCustomFont(fontFile);
      await addFontFile(fontFile);
      return { name: font.name, blob };
    }));
    await this.hooks.openProject({ ...project, id: uid() });
  }

  async saveTemplate() {
    this.requireMedia();
    const { studio } = this;
    const name = this.hooks.projectTitle.value;
    const blob = await studio.toBlob();
    await putLibrary('personal', {
      id: uid(), name, url: await fileToDataUrl(blob), source: 'local', width: studio.canvas.width, height: studio.canvas.height,
      project: studio.toProject(name), fontFiles: await getFontFiles(),
    });
    await this.hooks.showShelf('local');
    toast('Saved as your template. Find it under Yours.', 'good');
  }

  async importLink() {
    const field = $('#media-url');
    const url = new URL(field.value.trim());
    if (!['https:', 'http:'].includes(url.protocol)) throw new Error('Use a link that starts with https.');
    const button = $('#url-import-btn');
    button.disabled = true;
    button.textContent = 'Loading…';
    try {
      const name = decodeURIComponent(url.pathname.split('/').pop() || 'Linked picture').replace(/\.[^.]+$/, '');
      if (await this.hooks.loadMedia({ src: url.href, name, source: 'link' })) field.value = '';
    } finally {
      button.disabled = false;
      button.textContent = 'Import';
    }
  }

  validateProject(project) {
    if (![2, 3].includes(project?.version) || typeof project.state !== 'string' || typeof project.media?.src !== 'string') throw new Error('That is not a MemeForge project file.');
    if (!/^(data:image\/|https?:\/\/)/i.test(project.media.src)) throw new Error('The picture in that project is not one we can open.');
    const state = JSON.parse(project.state);
    if (!Array.isArray(state.objects) || state.objects.length > 1000) throw new Error('That project has damaged or too many layers.');
    const badFrame = (f) => !Number.isInteger(f.sourceIndex) || f.sourceIndex < 0 || !Number.isFinite(f.delay) || f.delay < 10 || f.delay > 10000;
    if (state.timeline && (!Array.isArray(state.timeline) || !state.timeline.length || state.timeline.length > 1200 || state.timeline.some(badFrame))) throw new Error('The GIF timeline in that project is damaged.');
    if (project.fonts && (!Array.isArray(project.fonts) || project.fonts.length > 12)) throw new Error('The fonts in that project are damaged.');
  }

  async downloadProject() {
    this.requireMedia();
    if (this.studio.tainted) throw new Error('This picture’s host will not let us save it. Upload the picture as a file first.');
    const fonts = await Promise.all((await getFontFiles()).map(async (entry) => ({ name: entry.name, data: await fileToDataUrl(entry.blob) })));
    const project = { ...this.studio.toProject(this.hooks.projectTitle.value), fonts };
    downloadBlob(new Blob([JSON.stringify(project)], { type: 'application/json' }), `${slug(project.name)}.memeforge`);
  }

  /* ---------------- zoom and pan ---------------- */

  wireView() {
    const { studio } = this;
    const stage = studio.stageEl;
    const toggle = (id, on) => $(id).setAttribute('aria-pressed', String(on));
    $('#canvas-fit').onclick = () => studio.fit();
    $('#zoom-out').onclick = () => studio.zoom(studio.displayScale / 1.25);
    $('#zoom-in').onclick = () => studio.zoom(studio.displayScale * 1.25);
    $('#snap-toggle').onclick = () => { studio.snapping = !studio.snapping; toggle('#snap-toggle', studio.snapping); };
    $('#pan-toggle').onclick = () => { this.panning = !this.panning; toggle('#pan-toggle', this.panning); stage.classList.toggle('is-panning', this.panning); };
    studio.addEventListener('view', () => { $('#zoom-value').textContent = `${Math.round(studio.displayScale * 100)}%`; });

    // Ctrl+wheel or a trackpad pinch zooms; a plain wheel moves around.
    stage.addEventListener('wheel', (e) => {
      if (!studio.hasMedia) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) studio.zoom(studio.displayScale * Math.exp(-e.deltaY / 400));
      else if (!studio.fitted) studio.panTo((studio.pan?.x || 0) - e.deltaX, (studio.pan?.y || 0) - e.deltaY);
    }, { passive: false });

    $('#crop-open').onclick = () => this.safe(() => this.cropDialog());
    $('#crop-draw').onclick = () => this.safe(() => {
      this.requireMedia();
      this.setCropping(!this.drawingCrop);
      if (this.drawingCrop) this.hooks.clearView();
    });
    $('#collage-open').onclick = () => this.collageDialog();
    $('#collage-panel-file').onchange = (e) => this.safe(async () => {
      const file = e.target.files[0];
      try { if (file && this.replaceTarget) await this.replacePanel(this.replaceTarget, file); } finally { e.target.value = ''; }
    });
  }

  setCropping(on) {
    this.drawingCrop = on;
    $('#crop-draw').setAttribute('aria-pressed', String(on));
    this.studio.stageEl.classList.toggle('is-cropping', on);
  }

  wirePointer() {
    const { studio } = this;
    const stage = studio.stageEl;
    const claim = (e) => { e.preventDefault(); e.stopPropagation(); };
    const onCanvas = (e) => e.target.closest('.canvas-hold') || e.target === stage || e.target.closest('.bench');

    stage.addEventListener('pointerdown', (e) => {
      if (!onCanvas(e)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.drawingCrop && e.button === 0) {
        claim(e);
        stage.setPointerCapture(e.pointerId);
        this.cropStart = { x: e.clientX, y: e.clientY };
        this.cropGuide = el('div', { class: 'crop-guide' });
        $('#bench').append(this.cropGuide);
        return;
      }
      if (this.panning || e.button === 1 || this.pointers.size === 2) {
        claim(e);
        clearTimeout(this.longPress);
        stage.setPointerCapture(e.pointerId);
        const middle = this.pointerMiddle();
        this.drag = { ...middle, pan: studio.pan || { x: 0, y: 0 } };
        if (this.pointers.size === 2) this.pinch = this.pointerDistance();
      } else if (e.pointerType === 'touch') {
        this.longPress = setTimeout(() => this.showContext(e.clientX, e.clientY, studio.canvas.findTarget(e)), 650);
      }
    }, { capture: true });

    stage.addEventListener('pointermove', (e) => {
      if (this.cropStart) {
        claim(e);
        const bounds = $('#bench').getBoundingClientRect();
        Object.assign(this.cropGuide.style, {
          left: `${Math.min(e.clientX, this.cropStart.x) - bounds.left}px`,
          top: `${Math.min(e.clientY, this.cropStart.y) - bounds.top}px`,
          width: `${Math.abs(e.clientX - this.cropStart.x)}px`,
          height: `${Math.abs(e.clientY - this.cropStart.y)}px`,
        });
        return;
      }
      const last = this.pointers.get(e.pointerId);
      if (!last) return;
      if (Math.hypot(e.clientX - last.x, e.clientY - last.y) > 5) clearTimeout(this.longPress);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!this.drag) return;
      claim(e);
      if (this.pointers.size === 2 && this.pinch) {
        const distance = this.pointerDistance();
        studio.zoom((studio.displayScale * distance) / this.pinch);
        this.pinch = distance;
      }
      const middle = this.pointerMiddle();
      studio.fitted = false;
      studio.panTo(this.drag.pan.x + middle.x - this.drag.x, this.drag.pan.y + middle.y - this.drag.y);
    }, { capture: true });

    for (const name of ['pointerup', 'pointercancel']) {
      stage.addEventListener(name, (e) => {
        if (this.cropStart) { claim(e); this.finishCrop(e); }
        this.pointers.delete(e.pointerId);
        this.drag = null;
        this.pinch = null;
        clearTimeout(this.longPress);
      }, { capture: true });
    }
  }

  pointerDistance() {
    const [a, b] = [...this.pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  pointerMiddle() {
    const all = [...this.pointers.values()];
    return { x: all.reduce((n, p) => n + p.x, 0) / all.length, y: all.reduce((n, p) => n + p.y, 0) / all.length };
  }

  /* ---------------- crop ---------------- */

  /** Turn a rectangle drawn on screen into a crop of the original picture. */
  finishCrop(e) {
    const { studio } = this;
    const bounds = studio.canvas.upperCanvasEl.getBoundingClientRect();
    const pad = studio.paddingPixels;
    const content = studio.contentRect;
    const place = studio.imagePlacement;
    const toPicture = (screen, origin, padding, offset, size, full) => clamp((((screen - origin) / studio.displayScale - padding - offset) * full) / size, 0, full);
    const x = [e.clientX, this.cropStart.x].map((v) => toPicture(v, bounds.left, pad.left, place.x, place.width, content.width)).sort((a, b) => a - b);
    const y = [e.clientY, this.cropStart.y].map((v) => toPicture(v, bounds.top, pad.top, place.y, place.height, content.height)).sort((a, b) => a - b);
    if (e.type === 'pointerup' && x[1] - x[0] > 2 && y[1] - y[0] > 2) {
      studio.setCrop({ x: content.x + x[0], y: content.y + y[0], width: x[1] - x[0], height: y[1] - y[0] });
      toast('Cropped.', '', { label: 'Undo', run: () => studio.undo() });
    }
    this.cropGuide?.remove();
    this.cropStart = null;
    this.setCropping(false);
  }

  cropDialog() {
    this.requireMedia();
    const { studio } = this;
    const rect = studio.contentRect;
    const { width, height } = studio.media;
    this.openDialog('Crop by numbers', [
      el('p', { class: 'hint', text: 'In pixels, measured from the top left of the original. A GIF is cropped on every frame. You can always undo it.' }),
      this.number('Left', 'crop-x', rect.x, 0, width - 1), this.number('Top', 'crop-y', rect.y, 0, height - 1),
      this.number('Width', 'crop-width', rect.width, 1, width), this.number('Height', 'crop-height', rect.height, 1, height),
      el('button', { class: 'btn', type: 'button', text: 'Remove the crop', disabled: !studio.crop, onClick: () => { studio.setCrop(null); this.dialog.close(); } }),
    ], () => studio.setCrop({ x: +$('#crop-x').value, y: +$('#crop-y').value, width: +$('#crop-width').value, height: +$('#crop-height').value }), 'Crop');
  }

  /* ---------------- collage ---------------- */

  collageDialog() {
    const config = this.studio.collage || { layout: '2x1', width: 1000, height: 700, gap: 12, margin: 12, color: '#ffffff' };
    const layout = el('select', { id: 'collage-layout' }, [
      el('option', { value: '2x1', text: 'Side by side' }), el('option', { value: '1x2', text: 'One above the other' }), el('option', { value: '2x2', text: 'Four panels' }),
    ]);
    layout.value = config.layout;
    this.openDialog('Make a collage', [
      el('p', { class: 'hint', text: 'Choose pictures in panel order. Your text and stickers stay. A GIF shows its first frame.' }),
      el('label', { class: 'dialog-field' }, ['Pictures', el('input', { type: 'file', id: 'collage-files', accept: 'image/*', multiple: true })]),
      el('label', { class: 'dialog-field' }, ['Layout', layout]),
      this.number('Width', 'collage-width', config.width, 100, 1600), this.number('Height', 'collage-height', config.height, 100, 1600),
      this.number('Space between panels', 'collage-gap', config.gap, 0, 200), this.number('Space around the edge', 'collage-margin', config.margin, 0, 200),
      el('label', { class: 'dialog-field' }, ['Background', el('input', { type: 'color', id: 'collage-color', value: config.color })]),
    ], () => this.createCollage({
      layout: layout.value, width: +$('#collage-width').value, height: +$('#collage-height').value, gap: +$('#collage-gap').value, margin: +$('#collage-margin').value, color: $('#collage-color').value,
    }, [...$('#collage-files').files]), 'Make it');
  }

  /** Scale a picture to cover a panel and trim what sticks out. */
  static cover(image, width, height) {
    const ratio = Math.max(width / image.naturalWidth, height / image.naturalHeight);
    return {
      originX: 'left', originY: 'top', width: width / ratio, height: height / ratio, scaleX: ratio, scaleY: ratio,
      cropX: (image.naturalWidth - width / ratio) / 2, cropY: (image.naturalHeight - height / ratio) / 2, lockMovementX: true, lockMovementY: true,
    };
  }

  async createCollage(config, files) {
    const { studio } = this;
    const [cols, rows] = config.layout.split('x').map(Number);
    const count = cols * rows;
    const width = (config.width - 2 * config.margin - (cols - 1) * config.gap) / cols;
    const height = (config.height - 2 * config.margin - (rows - 1) * config.gap) / rows;
    if (width < 20 || height < 20) throw new Error('That leaves no room for the pictures. Use less space between panels.');

    const old = studio.canvas.getObjects().filter((obj) => obj.mfCell != null);
    let urls = await Promise.all(files.slice(0, count).map(fileToDataUrl));
    if (!urls.length && old.length) urls = old.map((obj) => obj.getSrc());
    if (!urls.length && studio.hasMedia) urls = [studio.media.src];
    if (!urls.length) throw new Error('Choose at least one picture.');
    const images = await Promise.all(urls.map(async (src) => (await loadImage(src)).img));

    const background = el('canvas', { width: config.width, height: config.height });
    const ctx = background.getContext('2d');
    ctx.fillStyle = config.color;
    ctx.fillRect(0, 0, config.width, config.height);

    const kept = studio.canvas.getObjects().filter((obj) => obj.mfCell == null);
    studio.restoring = true;
    try {
      studio.canvas.remove(...studio.canvas.getObjects());
      studio.pad = { top: 0, right: 0, bottom: 0, left: 0, color: config.color, unit: 'px' };
      await this.hooks.loadMedia({ src: background.toDataURL('image/png'), name: 'Collage', source: 'blank' });
      studio.collage = config;
      for (let index = 0; index < count; index += 1) {
        const layer = await studio.addImageLayer(urls[index % urls.length], `Panel ${index + 1}`);
        layer.set({
          ...Workbench.cover(images[index % images.length], width, height),
          left: config.margin + (index % cols) * (width + config.gap),
          top: config.margin + Math.floor(index / cols) * (height + config.gap),
          mfCell: index,
        });
        layer.mfBase = studio.objectProps(layer);
        layer.setCoords();
      }
      kept.forEach((obj) => studio.canvas.add(obj));
      studio.canvas.discardActiveObject();
    } finally { studio.restoring = false; }
    studio.past = [];
    studio.future = [];
    studio.commit();
    studio.emit('layers');
    studio.emit('selection');
    studio.fit();
  }

  async replacePanel(target, file) {
    const { studio } = this;
    const index = studio.canvas.getObjects().indexOf(target);
    if (index < 0) return;
    const url = await fileToDataUrl(file);
    const { img } = await loadImage(url);
    studio.restoring = true;
    try {
      const layer = await studio.addImageLayer(url, target.mfName);
      layer.set({ ...Workbench.cover(img, target.width * target.scaleX, target.height * target.scaleY), left: target.left, top: target.top, mfCell: target.mfCell });
      layer.mfBase = studio.objectProps(layer);
      layer.setCoords();
      studio.canvas.remove(target);
      studio.canvas.moveObjectTo(layer, index);
    } finally { studio.restoring = false; }
    studio.commit();
    studio.emit('layers');
    studio.emit('selection');
  }

  /* ---------------- right-click menu ---------------- */

  wireContext() {
    const canvas = this.studio.canvas;
    canvas.on('mouse:down', ({ e, target }) => {
      if (e.button === 2) this.showContext(e.clientX, e.clientY, target);
      else this.menu.hidden = true;
    });
    document.addEventListener('pointerdown', (e) => { if (!this.menu.contains(e.target)) this.menu.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.menu.hidden = true; });
    this.menu.addEventListener('keydown', (e) => {
      if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return;
      e.preventDefault();
      const buttons = [...this.menu.querySelectorAll('button')];
      buttons[(buttons.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length]?.focus();
    });
    canvas.upperCanvasEl.tabIndex = 0;
    canvas.upperCanvasEl.setAttribute('aria-label', 'Your meme. Press Shift+F10 for actions.');
    canvas.upperCanvasEl.addEventListener('keydown', (e) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      const bounds = canvas.upperCanvasEl.getBoundingClientRect();
      this.showContext(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, this.studio.selected());
    });
  }

  /** `actions` is a list of [label, run]; null draws a divider. */
  menuAt(x, y, actions) {
    this.menu.replaceChildren(...actions.map((action) => (action
      ? el('button', { type: 'button', role: 'menuitem', text: action[0], onClick: () => { this.menu.hidden = true; this.safe(action[1]); } })
      : el('hr'))));
    this.menu.hidden = false;
    this.menu.style.left = `${clamp(x, 4, innerWidth - this.menu.offsetWidth - 4)}px`;
    this.menu.style.top = `${clamp(y, 4, innerHeight - this.menu.offsetHeight - 4)}px`;
    this.menu.querySelector('button')?.focus();
  }

  showFrameContext(x, y) {
    this.menuAt(x, y, [
      ['Duplicate frame', () => this.studio.editFrames('duplicate')],
      ['Delete frame', () => this.studio.editFrames('delete')],
      ['Save as PNG', () => $('#frame-save').click()],
    ]);
  }

  showContext(x, y, target) {
    const { studio } = this;
    if (target) studio.canvas.setActiveObject(target); else studio.canvas.discardActiveObject();
    studio.emit('selection');
    const layer = studio.selected();
    const actions = [];
    if (layer) {
      const restack = (method) => () => { studio.canvas[method](layer); studio.commit(); studio.emit('layers'); };
      actions.push(
        ['Duplicate layer', () => studio.duplicateSelected()], ['Delete layer', () => studio.removeSelected()], null,
        ['Bring to front', restack('bringObjectToFront')], ['Send to back', restack('sendObjectToBack')],
        ['Center on the picture', () => studio.alignSelected('both')],
        [layer.lockMovementX ? 'Unlock position' : 'Lock position', () => studio.update({ lockMovementX: !layer.lockMovementX, lockMovementY: !layer.lockMovementY })],
      );
      if (layer.text != null) actions.push(['Fit text to its box', () => studio.fitText()]);
      if (layer.mfCell != null) actions.push(null, ['Replace this picture', () => { this.replaceTarget = layer; $('#collage-panel-file').click(); }], ['Change the collage', () => this.collageDialog()]);
      if (studio.isAnimated) actions.push(null, ['Show on this frame only', () => studio.setLayerRange(studio.frameIndex, studio.frameIndex)], ['Show on every frame', () => studio.setLayerRange(0, Infinity)]);
      actions.push(null);
    }
    if (studio.hasMedia) actions.push(['Add text', () => this.hooks.addText()], ['Copy the picture', () => this.hooks.runExport('clipboard')], ['Fit to screen', () => studio.fit()]);
    else actions.push(['Upload a picture', () => $('#file-input').click()]);
    this.menuAt(x, y, actions);
  }
}
