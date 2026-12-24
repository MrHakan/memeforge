// The template wall. Type a joke and every picture tries it on.
//
// With nothing on the canvas it fills the window; once a meme is under way it
// folds into the drawer, and the tiles wear whatever the meme currently says.

import { $, $$, el, icon, debounce, toast } from './util.js';
import { CLASSIC, compose, findLayout, flat, sameWords } from './captions.js';
import { loadTemplates, searchTemplates, randomTemplate, localTemplates, sourceNotes, allTemplates, upToDate } from './sources.js';
import { getLibrary, putLibrary, toggleFavorite, getSetting, setSetting } from './store.js';

const PAGE = 60;
const SHELVES = ['local', 'favorites', 'recent'];

/** Smaller files for the tiles, where the host offers them. */
function thumbnail(item) {
  let url;
  try { url = new URL(item.url); } catch { return { src: item.url }; }
  if (url.hostname === 'i.imgflip.com' && item.width) {
    return {
      src: item.url,
      srcset: `https://i.imgflip.com/4${url.pathname.replace(/\.\w+$/, '.jpg')} 250w, ${item.url} ${item.width}w`,
      sizes: `${Math.round((item.width / item.height) * 200)}px`,
    };
  }
  if (item.source === 'memegen') return { src: `https://wsrv.nl/?url=${encodeURIComponent(url.host + url.pathname)}&w=400&output=webp` };
  return { src: item.url };
}

export class Wall {
  constructor(studio, captions, hooks) {
    this.studio = studio;
    this.captions = captions;
    this.hooks = hooks;
    this.source = 'all';
    this.limit = PAGE;
    this.tiles = [];
    this.lines = [];

    this.wireJoke();
    this.wireFinder();
    this.wireImports();
    this.load();
  }

  /* ---------------- the joke ---------------- */

  wireJoke() {
    this.input = $('#joke-input');
    this.input.value = getSetting('joke') || '';
    this.readJoke();

    this.input.addEventListener('input', () => {
      this.readJoke();
      setSetting('joke', this.input.value);
      if (this.captions.slots().length) this.captions.write(this.lines);
      this.dress();
    });

    // Words edited on the canvas show up on the wall as well.
    this.studio.addEventListener('change', () => this.adopt());
    this.studio.addEventListener('layers', () => this.adopt());
  }

  readJoke() {
    this.lines = this.input.value.split('\n').map((line) => line.trimEnd());
    while (this.lines.length && !this.lines.at(-1).trim()) this.lines.pop();
    // field-sizing does this where it exists; elsewhere count the lines.
    this.input.rows = Math.min(8, Math.max(2, this.input.value.split('\n').length));
    this.input.scrollTop = 0;
  }

  get joke() { return this.lines.some((line) => line.trim()) ? this.lines : null; }

  clearJoke() {
    this.input.value = '';
    setSetting('joke', '');
    this.readJoke();
    this.dress();
  }

  adopt() {
    if (this.studio.quiet) return; // captions are still being placed
    if (document.activeElement === this.input || !this.captions.slots().length) return;
    const lines = this.captions.lines();
    // A picture may have put the joke in capitals. What was typed still stands.
    if (sameWords(flat(lines), flat(this.lines))) return;
    // Each line is a box, so only the last one may hold a line break.
    const text = lines.map((line, i) => (i < lines.length - 1 ? line.replace(/\n+/g, ' ') : line)).join('\n');
    this.input.value = text;
    this.readJoke();
    this.dress();
  }

  /** Put the joke on every tile. Runs once per frame however fast you type. */
  dress() {
    if (this.dressFrame) return;
    this.dressFrame = requestAnimationFrame(() => {
      this.dressFrame = null;
      for (const tile of this.tiles) this.dressTile(tile);
    });
  }

  dressTile({ item, pic, ratio }) {
    const known = findLayout(item.name, item.source);
    const joke = this.joke;
    // Nothing typed yet: hovering shows how the format is normally used.
    const lines = joke || (known ? known.boxes.map((box) => box[4]) : item.example);
    pic.querySelectorAll('.say').forEach((node) => node.remove());
    if (!lines || item.project) return;
    pic.append(...compose(known || CLASSIC, lines, ratio).map((box) => el('span', {
      class: `say${box.ink.stroke ? '' : ' is-dark'}${joke ? '' : ' is-hint'}`,
      text: box.text,
      'aria-hidden': 'true',
      style: {
        left: `${box.x * 100}%`,
        top: `${box.y * 100}%`,
        width: `${box.w * 100}%`,
        height: `${box.h * 100}%`,
        fontSize: `${(box.size * 100).toFixed(2)}cqw`,
        color: box.ink.fill,
        ...(box.turn ? { '--turn': `${box.turn}deg` } : {}),
      },
    })));
  }

  /* ---------------- finding ---------------- */

  wireFinder() {
    $('#template-search').addEventListener('input', debounce(() => { this.limit = PAGE; this.render(); }, 160));
    $('#templates-more').addEventListener('click', () => { this.limit += PAGE; this.render(); });
    $$('#template-chips .chip').forEach((chip) => chip.addEventListener('click', () => this.show(chip.dataset.source)));
    $('#random-template').addEventListener('click', () => {
      const pick = randomTemplate();
      if (pick) this.use(pick);
      else toast('Templates have not loaded. Check your connection, or upload a picture.', 'bad');
    });
  }

