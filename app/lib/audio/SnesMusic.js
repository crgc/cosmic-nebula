import {
  CHIP_BEAT, CHIP_EIGHTH, CHIP_BAR, CHIP_MELODY, CHIP_BASS,
} from '../constants';
import { AudioEngine } from './AudioEngine';

/**
 * Schedules and plays the 4-bar A-minor chiptune loop using the
 * Web Audio API schedule-ahead technique.
 *
 * All internal state is held in true-private class fields so that
 * no implementation details leak to consumers.
 */
export class SnesMusic extends AudioEngine {
  #actx = null;

  #master = null;

  #playing = false;

  #suspended = false;

  #nextBarTime = 0;

  #barIdx = 0;

  #timerId = null;

  // ─── Private note schedulers ─────────────────────────────────────────────

  #scheduleNote(freq, startTime, duration, type = 'square', volume = 0.15) {
    if (!freq || !this.#actx) return;
    const oscillator = this.#actx.createOscillator();
    const gain = this.#actx.createGain();
    oscillator.type = type;
    oscillator.frequency.value = freq;
    gain.gain.setValueAtTime(0, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    gain.gain.setValueAtTime(volume, startTime + duration * 0.82);
    gain.gain.linearRampToValueAtTime(0, startTime + duration);
    oscillator.connect(gain);
    gain.connect(this.#master);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.01);
  }

  #scheduleKick(startTime) {
    if (!this.#actx) return;
    const oscillator = this.#actx.createOscillator();
    const gain = this.#actx.createGain();
    oscillator.frequency.setValueAtTime(160, startTime);
    oscillator.frequency.exponentialRampToValueAtTime(0.01, startTime + 0.22);
    gain.gain.setValueAtTime(0.38, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.22);
    oscillator.connect(gain);
    gain.connect(this.#master);
    oscillator.start(startTime);
    oscillator.stop(startTime + 0.23);
  }

  #scheduleHihat(startTime) {
    if (!this.#actx) return;
    const duration = 0.035;
    const sampleCount = Math.ceil(this.#actx.sampleRate * duration);
    const buffer = this.#actx.createBuffer(1, sampleCount, this.#actx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    const source = this.#actx.createBufferSource();
    source.buffer = buffer;
    const filter = this.#actx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 9000;
    const gain = this.#actx.createGain();
    gain.gain.setValueAtTime(0.06, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.#master);
    source.start(startTime);
    source.stop(startTime + duration + 0.01);
  }

  #scheduleBar(startTime, barIndex) {
    const barOffset = (barIndex % 4) * 8;
    const bassOffset = (barIndex % 4) * 4;

    for (let i = 0; i < 8; i += 1) {
      this.#scheduleNote(
        CHIP_MELODY[barOffset + i],
        startTime + i * CHIP_EIGHTH,
        CHIP_EIGHTH * 0.88,
        'square',
        0.10,
      );
    }
    for (let i = 0; i < 4; i += 1) {
      this.#scheduleNote(
        CHIP_BASS[bassOffset + i],
        startTime + i * CHIP_BEAT,
        CHIP_BEAT * 0.88,
        'triangle',
        0.16,
      );
    }
    this.#scheduleKick(startTime);
    this.#scheduleKick(startTime + CHIP_BEAT * 2);
    for (let i = 0; i < 8; i += 1) {
      this.#scheduleHihat(startTime + i * CHIP_EIGHTH);
    }
  }

  #tick() {
    if (!this.#playing || this.#suspended) return;
    while (this.#nextBarTime < this.#actx.currentTime + 2.5) {
      this.#scheduleBar(this.#nextBarTime, this.#barIdx);
      this.#barIdx += 1;
      this.#nextBarTime += CHIP_BAR;
    }
    this.#timerId = setTimeout(() => this.#tick(), 400);
  }

  // ─── Public interface (AudioEngine) ──────────────────────────────────────

  start() {
    if (this.#playing) return;
    this.#playing = true;
    this.#suspended = false;
    // eslint-disable-next-line no-undef
    this.#actx = new (window.AudioContext || window.webkitAudioContext)();
    this.#master = this.#actx.createGain();
    this.#master.gain.value = 0.42;
    this.#master.connect(this.#actx.destination);
    this.#nextBarTime = this.#actx.currentTime + 0.05;
    this.#barIdx = 0;
    this.#tick();
  }

  // Freezes the AudioContext timeline — pre-scheduled notes stay queued and
  // resume exactly where they left off when resume() is called.
  suspend() {
    if (!this.#playing || this.#suspended || !this.#actx) return;
    this.#suspended = true;
    clearTimeout(this.#timerId);
    this.#timerId = null;
    this.#actx.suspend();
  }

  resume() {
    if (!this.#playing || !this.#suspended || !this.#actx) return;
    this.#suspended = false;
    this.#actx.resume();
    this.#tick();
  }

  stop() {
    this.#playing = false;
    this.#suspended = false;
    clearTimeout(this.#timerId);
    if (this.#actx) {
      this.#actx.close();
      this.#actx = null;
      this.#master = null;
    }
  }
}
