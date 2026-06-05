# ✦ Cosmic Nebula

> An interactive gravity simulation where you sculpt particle fields with gravity wells — built with real physics, trigonometry, and vector math.

![Next.js](https://img.shields.io/badge/Next.js_14-black?style=flat-square&logo=next.js)
![Static Export](https://img.shields.io/badge/static_export-ready-7c3aed?style=flat-square)
![Canvas API](https://img.shields.io/badge/Canvas_API-2d-0ea5e9?style=flat-square)
![Web Audio API](https://img.shields.io/badge/Web_Audio_API-ambient_sound-ec4899?style=flat-square)

<p align="center">
  <a href="https://crgc.github.io/cosmic-nebula">
    <img src="https://img.shields.io/badge/▶_play_live-crgc.github.io%2Fcosmic--nebula-7c3aed?style=for-the-badge" alt="Play live"/>
  </a>
</p>

---

## What is this?

Place gravity wells on a canvas and watch thousands of particles spiral, orbit, and slingshot through them. Every visual detail — the nebula halos, accretion rings, diffraction spikes, plasma trails — emerges from the same equations that describe real stellar physics.

The game has two visual modes:

| Mode | Description |
|---|---|
| **Cosmic Nebula** | Additive-blended particles that glow white-hot at density peaks, 7-layer stellar well anatomy, ambient space audio |
| **SNES / 👾** | Pixel-grid particles, chiptune A-minor melody at 140 BPM, scanline overlay, Press Start 2P font |

---

## How to play

| Action | Effect |
|---|---|
| **Click** empty space | Place a gravity well |
| **Click + drag** a well | Move it |
| **Scroll** over a well | Resize it (affects gravitational mass) |
| **Right-click** a well | Remove it |
| **Drag** the golden ✦ fountain | Reposition the particle source |
| **Intensity slider** | Control how many particles the fountain emits |
| **⊙** | Toggle auto-motion — wells drift around on their own |
| **👾** | Toggle SNES mode |
| **✦** | Open the "How It Works" panel |
| **⏸ / ▶** | Pause / Resume |
| **↺** | Restart |

---

## The math inside

The simulation is grounded in real physics and mathematics. Hit the **✦ info button** in-game for a full interactive explanation, or here's the short version:

- **Trigonometry** — `sin` and `cos` scatter particles in a perfect circle, drive orbital animations, and power every smooth oscillation (corona pulse, fountain rings, star twinkle)
- **Vectors** — each particle carries a position `(x, y)` and velocity `(vx, vy)`; gravity modifies velocity every frame via the normalised displacement vector to each well
- **Inverse-square gravity** — `F = G × radius² / dist²` — the same law that keeps planets in orbit
- **Additive blending** — `globalCompositeOperation = 'lighter'` makes dense particle clusters glow white-hot, with no bloom shader required
- **Plasma trails** — a semi-transparent fill each frame (instead of a hard clear) leaves particles fading over ~5 frames — the visual equivalent of a long-exposure photograph

---

## Tech stack

```
Next.js 14 (App Router)   —  React framework, static export
HTML5 Canvas 2D API        —  all rendering, 60 fps game loop
Web Audio API              —  ambient drone + per-well pentatonic tones
                              SNES chiptune (square + triangle + noise)
CSS Modules                —  scoped styles, SNES scanline overlay
```

**Architecture** — the codebase follows SOLID principles and Airbnb's JS style guide, split across focused modules under `app/lib/`:

```
app/
├── Game.js                  ← lean React component (~220 lines)
├── InfoPanel.js             ← tabbed math explainer
├── lib/
│   ├── constants.js         ← all tuneable values
│   ├── physics.js           ← particle simulation
│   ├── state.js             ← game state factory
│   ├── colorUtils.js        ← Dutch palette, hue → frequency
│   ├── audio/
│   │   ├── AudioEngine.js   ← abstract base (LSP / DIP)
│   │   ├── AmbientSound.js  ← space drone + well tones
│   │   └── SnesMusic.js     ← chiptune scheduler
│   └── renderers/
│       ├── index.js         ← OCP registry (add a mode = one line)
│       ├── cosmic.js        ← nebula renderer, one fn per visual layer
│       └── snes.js          ← pixel-art renderer
```

---

## Local development

```bash
# Install dependencies
npm install

# Start the dev server
npm run dev
# → http://localhost:3000
```

---

## Deploy to GitHub Pages

This project is configured for full static export.

**1. Set your repo name in `next.config.mjs`**

```js
const nextConfig = {
  output: 'export',
  basePath: '/your-repo-name',   // ← add this
};
```

*(Skip `basePath` if deploying to a root domain like `username.github.io` or a custom domain.)*

**2. Build**

```bash
npm run build
# Outputs to: out/
```

**3. Deploy**

Push the `out/` directory to the `gh-pages` branch, or use the GitHub Actions workflow (see `.github/workflows/deploy.yml` if present).

In your GitHub repo → **Settings → Pages**, set the source to the `gh-pages` branch.

---

## Colour palette

Wells are constrained to a curated 20-hue subset of the Dutch flat-design palette — so even randomly placed wells always look intentional together.

`46 · 38 · 16 · 3 · 74 · 68 · 107 · 168 · 173 · 192 · 224 · 229 · 258 · 282 · 291 · 308 · 328 · 340 · 345 · 355`

Well tones map to a **major pentatonic scale** over A2 (110 Hz), so any combination of simultaneously active wells sounds harmonious.

---

<p align="center">
  <sub>gravity is beautiful</sub>
</p>
