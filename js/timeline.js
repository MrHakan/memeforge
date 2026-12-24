// The GIF timeline: playback, layer tracks, the frame strip and frame edits.

import { $, $$, el, setIcon, clamp, slug, downloadBlob, toast } from './util.js';
import { layerName } from './inspector.js';

const seconds = (ms) => (ms / 1000).toFixed(2);

export class Timeline {
  constructor(studio, { safe, projectTitle }) {
    this.studio = studio;
    this.safe = safe;
    this.projectTitle = projectTitle;
    this.tracks = $('#layer-tracks');
    this.strip = $('#frame-strip');

    this.onion = el('canvas', { class: 'onion-overlay', 'aria-hidden': 'true', hidden: true });
    studio.canvas.upperCanvasEl.parentElement.append(this.onion);

    this.wireTransport();
    this.wireFrames();
    this.wireMenus();

    for (const name of ['timeline', 'media']) studio.addEventListener(name, () => this.renderStrip());
    for (const name of ['layers', 'timeline', 'media', 'selection']) studio.addEventListener(name, () => this.scheduleTracks());
    for (const name of ['frame', 'play']) studio.addEventListener(name, () => this.sync());
    for (const name of ['frame', 'play', 'view', 'adjust', 'change']) studio.addEventListener(name, () => this.paintOnion());
    this.renderStrip();
  }

  /* ---------------- playback ---------------- */

  wireTransport() {
    const { studio } = this;
    $('#frame-prev').onclick = () => this.step(-1);
    $('#frame-next').onclick = () => this.step(1);
    $('#timeline-play').onclick = () => studio.toggle();
    $('#timeline-seek').oninput = (e) => (studio.editMode === 'frame' ? studio.seek(+e.target.value) : studio.seekTime(+e.target.value));
    $('#mode-frame').onclick = () => studio.setMode('frame');
    $('#mode-video').onclick = () => studio.setMode('video');
    $('#timeline-expand').onclick = () => this.expand($('#timeline-body').hidden);
  }

  step(by) {
    const { studio } = this;
    const count = studio.media.frames.length;
    studio.seek((studio.frameIndex + by + count) % count);
  }

  expand(open) {
    if (open) this.onExpand?.();
    $('#timeline-body').hidden = !open;
    $('#timeline-expand').setAttribute('aria-expanded', String(open));
  }

  /* ---------------- frames ---------------- */

  wireFrames() {
    const { studio } = this;
    $('#select-all-frames').onclick = () => {
      studio.selectedFrameIds = new Set(studio.media.frames.map((f) => f.id));
      studio.editMode = 'frame';
      studio.emit('frame');
    };
    $('#frame-number').onchange = (e) => studio.seek(+e.target.value - 1);
    // With nothing picked out by hand, frame buttons act on the one on screen.
    const byFrame = () => studio.editMode === 'frame';
    $('#frame-delay').onchange = (e) => (byFrame()
      ? studio.batchFrames('delay', +e.target.value)
      : studio.editFrames('delay', studio.frameIndex, studio.frameIndex, +e.target.value));
    $('#frame-copy').onclick = () => this.safe(() => studio.editFrames('duplicate'));
    $('#selected-delete').onclick = () => this.safe(() => (byFrame() ? studio.batchFrames('delete') : studio.editFrames('delete')));
    $('#copy-frame-edits').onclick = () => { studio.copyFrameEdits(); toast('Copied this frame’s edits to the selected frames.', 'good'); };
    $('#frame-save').onclick = () => this.safe(async () => downloadBlob(await studio.toBlob(), `${slug(this.projectTitle.value)}-frame-${studio.frameIndex + 1}.png`));
    $('#frames-reverse').onclick = () => studio.editFrames('reverse');
    $('#onion-toggle').onclick = (e) => {
      const button = e.currentTarget;
      button.setAttribute('aria-pressed', String(button.getAttribute('aria-pressed') !== 'true'));
      this.paintOnion();
    };
  }

