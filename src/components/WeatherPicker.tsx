import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import { isNight } from '../engine/humanTown';
import { seasonOf, WeatherMode } from '../engine/weather';

const MODES: Array<{ id: WeatherMode; icon: string; label: string }> = [
  { id: 'auto', icon: '🗓️', label: 'Seasons' },
  { id: 'clear', icon: '☀️', label: 'Sunny' },
  { id: 'rain', icon: '🌧️', label: 'Rain' },
  { id: 'winter', icon: '❄️', label: 'Winter' },
];

/** A button at the right edge that shows the sky and lets the player choose it. */
export function WeatherPicker({ sim }: { sim: () => SandboxSimulation | null }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<{ mode: WeatherMode; icon: string; label: string }>({ mode: 'auto', icon: '☀️', label: 'Weather' });

  useEffect(() => {
    const read = () => {
      const s = sim();
      if (!s) return;
      const mode = s.weather;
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
    </div>
  );
}
