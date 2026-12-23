<div align="center">

# Open Canva

**A browser-based visual design editor. Canva's UX, our own UI.**

[![CI](https://github.com/rachit-hoichoi/open-canva/actions/workflows/ci.yml/badge.svg)](https://github.com/rachit-hoichoi/open-canva/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-6d4aff.svg)](LICENSE)
[![React 19](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6.svg)](https://www.typescriptlang.org)

No account. No server. No telemetry. Your work stays in your browser.

</div>

---

```bash
git clone https://github.com/rachit-hoichoi/open-canva.git
cd open-canva
npm install
npm run dev        # → http://localhost:5273
```

Requires Node **22.6+** — the test suite runs TypeScript through Node's own type stripping.

---

## What this is

A from-scratch design editor whose *interaction model* was mapped from the real,
signed-in Canva web app by direct observation, then reimplemented with an
independent visual design and an independent codebase.

The distinction matters, so it is worth stating plainly:

| | |
| --- | --- |
| **The UX is modelled on Canva** | Where a handle sits, what the contextual toolbar shows for a text box versus a shape, which entries a right-click menu has, how the rail switches panels, what the video timeline is made of — observed, measured, matched. |
| **The UI is ours** | Our own layout, type scale, colour, spacing, icons and components. |
| **No Canva anything is bundled** | No Canva code, assets, fonts, icons, templates, imagery or branding. The 26 built-in templates are generated from primitives at runtime by [`templates.ts`](packages/core/src/lib/templates.ts) and [`templatesMore.ts`](packages/core/src/lib/templatesMore.ts). |

## Features

### Documents
A home screen with search, folders, copies and thumbnails of every design.
Presets for presentations, social posts, stories, print, business cards, video
and whiteboards, or any size in pixels. Resizing moves and scales what is on the
pages to suit the new shape instead of leaving it behind.

Designs save themselves to **IndexedDB**. Pictures, footage and fonts are kept
as files beside the designs, so a design with 80 MB of photos does not have to
fit in the 5 MB that `localStorage` allows. Designs saved by older versions are
moved over the first time the app opens.

PowerPoint files open as editable designs, and a design can be exported to and
imported from JSON.

### Canvas
Pan (space-drag or wheel), zoom about the cursor (⌘/Ctrl+wheel), fit-to-screen,
marquee select, multi-select, **rotation-aware hit testing**, 8 resize handles
plus rotate, proportional and from-centre resize, smart guides with snapping,
rulers, lock, flip, group/ungroup, and full z-order control. Files can be
dropped or pasted straight onto the page; cells copied from a spreadsheet
become a table.

### Elements
- **Shapes and lines** — 22 shapes with gradient fills, dashed borders and
  corner radius; lines with five cap styles and three routings
- **Icons** — 198 of them, each a vector that can be recoloured
- **Pictures** — crop, flip, filters, one-click looks, and a background remover
  for pictures with a plain backdrop
- **Frames and photo grids** — drop a picture in and it is clipped to the shape
- **Tables and charts** — eight chart types, edited as cells or pasted from a
  spreadsheet or CSV
- **Drawing** — pen, marker, highlighter, eraser, signatures and sticky notes
- **Footage** — trim, volume, loop and filters

### Text
A font picker with 36 families, curated pairings and **your own font files**;
size, weight, style, case, alignment and lists; letter-spacing and line-height
behind a Spacing popover; links, and styling for **part of a text
box**, so one word can have its own colour or font; and all ten
observed effects — drop, lift, hollow, splice, outline, echo, glitch, neon and
background.

Curved text rides a real circular baseline whose **arc length equals the
element width**, so the glyphs keep their size as the slider moves — the box
bends, the type does not rescale. The same routine in `@open-canva/core` draws
the canvas and the exported SVG, so a curve cannot look like one thing on
screen and another in the downloaded file.

### Brand kit
As many kits as you have brands, each with colours, heading/subheading/body
fonts and logos, wired through to every colour picker and the text panel.

### Animation and presenting
25 element animations on enter, exit or both, and seven page transitions.
Animation is a pure function of time in `@open-canva/core`, so Present mode, GIF
and MP4 show the same frame for the same second.

Present full screen, or open the presenter view: this page, the next one, your
notes and a timer for you, and a separate window for the audience. Pages can be
hidden from the show, and links work while presenting and in downloaded PDFs.

### Video
A timeline built for real edits, not a filmstrip:

- a scrollable, zoomable ruler whose tick ladder adapts from 1 s to 10 min, so an
  **8–10 minute project is workable** rather than running off the screen
- three tracks with mute / hide / lock
- drag-to-move and edge-trim, using the same measured 5 px snap converted to seconds
- split at the playhead, ripple delete, scrubbing
- playback that advances a real clock and switches scene at each boundary

**Trimming is non-destructive.** `inPoint`/`outPoint` index into the source
media while `start` positions the clip on the timeline, so dragging a handle
back out restores the frames.

### Colour grading
Per-clip brightness, contrast, saturation, vibrance, temperature, tint, blur,
vignette and fade — previewed live on the stage — plus clip speed, volume and
fades.

### Audio
A full audio track, decoded and mixed in the browser with Web Audio:

- **Import** MP3, WAV, M4A or OGG. Files are decoded once; a peak summary is
  kept alongside the data URL so the waveform survives a reload.
- **Waveforms** drawn to canvas and resampled to the exact pixel width, so a
  10-minute track at high zoom never renders more bars than there are pixels.
  Each output bin takes the *maximum* of the source bins it covers — averaging
  turns a drum track into a smooth sausage and hides the hits.
- **Per-clip** volume, mute, fade in/out and speed. Fades are drawn on the
  waveform as the wedge of signal they remove.
- **Match to project length** repeats or truncates a clip to cover the whole
  edit, with a short crossfade at every seam so the loop is not audible.
- **Master volume** with a separate mute, so unmuting restores your level.

**The playhead follows the audio clock.** Sound cannot be nudged back into
step, so the picture follows it: every frame snaps the playhead to
`AudioContext.currentTime` rather than accumulating its own. Fades are
scheduled ahead with `linearRampToValueAtTime` and run on the audio thread, so
they do not stutter when the main thread is busy — which, in an editor, is
constantly.

The scheduling maths — what plays, from which source offset, at what gain —
lives in `packages/core` and is tested headlessly. Overlapping fades multiply
rather than taking a minimum, so a clip shorter than its own fades still peaks
in the middle instead of jumping to full volume; and seeking into a sped-up
clip advances the source offset by the elapsed time *scaled by speed*.

### Export

| | |
| --- | --- |
| **PNG, JPG, SVG** | one page, or all of them in a zip; transparent backgrounds for PNG and SVG; up to 4x |
| **PDF** | text can be selected and links work |
| **PDF for print** | bleed, crop marks and CMYK colours |
| **PowerPoint** | text, shapes, lines, tables and plain pictures stay editable; charts and filtered photos go in as pictures |
| **GIF** | animations and transitions included |
| **MP4** | H.264, with footage, animations, transitions and the mixed sound track |

Everything is made on your computer; nothing is uploaded. Every format is drawn
from the same list of instructions the canvas draws
([`scene.ts`](packages/core/src/lib/scene.ts)), so what is on screen is what
downloads.

> **Caveats.** A picture linked from another website is drawn as a grey box if
> that site does not allow it to be read (CORS); uploads are always fine. Print
> PDFs are pictures of the page, so their text cannot be selected, the colours
> are converted without a printer profile, and they are not certified PDF/X. MP4
> needs a browser with WebCodecs. PowerPoint has no equal for lift, outline and
> background text effects, so those are lost there.

### History
Undo/redo with a transient flag, so one drag gesture is one undo entry. Each
entry holds the previous document **by reference**, not as a copy, so eighty
steps of a design full of photos cost next to nothing. Selection survives undo,
as it does in Canva.

### Keyboard

<details>
<summary><b>Full shortcut list</b></summary>

| | |
| --- | --- |
| Clipboard | `⌘C` `⌘V` `⌘X` `⌘D`, `⌥⌘C` / `⌥⌘V` (copy / paste style) |
| History | `⌘Z` `⇧⌘Z` `⌘Y` |
| Selection | `⌘A`, `Delete`, `Esc`, arrows (`⇧` for 10 px) |
| Arrange | `⌘]` `⌘[` (`⇧` for all the way), `⌘G` `⇧⌘G`, `⌥⇧L` (lock) |
| View | `⌘+` `⌘-` `⌘0`, `PageUp` / `PageDown` |
| File | `⌘S` save, `⌘⏎` add a page, `⌥⌘⏎` present |
| Tools | `V` select · `T` text · `R` shape · `L` line · `D` draw · `S` sticky note |
| Video | `Space` play/pause · `S` split · `J` `K` `L` transport · arrows step a frame (`⇧` a second) · `Home` |
| Audio | Add a track from the **Audio** rail tab; it lands at the playhead |

Also in the editor under **Help**.

</details>

### Also in the footer
Per-page speaker notes, a presentation timer (count-up, or down from
5/10/20/45 min), and a grid view of every page with scaled thumbnails.

### When something goes wrong
A render crash would otherwise unmount the whole tree and leave a blank page
with the unsaved document still in memory and no way to reach it. An error
boundary wraps the app and offers the one recovery that matters first —
**download a copy** — because the store lives outside React and survives the
crash. *Try again* clears the selection and remounts, which is usually enough,
since most render faults come from one element's own props.

## Not implemented

Stated rather than stubbed silently:

- accounts, cloud sync, real-time collaboration and comment threads
- AI generation (needs a model provider)
- libraries of stock photos, footage and music
- third-party apps, scheduling posts, and ordering prints
- opening PDF files as designs

## How the UX was mapped

Not from memory. From the running application.

Observation ran over the **Chrome DevTools Protocol** against a second Chrome on
an isolated profile, signed in by the project author and driven **read-only** —
no writes to the account, no session data retained:

```bash
chrome --remote-debugging-port=9222 \
       --user-data-dir=<isolated profile> \
       --remote-allow-origins=http://127.0.0.1:9222
```

Twenty sweep scripts walked the home screen, the editor shell, all nine rail
panels, selection and transform, the text engine, every menu, share/download,
the video timeline, and a snap probe — capturing geometry, computed styles,
ARIA roles and screenshots at a fixed 1600×1000 / DPR 1 viewport so every
measurement is comparable.

Two findings shaped the method, and are worth passing on to anyone attempting
something similar:

1. **`el.click()` does not fire Canva's React synthetic handlers.** Panel
   switching only worked via `Input.dispatchMouseEvent`
   (`mouseMoved` → `mousePressed` → `mouseReleased`).
2. **Canva keeps hidden tab panels mounted at zero width**, so panel content has
   to be filtered by `getBoundingClientRect().width > 40` or you read the wrong
   panel.

### The snap threshold: 5 screen pixels

The first six probes failed, and the failure was instructive. Synthetic drags at
constant velocity **never snap** — Canva only engages a snap on a slow, dwelling
approach (1 px steps, ~85 ms dwell). Once driven that way the threshold measured
cleanly at **5 px**, and swept at both 55 % and 28 % zoom it was identical in
screen pixels at both. So the tolerance is **screen-space, not design-space** —
which is why our implementation converts it per-zoom rather than storing it in
design units.

### Known gaps in the mapping

Carried over verbatim from the working spec, so nothing is overstated:

1. ~~Snap threshold~~ — **measured; see above.**
2. **Video clip trimming and splitting internals — still unobserved.** Our
   timeline beyond the observed anatomy is an informed design choice, flagged as
   such rather than presented as a mapping.
3. Animate panel contents (observed as a button only; our preset list is ours).
4. Frame drop-into behaviour when dragging media onto a frame.
5. Comment thread UI internals.
6. Shortcuts beyond those Canva exposes in its own context menus.

The raw observation ledger contains the author's own authenticated session
contents and is **deliberately not published**. Everything it established that
matters to the implementation is described above and in the code comments.

## Architecture

A Turborepo workspace. The split is by *dependency direction*, not by folder
taste — each package may import only the ones above it:

```
packages/core      the editor's rules. No React, no DOM.
                   model/    types + factories; array order IS z-order
                   lib/      scene (a page as a list of drawing instructions),
                             layout and richtext (text), table, chart, ink,
                             animate, geometry (rotation-aware transforms,
                             snapping), timeline (trim/split/ripple/snap),
                             audio (gain, scheduling, peaks, looping), curve,
                             gradient, shapes, templates, and sanitize (makes
                             a design from outside safe to open)
packages/render    draws those instructions and writes every file format, on a
                   pool of workers. Browser APIs, no framework.
packages/api       DesignStore: the persistence boundary, with IndexedDB,
                   localStorage and HTTP implementations.
packages/tokens    the CSS custom properties every surface is built from.
packages/ui        presentational React components. Knows nothing about the
                   document model or the store.
apps/editor        the application: canvas, shell, panels, store.
tooling/tsconfig   the shared TypeScript configs.
```

Two rules keep that honest, and both are enforced by the typecheck:

- **`core` is headless.** Nothing in it imports React or touches `document`,
  which is why its behavioural assertions run under plain `node` with no test
  framework and no DOM.
- **`ui` takes props, not state.** `ColorField` used to read the brand kit from
  the store; it now receives `brandColors` and the app supplies it. A component
  that reaches into global state cannot be reused or tested alone.

Packages are consumed as **TypeScript source** rather than built artefacts: Vite
compiles them with the app, so there is no build step to keep in sync and a
change in `core` hot-reloads in the editor.

### Using every core

A browser tab runs on one core unless it is told otherwise. Drawing pages for
thumbnails and files, compressing them, encoding GIF frames and removing
backgrounds all happen in Web Workers
([`pool.ts`](packages/render/src/pool.ts)), so the page stays responsive while
they run. The pool uses the machine's cores less two, up to six: every worker
holds decoded pictures and a full-size canvas, and more of them cost memory
faster than they save time. Workers are released after 20 idle seconds, and if
the browser refuses or kills one, the work finishes on the page.

Measured on an 8-core M2 (medians), by number of workers:

| | 1 | 2 | 4 | 6 |
| --- | ---: | ---: | ---: | ---: |
| 20 pages to PNG | 2.6 s | 1.6 s | 1.2 s | 1.1 s |
| 20 pages to PDF | 1.0 s | 0.5 s | 0.3 s | 0.3 s |
| 6 pages to CMYK PDF | 10.0 s | 5.3 s | 4.1 s | 2.8 s |

MP4 does not gain from more workers: the video encoder is the limit there, and
it runs on the machine's own video hardware where there is some.

### Scripts

```bash
npm run dev         # the editor
npm run build       # every package, cached by turbo
npm run test        # headless assertions for core, render, api and the store
npm run typecheck   # all six packages
npm run check       # typecheck + test
```

**Stack:** React 19 · Vite 8 (rolldown) · Tailwind v4 · zustand · motion ·
lucide-react · Turborepo. Every file format is written by hand in
`packages/render`; there is no PDF, zip, GIF, MP4 or PowerPoint dependency.

## Testing

No test framework. `node --experimental-strip-types` runs the assertions
directly, which keeps the dependency count down and the feedback immediate.

| Suite | What it pins down |
| --- | --- |
| [`geometry.test.mjs`](packages/core/src/lib/geometry.test.mjs) | Property tests over the transform maths: resizing from every handle at rotations 0…330° must hold the opposite corner within 0.5 px, and rotated hit testing must agree with the rendered box. |
| [`timeline.test.mjs`](packages/core/src/lib/timeline.test.mjs) | Split halves tile the original exactly at any speed; trims clamp to the source bounds and are reversible; snapping engages only inside the threshold and never against the clip itself; ripple delete closes the gap on its own track only. |
| [`audio.test.mjs`](packages/core/src/lib/audio.test.mjs) | Fade curves hit their endpoints exactly and stay continuous where fade-in and fade-out overlap; a seek into a sped-up clip lands on the right source offset; peaks resample by maximum so a transient survives zooming out; looping tiles the target with no gaps and a faded seam. |
| [`curve.test.mjs`](packages/core/src/lib/curve.test.mjs) | The curved-text baseline's arc length equals the element width at every curve amount, so glyphs never rescale as the slider moves; the ends stay level and centred; the large-arc flag flips exactly at the half circle, where the chord starts narrowing again while the sweep keeps growing; every coordinate is finite across the whole slider range. |
| [`scene.test.mjs`](packages/core/src/lib/scene.test.mjs) | Every element kind draws finite numbers; text effects reach the drawing instructions; a text box follows its style; charts, tables, photo grids, animation and ink; a design from outside cannot bring in unsafe links or broken values. |
| [`templates.test.mjs`](packages/core/src/lib/templates.test.mjs), [`factory.test.mjs`](packages/core/src/model/factory.test.mjs) | Every template builds; a copied group or frame points at the copied members, not the originals. |
| [`files.test.mjs`](packages/render/src/files.test.mjs) | Zip, GIF and MP4 files read back correctly with decoders written from the format descriptions; the background remover keeps the subject. |
| [`editor.test.mjs`](apps/editor/src/store/editor.test.mjs) | One gesture is one undo step; a press that changed nothing is none; deleting, copying and aligning a group act on its members; locked elements stay. |
| [`store.test.mjs`](packages/api/src/store.test.mjs) | Round-trip, newest-first ordering, a corrupt index not hiding the documents, quota exhaustion surfacing as a typed error rather than a silent loss, and moving designs from one store to another. |

CI runs typecheck, tests, build and `npm audit --omit=dev --audit-level=high` on
every push and pull request.

## Contributing

Issues and pull requests are welcome. Before opening a PR:

```bash
npm run check
```

If you are adding behaviour to `packages/core`, add an assertion for it — that
package has no framework between the code and the test, so there is no excuse
not to.

## Licence

MIT — see [LICENSE](LICENSE).

The 27 components in [`packages/ui/src/components/`](packages/ui/src/components)
are the free [UI Stacks](https://uistacks.dev) components, MIT licensed,
**copyright UI Stacks** — obtained via the
[component-kit](https://github.com/Aayush-hoichoi/component-kit) mirror of the
official free registry. No UI Stacks Pro components are included; each vendored
file was checked against the free registry listing. Their notice is retained in
[LICENSE](LICENSE).

> Not affiliated with, endorsed by, sponsored by, or derived from Canva's source
> code. "Canva" is a trademark of its owner and is used here only to describe
> what this project was modelled on.
