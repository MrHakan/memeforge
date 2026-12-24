// The joke wall, caption placement, the room's colour, and the shell around it.
//
//   npm run dev &
//   node tests/wall.mjs

import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const shots = join(here, 'shots');
mkdirSync(shots, { recursive: true });
const BASE = process.env.BASE_URL || 'http://127.0.0.1:8099';
const pic = (name) => `${BASE}/tests/fixtures/${name}`;

let checks = 0;
const check = (name, ok) => { assert.ok(ok, name); console.log(`PASS  ${name}`); checks += 1; };

const TEMPLATES = [
  ['Drake Hotline Bling', 'sample2.png', 400, 400], ['Distracted Boyfriend', 'sample.png', 640, 480], ['Expanding Brain', 'sample2.png', 400, 400], ['Some Other Picture', 'sample.png', 640, 480],
].map(([name, file, width, height], i) => ({ id: String(i), name, url: pic(file), width, height, box_count: 2 }));

const MEMEGEN = [
  // Shares a name with Imgflip's, but not its shape: lends its examples only.
  { id: 'other', name: 'Some Other Picture', file: 'default.jpg', width: 300, height: 900, keywords: [], boxes: [[0.5, 0.1, 1, 0.2, 'how it is'], [0.5, 0.9, 1, 0.2, 'usually used']] },
  { id: 'sign', name: 'Tilted Sign', file: 'default.jpg', width: 640, height: 480, keywords: ['banner'], boxes: [[0.3, 0.4, 0.4, 0.2, 'on the sign', { dark: true, turn: 12 }], [0.7, 0.8, 0.5, 0.2, 'Shouted', { caps: true, color: '#f0e68c' }]] },
  { id: 'mock', name: 'Mocker', file: 'default.jpg', width: 500, height: 500, keywords: [], boxes: [[0.5, 0.9, 1, 0.2, 'mocked', { mock: true }]] },
  { id: 'alias', name: 'Hotline', file: 'default.jpg', width: 400, height: 400, keywords: ['Drake Hotline Bling'], boxes: [[0.5, 0.5, 1, 1, 'dropped']] },
];

async function open(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce', ...options });
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.stack));
  await page.route('**/*', (route) => {
    const url = route.request().url();
    if (url.includes('api.imgflip.com')) return route.fulfill({ json: { success: true, data: { memes: TEMPLATES } } });
    if (url.endsWith('/data/memegen.json')) return route.fulfill({ json: { commit: 'abc', templates: MEMEGEN } });
    if (/cdn\.jsdelivr\.net|wsrv\.nl/.test(url)) return route.fulfill({ path: join(here, 'fixtures/sample.png'), headers: { 'access-control-allow-origin': '*' } });
    return url.startsWith(BASE) || /^(data|blob):/.test(url) ? route.continue() : route.abort();
  });
  await page.goto(BASE);
  await page.evaluate(() => appReady);
  await page.waitForSelector('.tile');
  return page;
}

const view = (page) => page.evaluate(() => document.body.dataset.view);
const tile = (page, name) => page.locator('.tile', { hasText: name });
/** The picture is on the canvas and its words have been placed. */
const settled = (page, name) => page.waitForFunction((n) => studio.media?.name.startsWith(n) && document.body.dataset.view === 'edit', name);
const texts = (page) => page.evaluate(() => captions.slots().map((o) => o.text));

const browser = await chromium.launch();