  show(source) {
    this.source = source;
    this.limit = PAGE;
    $$('#template-chips .chip').forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.source === source)));
    return this.render();
  }

  wireImports() {
    const zone = $('#drop-zone');
    const input = $('#file-input');
    $('#browse-btn').addEventListener('click', () => input.click());
    $('#blank-btn').addEventListener('click', () => this.hooks.onBlank());
    input.addEventListener('change', () => {
      if (input.files[0]) this.hooks.onFile(input.files[0]);
      input.value = '';
    });
    // Files can be dropped anywhere; this only shows where they are headed.
    let leaving;
    document.addEventListener('dragover', (e) => {
      if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
      zone.classList.add('is-hot');
      clearTimeout(leaving);
      leaving = setTimeout(() => zone.classList.remove('is-hot'), 180);
    });
  }

  async load() {
    $('#template-grid').replaceChildren(el('p', { class: 'empty-note', text: 'Loading templates…' }));
    await loadTemplates();
    const problems = sourceNotes();
    const note = $('#template-note');
    note.textContent = problems.join(' ');
    note.classList.toggle('is-warn', problems.length > 0);
    await this.render();
    this.hooks.onLoaded();
  }

  async items() {
    const query = $('#template-search').value.trim();
    if (!SHELVES.includes(this.source)) return searchTemplates(query, this.source);
    const list = this.source === 'local'
      ? [...await getLibrary('personal'), ...await localTemplates()]
      : (await getLibrary(this.source)).map(upToDate);
    const needle = query.toLowerCase();
    return needle ? list.filter((t) => t.name.toLowerCase().includes(needle)) : list;
  }

  emptyMessage() {
    if ($('#template-search').value.trim()) return 'Nothing matched. Try a shorter word, or upload your own picture.';
    if (this.source === 'local') return 'Pictures you upload or paste show up here.';
    if (this.source === 'favorites') return 'Star a template to keep it here.';
    if (this.source === 'recent') return 'Templates you use show up here.';
    if (!allTemplates().length) return 'The template libraries are unreachable. Upload or paste your own picture and carry on.';
    return 'Nothing here yet.';
  }

  async render() {
    const renderId = this.renderId = (this.renderId || 0) + 1;
    const [items, favorites] = await Promise.all([this.items(), getLibrary('favorites')]);
    if (renderId !== this.renderId) return;

    const grid = $('#template-grid');
    $('#templates-more').hidden = items.length <= this.limit;
    if (!items.length) {
      this.tiles = [];
      grid.replaceChildren(el('p', { class: 'empty-note', text: this.emptyMessage() }));
      return;
    }

    const starred = new Set(favorites.map((entry) => entry.id));
    this.tiles = items.slice(0, this.limit).map((item) => this.tile(item, starred.has(item.id)));
    grid.replaceChildren(...this.tiles.map((tile) => tile.node));
  }

  tile(item, starred) {
    const tile = { item, ratio: item.width && item.height ? item.width / item.height : item.ratio || 1 };
    const img = el('img', { ...thumbnail(item), alt: '', loading: 'lazy', decoding: 'async' });
    tile.pic = el('span', { class: 'tile-pic' }, [img]);
    tile.node = el('div', { class: 'tile', role: 'listitem', style: { '--ar': tile.ratio.toFixed(4) } }, [
      el('button', { class: 'tile-open', type: 'button', 'aria-label': `Use ${item.name}`, title: item.name, onClick: () => this.use(item, tile.pic) }, [
        tile.pic,
        el('span', { class: 'tile-name', text: item.name }),
      ]),
      this.star(item, starred),
    ]);

    img.addEventListener('load', () => {
      const ratio = img.naturalWidth / img.naturalHeight;
      if (!ratio || Math.abs(ratio - tile.ratio) < 0.02) return;
      tile.ratio = ratio; // your own pictures come without a size
      tile.node.style.setProperty('--ar', ratio.toFixed(4));
      this.dressTile(tile);
    });
    img.addEventListener('error', () => {
      img.removeAttribute('srcset');
      if (img.src !== item.url) img.src = item.url;
    }, { once: true });

    this.dressTile(tile);
    return tile;
  }

  star(item, starred) {
    return el('button', {
      class: 'favorite-btn',
      type: 'button',
      'aria-label': `Star ${item.name}`,
      'aria-pressed': String(starred),
      onClick: async (e) => {
        const on = await toggleFavorite(item);
        e.target.closest('button').setAttribute('aria-pressed', String(on));
        if (this.source === 'favorites') this.render();
      },
    }, [icon('star')]);
  }

  /* ---------------- using one ---------------- */

  async use(item, pic) {
    const ok = item.project
      ? await this.hooks.onOpenProject({ ...item.project, fontFiles: item.fontFiles, id: undefined })
      : await this.hooks.onUseMedia({ src: item.url, name: item.name, source: item.source, template: true }, pic);
    if (ok) await putLibrary('recent', item, 30).catch(() => {});
    return ok;
  }

  sync(wide) {
    $('.panel[data-panel="templates"] h2').textContent = wide && this.studio.hasMedia ? 'Try your words on another picture' : 'Templates';
  }
}
