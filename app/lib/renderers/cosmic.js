import { FOUNTAIN_HIT_R } from '../constants';

// ─── Per-well layer helpers ───────────────────────────────────────────────────
// Each function renders a single visual layer, making it easy to tune
// or remove a layer without touching unrelated code.

const drawNebulaBg = (ctx, W, H, now) => {
  const nx = W * 0.5 + Math.cos(now / 13) * W * 0.12;
  const ny = H * 0.5 + Math.sin(now / 17) * H * 0.09;
  const gradient = ctx.createRadialGradient(nx, ny, 0, W / 2, H / 2, Math.max(W, H) * 0.65);
  gradient.addColorStop(0, 'rgba(12, 0, 32, 0.045)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
};

const drawWellHalo = (ctx, well) => {
  const haloR = well.radius * 5.5;
  const gradient = ctx.createRadialGradient(well.x, well.y, 0, well.x, well.y, haloR);
  gradient.addColorStop(0, `hsla(${well.hue},85%,55%,0.09)`);
  gradient.addColorStop(0.4, `hsla(${well.hue},75%,40%,0.03)`);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(well.x, well.y, haloR, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
};

const drawGravityWaves = (ctx, well, fountainIntensity, now) => {
  if (fountainIntensity <= 0) return;
  for (let wave = 0; wave < 3; wave += 1) {
    const phase = (now * 0.36 + wave * 0.33) % 1;
    const waveR = well.radius + phase * well.radius * 8;
    const alpha = 0.055 * (1 - phase);
    ctx.beginPath();
    ctx.arc(well.x, well.y, waveR, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${well.hue},90%,70%,${alpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
};

const drawDiffractionSpikes = (ctx, well, active, now) => {
  for (let s = 0; s < 6; s += 1) {
    const angle = (s / 6) * Math.PI + now * 0.04;
    const len = well.radius * (active ? 4.5 : 3.0);
    const x1 = well.x - Math.cos(angle) * len;
    const y1 = well.y - Math.sin(angle) * len;
    const x2 = well.x + Math.cos(angle) * len;
    const y2 = well.y + Math.sin(angle) * len;
    const gradient = ctx.createLinearGradient(x1, y1, x2, y2);
    const alpha = active ? 0.13 : 0.06;
    gradient.addColorStop(0, 'rgba(0,0,0,0)');
    gradient.addColorStop(0.5, `hsla(${well.hue},100%,88%,${alpha})`);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.strokeStyle = gradient;
    ctx.lineWidth = active ? 2 : 1;
    ctx.stroke();
  }
};

const drawAccretionRings = (ctx, well, active, now) => {
  ctx.save();
  ctx.translate(well.x, well.y);
  for (let ring = 0; ring < 3; ring += 1) {
    const angle = now * (0.32 + ring * 0.21) + ring * Math.PI * 0.55;
    const ringR = well.radius * (0.72 + ring * 0.28);
    const flatness = 0.17 + ring * 0.11;
    const alpha = (active ? 0.13 : 0.07) - ring * 0.02;
    ctx.save();
    ctx.rotate(angle);
    ctx.scale(1, flatness);
    ctx.beginPath();
    ctx.arc(0, 0, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = `hsla(${well.hue},95%,72%,${alpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
};

const drawCorona = (ctx, well, pulse) => {
  const coronaR = well.radius * (1.1 + pulse * 0.28);
  const gradient = ctx.createRadialGradient(
    well.x, well.y, well.radius * 0.4,
    well.x, well.y, coronaR,
  );
  gradient.addColorStop(0, `hsla(${well.hue},100%,80%,${0.12 + pulse * 0.10})`);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(well.x, well.y, coronaR, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
};

const drawActiveRing = (ctx, well) => {
  ctx.beginPath();
  ctx.arc(well.x, well.y, well.radius, 0, Math.PI * 2);
  ctx.strokeStyle = `hsla(${well.hue},100%,82%,0.5)`;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
};

const drawStellarCore = (ctx, well) => {
  const coreR = Math.max(3, well.radius * 0.14);
  const gradient = ctx.createRadialGradient(well.x, well.y, 0, well.x, well.y, coreR * 3);
  gradient.addColorStop(0, `hsla(${well.hue + 20},100%,98%,0.95)`);
  gradient.addColorStop(0.3, `hsla(${well.hue},100%,82%,0.60)`);
  gradient.addColorStop(0.8, `hsla(${well.hue},90%,60%,0.15)`);
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(well.x, well.y, coreR * 3, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();
};

const drawWell = (ctx, well, state, now) => {
  const active = state.dragging?.well === well || state.hovered === well.id;
  const pulse = 0.5 + 0.5 * Math.sin(now * 1.8 + well.id * 1.3);

  drawWellHalo(ctx, well);
  drawGravityWaves(ctx, well, state.fountain.intensity, now);
  drawDiffractionSpikes(ctx, well, active, now);
  drawAccretionRings(ctx, well, active, now);
  drawCorona(ctx, well, pulse);
  if (active) drawActiveRing(ctx, well);
  drawStellarCore(ctx, well);
};

const drawParticles = (ctx, particles) => {
  ctx.save();
  // Additive blending: overlapping particles accumulate brightness,
  // making dense clusters glow white-hot without any manual bloom pass.
  ctx.globalCompositeOperation = 'lighter';
  particles.forEach((p) => {
    const alpha = Math.min(1, p.life / 60);
    const speed = Math.sqrt(p.vx ** 2 + p.vy ** 2);
    const radius = 0.85 + Math.min(speed * 0.22, 1.8);

    // Soft halo on every 4th particle keeps performance within budget
    // while still producing a diffuse bloom in particle-dense areas.
    if ((p.life | 0) % 4 === 0) {
      ctx.globalAlpha = alpha * 0.10;
      ctx.fillStyle = `hsl(${p.hue},88%,62%)`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = `hsl(${p.hue},100%,76%)`;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.restore();
};

const drawFountain = (ctx, fountain, now) => {
  const {
    intensity, x, y, dragging,
  } = fountain;
  const isActive = intensity > 0;
  ctx.save();

  if (isActive) {
    const t = now * 4.2;
    for (let ring = 0; ring < 4; ring += 1) {
      const phase = t - ring * 1.05;
      const radius = 6 + ring * 10 + 5 * Math.sin(phase);
      const alpha = 0.6 * Math.max(0, Math.cos(phase));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255,210,50,${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  ctx.globalCompositeOperation = 'lighter';
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, 12);
  gradient.addColorStop(0, isActive ? 'rgba(255,195,50,0.88)' : 'rgba(180,180,220,0.20)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(x, y, 12, 0, Math.PI * 2);
  ctx.fill();

  if (dragging) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.beginPath();
    ctx.arc(x, y, FOUNTAIN_HIT_R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,220,60,0.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  ctx.restore();
};

const drawVignette = (ctx, W, H) => {
  const gradient = ctx.createRadialGradient(
    W / 2, H / 2, Math.min(W, H) * 0.25,
    W / 2, H / 2, Math.max(W, H) * 0.73,
  );
  gradient.addColorStop(0, 'rgba(0,0,0,0)');
  gradient.addColorStop(1, 'rgba(0,0,0,0.66)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Renders a single frame of the Cosmic Nebula mode.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {object} state
 */
export const renderCosmic = (ctx, width, height, state) => {
  const now = Date.now() / 1000;

  // Semi-transparent fade instead of a hard clear — particles leave
  // persistent plasma trails that dissolve naturally over ~5 frames.
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = '#000508';
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;

  drawNebulaBg(ctx, width, height, now);
  state.wells.forEach((well) => drawWell(ctx, well, state, now));
  drawParticles(ctx, state.particles);
  drawFountain(ctx, state.fountain, now);
  drawVignette(ctx, width, height);
};