/* ---- writing the joke first ---- */
async function wall() {
  const page = await open(browser);
  check('an empty bench opens on the wall', await view(page) === 'wall' && !await page.locator('.stage-col').isVisible());

  await tile(page, 'Drake').hover();
  check('hovering shows how a known format is used', await tile(page, 'Drake').locator('.say.is-hint').allTextContents().then((t) => t.join() === 'Not this,This'));
  check('Memegen examples fill in for templates without a layout', await tile(page, 'Some Other').locator('.say').allTextContents().then((t) => t.join() === 'HOW IT IS,USUALLY USED'));
  check('a template both sources know appears once', await page.locator('.tile').count() === 6);

  await page.fill('#joke-input', 'first bit\nsecond bit');
  await page.waitForFunction(() => document.querySelectorAll('.tile .say:not(.is-hint)').length === 11);
  check('every tile tries the joke on', true);
  check('unknown pictures get capitals at the top and bottom', await tile(page, 'Some Other').locator('.say').allTextContents().then((t) => t.join() === 'FIRST BIT,SECOND BIT'));

  // The preview is a promise: compare where the tile and the canvas put the words.
  const promised = await tile(page, 'Drake').locator('.say').first().evaluate((node) => {
    const pic = node.parentElement.getBoundingClientRect();
    const box = node.getBoundingClientRect();
    return { x: (box.x + box.width / 2 - pic.x) / pic.width, y: (box.y + box.height / 2 - pic.y) / pic.height, size: parseFloat(getComputedStyle(node).fontSize) / pic.width };
  });
  await tile(page, 'Drake').locator('.tile-open').click();
  await page.waitForFunction(() => studio.hasMedia);
  check('choosing a tile opens the editor', await view(page) === 'edit');
  const placed = await page.evaluate(() => {
    const [o] = captions.slots();
    return { x: o.left / studio.canvas.width, y: o.top / studio.canvas.height, size: o.fontSize / studio.canvas.width };
  });
  check('the canvas puts words where the tile showed them', ['x', 'y', 'size'].every((k) => Math.abs(placed[k] - promised[k]) < 0.006));

  /* switching pictures */
  await page.evaluate(() => { studio.canvas.setActiveObject(captions.slots()[1]); studio.update({ text: 'edited here' }); });
  await page.locator('#wall-toggle').click();
  check('the wall can be reopened over a meme', await view(page) === 'wall' && await page.locator('#back-btn').isVisible());
  await page.waitForFunction(() => document.querySelector('#joke-input').value === 'first bit\nedited here');
  check('words edited on the canvas return to the wall', true);
  await page.locator('#back-btn').click();
  check('and closed again without choosing', await view(page) === 'edit' && await page.evaluate(() => studio.media.name.startsWith('Drake')));
  await page.locator('#home-btn').click();
  await tile(page, 'Distracted').locator('.tile-open').click();
  await settled(page, 'Distracted');
  check('words follow into the new picture’s own boxes', await page.evaluate(() => {
    const [a, b] = captions.slots();
    return a.text === 'first bit' && b.text === 'edited here' && Math.abs(a.left / studio.canvas.width - 0.3) < 0.01 && a.fill === '#ffffff';
  }));

  await page.locator('#home-btn').click();
  await page.fill('#joke-input', 'first bit\nedited here\nand a third');
  await page.waitForFunction(() => captions.slots().length === 3);
  check('a new line takes the next free box', await texts(page).then((t) => t[2] === 'and a third'));
  await page.fill('#joke-input', 'a\nb\nc\nd\ne');
  await page.waitForFunction(() => captions.slots()[2].text === 'c\nd\ne');
  check('lines beyond the last box share it', true);

  await page.evaluate(() => { studio.canvas.setActiveObject(captions.slots()[0]); studio.update({ fill: '#ff0000', fontFamily: 'Archivo' }); });
  await page.fill('#joke-input', 'a\nb');
  await page.waitForFunction(() => captions.slots().length === 2);
  check('removing a line removes its layer', await page.evaluate(() => studio.canvas.getObjects().length === 2));
  await page.fill('#joke-input', '');
  await page.fill('#joke-input', 'a\nb\nc');
  await page.waitForFunction(() => captions.slots().length === 3);
  check('rewriting the joke keeps the styling', await page.evaluate(() => captions.slots()[0].fill === '#ff0000' && captions.slots()[0].fontFamily === 'Archivo'));
  await page.fill('#joke-input', '');
  await page.locator('#back-btn').click();
  check('an erased joke leaves no empty layers', await page.evaluate(() => studio.canvas.getObjects().length === 0));
  await page.locator('#home-btn').click();

  /* templates that bring their own boxes */
  await page.fill('#joke-input', 'plain words\nloud words');
  await page.waitForFunction(() => [...document.querySelectorAll('.tile')].some((t) => t.textContent.includes('LOUD WORDS')));
  await tile(page, 'Tilted Sign').locator('.tile-open').click();
  await settled(page, 'Tilted Sign');
  check('supplied boxes bring their tilt, ink and capitals', await page.evaluate(() => {
    const [a, b] = captions.slots();
    return a.angle === 12 && a.fill === '#111111' && !a.stroke && a.text === 'plain words' && b.fill === '#f0e68c' && b.stroke === '#000000' && b.text === 'LOUD WORDS';
  }));
  await page.locator('#home-btn').click();
  await tile(page, 'Drake').locator('.tile-open').click();
  await settled(page, 'Drake');
  check('a color chosen by hand would stay, ours does not', await page.evaluate(() => captions.slots().every((o) => o.mfAuto.fill === '#111111')));
  check('capitals and color belong to the picture, not the joke', await page.evaluate(() => captions.slots()[1].text === 'loud words' && captions.slots()[1].fill === '#111111'));
  await page.locator('#home-btn').click();
  await tile(page, 'Mocker').locator('.tile-open').click();
  await settled(page, 'Mocker');
  check('SpongeBob gets his voice', await texts(page).then((t) => t[0].startsWith('pLaIn')));

  /* no marks on the pictures */
  await page.evaluate(async () => {
    const { toggleFavorite } = await import('./js/store.js');
    await toggleFavorite({ id: 'memegen:sign', name: 'Tilted Sign', url: 'https://api.memegen.link/images/sign.jpg', source: 'memegen' });
  });
  await page.locator('#home-btn').click();
  await page.locator('[data-source="favorites"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 1);
  check('templates starred with the old marked picture switch to the clean one', await page.evaluate(() => wallView.tiles[0].item.url.startsWith('https://cdn.jsdelivr.net/')));
  check('no uncaught exceptions on the wall', page.errors.length === 0);
  await page.screenshot({ path: join(shots, '20-wall.png') });
  await page.context().close();
}

/* ---- captions that fit ---- */
async function fitting() {
  const page = await open(browser);
  await page.evaluate(() => loadMedia({ src: document.querySelector('.tile img').src, name: 'Expanding Brain', source: 'imgflip', template: true }));
  check('a known template arrives with one box per panel', await page.evaluate(() => captions.slots().length === 4));
  const size = () => page.evaluate(() => captions.slots()[0].fontSize);
  const before = await size();
  await page.evaluate(() => { studio.canvas.setActiveObject(captions.slots()[0]); studio.emit('selection'); });
  await page.fill('#inspector-body textarea', 'a much longer thought that would never fit in this box at the size it started with, not even close');
  check('text shrinks to stay in its box', await size() < before * 0.6);
  check('the shrunken text really fits', await page.evaluate(() => { const o = captions.slots()[0]; return o.height <= studio.canvas.height * 0.25; }));
  await page.locator('#inspector-body .field', { hasText: 'Size' }).locator('input').fill('30');
  await page.fill('#inspector-body textarea', 'short');
  check('a size chosen by hand is left alone', await size() === 30);
  await page.locator('#inspector-body [aria-label="Fit to box"]').click();
  check('Fit to box hands it back', await size() > 30);

  await page.locator('.rail-btn[data-panel="text"]').click();
  await page.locator('[data-layout="classic"]').click();
  check('changing placement keeps the words', await texts(page).then((t) => t.length === 2 && t[0] === 'SHORT'));

  // The list that ships, not the stub above.
  const shipped = JSON.parse(readFileSync(join(here, '../data/memegen.json'), 'utf8'));
  check('every shipped template is complete', shipped.templates.length > 200 && /^[0-9a-f]{40}$/.test(shipped.commit) && shipped.templates.every((t) => t.name && t.width > 0 && t.height > 0 && t.boxes.length
    && t.boxes.every(([x, y, w, h]) => [x, y].every((n) => n > -0.1 && n < 1.1) && [w, h].every((n) => n > 0 && n <= 1.2))));

  check('capitals follow the language of the words', await page.evaluate(async () => {
    const { upper } = await import('./js/util.js');
    return upper('işte bu') === 'İŞTE BU' && upper('this is it') === 'THIS IS IT';
  }));
  check('the bundled Impact has Turkish letters', await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    const measure = (font) => { ctx.font = font; return ctx.measureText('ĞŞİ').width; };
    return measure('40px Impact, monospace') !== measure('40px monospace') && measure('40px Impact, monospace') === measure('40px Impact, serif');
  }));

  await page.evaluate(() => { workbench.collageDialog(); });
  await page.fill('#collage-gap', '200');
  await page.fill('#collage-width', '100');
  await page.locator('#editor-apply').click();
  check('problems are reported above an open dialog', await page.locator('.toast', { hasText: 'no room' }).evaluate((node) => {
    const { x, y, width, height } = node.getBoundingClientRect();
    return document.querySelector('#editor-dialog').open && document.querySelector('#toasts').matches(':popover-open') && x >= 0 && y >= 0 && x + width <= innerWidth && y + height <= innerHeight;
  }));
  await page.locator('#editor-cancel').click();

  const steps = await page.evaluate(() => studio.past.length);
  await page.evaluate(() => {
    const o = captions.slots()[0];
    for (const text of ['T', 'TY', 'TYP', 'TYPE', 'TYPED']) { o.set('text', text); studio.canvas.fire('text:changed', { target: o }); }
  });
  check('typing on the canvas is one step to undo', await page.evaluate((n) => studio.past.length === n + 1, steps));
  await page.evaluate(() => { const o = captions.slots()[1]; studio.canvas.setActiveObject(o); o.enterEditing(); o.set('text', 'OTHER'); studio.canvas.fire('text:changed', { target: o }); o.exitEditing(); });
  check('typing in another layer is its own step', await page.evaluate((n) => studio.past.length === n + 2, steps));
  const reopened = await page.evaluate(async () => {
    const o = captions.slots()[1];
    studio.canvas.setActiveObject(o);
    o.enterEditing();
    o.set('text', 'MID WORD');
    studio.canvas.fire('text:changed', { target: o });
    const project = studio.toProject('mid edit');
    o.exitEditing();
    await studio.fromProject(project);
    const back = captions.slots()[1];
    return back.text === 'MID WORD' && back.selectable && !back.lockMovementX && !back.lockMovementY;
  });
  check('text saved while being typed can still be moved', reopened);
  await page.context().close();
}

