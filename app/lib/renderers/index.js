import { renderCosmic } from './cosmic';
import { renderSnes } from './snes';

/**
 * Identifies the available renderer modes.
 * Frozen to prevent accidental mutation of the registry keys.
 */
export const RendererMode = Object.freeze({
  COSMIC: 'cosmic',
  SNES: 'snes',
});

/**
 * Maps mode identifiers to their renderer functions.
 * Adding a new visual mode only requires adding an entry here —
 * no existing renderer or the Game component needs modification (OCP).
 */
const RENDERER_REGISTRY = {
  [RendererMode.COSMIC]: renderCosmic,
  [RendererMode.SNES]: renderSnes,
};

/**
 * Returns the renderer function for `mode`, falling back to COSMIC.
 *
 * @param {string} mode - A RendererMode value.
 * @returns {Function}
 */
export const getRenderer = (mode) => RENDERER_REGISTRY[mode] ?? RENDERER_REGISTRY[RendererMode.COSMIC];
