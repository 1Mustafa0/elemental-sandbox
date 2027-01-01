import { useChief } from './components/useChief';
import { storeOf } from './engine/humanTown';
import { WORLD_DIMS } from './engine/tuning';
import { spanOf } from './data/camera';
import { WeatherPicker } from './components/WeatherPicker';
import { PersonCard } from './components/PersonCard';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Eye, Flame, Zap, Minus, Plus, Menu, ArrowDown, Smartphone, Undo2 } from 'lucide-react';
import { MATERIAL_BY_ID } from './data/materials';
import { PRESETS } from './data/presets';
import { sandboxAudio } from './engine/audio';
import { WebGL2SandboxRenderer } from './engine/rendererWebGL2';
import { CellInspectInfo, SandboxSimulation, WorldSnapshot } from './engine/simulation';
import { FIXED_DT_MS, MAX_FRAME_DELTA_MS, MAX_STEPS_PER_FRAME, STEP_BUDGET_MS } from './engine/tuning';
import { MAT_STATE, STATE_SOLID } from './engine/materialsTable';
import { Toolbox } from './components/Toolbox';
import { TitleScreen } from './components/TitleScreen';
import { PauseModal, SaveLoadModal, SettingsGuideModal } from './components/Modals';
import {
  Entity,
  GameState,
  MAT,
  MatId,
  SandboxSettings,
  SaveSlot,
  ViewMode,
  WorldSize,
} from './types/sandbox';

const SETTINGS_KEY = 'elemental_sandbox_settings_v1';
const SAVES_KEY = 'elemental_sandbox_saves_v1';
const AUTOSAVE_KEY = 'elemental_sandbox_autosave_v1';

const DEFAULT_SETTINGS: SandboxSettings = {
  worldSize: 'medium',
  brushSize: 3,
  ambientTemp: 22,
  rotationEnabled: false,
  gravityAngle: 0,
  muted: false,
};