/* ---- the room ---- */
async function room() {
  const page = await open(browser);
  const hue = () => page.evaluate(() => ((parseFloat(document.documentElement.style.getPropertyValue('--room-h')) % 360) + 360) % 360);
  const amount = () => page.evaluate(() => parseFloat(document.documentElement.style.getPropertyValue('--room-c')));
  const load = (color) => page.evaluate(async (fill) => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 200;
    const ctx = c.getContext('2d'); ctx.fillStyle = fill; ctx.fillRect(0, 0, 320, 200);
    await loadMedia({ src: c.toDataURL(), name: 'plain', source: 'upload' });
  }, color);
  await load('#d02020');
  check('a red picture makes a red room', Math.abs(await hue() - 27) < 8);
  await load('#20a040');
  check('a green one makes it green', Math.abs(await hue() - 147) < 10);
  await load('#808080');
  check('a grey one calms it down', await amount() < 0.2);

  // Lightness is fixed, so text must stay readable at every hue in both themes.
  const worst = await page.evaluate(async () => {
    const root = document.documentElement;
    root.style.transition = 'none';
    const probe = document.body.appendChild(document.createElement('i'));
    const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const luminance = (name) => {
      probe.style.color = `var(${name})`;
      ctx.fillStyle = getComputedStyle(probe).color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    let low = { ratio: 99 };
    for (const theme of ['dark', 'light']) for (let h = 0; h < 360; h += 15) for (const c of [0.12, 1]) {
      root.dataset.theme = theme;
      root.style.setProperty('--room-h', h);
      root.style.setProperty('--room-c', c);
      for (const [text, back] of [['--ink', '--s0'], ['--ink', '--s3'], ['--ink-2', '--s1'], ['--ink-2', '--s2'], ['--ink-3', '--s1'], ['--ink-3', '--s2'], ['--s0', '--ink'], ['--ink', '--burst-a']]) {
        const [a, b] = [luminance(text), luminance(back)].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        if (ratio < low.ratio) low = { ratio: +ratio.toFixed(2), text, back, theme, h, c };
      }
    }
    return low;
  });
  console.log('      lowest contrast', JSON.stringify(worst));
  check('text keeps 4.5:1 contrast in every colour of room', worst.ratio >= 4.5);
  await page.context().close();
}

