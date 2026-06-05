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
const FOUNTAIN_N_MAX = 16;
const R_DEFAULT = 30;
const R_MIN = 10;
const R_MAX = 120;
const R_STEP = 4;
const FOUNTAIN_HIT_R = 18;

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
    dragging: null,
    hovered: null,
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
   46,  38,  16,   3,  74,  68, 107, 168,
  173, 192, 224, 229, 258, 282, 291, 308,
  328, 340, 345, 355,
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

const CHIP_MELODY = [
  659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25, 587.33,
  880.00, 1046.50, 880.00, 783.99, 659.25, 587.33, 523.25, 659.25,
  698.46, 880.00, 1046.50, 880.00, 698.46, 659.25, 587.33, 523.25,
  783.99, 987.77, 1174.66, 987.77, 880.00, 783.99, 659.25, 0,
];
const CHIP_BASS = [
  110.00, 164.81, 110.00, 164.81,
  110.00, 164.81, 130.81, 196.00,
   87.31, 130.81,  87.31, 130.81,
   98.00, 146.83,  98.00, 164.81,
];

class SnesMusic {
  constructor() {
    this.actx = null; this.master = null;
    this.playing = false; this.nextBarTime = 0;
    this.barIdx = 0; this.timerId = null;
  }
  _note(freq, t, dur, type = 'square', vol = 0.15) {
    if (!freq || !this.actx) return;
    const osc = this.actx.createOscillator();
    const g = this.actx.createGain();
    osc.type = type; osc.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.006);
    g.gain.setValueAtTime(vol, t + dur * 0.82);
    g.gain.linearRampToValueAtTime(0, t + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.01);
  }
  _kick(t) {
    if (!this.actx) return;
    const osc = this.actx.createOscillator();
    const g = this.actx.createGain();
    osc.frequency.setValueAtTime(160, t);
    osc.frequency.exponentialRampToValueAtTime(0.01, t + 0.22);
    g.gain.setValueAtTime(0.38, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + 0.23);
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
    filt.type = 'highpass'; filt.frequency.value = 9000;
    const g = this.actx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.01);
  }
  _scheduleBar(startTime, barIdx) {
    const b = barIdx % 4;
    for (let i = 0; i < 8; i++)
      this._note(CHIP_MELODY[b*8+i], startTime+i*CHIP_EIGHTH, CHIP_EIGHTH*0.88, 'square', 0.10);
    for (let i = 0; i < 4; i++)
      this._note(CHIP_BASS[b*4+i], startTime+i*CHIP_BEAT, CHIP_BEAT*0.88, 'triangle', 0.16);
    this._kick(startTime);
    this._kick(startTime + CHIP_BEAT * 2);
    for (let i = 0; i < 8; i++) this._hihat(startTime + i * CHIP_EIGHTH);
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
    if (this.actx) { this.actx.close(); this.actx = null; this.master = null; }
  }
}

// ─── Ambient Space Audio ──────────────────────────────────────────────────────

// Maps hue to a harmonic frequency in a pentatonic scale (all wells sound good together)
function hueToFreq(hue) {
  // Major pentatonic ratios over A2 (110 Hz)
  const ratios = [1, 9/8, 5/4, 3/2, 5/3, 2];
  return 110 * ratios[Math.floor(hue / 60) % ratios.length];
}

class AmbientSound {
  constructor() {
    this.actx = null;
    this.master = null;
    this.running = false;
    this.wellNodes = new Map();
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.actx = new (window.AudioContext || window.webkitAudioContext)();

    this.master = this.actx.createGain();
    this.master.gain.value = 0.28;
    this.master.connect(this.actx.destination);

    // Bass drone: two slightly detuned sine waves for that deep-space throb
    [55, 55.4].forEach((freq, i) => {
      const osc = this.actx.createOscillator();
      const g = this.actx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      g.gain.value = 0.13;
      osc.connect(g); g.connect(this.master);
      osc.start();
      if (i === 0) { this._droneOsc = osc; this._droneGain = g; }
      else { this._droneOsc2 = osc; this._droneGain2 = g; }
    });

    // Slow LFO that breathes the drone volume
    const lfo = this.actx.createOscillator();
    const lfoAmp = this.actx.createGain();
    lfo.type = 'sine'; lfo.frequency.value = 0.07;
    lfoAmp.gain.value = 0.05;
    lfo.connect(lfoAmp);
    lfoAmp.connect(this._droneGain.gain);
    lfoAmp.connect(this._droneGain2.gain);
    lfo.start();
    this._lfo = lfo;
  }

