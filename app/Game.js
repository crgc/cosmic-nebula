'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import styles from './game.module.css';

// ─── Physics constants ────────────────────────────────────────────────────────
const GC = 0.4;
const DAMPING = 0.995;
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

// ─── Pure helpers (no React deps) ─────────────────────────────────────────────

function makeState() {
  return {
    wells: [],
    particles: [],
    paused: false,
    autoMotion: false,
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
    let maxOrbitInfluence = 0;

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

      // Gravity and damping only apply within 6× well radius;
      // beyond that, particles drift freely and the screen stays populated
      const gravRange = w.radius * 6;
      if (dist > gravRange) continue;

      const orbitInfluence = 1 - dist / gravRange;
      if (orbitInfluence > maxOrbitInfluence) maxOrbitInfluence = orbitInfluence;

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

    // Extra damping when orbiting a well; leaves fountain burst speed untouched
    const damp = DAMPING * (1 - maxOrbitInfluence * 0.006);
    p.vx *= damp;
    p.vy *= damp;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) pts.splice(i, 1);
  }
}

function renderFrame(ctx, W, H, state) {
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

// ─── Component ─────────────────────────────────────────────────────────────────

export default function Game() {
  const canvasRef = useRef(null);
  const stRef = useRef(null);
  const ctrlRef = useRef({});
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [intensity, setIntensity] = useState(50);
  const [autoMotion, setAutoMotion] = useState(false);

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
      restart: () => {
        clearInterval(s.fountain.tid);
        s.fountain.tid = null;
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

  const onRestart = useCallback(() => {
    ctrlRef.current.restart?.();
  }, []);

  const onQuit = useCallback(() => {
    const s = stRef.current;
    if (s) {
      clearInterval(s.fountain.tid);
      cancelAnimationFrame(s.raf);
    }
    setEnded(true);
  }, []);

  const onPlayAgain = useCallback(() => {
    stRef.current = null;
    setEnded(false);
    setPaused(false);
  }, []);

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
    <div className={styles.root}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <p className={styles.hint}>
        Click to place wells &nbsp;·&nbsp; Drag fountain &nbsp;·&nbsp; Scroll to resize &nbsp;·&nbsp; Right-click to remove
      </p>
      <div className={styles.toolbar}>
        <div className={styles.sliderWrapper}>
          <span className={styles.sliderLabel}>Intensity</span>
          <input
            type="range"
            min="0"
            max="100"
            value={intensity}
            onChange={onIntensityChange}
            className={styles.slider}
          />
          <span className={styles.sliderValue}>{intensity}</span>
        </div>
        <div className={styles.sep} />
        <button
          className={`${styles.btn} ${autoMotion ? styles.btnActive : ''}`}
          onClick={onAutoMotion}
          title={autoMotion ? 'Manual wells' : 'Auto-move wells'}
        >
          ⊙
        </button>
        <button
          className={styles.btn}
          onClick={onPause}
          title={paused ? 'Resume' : 'Pause'}
        >
          {paused ? '▶' : '⏸'}
        </button>
        <button className={styles.btn} onClick={onRestart} title="Restart">
          ↺
        </button>
        <button className={`${styles.btn} ${styles.btnQuit}`} onClick={onQuit} title="Quit">
          ✕
        </button>
      </div>
    </div>
  );
}
