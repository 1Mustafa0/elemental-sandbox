import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import { isNight, storeOf, type TownNeed } from '../engine/humanTown';
import { seasonOf, WeatherMode } from '../engine/weather';

const MODES: Array<{ id: WeatherMode; icon: string; label: string }> = [
  { id: 'auto', icon: '🗓️', label: 'Seasons' },
  { id: 'clear', icon: '☀️', label: 'Sunny' },
  { id: 'rain', icon: '🌧️', label: 'Rain' },
  { id: 'winter', icon: '❄️', label: 'Winter' },
];

const NEEDS: Record<TownNeed, string> = { water: '💧 Water', food: '🍎 Food', shelter: '🏠 Homes', mill: '🌬️ Windmill', none: '✅ All met' };

/** A button at the right edge that shows the sky and lets the player choose it. */
export function WeatherPicker({ sim }: { sim: () => SandboxSimulation | null }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<{ mode: WeatherMode; icon: string; label: string }>({ mode: 'auto', icon: '☀️', label: 'Weather' });

  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<Array<{ day: number; text: string }>>([]);
  const [town, setTown] = useState<{ need: TownNeed; grain: number; food: number } | null>(null);

  useEffect(() => {
    const read = () => {
      const s = sim();
      if (!s) return;
      const mode = s.weather;
      const { need, grain, food, log: entries = [] } = storeOf(s.grid);
      setLog((p) => (p === entries ? p : entries));
      const lived = s.entities.some((e) => e.body?.kind === 'human' && e.body.alive);
      setTown((p) => (!lived ? null : p && p.need === need && p.grain === grain && p.food === food ? p : { need, grain, food }));
      const sky = s.sky();
      const icon = sky === 'rain' ? '🌧️' : sky === 'snow' ? '❄️' : isNight(s.tickCount) && s.entities.some((e) => e.body?.kind === 'human' && e.body.alive) ? '🌙' : '☀️';
      const label = mode === 'auto' ? seasonOf(s.tickCount) : MODES.find((m) => m.id === mode)!.label;
      setNow((p) => (p.mode === mode && p.icon === icon && p.label === label ? p : { mode, icon, label }));
    };
    read();
    const timer = window.setInterval(read, 400);
    return () => window.clearInterval(timer);
  }, [sim]);

  return (
    <div className="pointer-events-auto flex flex-col items-end gap-1">
      {town && (
        <div className="rounded-lg border border-white/10 bg-[#1b1738]/90 px-3 py-1.5 text-xs text-slate-100 text-right" aria-live="polite">
          <div>Town needs: <b>{NEEDS[town.need]}</b></div>
          <div className="text-slate-300">🌾 {town.grain} · 🍞 {town.food}</div>
        </div>
      )}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Weather"
        aria-expanded={open}
        title="Weather and seasons"
        className="h-11 px-3 flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1b1738]/90 text-xs text-slate-100 cursor-pointer"
      >
        <span className="text-base leading-none">{now.icon}</span>
        {now.label}
      </button>
      {open && (
        <div className="flex flex-col rounded-lg border border-white/10 bg-[#1b1738]/95 overflow-hidden">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => {
                const s = sim();
                if (s) s.weather = m.id;
                setOpen(false);
              }}
              aria-pressed={now.mode === m.id}
              className={`h-11 px-3 flex items-center gap-2 text-xs cursor-pointer ${now.mode === m.id ? 'bg-violet-500/40 text-white' : 'text-slate-200 hover:bg-white/10'}`}
            >
              <span className="text-base leading-none">{m.icon}</span>
              {m.label}
            </button>
          ))}
        </div>
      )}
      {town && (
        <button
          onClick={() => setLogOpen((o) => !o)}
          aria-expanded={logOpen}
          className="h-11 px-3 rounded-lg border border-white/10 bg-[#1b1738]/90 text-xs text-slate-100 cursor-pointer"
        >
          📜 Village log
        </button>
      )}
      {town && logOpen && (
        <ol className="w-[min(78vw,300px)] max-h-56 overflow-y-auto rounded-lg border border-white/10 bg-[#14112b]/95 p-2 text-[11px] leading-snug text-slate-100 space-y-1">
          {log.length === 0 && <li className="text-slate-400">Nothing has happened yet.</li>}
          {[...log].reverse().map((l, i) => (
            <li key={log.length - i}>
              <span className="text-slate-400">Day {l.day} · </span>
              {l.text}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
