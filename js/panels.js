// The rail and the drawer: everything you add to a meme or change about it.
// Templates have their own module, js/wall.js.

import { GifLibrary } from './gif-library.js';
import { $, $$, el, icon, debounce, toast, timeAgo } from './util.js';
import { GENERIC, findLayout } from './captions.js';
import { loadTrending } from './sources.js';
import { loadCatalogue, getFonts, loadFont, isLoaded, addCustomFont, fontSource } from './fonts.js';
import { DEFAULT_ADJUST, FILTER_PRESETS, TEXT_PRESETS } from './studio.js';
import { addFontFile, listProjects, deleteProject, saveProject } from './store.js';

export const FIND_PANELS = ['templates', 'gifs', 'trending', 'gallery'];
export const isCompact = () => matchMedia('(max-width: 860px)').matches;
export const SWATCHES = ['#ffffff', '#111111', '#ff2d2d', '#ff7a45', '#ffd93b', '#35d07f', '#4cc9f0', '#8a5cf6', '#ff5fae'];

const STICKERS = [
  ['😂', 'joy laugh cry'], ['💀', 'skull dead'], ['🔥', 'fire lit hot'], ['💯', 'hundred perfect'],
  ['🤡', 'clown'], ['👀', 'eyes look'], ['🧠', 'brain big'], ['🗿', 'moai stone stoic'],
  ['😭', 'sob crying'], ['🥲', 'happy tear'], ['😎', 'cool sunglasses'], ['🤔', 'think hmm'],
  ['😳', 'flushed shock'], ['😱', 'scream shock'], ['🙃', 'upside down'], ['😤', 'triumph steam'],
  ['🤯', 'mind blown'], ['🥴', 'woozy'], ['🫠', 'melting'], ['😴', 'sleep bored'],
  ['👍', 'thumbs up'], ['👎', 'thumbs down'], ['👉', 'point right'], ['👈', 'point left'],
  ['🫵', 'point you'], ['🙏', 'pray thanks'], ['🤝', 'handshake deal'], ['✌️', 'peace'],
  ['💪', 'muscle strong'], ['🫡', 'salute'], ['🤌', 'pinched italian'], ['👏', 'clap'],
  ['❤️', 'heart love'], ['💔', 'broken heart'], ['✨', 'sparkles'], ['⭐', 'star'],
  ['⚡', 'lightning zap'], ['💥', 'boom explosion'], ['💸', 'money flying'], ['💰', 'money bag'],
  ['🏆', 'trophy win'], ['🎯', 'target bullseye'], ['🚀', 'rocket moon'], ['📈', 'chart up stonks'],
  ['📉', 'chart down'], ['🛠️', 'tools fix'], ['🔧', 'wrench'], ['⚙️', 'gear settings'],
  ['🐶', 'dog doge'], ['🐱', 'cat'], ['🐸', 'frog pepe'], ['🐐', 'goat'],
  ['🦆', 'duck'], ['🐍', 'snake python'], ['🦀', 'crab'], ['🐛', 'bug'],
  ['🍕', 'pizza'], ['🍔', 'burger'], ['☕', 'coffee'], ['🍺', 'beer'],
  ['🎉', 'party tada'], ['🎈', 'balloon'], ['🕶️', 'sunglasses deal'], ['👑', 'crown king'],
  ['💊', 'pill'], ['🧨', 'dynamite'], ['🔫', 'water gun'], ['🚨', 'siren alert'],
  ['⛔', 'no stop'], ['✅', 'check yes'], ['❌', 'cross no'], ['❓', 'question'],
  ['❗', 'exclamation'], ['💤', 'zzz sleep'], ['🌚', 'new moon face'], ['🌍', 'earth'],
  ['🕰️', 'clock time'], ['📎', 'clip'], ['📌', 'pin'], ['🖍️', 'crayon'],
];

export const STYLE_NAMES = { impact: 'Impact', clean: 'Clean', neon: 'Neon', tag: 'Marker', type: 'Typewriter', quote: 'Quote' };
const LOOK_NAMES = { none: 'Original', deepfry: 'Deep fried', noir: 'Noir', faded: 'Faded', vapor: 'Vapor', cursed: 'Cursed' };

