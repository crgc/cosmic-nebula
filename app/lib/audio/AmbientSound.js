import { AudioEngine } from './AudioEngine';
import { hueToFreq } from '../colorUtils';

/**
 * Generates a continuously-running ambient space soundscape:
 *   - A two-oscillator bass drone with a slow LFO breath.
 *   - Per-well sine tones mapped to a pentatonic scale that fade in/out
 *     as wells are placed or removed.
 *
 * Starts on the first explicit user interaction (required by browser
 * autoplay policy) via the `start()` call in the mousedown handler.
 */
export class AmbientSound extends AudioEngine {
  #actx = null;

  #master = null;

  #running = false;

  #wellNodes = new Map();

  #droneOsc = null;

  #droneOsc2 = null;

  #droneGain = null;

  #droneGain2 = null;

  #lfo = null;

  // ─── Private helpers ─────────────────────────────────────────────────────

  #createDroneOscillator(frequency, gainValue) {
    const oscillator = this.#actx.createOscillator();
    const gain = this.#actx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    gain.gain.value = gainValue;
    oscillator.connect(gain);
    gain.connect(this.#master);
    oscillator.start();
    return { oscillator, gain };
  }

  // ─── Public interface (AudioEngine) ──────────────────────────────────────

  start() {
    if (this.#running) return;
    this.#running = true;
    // eslint-disable-next-line no-undef
    this.#actx = new (window.AudioContext || window.webkitAudioContext)();
    this.#master = this.#actx.createGain();
    this.#master.gain.value = 0.28;
    this.#master.connect(this.#actx.destination);

    // Two slightly detuned oscillators create the characteristic "deep space" beat
    const drone1 = this.#createDroneOscillator(55, 0.13);
    const drone2 = this.#createDroneOscillator(55.4, 0.13);
    this.#droneOsc = drone1.oscillator;
    this.#droneGain = drone1.gain;
    this.#droneOsc2 = drone2.oscillator;
    this.#droneGain2 = drone2.gain;

    const lfo = this.#actx.createOscillator();
    const lfoAmp = this.#actx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.07;
    lfoAmp.gain.value = 0.05;
    lfo.connect(lfoAmp);
    lfoAmp.connect(this.#droneGain.gain);
    lfoAmp.connect(this.#droneGain2.gain);
    lfo.start();
    this.#lfo = lfo;
  }

  /**
   * Synchronises the set of per-well tones with the current wells array.
   * New wells fade in; removed wells fade out and are cleaned up asynchronously.
   *
   * @param {Array<{id: number, hue: number}>} wells
   */
  syncWells(wells) {
    if (!this.#running || !this.#actx) return;
    const now = this.#actx.currentTime;
    const activeIds = new Set(wells.map((w) => w.id));

    this.#wellNodes.forEach((node, id) => {
      if (activeIds.has(id)) return;
      node.gain.gain.setTargetAtTime(0, now, 0.8);
      setTimeout(() => {
        try {
          node.osc.stop();
          node.osc.disconnect();
          node.gain.disconnect();
        } catch (_) { /* node already cleaned up */ }
        this.#wellNodes.delete(id);
      }, 3000);
    });

    wells.forEach((well) => {
      if (this.#wellNodes.has(well.id)) return;
      const oscillator = this.#actx.createOscillator();
      const gain = this.#actx.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.value = hueToFreq(well.hue);
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(0.045, now, 1.2);
      oscillator.connect(gain);
      gain.connect(this.#master);
      oscillator.start();
      this.#wellNodes.set(well.id, { osc: oscillator, gain });
    });
  }

  stop() {
    if (!this.#running) return;
    this.#running = false;
    this.#wellNodes.forEach((node) => {
      try { node.osc.stop(); } catch (_) { /* already stopped */ }
    });
    this.#wellNodes.clear();
    try {
      this.#droneOsc.stop();
      this.#droneOsc2.stop();
      this.#lfo.stop();
    } catch (_) { /* already stopped */ }
    if (this.#actx) {
      this.#actx.close();
      this.#actx = null;
    }
  }
}
