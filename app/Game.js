'use client';

import {
  useRef, useEffect, useState, useCallback,
} from 'react';
import styles from './game.module.css';
import {
  FOUNTAIN_MS, FOUNTAIN_N_MAX, FOUNTAIN_HIT_R,
  R_DEFAULT, R_MIN, R_MAX, R_STEP,
} from './lib/constants';
import cx from './lib/cx';
import { randomWellHue } from './lib/colorUtils';
import { makeState, makeStars, findWellAt } from './lib/state';
import { spawnBurst, physicsStep } from './lib/physics';
import { SnesMusic } from './lib/audio/SnesMusic';
import { AmbientSound } from './lib/audio/AmbientSound';
import { getRenderer, RendererMode } from './lib/renderers/index';
import InfoPanel from './InfoPanel';

// Module-level audio singletons — one instance survives across React re-renders
// (DIP: Game depends on the AudioEngine interface, not the concrete classes)
const snesMusic = new SnesMusic();
const ambientSound = new AmbientSound();

export default function Game() {
  const canvasRef = useRef(null);
  const stRef = useRef(null);
  const ctrlRef = useRef({});
  const ambientRef = useRef({ started: false });
  const [paused, setPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [intensity, setIntensity] = useState(50);
  const [autoMotion, setAutoMotion] = useState(false);
  const [snesMode, setSnesMode] = useState(false);
  const [showInfo, setShowInfo] = useState(false);

  useEffect(() => {
    if (ended) return undefined;

    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');

    if (!stRef.current) stRef.current = makeState();
    const s = stRef.current;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      s.canvasW = canvas.width;
      s.canvasH = canvas.height;
      if (s.fountain.x === 0 && s.fountain.y === 0) {
        s.fountain.x = canvas.width / 2;
        s.fountain.y = canvas.height / 2;
      }
      if (s.snesMode) s.stars = makeStars(canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    const startFountainLoop = () => {
      if (s.fountain.tid) clearInterval(s.fountain.tid);
      s.fountain.tid = setInterval(() => {
        if (!s.paused && s.fountain.intensity > 0) {
          const n = Math.max(1, Math.round((s.fountain.intensity / 100) * FOUNTAIN_N_MAX));
          spawnBurst(s, s.fountain.x, s.fountain.y, n);
        }
      }, FOUNTAIN_MS);
    };
    startFountainLoop();

    ctrlRef.current = {
      setIntensity: (v) => { s.fountain.intensity = v; },
      togglePause: () => {
        s.paused = !s.paused;
        if (s.paused) {
          ambientSound.suspend();
          snesMusic.suspend();
        } else {
          ambientSound.resume();
          snesMusic.resume();
        }
        setPaused(s.paused);
      },
      toggleAutoMotion: () => { s.autoMotion = !s.autoMotion; setAutoMotion(s.autoMotion); },
      toggleSnesMode: () => {
        const next = !s.snesMode;
        s.snesMode = next;
        if (next) {
          s.stars = makeStars(canvas.width, canvas.height);
          snesMusic.start();
        } else {
          snesMusic.stop();
        }
        setSnesMode(next);
      },
      restart: () => {
        clearInterval(s.fountain.tid);
        s.fountain.tid = null;
        if (s.snesMode) snesMusic.stop();
        const prevIntensity = s.fountain.intensity;
        const fresh = makeState();
        fresh.mouseX = s.mouseX;
        fresh.mouseY = s.mouseY;
        fresh.fountain.x = canvas.width / 2;
        fresh.fountain.y = canvas.height / 2;
        fresh.fountain.intensity = prevIntensity;
        fresh.canvasW = canvas.width;
        fresh.canvasH = canvas.height;
        Object.assign(s, fresh);
        setPaused(false);
        setAutoMotion(false);
        setSnesMode(false);
        startFountainLoop();
      },
    };

    const loop = () => {
      if (!s.paused) physicsStep(s);
      const mode = s.snesMode ? RendererMode.SNES : RendererMode.COSMIC;
      getRenderer(mode)(ctx, canvas.width, canvas.height, s);
      s.raf = requestAnimationFrame(loop);
    };
    s.raf = requestAnimationFrame(loop);

    const toCanvas = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const startAmbient = () => {
      if (!ambientRef.current.started && !s.snesMode) {
        ambientSound.start();
        ambientRef.current.started = true;
      }
    };

    const onMouseDown = (e) => {
      if (e.button !== 0) return;
      startAmbient();
      const { x, y } = toCanvas(e);
      const fdx = x - s.fountain.x;
      const fdy = y - s.fountain.y;
      if (fdx ** 2 + fdy ** 2 <= FOUNTAIN_HIT_R ** 2) {
        s.fountain.dragging = true;
        return;
      }
      const w = findWellAt(s.wells, x, y);
      if (w) {
        s.dragging = { well: w, ox: x - w.x, oy: y - w.y };
      } else {
        const nw = {
          x, y, radius: R_DEFAULT, id: s.nextId, hue: randomWellHue(),
        };
        s.nextId += 1;
        s.wells.push(nw);
        s.dragging = { well: nw, ox: 0, oy: 0 };
        if (ambientRef.current.started) ambientSound.syncWells(s.wells);
      }
    };

    const onMouseMove = (e) => {
      const r = canvas.getBoundingClientRect();
      s.mouseX = e.clientX - r.left;
      s.mouseY = e.clientY - r.top;
      if (s.fountain.dragging) {
        s.fountain.x = s.mouseX;
        s.fountain.y = s.mouseY;
      } else if (s.dragging) {
        s.dragging.well.x = s.mouseX - s.dragging.ox;
        s.dragging.well.y = s.mouseY - s.dragging.oy;
      } else {
        s.hovered = findWellAt(s.wells, s.mouseX, s.mouseY)?.id ?? null;
      }
      const fdx = s.mouseX - s.fountain.x;
      const fdy = s.mouseY - s.fountain.y;
      const overFountain = fdx ** 2 + fdy ** 2 <= FOUNTAIN_HIT_R ** 2;
      const overWell = !overFountain && !!findWellAt(s.wells, s.mouseX, s.mouseY);
      const grabbing = s.fountain.dragging || !!s.dragging;
      canvas.style.cursor = (overFountain || overWell || grabbing) ? 'grab' : 'crosshair';
    };

    const onMouseUp = () => { s.dragging = null; s.fountain.dragging = false; };

    const onWheel = (e) => {
      const { x, y } = toCanvas(e);
      const w = findWellAt(s.wells, x, y);
      if (w) {
        e.preventDefault();
        w.radius = Math.max(R_MIN, Math.min(R_MAX, w.radius + (e.deltaY < 0 ? R_STEP : -R_STEP)));
      }
    };

    const onContextMenu = (e) => {
      e.preventDefault();
      const { x, y } = toCanvas(e);
      const w = findWellAt(s.wells, x, y);
      if (w) {
        s.wells = s.wells.filter((wl) => wl.id !== w.id);
        if (ambientRef.current.started) ambientSound.syncWells(s.wells);
      }
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('contextmenu', onContextMenu);

    return () => {
      cancelAnimationFrame(s.raf);
      clearInterval(s.fountain.tid);
      s.fountain.tid = null;
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }, [ended]);

  const onIntensityChange = useCallback((e) => {
    const v = Number(e.target.value);
    setIntensity(v);
    ctrlRef.current.setIntensity?.(v);
  }, []);
  const onPause = useCallback(() => ctrlRef.current.togglePause?.(), []);
  const onAutoMotion = useCallback(() => ctrlRef.current.toggleAutoMotion?.(), []);
  const onSnesMode = useCallback(() => ctrlRef.current.toggleSnesMode?.(), []);
  const onRestart = useCallback(() => ctrlRef.current.restart?.(), []);

  const onInfo = useCallback(() => setShowInfo((v) => !v), []);

  const onQuit = useCallback(() => {
    const s = stRef.current;
    if (s) {
      clearInterval(s.fountain.tid);
      cancelAnimationFrame(s.raf);
      if (s.snesMode) snesMusic.stop();
    }
    ambientSound.stop();
    ambientRef.current.started = false;
    setEnded(true);
  }, []);

  const onPlayAgain = useCallback(() => {
    stRef.current = null;
    setEnded(false);
    setPaused(false);
    setSnesMode(false);
  }, []);

  const sn = snesMode;
  const rootCls = cx(styles.root, sn && styles.snesRoot);
  const hintCls = cx(styles.hint, sn && styles.snesHint);
  const tbCls = cx(styles.toolbar, sn && styles.snesToolbar);
  const lblCls = cx(styles.sliderLabel, sn && styles.snesSliderLabel);
  const valCls = cx(styles.sliderValue, sn && styles.snesSliderValue);
  const sldCls = cx(styles.slider, sn && styles.snesSlider);
  const sepCls = cx(styles.sep, sn && styles.snesSep);
  const btnCls = cx(styles.btn, sn && styles.snesBtn);
  const quitCls = cx(styles.btn, styles.btnQuit, sn && styles.snesBtn, sn && styles.snsBtnQuit);
  const amoCls = cx(styles.btn, sn && styles.snesBtn, autoMotion && (sn ? styles.snsBtnActive : styles.btnActive));
  const snsBtnCls = cx(styles.btn, sn && styles.snesBtn, sn && styles.snsBtnActive);
  const infoCls = cx(styles.btn, sn && styles.snesBtn, showInfo && (sn ? styles.snsBtnActive : styles.btnActive));

  if (ended) {
    return (
      <div className={styles.endScreen}>
        <div className={styles.endCard}>
          <h1>Thanks for playing</h1>
          <p>Gravity is beautiful.</p>
          <button className={styles.btnPlayAgain} onClick={onPlayAgain}>Play Again</button>
        </div>
      </div>
    );
  }

  return (
    <div className={rootCls}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <p className={hintCls}>
        Click to place wells &nbsp;·&nbsp; Drag fountain &nbsp;·&nbsp; Scroll to resize &nbsp;·&nbsp; Right-click to remove
      </p>
      <div className={tbCls}>
        <div className={styles.sliderWrapper}>
          <span className={lblCls}>Intensity</span>
          <input
            type="range"
            min="0"
            max="100"
            value={intensity}
            onChange={onIntensityChange}
            className={sldCls}
          />
          <span className={valCls}>{intensity}</span>
        </div>
        <div className={sepCls} />
        <button className={amoCls} onClick={onAutoMotion} title={autoMotion ? 'Manual wells' : 'Auto-move wells'}>⊙</button>
        <button className={snsBtnCls} onClick={onSnesMode} title={snesMode ? 'Exit SNES mode' : 'SNES mode'}>👾</button>
        <button className={infoCls} onClick={onInfo} title="How it works">✦</button>
        <button className={btnCls} onClick={onPause} title={paused ? 'Resume' : 'Pause'}>
          {paused ? '▶' : '⏸'}
        </button>
        <button className={btnCls} onClick={onRestart} title="Restart">↺</button>
        <button className={quitCls} onClick={onQuit} title="Quit">✕</button>
      </div>
      {showInfo && <InfoPanel onClose={() => setShowInfo(false)} />}
    </div>
  );
}