const ADJUSTMENTS = [
  ['brightness', 'Brightness', 20, 200, 1, '%'],
  ['contrast', 'Contrast', 0, 300, 1, '%'],
  ['saturate', 'Saturation', 0, 400, 1, '%'],
  ['hue', 'Hue', 0, 360, 1, '°'],
  ['blur', 'Blur', 0, 8, 0.1, 'px'],
  ['crunch', 'JPEG damage', 0, 100, 1, ''],
];

const RATIOS = { '1:1': [720, 720], '9:16': [540, 960], '16:9': [960, 540], '4:5': [640, 800] };
const SIDES = ['top', 'right', 'bottom', 'left'];

const press = (buttons, isOn) => buttons.forEach((b) => b.setAttribute('aria-pressed', String(isOn(b))));

/** A button that shows a text style by wearing it. */
export function styleButton(name, onClick) {
  const preset = TEXT_PRESETS[name];
  const stroke = preset.stroke ? `${Math.max(0.03, preset.strokeWidth * 1.4)}em ${preset.stroke}` : '0';
  return el('button', { type: 'button', 'data-preset': name, onClick: () => onClick(name) }, [
    el('b', {
      text: preset.mfUpper ? 'JOKE' : 'joke',
      'aria-hidden': 'true',
      style: { fontFamily: `"${preset.fontFamily}"`, color: preset.fill, webkitTextStroke: stroke, textShadow: preset.shadow ? '0 0 10px #ff2d95' : 'none' },
    }),
    STYLE_NAMES[name],
  ]);
}

/** The Marker and Quote samples wear fonts that are not bundled. */
export const dressSamples = () => ['tag', 'quote'].forEach((name) => loadFont(TEXT_PRESETS[name].fontFamily));

export function swatches(onPick) {
  return SWATCHES.map((color) => el('button', { class: 'swatch', type: 'button', style: { background: color }, title: color, 'aria-label': `Use ${color}`, onClick: () => onPick(color) }));
}

function layoutIcon(layout) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 52 40');
  svg.setAttribute('aria-hidden', 'true');
  const rect = (cls, x, y, w, h, turn = 0) => {
    const node = document.createElementNS(ns, 'rect');
    for (const [k, v] of Object.entries({ class: cls, x: x - w / 2, y: y - h / 2, width: w, height: h, rx: 1.5, transform: `rotate(${turn} ${x} ${y})` })) node.setAttribute(k, v);
    svg.append(node);
  };
  rect('paper', 26, 20, 52, 40);
  for (const [x, y, w, h, , options] of layout.boxes) {
    rect('words', x * 52, y * 40, Math.max(6, w * 46), Math.max(3, Math.min(7, h * 30)), options?.turn);
  }
  return svg;
}

export class Panels {
  constructor(studio, captions, hooks) {
    this.studio = studio;
    this.captions = captions;
    this.hooks = hooks;
    this.current = 'templates';
    this.fontCategory = 'all';
    this.fontQuery = '';

    this.gifs = new GifLibrary(hooks);
    this.wireRail();
    this.wireTrending();
    this.wireText();
    this.wireStickers();
    this.wireDraw();
    this.wireAdjust();
    this.wireCanvas();
    this.wireGallery();

    for (const name of ['adjust', 'media']) studio.addEventListener(name, () => { this.syncAdjust(); this.syncCanvas(); });
    studio.addEventListener('media', () => { this.renderLayouts(); this.renderLooks(); });
    studio.addEventListener('frame', () => { if (!studio.playing) this.syncAdjust(); });
  }

  /* ---------------- the rail ---------------- */

  show(name) {
    this.current = name;
    document.body.dataset.open = name;
    if (name === 'text') dressSamples();
    $$('.rail-btn').forEach((b) => {
      const on = b.dataset.panel === name;
      b.classList.toggle('is-on', on);
      if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
    });
    $$('.panel').forEach((p) => p.classList.toggle('is-on', p.dataset.panel === name));
    $('#drawer').classList.remove('is-hidden');
    if (isCompact()) $('#inspector').classList.remove('is-open');
    if (name === 'trending' && !this.trendingLoaded) this.loadTrending();
    if (name === 'gifs') this.gifs.show();
    if (name === 'gallery') this.renderGallery();
    if (name === 'adjust') this.renderLooks();
    this.hooks.onPanel(name);
  }

