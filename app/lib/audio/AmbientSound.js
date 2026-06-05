import { AudioEngine } from './AudioEngine';
import { hueToFreq } from '../colorUtils';

/**
 * Metroid-inspired ambient soundscape:
 *
 *   DRONE LAYER (always on after start())
 *     - Sub-bass sine at A0 (27.5 Hz) — felt as much as heard
 *     - Two detuned sines at A1 (55 / 55.5 Hz) with a very slow LFO breath
 *     - Shimmer: sawtooth at 220 Hz → heavy lowpass, very quiet — adds
 *       a faint metallic texture to the background
 *
 *   PER-WELL LAYER (one voice per well, fades in/out)
 *     - Triangle oscillator at a pentatonic frequency mapped to the well's hue
 *     - Slow vibrato LFO (0.28 Hz, ±2 cents) so each tone evolves slightly
 *     - Resonant bandpass filter (Q = 5) centres the tone and gives it
 *       the narrow, alien-cave quality characteristic of Metroid ambiences
 *     - AM tremolo: a 0.22 Hz sine modulates the gain ±35% for a slow pulse
 *     - Parallel delay echo (420 ms, 0.30 feedback, lowpass-damped) adds
 *       spatial depth without a convolver or impulse response
 *     - Very low target gain (0.009) — multiple wells blend quietly rather
 *       than stacking into an uncomfortable chord wall
 *
 * Starts on the first explicit user interaction (browser autoplay policy).
 */
export class AmbientSound extends AudioEngine {
  #actx = null;

  #master = null;

  #running = false;

  #suspended = false;

  #wellNodes = new Map();

  // ─── Private drone builders ───────────────────────────────────────────────

  #createSineOsc(frequency, gainValue) {
    const osc = this.#actx.createOscillator();
    const gain = this.#actx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.value = gainValue;
    osc.connect(gain);
    gain.connect(this.#master);
    osc.start();
    return { osc, gain };
  }

  #buildDrone() {
    // Sub-bass foundation — felt more than heard
    this.#createSineOsc(27.5, 0.09);

    // A1 pair with slow beating between them
    const bass1 = this.#createSineOsc(55.0, 0.08);
    const bass2 = this.#createSineOsc(55.5, 0.08);

    // Slow LFO breathes the bass pair gain (0.035 Hz ≈ one breath per 28 s)
    const lfo = this.#actx.createOscillator();
    const lfoAmp = this.#actx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.035;
    lfoAmp.gain.value = 0.04;
    lfo.connect(lfoAmp);
    lfoAmp.connect(bass1.gain.gain);
    lfoAmp.connect(bass2.gain.gain);
    lfo.start();

    // Shimmer: heavy-lowpass sawtooth adds metallic texture
    const shimOsc = this.#actx.createOscillator();
    const shimFilter = this.#actx.createBiquadFilter();
    const shimGain = this.#actx.createGain();
    shimOsc.type = 'sawtooth';
    shimOsc.frequency.value = 220;
    shimFilter.type = 'lowpass';
    shimFilter.frequency.value = 280;
    shimFilter.Q.value = 1.5;
    shimGain.gain.value = 0.018;
    shimOsc.connect(shimFilter);
    shimFilter.connect(shimGain);
    shimGain.connect(this.#master);
    shimOsc.start();
  }

  // Builds a parallel delay echo: input → delay → dampFilter → feedback loop
  //                                              ↓ (wet out → master)
  #createDelayEcho(wetGainValue) {
    const delay = this.#actx.createDelay(1.0);
    const feedback = this.#actx.createGain();
    const damp = this.#actx.createBiquadFilter();
    const wetGain = this.#actx.createGain();

    delay.delayTime.value = 0.42;
    feedback.gain.value = 0.30;
    damp.type = 'lowpass';
    damp.frequency.value = 1800; // dull repeats — echoes fade into warmth
    wetGain.gain.value = wetGainValue;

