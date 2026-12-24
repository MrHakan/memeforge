// Rebuild data/memegen.json from a checkout of github.com/jacebrowning/memegen.
//
//   git clone --depth 1 https://github.com/jacebrowning/memegen ../memegen
//   npm run templates -- ../memegen
//
// The hosted service at api.memegen.link stamps its address on every picture it
// sends. The project itself is MIT licensed and keeps the originals, unmarked,
// next to a description of where each caption goes. We read both, and pin the
// pictures to the commit they came from so an address never changes meaning.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { imageSize } from 'image-size';
import { parse } from 'yaml';

const source = process.argv[2];
if (!source || !existsSync(join(source, 'templates'))) {
  console.error('Usage: npm run templates -- <path to a memegen checkout>');
  process.exit(1);
}

const NAMED = { black: '#000000', white: '#ffffff', khaki: '#f0e68c', palegoldenrod: '#eee8aa', maroon: '#800000' };
// Templates whose sample captions we would not put in front of people. The
// pictures and their boxes stay; the words are left to whoever uses them.
const NO_EXAMPLE = new Set(['ams', 'apcr', 'because', 'blb', 'glasses', 'jd', 'sk', 'wkh']);

const round = (n) => Number(n.toFixed(4));

function box(text, hint) {
  const color = NAMED[text.color] || text.color;
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`Unknown color ${text.color}`);
  const options = {
    ...(color === '#000000' ? { dark: true } : color === '#ffffff' ? {} : { color: color.toLowerCase() }),
    ...(text.style === 'upper' ? { caps: true } : {}),
    ...(text.style === 'mock' ? { mock: true } : {}),
    ...(Math.abs(text.angle) > 0.5 ? { turn: -text.angle } : {}), // theirs turns the other way
  };
  const { anchor_x: x, anchor_y: y, scale_x: w, scale_y: h } = text;
  return [round(x + w / 2), round(y + h / 2), w, h, hint || '', ...(Object.keys(options).length ? [options] : [])];
}

const templates = [];
for (const id of readdirSync(join(source, 'templates')).sort()) {
  const folder = join(source, 'templates', id);
  const file = ['default.jpg', 'default.png', 'default.gif'].find((name) => existsSync(join(folder, name)));
  if (id.startsWith('_') || !file || !existsSync(join(folder, 'config.yml'))) continue;
  const config = parse(readFileSync(join(folder, 'config.yml'), 'utf8'));
  if (!config.name || !config.text?.length) continue;
  const { width, height } = imageSize(readFileSync(join(folder, file)));
  templates.push({
    id,
    name: config.name,
    file,
    width,
    height,
    keywords: (config.keywords || []).filter(Boolean).map(String),
    boxes: config.text.map((text, i) => box(text, NO_EXAMPLE.has(id) ? '' : config.example?.[i])),
  });
}

const commit = execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const data = {
  from: 'https://github.com/jacebrowning/memegen',
  license: 'MIT, Copyright 2020 Jace Browning. See vendor/LICENSE-memegen.txt',
  commit,
  templates,
};
// One template per line keeps updates readable in a diff.
const lines = templates.map((t) => `  ${JSON.stringify(t)}`).join(',\n');
writeFileSync('data/memegen.json', `${JSON.stringify({ ...data, templates: [] }, null, 1).replace(/\[\]\n}$/, `[\n${lines}\n]\n}`)}\n`);
console.log(`${templates.length} templates at ${commit.slice(0, 7)}`);
