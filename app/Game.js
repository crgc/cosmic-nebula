'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import styles from './game.module.css';

// ─── Physics constants ────────────────────────────────────────────────────────
const GC = 0.12;
const DAMPING = 0.997;
const MIN_DIST = 15;
const MAX_PARTICLES = 3000;
const WELL_AUTO_SPD = 1.0;
const FOUNTAIN_MS = 50;
const FOUNTAIN_N_MAX = 16;    // particles per burst at intensity 100
const R_DEFAULT = 30;
const R_MIN = 10;
const R_MAX = 120;
const R_STEP = 4;
const FOUNTAIN_HIT_R = 18;   // grab radius for fountain drag

// ─── SNES mode constants ──────────────────────────────────────────────────────
const SNES_PIXEL = 2;
const SNES_BG = '#08002a';

// ─── Pure helpers (no React deps) ─────────────────────────────────────────────

function makeState() {
  return {
    wells: [],
    particles: [],
    paused: false,
    autoMotion: false,
    snesMode: false,
    stars: [],
    nextId: 0,
    dragging: null,     // { well, ox, oy }
    hovered: null,      // well id
    fountain: { x: 0, y: 0, dragging: false, tid: null, intensity: 50 },
    mouseX: 0,
    mouseY: 0,
    canvasW: 0,
    canvasH: 0,
    raf: null,
  };
}

// Hues sampled from the Dutch palette
const DUTCH_HUES = [
   46,  // Sunflower
   38,  // Radiant Yellow
   16,  // Puffins Bill
    3,  // Red Pigment
   74,  // Energos
   68,  // Android Green
  107,  // Pixelated Grass
  168,  // Turkish Aqua
  173,  // Blue Martina
  192,  // Mediterranean Sea
  224,  // Merchant Marine Blue
  229,  // 20000 Leagues Under the Sea
  258,  // Circumorbital Ring
  282,  // Forgotten Purple
  291,  // Lavender Tea
  308,  // Magenta Purple
  328,  // Very Berry
  340,  // Hollyhock
  345,  // Lavender Rose
  355,  // Barbe... (partial swatch)
];

function randomWellHue() {
  return DUTCH_HUES[Math.floor(Math.random() * DUTCH_HUES.length)];
}

function quantizeHue(h) {
  return Math.round(h / 30) * 30 % 360;
}

function makeStars(w, h) {
  const stars = [];
  for (let i = 0; i < 280; i++) {
    stars.push({
      x: Math.floor(Math.random() * w),
      y: Math.floor(Math.random() * h),
      size: Math.random() < 0.75 ? 1 : 2,
      bright: 0.3 + Math.random() * 0.7,
      phase: Math.random() * Math.PI * 2,
    });
  }
  return stars;
}

// ─── SNES Chiptune Engine ─────────────────────────────────────────────────────

const CHIP_BPM = 140;
const CHIP_BEAT = 60 / CHIP_BPM;
const CHIP_EIGHTH = CHIP_BEAT / 2;
const CHIP_BAR = CHIP_BEAT * 4;

// A-minor space theme: 4 bars × 8 eighth notes
const CHIP_MELODY = [
  // Bar 1 – Am
  659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25, 587.33,
  // Bar 2 – Am (higher)
  880.00, 1046.50, 880.00, 783.99, 659.25, 587.33, 523.25, 659.25,
  // Bar 3 – F/C
  698.46, 880.00, 1046.50, 880.00, 698.46, 659.25, 587.33, 523.25,
  // Bar 4 – G → Am resolve
  783.99, 987.77, 1174.66, 987.77, 880.00, 783.99, 659.25, 0,
];

// Bass: 4 bars × 4 quarter notes
const CHIP_BASS = [
  110.00, 164.81, 110.00, 164.81,
  110.00, 164.81, 130.81, 196.00,
   87.31, 130.81,  87.31, 130.81,
   98.00, 146.83,  98.00, 164.81,
];

class SnesMusic {
  constructor() {
    this.actx = null;
    this.master = null;
    this.playing = false;
    this.nextBarTime = 0;
    this.barIdx = 0;
    this.timerId = null;
  }

