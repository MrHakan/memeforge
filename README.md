# MemeForge

Write the joke first. MemeForge shows it on every meme template at once, with the
words already in the right places, and you pick the picture that sells it.

It runs entirely in your browser: no account, and nothing you make is uploaded.

**[Open MemeForge](https://mrhakan.github.io/memeforge/)**

![One joke on a wall of templates](docs/wall.jpg)

![The editor](docs/editor.jpg)

## What it does

**The wall**
- Type one line per text box. About 300 templates from [Imgflip](https://imgflip.com)
  and [Memegen](https://memegen.link) try the joke on as you type.
- Nearly every one knows where its words go: on Drake's white panels, on Gru's
  board, on a tilted banner. Hover a template to see how it is normally used. The
  few that do not know get the classic top and bottom.
- Already editing? Open the wall again and the words you have move into the next
  picture's boxes.
- Search, star, revisit recent ones, save your own as templates, or bring a
  picture, GIF or video: upload, drop, paste, or a link.

**The editor**
- Text that shrinks to fit its box while you type, six styles, every Google font
  (fetched on demand) or your own font file.
- Emoji, shapes, speech bubbles, pictures on top, pen and marker.
- Blur, pixelate or recolor part of the picture, as a box or with a brush.
- Looks (deep fried, noir, vapor and others) previewed on your own picture.
- Canvas shapes (1:1, 4:5, 9:16, 16:9 or any size), cropping, space around the
  picture, collages.
- Undo for everything, autosave, a gallery, named versions, reusable parts, and
  project files you can take to another device.
- Export PNG, JPG or WebP at 1×, 2× or 4×, copy to the clipboard, or share.

**Animated GIFs**
- Edit the **whole GIF**, or switch to **this frame** and change only the frames
  you select.
- Each layer has a strip on the timeline. Drag it, or drag its ends, to choose when
  the layer shows. Layers can fade, slide, shake, zoom, or move between two poses.
- Trim, reverse, change speed without losing uneven timing, loop back and forth, or
  fade the end into the start. Onion skin shows the neighboring frames.
- Turn a video into a GIF, or combine up to six GIFs.
- Export with a preview and the real file size, and optionally a size to stay under.

Press `Ctrl+K` to find any tool by name.

| Key | Does |
| --- | --- |
| `T` | add text |
| `Ctrl+Z`, `Ctrl+Shift+Z` | undo, redo |
| `Ctrl+D`, `Delete` | duplicate, delete the layer |
| arrows, `Shift`+arrows | nudge by 1 px, 10 px |
| `Ctrl+S` | save to the gallery |
| `Ctrl+E`, `Ctrl+Shift+C` | download PNG, copy the picture |
| `Space`, `,` `.` | play or pause a GIF, step a frame |
| `F`, `Ctrl`+wheel | fit to screen, zoom |

## Good to know

- No watermarks, neither ours nor anyone else's. Memegen's website stamps its address on
  the pictures it sends, so MemeForge takes the originals from that project's
  [MIT-licensed source](https://github.com/jacebrowning/memegen) instead, through jsDelivr
  (with small previews from wsrv.nl).
- Pictures are scaled to at most 1,600 px on the long edge, GIFs to 720 px. GIFs over
  1,200 frames or about 192 MB decoded are refused rather than silently cut.
- Some hosts block other sites from reading their pictures. MemeForge retries those
  through public image proxies; if that fails you can still edit, and it tells you
  that saving may not work. Uploading the file always works.
- GIF search needs your own free [GIPHY](https://developers.giphy.com/dashboard/) or
  [KLIPY](https://partner.klipy.com/) API key. Keys stay on the device and never enter a
  project file. For a shared deployment, `js/gif-config.js` accepts public browser
  keys, which visitors can see. Tenor
  [closed its public API](https://support.google.com/tenor/answer/10455265?hl=en) on June
  30, 2026, so it opens in a new tab and takes a direct link.
- It installs as an app and works offline, apart from the online libraries.

## Running it

It is a static site with no build step. Any file server will do:

```sh
npm run dev          # http-server on :8099
# or
python3 -m http.server 8099
```

Then open <http://127.0.0.1:8099/>.

`.github/workflows/static.yml` publishes the repository as it is on every push to
`main`. Set **Settings → Pages → Source: GitHub Actions** once. Keep it to one Pages
workflow: deploys share a concurrency group, so two of them only race. Every path is
relative, so a project site under `/<repo>/` works without configuration.

When you change what the app loads, bump `CACHE` in `sw.js` and add new files to its
list. Visitors get the new version on their next load, with a prompt to reload.

## How it is put together

```
index.html          markup for the shell and every panel
css/app.css         the design system
assets/icons.svg    every icon, as one sprite

js/main.js          boot, views, export, projects, commands, keyboard
js/studio.js        the canvas: picture, layers, filters, frames, history
js/captions.js      where the words go, and making them fit
js/wall.js          the joke, the template wall, picking and importing pictures
js/room.js          reads the picture's color and tints the interface
js/panels.js        the rail and the drawer beside it
js/inspector.js     the layer list and settings for the selected layer
js/timeline.js      GIF playback, layer tracks, the frame strip
js/workbench.js     project files, dialogs, zoom and pan, crop, collage, menus
js/creative.js      poses, loops, reusable parts, versions, arranging
js/gif-tools.js     GIF export, video to GIF, combining GIFs
js/palette.js       Ctrl+K
js/sources.js       template and trending feeds, merged and cached
js/gif-library.js   GIPHY, KLIPY and Tenor (with gif-sources.js, gif-config.js)
js/media.js         GIF decoding and encoding, video frames
js/fonts.js         the font catalog, loaded on demand
js/store.js         IndexedDB and settings
sw.js               offline shell
data/memegen.json   Memegen's templates: pictures, sizes and caption boxes
tools/              the script that rebuilds that list
```

The picture is drawn into an offscreen canvas with its filters applied, and used as
the Fabric canvas background. Stills and GIF frames take the same path, which is why
filters, layers and export behave the same for both.

**Template layouts.** A box is `[center x, center y, width, height, hint, options]` in
fractions of the picture. The same numbers place the preview on the wall and the text on
the canvas. Boxes for Imgflip's pictures were measured by hand and live in `KNOWN` in
`js/captions.js`. Memegen's come with its templates; to pick up new ones:

```sh
git clone --depth 1 https://github.com/jacebrowning/memegen ../memegen
npm run templates -- ../memegen
```

### Design rules

1. **The room takes its color from the meme.** Every surface is an OKLCH color made of
   a hue and an amount read off the picture. Lightness is fixed in the stylesheet, and a
   test walks the whole hue wheel to keep text above 4.5:1 contrast in both themes.
2. **Color means a kind of layer.** Yellow is text, pink is stickers, orange is shapes,
   green is drawing, blue is pictures, violet is effects: in the layer list, on the
   timeline and around the selection.
3. **White is the main action** (black in the light theme), and nothing else is.
4. **Impact is for your words.** The interface speaks Reddit Sans.

## Tests

Playwright suites drive the real app in Chromium against stubbed feeds:

```sh
npm install
npm run dev &        # serve on :8099
npm test             # every suite, in parallel
node tests/run.mjs wall editor   # or just some
```

| Suite | Covers |
| --- | --- |
| `wall` | the joke wall, caption placement and fitting, room color and contrast, the shell, phones |
| `smoke` | one pass through the whole app |
| `editor` | project files, frame edits, crop, collage, offline reload |
| `advanced` | timeline tracks, drawing, effects, GIF export, video |
| `creative` | poses, loops, brush masks, canvas shapes, parts, versions |
| `gif-library` | provider search, paging, errors, edits across every frame |
| `offline`, `flashbang` | dead networks, and one easter egg |

`npm run test:subpath` checks hosting under a subdirectory; serve the parent directory
on port 8100 first. Screenshots land in `tests/shots/`.

## Third-party code

Vendored in `vendor/`, so there is no CDN dependency:

| Library | Version | License | Used for |
| --- | --- | --- | --- |
| [Fabric.js](https://fabricjs.com) | 6.9.1 | MIT | canvas objects, transforms, text editing |
| [gifuct-js](https://github.com/matt-way/gifuct-js) | 2.1.2 | MIT | GIF decoding |
| [gif.js](https://github.com/jnordberg/gif.js) | 0.2.0 | MIT | GIF encoding |
| [Fuse.js](https://fusejs.io) | 7.5.0 | Apache-2.0 | fuzzy template search |
| [idb-keyval](https://github.com/jakearchibald/idb-keyval) | 6.3.0 | Apache-2.0 | IndexedDB storage |
| [SortableJS](https://sortablejs.github.io/Sortable/) | 1.15.7 | MIT | drag to restack layers |
| [Memegen](https://github.com/jacebrowning/memegen) templates | see `data/memegen.json` | MIT | template list and caption boxes |
| Reddit Sans, Reddit Sans Condensed, Reddit Mono | Fontsource 5.3 | OFL-1.1 | the interface |
| Anton, Archivo, IBM Plex Mono | Fontsource 5.3 | OFL-1.1 | text on memes |

MemeForge is MIT licensed. See [LICENSE](LICENSE).
