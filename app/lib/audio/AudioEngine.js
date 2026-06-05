/**
 * Abstract base class for all audio engines.
 *
 * Defines the minimal interface that every engine must implement, allowing
 * callers (e.g. the Game component) to treat SnesMusic and AmbientSound
 * uniformly (Liskov Substitution + Dependency Inversion).
 */
export class AudioEngine {
  // eslint-disable-next-line class-methods-use-this
  start() {
    throw new Error(`${this.constructor.name} must implement start()`);
  }

  // eslint-disable-next-line class-methods-use-this
  stop() {
    throw new Error(`${this.constructor.name} must implement stop()`);
  }

  // eslint-disable-next-line class-methods-use-this
  suspend() {
    throw new Error(`${this.constructor.name} must implement suspend()`);
  }

  // eslint-disable-next-line class-methods-use-this
  resume() {
    throw new Error(`${this.constructor.name} must implement resume()`);
  }
}