  wireMenus() {
    const { studio } = this;
    const close = () => $$('#timeline [popover]').forEach((menu) => { if (menu.matches(':popover-open')) menu.hidePopover(); });
    $$('#speed-seg button').forEach((b) => { b.onclick = () => studio.editFrames('speed', 0, 0, +b.dataset.speed); });
    $('#fps-apply').onclick = () => { studio.editFrames('fps', 0, 0, +$('#gif-fps').value); close(); };
    $('#frames-trim').onclick = () => { studio.editFrames('trim', +$('#trim-start').value - 1, +$('#trim-end').value - 1); close(); };
    $('#time-trim').onclick = () => {
      const start = studio.frameAtTime(+$('#time-start').value * 1000);
      const end = studio.frameAtTime(Math.max(0, +$('#time-end').value * 1000 - 0.001));
      studio.editFrames('trim', start, end);
      close();
    };
  }

  renderStrip() {
    const { studio } = this;
    $('#timeline').hidden = !studio.isAnimated;
    if (!studio.isAnimated) { this.onion.hidden = true; return; }

    const { frames } = studio.media;
    const count = frames.length;
    const total = studio.duration / 1000;
    $('#frame-number').max = count;
    $('#trim-start').max = count;
    $('#trim-end').max = count;
    $('#trim-start').value = Math.min(+$('#trim-start').value || 1, count);
    $('#trim-end').value = count;
    $('#time-start').max = total;
    $('#time-end').max = total;
    $('#time-end').value = total.toFixed(3);

    this.strip.replaceChildren(...frames.map((frame, index) => {
      const thumb = el('canvas', { width: 64, height: 42 });
      thumb.getContext('2d').drawImage(frame.canvas, 0, 0, 64, 42);
      const button = el('button', {
        class: 'frame-thumb', type: 'button', 'data-frame': index, draggable: 'true',
        title: `Frame ${index + 1}, ${Math.round(frame.delay)} ms. Shift-click for a range, Ctrl-click to add one.`,
        'aria-label': `Frame ${index + 1}`,
        onClick: (e) => {
          // Picking several frames is asking to edit just those.
          if (e.shiftKey || e.ctrlKey || e.metaKey) studio.editMode = 'frame';
          studio.selectFrames(index, e);
        },
      }, [thumb, String(index + 1)]);
      button.ondragstart = (e) => { e.dataTransfer.setData('text/x-memeforge-frame', String(index)); };
      button.ondragover = (e) => { e.preventDefault(); };
      button.ondrop = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const from = e.dataTransfer.getData('text/x-memeforge-frame');
        if (from !== '') studio.editFrames('move', Number(from), Number(from), index);
      };
      button.oncontextmenu = (e) => { e.preventDefault(); studio.seek(index); this.onFrameMenu?.(e.clientX, e.clientY); };
      return button;
    }));
    this.sync();
  }

  /** Bring every readout in line with the current frame. */
  sync() {
    const { studio } = this;
    if (!studio.isAnimated) return;
    const { frames } = studio.media;
    const byFrame = studio.editMode === 'frame';
    const selected = byFrame ? studio.editingFrameIds().length : 1;
    const fps = (frames.length * 1000) / studio.duration;
    const fill = (id, value) => { if (document.activeElement !== $(id)) $(id).value = value; };

    $('#mode-frame').textContent = selected > 1 ? `${selected} frames` : 'This frame';
    $('#mode-frame').setAttribute('aria-pressed', String(byFrame));
    $('#mode-video').setAttribute('aria-pressed', String(!byFrame));
    $('#mode-hint').textContent = byFrame
      ? `Edits change ${selected > 1 ? `these ${selected} frames` : 'this frame'} only. Shift-click for a range, Ctrl-click to add or remove one.`
      : 'Edits change every frame. Drag the ends of a strip to show a layer for part of the GIF.';
    setIcon($('#timeline-play'), studio.playing ? 'pause' : 'play');
    $('#timeline-time').textContent = `${seconds(studio.currentTime)} / ${seconds(studio.duration)}s`;
    $('#timeline-info').textContent = `${Number(fps.toFixed(1))} fps`;
    $('#frame-count').textContent = `of ${frames.length}`;
    $('#selected-delete').disabled = selected >= frames.length;
    $('#copy-frame-edits').hidden = selected < 2;

    const seek = $('#timeline-seek');
    seek.max = byFrame ? frames.length - 1 : Math.max(0, studio.duration - 1);
    seek.value = byFrame ? studio.frameIndex : studio.currentTime;

    const first = frames.find((f) => studio.selectedFrameIds.has(f.id)) || frames[studio.frameIndex];
    fill('#frame-number', studio.frameIndex + 1);
    fill('#frame-delay', Number((byFrame ? first : frames[studio.frameIndex]).delay.toFixed(2)));
    fill('#gif-fps', Number(fps.toFixed(2)));

    for (const button of this.strip.children) {
      const index = +button.dataset.frame;
      const on = byFrame && studio.selectedFrameIds.has(frames[index]?.id);
      button.classList.toggle('is-selected', on);
      button.classList.toggle('is-on', index === studio.frameIndex);
      button.setAttribute('aria-pressed', String(on));
    }
    const current = this.strip.children[studio.frameIndex];
    if (current && (studio.playing || byFrame)) {
      const { strip } = this;
      if (current.offsetLeft < strip.scrollLeft || current.offsetLeft + current.offsetWidth > strip.scrollLeft + strip.clientWidth) {
        strip.scrollLeft = current.offsetLeft - strip.clientWidth / 2;
      }
    }
    this.movePlayhead();
  }

  movePlayhead() {
    const { studio } = this;
    const left = `${(studio.currentTime / studio.duration) * 100}%`;
    for (const node of this.tracks.querySelectorAll('.track-playhead')) node.style.left = left;
  }

  /* ---------------- layer tracks ---------------- */

  scheduleTracks() {
    if (this.trackFrame || this.dragging) return;
    this.trackFrame = requestAnimationFrame(() => { this.trackFrame = null; this.renderTracks(); });
  }

  renderTracks() {
    if (this.trackFrame) { cancelAnimationFrame(this.trackFrame); this.trackFrame = null; }
    const { studio } = this;
    this.tracks.replaceChildren();
    if (!studio.isAnimated) return;
    const { frames } = studio.media;
    let at = 0;
    const starts = frames.map((f) => { const begin = at; at += f.delay; return begin; });
    this.tracks.append(...studio.layers().map((layer) => this.track(layer, frames, starts)));
    this.movePlayhead();
  }

  /** Unbroken stretches of frames where a layer shows, as [first, last]. */
  static runs(obj, frames) {
    const runs = [];
    frames.forEach((f, i) => {
      const visible = obj.mfFrameIds
        ? obj.mfFrameIds.includes(f.id)
        : (obj.mfStart == null || i >= obj.mfStart) && (obj.mfEnd == null || i <= obj.mfEnd);
      if (!visible) return;
      if (runs.at(-1)?.[1] === i - 1) runs.at(-1)[1] = i;
      else runs.push([i, i]);
    });
    return runs;
  }

  track(layer, frames, starts) {
    const { studio } = this;
    const { obj, kind } = layer;
    const name = layerName(layer);
    const lane = el('div', { class: 'track-lane' });
    lane.onclick = (e) => {
      if (e.target === lane) studio.seekTime(clamp((e.clientX - lane.getBoundingClientRect().left) / lane.clientWidth, 0, 1) * studio.duration);
    };
    lane.append(
      ...Timeline.runs(obj, frames).map((run) => this.bar({ obj, name, lane, frames, starts, run })),
      el('i', { class: 'track-playhead', 'aria-hidden': 'true' }),
    );
    return el('div', { class: 'track-row', style: { '--k': `var(--k-${kind})` } }, [
      el('button', {
        class: 'track-label', type: 'button', text: name, title: name, 'aria-pressed': String(studio.selected() === obj),
        onClick: () => { studio.pause(); studio.canvas.setActiveObject(obj); studio.emit('selection'); },
      }),
      lane,
    ]);
  }

  bar({ obj, name, lane, frames, starts, run: [first, last] }) {
    const { studio } = this;
    const end = frames.length - 1;
    const handle = (side, label, value) => el('span', {
      class: `track-handle ${side}`, role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': 1, 'aria-valuemax': frames.length, 'aria-valuenow': value + 1,
    });
    const bar = el('div', {
      class: 'track-bar', tabindex: 0, role: 'group',
      'aria-label': `${name}, frames ${first + 1} to ${last + 1}`,
      title: 'Drag to move, drag an end to trim. Arrow keys work too.',
    }, [
      handle('start', 'First frame', first),
      el('span', { class: 'track-caption', text: obj.mfAnimation ? `${name}, ${obj.mfAnimation.kind === 'poses' ? 'moving' : obj.mfAnimation.kind}` : name }),
      handle('end', 'Last frame', last),
    ]);

    const position = (a, b) => {
      bar.style.left = `${(starts[a] / studio.duration) * 100}%`;
      bar.style.width = `${((starts[b] + frames[b].delay - starts[a]) / studio.duration) * 100}%`;
    };
    const apply = (a, b) => {
      const before = obj.mfFrameIds || frames.slice(obj.mfStart ?? 0, (obj.mfEnd ?? end) + 1).map((f) => f.id);
      const moved = new Set(frames.slice(first, last + 1).map((f) => f.id));
      obj.mfFrameIds = [...new Set(before.filter((id) => !moved.has(id)).concat(frames.slice(a, b + 1).map((f) => f.id)))];
      delete obj.mfStart;
      delete obj.mfEnd;
      studio.applyFrame();
      studio.paintMedia();
      studio.commit();
      studio.emit('layers');
      this.renderTracks();
    };
    position(first, last);

    bar.onpointerdown = (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      studio.pause();
      if (this.trackFrame) { cancelAnimationFrame(this.trackFrame); this.trackFrame = null; }
      this.dragging = true;
      studio.canvas.setActiveObject(obj);
      studio.emit('selection');
      const part = ['start', 'end'].find((side) => e.target.classList.contains(side)) || 'move';
      const x = e.clientX;
      let a = first;
      let b = last;
      bar.setPointerCapture(e.pointerId);
      const move = (event) => {
        const delta = ((event.clientX - x) / lane.clientWidth) * studio.duration;
        if (part === 'start') a = clamp(studio.frameAtTime(starts[first] + delta), 0, b);
        else if (part === 'end') b = clamp(studio.frameAtTime(starts[last] + delta), a, end);
        else { a = clamp(studio.frameAtTime(starts[first] + delta), 0, end - (last - first)); b = a + last - first; }
        position(a, b);
      };
      const finish = (event) => {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', finish);
        bar.removeEventListener('pointercancel', finish);
        this.dragging = false;
        if (event.type === 'pointerup' && (a !== first || b !== last)) apply(a, b);
        else this.renderTracks();
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', finish);
      bar.addEventListener('pointercancel', finish);
    };

    bar.onkeydown = (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const by = e.key === 'ArrowLeft' ? -1 : 1;
      const side = ['start', 'end'].find((s) => e.target.classList.contains(s));
      if (side === 'start') apply(clamp(first + by, 0, last), last);
      else if (e.shiftKey || side === 'end') apply(first, clamp(last + by, first, end));
      else { const a = clamp(first + by, 0, end - (last - first)); apply(a, a + last - first); }
      const updated = this.tracks.children[studio.canvas.getObjects().indexOf(obj)]?.querySelector('.track-bar');
      (side ? updated?.querySelector(`.${side}`) : updated)?.focus();
    };
    return bar;
  }

  /* ---------------- onion skin ---------------- */

  /** Ghosts of the frames either side. On screen only, never in an export. */
  paintOnion() {
    const { studio, onion } = this;
    onion.hidden = !studio.isAnimated || studio.playing || $('#onion-toggle').getAttribute('aria-pressed') !== 'true';
    if (onion.hidden) return;
    const view = studio.canvas.upperCanvasEl;
    onion.width = studio.canvas.width;
    onion.height = studio.canvas.height;
    onion.style.width = view.style.width;
    onion.style.height = view.style.height;
    const ctx = onion.getContext('2d');
    const rect = studio.contentRect;
    const pad = studio.paddingPixels;
    const place = studio.imagePlacement;
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, studio.mediaCanvas.width, studio.mediaCanvas.height);
    ctx.clip();
    ctx.globalAlpha = 0.24;
    for (const i of [studio.frameIndex - 1, studio.frameIndex + 1]) {
      const frame = studio.media.frames[i];
      if (!frame) continue;
      const sx = frame.canvas.width / studio.media.width;
      const sy = frame.canvas.height / studio.media.height;
      ctx.drawImage(frame.canvas, rect.x * sx, rect.y * sy, rect.width * sx, rect.height * sy, pad.left + place.x, pad.top + place.y, place.width, place.height);
    }
  }
}
