'use client';

import { useRef, useEffect, useState, useCallback } from 'react';
import styles from './game.module.css';

// ─── Physics constants ────────────────────────────────────────────────────────
const GC = 0.4;           // gravitational constant
const DAMPING = 0.995;    // velocity decay per frame
const MIN_DIST = 15;      // closest distance used in force calc (avoids singularity)
const MAX_PARTICLES = 2000;
const FOUNTAIN_MS = 50;   // ms between particle bursts while button held
const FOUNTAIN_N = 8;     // particles per burst
const R_DEFAULT = 30;     // new-well radius
const R_MIN = 10;
const R_MAX = 120;
const R_STEP = 4;         // radius change per scroll tick

// ─── Pure helpers (no React deps) ─────────────────────────────────────────────

function makeState() {
  return {
    wells: [],
    particles: [],
    paused: false,
    nextId: 0,
    dragging: null,   // { well, ox, oy }
    hovered: null,    // well id
    fountain: { active: false, x: 0, y: 0, tid: null },
    mouseX: 0,
    mouseY: 0,
    raf: null,
  };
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
    });
  }
}

function physicsStep(state) {
  const pts = state.particles;
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];

    for (const w of state.wells) {
      const dx = w.x - p.x;
      const dy = w.y - p.y;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Core repulsion — prevents wells from swallowing particles
      const core = w.radius * 0.4;
      if (dist < core) {
        if (dist > 0.1) {
          const push = ((core - dist) / core) * 1.5;
          p.vx -= (dx / dist) * push;
          p.vy -= (dy / dist) * push;
        }
        continue;
      }

      // Newtonian gravity: F ∝ mass / r²  where mass ∝ radius²
      const mass = w.radius * w.radius;
      const fd = Math.max(dist, MIN_DIST);
      const f = GC * mass / (fd * fd);
      p.vx += (dx / dist) * f;
      p.vy += (dy / dist) * f;
    }

    p.vx *= DAMPING;
    p.vy *= DAMPING;
    p.x += p.vx;
    p.y += p.vy;
    p.life -= p.decay;
    if (p.life <= 0) pts.splice(i, 1);
  }
}

