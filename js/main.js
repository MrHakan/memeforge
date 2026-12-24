// Boot the studio and wire the shell around it.

import { $, $$, toast, downloadBlob, slug, debounce, fileToDataUrl, uid, reducedMotion } from './util.js';
import { Studio } from './studio.js';
import { Captions, CLASSIC, findLayout, forgetWidths } from './captions.js';
import { Wall } from './wall.js';
import { Panels, FIND_PANELS, isCompact } from './panels.js';
import { Inspector } from './inspector.js';
import { Timeline } from './timeline.js';
import { Workbench } from './workbench.js';
import { GifTools } from './gif-tools.js';
import { Creative } from './creative.js';
import { Palette } from './palette.js';
import { loadFont, addCustomFont, warmFonts } from './fonts.js';
import { readHue, paintRoom, tintBrowser } from './room.js';
import { flashbang } from './flashbang.js';
import {
  getSetting, setSetting, addRecent, saveProject, saveAutosave, getAutosave, getFontFiles, clearAutosave,
} from './store.js';

const UNTITLED = 'Untitled meme';
const LIBRARIES = ['imgflip', 'memegen'];

const studio = new Studio($('#c'), $('#stage'));
const captions = new Captions(studio);
const projectTitle = $('#project-title');
const saveState = $('#save-state');
let projectId = uid();
let exportScale = Number(getSetting('scale')) || 1;

/* ---------------- theme ---------------- */

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  setSetting('theme', theme);
  tintBrowser();
}
setTheme(getSetting('theme') || 'dark');

function switchTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(next);
  // Light mode is blinding the first time. Once per device, and never if the
  // visitor has asked for reduced motion.
  if (next === 'light' && !getSetting('flashbanged') && flashbang()) setSetting('flashbanged', true);
}
$('#theme-btn').addEventListener('click', switchTheme);

/* ---------------- which view ----------------
   The wall fills the window while you look for a picture. Everything else
   happens beside the canvas. */

let browsing = false;

function syncView() {
  const wall = FIND_PANELS.includes(panels.current) && (!studio.hasMedia || browsing);
  document.body.dataset.view = wall ? 'wall' : 'edit';
  document.body.toggleAttribute('data-media', studio.hasMedia);
  $('#empty-state').hidden = studio.hasMedia;
  wallView.sync(wall);
  if (!wall) studio.fit();
}

/** Change the view, letting the chosen picture fly from the wall to the canvas. */
function enterEditor(pic) {
  browsing = false;
  captions.tidy();
  $('.panel.is-on').scrollTop = 0;
  const fly = pic?.isConnected && document.body.dataset.view === 'wall' && document.startViewTransition && !reducedMotion();
  if (isCompact()) $('#drawer').classList.add('is-hidden');
  if (!fly) { syncView(); return; }
  pic.style.viewTransitionName = 'meme';
  const flight = document.startViewTransition(() => {
    pic.style.viewTransitionName = '';
    syncView();
  });
  flight.ready.catch(() => {}); // skipped, e.g. in a background tab; the view still changed
}

/* ---------------- media ---------------- */

async function loadMedia({ src, name = 'Untitled', source = 'upload', kind, template = false }, pic) {
  const wasEmpty = !studio.canvas.getObjects().length;
  document.body.dataset.busy = '1';
  try {
    await studio.setMedia({ src, name, source, kind });
  } catch (err) {
    toast(err.message || 'That picture would not load.', 'bad');
    return false;
  } finally {
    delete document.body.dataset.busy;
  }

  projectTitle.value = name;
  if (!studio.restoring) {
    const known = findLayout(name, source);
    if (!wasEmpty) captions.reflow(known || CLASSIC, wallView.lines);
    else if (wallView.joke) captions.place(known || CLASSIC, wallView.lines);
    else if (template && known) captions.place(known);
    // On a phone the settings sheet would cover the meme you just made.
    if (isCompact()) studio.canvas.discardActiveObject();
  }
  studio.commit();
  enterEditor(pic);
  if (studio.tainted) toast('This picture’s host blocks saving. You can edit it, but exporting may fail.', 'bad');
  // "Yours" only means pictures you brought, not library templates.
  if (!LIBRARIES.includes(source) && source !== 'blank') addRecent({ url: studio.media.src, name, at: Date.now() });
  return true;
}

