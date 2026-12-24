// GIF jobs that run in a dialog: export, video to GIF, and combining GIFs.

import { $, el, clamp, downloadBlob, slug, fileToDataUrl } from './util.js';
import { decodeGif, encodeGif, openVideo, videoFrames, combineGifs, gifFootprint } from './media.js';

const MB = 1048576;
const MEMORY_BUDGET = 192 * MB;

const field = (label, input) => el('label', { class: 'dialog-field' }, [label, input]);
const hint = (text, id) => el('p', { class: 'hint', text, id });
const select = (id, options, value) => {
  const node = el('select', { id }, options.map(([v, text]) => el('option', { value: v, text })));
  node.value = value;
  return node;
};
const formatSize = (bytes) => (bytes < MB ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / MB).toFixed(2)} MB`);

export class GifTools {
  constructor(studio, bench) {
    this.studio = studio;
    this.bench = bench;
    const file = $('#video-file');
    file.onchange = () => {
      const picked = file.files[0];
      file.value = '';
      if (picked) this.videoDialog(picked);
    };
    $('#video-open').onclick = () => file.click();
    $('#merge-gifs').onclick = () => this.combineDialog();
  }

  /** Run `cleanup` once, when the dialog that is open now closes. */
  onClose(cleanup) {
    this.bench.dialog.addEventListener('close', () => { cleanup(); $('#editor-apply').disabled = false; }, { once: true });
  }

  /* ---------------- export ---------------- */

  exportDialog(scale = 1) {
    const { studio, bench } = this;
    bench.requireMedia();
    if (!studio.isAnimated) throw new Error('Load a GIF first. A still picture exports as PNG, JPG or WebP.');

    const colors = select('output-colors', [[256, '256, best'], [128, '128'], [64, '64'], [32, '32, smallest']], 256);
    const quality = select('output-quality', [[1, 'Careful, slower'], [8, 'Balanced'], [20, 'Fast']], 8);
    const note = hint('Make a preview to see the real file size. Your meme keeps every frame either way.', 'output-info');
    const image = el('img', { id: 'output-preview', class: 'output-preview', alt: 'Preview of the exported GIF', hidden: true });
    const progress = el('progress', { id: 'output-progress', max: 1, value: 0, hidden: true });
    const abort = new AbortController();
    let result = null;
    let previewUrl = null;
    let running = false;

    const generate = async () => {
      if (running) return;
      running = true;
      result = null;
      const controls = [...$('#editor-dialog-body').querySelectorAll('input, select')];
      $('#editor-apply').disabled = true;
      button.disabled = true;
      progress.hidden = false;
      controls.forEach((n) => { n.disabled = true; });
      try {
        const full = studio.canvas.width;
        const target = Math.max(0, +$('#output-target').value) * MB;
        let options = {
          scale: clamp(+$('#output-width').value / full, 16 / full, 2880 / full),
          colors: +colors.value,
          quality: +quality.value,
          drop: +$('#output-drop').value,
          merge: $('#output-merge').checked,
          dither: $('#output-dither').checked,
          repeat: +$('#output-loop').value,
        };
        const smallest = Math.min(options.scale, 16 / full);
        for (let attempt = 0; attempt < (target ? 5 : 1); attempt += 1) {
          note.textContent = target ? `Making the preview, try ${attempt + 1} of 5…` : 'Making the preview…';
          result = await studio.toGifBlob({ ...options, signal: abort.signal, onProgress: (p) => { progress.value = p; } });
          if (!target || result.size <= target) break;
          if (attempt < 4) options = { ...options, scale: Math.max(smallest, options.scale * 0.78), colors: Math.max(32, options.colors / 2) };
        }
        if (!bench.dialog.open || !image.isConnected) { result = null; return; }
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        previewUrl = URL.createObjectURL(result);
        image.src = previewUrl;
        image.hidden = false;
        const missed = target && result.size > target;
        note.textContent = [
          formatSize(result.size),
          `${Math.round(full * options.scale)}×${Math.round(studio.canvas.height * options.scale)}`,
          `${options.colors} colors`,
          target ? (missed ? 'Still over your target after five tries. Lower the width or skip frames.' : 'Target reached') : '',
        ].filter(Boolean).join(' · ');
        $('#editor-apply').disabled = false;
      } finally {
        running = false;
        button.disabled = false;
        progress.hidden = true;
        controls.forEach((n) => { n.disabled = false; });
      }
    };
    const button = el('button', { id: 'output-generate', class: 'btn btn-block', type: 'button', text: 'Make a preview', onClick: () => bench.safe(generate) });

    bench.openDialog('Export GIF', [
      bench.number('Width in pixels', 'output-width', Math.round(studio.canvas.width * scale), 16, 2880),
      bench.number('Keep it under (MB, 0 for no limit)', 'output-target', 0, 0, 100),
      el('details', { class: 'fold' }, [
        el('summary', { text: 'Quality and playback' }),
        field('Colors', colors), field('Encoding', quality),
        field('Frames', select('output-drop', [[1, 'Keep every frame'], [2, 'Every second frame'], [3, 'Every third frame'], [4, 'Every fourth frame']], 1)),
        field('Loop', select('output-loop', [[0, 'Forever'], [-1, 'Play once'], [1, 'Play twice'], [2, 'Play three times']], 0)),
        field('Merge frames that look the same', el('input', { id: 'output-merge', type: 'checkbox', checked: true })),
        field('Smooth out reduced colors', el('input', { id: 'output-dither', type: 'checkbox' })),
      ]),
      button, progress, note, image,
    ], () => {
      if (!result) throw new Error('Make a preview first.');
      downloadBlob(result, `${slug(bench.hooks.projectTitle.value)}.gif`);
    }, 'Download GIF');
    $('#editor-apply').disabled = true;

    const invalidate = () => {
      result = null;
      $('#editor-apply').disabled = true;
      image.hidden = true;
      note.textContent = 'Settings changed. Make a new preview.';
    };
    $('#editor-dialog-body').addEventListener('input', invalidate);
    this.onClose(() => {
      abort.abort();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      $('#editor-dialog-body').removeEventListener('input', invalidate);
    });
  }

  /* ---------------- video to GIF ---------------- */

  videoDialog(file) {
    const { studio, bench } = this;
    return bench.safe(async () => {
      const source = await openVideo(file);
      const { video } = source;
      const abort = new AbortController();
      const progress = el('progress', { max: 1, value: 0 });
      video.controls = true;
      video.className = 'video-preview';
      bench.openDialog('Turn a video into a GIF', [
        video,
        bench.number('Start (seconds)', 'video-start', 0, 0, video.duration),
        bench.number('End (seconds)', 'video-end', Math.min(5, video.duration), 0.01, video.duration),
        bench.number('Frames per second', 'video-fps', 24, 1, 60),
        bench.number('Width in pixels', 'video-width', Math.min(480, video.videoWidth), 32, 720),
        hint('GIFs have no sound. You can edit every frame afterwards.'), progress,
      ], async () => {
        $('#editor-apply').disabled = true;
        video.pause();
        try {
          const clip = await videoFrames(video, {
            start: +$('#video-start').value, end: +$('#video-end').value, fps: +$('#video-fps').value, width: +$('#video-width').value,
            signal: abort.signal, onProgress: (p) => { progress.value = p * 0.6; },
          });
          const blob = await encodeGif({ width: clip.width, height: clip.height, count: clip.frames.length, frameAt: (i) => clip.frames[i], signal: abort.signal, onProgress: (p) => { progress.value = 0.6 + p * 0.4; } });
          if (abort.signal.aborted) return;
          if (!await bench.hooks.loadMedia({ src: await fileToDataUrl(blob), kind: 'gif', name: file.name.replace(/\.[^.]+$/, ''), source: 'upload' })) throw new Error('The converted GIF could not be opened.');
          studio.setMode('video');
        } finally { if (video.isConnected) $('#editor-apply').disabled = false; }
      }, 'Make the GIF');
      this.onClose(() => { abort.abort(); source.close(); });
    });
  }

  /* ---------------- combining ---------------- */

  combineDialog() {
    const { studio, bench } = this;
    const files = el('input', { id: 'combine-files', type: 'file', accept: 'image/gif', multiple: true, required: true });
    const mode = select('combine-mode', [['sequence', 'One after another'], ['parallel', 'Side by side']], 'sequence');
    const progress = el('progress', { max: 1, value: 0 });
    const abort = new AbortController();
    bench.openDialog('Combine GIFs', [
      field('GIFs, in order', files), field('Play them', mode), bench.number('Width in pixels', 'combine-width', 480, 32, 720),
      hint('Choose 2 to 6. Each keeps its own timing. Side by side, a shorter one holds its last frame.'), progress,
    ], async () => {
      $('#editor-apply').disabled = true;
      try {
        const picked = [...files.files];
        if (picked.length < 2 || picked.length > 6) throw new Error('Choose 2 to 6 GIFs.');
        const clips = [];
        let bytes = 0;
        for (const f of picked) {
          const buffer = await f.arrayBuffer();
          bytes += gifFootprint(buffer);
          if (bytes > MEMORY_BUDGET) throw new Error('Together these GIFs need too much memory. Choose smaller ones.');
          clips.push(decodeGif(buffer));
        }
        const clip = combineGifs(clips, mode.value, +$('#combine-width').value);
        const blob = await encodeGif({ width: clip.width, height: clip.height, count: clip.frames.length, frameAt: (i) => clip.frames[i], signal: abort.signal, onProgress: (p) => { progress.value = p; } });
        if (abort.signal.aborted) return;
        await bench.hooks.loadMedia({ src: await fileToDataUrl(blob), kind: 'gif', name: 'Combined GIF', source: 'upload' });
        studio.pause();
      } finally { if (files.isConnected) $('#editor-apply').disabled = false; }
    }, 'Combine');
    this.onClose(() => abort.abort());
  }
}