  wireRail() {
    $$('.rail-btn').forEach((btn) => btn.addEventListener('click', () => {
      const { panel } = btn.dataset;
      if (panel === 'layers') { this.hooks.onLayers(); return; }
      // On a phone the drawer is a sheet; tapping its tab again puts it away.
      if (isCompact() && this.current === panel && document.body.dataset.view === 'edit' && !$('#drawer').classList.contains('is-hidden')) {
        $('#drawer').classList.add('is-hidden');
        return;
      }
      this.show(panel);
    }));
  }

  /* ---------------- trending ---------------- */

  wireTrending() {
    const chips = $$('#trending-chips .chip');
    chips.forEach((chip) => chip.addEventListener('click', () => {
      press(chips, (c) => c === chip);
      this.loadTrending(chip.dataset.sub);
    }));
    $('#trending-refresh').addEventListener('click', () => this.loadTrending(undefined, true));
  }

  async loadTrending(sub = $('#trending-chips [aria-pressed="true"]')?.dataset.sub || 'memes', force = false) {
    this.trendingLoaded = true;
    const serial = this.trendingSerial = (this.trendingSerial || 0) + 1;
    const feed = $('#trending-feed');
    const note = $('#trending-note');
    note.textContent = '';
    note.classList.remove('is-warn');
    feed.replaceChildren(el('p', { class: 'empty-note', text: `Loading r/${sub}…` }));

    try {
      const posts = await loadTrending(sub, { force });
      if (serial !== this.trendingSerial) return;
      feed.replaceChildren(...posts.map((post) => el('button', {
        class: 'post',
        type: 'button',
        onClick: (e) => this.hooks.onUseMedia({ src: post.url, name: post.name, source: `r/${post.sub}` }, e.currentTarget.querySelector('img')),
      }, [
        el('img', { src: post.preview, alt: '', loading: 'lazy' }),
        el('span', { class: 'post-title', text: post.name }),
        el('span', { class: 'post-meta', text: `${(post.ups ?? 0).toLocaleString()} upvotes` }),
      ])));
    } catch {
      if (serial !== this.trendingSerial) return;
      feed.replaceChildren();
      note.textContent = 'Reddit is not reachable right now. Templates and uploads still work.';
      note.classList.add('is-warn');
    }
  }

  /* ---------------- text and fonts ---------------- */

