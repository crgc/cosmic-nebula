/**
 * Constructs a fresh, empty game-state object.
 * Keeping construction centralised means any new field is automatically
 * initialised on restart without hunting through the component.
 *
 * @returns {object}
 */
export const makeState = () => ({
  wells: [],
  particles: [],
  paused: false,
  autoMotion: false,
  snesMode: false,
  stars: [],
  nextId: 0,
  dragging: null,
  hovered: null,
  fountain: {
    x: 0, y: 0, dragging: false, tid: null, intensity: 50,
  },
  mouseX: 0,
  mouseY: 0,
  canvasW: 0,
  canvasH: 0,
  raf: null,
});

/**
 * Generates a fixed starfield for the SNES renderer. Stars are regenerated
 * whenever the canvas is resized while SNES mode is active.
 *
 * @param {number} width  - Canvas width in pixels.
 * @param {number} height - Canvas height in pixels.
 * @returns {Array<{x: number, y: number, size: number, bright: number, phase: number}>}
 */
export const makeStars = (width, height) => Array.from({ length: 280 }, () => ({
  x: Math.floor(Math.random() * width),
  y: Math.floor(Math.random() * height),
  size: Math.random() < 0.75 ? 1 : 2,
  bright: 0.3 + Math.random() * 0.7,
  phase: Math.random() * Math.PI * 2,
}));

/**
 * Returns the topmost well whose hit-area contains (x, y), or null.
 * Iterates backwards so wells placed later (drawn on top) take priority.
 *
 * @param {Array} wells
 * @param {number} x
 * @param {number} y
 * @returns {object|null}
 */
export const findWellAt = (wells, x, y) => {
  for (let i = wells.length - 1; i >= 0; i -= 1) {
    const well = wells[i];
    const dx = x - well.x;
    const dy = y - well.y;
    if (dx ** 2 + dy ** 2 <= (well.radius + 6) ** 2) return well;
  }
  return null;
};
