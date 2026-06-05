'use client';

import { useState, useCallback } from 'react';
import styles from './info.module.css';

const TABS = [
  { id: 'trig', label: 'Trigonometry', icon: '∿' },
  { id: 'vectors', label: 'Vectors', icon: '↗' },
  { id: 'physics', label: 'Physics', icon: '⚛' },
];

const Code = ({ children }) => <code className={styles.code}>{children}</code>;
const Formula = ({ children }) => <div className={styles.formula}>{children}</div>;
const Note = ({ children }) => <p className={styles.note}>{children}</p>;

// ─── Tab content ──────────────────────────────────────────────────────────────

const TrigContent = () => (
  <div className={styles.content}>
    <p className={styles.intro}>
      Trigonometry lets us work with <strong>circles and angles</strong>. Almost every
      smooth, flowing motion you see here comes from two functions: <strong>sine</strong> and
      <strong> cosine</strong>.
    </p>

    <h3 className={styles.sectionHead}>The unit circle</h3>
    <p>
      Imagine a circle with radius 1, centred at the origin. Pick any angle θ (theta)
      measured from the right, going counter-clockwise. The point on the circle at that
      angle has coordinates:
    </p>
    <Formula>x = cos(θ) &nbsp;&nbsp; y = sin(θ)</Formula>
    <p>
      That is the <em>whole idea</em>. Sine and cosine convert an angle into a pair of
      numbers that always sit on a circle — which is exactly what we need to turn a random
      direction into motion.
    </p>

    <h3 className={styles.sectionHead}>Shooting particles in every direction</h3>
    <p>
      When the fountain emits a particle, it picks a random angle and uses trig to turn
      that into a velocity:
    </p>
    <Formula>
      vx = cos(angle) × speed<br />
      vy = sin(angle) × speed
    </Formula>
    <p>
      Because sin² + cos² = 1 (the Pythagorean identity), <em>every</em> particle starts
      with exactly the same speed regardless of direction. Without trig, you'd have to
      fudge the math and particles would move faster diagonally — a classic beginner bug.
    </p>

    <h3 className={styles.sectionHead}>Smooth oscillation</h3>
    <p>
      Sine also doubles as a <strong>wave generator</strong>. Feed it time and it bounces
      between −1 and +1 forever, smoothly. The game uses this constantly:
    </p>
    <ul className={styles.list}>
      <li>
        <Code>0.5 + 0.5 × sin(now × 1.8 + id × 1.3)</Code>
        <br />Each well's corona pulses at a slightly different phase (the <Code>id × 1.3</Code> offset),
        so they never all pulse in sync — the field feels alive.
      </li>
      <li>
        <Code>6 + ring × 10 + 5 × sin(phase)</Code>
        <br />Fountain rings breathe in and out as they expand, giving them a ripple feel
        instead of rigid circles.
      </li>
      <li>
        <Code>Math.abs(sin(t + star.phase))</Code>
        <br />Stars twinkle — each one has its own phase offset baked in so they don't
        all blink together.
      </li>
    </ul>

    <h3 className={styles.sectionHead}>Slow drift</h3>
    <p>
      The nebula background cloud drifts across the canvas on a Lissajous path — two
      sine waves at different frequencies, one per axis:
    </p>
    <Formula>
      nx = W × 0.5 + cos(now / 13) × W × 0.12<br />
      ny = H × 0.5 + sin(now / 17) × H × 0.09
    </Formula>
    <p>
      Because 13 and 17 share no common factor, the path never exactly repeats — you
      won't see a seam.
    </p>

    <Note>
      💡 Sine and cosine are the same wave, just shifted by 90°. That's why they work so
      well together: cos handles the "east-west" part and sin handles the "north-south"
      part of any circular motion.
    </Note>
  </div>
);

const VectorsContent = () => (
  <div className={styles.content}>
    <p className={styles.intro}>
      A <strong>vector</strong> is just a number with a direction attached — like
      "5 pixels to the right and 3 pixels up." Every particle carries two vectors:
      its <strong>position</strong> and its <strong>velocity</strong>.
    </p>

    <h3 className={styles.sectionHead}>Position and velocity</h3>
    <p>
      Each particle has an <Code>(x, y)</Code> position and a <Code>(vx, vy)</Code> velocity.
      Every frame the engine adds velocity to position — that is the entire motion model:
    </p>
    <Formula>
      x += vx<br />
      y += vy
    </Formula>
    <p>
      If <Code>vx = 2</Code> and <Code>vy = −1</Code>, the particle moves two pixels right
      and one pixel up per frame. Gravity is just something that slowly changes
      <Code> vx</Code> and <Code>vy</Code> each frame.
    </p>

    <h3 className={styles.sectionHead}>The displacement vector</h3>
    <p>
      To pull a particle toward a well, we first need to know <em>which way</em> the well is.
      We compute the <strong>displacement vector</strong> — the straight-line arrow from
      particle to well:
    </p>
    <Formula>
      dx = well.x − particle.x<br />
      dy = well.y − particle.y
    </Formula>
    <p>
      Its <strong>magnitude</strong> (length) is the distance between them:
    </p>
    <Formula>dist = √(dx² + dy²)</Formula>
    <p>
      This is just the Pythagorean theorem — the same one from middle school.
    </p>

    <h3 className={styles.sectionHead}>Normalisation — direction without magnitude</h3>
    <p>
      Dividing by the distance gives us a <strong>unit vector</strong>: same direction,
      but exactly length 1. This is called <em>normalising</em>:
    </p>
    <Formula>
      dirX = dx / dist<br />
      dirY = dy / dist
    </Formula>
    <p>
      Now we can multiply by any force magnitude and the particle accelerates in exactly
      the right direction, regardless of how far away the well is.
    </p>

    <h3 className={styles.sectionHead}>Hue blending with circular vectors</h3>
    <p>
      Colour hues live on a circle (0°–360°). Naively averaging two hues can give wrong
      results — the average of 10° and 350° should be 0°, not 180°. The game converts
      each hue to a unit vector on the colour wheel, averages those, then converts back:
    </p>
    <Formula>
      sumSin += influence × sin(hue in radians)<br />
      sumCos += influence × cos(hue in radians)<br />
      targetHue = atan2(sumSin, sumCos) × (180 / π)
    </Formula>
    <p>
      This is the same trick GPS receivers use to average compass bearings.
    </p>

    <Note>
      💡 Vectors are the universal language of 2-D game physics. Position, velocity,
      acceleration, gravity — they're all just arrows pointing somewhere.
    </Note>
  </div>
);