async function loadFile(file) {
  if (/\.memeforge$/i.test(file.name)) return workbench.safe(() => workbench.openFile(file));
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) return gifTools.videoDialog(file);
  if (!file.type.startsWith('image/')) {
    toast('Use a picture, a GIF or a video.', 'bad');
    return false;
  }
  return loadMedia({
    src: await fileToDataUrl(file),
    name: file.name.replace(/\.[^.]+$/, ''),
    source: 'upload',
    kind: file.type === 'image/gif' ? 'gif' : 'image',
  });
}

function startBlank() {
  const canvas = document.createElement('canvas');
  canvas.width = 1000;
  canvas.height = 1000;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, 1000, 1000);
  return loadMedia({ src: canvas.toDataURL('image/png'), name: UNTITLED, source: 'blank' });
}

// The room takes its colour from whatever is on the bench.
studio.addEventListener('media', () => {
  paintRoom(studio.hasMedia ? readHue(studio.media.frames?.[0].canvas || studio.media.image) : undefined);
  syncView();
});

/* ---------------- panels and inspector ---------------- */

function requireMedia(action) {
  if (studio.hasMedia) return action();
  toast('Pick a picture first.', '', { label: 'Start blank', run: async () => { if (await startBlank()) action(); } });
  return undefined;
}

const wallView = new Wall(studio, captions, {
  onUseMedia: loadMedia,
  onOpenProject: (project) => openProject(project),
  onFile: loadFile,
  onBlank: startBlank,
  onLoaded: () => panels.renderLayouts(), // the open meme may have its own placement
});

const addText = () => requireMedia(() => {
  const box = studio.addText('Your text');
  if (isCompact()) return;
  studio.canvas.setActiveObject(box);
  box.enterEditing();
  box.selectAll();
});

const panels = new Panels(studio, captions, {
  requireMedia,
  onUseMedia: loadMedia,
  onOpenProject: (project) => openProject(project),
  onNewProject: () => newProject(),
  onPanel: (name) => { setSetting('panel', name); if (isCompact()) timeline.expand(false); browsing = browsing && FIND_PANELS.includes(name); syncView(); },
  onLayers: () => { timeline.expand(false); $('#drawer').classList.add('is-hidden'); $('#inspector').classList.toggle('is-open'); },
  onAddText: addText,
  onSticker: (char) => requireMedia(() => studio.addSticker(char)),
  onShape: (kind) => requireMedia(() => studio.addShape(kind)),
  onImageLayer: (file) => requireMedia(async () => {
    try {
      await studio.addImageLayer(await fileToDataUrl(file), file.name.replace(/\.[^.]+$/, ''));
    } catch {
      toast('That picture could not be added.', 'bad');
    }
  }),
  onTextPreset: (preset) => requireMedia(() => inspector.applyTextPreset(selectedText(), preset)),
  onFont: async (family) => {
    const target = selectedText();
    const ok = await loadFont(family);
    studio.canvas.setActiveObject(target);
    studio.update({ fontFamily: family }, { commit: false });
    if (target.mfFit) captions.refit(target);
    studio.commit();
    if (!ok) toast(`${family} could not be downloaded, so this is a stand-in.`, 'bad');
    panels.renderFonts();
  },
});

/** The text layer to style: the selected one, or a new one. */
function selectedText() {
  const selected = studio.selected();
  return selected?.text != null && selected.mfKind !== 'sticker' ? selected : studio.addText('Your text');
}

const workbench = new Workbench(studio, {
  loadMedia,
  projectTitle,
  openProject: (project) => openProject(project),
  newProject: () => newProject(),
  runExport: (kind) => runExport(kind),
  getProjectId: () => projectId,
  addText,
  showShelf: async (source) => { panels.show('templates'); await wallView.show(source); },
  clearView: () => { if (isCompact()) $('#drawer').classList.add('is-hidden'); },
});

