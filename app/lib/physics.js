import {
  GC, DAMPING, MIN_DIST, MAX_PARTICLES, WELL_AUTO_SPD,
} from './constants';

/**
 * Emits `count` particles in a random radial burst from (x, y).
 * Mutates state.particles directly — allocation is intentional here;
 * creating objects is cheaper than the GC cost of recycling a fixed pool
 * at this particle count.
 *
 * @param {object} state
 * @param {number} x
 * @param {number} y
 * @param {number} count
 */
export const spawnBurst = (state, x, y, count) => {
  for (let i = 0; i < count && state.particles.length < MAX_PARTICLES; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.5 + Math.random() * 2.5;
    const offset = 8 + Math.random() * 12;
    state.particles.push({
      x: x + Math.cos(angle) * offset,
      y: y + Math.sin(angle) * offset,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 280 + Math.random() * 380,
      decay: 0.3 + Math.random() * 0.7,
      hue: 50 + Math.random() * 20,
    });
  }
};

// ─── Private physics helpers ──────────────────────────────────────────────────

const stepAutoMotion = (state) => {
  const { canvasW: W, canvasH: H } = state;
  state.wells.forEach((well) => {
    if (state.dragging?.well === well) return;

    // Mutating the well object is intentional — wells are mutable game entities.
    /* eslint-disable no-param-reassign */
    const w = well;
    if (w.avx === undefined) {
      const angle = Math.random() * Math.PI * 2;
      w.avx = Math.cos(angle) * WELL_AUTO_SPD;
      w.avy = Math.sin(angle) * WELL_AUTO_SPD;
    }
    w.avx += (Math.random() - 0.5) * 0.08;
    w.avy += (Math.random() - 0.5) * 0.08;
    const speed = Math.sqrt(w.avx ** 2 + w.avy ** 2);
    if (speed > WELL_AUTO_SPD) {
      w.avx = (w.avx / speed) * WELL_AUTO_SPD;
      w.avy = (w.avy / speed) * WELL_AUTO_SPD;
    }
    w.x += w.avx;
    w.y += w.avy;
    const margin = w.radius + 20;
    if (w.x < margin) { w.x = margin; w.avx = Math.abs(w.avx); }
    if (w.x > W - margin) { w.x = W - margin; w.avx = -Math.abs(w.avx); }
    if (w.y < margin) { w.y = margin; w.avy = Math.abs(w.avy); }
    if (w.y > H - margin) { w.y = H - margin; w.avy = -Math.abs(w.avy); }
    /* eslint-enable no-param-reassign */
  });
};

const blendParticleHue = (particle, wells) => {
  let sumSin = 0;
  let sumCos = 0;
  let totalWeight = 0;

  wells.forEach((well) => {
    const dx = well.x - particle.x;
    const dy = well.y - particle.y;
    const dist = Math.sqrt(dx ** 2 + dy ** 2);
    if (dist >= well.radius * 8) return;
    const influence = 1 - dist / (well.radius * 8);
    const rad = (well.hue * Math.PI) / 180;
    sumSin += influence * Math.sin(rad);
    sumCos += influence * Math.cos(rad);
    totalWeight += influence;
  });

  if (totalWeight <= 0) return;
  const targetHue = (
    Math.atan2(sumSin / totalWeight, sumCos / totalWeight) * 180 / Math.PI + 360
  ) % 360;
  let delta = targetHue - particle.hue;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  // eslint-disable-next-line no-param-reassign
  particle.hue = (particle.hue + delta * Math.min(1, totalWeight) * 0.12 + 360) % 360;
};

const applyGravity = (particle, wells) => {
  wells.forEach((well) => {
    const dx = well.x - particle.x;
    const dy = well.y - particle.y;
    const dist = Math.sqrt(dx ** 2 + dy ** 2);
    if (dist > well.radius * 10) return;

    const core = well.radius * 0.55;
    const p = particle;

    if (dist < core) {
      if (dist > 0.1) {
        const push = ((core - dist) / core) * 2.5;
        // eslint-disable-next-line no-param-reassign
        p.vx -= (dx / dist) * push;
        // eslint-disable-next-line no-param-reassign
        p.vy -= (dy / dist) * push;
      }
      return;
    }

    const mass = well.radius ** 2;
    const fd = Math.max(dist, MIN_DIST);
    const force = GC * mass / fd ** 2;
    // eslint-disable-next-line no-param-reassign
    p.vx += (dx / dist) * force;
    // eslint-disable-next-line no-param-reassign
    p.vy += (dy / dist) * force;
  });
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Advances all particles by one physics tick.
 * Backward iteration allows safe in-place splice without index drift.
 * A filter+reassign approach would allocate a new array every frame —
 * at 60 fps with up to 3 000 particles that's significant GC pressure.
 *
 * @param {object} state
 */
export const physicsStep = (state) => {
  if (state.autoMotion) stepAutoMotion(state);

  for (let i = state.particles.length - 1; i >= 0; i -= 1) {
    const p = state.particles[i];
    blendParticleHue(p, state.wells);
    applyGravity(p, state.wells);
    // eslint-disable-next-line no-param-reassign
    p.vx *= DAMPING;
    // eslint-disable-next-line no-param-reassign
    p.vy *= DAMPING;
    // eslint-disable-next-line no-param-reassign
    p.x += p.vx;
    // eslint-disable-next-line no-param-reassign
    p.y += p.vy;
    // eslint-disable-next-line no-param-reassign
    p.life -= p.decay;
    if (p.life <= 0) state.particles.splice(i, 1);
  }
};
