# Champagne Fluted-Glass Reveal — 2027

A ribbed, candlelit fluted-glass reveal card written in pure **WebGL2 (`GLSL 300 es`)** and **GSAP 3**, with zero external 3D or image dependencies. It ships both as a reusable ES module (`mountChampagneReveal`) and as a deterministic `1280×960` **60 fps** seamless loop encoded through the Scribble film rendering pipeline.

![Champagne Fluted-Glass Reveal looping preview](champagne-shimmer-2027.webp)

[Master MP4 (2.08 MB, CRF 16)](champagne-shimmer-2027.mp4) · [Share MP4 (1.05 MB, CRF 23)](champagne-shimmer-2027-share.mp4) · [20-frame Contact Sheet](review.jpg)

---

## Key phases

| Closed — Fluted Glass Refraction (Frame 0) | Parting — Beveled Curtain & Pop Rings (Frame 50) | Open — Brushed-Gold `2027` (Frame 114) |
| :---: | :---: | :---: |
| ![Closed fluted glass refraction](docs/frame-closed.jpg) | ![Parting fluted glass curtain](docs/frame-parting.jpg) | ![Open 2027 gold typography](docs/frame-open.jpg) |

![Six key stills from Champagne Fluted-Glass Reveal](stills.jpg)

---

## Storyboard & timing

The loop runs **288 frames** at **60 fps** (`4.800 s`, an exact multiple of 32 frames for packet-aligned audio muxing if needed).

| Phase | Time | Frames | Action |
| --- | --- | --- | --- |
| Closed shimmer | `0.00 – 0.72 s` | `0 – 43` | 30 vertical glass reeds refract hinted `2027` silhouettes as a diagonal light sheen sweeps across the flutes and bubbles rise. |
| Cork-pop reveal | `0.72 – 1.77 s` | `43 – 106` | `uPop` pulses to `1.0` (`power3.out`) while `uReveal` opens symmetrically from center (`back.out(1.2)`), spawning effervescent bubble pop rings along the moving glass bevel. |
| Hero hold | `1.77 – 3.42 s` | `106 – 205` | Crisp Art-Deco serif `2027` holds center stage as a second golden sheen (`sine.inOut`) glides across the typography over slow caustic ripples. |
| Seamless close | `3.42 – 4.80 s` | `205 – 287` | Fluted glass wings glide shut (`power3.inOut`) while shimmer resets to match frame `0`. |

---

## Shader & optical architecture

Everything renders in a single fullscreen triangle pass (`gl.drawArrays(gl.TRIANGLES, 0, 3)`) using an offscreen 2D Canvas typography texture (`1408×1056`, mipmapped linear filtering):

- **30-reed fluted glass (`FRAG_SRC`):** Models cylindrical vertical glass lenses via `sin(flutePhase)` normal slope and `cos(flutePhase)` specular rib ridges. Refracted pixels behind the glass shift horizontally with subtle **RGB chromatic dispersion** (`±0.0038 * nx * glassMask`) and a 5-tap frosted blur kernel (`0.40 / 0.18 / 0.12` weights).
- **Symmetrical center-parting curtain:** Computes distance from card center (`absX`) with a subtle vertical meniscus wave (`sin(y * 2π + phase)`). A bright beveled edge highlight traces the opening boundary, fading cleanly out when fully closed or fully open.
- **48 strictly periodic champagne bubbles:** Every bubble advances by an integer cycle count (`1`, `2`, or `3` full vertical wraps per `4.800 s` loop) with periodic horizontal sway, glass meniscus rim, specular pinpoint dot, and expanding pop rings near the moving curtain edge.
- **Linear-space tone mapping:** Canvas typography is converted from sRGB to linear (`pow(rgb, 2.2)`) before lighting and compositing against the espresso-obsidian backdrop, then passed through an ACES-inspired filmic curve, `1/2.2` gamma encode, subtle velvet vignette, and fine `0.005` anti-banding grain.

### Key uniforms

| Uniform | Type | Range | Role |
| --- | --- | --- | --- |
| `uRes` | `vec2` | viewport px | Aspect-correct card framing and grain scale |
| `uTime` | `float` | `0.0 – 4.8` | Periodic loop clock (`phase = uTime * 2π / 4.8`) |
| `uReveal` | `float` | `0.0 – 1.0+` | Curtain opening factor (slight overshoot from `back.out`) |
| `uShimmer` | `float` | `0.0 – 1.0` | Diagonal golden light sweep across glass and lettering |
| `uPop` | `float` | `0.0 – 1.0` | Effervescent bubble swell, pop rings, and rim glow boost |
| `uDragTilt` | `float` | `-1.0 – 1.0` | Subtle flute phase shift while scrubbing interactively |
| `uTypeTex` | `sampler2D` | `1408×1056` | Offscreen Art-Deco serif `2027` & hairline ornament texture |

---

## Interactive mode & component API

Opening the app without `?film=1` launches the full interactive experience:

- **Drag horizontally** anywhere on the canvas to scrub the fluted glass curtain open or closed with damped GSAP inertia and elastic tilt settle on release.
- **Click `Uncork Reveal`** to replay the full GSAP pop-and-shimmer master sequence.

Embed as a standalone ES module in any project:

```ts
import { mountChampagneReveal } from './src/champagneReveal';

const canvas = document.getElementById('gl-canvas') as HTMLCanvasElement;
const reveal = mountChampagneReveal(canvas, { filmMode: false });

// Clean up listeners, GSAP timeline, and WebGL2 resources
reveal.destroy();
```

Passing `{ filmMode: true }` (or appending `?film=1` to the URL) hides the HUD, locks the viewport to `1280×960`, pauses auto-playback, and exposes:

```ts
window.__FILM__ = {
  frames: 288,
  fps: 60,
  ready: true,
  setFrame(n: number): void,
};
```

---

## Measured media & loop check

Output from `py scripts/check_film.py champagne-shimmer-2027.mp4 review.jpg`:

```text
1280 × 960 60/1 fps 288 frames 4.800000 seconds
mean pixel change: join 2.19, ordinary median 1.60, p99 13.48
silent
```

The `287 → 0` seam change (`2.19`) sits **6× below** the ordinary `p99` frame-to-frame change (`13.48`).

| File | Format / Codec | Resolution | Size |
| --- | --- | --- | --- |
| `champagne-shimmer-2027.mp4` | H.264 `yuv420p` `bt709`, CRF 16, `+faststart` | `1280×960` @ `60 fps` | `2.08 MB` |
| `champagne-shimmer-2027-share.mp4` | H.264 `yuv420p` `bt709`, CRF 23, `slow` | `1280×960` @ `60 fps` | `1.05 MB` |
| `champagne-shimmer-2027.webp` | Animated WebP, `q:v 78`, infinite loop | `640×480` @ `20 fps` | `1.10 MB` |
| `stills.jpg` | 6-panel 3×2 story poster | `1920×960` | `0.30 MB` |
| `review.jpg` | 20-frame 5×4 diagnostic contact sheet | `1600×960` | `0.36 MB` |

![20-frame diagnostic contact sheet](review.jpg)

---

## Repository layout

```text
champagne-shimmer-2027/
├── docs/
│   ├── frame-closed.jpg             # Frame 0 — closed fluted glass refraction
│   ├── frame-parting.jpg            # Frame 50 — parting curtain & pop rings
│   └── frame-open.jpg               # Frame 114 — open brushed-gold 2027
├── scripts/
│   ├── render_film.mjs              # Deterministic 60 Hz CDP capture + FFmpeg BT.709 encoder
│   └── check_film.py                # Contact sheet, story poster & loop-seam diagnostics
├── src/
│   ├── shaders.ts                   # GLSL 300 es fluted-glass refraction & bubble shader
│   ├── champagneReveal.ts           # WebGL2 renderer, typography texture & GSAP timeline
│   ├── main.ts                      # Entry point & window.__FILM__ capture bridge
│   └── style.css                    # Minimal dark-mode HUD and film-mode overrides
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── champagne-shimmer-2027.mp4       # Master 60 fps BT.709 render (CRF 16)
├── champagne-shimmer-2027-share.mp4 # Share render (CRF 23)
├── champagne-shimmer-2027.webp      # Looping 20 fps animated preview
├── stills.jpg                       # 6-panel story poster
└── review.jpg                       # 20-frame contact sheet decoded from master MP4
```

---

## Run & rebuild from scratch

### Interactive development

```sh
npm install
npm run dev      # Local Vite dev server with live drag scrubbing
npm run build    # Type-check with tsc and bundle to dist/ (34.4 KB gzipped JS)
```

### Render the 60 fps film (Scribble pipeline)

Requires **Node.js 22+** (built-in `WebSocket`), **Chrome / Chromium** (auto-detected from Playwright cache or system install, or set `CHROME_PATH`), **FFmpeg / ffprobe** with `libx264` and `libwebp`, and **Python 3** with `numpy` and `Pillow`.

```sh
# 1. Build production bundle
npm run build

# 2. Preview key frames (optional)
node scripts/render_film.mjs poses --frames 0 42 50 74 114 242

# 3. Render master MP4 (CRF 16), share MP4 (CRF 23), and looping WebP
node scripts/render_film.mjs champagne-shimmer-2027.mp4 --crf 16 --all

# 4. Run loop-seam diagnostics and regenerate review.jpg + stills.jpg
py scripts/check_film.py champagne-shimmer-2027.mp4 review.jpg \
  --stills stills.jpg --still-frames 0 42 66 114 168 242
```

### Production bundle size

| Asset | Raw | Gzip |
| --- | --- | --- |
| `dist/index.html` | `0.87 kB` | `0.48 kB` |
| `dist/assets/index.css` | `1.57 kB` | `0.80 kB` |
| `dist/assets/index.js` | `87.39 kB` | `34.44 kB` |

---

## License

MIT — built for New Year 2027.