  syncWells(wells) {
    if (!this.running || !this.actx) return;
    const now = this.actx.currentTime;
    const activeIds = new Set(wells.map(w => w.id));

    // Fade out and remove nodes for deleted wells
    for (const [id, node] of this.wellNodes) {
      if (!activeIds.has(id)) {
        node.gain.gain.setTargetAtTime(0, now, 0.8);
        setTimeout(() => {
          try { node.osc.stop(); node.osc.disconnect(); node.gain.disconnect(); } catch (_) {}
          this.wellNodes.delete(id);
        }, 3000);
      }
    }

    // Fade in new wells
    for (const w of wells) {
      if (this.wellNodes.has(w.id)) continue;
      const osc = this.actx.createOscillator();
      const g = this.actx.createGain();
      osc.type = 'sine';
      osc.frequency.value = hueToFreq(w.hue);
      g.gain.value = 0;
      g.gain.setTargetAtTime(0.045, now, 1.2);
      osc.connect(g); g.connect(this.master);
      osc.start();
      this.wellNodes.set(w.id, { osc, gain: g });
    }
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    for (const node of this.wellNodes.values()) {
      try { node.osc.stop(); } catch (_) {}
    }
    this.wellNodes.clear();
    try { this._droneOsc.stop(); this._droneOsc2.stop(); this._lfo.stop(); } catch (_) {}
    if (this.actx) { this.actx.close(); this.actx = null; }
  }
}

// Module-level singletons
const snesMusic = new SnesMusic();
const ambientSound = new AmbientSound();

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
      hue: 50 + Math.random() * 20,
    });
  }
}

function physicsStep(state) {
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
      if (spd > WELL_AUTO_SPD) { w.avx = w.avx/spd*WELL_AUTO_SPD; w.avy = w.avy/spd*WELL_AUTO_SPD; }
      w.x += w.avx; w.y += w.avy;
      const m = w.radius + 20;
      if (w.x < m) { w.x = m; w.avx = Math.abs(w.avx); }
      if (w.x > W-m) { w.x = W-m; w.avx = -Math.abs(w.avx); }
      if (w.y < m) { w.y = m; w.avy = Math.abs(w.avy); }
      if (w.y > H-m) { w.y = H-m; w.avy = -Math.abs(w.avy); }
    }
  }

  const pts = state.particles;
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    let sumSin = 0, sumCos = 0, totalWeight = 0;

    for (const w of state.wells) {
      const dx = w.x - p.x, dy = w.y - p.y;
      const dist = Math.sqrt(dx*dx + dy*dy);

      if (dist < w.radius * 8) {
        const influence = 1 - dist / (w.radius * 8);
        const rad = (w.hue * Math.PI) / 180;
        sumSin += influence * Math.sin(rad);
        sumCos += influence * Math.cos(rad);
        totalWeight += influence;
      }

      if (dist > w.radius * 10) continue;
      const core = w.radius * 0.55;
      if (dist < core) {
        if (dist > 0.1) {
          const push = ((core - dist) / core) * 2.5;
          p.vx -= (dx/dist)*push; p.vy -= (dy/dist)*push;
        }
        continue;
      }
      const mass = w.radius * w.radius;
      const fd = Math.max(dist, MIN_DIST);
      const f = GC * mass / (fd * fd);
      p.vx += (dx/dist)*f; p.vy += (dy/dist)*f;
    }

    if (totalWeight > 0) {
      const targetHue = (Math.atan2(sumSin/totalWeight, sumCos/totalWeight)*180/Math.PI + 360) % 360;
      let delta = targetHue - p.hue;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      p.hue = (p.hue + delta * Math.min(1,totalWeight) * 0.12 + 360) % 360;
    }

    p.vx *= DAMPING; p.vy *= DAMPING;
    p.x += p.vx; p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) pts.splice(i, 1);
  }
}

