import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import { isNight, storeOf, type TownNeed } from '../engine/humanTown';
import { personName } from '../engine/humanCivic';
import { RAWS, TREE, has, nextTech, type Raw } from '../engine/techTree';
import { MaterialIcon } from './MaterialIcon';
import { MAT, type MatId } from '../types/sandbox';
import { seasonOf, WeatherMode } from '../engine/weather';

const MODES: Array<{ id: WeatherMode; icon: string; label: string }> = [
  { id: 'auto', icon: '🗓️', label: 'Seasons' },
  { id: 'clear', icon: '☀️', label: 'Sunny' },
  { id: 'rain', icon: '🌧️', label: 'Rain' },
  { id: 'winter', icon: '❄️', label: 'Winter' },
];

/** The same art the toolbox uses, so a cost is recognised at a glance. */
const RAW_MAT: Record<Raw, MatId> = { wood: MAT.WOOD, stone: MAT.STONE, clay: MAT.CLAY, coal: MAT.COAL, copper: MAT.COPPER_ORE, iron: MAT.IRON_ORE };

type TechView = { learned: string; next: string; costs: Array<{ raw: Raw; have: number; need: number }> };

const NEEDS: Record<TownNeed, string> = { water: '💧 Water', food: '🍎 Food', shelter: '🏠 Homes', mill: '🌬️ Windmill', none: '✅ All met' };

/** A button at the right edge that shows the sky and lets the player choose it. */
export function WeatherPicker({ sim }: { sim: () => SandboxSimulation | null }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<{ mode: WeatherMode; icon: string; label: string }>({ mode: 'auto', icon: '☀️', label: 'Weather' });

  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<Array<{ day: number; text: string }>>([]);
  const [tech, setTech] = useState<TechView>({ learned: '', next: '', costs: [] });
  const [gentle, setGentle] = useState(false);
  const [town, setTown] = useState<{ need: TownNeed; grain: number; food: number; people: number; chief?: number } | null>(null);

  useEffect(() => {
    const read = () => {
      const s = sim();
      if (!s) return;
      const mode = s.weather;
      const { need, grain, food, chief, log: entries = [] } = storeOf(s.grid);
      setLog((p) => (p === entries ? p : entries));
      const store = storeOf(s.grid);
      setGentle(!!store.marks?.gentle);
      const next = nextTech(store, seasonOf(s.tickCount), () => true);
      const learned = TREE.filter((t) => has(store, t.id)).map((t) => t.name);
      setTech({
        learned: learned.length ? learned.join(' ✓ · ') + ' ✓' : '',
        next: next?.name ?? 'all learned',
        costs: next ? RAWS.filter((r) => next.cost[r]).map((r) => ({ raw: r, have: Math.min(store.mats?.[r] ?? 0, next.cost[r]!), need: next.cost[r]! })) : [],
      });
      // the village controls exist only while somebody lives on the map
      const people = s.entities.filter((e) => e.body?.kind === 'human' && e.body.alive).length;
      if (!people) setLogOpen(false);
      setTown((p) =>
        !people ? null : p && p.need === need && p.grain === grain && p.food === food && p.people === people && p.chief === chief ? p : { need, grain, food, people, chief }
      );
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
      {town && (
        <button
          onClick={() => setLogOpen((o) => !o)}
          aria-expanded={logOpen}
          className="h-11 px-3 rounded-lg border border-white/10 bg-[#1b1738]/90 text-xs text-slate-100 cursor-pointer"
        >
          🏘️ Village {town.need === 'none' ? '✅' : NEEDS[town.need].split(' ')[0]}
        </button>
      )}
      {town && logOpen && (
        <div className="w-[min(78vw,300px)] rounded-lg border border-white/10 bg-[#14112b]/95 p-2 text-[11px] leading-snug text-slate-100 space-y-1.5">
          <div>Needs: <b>{NEEDS[town.need]}</b></div>
          <div className="text-slate-300">
            👥 {town.people} · 🌾 {town.grain} · 🍞 {town.food}
            {town.chief !== undefined && <> · 👑 {personName(town.chief)}</>}
          </div>
          <div className="border-t border-white/10 pt-1.5">
            <div>🔬 {tech.learned}</div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Next: {tech.next}</span>
              {tech.costs.map((c) => (
                <span key={c.raw} className="flex items-center gap-0.5" title={c.raw} aria-label={`${c.raw} ${c.have} of ${c.need}`}>
                  <span aria-hidden="true" className="w-5 h-5 shrink-0 rounded-sm overflow-hidden bg-slate-200 flex items-center justify-center">
                    <MaterialIcon id={RAW_MAT[c.raw]} />
                  </span>
                  {c.have}/{c.need}
                </span>
              ))}
            </div>
          </div>
          <button
            onClick={() => {
              const s = sim();
              if (!s) return;
              const store = storeOf(s.grid);
              store.marks = { ...store.marks, gentle: !gentle };
              setGentle(!gentle);
            }}
            className="w-full rounded border border-white/10 px-2 py-1.5 text-left cursor-pointer"
          >
            {gentle ? '🛡️ Death from need: off' : '⚠️ Death from need: on'}
          </button>
          <ol className="max-h-36 overflow-y-auto border-t border-white/10 pt-1.5 space-y-1">
            {log.length === 0 && <li className="text-slate-400">Nothing has happened yet.</li>}
            {[...log].reverse().map((l, i) => (
              <li key={log.length - i}>
                <span className="text-slate-400">Day {l.day} · </span>
                {l.text}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
