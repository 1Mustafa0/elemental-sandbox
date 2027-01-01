import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import { JOBS, storeOf, type Job } from '../engine/humanTown';
import { personName } from '../engine/humanCivic';
import { appoint, JOB_AR, openings, rankOf } from '../engine/employment';
import { CRAFT_AR } from '../engine/worksites';
import { seasonOf } from '../engine/weather';

/** The village's posts: what each does, how many are needed and filled, and who holds them. */
export function JobsBoard({ sim }: { sim: () => SandboxSimulation | null }) {
  const [open, setOpen] = useState(false);
  const [, setBeat] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setBeat((n) => n + 1), 500);
    return () => window.clearInterval(timer);
  }, []);
  const s = sim();
  const people = s?.entities.filter((e) => e.body?.kind === 'human' && e.body.alive) ?? [];
  const grown = people.filter((e) => e.body!.size === undefined);
  if (!s || grown.length === 0) return null;
  const store = storeOf(s.grid);
  const want = openings(store, grown, {
    food: store.need === 'food' || store.need === 'mill' || (s.weather === 'auto' && seasonOf(s.tickCount) === 'Autumn'),
    fire: people.some((e) => e.body!.alarmFire),
  });
  return (
    <>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full rounded border border-white/10 px-2 py-1.5 flex justify-between text-left cursor-pointer"
      >
        <span>💼 الوظائف</span>
        <span aria-hidden="true">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div dir="rtl" lang="ar" className="space-y-1.5">
          <ul className="space-y-1">
            {JOBS.map((job) => {
              const holders = grown.filter((e) => e.body!.job === job);
              return (
                <li key={job} className="border-t border-white/10 pt-1">
                  <div className="flex justify-between gap-2">
                    <b>{JOB_AR[job].icon} {JOB_AR[job].name}</b>
                    <span className={holders.length < want[job] ? 'text-rose-300' : 'text-emerald-300'}>
                      {holders.length} من {want[job]}
                    </span>
                  </div>
                  <div className="text-[10px] opacity-75">{JOB_AR[job].does}</div>
                </li>
              );
            })}
          </ul>
          <ul className="space-y-1 border-t border-white/10 pt-1.5">
            {grown.map((e) => {
              const b = e.body!;
              return (
                <li key={e.id} className="flex items-center justify-between gap-2">
                  <span>
                    {b.chief ? '👑 ' : ''}{b.healer ? '🩹 ' : ''}<span dir="ltr">{personName(e.id)}</span>
                    <span className="text-[10px] opacity-70"> · {b.job ? rankOf(b, b.job) : ''}{b.speciality ? ` ${CRAFT_AR[b.speciality]}` : ''}</span>
                  </span>
                  <select
                    value={b.pinned ? b.job : ''}
                    onChange={(ev) => appoint(b, (ev.target.value || undefined) as Job | undefined)}
                    aria-label={`وظيفة ${personName(e.id)}`}
                    className="rounded bg-[#241f45] border border-white/15 px-1 py-0.5 text-[11px]"
                  >
                    <option value="">تلقائي{!b.pinned && b.job ? ` (${JOB_AR[b.job].name})` : ''}</option>
                    {JOBS.map((job) => <option key={job} value={job}>{JOB_AR[job].name}</option>)}
                  </select>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