// ─── Cosmic Nebula renderer (default "amazing" mode) ──────────────────────────

function renderFrame(ctx, W, H, state) {
  if (state.snesMode) { renderFrameSnes(ctx, W, H, state); return; }

  const now = Date.now() / 1000;

  // ── Fade (creates flowing particle trails instead of hard wipe) ────────────
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#000508';
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // ── Slow-breathing nebula colour field in the background ───────────────────
  const nx = W * 0.5 + Math.cos(now / 13) * W * 0.12;
  const ny = H * 0.5 + Math.sin(now / 17) * H * 0.09;
  const nbGrd = ctx.createRadialGradient(nx, ny, 0, W/2, H/2, Math.max(W,H) * 0.65);
  nbGrd.addColorStop(0, 'rgba(12, 0, 32, 0.045)');
  nbGrd.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = nbGrd;
  ctx.fillRect(0, 0, W, H);

  // ── Wells ──────────────────────────────────────────────────────────────────
  for (const w of state.wells) {
    const active = state.dragging?.well === w || state.hovered === w.id;
    const h = w.hue;
    const pulse = 0.5 + 0.5 * Math.sin(now * 1.8 + w.id * 1.3);

    // 1 · Outer nebula halo — large, gossamer
    const haloR = w.radius * 5.5;
    const hGrd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, haloR);
    hGrd.addColorStop(0, `hsla(${h},85%,55%,0.09)`);
    hGrd.addColorStop(0.4, `hsla(${h},75%,40%,0.03)`);
    hGrd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(w.x, w.y, haloR, 0, Math.PI*2);
    ctx.fillStyle = hGrd; ctx.fill();

    // 2 · Expanding gravity-wave rings (only when fountain is emitting)
    if (state.fountain.intensity > 0) {
      for (let wave = 0; wave < 3; wave++) {
        const phase = (now * 0.36 + wave * 0.33) % 1;
        const waveR = w.radius + phase * w.radius * 8;
        const wA = 0.055 * (1 - phase);
        ctx.beginPath(); ctx.arc(w.x, w.y, waveR, 0, Math.PI*2);
        ctx.strokeStyle = `hsla(${h},90%,70%,${wA})`;
        ctx.lineWidth = 1; ctx.stroke();
      }
    }

    // 3 · Diffraction spikes — slow-rotating starlight bloom
    for (let s = 0; s < 6; s++) {
      const angle = (s / 6) * Math.PI + now * 0.04;
      const len = w.radius * (active ? 4.5 : 3.0);
      const x1 = w.x - Math.cos(angle)*len, y1 = w.y - Math.sin(angle)*len;
      const x2 = w.x + Math.cos(angle)*len, y2 = w.y + Math.sin(angle)*len;
      const sg = ctx.createLinearGradient(x1, y1, x2, y2);
      const sa = active ? 0.13 : 0.06;
      sg.addColorStop(0, 'rgba(0,0,0,0)');
      sg.addColorStop(0.5, `hsla(${h},100%,88%,${sa})`);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2);
      ctx.strokeStyle = sg; ctx.lineWidth = active ? 2 : 1; ctx.stroke();
    }

    // 4 · Rotating accretion-disk ellipses
    ctx.save(); ctx.translate(w.x, w.y);
    for (let ring = 0; ring < 3; ring++) {
      const angle = now * (0.32 + ring * 0.21) + ring * Math.PI * 0.55;
      const ringR = w.radius * (0.72 + ring * 0.28);
      const flat  = 0.17 + ring * 0.11;
      const rA    = (active ? 0.13 : 0.07) - ring * 0.02;
      ctx.save(); ctx.rotate(angle); ctx.scale(1, flat);
      ctx.beginPath(); ctx.arc(0, 0, ringR, 0, Math.PI*2);
      ctx.strokeStyle = `hsla(${h},95%,72%,${rA})`;
      ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
    ctx.restore();

    // 5 · Pulsing corona
    const coronaR = w.radius * (1.1 + pulse * 0.28);
    const cGrd = ctx.createRadialGradient(w.x, w.y, w.radius * 0.4, w.x, w.y, coronaR);
    cGrd.addColorStop(0, `hsla(${h},100%,80%,${0.12 + pulse*0.10})`);
    cGrd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(w.x, w.y, coronaR, 0, Math.PI*2);
    ctx.fillStyle = cGrd; ctx.fill();

    // 6 · Active indicator ring
    if (active) {
      ctx.beginPath(); ctx.arc(w.x, w.y, w.radius, 0, Math.PI*2);
      ctx.strokeStyle = `hsla(${h},100%,82%,0.5)`;
      ctx.lineWidth = 1.5; ctx.setLineDash([4,5]); ctx.stroke(); ctx.setLineDash([]);
    }

    // 7 · Hot stellar core — bright centre that makes each well feel alive
    const coreR = Math.max(3, w.radius * 0.14);
    const starGrd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, coreR * 3);
    starGrd.addColorStop(0,   `hsla(${h+20},100%,98%,0.95)`);
    starGrd.addColorStop(0.3, `hsla(${h},100%,82%,0.60)`);
    starGrd.addColorStop(0.8, `hsla(${h},90%,60%,0.15)`);
    starGrd.addColorStop(1,   'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(w.x, w.y, coreR*3, 0, Math.PI*2);
    ctx.fillStyle = starGrd; ctx.fill();
  }

  // ── Particles — additive blending turns density into natural glow ──────────
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const p of state.particles) {
    const alpha = Math.min(1, p.life / 60);
    const spd   = Math.sqrt(p.vx*p.vx + p.vy*p.vy);
    const r     = 0.85 + Math.min(spd * 0.22, 1.8);

    // Soft halo (drawn for every 4th particle for bloom without overdraw cost)
    if ((p.life | 0) % 4 === 0) {
      ctx.globalAlpha = alpha * 0.10;
      ctx.fillStyle = `hsl(${p.hue},88%,62%)`;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 5, 0, Math.PI*2); ctx.fill();
    }

    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = `hsl(${p.hue},100%,76%)`;
    ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI*2); ctx.fill();
  }
  ctx.restore();

  // ── Fountain ───────────────────────────────────────────────────────────────
  {
    const f = state.fountain;
    const isActive = f.intensity > 0;
    ctx.save();

    if (isActive) {
      const t4 = now * 4.2;
      for (let ring = 0; ring < 4; ring++) {
        const phase = t4 - ring * 1.05;
        const rad   = 6 + ring * 10 + 5 * Math.sin(phase);
        const alpha = 0.6 * Math.max(0, Math.cos(phase));
        ctx.beginPath(); ctx.arc(f.x, f.y, rad, 0, Math.PI*2);
        ctx.strokeStyle = `rgba(255,210,50,${alpha})`;
        ctx.lineWidth = 1.5; ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = 'lighter';
    const fGrd = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 12);
    fGrd.addColorStop(0, isActive ? 'rgba(255,195,50,0.88)' : 'rgba(180,180,220,0.20)');
    fGrd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fGrd;
    ctx.beginPath(); ctx.arc(f.x, f.y, 12, 0, Math.PI*2); ctx.fill();

    if (f.dragging) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.beginPath(); ctx.arc(f.x, f.y, FOUNTAIN_HIT_R, 0, Math.PI*2);
      ctx.strokeStyle = 'rgba(255,220,60,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
  }

  // ── Vignette — telescope-lens frame ───────────────────────────────────────
  const vig = ctx.createRadialGradient(W/2, H/2, Math.min(W,H)*0.25, W/2, H/2, Math.max(W,H)*0.73);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.66)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, W, H);
}

