import { DUTCH_HUES } from './constants';

/**
 * Snaps a hue angle to the nearest 30° step, giving particles the limited
 * colour palette typical of 16-bit hardware.
 *
 * @param {number} hue - Input hue in degrees [0, 360).
 * @returns {number}
 */
export const quantizeHue = (hue) => Math.round(hue / 30) * 30 % 360;

/**
 * Returns a random hue from the curated Dutch flat-design palette so that
 * every well always looks deliberate.
 *
 * @returns {number}
 */
export const randomWellHue = () => DUTCH_HUES[Math.floor(Math.random() * DUTCH_HUES.length)];

/**
 * Maps a hue angle to a frequency in a major pentatonic scale rooted at A2
 * (110 Hz). Any combination of wells will therefore sound harmonious when the
 * ambient audio engine plays their tones simultaneously.
 *
 * @param {number} hue - Hue in degrees [0, 360).
 * @returns {number} Frequency in Hz.
 */
export const hueToFreq = (hue) => {
  const pentatonicRatios = [1, 9 / 8, 5 / 4, 3 / 2, 5 / 3, 2];
  return 110 * pentatonicRatios[Math.floor(hue / 60) % pentatonicRatios.length];
};
