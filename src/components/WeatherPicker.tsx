import { LOOSE_AR, type Loose } from '../engine/loose';
import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import { isNight, storeOf, type TownNeed } from '../engine/humanTown';
import { personName } from '../engine/humanCivic';
import { HOUSE_COST } from '../engine/humanLife';
import { WORKS } from '../engine/humanWorks';
import { AGE_INFO, AGES, RAWS, SEAM, TREE, has, nextTech, type Entry, type Raw, type TechId } from '../engine/techTree';
import { MaterialIcon } from './MaterialIcon';
import { JobsBoard } from './JobsBoard';
import { MAT, type MatId } from '../types/sandbox';
import { seasonOf, WeatherMode } from '../engine/weather';

const MODES: Array<{ id: WeatherMode; icon: string; label: string }> = [
  { id: 'auto', icon: '🗓️', label: 'Seasons' },
  { id: 'clear', icon: '☀️', label: 'Sunny' },
  { id: 'rain', icon: '🌧️', label: 'Rain' },
  { id: 'storm', icon: '⛈️', label: 'Storm' },
  { id: 'winter', icon: '❄️', label: 'Winter' },
];

/** The same art the toolbox uses, so a cost is recognised at a glance. */
const RAW_MAT: Record<Raw, MatId> = { wood: MAT.WOOD, stone: MAT.STONE, clay: MAT.CLAY, coal: MAT.COAL, copper: MAT.COPPER_ORE, iron: MAT.IRON_ORE };

type Cost = { raw: Raw; have: number; need: number };
type TechView = { done: TechId[]; next?: TechId; costs: Cost[] };

const RAW_AR: Record<Raw, string> = { wood: 'خشب', stone: 'حجر', clay: 'طين', coal: 'فحم', copper: 'نحاس', iron: 'حديد' };
const FROM: Record<Raw, string> = { wood: 'من قطع الشجر', stone: 'من الصخر المكشوف', clay: 'من حفر المنجم', coal: 'من حفر المنجم', copper: 'من حفر المنجم', iron: 'من أعمق المنجم' };
type Book = { rows: Array<{ raw: Raw; in: number; out: number; have: number; found: boolean }>; lines: Entry[] };

const NEEDS: Record<TownNeed, string> = { water: '💧 Water', food: '🍎 Food', shelter: '🏠 Homes', mill: '🌬️ Windmill', none: '✅ All met' };

function Costs({ costs }: { costs: Array<{ raw: Raw; need: number; have?: number }> }) {
  return (
    <>
      {costs.map((c) => (
        <span key={c.raw} className="flex items-center gap-0.5" title={c.raw} aria-label={`${c.raw} ${c.have === undefined ? '' : `${c.have} of `}${c.need}`}>
          <span aria-hidden="true" className="w-4 h-4 shrink-0 rounded-sm overflow-hidden bg-slate-200 flex items-center justify-center">
            <MaterialIcon id={RAW_MAT[c.raw]} />
          </span>
          {c.have === undefined ? c.need : `${c.have}/${c.need}`}
        </span>
      ))}
    </>
  );
}