// ─── SNES renderer ────────────────────────────────────────────────────────────

function renderFrameSnes(ctx, W, H, state) {
  ctx.fillStyle = SNES_BG; ctx.fillRect(0, 0, W, H);

  const t = Date.now() / 1100;
  for (const star of state.stars) {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t + star.phase));
    ctx.globalAlpha = star.bright * twinkle;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  }
  ctx.globalAlpha = 1;

  for (const w of state.wells) {
    const active = state.dragging?.well === w || state.hovered === w.id;
    const h = quantizeHue(w.hue);
    const glowR = w.radius * 2.2;
    const grd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, glowR);
    if (active) {
      grd.addColorStop(0, `hsla(${h},100%,70%,0.32)`);
      grd.addColorStop(0.5, `hsla(${h},100%,55%,0.14)`);
    } else {
      grd.addColorStop(0, `hsla(${h},100%,62%,0.20)`);
      grd.addColorStop(0.5, `hsla(${h},100%,45%,0.08)`);
    }
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath(); ctx.arc(w.x, w.y, glowR, 0, Math.PI*2);
    ctx.fillStyle = grd; ctx.fill();

    ctx.beginPath(); ctx.arc(w.x, w.y, w.radius, 0, Math.PI*2);
    ctx.strokeStyle = `hsl(${h},100%,${active?92:78}%)`;
    ctx.lineWidth = active ? 4 : 3;
    ctx.setLineDash([SNES_PIXEL*2, SNES_PIXEL*2]); ctx.stroke(); ctx.setLineDash([]);

    const cs = SNES_PIXEL * 2;
    ctx.fillStyle = `hsl(${h},100%,96%)`;
    ctx.fillRect(Math.round(w.x)-cs, Math.round(w.y)-cs, cs*2, cs*2);
  }

  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (const p of state.particles) {
    const alpha = Math.min(1, p.life / 80);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `hsl(${quantizeHue(p.hue)},100%,75%)`;
    ctx.fillRect(
      Math.floor(p.x/SNES_PIXEL)*SNES_PIXEL,
      Math.floor(p.y/SNES_PIXEL)*SNES_PIXEL,
      SNES_PIXEL, SNES_PIXEL,
    );
  }
  ctx.restore();

  const f = state.fountain;
  const isActive = f.intensity > 0;
  const blink = !isActive || Math.floor(Date.now()/280) % 2;
  const fpx = Math.round(f.x/SNES_PIXEL)*SNES_PIXEL;
  const fpy = Math.round(f.y/SNES_PIXEL)*SNES_PIXEL;
  ctx.fillStyle = blink ? (isActive?'#ffdc3c':'rgba(255,255,255,0.4)') : 'rgba(255,255,255,0.15)';
  ctx.fillRect(fpx-6, fpy-SNES_PIXEL, 12, SNES_PIXEL*2);
  ctx.fillRect(fpx-SNES_PIXEL, fpy-6, SNES_PIXEL*2, 12);
  if (f.dragging) {
    ctx.strokeStyle='rgba(255,220,60,0.55)'; ctx.lineWidth=1;
    ctx.strokeRect(fpx-FOUNTAIN_HIT_R, fpy-FOUNTAIN_HIT_R, FOUNTAIN_HIT_R*2, FOUNTAIN_HIT_R*2);
  }
}