function loadInitialSettings(): SandboxSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function loadInitialSaves(): SaveSlot[] {
  try {
    const raw = localStorage.getItem(SAVES_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return [];
}

/** Draws a preset's text labels (and live binary readouts) on the 2D overlay canvas. */
function drawPresetLabels(ctx: CanvasRenderingContext2D, sim: SandboxSimulation, sx: number, sy: number): void {
  const labels = sim.labels;
  if (!labels.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    let text = l.text;
    if (l.bits) {
      let v = 0;
      for (let j = 0; j < l.bits.cells.length; j++) {
        const [cx, cy] = l.bits.cells[j];
        const idx = cy * sim.width + cx;
        const on = l.bits.kind === 'switch' ? sim.grid.data[idx] > 0 : sim.grid.getVolt(idx) > 1;
        if (on) v |= 1 << j;
      }
      text += String(v);
    }
    ctx.font = `600 ${Math.max(8, (l.size ?? 3) * sy)}px system-ui, sans-serif`;
    ctx.lineWidth = Math.max(2, sy * 0.6);
    ctx.strokeStyle = 'rgba(15, 12, 35, 0.9)';
    ctx.fillStyle = l.color ?? '#e2e8f0';
    const px = l.x * sx;
    const py = l.y * sy;
    ctx.strokeText(text, px, py);
    ctx.fillText(text, px, py);
  }
  ctx.restore();
}

export default function App() {
  const getSim = useCallback(() => simRef.current, []);
  const [wide, setWide] = useState(false);
  const applyViewRef = useRef<(s: number, tx: number, ty: number) => void>(() => {});
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [settings, setSettings] = useState<SandboxSettings>(loadInitialSettings);
  const [saves, setSaves] = useState<SaveSlot[]>(loadInitialSaves);

  const [selectedId, setSelectedId] = useState<MatId>(MAT.SAND);
  const undoRef = useRef<WorldSnapshot[]>([]);
  const [undoCount, setUndoCount] = useState(0);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasAutosave, setHasAutosave] = useState(() => {
    try {
      return !!localStorage.getItem(AUTOSAVE_KEY);
    } catch {
      return false;
    }
  });
  const [laserDir, setLaserDir] = useState(0);
  const laserDirRef = useRef(0);
  laserDirRef.current = laserDir;
  const [toolTemp, setToolTemp] = useState(22);
  const toolTempRef = useRef(22);
  toolTempRef.current = toolTemp;
  const [isTapMode, setIsTapMode] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('normal');
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const speedRef = useRef<number>(1);
  speedRef.current = speed;
  const [tiltNote, setTiltNote] = useState('');
  const [activeModal, setActiveModal] = useState<'none' | 'save' | 'settings'>('none');
  const [inspectInfo, setInspectInfo] = useState<CellInspectInfo | null>(null);

  // Refs for isolated 60fps simulation & WebGL2 render loop
  const simRef = useRef<SandboxSimulation | null>(null);
  // whoever was last tapped with the hand tool
  const [personId, setPersonId] = useState<number | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glRendererRef = useRef<WebGL2SandboxRenderer | null>(null);
  const flatRef = useRef<HTMLCanvasElement | null>(null);
  const glFailedRef = useRef<boolean>(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const gameStateRef = useRef(gameState);
  const viewModeRef = useRef(viewMode);
  const selectedIdRef = useRef(selectedId);
  const isTapModeRef = useRef(isTapMode);
  const settingsRef = useRef(settings);

  gameStateRef.current = gameState;
  viewModeRef.current = viewMode;
  selectedIdRef.current = selectedId;
  isTapModeRef.current = isTapMode;
  settingsRef.current = settings;
  const playing = useCallback(() => gameStateRef.current === 'PLAYING', []);
  const chiefWords = useChief(simRef, playing);

  // Track multi-touch pointers & dragged entity
  const pointersRef = useRef<Map<number, { gx: number; gy: number; draggedEnt: Entity | null }>>(
    new Map()
  );
  const hoverGridRef = useRef<{ gx: number; gy: number } | null>(null);

  // Initialize simulation once with lively Frog Pond backdrop for Title Screen
  if (!simRef.current) {
    const sim = new SandboxSimulation(settings.worldSize, settings.ambientTemp);
    PRESETS[0].build(sim.width, sim.height, sim.setCell, sim.spawnEntity, sim.setCellData);
    simRef.current = sim;
    sandboxAudio.muted = settings.muted;
  }

  // Persist settings
  useEffect(() => {
    // Block page-level zoom (pinch, iOS gestures, ctrl+wheel, double-tap) so the HUD never scales or drifts
    const stop = (e: Event) => e.preventDefault();
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length > 1) e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) e.preventDefault();
    };
    document.addEventListener('gesturestart', stop);
    document.addEventListener('gesturechange', stop);
    document.addEventListener('gestureend', stop);
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    document.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', stop);
      document.removeEventListener('gesturechange', stop);
      document.removeEventListener('gestureend', stop);
      document.removeEventListener('touchmove', onTouchMove);
      document.removeEventListener('wheel', onWheel);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    sandboxAudio.muted = settings.muted;
    if (simRef.current) {
      simRef.current.ambientTemp = settings.ambientTemp;
      simRef.current.gravityAngle = settings.gravityAngle;
    }
  }, [settings]);

  // Persist saves
  useEffect(() => {
    try {
      localStorage.setItem(SAVES_KEY, JSON.stringify(saves));
    } catch {
      // ignore
    }
  }, [saves]);

  const pushUndo = () => {
    const sim = simRef.current;
    if (!sim) return;
    undoRef.current.push(sim.captureSnapshot());
    if (undoRef.current.length > 12) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
  };

  const clearUndo = () => {
    undoRef.current = [];
    setUndoCount(0);
  };

  const handleUndo = () => {
    const sim = simRef.current;
    const sn = undoRef.current.pop();
    setUndoCount(undoRef.current.length);
    if (!sim || !sn) return;
    sim.restoreSnapshot(sn);
    sandboxAudio.playUndo();
  };
  const handleUndoRef = useRef(handleUndo);
  handleUndoRef.current = handleUndo;

  // Autosave the world every 15 s and when the page is hidden, so closing the tab loses nothing
  useEffect(() => {
    if (gameState === 'TITLE_MENU') return;
    const save = () => {
      const sim = simRef.current;
      if (!sim) return;
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(sim.serialize('Autosave', 'autosave')));
        setHasAutosave(true);
      } catch {
        // storage full or blocked: skip silently
      }
    };
    // saving the whole world takes a moment: not often, and when the browser has nothing better to do
    const later = () => (window.requestIdleCallback ? window.requestIdleCallback(save, { timeout: 4000 }) : save());
    const timer = window.setInterval(later, 45000);
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', save);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', save);
    };
  }, [gameState]);

  const handleContinue = () => {
    const sim = simRef.current;
    if (!sim) return;
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (!raw) return;
      const slot = JSON.parse(raw) as SaveSlot;
      sim.deserialize(slot);
      const sizeMatch: WorldSize = slot.width <= 165 ? 'small' : slot.width <= 250 || slot.height <= 160 ? 'medium' : 'large';
      setSettings((s) => ({ ...s, worldSize: sizeMatch }));
      clearUndo();
      setGameState('PLAYING');
      sandboxAudio.playTap(580, 0.06, 0.05);
    } catch {
      setHasAutosave(false);
    }
  };

  // back to the chosen world size after a map that brought its own
  const restoreSize = (sim: SandboxSimulation) => {
    const size = settingsRef.current.worldSize;
    const dims = WORLD_DIMS[size];
    if (sim.width !== dims.w || sim.height !== dims.h) sim.resize(size);
  };

  // Helper to load a built-in preset
  const loadPreset = useCallback((presetId: string, dims?: { w: number; h: number }) => {
    const sim = simRef.current;
    if (!sim) return;
    const preset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0];
    const size = dims ?? preset.size;
    if (size) sim.resizeDims(size.w, size.h);
    else restoreSize(sim);
    sim.clear();
    setFrozen(false);
    clearUndo();
    const view = preset.build(sim.width, sim.height, sim.setCell, sim.spawnEntity, sim.setCellData);
    sim.labels = (view && view.labels) || [];
    sim.scene = (view && view.scene) || undefined;
    if (view && view.plan) Object.assign(storeOf(sim.grid), structuredClone(view.plan));
    // Zoom the camera onto the preset's area of interest (e.g. the calculator) once the world is on screen
    window.setTimeout(() => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || !rect.width) return;
      const f = view && view.focus;
      if (!f) {
        applyView(1, 0, 0);
        return;
      }
      const px = (rect.width * spanOf(sim, rect)) / sim.width;
      const py = rect.height / sim.height;
      const s = Math.max(1, Math.min(8, Math.min(rect.width / (f.w * px), rect.height / (f.h * py))));
      const cx = (f.x + f.w / 2) * px;
      const cy = (f.y + f.h / 2) * py;
      applyView(s, rect.width / 2 - cx * s, rect.height / 2 - cy * s);
    }, 150);
    sandboxAudio.playTap(600, 0.06, 0.05);
  }, []);

  const handleStartFromTitle = useCallback(
    (presetId?: string, dims?: { w: number; h: number }) => {
      setFrozen(false);
      if (presetId) {
        loadPreset(presetId, dims);
      } else {
        // Start with clean open canvas or keep backdrop? Give user a clean canvas when clicking Start Sandbox!
        const sim = simRef.current;
        if (sim) {
          if (dims) sim.resizeDims(dims.w, dims.h);
          else restoreSize(sim);
        }
        sim?.clear();
      }
      setGameState('PLAYING');
      sandboxAudio.playTap(580, 0.06, 0.05);
    },
    [loadPreset]
  );

  const cycleViewMode = useCallback(() => {
    setViewMode((prev) => {
      const next: ViewMode =
        prev === 'normal' ? 'infrared' : prev === 'infrared' ? 'circuit' : 'normal';
      sandboxAudio.playTap(next === 'normal' ? 480 : next === 'infrared' ? 620 : 760, 0.05, 0.045);
      return next;
    });
  }, []);

  // the pause button holds the world still; drawing, moving about and the tools carry on
  const [frozen, setFrozen] = useState(false);
  const frozenRef = useRef(false);
  frozenRef.current = frozen;
  const toggleFreeze = useCallback(() => setFrozen((f) => !f), []);

  const togglePause = useCallback(() => {
    setGameState((prev) => {
      if (prev === 'PLAYING') return 'PAUSED';
      if (prev === 'PAUSED') return 'PLAYING';
      return prev;
    });
  }, []);

  const handleNewWorld = useCallback(() => {
    const sim = simRef.current;
    if (sim) {
      undoRef.current.push(sim.captureSnapshot());
      if (undoRef.current.length > 12) undoRef.current.shift();
      setUndoCount(undoRef.current.length);
      sim.clear();
    }
    sandboxAudio.playTap(440, 0.05, 0.04);
  }, []);
  const openSaveModal = useCallback(() => setActiveModal('save'), []);
  const openSettingsModal = useCallback(() => setActiveModal('settings'), []);

  const handleSelectMaterial = useCallback((id: MatId) => {
    const def = MATERIAL_BY_ID[id];
    setSelectedId((prevId) => {
      if (prevId === id && def?.canTap) {
        setIsTapMode((t) => {
          sandboxAudio.playTap(!t ? 720 : 480, 0.05, 0.05);
          return !t;
        });
      } else {
        setIsTapMode(false);
        sandboxAudio.playTap(540, 0.04, 0.035);
      }
      return id;
    });
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      if (gameStateRef.current === 'TITLE_MENU') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handleStartFromTitle();
        }
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeModal !== 'none') {
          setActiveModal('none');
        } else {
          togglePause();
        }
        return;
      }

      if (activeModal !== 'none') return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndoRef.current();
        return;
      }

      if (e.key === ' ') {
        e.preventDefault();
        toggleFreeze();
      } else if (e.key.toLowerCase() === 'v') {
        cycleViewMode();
      } else if (e.key.toLowerCase() === 'e') {
        handleSelectMaterial(MAT.TOOL_ERASER);
      } else if (e.key.toLowerCase() === 'p') {
        handleSelectMaterial(MAT.TOOL_PROBE);
      } else if (e.key === '[' || e.key === '-') {
        setSettings((s) => ({ ...s, brushSize: Math.max(1, s.brushSize - 1) }));
      } else if (e.key === ']' || e.key === '=') {
        setSettings((s) => ({ ...s, brushSize: Math.min(24, s.brushSize + 1) }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeModal, cycleViewMode, handleSelectMaterial, handleStartFromTitle, togglePause, toggleFreeze]);

  // Main isolated 60fps simulation & WebGL2 render loop
  useEffect(() => {
    let rafId = 0;
    let lastInspectAt = 0;
    let shaking = false;
    const reduceMotion = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let lastInspectKey = "";
    let lastTime = performance.now();
    let accumulatorMs = 0;
    let forceFullUpload = true;
    let prevGridW = 0;
    let prevGridH = 0;

    let frameAvg = 16;
    let lowRes = false;
    let lowResAt = 0;
    let flatAge = 2;
    // zoomed out, the sky carries on above the map and the earth below it
    let frames = 0;
    let backed = false;
    const edge = document.createElement('canvas');
    edge.width = 1;
    edge.height = 2;
    const edgeCtx = edge.getContext('2d', { willReadFrequently: true })!;
    const backdrop = (world: HTMLCanvasElement[], box: HTMLElement) => {
      const v = viewRef.current;
      if (v.s >= 0.999) {
        if (backed) box.style.background = '';
        backed = false;
        return;
      }
      if (frames++ % 8 !== 0) return;
      edgeCtx.clearRect(0, 0, 1, 2);
      for (const c of world) {
        edgeCtx.drawImage(c, 0, 0, c.width, 2, 0, 0, 1, 1);
        edgeCtx.drawImage(c, 0, c.height - 2, c.width, 2, 0, 1, 1, 1);
      }
      const d = edgeCtx.getImageData(0, 0, 1, 2).data;
      const seam = Math.round(v.ty) + 1;
      box.style.background = `linear-gradient(rgb(${d[0]},${d[1]},${d[2]}) ${seam}px, rgb(${d[4]},${d[5]},${d[6]}) ${seam}px)`;
      backed = true;
    };
    let drawTick = 0;

    const frame = (now: number) => {
      rafId = requestAnimationFrame(frame);
      const rawDelta = now - lastTime;
      lastTime = now;
      const deltaMs = rawDelta > MAX_FRAME_DELTA_MS ? MAX_FRAME_DELTA_MS : rawDelta < 0 ? 0 : rawDelta;

      const sim = simRef.current;
      const glCanvas = glCanvasRef.current;
      const overlayCanvas = overlayCanvasRef.current;
      const container = containerRef.current;
      if (!sim || !glCanvas || !overlayCanvas || !container) return;

      const rect = container.getBoundingClientRect();
      const span = spanOf(sim, rect);
      const layout = `${sim.width}x${sim.height}:${Math.round(rect.width)}x${Math.round(rect.height)}`;
      if (worldRef.current && worldRef.current.dataset.layout !== layout) {
        worldRef.current.dataset.layout = layout;
        worldRef.current.style.width = `${span * 100}%`;
        setWide(span > 1);
        applyViewRef.current(1, 0, 0);
      }
      const targetW = Math.max(1, Math.floor(rect.width * span));
      const targetH = Math.max(1, Math.floor(rect.height));
      // a phone that cannot keep up draws at a lower resolution until it can
      frameAvg += (rawDelta > MAX_FRAME_DELTA_MS ? 0 : (rawDelta - frameAvg) * 0.05);
      if (!lowRes && frameAvg > 30) lowRes = true;
      else if (lowRes && frameAvg < 18 && now - lowResAt > 8000) lowRes = false;
      if (lowRes && frameAvg > 30) lowResAt = now;
      // beyond about two million dots there is nothing more to see in cells this size, only lag
      const dpr = Math.min(window.devicePixelRatio || 1, lowRes ? 1 : 2, Math.max(0.75, Math.sqrt(2_000_000 / (targetW * targetH))));
      const glW = Math.max(1, Math.floor(targetW * dpr));
      const glH = Math.max(1, Math.floor(targetH * dpr));

      if (glCanvas.width !== glW || glCanvas.height !== glH) {
        glCanvas.width = glW;
        glCanvas.height = glH;
      }
      if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
        overlayCanvas.width = targetW;
        overlayCanvas.height = targetH;
      }

      if (prevGridW !== sim.width || prevGridH !== sim.height) {
        prevGridW = sim.width;
        prevGridH = sim.height;
        forceFullUpload = true;
      }

      // Fixed 60 Hz timestep with accumulator; max 4 steps per frame
      if (gameStateRef.current !== 'PAUSED') {
        const rate = speedRef.current;
        const maxSteps = MAX_STEPS_PER_FRAME * rate;
        accumulatorMs += deltaMs * rate;
        let steps = 0;
        sim.toolTempC = toolTempRef.current;
        sim.laserDir = laserDirRef.current;
        if (sim.gravityAngle !== settingsRef.current.gravityAngle) {
          sim.gravityAngle = settingsRef.current.gravityAngle;
          sim.grid.wakeAllChunks();
        }
        // Hold-to-pour: a held pointer keeps emitting material even when the finger is still.
        // It runs once per simulation step, so the pour speeds up with everything else.
        const pour = () => {
          if (gameStateRef.current !== 'PLAYING') return;
          const tid = selectedIdRef.current;
          const st = MAT_STATE[tid];
          const pourable =
            tid !== MAT.TOOL_PROBE && tid !== MAT.TOOL_CHARGE && tid !== MAT.TOOL_ERASER &&
            tid < MAT.ENT_BALL && st !== STATE_SOLID && !isTapModeRef.current;
          if (pourable) {
            pointersRef.current.forEach((ptr) => {
              if (!ptr.draggedEnt) sim.paintBrush(ptr.gx, ptr.gy, settingsRef.current.brushSize, tid, false);
            });
          }
        };
        const began = performance.now();
        if (frozenRef.current) {
          pour();
          accumulatorMs = 0;
        }
        while (accumulatorMs >= FIXED_DT_MS && steps < maxSteps) {
          pour();
          sim.step();
          accumulatorMs -= FIXED_DT_MS;
          steps++;
          // when the world is heavy, run it slower rather than let the picture stutter; the speed
          // button gives the world more of each frame, or it could never go faster on a phone
          if (performance.now() - began > STEP_BUDGET_MS * Math.min(rate, 2)) {
            accumulatorMs = 0;
            break;
          }
        }
        if (steps === maxSteps && accumulatorMs >= FIXED_DT_MS) {
          accumulatorMs = 0;
        }
      } else {
        accumulatorMs = 0;
      }

      // The picture gives way to the world: at top speed, without the graphics card, or on a
      // struggling machine it is drawn every other frame (thirty a second is plenty)
      drawTick ^= 1;
      const spare = speedRef.current >= 4 || glFailedRef.current || (lowRes && frameAvg > 24);
      if (spare && drawTick && !forceFullUpload) return;

      // Primary path: WebGL2 dual-texture + multi-mode shader + additive FX overlays
      if (!glFailedRef.current) {
        if (!glRendererRef.current) {
          try {
            // (adding #2d to the address skips the graphics card altogether)
            if (window.location.hash.includes('2d')) throw new Error('plain drawing asked for');
            const made = new WebGL2SandboxRenderer(glCanvas, sim.width, sim.height);
            if (!made.selfTest()) {
              made.dispose();
              throw new Error('WebGL2 draws nothing here');
            }
            glCanvas.addEventListener('webglcontextlost', () => {
              glFailedRef.current = true;
              glCanvas.style.visibility = 'hidden';
            });
            glRendererRef.current = made;
            forceFullUpload = true;
          } catch {
            glFailedRef.current = true;
            glCanvas.style.visibility = 'hidden';
          }
        }
      }

      const overlayCtx = overlayCanvas.getContext('2d');
      if (!overlayCtx) return;

      const scaleX = targetW / sim.width;
      const scaleY = targetH / sim.height;

      const renderer = glRendererRef.current;
      if (renderer && !glFailedRef.current) {
        renderer.allocateGridTextures(sim.width, sim.height);
        sim.syncWebGLGrid(renderer, forceFullUpload);
        forceFullUpload = false;
        // Explosion screen shake (skipped for reduced-motion users); eased out each frame
        if (sim.shake > 0.01 && !reduceMotion) {
          const v = viewRef.current;
          const amp = sim.shake * 9;
          const sx = (Math.random() - 0.5) * 2 * amp;
          const sy = (Math.random() - 0.5) * 2 * amp;
          if (worldRef.current) worldRef.current.style.transform = `translate(${v.tx + sx}px, ${v.ty + sy}px) scale(${v.s})`;
          sim.shake *= 0.86;
          shaking = true;
        } else if (shaking) {
          sim.shake = 0;
          shaking = false;
          const v = viewRef.current;
          if (worldRef.current) worldRef.current.style.transform = `translate(${v.tx}px, ${v.ty}px) scale(${v.s})`;
        }
        renderer.render(glW, glH, viewModeRef.current, sim.tickCount, sim.effects, sim.electronics, sim.scene);

        overlayCtx.clearRect(0, 0, targetW, targetH);
        sim.renderEntities(overlayCtx, scaleX, scaleY);
        drawPresetLabels(overlayCtx, sim, scaleX, scaleY);
      } else {
        // Fallback 2D canvas path: the world is painted cell for cell, then stretched to fit
        const flat = (flatRef.current ??= document.createElement('canvas'));
        if (flat.width !== sim.width || flat.height !== sim.height) {
          flat.width = sim.width;
          flat.height = sim.height;
        }
        const flatCtx = flat.getContext('2d')!;
        // repainting every cell is the dear part, so it is done less often than the people move
        flatAge = (flatAge + 1) % 3;
        if (flatAge === 0 || forceFullUpload) {
          sim.renderToContext(flatCtx, viewModeRef.current);
          forceFullUpload = false;
        }
        overlayCtx.imageSmoothingEnabled = false;
        overlayCtx.drawImage(flat, 0, 0, targetW, targetH);
        sim.renderOverlays(overlayCtx, scaleX, scaleY);
        drawPresetLabels(overlayCtx, sim, scaleX, scaleY);
      }

      backdrop(glFailedRef.current ? [overlayCanvas] : [glCanvas, overlayCanvas], container);

      // Draw subtle brush preview cursor when hovering
      const hg = hoverGridRef.current;
      if (hg && gameStateRef.current === 'PLAYING') {
        const r =
          selectedIdRef.current === MAT.TOOL_PROBE || selectedIdRef.current >= MAT.ENT_BALL
            ? 2
            : settingsRef.current.brushSize;
        overlayCtx.save();
        overlayCtx.strokeStyle = isTapModeRef.current
          ? 'rgba(56, 189, 248, 0.85)'
          : 'rgba(255, 255, 255, 0.55)';
        overlayCtx.lineWidth = 1.25;
        overlayCtx.beginPath();
        overlayCtx.arc(
          (hg.gx + 0.5) * scaleX,
          (hg.gy + 0.5) * scaleY,
          Math.max(4, r * Math.min(scaleX, scaleY)),
          0,
          Math.PI * 2
        );
        overlayCtx.stroke();
        overlayCtx.restore();

        if (now - lastInspectAt > 150) {
          lastInspectAt = now;
          const info = sim.inspectCell(hg.gx, hg.gy);
          const key = info ? `${info.x},${info.y},${info.matId},${Math.round(info.temp)},${Math.round(info.volt)},${info.bus}` : '';
          if (key !== lastInspectKey) {
            lastInspectKey = key;
            setInspectInfo(info);
          }
        }
      }
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      glRendererRef.current?.dispose();
      glRendererRef.current = null;
    };
  }, []);

  const setGravity = useCallback((deg: number) => {
    setSettings((prev) => (prev.gravityAngle === deg ? prev : { ...prev, gravityAngle: deg }));
  }, []);

  // Tilt-to-pour: phone orientation drives gravity (needs a device that exposes motion sensors)
  const tiltOn = settings.rotationEnabled;
  useEffect(() => {
    if (!tiltOn) return;
    let got = false;
    let sx = 0;
    let sy = 1;
    let lastBucket = Number.NaN;
    const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null) return;
      got = true;
      const ax = isIOS ? -a.x : a.x;
      const ay = isIOS ? -a.y : a.y;
      // screen-space gravity direction (y down), smoothed
      sx += (-ax - sx) * 0.2;
      sy += (ay - sy) * 0.2;
      if (Math.hypot(sx, sy) < 2.5) return; // phone lying flat: keep the last direction
      let deg = (Math.atan2(-sx, sy) * 180) / Math.PI;
      if (Math.abs(deg) < 12) deg = 0;
      const bucket = Math.round(deg / 15) * 15;
      if (bucket !== lastBucket) {
        lastBucket = bucket;
        setGravity(bucket);
      }
    };
    window.addEventListener('devicemotion', onMotion);
    const t = window.setTimeout(() => {
      if (!got) {
        setSettings((prev) => ({ ...prev, rotationEnabled: false }));
        setTiltNote('Motion sensors are not available in this view. Open the game in your phone browser, or use the gravity arrow.');
        window.setTimeout(() => setTiltNote(''), 5000);
      }
    }, 1800);
    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.clearTimeout(t);
    };
  }, [tiltOn, setGravity]);

  const toggleTilt = async () => {
    if (tiltOn) {
      setSettings((prev) => ({ ...prev, rotationEnabled: false, gravityAngle: 0 }));
      return;
    }
    try {
      const DME = (window as any).DeviceMotionEvent;
      if (DME && typeof DME.requestPermission === 'function') {
        const res = await DME.requestPermission();
        if (res !== 'granted') {
          setTiltNote('Motion sensors are blocked here. Open the game in your phone browser, or use the gravity arrow.');
          window.setTimeout(() => setTiltNote(''), 5000);
          return;
        }
      }
    } catch {
      /* fall through: the timeout reports missing sensors */
    }
    setSettings((prev) => ({ ...prev, rotationEnabled: true }));
  };

  // Coordinate mapping helper
  const clientToGrid = (clientX: number, clientY: number) => {
    const disp = overlayCanvasRef.current;
    const sim = simRef.current;
    if (!disp || !sim) return { gx: 0, gy: 0 };
    const rect = disp.getBoundingClientRect();
    const gx = Math.max(
      0,
      Math.min(sim.width - 1, Math.floor(((clientX - rect.left) / rect.width) * sim.width))
    );
    const gy = Math.max(
      0,
      Math.min(sim.height - 1, Math.floor(((clientY - rect.top) / rect.height) * sim.height))
    );
    return { gx, gy };
  };

  // Bresenham stroke interpolation
  const paintStroke = (x0: number, y0: number, x1: number, y1: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const toolId = selectedIdRef.current;
    const radius = settingsRef.current.brushSize;
    const tapMode = isTapModeRef.current;

    // Entities only spawn once per pointer move step if distant, or single click
    if (toolId >= MAT.ENT_BALL && toolId <= MAT.ENT_FISH && !tapMode) {
      sim.paintBrush(x1, y1, radius, toolId, false);
      return;
    }

    let dx = Math.abs(x1 - x0);
    let dy = Math.abs(y1 - y0);
    let sx = x0 < x1 ? 1 : -1;
    let sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    let x = x0;
    let y = y0;
    while (true) {
      sim.paintBrush(x, y, radius, toolId, tapMode);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
  };

  // ===== Zoom & pan: two fingers pinch/pan the world, one finger draws =====
  const viewRef = useRef({ s: 1, tx: 0, ty: 0 });
  const worldRef = useRef<HTMLDivElement | null>(null);
  const [zoomLabel, setZoomLabel] = useState(1);
  const touchPosRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const ignoredRef = useRef<Set<number>>(new Set());
  const pendingRef = useRef<{ id: number; timer: number } | null>(null);
  const gestureRef = useRef<{ active: boolean; d0: number; cx0: number; cy0: number; s0: number; tx0: number; ty0: number }>({
    active: false, d0: 1, cx0: 0, cy0: 0, s0: 1, tx0: 0, ty0: 0,
  });

  /** A wide map can be zoomed out until the whole of it fits across the screen. */
  const clampZoom = (s: number) =>
    Math.max(Math.min(1, 1 / (simRef.current ? spanOf(simRef.current, containerRef.current?.getBoundingClientRect()) : 1)), Math.min(8, s));

  const applyView = (s: number, tx: number, ty: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const W = rect?.width ?? 0;
    const H = rect?.height ?? 0;
    const ns = clampZoom(s);
    const span = simRef.current ? spanOf(simRef.current, rect) : 1;
    // a map narrower than the screen stands in the middle of it
    const nx = ns * span <= 1 ? (W * (1 - ns * span)) / 2 : Math.max(W * (1 - ns * span), Math.min(0, tx));
    // zoomed out past the screen's height, the map sits in the middle
    const ny = ns < 1 ? (H * (1 - ns)) / 2 : Math.max(H * (1 - ns), Math.min(0, ty));
    viewRef.current = { s: ns, tx: nx, ty: ny };
    if (worldRef.current) worldRef.current.style.transform = `translate(${nx}px, ${ny}px) scale(${ns})`;
    setZoomLabel((prev) => (Math.abs(prev - ns) > 0.01 ? ns : prev));
  };

  applyViewRef.current = applyView;

  /** Zoom about the middle of the screen. */
  const zoomStep = (factor: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // hold the ground still, so zooming in never lands on empty sky
    const v = viewRef.current;
    const ground = v.ty + rect.height * 0.74 * v.s;
    zoomAround(rect.width / 2, Math.max(0, Math.min(rect.height * 0.74, ground)), factor);
  };

  const zoomAround = (cx: number, cy: number, factor: number) => {
    const v = viewRef.current;
    const ns = clampZoom(v.s * factor);
    const wx = (cx - v.tx) / v.s;
    const wy = (cy - v.ty) / v.s;
    applyView(ns, cx - wx * ns, cy - wy * ns);
  };

  const cancelPending = () => {
    if (pendingRef.current) {
      window.clearTimeout(pendingRef.current.timer);
      pendingRef.current = null;
    }
  };

  const beginGesture = () => {
    cancelPending();
    // Anything a first finger already started is dropped; both fingers are ignored for drawing
    pointersRef.current.forEach((p) => {
      if (p.draggedEnt) p.draggedEnt.held = false;
    });
    pointersRef.current.clear();
    setIsDrawing(false);
    const pts = Array.from(touchPosRef.current.entries());
    pts.forEach(([id]) => ignoredRef.current.add(id));
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || pts.length < 2) return;
    const [, a] = pts[0];
    const [, b] = pts[1];
    const v = viewRef.current;
    gestureRef.current = {
      active: true,
      d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      cx0: (a.x + b.x) / 2 - rect.left,
      cy0: (a.y + b.y) / 2 - rect.top,
      s0: v.s,
      tx0: v.tx,
      ty0: v.ty,
    };
  };

  const updateGesture = () => {
    const g = gestureRef.current;
    const rect = containerRef.current?.getBoundingClientRect();
    const pts = Array.from(touchPosRef.current.values());
    if (!g.active || !rect || pts.length < 2) return;
    const a = pts[0];
    const b = pts[1];
    const d = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const cx = (a.x + b.x) / 2 - rect.left;
    const cy = (a.y + b.y) / 2 - rect.top;
    const ns = clampZoom(g.s0 * (d / g.d0));
    const wx = (g.cx0 - g.tx0) / g.s0;
    const wy = (g.cy0 - g.ty0) / g.s0;
    applyView(ns, cx - wx * ns, cy - wy * ns);
  };

  const beginDraw = (pointerId: number, clientX: number, clientY: number) => {
    const sim = simRef.current;
    if (!sim) return;
    const { gx, gy } = clientToGrid(clientX, clientY);
    hoverGridRef.current = { gx, gy };

    const toolId = selectedIdRef.current;
    if (toolId !== MAT.TOOL_PROBE && toolId !== MAT.TOOL_CHARGE) pushUndo();
    setIsDrawing(true);
    if (toolId === MAT.TOOL_PROBE) {
      // Grab nearest entity or toggle Switch
      let nearest: Entity | null = null;
      let bestDist = 10;
      for (const ent of sim.entities) {
        const d = Math.hypot(ent.x - gx, ent.y - gy);
        if (d < bestDist) {
          bestDist = d;
          nearest = ent;
        }
      }
      setPersonId(nearest?.body?.kind === 'human' ? nearest.id : null);
      if (nearest) {
        nearest.held = true;
        nearest.vx = 0;
        nearest.vy = 0;
      } else {
        sim.toggleSwitchAt(gx, gy, 3);
      }
      pointersRef.current.set(pointerId, { gx, gy, draggedEnt: nearest });
      return;
    }

    if (toolId === MAT.TOOL_CHARGE) {
      sim.toggleSwitchAt(gx, gy, 2);
    }

    pointersRef.current.set(pointerId, { gx, gy, draggedEnt: null });
    if (toolId !== MAT.TOOL_CHARGE && toolId !== MAT.TOOL_ERASER && toolId < MAT.ENT_BALL) sandboxAudio.playMaterial(toolId);
    paintStroke(gx, gy, gx, gy);
  };

  // A touch waits a moment before drawing so a second finger can turn it into a pinch instead
  const flushPending = () => {
    const p = pendingRef.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    pendingRef.current = null;
    const pos = touchPosRef.current.get(p.id);
    if (pos && !ignoredRef.current.has(p.id)) beginDraw(p.id, pos.x, pos.y);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (gameState !== 'PLAYING') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (!simRef.current) return;

    if (e.pointerType === 'touch') {
      touchPosRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPosRef.current.size >= 2) {
        beginGesture();
        return;
      }
      const id = e.pointerId;
      pendingRef.current = { id, timer: window.setTimeout(flushPending, 90) };
      const { gx, gy } = clientToGrid(e.clientX, e.clientY);
      hoverGridRef.current = { gx, gy };
      return;
    }
    beginDraw(e.pointerId, e.clientX, e.clientY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { gx, gy } = clientToGrid(e.clientX, e.clientY);
    hoverGridRef.current = { gx, gy };

    if (e.pointerType === 'touch' && touchPosRef.current.has(e.pointerId)) {
      touchPosRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (gestureRef.current.active) {
        updateGesture();
        return;
      }
      if (ignoredRef.current.has(e.pointerId)) return;
      if (pendingRef.current?.id === e.pointerId) flushPending();
    }

    const active = pointersRef.current.get(e.pointerId);
    if (!active || gameState !== 'PLAYING') return;

    if (active.draggedEnt) {
      active.draggedEnt.vx = (gx - active.gx) * 0.65;
      active.draggedEnt.vy = (gy - active.gy) * 0.65;
      active.draggedEnt.x = gx;
      active.draggedEnt.y = gy;
      active.gx = gx;
      active.gy = gy;
      return;
    }

    if (selectedIdRef.current === MAT.TOOL_PROBE) {
      active.gx = gx;
      active.gy = gy;
      return;
    }

    // Avoid spamming entities on drag
    if (selectedIdRef.current >= MAT.ENT_BALL && selectedIdRef.current <= MAT.ENT_CRAB && !isTapModeRef.current) {
      if (Math.hypot(gx - active.gx, gy - active.gy) > 7) {
        paintStroke(gx, gy, gx, gy);
        active.gx = gx;
        active.gy = gy;
      }
      return;
    }

    paintStroke(active.gx, active.gy, gx, gy);
    active.gx = gx;
    active.gy = gy;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') {
      // A quick tap that never moved still draws its dot
      if (pendingRef.current?.id === e.pointerId) flushPending();
      touchPosRef.current.delete(e.pointerId);
      ignoredRef.current.delete(e.pointerId);
      if (gestureRef.current.active && touchPosRef.current.size < 2) gestureRef.current.active = false;
    }
    const active = pointersRef.current.get(e.pointerId);
    if (active?.draggedEnt) {
      active.draggedEnt.held = false;
    }
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size === 0) setIsDrawing(false);
  };

  // Mouse wheel zooms around the cursor
  useEffect(() => {
    const el = overlayCanvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const v = viewRef.current;
        applyView(v.s, v.tx - e.deltaX, v.ty);
        return;
      }
      zoomAround(e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameState]);

  const handleSaveSlot = (name: string) => {
    const sim = simRef.current;
    if (!sim) return;
    const slot = sim.serialize(name, `${Date.now()}`);
    setSaves((prev) => [slot, ...prev]);
    sandboxAudio.playSaved();
  };

  const handleLoadSlot = (slot: SaveSlot) => {
    const sim = simRef.current;
    if (!sim) return;
    sim.deserialize(slot);
    clearUndo();
    const sizeMatch: WorldSize = slot.width <= 165 ? 'small' : slot.width <= 250 || slot.height <= 160 ? 'medium' : 'large';
    setSettings((s) => ({ ...s, worldSize: sizeMatch }));
    sandboxAudio.playTap(600, 0.06, 0.05);
  };

  const handleDeleteSlot = (id: string) => {
    setSaves((prev) => prev.filter((s) => s.id !== id));
  };

  const handleChangeWorldSize = (worldSize: WorldSize) => {
    setSettings((s) => ({ ...s, worldSize }));
    simRef.current?.resize(worldSize);
    clearUndo();
  };

  const activeDef = MATERIAL_BY_ID[selectedId];
  const inspectDef = inspectInfo && inspectInfo.matId !== MAT.EMPTY ? MATERIAL_BY_ID[inspectInfo.matId] : null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#1b1738] overflow-hidden select-none">
      {/* Main Interactive Sandbox Viewport */}
      <div ref={containerRef} className="relative flex-1 w-full overflow-hidden">
        {frozen && gameState === 'PLAYING' && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-20 rounded-lg bg-[#14112b]/90 border border-emerald-400/40 px-3 py-1.5 text-xs text-emerald-200">
            ⏸ الحركة متوقفة، وتقدر ترسم عادي
          </div>
        )}
        {tiltNote && (
          <div className="pointer-events-none absolute bottom-3 inset-x-3 z-20 rounded-lg bg-[#14112b]/90 border border-white/10 px-3 py-2 text-xs text-slate-100 text-center">
            {tiltNote}
          </div>
        )}
        {personId !== null && gameState === 'PLAYING' && simRef.current && (
          <PersonCard sim={simRef.current} id={personId} onClose={() => setPersonId(null)} />
        )}
        {wide && gameState !== 'TITLE_MENU' && (
          <div className="absolute right-2 bottom-3 z-10 flex flex-col rounded-lg border border-white/15 bg-[#1b1738]/85 overflow-hidden">
            <button onClick={() => zoomStep(1.5)} aria-label="Zoom in" className="h-11 w-11 text-xl text-slate-100 cursor-pointer">+</button>
            <button onClick={() => applyView(1, 0, 0)} aria-label="Reset zoom" className="h-9 w-11 text-[11px] text-slate-300 cursor-pointer border-t border-white/10">{zoomLabel.toFixed(1)}×</button>
            <button onClick={() => zoomStep(1 / 1.5)} aria-label="Zoom out" className="h-11 w-11 text-xl text-slate-100 cursor-pointer border-t border-white/10">−</button>
          </div>
        )}
        <div ref={worldRef} className="absolute top-0 bottom-0 left-0 w-full" style={{ transformOrigin: '0 0', willChange: 'transform' }}>
        <canvas
          ref={glCanvasRef}
          className="block w-full h-full pointer-events-none"
        />
        <canvas
          ref={overlayCanvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={() => {
            hoverGridRef.current = null;
            setInspectInfo(null);
          }}
          className="absolute inset-0 block w-full h-full touch-none cursor-crosshair"
        />
        </div>

        {chiefWords && (
          <div dir="rtl" className="pointer-events-none absolute bottom-3 inset-x-3 z-20 mx-auto max-w-sm rounded-lg border border-amber-300/40 bg-[#14112b]/90 px-3 py-2 text-sm text-amber-100">
            👑 {chiefWords}
          </div>
        )}

        {/* Low-Occlusion Top HUD Overlay */}
        {gameState !== 'TITLE_MENU' && (
          <div className={`pointer-events-none absolute top-0 inset-x-0 z-10 flex flex-wrap items-start justify-between gap-2 p-2.5 sm:p-3 transition-opacity duration-200 ${isDrawing ? 'opacity-25' : 'opacity-100'}`}>
            {/* Active Material Readout (clean unboxed surface, zero pill clutter) */}
            <div className="pointer-events-auto flex items-center gap-3 rounded-lg bg-[#14112b]/80 border border-white/10 px-3 py-1.5 text-xs">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-display font-bold text-white truncate max-w-[160px] sm:max-w-none">
                    {activeDef?.name ?? 'Tool'}
                  </span>
                  {isTapMode && activeDef?.canTap && (
                    <span className="font-mono-tabular text-[11px] font-semibold text-sky-300">
                      TAP SOURCE
                    </span>
                  )}
                  <span className="text-slate-400 hidden sm:inline">
                    · {activeDef?.state}
                  </span>
                  {activeDef && activeDef.id < MAT.ENT_BALL && activeDef.conductElec >= 0.3 && (
                    <span className="text-lime-300 text-[11px]">
                      ⚡ {activeDef.conductElec >= 0.85 ? 'Excellent' : activeDef.conductElec >= 0.55 ? 'Good' : 'Fair'} conductor
                    </span>
                  )}
                </div>
                {activeDef?.description && selectedId !== MAT.TOOL_TEMP && (
                  <p className="text-xs text-slate-200 truncate max-w-[230px] sm:max-w-[380px]">
                    {activeDef.description}
                  </p>
                )}
              </div>
            </div>

            {/* Live inspector: material, temperature and voltage under the finger/cursor (visible on phones too) */}
            {inspectInfo && (
              <div className="pointer-events-none flex items-center gap-2.5 self-start rounded-lg bg-[#14112b]/85 border border-white/10 px-3 py-1.5 font-mono-tabular text-xs text-slate-200">
                <span className="text-white font-semibold truncate max-w-[140px]">
                  {inspectDef ? inspectDef.name : 'Air'}
                </span>
                <span className="text-amber-200">{Math.round(inspectInfo.temp)}°C</span>
                {inspectDef && inspectDef.conductElec > 0 && (
                  <span className="text-lime-300" title="Electrical conductivity (0 to 1)">σ{inspectDef.conductElec.toFixed(2)}</span>
                )}
                {inspectInfo.volt > 0.1 && <span className="text-sky-300">{inspectInfo.volt.toFixed(1)}V</span>}
                {inspectInfo.bus > 0 && <span className="text-indigo-300">Bus:{inspectInfo.bus}</span>}
              </div>
            )}

            {/* Temperature tool: compact so it leaves the world visible */}
            {selectedId === MAT.TOOL_TEMP && (
              <div className="pointer-events-auto flex flex-col gap-1 self-start rounded-lg bg-[#14112b]/90 border border-white/10 px-2.5 py-1.5 text-xs w-[min(92vw,300px)]">
                <div className="flex items-center gap-2">
                  <input
                    id="tool-temp-slider"
                    type="range"
                    min={-200}
                    max={2000}
                    step={1}
                    value={toolTemp}
                    onChange={(e) => setToolTemp(Number(e.target.value))}
                    aria-label="Target temperature in Celsius"
                    className="flex-1 min-w-0 h-8 cursor-pointer"
                    style={{ accentColor: toolTemp < 0 ? '#38bdf8' : toolTemp > 400 ? '#f97316' : '#fbbf24' }}
                  />
                  <span className="font-mono-tabular w-14 text-right text-sm font-semibold text-white">{toolTemp}°C</span>
                </div>
                <div className="flex gap-1 overflow-x-auto pb-0.5">
                  {[-196, -50, 0, 22, 100, 500, 1000, 1500].map((t) => (
                    <button
                      key={t}
                      onClick={() => setToolTemp(t)}
                      className={`shrink-0 min-h-8 px-2 rounded border font-mono-tabular cursor-pointer ${
                        toolTemp === t ? 'bg-white text-[#14112b] border-white' : 'border-white/20 text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Laser Emitter: choose which way new emitters fire */}
            {selectedId === MAT.LASER && (
              <div className="pointer-events-auto flex items-center gap-3 self-start rounded-lg bg-[#14112b]/90 border border-white/10 px-2.5 py-1.5 text-xs">
                <div className="grid grid-cols-3 gap-1" role="group" aria-label="Laser direction">
                  {[
                    { d: 5, g: '↖' }, { d: 6, g: '↑' }, { d: 7, g: '↗' },
                    { d: 4, g: '←' }, { d: -1, g: '' }, { d: 0, g: '→' },
                    { d: 3, g: '↙' }, { d: 2, g: '↓' }, { d: 1, g: '↘' },
                  ].map((b, k) =>
                    b.d < 0 ? (
                      <div key={k} className="w-9 h-9 flex items-center justify-center rounded-full bg-[#ff385c]/20 text-[#ff385c] text-lg">
                        ●
                      </div>
                    ) : (
                      <button
                        key={k}
                        onClick={() => setLaserDir(b.d)}
                        aria-label={`Fire direction ${b.g}`}
                        className={`w-9 h-9 rounded border text-lg leading-none cursor-pointer ${
                          laserDir === b.d ? 'bg-white text-[#14112b] border-white' : 'border-white/20 text-slate-200 hover:bg-white/10'
                        }`}
                      >
                        {b.g}
                      </button>
                    )
                  )}
                </div>
                <p className="text-[11px] leading-snug text-slate-300 max-w-[150px]">
                  Pick the firing direction, then draw. Tap a placed emitter with the hand tool to turn it 45°.
                </p>
              </div>
            )}

            {/* Compact Telemetry & Quick Controls */}
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-lg bg-[#14112b]/80 border border-white/10 px-2.5 py-1.5 text-xs">
              <button
                onClick={handleUndo}
                disabled={undoCount === 0}
                title="Undo (Ctrl+Z)"
                aria-label="Undo last stroke"
                className="min-w-11 h-11 -m-1.5 mr-0 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer disabled:opacity-30 disabled:cursor-default"
              >
                <Undo2 className="w-4 h-4" />
              </button>
              {!wide && zoomLabel > 1.01 && (
                <button
                  onClick={() => applyView(1, 0, 0)}
                  title="Reset zoom"
                  aria-label="Reset zoom"
                  className="min-w-11 h-11 -m-1.5 mr-0 px-1.5 flex items-center justify-center rounded bg-white/10 hover:bg-white/20 text-white font-mono-tabular font-semibold cursor-pointer"
                >
                  {zoomLabel.toFixed(1)}×
                </button>
              )}
              {/* Brush Size Stepper */}
              <div className="flex items-center gap-1 pr-1.5 border-r border-white/10">
                <button
                  onClick={() => setSettings((s) => ({ ...s, brushSize: Math.max(1, s.brushSize - 1) }))}
                  title="Decrease Brush Size ([)"
                  aria-label="Decrease brush size"
                  className="w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-mono-tabular w-5 text-center text-white font-semibold">
                  {settings.brushSize}
                </span>
                <button
                  onClick={() => setSettings((s) => ({ ...s, brushSize: Math.min(24, s.brushSize + 1) }))}
                  title="Increase Brush Size (])"
                  aria-label="Increase brush size"
                  className="w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {/* Gravity: tap to rotate 45 degrees; the phone-tilt toggle drives it from the sensors */}
              <div className="flex items-center gap-0.5 pr-1.5 border-r border-white/10">
                <button
                  onClick={() => {
                    setSettings((prev) => ({
                      ...prev,
                      rotationEnabled: false,
                      gravityAngle: (((prev.gravityAngle + 45) % 360) + 360) % 360,
                    }));
                  }}
                  title="Rotate gravity 45°"
                  aria-label="Rotate gravity"
                  className="min-w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer"
                >
                  <ArrowDown
                    className="w-4 h-4 text-violet-300 transition-transform duration-200"
                    style={{ transform: `rotate(${settings.gravityAngle}deg)` }}
                  />
                </button>
                <button
                  onClick={toggleTilt}
                  title="Tilt your phone to change gravity"
                  aria-label="Toggle tilt gravity"
                  aria-pressed={tiltOn}
                  className={`min-w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 cursor-pointer ${tiltOn ? 'bg-violet-500/30' : ''}`}
                >
                  <Smartphone className={`w-4 h-4 ${tiltOn ? 'text-violet-200' : 'text-slate-300'}`} />
                </button>
              </div>

              {/* View Mode */}
              <button
                onClick={cycleViewMode}
                title="Cycle View Mode (V)"
                className="flex items-center justify-center gap-1.5 min-w-11 h-11 -m-1.5 px-2 rounded hover:bg-white/10 text-slate-100 cursor-pointer"
              >
                {viewMode === 'normal' && <Eye className="w-4 h-4 text-sky-300" />}
                {viewMode === 'infrared' && <Flame className="w-4 h-4 text-rose-400" />}
                {viewMode === 'circuit' && <Zap className="w-4 h-4 text-blue-400" />}
                <span className="hidden sm:inline capitalize">{viewMode === 'infrared' ? 'Infra-Red' : viewMode}</span>
              </button>

              {/* Audio Mute */}
              <button
                onClick={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
                title={settings.muted ? 'Unmute Sound' : 'Mute Sound'}
                aria-label={settings.muted ? 'Unmute Sound' : 'Mute Sound'}
                className="min-w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer"
              >
                {settings.muted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
              </button>

              {/* Menu / Pause */}
              <button
                onClick={togglePause}
                title="Menu / Pause (Esc)"
                aria-label="Pause Menu"
                className="min-w-11 h-11 -m-1.5 flex items-center justify-center rounded hover:bg-white/10 text-slate-200 cursor-pointer"
              >
                <Menu className="w-4 h-4" />
              </button>
            </div>
            <div className="basis-full flex justify-end">
              <WeatherPicker sim={getSim} />
            </div>
          </div>
        )}
      </div>

      {/* Bottom Color-Coded Horizontal Material Toolbox */}
      {gameState !== 'TITLE_MENU' && (
        <Toolbox
          selectedId={selectedId}
          isTapMode={isTapMode}
          viewMode={viewMode}
          isPaused={frozen}
          onSelectMaterial={handleSelectMaterial}
          onNewWorld={handleNewWorld}
          onOpenSaveLoad={openSaveModal}
          onCycleViewMode={cycleViewMode}
          onTogglePause={toggleFreeze}
          speed={speed}
          onCycleSpeed={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
          onOpenSettings={openSettingsModal}
        />
      )}

      {/* Title Screen */}
      {gameState === 'TITLE_MENU' && (
        <TitleScreen onStart={handleStartFromTitle} onContinue={hasAutosave ? handleContinue : undefined} />
      )}

      {/* Pause Modal */}
      {gameState === 'PAUSED' && activeModal === 'none' && (
        <PauseModal
          onResume={() => setGameState('PLAYING')}
          onOpenSaveLoad={() => setActiveModal('save')}
          onOpenSettings={() => setActiveModal('settings')}
          onClearWorld={() => {
            if (simRef.current) {
              undoRef.current.push(simRef.current.captureSnapshot());
              if (undoRef.current.length > 12) undoRef.current.shift();
              setUndoCount(undoRef.current.length);
              simRef.current.clear();
            }
          }}
          onExitToTitle={() => {
            loadPreset('ecosystem');
            setGameState('TITLE_MENU');
          }}
        />
      )}

      {/* Save / Load / Presets Modal */}
      {activeModal === 'save' && (
        <SaveLoadModal
          saves={saves}
          onClose={() => setActiveModal('none')}
          onSaveSlot={handleSaveSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onLoadPreset={loadPreset}
        />
      )}

      {/* Settings, FAQ & Encyclopedia Modal */}
      {activeModal === 'settings' && (
        <SettingsGuideModal
          settings={settings}
          onUpdateSettings={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
          onChangeWorldSize={handleChangeWorldSize}
          onSelectMaterial={handleSelectMaterial}
          onClose={() => setActiveModal('none')}
        />
      )}
    </div>
  );
}
