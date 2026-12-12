import React, { useMemo, useState } from 'react';
import { X, Trash2, Upload, Download, RotateCw, Volume2, VolumeX, Search } from 'lucide-react';
import { CATEGORY_TILE_BG, MATERIALS_LIST } from '../data/materials';
import { FAQ_SECTIONS, PRESETS } from '../data/presets';
import { MAT, MatId, SandboxSettings, SaveSlot, WorldSize } from '../types/sandbox';
import { MaterialIcon } from './MaterialIcon';

interface PauseModalProps {
  onResume: () => void;
  onOpenSaveLoad: () => void;
  onOpenSettings: () => void;
  onClearWorld: () => void;
  onExitToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  onResume,
  onOpenSaveLoad,
  onOpenSettings,
  onClearWorld,
  onExitToTitle,
}) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 px-4">
    <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#1e1940] p-6 shadow-2xl">
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-display text-xl font-bold text-white">Simulation Paused</h2>
        <button
          onClick={onResume}
          className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
          aria-label="Resume"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
      <div className="flex flex-col gap-2.5">
        <button
          onClick={onResume}
          className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm cursor-pointer"
        >
          Resume Sandbox
        </button>
        <button
          onClick={onOpenSaveLoad}
          className="w-full py-2.5 px-4 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-100 font-medium text-sm cursor-pointer"
        >
          Save, Load &amp; Scenes
        </button>
        <button
          onClick={onOpenSettings}
          className="w-full py-2.5 px-4 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-100 font-medium text-sm cursor-pointer"
        >
          Settings &amp; Material Guide
        </button>
        <button
          onClick={() => {
            onClearWorld();
            onResume();
          }}
          className="w-full py-2.5 px-4 rounded-lg border border-white/15 bg-white/5 hover:bg-rose-500/20 text-rose-200 font-medium text-sm cursor-pointer"
        >
          Clear Canvas
        </button>
        <button
          onClick={onExitToTitle}
          className="w-full py-2 px-4 rounded-lg text-slate-400 hover:text-white text-xs font-medium cursor-pointer mt-1"
        >
          Return to Title Screen
        </button>
      </div>
    </div>
  </div>
);

interface SaveLoadModalProps {
  saves: SaveSlot[];
  onClose: () => void;
  onSaveSlot: (name: string) => void;
  onLoadSlot: (slot: SaveSlot) => void;
  onDeleteSlot: (id: string) => void;
  onLoadPreset: (presetId: string) => void;
}