// ─── Component ─────────────────────────────────────────────────────────────────

function cx(...classes) {
  return classes.filter(Boolean).join(' ');
}

export default function Game() {
  const canvasRef   = useRef(null);
  const stRef       = useRef(null);
  const ctrlRef     = useRef({});
  const ambientRef  = useRef({ started: false });
  const [paused,     setPaused]     = useState(false);
  const [ended,      setEnded]      = useState(false);
  const [intensity,  setIntensity]  = useState(50);
  const [autoMotion, setAutoMotion] = useState(false);
  const [snesMode,   setSnesMode]   = useState(false);

  useEffect(() => {
    if (ended) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (!stRef.current) stRef.current = makeState();
    const s = stRef.current;

    const resize = () => {
      canvas.width  = window.innerWidth;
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

    const wellAt = (x, y) => {
      for (let i = s.wells.length - 1; i >= 0; i--) {
        const w = s.wells[i];
        const dx = x - w.x, dy = y - w.y;
        if (dx*dx + dy*dy <= (w.radius+6)**2) return w;
      }
      return null;
    };

    const startFountainLoop = () => {
      if (s.fountain.tid) clearInterval(s.fountain.tid);
      s.fountain.tid = setInterval(() => {
        if (!s.paused && s.fountain.intensity > 0) {
          const n = Math.max(1, Math.round(s.fountain.intensity/100*FOUNTAIN_N_MAX));
          spawnBurst(s, s.fountain.x, s.fountain.y, n);
        }
      }, FOUNTAIN_MS);
    };
    startFountainLoop();

    ctrlRef.current = {
      setIntensity: (v) => { s.fountain.intensity = v; },
      togglePause: () => { s.paused = !s.paused; setPaused(s.paused); },
      toggleAutoMotion: () => { s.autoMotion = !s.autoMotion; setAutoMotion(s.autoMotion); },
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
        if (s.snesMode) snesMusic.stop();
        const prevIntensity = s.fountain.intensity;
        const fresh = makeState();
        fresh.mouseX = s.mouseX; fresh.mouseY = s.mouseY;
        fresh.fountain.x = canvas.width / 2;
        fresh.fountain.y = canvas.height / 2;
        fresh.fountain.intensity = prevIntensity;
        fresh.canvasW = canvas.width; fresh.canvasH = canvas.height;
        Object.assign(s, fresh);
        setPaused(false); setAutoMotion(false); setSnesMode(false);
        startFountainLoop();
      },
    };

    const loop = () => {
      if (!s.paused) physicsStep(s);
      renderFrame(ctx, canvas.width, canvas.height, s);
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);

    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const startAmbient = () => {
      if (!ambientRef.current.started && !s.snesMode) {
        ambientSound.start();
        ambientRef.current.started = true;
      }
    };

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      startAmbient();
      const { x, y } = toCanvas(e);
      const fdx = x - s.fountain.x, fdy = y - s.fountain.y;
      if (fdx*fdx + fdy*fdy <= FOUNTAIN_HIT_R*FOUNTAIN_HIT_R) {
        s.fountain.dragging = true; return;
      }
      const w = wellAt(x, y);
      if (w) {
        s.dragging = { well: w, ox: x-w.x, oy: y-w.y };
      } else {
        const nw = { x, y, radius: R_DEFAULT, id: s.nextId++, hue: randomWellHue() };
        s.wells.push(nw);
        s.dragging = { well: nw, ox: 0, oy: 0 };
        // Notify ambient audio of new well
        if (ambientRef.current.started) ambientSound.syncWells(s.wells);
      }
    };

    const onMouseMove = (e) => {
      const r = canvas.getBoundingClientRect();
      s.mouseX = e.clientX - r.left;
      s.mouseY = e.clientY - r.top;
      if (s.fountain.dragging) {
        s.fountain.x = s.mouseX; s.fountain.y = s.mouseY;
      } else if (s.dragging) {
        s.dragging.well.x = s.mouseX - s.dragging.ox;
        s.dragging.well.y = s.mouseY - s.dragging.oy;
      } else {
        s.hovered = wellAt(s.mouseX, s.mouseY)?.id ?? null;
      }
      const fdx = s.mouseX - s.fountain.x, fdy = s.mouseY - s.fountain.y;
      const overFountain = fdx*fdx + fdy*fdy <= FOUNTAIN_HIT_R*FOUNTAIN_HIT_R;
      const overWell = !overFountain && !!wellAt(s.mouseX, s.mouseY);
      const grabbing = s.fountain.dragging || !!s.dragging;
      canvas.style.cursor = (overFountain || overWell || grabbing) ? 'grab' : 'crosshair';
    };

    const onMouseUp = () => { s.dragging = null; s.fountain.dragging = false; };

    const onWheel = (e) => {
      const { x, y } = toCanvas(e);
      const w = wellAt(x, y);
      if (w) {
        e.preventDefault();
        w.radius = Math.max(R_MIN, Math.min(R_MAX, w.radius + (e.deltaY < 0 ? R_STEP : -R_STEP)));
      }
    };

    const onContextMenu = (e) => {
      e.preventDefault();
      const { x, y } = toCanvas(e);
      const w = wellAt(x, y);
      if (w) {
        s.wells = s.wells.filter(wl => wl.id !== w.id);
        if (ambientRef.current.started) ambientSound.syncWells(s.wells);
      }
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

  const onIntensityChange = useCallback((e) => {
    const v = Number(e.target.value);
    setIntensity(v); ctrlRef.current.setIntensity?.(v);
  }, []);
  const onPause      = useCallback(() => ctrlRef.current.togglePause?.(), []);
  const onAutoMotion = useCallback(() => ctrlRef.current.toggleAutoMotion?.(), []);
  const onSnesMode   = useCallback(() => ctrlRef.current.toggleSnesMode?.(), []);
  const onRestart    = useCallback(() => ctrlRef.current.restart?.(), []);

  const onQuit = useCallback(() => {
    const s = stRef.current;
    if (s) {
      clearInterval(s.fountain.tid);
      cancelAnimationFrame(s.raf);
      if (s.snesMode) snesMusic.stop();
    }
    ambientSound.stop();
    ambientRef.current.started = false;
    setEnded(true);
  }, []);

  const onPlayAgain = useCallback(() => {
    stRef.current = null;
    setEnded(false); setPaused(false); setSnesMode(false);
  }, []);

  const sn = snesMode;
  const rootCls   = cx(styles.root,        sn && styles.snesRoot);
  const hintCls   = cx(styles.hint,        sn && styles.snesHint);
  const tbCls     = cx(styles.toolbar,     sn && styles.snesToolbar);
  const lblCls    = cx(styles.sliderLabel, sn && styles.snesSliderLabel);
  const valCls    = cx(styles.sliderValue, sn && styles.snesSliderValue);
  const sldCls    = cx(styles.slider,      sn && styles.snesSlider);
  const sepCls    = cx(styles.sep,         sn && styles.snesSep);
  const btnCls    = cx(styles.btn,         sn && styles.snesBtn);
  const quitCls   = cx(styles.btn, styles.btnQuit, sn && styles.snesBtn, sn && styles.snsBtnQuit);
  const amoCls    = cx(styles.btn, sn && styles.snesBtn, autoMotion && (sn ? styles.snsBtnActive : styles.btnActive));
  const snsBtnCls = cx(styles.btn, sn && styles.snesBtn, sn && styles.snsBtnActive);

  if (ended) {
    return (
      <div className={styles.endScreen}>
        <div className={styles.endCard}>
          <h1>Thanks for playing</h1>
          <p>Gravity is beautiful.</p>
          <button className={styles.btnPlayAgain} onClick={onPlayAgain}>Play Again</button>
        </div>
      </div>
    );
  }

  return (
    <div className={rootCls}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <p className={hintCls}>
        Click to place wells &nbsp;·&nbsp; Drag fountain &nbsp;·&nbsp; Scroll to resize &nbsp;·&nbsp; Right-click to remove
      </p>
      <div className={tbCls}>
        <div className={styles.sliderWrapper}>
          <span className={lblCls}>Intensity</span>
          <input type="range" min="0" max="100" value={intensity}
            onChange={onIntensityChange} className={sldCls} />
          <span className={valCls}>{intensity}</span>
        </div>
        <div className={sepCls} />
        <button className={amoCls} onClick={onAutoMotion}
          title={autoMotion ? 'Manual wells' : 'Auto-move wells'}>⊙</button>
        <button className={snsBtnCls} onClick={onSnesMode}
          title={snesMode ? 'Exit SNES mode' : 'SNES mode'}>SFC</button>
        <button className={btnCls} onClick={onPause} title={paused ? 'Resume' : 'Pause'}>
          {paused ? '▶' : '⏸'}
        </button>
        <button className={btnCls} onClick={onRestart} title="Restart">↺</button>
        <button className={quitCls} onClick={onQuit} title="Quit">✕</button>
      </div>
    </div>
  );
}
