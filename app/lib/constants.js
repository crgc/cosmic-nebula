// ─── Physics ──────────────────────────────────────────────────────────────────
export const GC = 0.12;
export const DAMPING = 0.997;
export const MIN_DIST = 15;
export const MAX_PARTICLES = 3000;
export const WELL_AUTO_SPD = 1.0;
export const FOUNTAIN_MS = 50;
export const FOUNTAIN_N_MAX = 16;
export const R_DEFAULT = 30;
export const R_MIN = 10;
export const R_MAX = 120;
export const R_STEP = 4;
export const FOUNTAIN_HIT_R = 18;

// ─── SNES renderer ───────────────────────────────────────────────────────────
export const SNES_PIXEL = 2;
export const SNES_BG = '#08002a';

// ─── Chiptune timing ─────────────────────────────────────────────────────────
export const CHIP_BPM = 140;
export const CHIP_BEAT = 60 / CHIP_BPM;
export const CHIP_EIGHTH = CHIP_BEAT / 2;
export const CHIP_BAR = CHIP_BEAT * 4;

// A-minor space theme: 4 bars × 8 eighth notes
export const CHIP_MELODY = [
  659.25, 783.99, 880.00, 783.99, 659.25, 587.33, 523.25, 587.33,
  880.00, 1046.50, 880.00, 783.99, 659.25, 587.33, 523.25, 659.25,
  698.46, 880.00, 1046.50, 880.00, 698.46, 659.25, 587.33, 523.25,
  783.99, 987.77, 1174.66, 987.77, 880.00, 783.99, 659.25, 0,
];

// 4 bars × 4 quarter notes
export const CHIP_BASS = [
  110.00, 164.81, 110.00, 164.81,
  110.00, 164.81, 130.81, 196.00,
  87.31, 130.81, 87.31, 130.81,
  98.00, 146.83, 98.00, 164.81,
];

// Hues from the Dutch flat-design palette
export const DUTCH_HUES = [
  46, 38, 16, 3, 74, 68, 107, 168,
  173, 192, 224, 229, 258, 282, 291, 308,
  328, 340, 345, 355,
];
