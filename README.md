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
| **No Canva anything is bundled** | No Canva code, assets, fonts, icons, templates, imagery or branding. The eight built-in templates are generated from primitives at runtime by [`templates.ts`](packages/core/src/lib/templates.ts). |

## Features

### Documents
14 presets — presentation, social post, story, print, business card, video —
multi-page with duplicate/reorder/delete, and autosave to `localStorage`.

### Canvas
Pan (space-drag or wheel), zoom about the cursor (⌘/Ctrl+wheel), fit-to-screen,
marquee select, multi-select, **rotation-aware hit testing**, 8 resize handles
plus rotate, proportional and from-centre resize, smart guides with snapping,
lock, group/ungroup, and full z-order control.

### Elements
Text, shapes with corner radius and stroke, lines with five cap styles and three
routings, images with filters and crop fit, and frames with clipping paths.

### Text
A font picker with curated pairings; size, weight, style, case, alignment and
lists; letter-spacing and line-height behind a Spacing popover; and all ten
observed effects — drop, lift, hollow, splice, outline, echo, glitch, neon and
background.

Curved text rides a real circular baseline whose **arc length equals the
element width**, so the glyphs keep their size as the slider moves — the box
bends, the type does not rescale. The same routine in `@open-canva/core` draws
the canvas and the exported SVG, so a curve cannot look like one thing on
screen and another in the downloaded file.

### Brand kit
Colours, heading/subheading/body fonts and logos, wired through to every colour
picker and the text panel.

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
PNG, JPG, SVG and PDF, all through one SVG → canvas path.

> **Caveat:** remote images must be CORS-enabled or the canvas taints and export
> throws. Uploads are data URLs, so they are always fine.

### History
Snapshot undo/redo with a transient flag, so one drag gesture is one undo entry.
Selection survives undo, as it does in Canva.

### Keyboard

<details>
<summary><b>Full shortcut list</b></summary>

| | |
| --- | --- |
| Clipboard | `⌘C` `⌥⌘C` (copy style) `⌘V` `⌘X` `⌘D` |
| History | `⌘Z` `⇧⌘Z` |
| Selection | `⌘A`, `Delete`, arrows (`⇧` for 10 px) |
| Arrange | `⌘]` `⌘[`, `⌘G` `⇧⌘G`, `⌥⇧L` (lock) |
| View | `⌘+` `⌘-` `⌘0`, `PageUp` / `PageDown` |
| File | `⌘S`, `⌘⏎` |
| Tools | `T` text · `R` rectangle · `V` select |
| Video | `Space` play/pause · `S` split · `J` `K` `L` transport · arrows step a frame |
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

Stated rather than stubbed silently — the panels that would host these say so on
screen:

- third-party apps
- AI generation (needs a model provider)
- real-time collaboration
- comment threads
- cloud sync
- audio in exported files — PNG/JPG/SVG/PDF are still images, and rendering a
  video file would need an encoder this build does not ship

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
                   lib/      geometry (rotation-aware transforms, snapping),
                             timeline (trim/split/ripple/snap),
                             audio (gain, scheduling, peaks, looping),
                             curve (curved-text baselines), shapes, templates
packages/render    design → SVG / PNG / JPG / PDF. Browser APIs, no framework.
packages/api       DesignStore: the persistence boundary, with localStorage
                   and HTTP implementations.
packages/tokens    the CSS custom properties every surface is built from.
packages/ui        presentational React components. Knows nothing about the
                   document model or the store.
apps/editor        the application: canvas, shell, panels, store.
tooling/tsconfig   the shared TypeScript configs.
```

Two rules keep that honest, and both are enforced by the typecheck:

- **`core` is headless.** Nothing in it imports React or touches `document`,
  which is why its ~90 behavioural assertions run under plain `node` with no
  test framework and no DOM.
- **`ui` takes props, not state.** `ColorField` used to read the brand kit from
  the store; it now receives `brandColors` and the app supplies it. A component
  that reaches into global state cannot be reused or tested alone.

Packages are consumed as **TypeScript source** rather than built artefacts: Vite
compiles them with the app, so there is no build step to keep in sync and a
change in `core` hot-reloads in the editor.

### Scripts

```bash
npm run dev         # the editor
npm run build       # every package, cached by turbo
npm run test        # headless assertions: geometry, timeline, audio, curve, api
npm run typecheck   # all six packages
npm run check       # typecheck + test
```

**Stack:** React 19 · Vite 8 (rolldown) · Tailwind v4 · zustand · motion ·
lucide-react · jsPDF · Turborepo.

## Testing

No test framework. `node --experimental-strip-types` runs the assertions
directly, which keeps the dependency count down and the feedback immediate.

| Suite | What it pins down |
| --- | --- |
| [`geometry.test.mjs`](packages/core/src/lib/geometry.test.mjs) | Property tests over the transform maths: resizing from every handle at rotations 0…330° must hold the opposite corner within 0.5 px, and rotated hit testing must agree with the rendered box. |
| [`timeline.test.mjs`](packages/core/src/lib/timeline.test.mjs) | Split halves tile the original exactly at any speed; trims clamp to the source bounds and are reversible; snapping engages only inside the threshold and never against the clip itself; ripple delete closes the gap on its own track only. |
| [`audio.test.mjs`](packages/core/src/lib/audio.test.mjs) | Fade curves hit their endpoints exactly and stay continuous where fade-in and fade-out overlap; a seek into a sped-up clip lands on the right source offset; peaks resample by maximum so a transient survives zooming out; looping tiles the target with no gaps and a faded seam. |
| [`curve.test.mjs`](packages/core/src/lib/curve.test.mjs) | The curved-text baseline's arc length equals the element width at every curve amount, so glyphs never rescale as the slider moves; the ends stay level and centred; the large-arc flag flips exactly at the half circle, where the chord starts narrowing again while the sweep keeps growing; every coordinate is finite across the whole slider range. |
| [`store.test.mjs`](packages/api/src/store.test.mjs) | Round-trip, newest-first ordering, a corrupt index not hiding the documents, and quota exhaustion surfacing as a typed error rather than a silent loss. |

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