const gifTools = new GifTools(studio, workbench);
const creative = new Creative(studio, workbench);
const timeline = new Timeline(studio, { safe: workbench.safe, projectTitle });
timeline.onFrameMenu = (x, y) => workbench.showFrameContext(x, y);
// A phone has room for the timeline or a sheet, not both.
timeline.onExpand = () => {
  if (!isCompact()) return;
  $('#drawer').classList.add('is-hidden');
  $('#inspector').classList.remove('is-open');
};
const compactScreen = matchMedia('(max-width: 860px)');
compactScreen.addEventListener('change', () => timeline.expand(!compactScreen.matches));
timeline.expand(!compactScreen.matches);

const inspector = new Inspector(studio, {
  captions,
  hooks: {
    safe: workbench.safe,
    onPickFont: () => panels.focusFonts(),
    onPoses: () => workbench.safe(() => creative.poseDialog()),
  },
});

$('#wall-toggle').addEventListener('click', () => { browsing = true; syncView(); });
$('#back-btn').addEventListener('click', () => enterEditor());
$('#home-btn').addEventListener('click', () => { browsing = studio.hasMedia; panels.show('templates'); });
$('#empty-templates').addEventListener('click', () => panels.show('templates'));
$('#empty-upload').addEventListener('click', () => $('#file-input').click());
$('#empty-blank').addEventListener('click', startBlank);
$('#clear-btn').addEventListener('click', () => {
  studio.clearLayers();
  toast('Removed all layers.', '', { label: 'Undo', run: () => studio.undo() });
});

/* On a phone, selecting a layer raises its settings as a sheet. */
$('#inspector-close').addEventListener('click', () => $('#inspector').classList.remove('is-open'));
studio.addEventListener('selection', () => {
  const sheet = $('#inspector');
  if (!studio.selected()) sheet.classList.remove('is-open');
  else if (isCompact() && !studio.playing && studio.tool !== 'pen') {
    $('#drawer').classList.add('is-hidden');
    sheet.classList.add('is-open');
    timeline.expand(false);
  }
});

/* ---------------- readouts ---------------- */

function updateReadout() {
  const { media } = studio;
  $('#dims').textContent = media ? `${studio.canvas.width} × ${studio.canvas.height}` : '';
  $('#export-gif-item').disabled = !studio.isAnimated;
  $('#export-gif-item em').textContent = studio.isAnimated ? `${media.frames.length} frames` : 'needs a GIF';
  for (const id of ['#save-btn', '#copy-btn', '#export-btn']) $(id).disabled = !media;
  for (const id of ['#project-download', '#template-save', '#versions-open']) $(id).disabled = !media;
}
for (const evt of ['view', 'media', 'timeline', 'change', 'adjust']) studio.addEventListener(evt, updateReadout);

studio.addEventListener('history', () => {
  $('#undo-btn').disabled = !studio.canUndo;
  $('#redo-btn').disabled = !studio.canRedo;
});
$('#undo-btn').addEventListener('click', () => studio.undo());
$('#redo-btn').addEventListener('click', () => studio.redo());

/* ---------------- menus ---------------- */

/** Popover menus open next to their button, above it when there is no room. */
for (const menu of $$('.menu[popover]')) {
  menu.addEventListener('toggle', (e) => {
    if (e.newState !== 'open') return;
    const button = document.querySelector(`[popovertarget="${menu.id}"]`).getBoundingClientRect();
    const below = innerHeight - button.bottom > menu.offsetHeight + 12;
    menu.style.left = `${Math.max(8, Math.min(button.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${below ? button.bottom + 6 : Math.max(8, button.top - menu.offsetHeight - 6)}px`;
  });
}

/* ---------------- export ---------------- */

const scaleButtons = $$('#scale-seg button');
const syncScale = () => scaleButtons.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.scale) === exportScale)));
scaleButtons.forEach((btn) => btn.addEventListener('click', () => {
  exportScale = Number(btn.dataset.scale);
  setSetting('scale', exportScale);
  syncScale();
}));
syncScale();

if (!navigator.canShare) $('#share-item').hidden = true;
$$('#export-menu [data-export]').forEach((btn) => btn.addEventListener('click', () => {
  $('#export-menu').hidePopover();
  runExport(btn.dataset.export);
}));
$('#copy-btn').addEventListener('click', () => runExport('clipboard'));

