import { SNES_PIXEL, SNES_BG, FOUNTAIN_HIT_R } from '../constants';
import { quantizeHue } from '../colorUtils';

const drawStars = (ctx, stars) => {
  const t = Date.now() / 1100;
  stars.forEach((star) => {
    const twinkle = 0.35 + 0.65 * Math.abs(Math.sin(t + star.phase));
    ctx.globalAlpha = star.bright * twinkle;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(star.x, star.y, star.size, star.size);
  });
  ctx.globalAlpha = 1;
};

const drawWellSnes = (ctx, well, state) => {
  const active = state.dragging?.well === well || state.hovered === well.id;
  const hue = quantizeHue(well.hue);
  const glowR = well.radius * 2.2;

  const gradient = ctx.createRadialGradient(well.x, well.y, 0, well.x, well.y, glowR);
  if (active) {
    gradient.addColorStop(0, `hsla(${hue},100%,70%,0.32)`);
    gradient.addColorStop(0.5, `hsla(${hue},100%,55%,0.14)`);
  } else {
    gradient.addColorStop(0, `hsla(${hue},100%,62%,0.20)`);
    gradient.addColorStop(0.5, `hsla(${hue},100%,45%,0.08)`);
  }
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.beginPath();
  ctx.arc(well.x, well.y, glowR, 0, Math.PI * 2);
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(well.x, well.y, well.radius, 0, Math.PI * 2);
  ctx.strokeStyle = `hsl(${hue},100%,${active ? 92 : 78}%)`;
  ctx.lineWidth = active ? 4 : 3;
  ctx.setLineDash([SNES_PIXEL * 2, SNES_PIXEL * 2]);
  ctx.stroke();
  ctx.setLineDash([]);

  const coreSize = SNES_PIXEL * 2;
  ctx.fillStyle = `hsl(${hue},100%,96%)`;
  ctx.fillRect(
    Math.round(well.x) - coreSize,
    Math.round(well.y) - coreSize,
    coreSize * 2,
    coreSize * 2,
  );
};

const drawParticlesSnes = (ctx, particles) => {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  particles.forEach((p) => {
    ctx.globalAlpha = Math.min(1, p.life / 80);
    ctx.fillStyle = `hsl(${quantizeHue(p.hue)},100%,75%)`;
    ctx.fillRect(
      Math.floor(p.x / SNES_PIXEL) * SNES_PIXEL,
      Math.floor(p.y / SNES_PIXEL) * SNES_PIXEL,
      SNES_PIXEL,
      SNES_PIXEL,
    );
  });
  ctx.restore();
};

const drawFountainSnes = (ctx, fountain) => {
  const {
    intensity, x, y, dragging,
  } = fountain;
  const isActive = intensity > 0;
  // Blink by toggling on alternate 280 ms intervals when active
  const blink = !isActive || Math.floor(Date.now() / 280) % 2;
  const fpx = Math.round(x / SNES_PIXEL) * SNES_PIXEL;
  const fpy = Math.round(y / SNES_PIXEL) * SNES_PIXEL;

  ctx.fillStyle = blink
    ? (isActive ? '#ffdc3c' : 'rgba(255,255,255,0.4)')
    : 'rgba(255,255,255,0.15)';
  ctx.fillRect(fpx - 6, fpy - SNES_PIXEL, 12, SNES_PIXEL * 2);
  ctx.fillRect(fpx - SNES_PIXEL, fpy - 6, SNES_PIXEL * 2, 12);

  if (dragging) {
    ctx.strokeStyle = 'rgba(255,220,60,0.55)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      fpx - FOUNTAIN_HIT_R,
      fpy - FOUNTAIN_HIT_R,
      FOUNTAIN_HIT_R * 2,
      FOUNTAIN_HIT_R * 2,
    );
  }
};

/**
 * Renders a single frame in SNES / 16-bit pixel mode.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} width
 * @param {number} height
 * @param {object} state
 */
export const renderSnes = (ctx, width, height, state) => {
  ctx.fillStyle = SNES_BG;
  ctx.fillRect(0, 0, width, height);
  drawStars(ctx, state.stars);
  state.wells.forEach((well) => drawWellSnes(ctx, well, state));
  drawParticlesSnes(ctx, state.particles);
  drawFountainSnes(ctx, state.fountain);
};