  async wireText() {
    $('#add-text').addEventListener('click', () => this.hooks.onAddText());
    $('#text-presets').replaceChildren(...Object.keys(TEXT_PRESETS).map((name) => styleButton(name, (n) => this.hooks.onTextPreset(n))));
    this.renderLayouts();

    $('#font-search').addEventListener('input', debounce((e) => {
      this.fontQuery = e.target.value;
      this.renderFonts();
    }, 140));

    const chips = $$('#font-chips .chip');
    chips.forEach((chip) => chip.addEventListener('click', () => {
      press(chips, (c) => c === chip);
      this.fontCategory = chip.dataset.cat;
      this.renderFonts();
    }));

    $('#font-input').addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        const family = await addCustomFont(file);
        await addFontFile(file);
        this.renderFonts();
        if (this.studio.hasMedia) this.hooks.onFont(family);
        toast(`${family} is ready to use.`, 'good');
      } catch {
        toast('That font file could not be read.', 'bad');
      }
      e.target.value = '';
    });

    this.fontObserver = new IntersectionObserver((entries) => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        this.fontObserver.unobserve(target);
        const { family } = target.dataset;
        loadFont(family).then((ok) => { if (ok) target.querySelector('span').style.fontFamily = `"${family}"`; });
      }
    }, { root: $('#font-list'), rootMargin: '160px' });

    await loadCatalogue();
    $('#font-count').textContent = fontSource() === 'bundled' ? `${getFonts().length}, offline` : getFonts().length.toLocaleString();
    this.renderFonts();
  }

  /** Caption placements: one for this template if we know it, then the basics. */
  renderLayouts() {
    const { media } = this.studio;
    const known = findLayout(media?.name, media?.source);
    const list = known ? [known, ...GENERIC] : GENERIC;
    const button = (id, name, layout, run) => el('button', { type: 'button', 'data-layout': id, onClick: () => this.hooks.requireMedia(run) }, [layoutIcon(layout), name]);
    $('#layout-row').replaceChildren(
      ...list.map((layout) => button(layout.id, layout.name, layout, () => this.captions.arrange(layout))),
      button('strip', 'White strip', { boxes: [[0.5, 0.12, 0.9, 0.2]] }, () => this.captions.strip()),
    );
  }

  renderFonts() {
    const list = $('#font-list');
    const query = this.fontQuery.trim().toLowerCase();
    const selected = this.studio.selected()?.fontFamily;
    const fonts = getFonts().filter((f) => (this.fontCategory === 'all' || f.category === this.fontCategory)
      && (!query || f.family.toLowerCase().includes(query)));

    const rows = fonts.slice(0, 120).map((font) => {
      const ready = isLoaded(font.family);
      const row = el('button', {
        class: `font-row${font.family === selected ? ' is-on' : ''}`,
        type: 'button',
        'data-family': font.family,
        onClick: () => this.hooks.requireMedia(() => this.hooks.onFont(font.family)),
      }, [
        el('span', { text: font.family, style: ready ? { fontFamily: `"${font.family}"` } : {} }),
        el('em', { text: font.custom ? 'yours' : (font.category || '').replace('sans-serif', 'sans') }),
      ]);
      if (!ready) this.fontObserver?.observe(row);
      return row;
    });
    list.replaceChildren(...(rows.length ? rows : [el('p', { class: 'empty-note', text: 'No font by that name.' })]));
  }

  focusFonts() {
    this.show('text');
    const search = $('#font-search');
    search.value = '';
    this.fontQuery = '';
    this.renderFonts();
    search.scrollIntoView({ block: 'start' });
    search.focus();
    $('.font-row.is-on')?.scrollIntoView({ block: 'nearest' });
  }

  /* ---------------- stickers ---------------- */

  wireStickers() {
    const grid = $('#sticker-grid');
    const render = (query = '') => {
      const needle = query.trim().toLowerCase();
      const items = STICKERS.filter(([char, words]) => !needle || words.includes(needle) || char === needle);
      grid.replaceChildren(...items.map(([char, words]) => el('button', {
        class: 'sticker', type: 'button', title: words, 'aria-label': words, text: char, onClick: () => this.hooks.onSticker(char),
      })));
      if (!items.length) grid.replaceChildren(el('p', { class: 'hint', text: 'No emoji by that name.' }));
    };
    render();
    $('#sticker-search').addEventListener('input', debounce((e) => render(e.target.value), 120));
    $$('#shape-row [data-shape]').forEach((btn) => btn.addEventListener('click', () => this.hooks.onShape(btn.dataset.shape)));
    $('#layer-image-input').addEventListener('change', (e) => {
      if (e.target.files[0]) this.hooks.onImageLayer(e.target.files[0]);
      e.target.value = '';
    });
  }

  /* ---------------- draw ---------------- */

  wireDraw() {
    const { studio } = this;
    this.effect = 'blur';
    const restart = () => { if (studio.tool && studio.tool !== 'none') this.draw(studio.tool); };

    $$('[data-draw]').forEach((btn) => btn.addEventListener('click', () => this.draw(btn.dataset.draw)));
    $('#drawing-stop').addEventListener('click', () => this.draw('none'));
    $('#draw-color').addEventListener('input', restart);
    $('#draw-swatches').replaceChildren(...swatches((color) => { $('#draw-color').value = color; restart(); }));

    const units = { 'draw-width': 'px', 'mask-width': 'px', 'mask-strength': '', 'mask-saturate': '%', 'mask-contrast': '%' };
    for (const [id, unit] of Object.entries(units)) {
      $(`#${id}`).addEventListener('input', (e) => { $(`#${id}-out`).textContent = `${e.target.value}${unit}`; restart(); });
    }

    const kinds = $$('#mask-kind button');
    const syncKind = () => {
      press(kinds, (b) => b.dataset.kind === this.effect);
      $$('.panel[data-panel="draw"] [data-for]').forEach((node) => { node.hidden = !node.dataset.for.includes(this.effect); });
    };
    kinds.forEach((btn) => btn.addEventListener('click', () => { this.effect = btn.dataset.kind; syncKind(); restart(); }));
    syncKind();

    $('#region-add').addEventListener('click', () => this.hooks.requireMedia(() => {
      this.draw('none');
      studio.addRegion(this.effect, this.effectSettings().strength);
      studio.update({ mfRegion: this.effectSettings() });
    }));

    studio.addEventListener('tool', () => {
      press($$('[data-draw]'), (b) => b.dataset.draw === studio.tool);
      $('#drawing-stop').hidden = studio.tool === 'none';
    });
  }

  effectSettings() {
    return { kind: this.effect, strength: +$('#mask-strength').value, saturate: +$('#mask-saturate').value, contrast: +$('#mask-contrast').value };
  }

  draw(tool) {
    if (tool === 'none') { this.studio.setDrawing('none'); return; }
    this.hooks.requireMedia(() => {
      this.studio.canvas.discardActiveObject();
      if (tool === 'mask') this.studio.setMaskDrawing(this.effectSettings(), +$('#mask-width').value);
      else this.studio.setDrawing(tool, $('#draw-color').value, +$('#draw-width').value);
      if (isCompact()) $('#drawer').classList.add('is-hidden');
    });
  }

  /* ---------------- adjust ---------------- */

  wireAdjust() {
    this.adjustInputs = {};
    $('#adjust-sliders').replaceChildren(...ADJUSTMENTS.map(([key, label, min, max, step, unit]) => {
      const out = el('b', { class: 'value', text: `${DEFAULT_ADJUST[key]}${unit}` });
      const input = el('input', {
        type: 'range', min, max, step, value: DEFAULT_ADJUST[key],
        onInput: (e) => {
          const value = parseFloat(e.target.value);
          out.textContent = `${value}${unit}`;
          if (key !== 'crunch') this.studio.previewAdjust({ [key]: value }); // crunch re-encodes, so it waits for release
        },
        onChange: (e) => this.studio.setAdjust({ [key]: parseFloat(e.target.value) }),
      });
      this.adjustInputs[key] = { input, out, unit };
      return el('label', { class: 'field' }, [el('span', {}, [label, out]), input]);
    }));

    this.looks = Object.keys(FILTER_PRESETS).map((name) => el('button', {
      type: 'button', class: 'preset', 'data-filter': name, onClick: () => this.hooks.requireMedia(() => this.studio.applyPreset(name)),
    }, [el('canvas', { width: 96, height: 96, 'aria-hidden': 'true' }), LOOK_NAMES[name]]));
    $('#filter-presets').replaceChildren(...this.looks);
    $('#adjust-reset').addEventListener('click', () => this.studio.applyPreset('none'));
    this.syncAdjust();
  }

  /** Show each look on the picture being edited. */
  renderLooks() {
    const { studio } = this;
    if (this.current !== 'adjust' || !studio.hasMedia) return;
    const source = studio.media.frames?.[0].canvas || studio.media.image;
    const side = Math.min(source.width, source.height);
    for (const button of this.looks) {
      const look = { ...DEFAULT_ADJUST, ...FILTER_PRESETS[button.dataset.filter] };
      const ctx = button.querySelector('canvas').getContext('2d');
      ctx.filter = `brightness(${look.brightness}%) contrast(${look.contrast}%) saturate(${look.saturate}%) hue-rotate(${look.hue}deg)`;
      ctx.drawImage(source, (source.width - side) / 2, (source.height - side) / 3, side, side, 0, 0, 96, 96);
    }
  }

  syncAdjust() {
    const { studio } = this;
    for (const [key, { input, out, unit }] of Object.entries(this.adjustInputs)) {
      const value = studio.effectiveAdjust[key];
      if (document.activeElement !== input || !input.matches(':active')) input.value = value;
      out.textContent = `${value}${unit}`;
    }
    this.adjustInputs.crunch.input.disabled = studio.isAnimated;
    this.adjustInputs.crunch.input.title = studio.isAnimated ? 'JPEG damage only works on still pictures' : '';
    this.looks.forEach((b) => b.classList.toggle('is-on', b.dataset.filter === studio.filterPreset));
    $('#adjust-scope').textContent = studio.isAnimated && studio.editMode === 'frame'
      ? 'Changes the selected frames only.'
      : 'Changes the picture, not the layers on top of it.';
  }

  /* ---------------- canvas ---------------- */

  wireCanvas() {
    const { studio } = this;
    const need = (run) => this.hooks.requireMedia(run);
    const color = () => $('#pad-color').value;
    const mode = () => $('#canvas-mode [aria-pressed="true"]').dataset.mode;

    const resize = (width, height) => {
      const pad = studio.paddingPixels;
      const inner = { width: width - pad.left - pad.right, height: height - pad.top - pad.bottom };
      if (inner.width < 32 || inner.height < 32) { toast('That leaves no room for the picture. Use a larger size or less space around it.', 'bad'); return; }
      studio.setScene({ ...inner, mode: mode(), color: color() });
    };
    $$('#ratio-row button').forEach((btn) => btn.addEventListener('click', () => need(() => {
      const size = RATIOS[btn.dataset.ratio];
      if (size) resize(...size); else studio.setScene(null);
    })));
    $$('#canvas-mode button').forEach((btn) => btn.addEventListener('click', () => {
      press($$('#canvas-mode button'), (b) => b === btn);
      if (studio.scene) studio.setScene({ ...studio.scene, mode: btn.dataset.mode });
    }));
    $('#canvas-size').addEventListener('submit', (e) => {
      e.preventDefault();
      need(() => resize(+$('#canvas-width').value, +$('#canvas-height').value));
    });

    $('#padding-sides').replaceChildren(...SIDES.map((side) => {
      const out = el('b', { class: 'value', id: `pad-${side}-out`, text: '0px' });
      return el('label', { class: 'field' }, [
        el('span', {}, [side[0].toUpperCase() + side.slice(1), out]),
        el('input', {
          type: 'range', id: `pad-${side}`, min: 0, max: 200, value: 0,
          onInput: (e) => { out.textContent = `${e.target.value}px`; },
          onChange: (e) => studio.setPad({ [side]: Number(e.target.value), unit: 'px' }),
        }),
      ]);
    }));
    $('#pad-color').addEventListener('change', () => {
      if (studio.scene) studio.setScene({ ...studio.scene, color: color() });
      studio.setPad({ color: color() });
    });
    $('#canvas-reset').addEventListener('click', () => {
      if (!studio.hasMedia) return;
      studio.batch(() => {
        studio.setPad({ top: 0, right: 0, bottom: 0, left: 0, unit: 'px' });
        studio.setCrop(null);
        studio.setScene(null);
      });
    });
    this.syncCanvas();
  }

  syncCanvas() {
    const { studio } = this;
    const pad = studio.paddingPixels;
    for (const side of SIDES) {
      const input = $(`#pad-${side}`);
      input.max = Math.max(200, pad[side]);
      input.value = pad[side];
      $(`#pad-${side}-out`).textContent = `${pad[side]}px`;
    }
    $('#pad-color').value = studio.pad.color;
    if (studio.scene) press($$('#canvas-mode button'), (b) => b.dataset.mode === studio.scene.mode);
    if (!studio.hasMedia) return;
    const { width, height } = studio.canvas;
    $('#canvas-width').value = width;
    $('#canvas-height').value = height;
    press($$('#ratio-row button'), ({ dataset: { ratio } }) => (studio.scene
      ? RATIOS[ratio] && Math.abs(width / height - RATIOS[ratio][0] / RATIOS[ratio][1]) < 0.01
      : ratio === 'original'));
  }

  /* ---------------- gallery ---------------- */

  wireGallery() {
    $('#gallery-new').addEventListener('click', () => this.hooks.onNewProject());
  }

  async renderGallery() {
    const host = $('#gallery-list');
    const projects = await listProjects();
    if (!projects.length) {
      host.replaceChildren(el('p', { class: 'empty-note', text: 'Nothing saved yet. Press Save while editing and your meme lands here.' }));
      return;
    }
    host.replaceChildren(...projects.map((project) => el('div', { class: 'gallery-card' }, [
      el('button', { class: 'gallery-open', type: 'button', 'aria-label': `Open ${project.name}`, onClick: () => this.hooks.onOpenProject(project) }, [
        el('img', { src: project.thumb, alt: '' }),
      ]),
      el('div', { class: 'gallery-foot' }, [
        el('div', {}, [el('b', { text: project.name }), el('small', { text: timeAgo(project.updated) })]),
        el('button', {
          class: 'icon-btn', type: 'button', title: 'Delete', 'aria-label': `Delete ${project.name}`,
          onClick: async () => {
            await deleteProject(project.id);
            this.renderGallery();
            toast(`Deleted “${project.name}”.`, '', { label: 'Undo', run: async () => { await saveProject(project); this.renderGallery(); } });
          },
        }, [icon('trash')]),
      ]),
    ])));
  }
}