const FORMATS = { png: ['image/png', 'png'], jpeg: ['image/jpeg', 'jpg'], webp: ['image/webp', 'webp'] };
const filename = (ext) => `${slug(projectTitle.value || studio.media?.name)}.${ext}`;
const picture = (type = 'image/png') => studio.toBlob({ type, scale: exportScale, quality: type === 'image/jpeg' ? 0.92 : 0.95 });

async function runExport(kind) {
  if (!studio.hasMedia) {
    toast('There is nothing to export yet.', 'bad');
    return;
  }
  try {
    if (kind === 'gif') { gifTools.exportDialog(exportScale); return; }

    if (kind === 'clipboard') {
      // Safari only allows this if the promise is handed over right away.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture() })]);
      toast(studio.isAnimated ? 'Copied this frame. Export to keep it moving.' : 'Copied. Paste it anywhere.', 'good');
      return;
    }

    if (kind === 'share') {
      const file = new File([await picture()], filename('png'), { type: 'image/png' });
      if (!navigator.canShare?.({ files: [file] })) {
        toast('This browser cannot share pictures. Download it instead.', 'bad');
        return;
      }
      await navigator.share({ files: [file], title: projectTitle.value });
      return;
    }

    const [type, ext] = FORMATS[kind] || FORMATS.png;
    downloadBlob(await picture(type), filename(ext));
    toast(`Downloaded ${filename(ext)}`, 'good');
  } catch (err) {
    if (err?.name === 'SecurityError') toast('This picture’s host will not let us save it. Upload the picture as a file and it will export.', 'bad');
    else if (err?.name === 'NotAllowedError') toast('The browser blocked the clipboard. Export a PNG instead.', 'bad');
    else if (err?.name !== 'AbortError') toast(err.message || 'The export failed.', 'bad');
  }
}

/* ---------------- projects ---------------- */