    // Feedback loop: delay → damp → feedback gain → back into delay
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);

    // Wet output: tap after the damp filter
    damp.connect(wetGain);
    wetGain.connect(this.#master);

    return { input: delay };
  }

  // ─── Public interface (AudioEngine) ──────────────────────────────────────

  start() {
    if (this.#running) return;
    this.#running = true;
    // eslint-disable-next-line no-undef
    this.#actx = new (window.AudioContext || window.webkitAudioContext)();

    this.#master = this.#actx.createGain();
    this.#master.gain.value = 0.22;
    this.#master.connect(this.#actx.destination);

    this.#buildDrone();
  }

  /**
   * Synchronises per-well tones with the current wells array.
   * New wells fade in slowly; removed wells fade out and clean up async.
   *
   * @param {Array<{id: number, hue: number}>} wells
   */
  syncWells(wells) {
    if (!this.#running || !this.#actx) return;
    const now = this.#actx.currentTime;
    const activeIds = new Set(wells.map((w) => w.id));

    // Fade out and schedule cleanup for removed wells
    this.#wellNodes.forEach((node, id) => {
      if (activeIds.has(id)) return;
      node.envGain.gain.setTargetAtTime(0, now, 0.6);
      setTimeout(() => {
        try {
          node.osc.stop();
          node.vibratoLfo.stop();
          node.tremoloLfo.stop();
          node.osc.disconnect();
          node.vibratoLfoAmp.disconnect();
          node.filter.disconnect();
          node.envGain.disconnect();
          node.tremoloLfoAmp.disconnect();
        } catch (_) { /* already cleaned up */ }
        this.#wellNodes.delete(id);
      }, 3500);
    });

    // Fade in new wells
    wells.forEach((well) => {
      if (this.#wellNodes.has(well.id)) return;

      const freq = hueToFreq(well.hue);

      // Triangle oscillator — softer harmonic content than sine
      const osc = this.#actx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;

      // Slow vibrato: 0.28 Hz LFO → ±2 cents of frequency wobble
      const vibratoLfo = this.#actx.createOscillator();
      const vibratoLfoAmp = this.#actx.createGain();
      vibratoLfo.type = 'sine';
      vibratoLfo.frequency.value = 0.28;
      vibratoLfoAmp.gain.value = freq * 0.0012; // ≈ ±2 cents
      vibratoLfo.connect(vibratoLfoAmp);
      vibratoLfoAmp.connect(osc.frequency);

      // Resonant bandpass centres and shapes the tone (Metroid cave quality)
      const filter = this.#actx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 5;

      // Envelope gain — starts at 0, fades in slowly
      const envGain = this.#actx.createGain();
      envGain.gain.value = 0;
      envGain.gain.setTargetAtTime(0.009, now, 2.8);

      // AM tremolo: slow 0.22 Hz pulse for organic movement
      const tremoloLfo = this.#actx.createOscillator();
      const tremoloLfoAmp = this.#actx.createGain();
      tremoloLfo.type = 'sine';
      tremoloLfo.frequency.value = 0.22;
      tremoloLfoAmp.gain.value = 0.003; // ±35% of the 0.009 target
      tremoloLfo.connect(tremoloLfoAmp);
      tremoloLfoAmp.connect(envGain.gain);

      // Delay echo for spatial depth
      const echo = this.#createDelayEcho(0.006);

      // Signal chain: osc → filter → envGain → master (dry) + echo (wet)
      osc.connect(filter);
      filter.connect(envGain);
      envGain.connect(this.#master);
      envGain.connect(echo.input);

      osc.start();
      vibratoLfo.start();
      tremoloLfo.start();

      this.#wellNodes.set(well.id, {
        osc,
        vibratoLfo,
        vibratoLfoAmp,
        filter,
        envGain,
        tremoloLfo,
        tremoloLfoAmp,
      });
    });
  }

  // Freezes the AudioContext — all oscillators and scheduled events pause
  // instantly and resume at exactly the right position when resume() is called.
  suspend() {
    if (!this.#running || this.#suspended || !this.#actx) return;
    this.#suspended = true;
    this.#actx.suspend();
  }

  resume() {
    if (!this.#running || !this.#suspended || !this.#actx) return;
    this.#suspended = false;
    this.#actx.resume();
  }

  stop() {
    if (!this.#running) return;
    this.#running = false;
    this.#suspended = false;
    this.#wellNodes.forEach((node) => {
      try {
        node.osc.stop();
        node.vibratoLfo.stop();
        node.tremoloLfo.stop();
      } catch (_) { /* already stopped */ }
    });
    this.#wellNodes.clear();
    if (this.#actx) {
      this.#actx.close();
      this.#actx = null;
    }
  }
}