/* ---- the shell ---- */
async function shell() {
  const page = await open(browser);
  await page.locator('.rail-btn[data-panel="stickers"]').click();
  check('tools without a picture offer a way to get one', await page.locator('#empty-blank').isVisible());
  await page.locator('#empty-blank').click();
  await page.waitForFunction(() => studio.hasMedia);
  check('a blank picture can be started', await page.evaluate(() => studio.canvas.width === 1000 && studio.media.source === 'blank'));

  await page.keyboard.press('t');
  await page.keyboard.type('typed straight in');
  await page.keyboard.press('Escape');
  check('T adds text ready to be typed over', await page.evaluate(() => studio.canvas.getObjects()[0].text === 'TYPED STRAIGHT IN'));

  await page.locator('.rail-btn[data-panel="adjust"]').click();
  await page.locator('#adjust-sliders input').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => studio.adjust.brightness === 101);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => studio.adjust.brightness === 100);
  check('undo works while a slider has focus', true);

  await page.keyboard.press('Control+k');
  await page.keyboard.type('censor bar');
  await page.keyboard.press('Enter');
  check('the palette runs a tool by name', await page.evaluate(() => !document.querySelector('#palette').open && studio.selected().mfName === 'bar'));
  await page.keyboard.press('Control+k');
  await page.keyboard.type('reverse');
  check('the palette says what a tool is missing', await page.locator('#palette-list li').first().textContent().then((t) => t.includes('needs a GIF')));
  await page.keyboard.press('Escape');
  check('Escape closes the palette even with text in it', await page.evaluate(() => !document.querySelector('#palette').open));

  await page.locator('#copy-btn').click();
  await page.waitForFunction(async () => (await navigator.clipboard.read())[0]?.types.includes('image/png'));
  check('Copy puts a PNG on the clipboard', true);

  const layers = await page.evaluate(() => studio.canvas.getObjects().length);
  await page.locator('#project-menu-btn').click();
  await page.locator('#project-new').click();
  check('New meme returns to the wall', await view(page) === 'wall' && !await page.evaluate(() => studio.hasMedia));
  await page.locator('.toast button', { hasText: 'Undo' }).click();
  await page.waitForFunction((n) => studio.canvas.getObjects().length === n, layers);
  check('New meme can be undone', await view(page) === 'edit');

  await page.locator('#save-btn').click();
  await page.locator('.rail-btn[data-panel="gallery"]').click();
  await page.locator('.gallery-card .icon-btn').click();
  await page.waitForFunction(() => !document.querySelector('.gallery-card'));
  await page.locator('.toast', { hasText: 'Deleted' }).locator('button').click();
  await page.waitForSelector('.gallery-card');
  check('a deleted meme can be brought back', true);

  await page.evaluate(() => { studio.addSticker('🔥'); studio.addShape('rect'); studio.canvas.setActiveObject(studio.canvas.getObjects().at(-1)); studio.emit('selection'); });
  await page.waitForFunction(() => document.querySelectorAll('#layer-list .layer').length === 4);
  check('layers are listed beside the canvas by plain names', await page.locator('.layer-open').allTextContents().then((t) => t.join() === 'Box,🔥,Censor bar,TYPED STRAIGHT IN'));

  await page.setInputFiles('#file-input', join(here, 'fixtures/sample.gif'));
  await page.waitForFunction(() => studio.isAnimated);
  await page.waitForTimeout(150);
  check('opening the timeline never covers the canvas', await page.evaluate(() => {
    const canvas = document.querySelector('.canvas-hold').getBoundingClientRect();
    return canvas.bottom <= document.querySelector('#timeline').getBoundingClientRect().top && canvas.top >= document.querySelector('.topbar').getBoundingClientRect().bottom;
  }));
  check('handles stay the same size at any zoom', await page.evaluate(() => {
    studio.canvas.setActiveObject(studio.canvas.getObjects()[0]);
    const size = () => studio.selected().cornerSize * studio.displayScale;
    studio.zoom(0.5); const small = size();
    studio.zoom(3); return Math.abs(size() - small) < 0.01;
  }));
  const duration = await page.evaluate(() => { studio.editFrames('delay', 0, 0, 200); return studio.duration; });
  await page.locator('#speed-open').click();
  await page.locator('[data-speed="2"]').click();
  check('changing speed keeps an uneven rhythm', await page.evaluate((d) => studio.duration === d / 2 && studio.media.frames[0].delay === 100, duration));
  const nameless = await page.evaluate(() => {
    studio.canvas.setActiveObject(studio.canvas.getObjects()[0]);
    inspector.render();
    for (const node of document.querySelectorAll('.panel, details')) { node.classList.add('is-on'); node.open = true; }
    return [...document.querySelectorAll('button, input:not([hidden]), select, textarea, [role=slider]')]
      .filter((e) => !(e.getAttribute('aria-label') || [...(e.labels || [])].map((l) => l.textContent).join('') || (e.tagName === 'BUTTON' && e.textContent)).trim())
      .map((e) => e.outerHTML.slice(0, 90));
  });
  if (nameless.length) console.log(nameless);
  check('every control has a name', nameless.length === 0);
  check('no uncaught exceptions in the shell', page.errors.length === 0);
  await page.context().close();
}