function thumbnail() {
  try {
    const source = studio.render(1);
    const scale = Math.min(1, 440 / Math.max(source.width, source.height));
    const small = document.createElement('canvas');
    small.width = Math.max(1, Math.round(source.width * scale));
    small.height = Math.max(1, Math.round(source.height * scale));
    small.getContext('2d').drawImage(source, 0, 0, small.width, small.height);
    return small.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

async function save() {
  if (!studio.hasMedia) {
    toast('There is nothing to save yet.', 'bad');
    return;
  }
  try {
    await saveProject({
      id: projectId,
      updated: Date.now(),
      thumb: thumbnail(),
      ...studio.toProject(projectTitle.value),
      name: projectTitle.value || UNTITLED,
      fontFiles: await getFontFiles(),
    });
  } catch {
    saveState.textContent = 'Save failed';
    toast('This browser’s storage is full or blocked. Download a project file instead.', 'bad', { label: 'Download', run: () => $('#project-download').click() });
    return;
  }
  saveState.textContent = 'Saved to gallery';
  toast('Saved to your gallery.', 'good');
  if (panels.current === 'gallery') panels.renderGallery();
}
$('#save-btn').addEventListener('click', save);

async function openProject(project, { quiet = false } = {}) {
  const previous = studio.hasMedia ? { ...studio.toProject(projectTitle.value), id: projectId } : null;
  const previousTitle = projectTitle.value;
  const previousId = projectId;
  autosave.cancel();
  try {
    for (const entry of project.fontFiles || []) await addCustomFont(new File([entry.blob], entry.name));
    await studio.fromProject(project);
    projectId = project.id || uid();
    projectTitle.value = project.name || UNTITLED;
    await ensureFonts();
    browsing = false;
    if (isCompact()) $('#drawer').classList.add('is-hidden');
    syncView();
    updateReadout();
    autosave();
    if (!quiet) toast(`Opened “${projectTitle.value}”.`, 'good');
    return true;
  } catch (error) {
    autosave.cancel();
    try { if (previous) await studio.fromProject(previous); else studio.reset(); } catch { studio.reset(); }
    projectId = previousId;
    projectTitle.value = previousTitle;
    updateReadout();
    toast(error.message || 'That meme could not be opened.', 'bad');
    return false;
  }
}

function newProject() {
  const previous = studio.hasMedia ? { ...studio.toProject(projectTitle.value), id: projectId, name: projectTitle.value } : null;
  projectId = uid();
  projectTitle.value = UNTITLED;
  autosave.cancel();
  studio.reset();
  clearAutosave();
  wallView.clearJoke();
  saveState.textContent = '';
  panels.show('templates');
  if (previous) toast('Started a new meme.', '', { label: 'Undo', run: () => openProject(previous, { quiet: true }) });
}

/** Text restored from storage may use fonts this session has not fetched yet. */
async function ensureFonts() {
  const families = [...new Set([...studio.walkObjects()].map((o) => o.fontFamily).filter(Boolean))];
  await Promise.all(families.map((f) => loadFont(f)));
  studio.remeasure();
}

/* ---------------- autosave ---------------- */

const autosave = debounce(async () => {
  if (!studio.hasMedia) return;
  const id = projectId;
  saveState.textContent = 'Saving…';
  try {
    await saveAutosave({ id, name: projectTitle.value, at: Date.now(), project: studio.toProject(projectTitle.value) });
    if (id === projectId) saveState.textContent = 'Saved on device';
  } catch {
    if (id === projectId) saveState.textContent = 'Not saved. Download a project file.';
  }
}, 1200);

studio.addEventListener('change', autosave);
projectTitle.addEventListener('input', autosave);

/* ---------------- commands ---------------- */

const needPicture = () => (studio.hasMedia ? '' : 'a picture');
const needGif = () => (studio.isAnimated ? '' : 'a GIF');
const needLayer = () => (studio.selected() ? '' : 'a selected layer');
const needMotion = () => needGif() || needLayer();
const press = (id) => () => $(id).click();
const panel = (name, label, glyph, words) => ({ name: label, icon: glyph, words, run: () => panels.show(name) });
const effect = (kind) => () => { panels.show('draw'); $(`#mask-kind [data-kind="${kind}"]`).click(); };

const palette = new Palette([
  { name: 'Add text', words: 'words caption write', icon: 'text', key: 'T', needs: needPicture, run: addText },
  { name: 'Add a white caption strip', words: 'bar top outside padding', icon: 'text', needs: needPicture, run: () => captions.strip() },
  { name: 'Put text at the top and bottom', words: 'classic impact caption', icon: 'text', needs: needPicture, run: () => captions.arrange(CLASSIC) },
  panel('stickers', 'Add a sticker', 'sticker', 'emoji'),
  { name: 'Add a speech bubble', words: 'talk comic shape', icon: 'bubble', needs: needPicture, run: () => studio.addShape('bubble') },
  { name: 'Add an arrow', words: 'shape point', icon: 'arrow', needs: needPicture, run: () => studio.addShape('arrow') },
  { name: 'Add a censor bar', words: 'shape black hide redact', icon: 'bar', needs: needPicture, run: () => studio.addShape('bar') },
  { name: 'Add a picture on top', words: 'layer cutout face overlay image', icon: 'gallery', needs: needPicture, run: press('#layer-image-input') },
  { name: 'Draw with a pen', words: 'paint line', icon: 'pen', needs: needPicture, run: () => { panels.show('draw'); panels.draw('pen'); } },
  { name: 'Draw with a marker', words: 'highlight highlighter', icon: 'highlighter', needs: needPicture, run: () => { panels.show('draw'); panels.draw('highlight'); } },
  { name: 'Blur part of the picture', words: 'hide mask region censor', icon: 'blur', needs: needPicture, run: effect('blur') },
  { name: 'Pixelate part of the picture', words: 'hide mask region censor mosaic', icon: 'pixel', needs: needPicture, run: effect('pixelate') },
  { name: 'Deep fry it', words: 'filter look crunch jpeg', icon: 'adjust', needs: needPicture, run: () => studio.applyPreset('deepfry') },
  panel('adjust', 'Adjust colors', 'adjust', 'filter brightness contrast saturation hue blur look noir faded vapor cursed'),
  panel('canvas', 'Change the shape', 'canvas', 'canvas ratio size square story 1:1 9:16 16:9 4:5 padding space border'),
  { name: 'Crop', words: 'cut trim canvas', icon: 'crop', needs: needPicture, run: () => { if (!workbench.drawingCrop) $('#crop-draw').click(); } },
  { name: 'Make a collage', words: 'panels grid several pictures', icon: 'collage', run: press('#collage-open') },
  { name: 'Arrange or group layers', words: 'align distribute line up center', icon: 'group', needs: needPicture, run: press('#arrange-open') },
  { name: 'Turn a video into a GIF', words: 'mp4 webm convert import', icon: 'film', run: press('#video-open') },
  { name: 'Combine GIFs', words: 'join merge sequence side by side', icon: 'combine', run: press('#merge-gifs') },
  { name: 'Loop the GIF', words: 'ping pong boomerang crossfade hold', icon: 'loop', needs: needGif, run: press('#loop-open') },
  { name: 'Reverse the GIF', words: 'backward', icon: 'reverse', needs: needGif, run: press('#frames-reverse') },
  { name: 'Move a layer between two poses', words: 'animate motion keyframe', icon: 'motion', needs: needMotion, run: () => workbench.safe(() => creative.poseDialog()) },
  panel('templates', 'Browse templates', 'templates', 'library memes imgflip memegen pictures'),
  { name: 'Try your words on every template', words: 'joke wall browse switch picture', icon: 'expand', run: press('#home-btn') },
  { name: 'Surprise me', words: 'random template shuffle', icon: 'shuffle', run: press('#random-template') },
  panel('gifs', 'Search GIFs', 'gif', 'giphy klipy tenor'),
  panel('trending', 'See what is trending', 'flame', 'reddit memes feed'),
  { name: 'Upload a picture, GIF or video', words: 'open import file', icon: 'upload', run: press('#file-input') },
  { name: 'Start with a blank picture', words: 'empty white new', icon: 'blank', run: startBlank },
  { name: 'New meme', words: 'clear start over reset', icon: 'plus', run: () => newProject() },
  { name: 'Save to gallery', words: 'keep', icon: 'save', key: 'Ctrl S', needs: needPicture, run: save },
  panel('gallery', 'Open the gallery', 'gallery', 'saved memes'),
  { name: 'Versions', words: 'checkpoint history compare restore', icon: 'clock', needs: needPicture, run: press('#versions-open') },
  { name: 'Open a project file', words: 'memeforge backup import', icon: 'folder', run: press('#project-open') },
  { name: 'Download project file', words: 'backup memeforge', icon: 'download', needs: needPicture, run: press('#project-download') },
  { name: 'Save as my template', words: 'personal reuse', icon: 'star', needs: needPicture, run: press('#template-save') },
  { name: 'Copy the picture', words: 'clipboard', icon: 'copy', key: 'Ctrl ⇧ C', needs: needPicture, run: () => runExport('clipboard') },
  { name: 'Download PNG', words: 'export image save', icon: 'download', key: 'Ctrl E', needs: needPicture, run: () => runExport('png') },
  { name: 'Download JPG', words: 'export image save jpeg', icon: 'download', needs: needPicture, run: () => runExport('jpeg') },
  { name: 'Export GIF', words: 'download animated save size', icon: 'gif', needs: needGif, run: () => runExport('gif') },
  { name: 'Fit to screen', words: 'zoom view', icon: 'fit', key: 'F', needs: needPicture, run: () => studio.fit() },
  { name: 'Switch between light and dark', words: 'theme mode', icon: 'sun', run: switchTheme },
]);
$('#palette-btn').addEventListener('click', () => palette.open());

/* ---------------- keyboard ---------------- */

/** Typing words, as opposed to holding a slider or a checkbox. */
const isWriting = (e) => {
  const { tagName, type, isContentEditable } = e.target;
  return tagName === 'TEXTAREA' || isContentEditable || (tagName === 'INPUT' && !['range', 'checkbox', 'color', 'file', 'button'].includes(type));
};
const isEditingLayer = () => !!studio.canvas.getActiveObject()?.isEditing;
const NUDGES = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
const commitNudge = debounce(() => studio.commit(), 400);

document.addEventListener('keydown', (e) => {
  const key = e.key.toLowerCase();
  if (document.querySelector('dialog[open]')) return;

  if (e.ctrlKey || e.metaKey) {
    const shortcuts = {
      k: () => palette.open(),
      s: save,
      e: () => runExport('png'),
      c: e.shiftKey ? () => runExport('clipboard') : null,
      d: studio.selected() ? () => studio.duplicateSelected() : null,
      z: isWriting(e) && !isEditingLayer() ? null : () => (e.shiftKey ? studio.redo() : studio.undo()),
      y: isWriting(e) && !isEditingLayer() ? null : () => studio.redo(),
    };
    if (!shortcuts[key]) return;
    e.preventDefault();
    shortcuts[key]();
    return;
  }

  if (isWriting(e) || isEditingLayer() || e.altKey) return;
  const onControl = e.target.closest?.('button, input, select, summary, [role=slider], .track-bar');

  if (key === 'delete' || key === 'backspace') {
    if (!studio.canvas.getActiveObjects().length) return;
    e.preventDefault();
    studio.removeSelected();
  } else if (key === 'escape') {
    if (workbench.drawingCrop) workbench.setCropping(false);
    studio.setDrawing('none');
    studio.canvas.discardActiveObject();
    studio.canvas.requestRenderAll();
    studio.emit('selection');
  } else if (key === 't') {
    e.preventDefault();
    addText();
  } else if (key === 'f' && studio.hasMedia) {
    studio.fit();
  } else if (key === ' ' && studio.isAnimated && !onControl) {
    e.preventDefault();
    studio.toggle();
  } else if ((key === ',' || key === '.') && studio.isAnimated) {
    timeline.step(key === ',' ? -1 : 1);
  } else if (NUDGES[e.key] && !onControl) {
    const obj = studio.selected();
    if (!obj) return;
    e.preventDefault();
    const by = e.shiftKey ? 10 : 1;
    obj.set({ left: obj.left + NUDGES[e.key][0] * by, top: obj.top + NUDGES[e.key][1] * by });
    studio.rememberObject(obj, ['left', 'top']);
    obj.setCoords();
    studio.paintMedia();
    commitNudge();
  }
});

/* ---------------- paste and drop ---------------- */

document.addEventListener('paste', async (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
  if (item && !isEditingLayer()) {
    e.preventDefault();
    await loadFile(item.getAsFile());
    return;
  }
  if (isWriting(e) || isEditingLayer()) return;
  const text = e.clipboardData?.getData('text')?.trim();
  if (text && /^https?:\/\/\S+$/i.test(text)) {
    e.preventDefault();
    loadMedia({ src: text, name: 'Pasted picture', source: 'link' });
  }
});

for (const evt of ['dragover', 'drop']) {
  document.addEventListener(evt, (e) => {
    if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
    e.preventDefault();
    if (evt === 'drop' && e.dataTransfer.files[0]) loadFile(e.dataTransfer.files[0]);
  });
}

/* ---------------- start ---------------- */

async function boot() {
  const panelName = getSetting('panel');
  panels.show($(`.panel[data-panel="${panelName}"]`) ? panelName : 'templates');
  updateReadout();

  await warmFonts();
  forgetWidths();
  wallView.dress();
  for (const entry of await getFontFiles()) {
    try { await addCustomFont(new File([entry.blob], entry.name)); } catch { /* skip a font that will not parse */ }
  }

  const saved = await getAutosave();
  if (saved?.project?.media?.src) {
    projectId = saved.id || projectId;
    projectTitle.value = saved.name || UNTITLED;
    try {
      await studio.fromProject(saved.project);
      await ensureFonts();
      if (isCompact()) $('#drawer').classList.add('is-hidden');
      toast('Picked up where you left off.', '', { label: 'Start fresh', run: newProject });
    } catch {
      studio.reset(); // start clean instead
    }
  } else if (!FIND_PANELS.includes(panels.current)) {
    panels.show('templates');
  }

  panels.renderFonts();
  syncView();
  updateReadout();
}

const appReady = boot();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  // Only an update replaces an existing worker; a first visit has none.
  const updating = !!navigator.serviceWorker.controller;
  let told = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!updating || told) return;
    told = true;
    toast('MemeForge has been updated.', '', { label: 'Reload', run: () => location.reload() });
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
  });
}

// Handy for poking at the studio from the console, and for the tests.
Object.assign(window, { studio, captions, wallView, panels, inspector, workbench, gifTools, creative, timeline, palette, appReady, loadMedia });
