import React, { useRef, useState } from 'react';
import { CATEGORY_TILE_BG, TOOLBOX_MATERIALS } from '../data/materials';
import { MAT, MatId, ToolboxCategory, ViewMode } from '../types/sandbox';
import { MaterialIcon } from './MaterialIcon';

interface ToolboxProps {
  selectedId: MatId;
  isTapMode: boolean;
  viewMode: ViewMode;
  isPaused: boolean;
  onSelectMaterial: (id: MatId) => void;
  onNewWorld: () => void;
  onOpenSaveLoad: () => void;
  onCycleViewMode: () => void;
  onTogglePause: () => void;
  speed: number;
  onCycleSpeed: () => void;
  onOpenSettings: () => void;
}

const TABS: Array<{ id: ToolboxCategory | 'all' | 'raw'; label: string; color: string }> = [
  { id: 'all', label: 'All', color: '#e7e5f5' },
  { id: 'raw', label: 'Raw', color: '#e8b98a' },
  { id: 'solid', label: 'Solid', color: '#ffffff' },
  { id: 'powder', label: 'Powder', color: '#d9ff8f' },
  { id: 'liquid', label: 'Liquid', color: '#7be3ff' },
  { id: 'flammable', label: 'Fuel', color: '#fef582' },
  { id: 'energy', label: 'Energy', color: '#ff9a33' },
  { id: 'plant', label: 'Plant', color: '#c3db1c' },
  { id: 'creature', label: 'Life', color: '#8f99ff' },
  { id: 'special', label: 'Special', color: '#f24d9e' },
  { id: 'analogue', label: 'Wires', color: '#d4d4d4' },
  { id: 'digital', label: 'Logic', color: '#d4d4d4' },
  { id: 'advanced', label: 'Adv.', color: '#c4c7d0' },
];

const PINNED_IDS = new Set<number>([MAT.TOOL_ERASER, MAT.TOOL_PROBE, MAT.TOOL_CHARGE, MAT.TOOL_TEMP]);