/* ---- on a phone ---- */
async function phone() {
  const page = await open(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.fill('#joke-input', 'tiny\nscreen');
  await tile(page, 'Drake').locator('.tile-open').tap();
  await page.waitForFunction(() => studio.hasMedia);
  check('the meme gets the whole phone at first', !await page.locator('#drawer').isVisible() && !await page.locator('#inspector').isVisible());
  const height = () => page.evaluate(() => document.querySelector('.canvas-hold').getBoundingClientRect().bottom);
  const full = await height();
  await page.locator('.rail-btn[data-panel="stickers"]').tap();
  await page.waitForTimeout(200);
  check('a sheet moves the canvas up instead of covering it', await height() < full && await page.evaluate(() => document.querySelector('.canvas-hold').getBoundingClientRect().bottom <= document.querySelector('#drawer').getBoundingClientRect().top));
  await page.locator('.rail-btn[data-panel="stickers"]').tap();
  check('tapping its tab again puts the sheet away', !await page.locator('#drawer').isVisible());

  await page.setInputFiles('#file-input', join(here, 'fixtures/sample.gif'));
  await page.waitForFunction(() => studio.isAnimated);
  check('the timeline starts folded on a phone', !await page.locator('#timeline-body').isVisible());
  await page.locator('#timeline-expand').tap();
  check('and opens on request', await page.locator('#timeline-body').isVisible());

  const box = await page.locator('.canvas-hold').boundingBox();
  const client = await page.context().newCDPSession(page);
  const touch = (type, points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  const zoom = await page.evaluate(() => studio.displayScale);
  await touch('touchStart', [[cx - 20, cy]]);
  await touch('touchStart', [[cx - 20, cy], [cx + 20, cy]]);
  for (const d of [30, 45, 60]) await touch('touchMove', [[cx - d, cy], [cx + d, cy]]);
  await touch('touchEnd', []);
  check('two fingers zoom the canvas', await page.evaluate((z) => studio.displayScale > z * 1.8, zoom));
  check('the phone layout never scrolls sideways', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  check('no uncaught exceptions on a phone', page.errors.length === 0);
  await page.screenshot({ path: join(shots, '21-phone.png') });
  await page.context().close();
}

try {
  await Promise.all([wall(), fitting(), room(), shell(), phone()]);
  console.log(`\n${checks}/${checks} wall and shell checks passed`);
} finally { await browser.close(); }
