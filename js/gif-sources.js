// Provider responses stay in memory; each provider keeps its own ordered grid.
import { uid } from './util.js';
import { getSetting, setSetting } from './store.js';
import { GIF_KEYS } from './gif-config.js';

export const GIF_PROVIDERS = {
  giphy: { name: 'GIPHY', home: 'https://giphy.com/', signup: 'https://developers.giphy.com/dashboard/', search: q => `https://giphy.com/search/${encodeURIComponent(q)}` },
  klipy: { name: 'KLIPY', home: 'https://klipy.com/', signup: 'https://partner.klipy.com/', search: q => `https://klipy.com/search/${encodeURIComponent(q)}` },
  tenor: { name: 'Tenor', home: 'https://tenor.com/', search: q => `https://tenor.com/search/${encodeURIComponent(q)}-gifs`, retired: true },
};
export const gifKey = provider => getSetting('gifKeys')?.[provider] || GIF_KEYS[provider] || '';
export const saveGifKeys = keys => setSetting('gifKeys', keys);
const https = value => { try { return new URL(value).protocol === 'https:' ? value : ''; } catch { return ''; } };

export async function findGifs(provider, { query = '', cursor = 0, signal } = {}) {
  const info = GIF_PROVIDERS[provider], key = gifKey(provider);
  if (!info || info.retired) throw new Error('Tenor retired its public API on June 30, 2026. Browse Tenor and import a direct GIF link instead.');
  if (!key) throw new Error(`Add your ${info.name} API key in Provider settings to load GIFs.`);
  const search = query.trim().length > 0;
  let url;
  if (provider === 'giphy') {
    url = new URL(`https://api.giphy.com/v1/gifs/${search ? 'search' : 'trending'}`);
    url.search = new URLSearchParams({ api_key: key, limit: '24', offset: String(cursor), rating: 'pg-13', ...(search ? { q: query, lang: (navigator.language || 'en').slice(0, 2) } : {}) });
  } else {
    let customer = getSetting('gifCustomer');
    if (!customer) { customer = uid(); setSetting('gifCustomer', customer); }
    url = new URL(`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${search ? 'search' : 'trending'}`);
    url.search = new URLSearchParams({ page: String(cursor || 1), per_page: '24', customer_id: customer, locale: navigator.language || 'en-US', ...(search ? { q: query } : {}) });
  }
  const response = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!response.ok) {
    if ([401, 403].includes(response.status)) throw new Error(`${info.name} rejected the API key. Check Provider settings and your provider account.`);
    if (response.status === 429) throw new Error(`${info.name} request limit reached. Wait a little and try again.`);
    throw new Error(`${info.name} is unavailable (${response.status}). Try again.`);
  }
  const body = await response.json();
  let raw, next;
  if (provider === 'giphy') {
    if (!Array.isArray(body.data) || (body.meta?.status && body.meta.status !== 200)) throw new Error('GIPHY returned an invalid response.');
    raw = body.data;
    const offset = Number(body.pagination?.offset ?? cursor), count = Number(body.pagination?.count ?? raw.length);
    next = count > 0 && offset + count < Number(body.pagination?.total_count ?? offset + count) && offset + count <= (search ? 4999 : 499) ? offset + count : null;
  } else {
    if (body.result === false || !Array.isArray(body.data?.data)) throw new Error('KLIPY returned an invalid response.');
    raw = body.data.data; next = body.data.has_next && raw.length ? Number(body.data.current_page || cursor || 1) + 1 : null;
  }
  const items = raw.map(item => {
    const image = provider === 'giphy' ? item.images?.original : item.file?.hd?.gif || item.file?.md?.gif || item.file?.sm?.gif;
    const preview = provider === 'giphy' ? item.images?.fixed_width?.url || image?.url : item.file?.sm?.gif?.url || image?.url;
    return { id: `${provider}:${item.id || item.slug}`, name: item.title || `${info.name} GIF`, url: https(image?.url), preview: https(preview), width: image?.width, height: image?.height, source: provider, kind: 'gif' };
  });
  return { items, next };
}