  _note(freq, t, dur, type = 'square', vol = 0.15) {
    if (!freq || !this.actx) return;
    const osc = this.actx.createOscillator();
    const g = this.actx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + dur * 0.82);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  _kick(t) {
    if (!this.actx) return;
    const osc = this.actx.createOscillator();
    const g = this.actx.createGain();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(0.01, t + 0.22);
    g.gain.setValueAtTime(0.38, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.23);
  }

  _hihat(t) {
    if (!this.actx) return;
    const dur = 0.035;
    const buf = this.actx.createBuffer(1, Math.ceil(this.actx.sampleRate * dur), this.actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = this.actx.createBufferSource();
    src.buffer = buf;
    const filt = this.actx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 9000;
    const g = this.actx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  _scheduleBar(startTime, barIdx) {
    const b = barIdx % 4;
    const mOff = b * 8;
    const bOff = b * 4;

    // Melody – square wave
    for (let i = 0; i < 8; i++) {
      this._note(CHIP_MELODY[mOff + i], startTime + i * CHIP_EIGHTH, CHIP_EIGHTH * 0.88, 'square', 0.10);
    }

    // Bass – triangle wave
    for (let i = 0; i < 4; i++) {
      this._note(CHIP_BASS[bOff + i], startTime + i * CHIP_BEAT, CHIP_BEAT * 0.88, 'triangle', 0.16);
    }

    // Drums: kick on beats 1 & 3
    this._kick(startTime);
    this._kick(startTime + CHIP_BEAT * 2);

    // Hi-hat on every eighth note
    for (let i = 0; i < 8; i++) {
      this._hihat(startTime + i * CHIP_EIGHTH);
    }
  }

  start() {
    if (this.playing) return;
    this.playing = true;
    this.actx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.actx.createGain();
    this.master.gain.value = 0.42;
    this.master.connect(this.actx.destination);
    this.nextBarTime = this.actx.currentTime + 0.05;
    this.barIdx = 0;

    const tick = () => {
      if (!this.playing) return;
      while (this.nextBarTime < this.actx.currentTime + 2.5) {
        this._scheduleBar(this.nextBarTime, this.barIdx++);
        this.nextBarTime += CHIP_BAR;
      }
      this.timerId = setTimeout(tick, 400);
    };
    tick();
  }

  stop() {
    this.playing = false;
    clearTimeout(this.timerId);
    if (this.actx) {
      this.actx.close();
      this.actx = null;
      this.master = null;
    }
  }
}

// Module-level singleton; created once, reused across mode toggles
const snesMusic = new SnesMusic();

// ─── Spawn / physics helpers ──────────────────────────────────────────────────

function spawnBurst(state, x, y, n) {
  for (let i = 0; i < n && state.particles.length < MAX_PARTICLES; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 0.5 + Math.random() * 2.5;
    const off = 8 + Math.random() * 12;
    state.particles.push({
      x: x + Math.cos(a) * off,
      y: y + Math.sin(a) * off,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      life: 280 + Math.random() * 380,
      decay: 0.3 + Math.random() * 0.7,
      hue: 50 + Math.random() * 20,   // warm yellow-white fountain glow
    });
  }
}

function physicsStep(state) {
  // Well auto-motion
  if (state.autoMotion) {
    const W = state.canvasW, H = state.canvasH;
    for (const w of state.wells) {
      if (state.dragging?.well === w) continue;
      if (w.avx === undefined) {
        const a = Math.random() * Math.PI * 2;
        w.avx = Math.cos(a) * WELL_AUTO_SPD;
        w.avy = Math.sin(a) * WELL_AUTO_SPD;
      }
      w.avx += (Math.random() - 0.5) * 0.08;
      w.avy += (Math.random() - 0.5) * 0.08;
      const spd = Math.sqrt(w.avx * w.avx + w.avy * w.avy);
      if (spd > WELL_AUTO_SPD) { w.avx = w.avx / spd * WELL_AUTO_SPD; w.avy = w.avy / spd * WELL_AUTO_SPD; }
      w.x += w.avx;
      w.y += w.avy;
      const m = w.radius + 20;
      if (w.x < m) { w.x = m; w.avx = Math.abs(w.avx); }
      if (w.x > W - m) { w.x = W - m; w.avx = -Math.abs(w.avx); }
      if (w.y < m) { w.y = m; w.avy = Math.abs(w.avy); }
      if (w.y > H - m) { w.y = H - m; w.avy = -Math.abs(w.avy); }
    }
  }

  const pts = state.particles;
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];

    let sumSin = 0, sumCos = 0, totalWeight = 0;

    for (const w of state.wells) {
      const dx = w.x - p.x;
      const dy = w.y - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Color influence: falls off beyond 8× well radius
      if (dist < w.radius * 8) {
        const influence = 1 - dist / (w.radius * 8);
        const rad = (w.hue * Math.PI) / 180;
        sumSin += influence * Math.sin(rad);
        sumCos += influence * Math.cos(rad);
        totalWeight += influence;
      }

      // Gravity only applies within 10× well radius;
      // beyond that, particles drift freely and the screen stays populated
      if (dist > w.radius * 10) continue;

      const core = w.radius * 0.55;
      if (dist < core) {
        if (dist > 0.1) {
          const push = ((core - dist) / core) * 2.5;
          p.vx -= (dx / dist) * push;
          p.vy -= (dy / dist) * push;
        }
        continue;
      }

      const mass = w.radius * w.radius;
      const fd = Math.max(dist, MIN_DIST);
      const f = GC * mass / (fd * fd);
      p.vx += (dx / dist) * f;
      p.vy += (dy / dist) * f;
    }

    // Smoothly shift particle hue toward the blended well color
    if (totalWeight > 0) {
      const targetHue = (Math.atan2(sumSin / totalWeight, sumCos / totalWeight) * 180 / Math.PI + 360) % 360;
      let delta = targetHue - p.hue;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      const t = Math.min(1, totalWeight) * 0.12;
      p.hue = (p.hue + delta * t + 360) % 360;
    }

    p.vx *= DAMPING;
    p.vy *= DAMPING;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) pts.splice(i, 1);
  }
}

