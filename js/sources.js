// Where the pictures come from.
//
// Templates are merged from Imgflip and Memegen; trending posts come from the
// Reddit meme feed. Each source is fetched on its own, so one that is down never
// empties the library.

import Fuse from '../vendor/fuse.min.mjs';
import { fetchJson } from './util.js';
import { registerLayout } from './captions.js';
import { cacheGet, cacheSet, getRecents } from './store.js';

const IMGFLIP_KEY = 'imgflip.v1';
const TEMPLATE_TTL = 6 * 3600 * 1000;
const TRENDING_TTL = 15 * 60 * 1000;

let templates = [];
let known = new Map();
let fuse = null;
let notes = [];

export const sourceNotes = () => notes;

async function imgflip() {
  const data = await fetchJson('https://api.imgflip.com/get_memes');
  if (!data?.success) throw new Error('Imgflip said no');
  return data.data.memes.map((m) => ({
    id: `imgflip:${m.id}`,
    name: m.name,
    url: m.url,
    width: m.width,
    height: m.height,
    source: 'imgflip',
    keywords: m.name,
  }));
}

/** Memegen's service marks its pictures; its source has the originals. The list
 *  is built from there by tools/update-memegen.mjs, caption boxes included. */
async function memegen() {
  const { commit, templates: list } = await fetchJson(new URL('../data/memegen.json', import.meta.url));
  const base = `https://cdn.jsdelivr.net/gh/jacebrowning/memegen@${commit}/templates`;
  const items = list.map((t) => ({
    id: `memegen:${t.id}`,
    name: t.name,
    url: `${base}/${t.id}/${t.file}`,
    width: t.width,
    height: t.height,
    boxes: t.boxes,
    source: 'memegen',
    aliases: t.keywords,
    keywords: [t.name, ...t.keywords].join(' '),
  }));
  for (const item of items) registerLayout(item, item.boxes);
  known = new Map(items.map((item) => [item.id, item]));
  // The list is ours, so it always loads. Make sure the pictures would too.
  await fetch(items[0].url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
  return items;
}

async function imgflipCached(force) {
  const cached = force ? null : await cacheGet(IMGFLIP_KEY, TEMPLATE_TTL);
  if (cached?.length) return cached;
  const list = await imgflip();
  await cacheSet(IMGFLIP_KEY, list);
  return list;
}

/** Load the template library. Resolves even when every network call fails. */
export async function loadTemplates({ force = false } = {}) {
  const [flip, gen] = await Promise.allSettled([imgflipCached(force), memegen()]);
  notes = [];
  if (flip.status === 'rejected') notes.push('Imgflip is not answering right now.');
  if (gen.status === 'rejected') notes.push('Memegen is not answering right now.');
  templates = merge(flip.value || [], gen.value || []);
  index();
  return templates;
}

/** Imgflip's list is in order of popularity, so it leads. Memegen adds the
 *  rest, and knows how the ones they share are used. */
function merge(flip, gen) {
  const byName = new Map(flip.map((t) => [plain(t.name), { ...t }]));
  const extra = [];
  for (const item of gen) {
    const twin = [item.name, ...item.aliases].map((name) => byName.get(plain(name))).find(Boolean);
    if (!twin) { extra.push(item); continue; }
    twin.example ||= item.boxes.map((box) => box[4]);
    // The same picture, so its caption boxes fit as well.
    if (Math.abs(twin.width / twin.height - item.width / item.height) < 0.02) registerLayout(twin, item.boxes, { fallback: true });
  }
  return [...byName.values(), ...extra];
}

const plain = (name) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The current version of a template someone starred or used before. */
export const upToDate = (item) => known.get(item.id) || item;

function index() {
  fuse = new Fuse(templates, {
    keys: [{ name: 'name', weight: 3 }, { name: 'keywords', weight: 1 }],
    threshold: 0.38,
    ignoreLocation: true,
  });
}

export function searchTemplates(query, source = 'all') {
  let list = templates;
  if (source !== 'all' && source !== 'local') list = list.filter((t) => t.source === source);
  if (!query?.trim()) return list;
  const aliases = { 'iki düğme': 'two buttons', 'dikkati dağılan': 'distracted boyfriend', 'erkek arkadaş': 'distracted boyfriend', 'drake': 'drake', 'kedi': 'cat', 'köpek': 'dog' };
  query = aliases[query.trim().toLocaleLowerCase('tr')] || query;
  const hits = fuse ? fuse.search(query.trim()).map((h) => h.item) : [];
  return source === 'all' ? hits : hits.filter((t) => t.source === source);
}

export const allTemplates = () => templates;
export const randomTemplate = () => templates[Math.floor(Math.random() * templates.length)] || null;

export async function localTemplates() {
  const recents = await getRecents();
  return recents.map((r) => ({
    id: `local:${r.url}`,
    name: r.name,
    url: r.url,
    source: 'local',
    keywords: r.name,
  }));
}

/* ---- trending ---- */

export async function loadTrending(sub = 'memes', { force = false } = {}) {
  const key = `trending:${sub}`;
  if (!force) {
    const cached = await cacheGet(key, TRENDING_TTL);
    if (cached?.length) return cached;
  }

  const data = await fetchJson(`https://meme-api.com/gimme/${encodeURIComponent(sub)}/40`);
  const posts = (data?.memes || [])
    .filter((m) => m.url && !m.nsfw && !m.spoiler)
    .map((m) => ({
      id: m.postLink,
      name: m.title,
      url: m.url,
      preview: m.preview?.at(-2) || m.preview?.at(-1) || m.url,
      author: m.author,
      ups: m.ups,
      sub: m.subreddit,
      link: m.postLink,
      source: 'reddit',
    }));

  if (!posts.length) throw new Error('The feed came back empty.');
  await cacheSet(key, posts);
  return posts;
}
