import { $, $$, el, toast } from './util.js';
import { GIF_PROVIDERS, gifKey, saveGifKeys, findGifs } from './gif-sources.js';

export class GifLibrary {
  constructor(hooks) {
    this.hooks = hooks; this.provider = 'giphy'; this.query = ''; this.next = null; this.serial = 0;
    for (const provider of ['giphy', 'klipy']) $(`#gif-key-${provider}`).value = gifKey(provider);
    $$('#gif-providers button').forEach(btn => btn.onclick = () => {
      this.provider = btn.dataset.provider; this.query = $('#gif-search').value; this.load();
    });
    $('#gif-search-form').onsubmit = e => { e.preventDefault(); this.query = $('#gif-search').value; this.load(); };
    $('#gifs-popular').onclick = () => { this.query = ''; $('#gif-search').value = ''; this.load(); };
    $('#gifs-refresh').onclick = () => this.load();
    $('#gifs-more').onclick = () => this.load(true);
    $('#gif-key-form').onsubmit = e => {
      e.preventDefault();
      saveGifKeys(Object.fromEntries(['giphy', 'klipy'].map(p => [p, $(`#gif-key-${p}`).value.trim()])));
      $('#gif-settings').open = false; toast('GIF provider keys saved on this device.', 'good'); this.load();
    };
    $('#gif-link-form').onsubmit = async e => {
      e.preventDefault(); const src = $('#gif-link').value.trim();
      if (!/^https:\/\//i.test(src) || (new URL(src).hostname === 'tenor.com' || new URL(src).hostname.endsWith('.tenor.com') && !new URL(src).hostname.startsWith('media.'))) {
        toast('Use a direct HTTPS GIF file link, not a Tenor page link.', 'bad'); return;
      }
      await this.import({ url: src, name: 'Tenor GIF', source: 'tenor', kind: 'gif' });
    };
  }

  show() { if (!this.loaded) this.load(); }

  async import(item) {
    if (this.importing) return;
    this.importing = true; $('#gif-grid').classList.add('is-loading');
    try {
      if (!item.url) throw new Error('This result has no downloadable GIF. Choose another result.');
      await this.hooks.onUseMedia?.({ src: item.url, name: item.name, source: item.source, kind: 'gif' });
    } catch (e) { toast(e.message || 'The GIF could not be imported.', 'bad'); }
    finally { this.importing = false; $('#gif-grid').classList.remove('is-loading'); }
  }

  async load(more = false) {
    if (more && this.next == null) return;
    this.loaded = true; this.controller?.abort();
    const controller = this.controller = new AbortController(), serial = ++this.serial;
    const provider = this.provider, info = GIF_PROVIDERS[provider], query = this.query;
    const grid = $('#gif-grid'), note = $('#gif-note'), moreBtn = $('#gifs-more');
    $$('#gif-providers button').forEach(b => { const on = b.dataset.provider === provider; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); });
    $('#gif-search').placeholder = `Search ${info.name}`;
    $('#gif-external').href = query.trim() ? info.search(query) : info.home;
    $('#gif-external').textContent = query.trim() ? `Search ${info.name} on its website ↗` : `Popular GIFs on ${info.name} ↗`;
    $('#gif-tenor-help').hidden = $('#gif-link-form').hidden = !info.retired;
    $('#gif-attribution').textContent = info.retired ? '' : `Powered by ${info.name}`;
    if (!more) { grid.replaceChildren(); this.next = null; }
    moreBtn.hidden = true; moreBtn.disabled = true; grid.setAttribute('aria-busy', 'false'); note.classList.remove('is-warn');
    if (info.retired) { note.textContent = 'Tenor is available through its website and direct GIF links.'; return; }
    if (!gifKey(provider)) { note.textContent = `Add a ${info.name} API key in Provider settings to see search results and popular GIFs.`; $('#gif-settings').open = true; return; }
    note.textContent = query.trim() ? `Searching ${info.name}…` : `Loading popular GIFs from ${info.name}…`;
    grid.setAttribute('aria-busy', 'true');
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const result = await findGifs(provider, { query, cursor: more ? this.next : 0, signal: controller.signal });
      if (serial !== this.serial) return;
      for (const item of result.items) {
        const card = el('button', { class: 'gif-card', type: 'button', title: `Edit ${item.name}`, 'aria-label': `Edit ${item.name}`, disabled: !item.url }, [el('img', { src: item.preview || item.url, alt: item.name, loading: 'lazy', referrerpolicy: 'no-referrer' }), el('span', { text: item.name })]);
        card.onclick = () => this.import(item); grid.append(card);
      }
      this.next = result.next; moreBtn.hidden = result.next == null;
      note.textContent = !grid.children.length ? 'No GIFs found. Try another search.' : query.trim() ? `${info.name} results for “${query}”` : `Popular on ${info.name}`;
    } catch (e) {
      if (serial !== this.serial) return;
      note.textContent = e.name === 'AbortError' ? `${info.name} timed out. Try again.` : e instanceof TypeError ? `${info.name} could not be reached. Check your connection and try again.` : e.message;
      note.classList.add('is-warn'); moreBtn.hidden = !more || this.next == null;
    } finally {
      clearTimeout(timer);
      if (serial === this.serial) { grid.setAttribute('aria-busy', 'false'); moreBtn.disabled = false; }
    }
  }
}