const ToolboxImpl: React.FC<ToolboxProps> = ({
  selectedId,
  isTapMode,
  viewMode,
  isPaused,
  onSelectMaterial,
  onNewWorld,
  onOpenSaveLoad,
  onCycleViewMode,
  onTogglePause,
  speed,
  onCycleSpeed,
  onOpenSettings,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<ToolboxCategory | 'all' | 'raw'>('all');

  // Exclude pinned tools from main scrolling pool so there are no duplicates
  const scrollableMaterials = TOOLBOX_MATERIALS.filter(
    (m) => !PINNED_IDS.has(m.id) && (tab === 'all' || (tab === 'raw' ? m.raw : m.category === tab) || m.id === selectedId)
  );
  const present = new Set(TOOLBOX_MATERIALS.map((m) => m.category));
  const selectedName = TOOLBOX_MATERIALS.find((m) => m.id === selectedId)?.name ?? '';

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!scrollRef.current) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      scrollRef.current.scrollLeft += e.deltaY;
    }
  };

  return (
    <div className="w-full bg-[#16132b] border-t-2 border-[#0e0c1e] flex flex-col shrink-0 select-none z-20">
      <div className="flex items-center gap-1 px-2 py-1 overflow-x-auto toolbox-scroll border-b border-[#0e0c1e] bg-[#1d1938]">
        {TABS.filter((x) => x.id === 'all' || x.id === 'raw' || present.has(x.id as ToolboxCategory)).map((x) => (
          <button
            key={x.id}
            onClick={() => setTab(x.id)}
            aria-pressed={tab === x.id}
            className={`chip shrink-0 min-h-11 px-3 min-w-11 rounded-full text-xs font-semibold cursor-pointer border ${
              tab === x.id
                ? 'text-[#16132b] border-transparent'
                : 'text-[#d6d2f0] border-[#4b437a] bg-transparent hover:bg-[#2a2550]'
            }`}
            style={tab === x.id ? { backgroundColor: x.color } : undefined}
          >
            {x.label}
          </button>
        ))}
        <span className="ml-auto pl-3 text-xs text-[#b9b4dd] whitespace-nowrap font-display truncate max-w-[40%]">
          {selectedName}
        </span>
      </div>
      <div className="flex items-stretch">
      {/* Pinned Left System & Quick-Tools Column (3 rows x 3 cols) */}
      <div className="grid grid-cols-3 grid-rows-3 shrink-0 border-r-2 border-[#0e0c1e]">
        <button
          onClick={onNewWorld}
          title="New / Clear World"
          aria-label="New or Clear World"
          className="w-11 h-11 bg-[#7c7e87] hover:bg-[#91939d] border border-[#181a24] flex items-center justify-center cursor-pointer transition-colors"
        >
          <MaterialIcon id="new" />
        </button>

        <button
          onClick={onOpenSaveLoad}
          title="Save / Load / Scenes"
          aria-label="Save or Load World"
          className="w-11 h-11 bg-[#7c7e87] hover:bg-[#91939d] border border-[#181a24] flex items-center justify-center cursor-pointer transition-colors"
        >
          <MaterialIcon id="save" />
        </button>

        <button
          onClick={onCycleViewMode}
          title={`View Mode: ${viewMode} (V)`}
          aria-label={`View Mode: ${viewMode}`}
          className="w-11 h-11 bg-[#7c7e87] hover:bg-[#91939d] border border-[#181a24] flex items-center justify-center cursor-pointer transition-colors"
        >
          <MaterialIcon id="view" viewMode={viewMode} />
        </button>

        <button
          onClick={onTogglePause}
          title={isPaused ? 'Resume (Space)' : 'Pause (Space)'}
          aria-label={isPaused ? 'Resume simulation' : 'Pause simulation'}
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-colors ${
            isPaused ? 'bg-emerald-700/80 hover:bg-emerald-600/80' : 'bg-[#7c7e87] hover:bg-[#91939d]'
          }`}
        >
          <MaterialIcon id="pause" isPaused={isPaused} />
        </button>

        <button
          onClick={onCycleSpeed}
          title="Simulation speed"
          aria-label={`Simulation speed ${speed} times`}
          className={`w-11 h-11 border border-[#181a24] flex flex-col items-center justify-center cursor-pointer transition-colors text-white leading-none ${
            speed > 1 ? 'bg-amber-600/90 hover:bg-amber-500/90' : 'bg-[#7c7e87] hover:bg-[#91939d]'
          }`}
        >
          <span aria-hidden="true" className="text-sm">⏩</span>
          <span className="text-[11px] font-bold">×{speed}</span>
        </button>

        <button
          onClick={onOpenSettings}
          title="Settings, FAQ & Material Guide"
          aria-label="Settings and Material Guide"
          className="w-11 h-11 bg-[#7c7e87] hover:bg-[#91939d] border border-[#181a24] flex items-center justify-center cursor-pointer transition-colors"
        >
          <MaterialIcon id="settings" />
        </button>

        <button
          onClick={() => onSelectMaterial(MAT.TOOL_ERASER)}
          title="Eraser (E)"
          aria-label="Eraser tool"
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-all ${
            selectedId === MAT.TOOL_ERASER
              ? 'bg-[#cfe4f7] ring-2 ring-inset ring-amber-400'
              : 'bg-[#a6b9c9] hover:bg-[#bdd0e0]'
          }`}
        >
          <MaterialIcon id={MAT.TOOL_ERASER} />
        </button>

        <button
          onClick={() => onSelectMaterial(MAT.TOOL_PROBE)}
          title="Test Probe & Hand (P) — Toggle Switches & Throw Objects"
          aria-label="Test Probe and Hand tool"
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-all ${
            selectedId === MAT.TOOL_PROBE
              ? 'bg-white ring-2 ring-inset ring-amber-400'
              : 'bg-[#e2e8f0] hover:bg-white'
          }`}
        >
          <MaterialIcon id={MAT.TOOL_PROBE} />
        </button>

        <button
          onClick={() => onSelectMaterial(MAT.TOOL_CHARGE)}
          title="Charge Probe — Power Wires & Toggle Switches"
          aria-label="Charge Probe tool"
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-all ${
            selectedId === MAT.TOOL_CHARGE
              ? 'bg-[#e5e7eb] ring-2 ring-inset ring-blue-600'
              : 'bg-[#d4d4d4] hover:bg-[#e5e5e5]'
          }`}
        >
          <MaterialIcon id={MAT.TOOL_CHARGE} />
        </button>

        <button
          onClick={() => onSelectMaterial(MAT.TOOL_TEMP)}
          title="Temperature Tool — set the exact temperature of what you paint"
          aria-label="Temperature tool"
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-all ${
            selectedId === MAT.TOOL_TEMP
              ? 'bg-[#fecaca] ring-2 ring-inset ring-red-500'
              : 'bg-[#e5c4c4] hover:bg-[#fecaca]'
          }`}
        >
          <MaterialIcon id={MAT.TOOL_TEMP} />
        </button>

        <button
          onClick={() => onSelectMaterial(MAT.TAP)}
          title="Adaptive Tap — Emits first movable material touching it"
          aria-label="Adaptive Tap tool"
          className={`w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-all ${
            selectedId === MAT.TAP
              ? 'bg-[#e11d82] ring-2 ring-inset ring-amber-300'
              : 'bg-[#d11675] hover:bg-[#e11d82]'
          }`}
        >
          <MaterialIcon id={MAT.TAP} />
        </button>
      </div>

      {/* Horizontally Scrollable 3-Row Color-Coded Material Grid */}
      <div
        ref={scrollRef}
        onWheel={handleWheel}
        className="toolbox-scroll flex-1 overflow-x-auto overflow-y-hidden"
      >
        <div className="grid grid-rows-3 grid-flow-col auto-cols-max">
          {scrollableMaterials.map((mat) => {
            const isSelected = selectedId === mat.id;
            const showTap = isSelected && isTapMode && mat.canTap;
            const bg = mat.tileBgOverride ?? CATEGORY_TILE_BG[mat.category] ?? '#ffffff';
            return (
              <button
                key={mat.id}
                onClick={() => onSelectMaterial(mat.id)}
                title={`${mat.name}${mat.hasSeedBadge ? ' — drops seeds' : ''} (${mat.state})${mat.canTap ? ' — Click twice for Tap' : ''}`}
                aria-label={mat.name}
                style={{ backgroundColor: bg }}
                className={`relative w-11 h-11 border border-[#181a24] flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
                  isSelected ? 'ring-3 ring-inset ring-amber-400 brightness-105 z-10' : 'hover:brightness-105'
                }`}
              >
                <MaterialIcon
                  id={mat.id}
                  isTap={showTap}
                  hasSeedBadge={Boolean(mat.hasSeedBadge) || mat.id === MAT.SEED}
                  hasFrogSpawnBadge={mat.id === MAT.ENT_FROG}
                />
              </button>
            );
          })}
        </div>
      </div>
      </div>
    </div>
  );
};

// The toolbox holds ~120 icons; keep it from re-rendering on every HUD update while drawing
export const Toolbox = React.memo(ToolboxImpl);