export const SaveLoadModal: React.FC<SaveLoadModalProps> = ({
  saves,
  onClose,
  onSaveSlot,
  onLoadSlot,
  onDeleteSlot,
  onLoadPreset,
}) => {
  const [slotName, setSlotName] = useState(`Creation ${saves.length + 1}`);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 px-4">
      <div className="w-full max-w-2xl max-h-[86vh] flex flex-col rounded-xl border border-white/15 bg-[#1d183d] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <h2 className="font-display text-lg font-bold text-white">Save, Load &amp; Interactive Scenes</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Save current */}
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-2">Save Current Sandbox</h3>
            <div className="flex gap-2">
              <input
                type="text"
                value={slotName}
                onChange={(e) => setSlotName(e.target.value)}
                maxLength={32}
                placeholder="Design name..."
                className="flex-1 px-3 py-2 rounded-lg border border-white/15 bg-[#14102b] text-sm text-white focus:outline-none focus:border-amber-400"
              />
              <button
                onClick={() => {
                  onSaveSlot(slotName.trim() || 'Untitled Design');
                  setSlotName(`Creation ${saves.length + 2}`);
                }}
                className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm cursor-pointer shrink-0"
              >
                <Download className="w-4 h-4" />
                Save
              </button>
            </div>
          </div>

          {/* Saved slots */}
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-2">
              Saved Designs ({saves.length})
            </h3>
            {saves.length === 0 ? (
              <p className="text-xs text-slate-400 py-3 border border-dashed border-white/10 rounded-lg text-center">
                No saved creations yet. Save your current design above!
              </p>
            ) : (
              <div className="space-y-2">
                {saves.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg border border-white/10 bg-white/5"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-white truncate">{s.name}</div>
                      <div className="text-xs text-slate-400 font-mono-tabular">
                        {s.width}×{s.height} · Saved at {s.savedAt}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          onLoadSlot(s);
                          onClose();
                        }}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-md bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-xs cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Load
                      </button>
                      <button
                        onClick={() => onDeleteSlot(s.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-white/10 cursor-pointer"
                        aria-label={`Delete ${s.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Built-in scenes */}
          <div>
            <h3 className="text-sm font-semibold text-slate-200 mb-2">Built-in Interactive Worlds</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    onLoadPreset(p.id);
                    onClose();
                  }}
                  className="text-left p-3 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <div className="text-sm font-semibold text-amber-300">{p.name}</div>
                  <div className="text-xs text-slate-300 mt-0.5 leading-snug">{p.subtitle}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SettingsGuideModalProps {
  settings: SandboxSettings;
  onUpdateSettings: (patch: Partial<SandboxSettings>) => void;
  onChangeWorldSize: (size: WorldSize) => void;
  onSelectMaterial: (id: MatId) => void;
  onClose: () => void;
}

export const SettingsGuideModal: React.FC<SettingsGuideModalProps> = ({
  settings,
  onUpdateSettings,
  onChangeWorldSize,
  onSelectMaterial,
  onClose,
}) => {
  const [tab, setTab] = useState<'settings' | 'faq' | 'materials'>('settings');
  const [search, setSearch] = useState('');

  const filteredMaterials = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MATERIALS_LIST.filter(
      (m) =>
        m.id < MAT.TOOL_ERASER &&
        (!q ||
          m.name.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          m.state.toLowerCase().includes(q) ||
          String(m.id) === q)
    );
  }, [search]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 px-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-xl border border-white/15 bg-[#1d183d] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab('settings')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'settings' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              Settings
            </button>
            <button
              onClick={() => setTab('faq')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'faq' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              FAQ &amp; Tips
            </button>
            <button
              onClick={() => setTab('materials')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'materials' ? 'bg-amber-400 text-slate-950' : 'text-slate-300 hover:bg-white/10'
              }`}
            >
              Materials ({MATERIALS_LIST.filter((m) => m.id < MAT.TOOL_ERASER).length})
            </button>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {tab === 'settings' && (
            <div className="space-y-6">
              {/* World Size */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-1">World Size</h3>
                <p className="text-xs text-slate-400 mb-3">
                  Faster sim: make the world size smaller so the engine runs faster. Changing size resets the current canvas.
                </p>
                <div className="grid grid-cols-3 gap-2.5">
                  {(
                    [
                      { id: 'small', label: 'Small (160×106)', note: 'Fastest simulation' },
                      { id: 'medium', label: 'Medium (240×160)', note: 'Balanced detail' },
                      { id: 'large', label: 'Large (320×214)', note: 'Expansive canvas' },
                    ] as { id: WorldSize; label: string; note: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      onClick={() => onChangeWorldSize(opt.id)}
                      className={`p-3 rounded-lg border text-left cursor-pointer transition-colors ${
                        settings.worldSize === opt.id
                          ? 'border-amber-400 bg-amber-400/15 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{opt.note}</div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Gravity & Rotation */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div>
                    <h3 className="text-sm font-semibold text-white">Gravity &amp; Sandbox Rotation</h3>
                    <p className="text-xs text-slate-400">
                      Rotate gravity direction manually or automatically with device orientation.
                    </p>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ rotationEnabled: !settings.rotationEnabled })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      settings.rotationEnabled
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    Device Tilt: {settings.rotationEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {[
                    { deg: 0, label: 'Down (0°)' },
                    { deg: 90, label: 'Left (90°)' },
                    { deg: 180, label: 'Up (180°)' },
                    { deg: 270, label: 'Right (270°)' },
                  ].map((g) => (
                    <button
                      key={g.deg}
                      onClick={() => onUpdateSettings({ gravityAngle: g.deg })}
                      className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer ${
                        settings.gravityAngle === g.deg
                          ? 'border-amber-400 bg-amber-400/15 text-white'
                          : 'border-white/10 bg-white/5 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      <RotateCw className="w-3.5 h-3.5" style={{ transform: `rotate(${g.deg}deg)` }} />
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Ambient Temperature */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-white">Ambient Temperature</h3>
                  <span className="text-sm font-mono-tabular text-amber-300">
                    {settings.ambientTemp}°C
                  </span>
                </div>
                <input
                  type="range"
                  min={-40}
                  max={60}
                  value={settings.ambientTemp}
                  onChange={(e) => onUpdateSettings({ ambientTemp: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              {/* Audio */}
              <div className="flex items-center justify-between pt-2 border-t border-white/10">
                <div>
                  <h3 className="text-sm font-semibold text-white">Sound Effects</h3>
                  <p className="text-xs text-slate-400">Gentle synthesized audio on clicks, switches, and sparks</p>
                </div>
                <button
                  onClick={() => onUpdateSettings({ muted: !settings.muted })}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-white cursor-pointer"
                >
                  {settings.muted ? <VolumeX className="w-4 h-4 text-rose-300" /> : <Volume2 className="w-4 h-4 text-emerald-300" />}
                  {settings.muted ? 'Muted' : 'Enabled'}
                </button>
              </div>
            </div>
          )}

          {tab === 'faq' && (
            <div className="space-y-6">
              {FAQ_SECTIONS.map((sec) => (
                <div key={sec.title}>
                  <h3 className="font-display text-base font-bold text-amber-300 mb-2.5">
                    {sec.title}
                  </h3>
                  <div className="space-y-2">
                    {sec.items.map((item) => (
                      <div key={item.label} className="rounded-lg border border-white/10 bg-white/5 px-3.5 py-2.5">
                        <div className="text-xs font-semibold text-white">{item.label}</div>
                        <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">{item.text}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'materials' && (
            <div className="space-y-4">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search materials, electronics, states, or ID code (e.g. 26 for Sand)..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-white/15 bg-[#14102b] text-sm text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {filteredMaterials.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => {
                      if (!m.hiddenInToolbox) {
                        onSelectMaterial(m.id);
                        onClose();
                      }
                    }}
                    className="flex items-start gap-3 p-2.5 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 text-left cursor-pointer transition-colors"
                  >
                    <div
                      className="w-11 h-11 rounded border border-[#181a24] shrink-0 flex items-center justify-center"
                      style={{ backgroundColor: m.tileBgOverride ?? CATEGORY_TILE_BG[m.category] }}
                    >
                      <MaterialIcon
                        id={m.id}
                        hasSeedBadge={Boolean(m.hasSeedBadge) || m.id === MAT.SEED}
                        hasFrogSpawnBadge={m.id === MAT.ENT_FROG}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white truncate">{m.name}</span>
                        <span className="text-[11px] font-mono-tabular text-slate-400 shrink-0">
                          #{m.id} · {m.state}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">{m.description}</p>
                      {m.properties.length > 0 && (
                        <p className="text-[10px] text-amber-300/90 mt-1 truncate">
                          {m.properties.join(' · ')}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