// ─── Normal renderer ──────────────────────────────────────────────────────────

function renderFrame(ctx, W, H, state) {
  if (state.snesMode) {
    renderFrameSnes(ctx, W, H, state);
    return;
  }

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Wells — colored glow matching well's hue
  for (const w of state.wells) {
    const active = state.dragging?.well === w || state.hovered === w.id;
    const glowR = w.radius * 2.5;
    const h = w.hue;
    const grd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, glowR);

    if (active) {
      grd.addColorStop(0, `hsla(${h},90%,70%,0.22)`);
      grd.addColorStop(0.45, `hsla(${h},80%,55%,0.10)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grd.addColorStop(0, `hsla(${h},80%,60%,0.10)`);
      grd.addColorStop(0.45, `hsla(${h},70%,45%,0.04)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    }

    ctx.beginPath();
    ctx.arc(w.x, w.y, glowR, 0, Math.PI * 2);
    ctx.fillStyle = grd;
    ctx.fill();

    if (active) {
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.strokeStyle = `hsla(${h},90%,75%,0.5)`;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Particles — soft colored dots that fade as life runs out
  ctx.save();
  for (const p of state.particles) {
    const alpha = Math.min(1, p.life / 80);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `hsl(${p.hue}, 100%, 75%)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Fountain — always rendered; animated ripples when active
  {
    const f = state.fountain;
    const isActive = f.intensity > 0;
    const t = Date.now() / 250;
    ctx.save();

    if (isActive) {
      for (let r = 0; r < 3; r++) {
        const phase = t - r * 0.9;
        const rad = 6 + r * 10 + 4 * Math.sin(phase);
        const alpha = 0.65 * Math.max(0, Math.cos(phase));
        ctx.beginPath();
        ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255,220,60,${alpha})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // Center dot
    ctx.beginPath();
    ctx.arc(f.x, f.y, 4, 0, Math.PI * 2);
    ctx.fillStyle = isActive ? 'rgba(255,200,50,0.85)' : 'rgba(255,255,255,0.18)';
    ctx.fill();

    // Drag ring shown while grabbing
    if (f.dragging) {
      ctx.beginPath();
      ctx.arc(f.x, f.y, FOUNTAIN_HIT_R, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,220,60,0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    ctx.restore();
  }
}

// ─── SNES renderer ────────────────────────────────────────────────────────────

function renderFrameSnes(ctx, W, H, state) {
  // Dark space background
  ctx.fillStyle = SNES_BG;
  ctx.fillRect(0, 0, W, H);

  // Pixel starfield
  const t = Date.now() / 1100;
  for (const star of state.stars) {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t + star.phase));
    ctx.globalAlpha = star.bright * twinkle;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  }
  ctx.globalAlpha = 1;

  // Wells — quantized saturated glow + thick pixel ring
  for (const w of state.wells) {
    const active = state.dragging?.well === w || state.hovered === w.id;
    const h = quantizeHue(w.hue);
    const glowR = w.radius * 2.2;

    const grd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, glowR);
    if (active) {
      grd.addColorStop(0, `hsla(${h},100%,70%,0.32)`);
      grd.addColorStop(0.5, `hsla(${h},100%,55%,0.14)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grd.addColorStop(0, `hsla(${h},100%,62%,0.20)`);
      grd.addColorStop(0.5, `hsla(${h},100%,45%,0.08)`);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.beginPath();
    ctx.arc(w.x, w.y, glowR, 0, Math.PI * 2);
    ctx.fillStyle = grd;
    ctx.fill();

    // Thick pixelated ring
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
    ctx.strokeStyle = `hsl(${h},100%,${active ? 92 : 78}%)`;
    ctx.lineWidth = active ? 4 : 3;
    ctx.setLineDash([SNES_PIXEL * 2, SNES_PIXEL * 2]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bright 4×4 core square
    const cs = SNES_PIXEL * 2;
    ctx.fillStyle = `hsl(${h},100%,96%)`;
    ctx.fillRect(Math.round(w.x) - cs, Math.round(w.y) - cs, cs * 2, cs * 2);
  }

  // Particles — 2×2 pixel blocks snapped to grid
  ctx.save();
  for (const p of state.particles) {
    const alpha = Math.min(1, p.life / 80);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `hsl(${quantizeHue(p.hue)},100%,75%)`;
    ctx.fillRect(
      Math.floor(p.x / SNES_PIXEL) * SNES_PIXEL,
      Math.floor(p.y / SNES_PIXEL) * SNES_PIXEL,
      SNES_PIXEL, SNES_PIXEL,
    );
  }
  ctx.restore();

  // Fountain — blinking pixel cross
  const f = state.fountain;
  const isActive = f.intensity > 0;
  const blink = !isActive || Math.floor(Date.now() / 280) % 2;
  const fpx = Math.round(f.x / SNES_PIXEL) * SNES_PIXEL;
  const fpy = Math.round(f.y / SNES_PIXEL) * SNES_PIXEL;
  ctx.fillStyle = blink
    ? (isActive ? '#ffdc3c' : 'rgba(255,255,255,0.4)')
    : 'rgba(255,255,255,0.15)';
  ctx.fillRect(fpx - 6, fpy - SNES_PIXEL, 12, SNES_PIXEL * 2);   // horizontal
  ctx.fillRect(fpx - SNES_PIXEL, fpy - 6, SNES_PIXEL * 2, 12);   // vertical

  if (f.dragging) {
    ctx.strokeStyle = 'rgba(255,220,60,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(fpx - FOUNTAIN_HIT_R, fpy - FOUNTAIN_HIT_R, FOUNTAIN_HIT_R * 2, FOUNTAIN_HIT_R * 2);
  }
}

// ─── Component ─────────────────────────────────────────────────────────────────

function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

export default function Game() {
  const canvasRef = useRef(null);
  const stRef = useRef(null);
  const ctrlRef = useRef({});
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [intensity, setIntensity] = useState(50);
  const [autoMotion, setAutoMotion] = useState(false);
  const [snesMode, setSnesMode] = useState(false);

  useEffect(() => {
    if (ended) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (!stRef.current) stRef.current = makeState();
    const s = stRef.current;

    // Size canvas to viewport; center fountain on first load
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      s.canvasW = canvas.width;
      s.canvasH = canvas.height;
      if (s.fountain.x === 0 && s.fountain.y === 0) {
        s.fountain.x = canvas.width / 2;
        s.fountain.y = canvas.height / 2;
      }
      if (s.snesMode) s.stars = makeStars(canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Helpers ──────────────────────────────────────────────────────────────
    const wellAt = (x, y) => {
      for (let i = s.wells.length - 1; i >= 0; i--) {
        const w = s.wells[i];
        const dx = x - w.x, dy = y - w.y;
        if (dx * dx + dy * dy <= (w.radius + 6) ** 2) return w;
      }
      return null;
    };

    const startFountainLoop = () => {
      if (s.fountain.tid) clearInterval(s.fountain.tid);
      s.fountain.tid = setInterval(() => {
        if (!s.paused && s.fountain.intensity > 0) {
          const n = Math.max(1, Math.round(s.fountain.intensity / 100 * FOUNTAIN_N_MAX));
          spawnBurst(s, s.fountain.x, s.fountain.y, n);
        }
      }, FOUNTAIN_MS);
    };

    startFountainLoop();

    ctrlRef.current = {
      setIntensity: (v) => { s.fountain.intensity = v; },
      togglePause: () => {
        s.paused = !s.paused;
        setPaused(s.paused);
      },
      toggleAutoMotion: () => {
        s.autoMotion = !s.autoMotion;
        setAutoMotion(s.autoMotion);
      },
      toggleSnesMode: () => {
        const next = !s.snesMode;
        s.snesMode = next;
        if (next) {
          s.stars = makeStars(canvas.width, canvas.height);
          snesMusic.start();
        } else {
          snesMusic.stop();
        }
        setSnesMode(next);
      },
      restart: () => {
        clearInterval(s.fountain.tid);
        s.fountain.tid = null;
        // Stop music; restart always resets to normal mode
        if (s.snesMode) snesMusic.stop();
        const prevIntensity = s.fountain.intensity;
        const fresh = makeState();
        fresh.mouseX = s.mouseX;
        fresh.mouseY = s.mouseY;
        fresh.fountain.x = canvas.width / 2;
        fresh.fountain.y = canvas.height / 2;
        fresh.fountain.intensity = prevIntensity;
        fresh.canvasW = canvas.width;
        fresh.canvasH = canvas.height;
        Object.assign(s, fresh);
        setPaused(false);
        setAutoMotion(false);
        setSnesMode(false);
        startFountainLoop();
      },
    };

    // ── Game loop ─────────────────────────────────────────────────────────────
    const loop = () => {
      if (!s.paused) physicsStep(s);
      renderFrame(ctx, canvas.width, canvas.height, s);
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);

    // ── Canvas / window events ────────────────────────────────────────────────
    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      const { x, y } = toCanvas(e);

      // Check fountain grab first
      const fdx = x - s.fountain.x;
      const fdy = y - s.fountain.y;
      if (fdx * fdx + fdy * fdy <= FOUNTAIN_HIT_R * FOUNTAIN_HIT_R) {
        s.fountain.dragging = true;
        return;
      }

      const w = wellAt(x, y);
      if (w) {
        s.dragging = { well: w, ox: x - w.x, oy: y - w.y };
      } else {
        const nw = { x, y, radius: R_DEFAULT, id: s.nextId++, hue: randomWellHue() };
        s.wells.push(nw);
        s.dragging = { well: nw, ox: 0, oy: 0 };
      }
    };

    const onMouseMove = (e) => {
      const r = canvas.getBoundingClientRect();
      s.mouseX = e.clientX - r.left;
      s.mouseY = e.clientY - r.top;

      if (s.fountain.dragging) {
        s.fountain.x = s.mouseX;
        s.fountain.y = s.mouseY;
      } else if (s.dragging) {
        s.dragging.well.x = s.mouseX - s.dragging.ox;
        s.dragging.well.y = s.mouseY - s.dragging.oy;
      } else {
        s.hovered = wellAt(s.mouseX, s.mouseY)?.id ?? null;
      }

      // Cursor feedback
      const fdx = s.mouseX - s.fountain.x;
      const fdy = s.mouseY - s.fountain.y;
      const overFountain = fdx * fdx + fdy * fdy <= FOUNTAIN_HIT_R * FOUNTAIN_HIT_R;
      const overWell = !overFountain && !!wellAt(s.mouseX, s.mouseY);
      const grabbing = s.fountain.dragging || !!s.dragging;
      canvas.style.cursor = (overFountain || overWell || grabbing) ? 'grab' : 'crosshair';
    };

    const onMouseUp = () => {
      s.dragging = null;
      s.fountain.dragging = false;
    };

    const onWheel = (e) => {
      const { x, y } = toCanvas(e);
      const w = wellAt(x, y);
      if (w) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? R_STEP : -R_STEP;
        w.radius = Math.max(R_MIN, Math.min(R_MAX, w.radius + delta));
      }
    };

    // Right-click removes a well
    const onContextMenu = (e) => {
      e.preventDefault();
      const { x, y } = toCanvas(e);
      const w = wellAt(x, y);
      if (w) s.wells = s.wells.filter(wl => wl.id !== w.id);
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    return () => {
      cancelAnimationFrame(s.raf);
      clearInterval(s.fountain.tid);
      s.fountain.tid = null;
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [ended]);

  // ── React handlers ──────────────────────────────────────────────────────────

  const onIntensityChange = useCallback((e) => {
    const v = Number(e.target.value);
    setIntensity(v);
    ctrlRef.current.setIntensity?.(v);
  }, []);

  const onPause = useCallback(() => {
    ctrlRef.current.togglePause?.();
  }, []);

  const onAutoMotion = useCallback(() => {
    ctrlRef.current.toggleAutoMotion?.();
  }, []);

  const onSnesMode = useCallback(() => {
    ctrlRef.current.toggleSnesMode?.();
  }, []);

  const onRestart = useCallback(() => {
    ctrlRef.current.restart?.();
  }, []);

  const onQuit = useCallback(() => {
    const s = stRef.current;
    if (s) {
      clearInterval(s.fountain.tid);
      cancelAnimationFrame(s.raf);
      if (s.snesMode) snesMusic.stop();
    }
    setEnded(true);
  }, []);

  const onPlayAgain = useCallback(() => {
    stRef.current = null;
    setEnded(false);
    setPaused(false);
    setSnesMode(false);
  }, []);

  // ── Derived class names ─────────────────────────────────────────────────────

  const sn = snesMode;
  const rootCls   = cx(styles.root,        sn && styles.snesRoot);
  const hintCls   = cx(styles.hint,        sn && styles.snesHint);
  const tbCls     = cx(styles.toolbar,     sn && styles.snesToolbar);
  const lblCls    = cx(styles.sliderLabel, sn && styles.snesSliderLabel);
  const valCls    = cx(styles.sliderValue, sn && styles.snesSliderValue);
  const sldCls    = cx(styles.slider,      sn && styles.snesSlider);
  const sepCls    = cx(styles.sep,         sn && styles.snesSep);
  const btnCls    = cx(styles.btn,         sn && styles.snesBtn);
  const quitCls   = cx(styles.btn,         styles.btnQuit, sn && styles.snesBtn, sn && styles.snsBtnQuit);
  const amoCls    = cx(styles.btn, sn && styles.snesBtn, autoMotion && (sn ? styles.snsBtnActive : styles.btnActive));
  const snsBtnCls = cx(styles.btn, sn && styles.snesBtn, sn && styles.snsBtnActive);

  // ── End screen ──────────────────────────────────────────────────────────────

  if (ended) {
    return (
      <div className={styles.endScreen}>
        <div className={styles.endCard}>
          <h1>Thanks for playing</h1>
          <p>Gravity is beautiful.</p>
          <button className={styles.btnPlayAgain} onClick={onPlayAgain}>
            Play Again
          </button>
        </div>
      </div>
    );
  }

  // ── Game screen ─────────────────────────────────────────────────────────────

  return (
    <div className={rootCls}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <p className={hintCls}>
        Click to place wells &nbsp;·&nbsp; Drag fountain &nbsp;·&nbsp; Scroll to resize &nbsp;·&nbsp; Right-click to remove
      </p>
      <div className={tbCls}>
        <div className={styles.sliderWrapper}>
          <span className={lblCls}>Intensity</span>
          <input
            type="range"
            min="0"
            max="100"
            value={intensity}
            onChange={onIntensityChange}
            className={sldCls}
          />
          <span className={valCls}>{intensity}</span>
        </div>
        <div className={sepCls} />
        <button
          className={amoCls}
          onClick={onAutoMotion}
          title={autoMotion ? 'Manual wells' : 'Auto-move wells'}
        >
          ⊙
        </button>
        <button
          className={snsBtnCls}
          onClick={onSnesMode}
          title={snesMode ? 'Exit SNES mode' : 'SNES mode'}
        >
          SFC
        </button>
        <button
          className={btnCls}
          onClick={onPause}
          title={paused ? 'Resume' : 'Pause'}
        >
          {paused ? '▶' : '⏸'}
        </button>
        <button className={btnCls} onClick={onRestart} title="Restart">
          ↺
        </button>
        <button className={quitCls} onClick={onQuit} title="Quit">
          ✕
        </button>
      </div>
    </div>
  );
}