function renderFrame(ctx, W, H, state) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  // Wells — invisible unless hovered/dragging, but always emit a faint glow
  for (const w of state.wells) {
    const active = state.dragging?.well === w || state.hovered === w.id;
    const glowR = w.radius * 2.5;
    const grd = ctx.createRadialGradient(w.x, w.y, 0, w.x, w.y, glowR);

    if (active) {
      grd.addColorStop(0, 'rgba(80,130,255,0.18)');
      grd.addColorStop(0.45, 'rgba(50,100,220,0.08)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      grd.addColorStop(0, 'rgba(50,90,200,0.07)');
      grd.addColorStop(0.45, 'rgba(30,60,160,0.03)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
    }

    ctx.beginPath();
    ctx.arc(w.x, w.y, glowR, 0, Math.PI * 2);
    ctx.fillStyle = grd;
    ctx.fill();

    if (active) {
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(120,170,255,0.4)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // Particles — white pixels with alpha fade as life runs low
  ctx.save();
  for (const p of state.particles) {
    ctx.globalAlpha = Math.min(1, p.life / 80);
    ctx.fillStyle = '#fff';
    ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
  }
  ctx.restore();

  // Fountain position indicator — animated ripples
  if (state.fountain.active) {
    const t = Date.now() / 250;
    ctx.save();
    for (let r = 0; r < 3; r++) {
      const phase = t - r * 0.9;
      const rad = 6 + r * 10 + 4 * Math.sin(phase);
      const alpha = 0.65 * Math.max(0, Math.cos(phase));
      ctx.beginPath();
      ctx.arc(state.fountain.x, state.fountain.y, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,220,60,${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

// ─── Component ─────────────────────────────────────────────────────────────────

export default function Game() {
  const canvasRef = useRef(null);
  const stRef = useRef(null);       // mutable game state
  const ctrlRef = useRef({});       // functions exposed to React handlers
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (ended) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');

    if (!stRef.current) stRef.current = makeState();
    const s = stRef.current;

    // Size canvas to viewport
    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    // ── Helpers ──────────────────────────────────────────────────────────────
    const wellAt = (x, y) => {
      for (let i = s.wells.length - 1; i >= 0; i--) {
        const w = s.wells[i];
        const dx = x - w.x, dy = y - w.y;
        // Slightly enlarged hit-target for easier grabbing
        if (dx * dx + dy * dy <= (w.radius + 6) ** 2) return w;
      }
      return null;
    };

    const stopFountain = () => {
      clearInterval(s.fountain.tid);
      s.fountain.tid = null;
      s.fountain.active = false;
    };

    const startFountain = () => {
      if (s.fountain.active) return;
      s.fountain.active = true;
      s.fountain.x = s.mouseX;
      s.fountain.y = s.mouseY;
      spawnBurst(s, s.fountain.x, s.fountain.y, FOUNTAIN_N);
      s.fountain.tid = setInterval(() => {
        if (!s.paused) spawnBurst(s, s.fountain.x, s.fountain.y, FOUNTAIN_N);
      }, FOUNTAIN_MS);
    };

    // Expose controls so React button handlers can call into the closure
    ctrlRef.current = {
      startFountain,
      stopFountain,
      togglePause: () => {
        s.paused = !s.paused;
        setPaused(s.paused);
      },
      restart: () => {
        stopFountain();
        const fresh = makeState();
        fresh.mouseX = s.mouseX;
        fresh.mouseY = s.mouseY;
        Object.assign(s, fresh);
        setPaused(false);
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
      const w = wellAt(x, y);
      if (w) {
        s.dragging = { well: w, ox: x - w.x, oy: y - w.y };
      } else {
        const nw = { x, y, radius: R_DEFAULT, id: s.nextId++ };
        s.wells.push(nw);
        s.dragging = { well: nw, ox: 0, oy: 0 };
      }
    };

    // Track mouse on window so drags don't freeze when cursor leaves canvas
    const onMouseMove = (e) => {
      const r = canvas.getBoundingClientRect();
      s.mouseX = e.clientX - r.left;
      s.mouseY = e.clientY - r.top;

      if (s.dragging) {
        s.dragging.well.x = s.mouseX - s.dragging.ox;
        s.dragging.well.y = s.mouseY - s.dragging.oy;
      } else {
        const w = wellAt(s.mouseX, s.mouseY);
        s.hovered = w ? w.id : null;
      }

      if (s.fountain.active) {
        s.fountain.x = s.mouseX;
        s.fountain.y = s.mouseY;
      }
    };

    const onMouseUp = () => { s.dragging = null; };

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
      stopFountain();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [ended]);

  // ── React button handlers ───────────────────────────────────────────────────

  const onParticlesDown = useCallback((e) => {
    e.preventDefault();
    ctrlRef.current.startFountain?.();
  }, []);

  const onParticlesUp = useCallback(() => {
    ctrlRef.current.stopFountain?.();
  }, []);

  const onPause = useCallback(() => {
    ctrlRef.current.togglePause?.();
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
        Click to place wells &nbsp;·&nbsp; Scroll to resize &nbsp;·&nbsp; Right-click to remove
      </p>
      <div className={styles.toolbar}>
        <button
          className={styles.btnParticles}
          onMouseDown={onParticlesDown}
          onMouseUp={onParticlesUp}
          onMouseLeave={onParticlesUp}
          onTouchStart={onParticlesDown}
          onTouchEnd={onParticlesUp}
        >
          ◉ Generate Particles
        </button>
        <div className={styles.sep} />
        <button className={`${styles.btn} ${styles.btnPause}`} onClick={onPause}>
          {paused ? '▶ Resume' : '⏸ Pause'}
        </button>
        <button className={`${styles.btn} ${styles.btnRestart}`} onClick={onRestart}>
          ↺ Restart
        </button>
        <button className={`${styles.btn} ${styles.btnQuit}`} onClick={onQuit}>
          ✕ Quit
        </button>
      </div>
    </div>
  );
}