/** A button at the right edge that shows the sky and lets the player choose it. */
export function WeatherPicker({ sim }: { sim: () => SandboxSimulation | null }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<{ mode: WeatherMode; icon: string; label: string }>({ mode: 'auto', icon: '☀️', label: 'Weather' });

  const [logOpen, setLogOpen] = useState(false);
  const [log, setLog] = useState<Array<{ day: number; text: string }>>([]);
  const [built, setBuilt] = useState<string[][]>([]);
  const [works, setWorks] = useState<Array<{ name: string; does: string; done: number }>>([]);
  const [stock, setStock] = useState<number[]>([]);
  const [tech, setTech] = useState<TechView>({ done: [], costs: [] });
  const [treeOpen, setTreeOpen] = useState(false);
  const [bookOpen, setBookOpen] = useState(false);
  const [book, setBook] = useState<Book>({ rows: [], lines: [] });
  const [gentle, setGentle] = useState(false);
  const [feast, setFeast] = useState<string | null>(null);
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
      setFeast(store.feast?.age ?? null);
      // only what this land can supply is worth aiming for
      const land = new Set<number>(s.grid.type);
      const here = (r: Raw) => (r === 'wood' ? land.has(MAT.TREE) || land.has(MAT.WOOD) : r === 'stone' ? land.has(MAT.STONE) : land.has(SEAM[r] ?? RAW_MAT[r]));
      const next = nextTech(store, seasonOf(s.tickCount), here);
      const homes = new Set<number>();
      for (const e of s.entities) if (e.body?.home !== undefined && (e.body.built ?? 0) >= HOUSE_COST) homes.add(e.body.home);
      for (const v of store.vacant ?? []) homes.add(v.x);
      const laid = store.road?.laid ? Math.min(100, Math.round((store.road.laid / (store.road.x1 - store.road.x0 + 1)) * 100)) : 0;
      const made: string[][] = [];
      if (homes.size) made.push([`🏠 ${homes.size} بيوت`, 'نوم في الدفا وصحة بترجع']);
      if (laid) made.push([`🛣️ رصف ${laid}%`, 'المشي عليه أسرع، وعليه عواميد نور']);
      const waiting = RAWS.filter((r) => store.pile?.[r]).map((r) => `${store.pile![r]} ${RAW_AR[r]}`);
      if (waiting.length) made.push(['⛏️ عند المنجم', `${waiting.join('، ')} مستني النقل`]);
      const kept = (Object.keys(LOOSE_AR) as Loose[]).filter((k) => store.stock?.[k]).map((k) => `${store.stock![k]} ${LOOSE_AR[k]}`);
      if (kept.length) made.push(['🧺 اتلمّ', `${kept.join('، ')} (الملح يحفظ الأكل، الرماد سماد، الزيت للفوانيس)`]);
      if (has(store, 'wheel')) made.push(['🛒 عربية اليد', 'حمولة أكبر في النقل']);
      if (store.x >= 0) made.push(['⛺ السرادق', 'مكان المخزن وتجمّع القرية']);
      setBuilt((p) => (p.join() === made.join() ? p : made));
      setWorks((store.works ?? []).map((w) => ({ name: WORKS[w.kind].ar, does: WORKS[w.kind].does, done: w.done })));
      // only what has been carried in is counted
      const m = store.mats ?? {};
      setStock([store.wood + (m.wood ?? 0), store.stone + (m.stone ?? 0), m.clay ?? 0, m.coal ?? 0, m.copper ?? 0, m.iron ?? 0, store.grain, store.food]);
      setBook({
        rows: RAWS.map((r) => ({ raw: r, in: store.gathered?.[r] ?? 0, out: store.spent?.[r] ?? 0, have: m[r] ?? 0, found: (store.gathered?.[r] ?? 0) > 0 })),
        lines: (store.book ?? []).slice(-12).reverse().map((l) => ({ ...l })),
      });
      setTech({
        done: TREE.filter((t) => has(store, t.id)).map((t) => t.id),
        next: next?.id,
        costs: next ? RAWS.filter((r) => next.cost[r]).map((r) => ({ raw: r, have: Math.min(store.mats?.[r] ?? 0, next.cost[r]!), need: next.cost[r]! })) : [],
      });
      // the village controls exist only while somebody lives on the map
      const people = s.entities.filter((e) => e.body?.kind === 'human' && e.body.alive).length;
      if (!people) setLogOpen(false);
      setTown((p) =>
        !people ? null : p && p.need === need && p.grain === grain && p.food === food && p.people === people && p.chief === chief ? p : { need, grain, food, people, chief }
      );
      const sky = s.sky();
      const icon = mode === 'storm' ? '⛈️' : sky === 'rain' ? '🌧️' : sky === 'snow' ? '❄️' : isNight(s.tickCount) && s.entities.some((e) => e.body?.kind === 'human' && e.body.alive) ? '🌙' : '☀️';
      const label = mode === 'auto' ? seasonOf(s.tickCount) : MODES.find((m) => m.id === mode)!.label;
      setNow((p) => (p.mode === mode && p.icon === icon && p.label === label ? p : { mode, icon, label }));
    };
    read();
    const timer = window.setInterval(read, 400);
    return () => window.clearInterval(timer);
  }, [sim]);

  return (
    <div className="pointer-events-auto flex flex-col items-end gap-1">
      {feast && (
        <div role="status" dir="rtl" lang="ar" className="pointer-events-none fixed left-1/2 top-1/4 -translate-x-1/2 rounded-xl border border-amber-300/60 bg-[#1b1738]/95 px-4 py-2 text-center whitespace-nowrap">
          <div className="text-base font-bold text-amber-300">🎉 مبروك! {AGE_INFO[feast as keyof typeof AGE_INFO]?.ar}</div>
          <div className="text-[11px] text-slate-200">القرية بتحتفل</div>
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
          🏘️ Village {town.need === 'none' ? '✅' : NEEDS[town.need].split(' ')[0]}
        </button>
      )}
      {town && logOpen && (
        <div className="w-[min(78vw,300px)] max-h-[46dvh] overflow-y-auto overscroll-contain rounded-lg border border-white/10 bg-[#14112b]/95 p-2 text-[11px] leading-snug text-slate-100 space-y-1.5">
          <div>Needs: <b>{NEEDS[town.need]}</b></div>
          <div className="text-slate-300">
            👥 {town.people} · 🌾 {town.grain} · 🍞 {town.food}
            {town.chief !== undefined && <> · 👑 {personName(town.chief)}</>}
          </div>
          <div className="border-t border-white/10 pt-1.5 space-y-1">
            <div dir="rtl" lang="ar" className="rounded border border-white/10 px-2 py-1.5 space-y-1">
              <div className="font-bold">📦 مخزن القرية</div>
              <div className="grid grid-cols-4 gap-1 text-center">
                {['خشب', 'حجر', 'طين', 'فحم', 'نحاس', 'حديد', 'قمح', 'أكل'].map((label, i) => (
                  <div key={label} className="rounded bg-white/5 py-0.5">
                    <div className="text-[10px] opacity-75">{label}</div>
                    <b>{stock[i] ?? 0}</b>
                  </div>
                ))}
              </div>
            </div>
            {built.length > 0 && (
              <ul dir="rtl" lang="ar" className="space-y-0.5 text-[10px]">
                {built.map((w) => (
                  <li key={w[0]}>
                    <b>{w[0]}</b> · {w[1]}
                  </li>
                ))}
              </ul>
            )}
            {works.length > 0 && (
              <ul dir="rtl" className="max-h-24 overflow-y-auto space-y-0.5 text-[10px]">
                {works.map((w) => (
                  <li key={w.name}>
                    🏗️ <b lang="ar">{w.name}</b> {w.done < 1 ? `${Math.floor(w.done * 100)}%` : <span>· {w.does}</span>}
                  </li>
                ))}
              </ul>
            )}
            <button
              onClick={() => setTreeOpen((o) => !o)}
              aria-expanded={treeOpen}
              className="w-full rounded border border-white/10 px-2 py-1.5 flex justify-between text-left cursor-pointer"
            >
              <span>🔬 {[...AGES].reverse().find((a) => !AGE_INFO[a].opens || tech.done.includes(AGE_INFO[a].opens!))} · {tech.done.length}/{TREE.length}</span>
              <span aria-hidden="true">{treeOpen ? '▲' : '▼'}</span>
            </button>
            {!treeOpen && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>Next: {TREE.find((t) => t.id === tech.next)?.ar ?? (tech.done.length === TREE.length ? 'all learned' : 'nothing to be had here')}</span>
                <Costs costs={tech.costs} />
                {tech.costs.some((c) => c.have < c.need) && (
                  <ul dir="rtl" lang="ar" className="w-full text-[10px] opacity-80">
                    {tech.costs.filter((c) => c.have < c.need).map((c) => (
                      <li key={c.raw}>
                        ناقص {c.need - c.have} {RAW_AR[c.raw]}: {FROM[c.raw]}
                        {(c.raw === 'coal' || c.raw === 'copper' || c.raw === 'iron') && (book.rows.find((r) => r.raw === c.raw)?.found ? ' (العرق اتكشف)' : ' (لسه بيحفروا)')}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {treeOpen && (
              <div className="max-h-52 overflow-y-auto space-y-2">
                {AGES.map((age) => (
                  <div key={age} className="space-y-1">
                    <div className="font-bold text-amber-300">{age} · <span lang="ar" dir="rtl">{AGE_INFO[age].ar}</span></div>
                    <p lang="ar" dir="rtl" className="text-[10px] opacity-80">{AGE_INFO[age].why} ({AGE_INFO[age].when})</p>
                    <ul className="ml-1 border-l border-white/20 pl-2 space-y-1">
                      {TREE.filter((t) => t.age === age).map((t) => {
                        const done = tech.done.includes(t.id);
                        const next = tech.next === t.id;
                        const locked = t.needs.filter((n) => !tech.done.includes(n));
                        return (
                          <li key={t.id} className={done || next ? '' : 'text-slate-400'}>
                            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                              <span>{done ? '✅' : next ? '⏳' : locked.length ? '🔒' : '▫️'}</span>
                              <b lang="ar">{t.ar}</b>
                              {!done && <Costs costs={next ? tech.costs : RAWS.filter((r) => t.cost[r]).map((r) => ({ raw: r, need: t.cost[r]! }))} />}
                            </div>
                            <div className="text-[10px] opacity-75">
                              {t.gives}
                              {!done && locked.length > 0 && <> · <span lang="ar" dir="rtl">محتاج: {locked.map((n) => TREE.find((x) => x.id === n)!.ar).join(' + ')}</span></>}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
          <JobsBoard sim={sim} />
          <button
            onClick={() => setBookOpen((o) => !o)}
            aria-expanded={bookOpen}
            className="w-full rounded border border-white/10 px-2 py-1.5 flex justify-between text-left cursor-pointer"
          >
            <span>📒 سجل الموارد</span>
            <span aria-hidden="true">{bookOpen ? '▲' : '▼'}</span>
          </button>
          {bookOpen && (
            <div dir="rtl" lang="ar" className="space-y-1.5">
              <table className="w-full text-center">
                <thead className="text-[10px] opacity-75">
                  <tr><th>المورد</th><th>اتجمع</th><th>اتصرف</th><th>للأبحاث</th></tr>
                </thead>
                <tbody>
                  {book.rows.map((r) => (
                    <tr key={r.raw} className="border-t border-white/10">
                      <th className="font-normal">{RAW_AR[r.raw]}</th>
                      <td>{r.in}</td>
                      <td>{r.out}</td>
                      <td><b>{r.have}</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <ol className="max-h-28 overflow-y-auto space-y-0.5 text-[10px]">
                {book.lines.length === 0 && <li className="opacity-75">لسه ماوصلش حاجة للمخزن.</li>}
                {book.lines.map((l, i) => (
                  <li key={i}>
                    يوم {l.day}: {l.n > 0 ? `وصل ${l.n} ${RAW_AR[l.raw]}` : `اتصرف ${-l.n} ${RAW_AR[l.raw]} على ${l.on}`}
                  </li>
                ))}
              </ol>
            </div>
          )}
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