const PhysicsContent = () => (
  <div className={styles.content}>
    <p className={styles.intro}>
      The simulation is a simplified model of <strong>Newtonian gravity</strong>, run
      at 60 frames per second. Real space physics, scaled to fit a browser window.
    </p>

    <h3 className={styles.sectionHead}>The inverse-square law</h3>
    <p>
      Newton's law of universal gravitation says the force between two bodies decreases
      with the <em>square</em> of the distance between them. Double the distance →
      one-quarter the force. The game uses exactly this:
    </p>
    <Formula>force = G × mass / dist²</Formula>
    <ul className={styles.list}>
      <li><Code>G = 0.12</Code> — the gravitational constant (tuned for playability, not realism)</li>
      <li><Code>mass = radius²</Code> — bigger wells are more massive</li>
      <li><Code>dist²</Code> — force fades fast; only nearby wells matter much</li>
    </ul>
    <p>
      This single formula is why particles orbit, spiral, and slingshot. It's the same
      equation that describes the Moon orbiting Earth.
    </p>

    <h3 className={styles.sectionHead}>Core repulsion</h3>
    <p>
      A pure inverse-square law would let particles fall into the well's centre and
      accelerate forever. To prevent that, a repulsion zone kicks in close to the core:
    </p>
    <Formula>
      core = radius × 0.55<br />
      if dist {'<'} core: push = ((core − dist) / core) × 2.5
    </Formula>
    <p>
      Particles near the edge of the core get pushed back out, creating stable orbits
      instead of a singularity. This is analogous to electron degeneracy pressure in
      white dwarf stars.
    </p>

    <h3 className={styles.sectionHead}>Damping</h3>
    <p>
      Every frame, velocity is multiplied by a number just below 1:
    </p>
    <Formula>vx × = 0.997 &nbsp;&nbsp; vy × = 0.997</Formula>
    <p>
      Over time this drains energy from the system — particles slow down and spiral
      inward rather than orbiting forever. It models drag from an interstellar medium
      and keeps the simulation from becoming chaotic.
    </p>

    <h3 className={styles.sectionHead}>The trail effect</h3>
    <p>
      Instead of clearing the canvas black every frame, the game paints a
      semi-transparent dark rectangle:
    </p>
    <Formula>ctx.globalAlpha = 0.18 → fillRect(full canvas)</Formula>
    <p>
      Each frame, old pixels are multiplied by 0.82 in brightness. A particle's trail
      fades over roughly 5–6 frames — long enough to show motion, short enough not to
      clutter. It's the visual equivalent of a long-exposure photograph.
    </p>

    <h3 className={styles.sectionHead}>Particle lifecycle</h3>
    <p>
      Each particle is born with a <Code>life</Code> counter (280–660 frames) and a
      random <Code>decay</Code> rate (0.3–1.0). Every frame:
    </p>
    <Formula>life −= decay</Formula>
    <p>
      When <Code>life ≤ 0</Code>, the particle is removed. Fast-decaying particles
      make short, bright sparks; slow-decaying ones leave long drifting trails. The mix
      of decay rates is what makes the fountain feel textured rather than uniform.
    </p>

    <Note>
      💡 The additive blending mode (<Code>globalCompositeOperation = 'lighter'</Code>)
      means overlapping particles add their brightness together. Dense clusters of
      particles naturally glow white — no bloom shader needed.
    </Note>
  </div>
);

const TAB_CONTENT = {
  trig: <TrigContent />,
  vectors: <VectorsContent />,
  physics: <PhysicsContent />,
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function InfoPanel({ onClose }) {
  const [activeTab, setActiveTab] = useState('trig');

  const handleOverlayClick = useCallback((e) => {
    if (e.target === e.currentTarget) onClose();
  }, [onClose]);

  return (
    <div className={styles.overlay} onClick={handleOverlayClick}>
      <div className={styles.panel}>
        <header className={styles.header}>
          <div className={styles.titleRow}>
            <span className={styles.titleIcon}>✦</span>
            <h2 className={styles.title}>How It Works</h2>
            <span className={styles.titleSub}>The math behind the gravity wells</span>
          </div>
          <button className={styles.closeBtn} onClick={onClose} title="Close">✕</button>
        </header>

        <nav className={styles.tabs}>
          {TABS.map((tab) => (
            <button
              key={tab.id}
              className={`${styles.tab} ${activeTab === tab.id ? styles.tabActive : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              <span className={styles.tabIcon}>{tab.icon}</span>
              {tab.label}
            </button>
          ))}
        </nav>

        <div className={styles.body}>
          {TAB_CONTENT[activeTab]}
        </div>

        <footer className={styles.footer}>
          <span>Click outside or press ✕ to close</span>
        </footer>
      </div>
    </div>
  );
}
