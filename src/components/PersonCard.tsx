import { DREAM_TEXT, familyName, personName, stageOf, type Dream } from '../engine/humanCivic';
import { useEffect, useState } from 'react';
import type { SandboxSimulation } from '../engine/simulation';
import type { BodyState, Entity } from '../types/sandbox';
import { HOUSE_COST } from '../engine/humanLife';
import { JOB_AR, rankOf } from '../engine/employment';
import { CRAFT_AR } from '../engine/worksites';
import { bestFriend } from '../engine/humanBonds';
import { storeOf } from '../engine/humanTown';

export { personName };

const DOING: Record<string, string> = {
  post: 'At their place of work', cure: 'Being treated at the hospital', forest: 'Planting on the tree farm', lay: 'Laying mine rails', load: 'Loading the mine cart', draw: 'Fetching water for the house', pour: 'Taking water home', rope: 'Pulling someone up with a rope',
  drink: 'Going for water', eat: 'Looking for food', wood: 'Gathering material', build: 'Building a house',
  farm: 'Farming', sleep: 'Sleeping', shelter: 'Taking shelter', visit: 'Visiting a friend', help: 'Helping a neighbour',
  project: 'Raising the pavilion', plant: 'Planting', repair: 'Repairing the house', follow: 'Staying by a parent',
  flee: 'Getting away', douse: 'Fighting the fire', dig: 'Digging earth for the fire', invent: 'Building a well',
  clear: 'Clearing growth', craft: 'Making a tool', store: 'At the village store', harvest: 'Gathering food to store',
  bridge: 'Laying a bridge',
};
const IDEAS: Array<[number, string]> = [[1, 'Stone tools'], [2, 'Firebreak'], [4, 'Well'], [8, 'Warm coats'], [16, 'Plough'], [32, 'Handcart']];
const TOOLS = ['axe', 'hoe', 'shovel', 'pick'] as const;

function doing(b: BodyState): string {
  if (!b.alive) return 'Dead';
  if (b.onFire) return 'On fire!';
  if (b.swim) return 'Swimming';
  if (b.panic) return 'Running from danger';
  return DOING[b.goal ?? ''] ?? 'Looking around';
}

function Meter({ label, value, good }: { label: string; value: number; good?: boolean }) {
  const v = Math.max(0, Math.min(100, value));
  const bad = good ? v < 40 : v > 70;
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 text-slate-300">{label}</span>
      <div className="h-1.5 flex-1 rounded bg-white/10">
        <div className={`h-full rounded ${bad ? 'bg-rose-400' : 'bg-emerald-400'}`} style={{ width: `${v}%` }} />
      </div>
      <span className="w-7 text-right font-mono-tabular">{Math.round(v)}</span>
    </div>
  );
}

export function PersonCard({ sim, id, onClose }: { sim: SandboxSimulation; id: number; onClose: () => void }) {
  const [, setBeat] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setBeat((n) => n + 1), 300);
    return () => window.clearInterval(timer);
  }, []);
  const ent: Entity | undefined = sim.entities.find((e) => e.id === id);
  const b = ent?.body;
  if (!b) return null;
  const store = storeOf(sim.grid);
  const tools = TOOLS.filter((t) => b[t]).map((t) => `${b[t] === 2 ? 'Stone' : 'Wooden'} ${t === 'pick' ? 'pickaxe' : t}`);
  const ideas = IDEAS.filter(([bit]) => (b.knows ?? 0) & bit).map(([, name]) => name);
  const home = b.size !== undefined ? 'With the family' : (b.built ?? 0) >= HOUSE_COST ? 'Has a house' : `House ${Math.round(((b.built ?? 0) / HOUSE_COST) * 100)}% built`;
  return (
    <div className="absolute bottom-2 left-2 z-20 w-[min(66vw,230px)] max-h-[62%] overflow-y-auto rounded-lg bg-[#14112b]/95 border border-white/10 p-2.5 text-[11px] leading-snug text-slate-100 space-y-1">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-display font-bold text-sm">{b.chief ? '👑 ' : ''}{personName(ent!.id)} {familyName(b.family ?? ent!.id)}</div>
          <div className="text-slate-400 capitalize">
            {stageOf(b) === 'Adult' ? (ent!.id % 2 === 0 ? 'Woman' : 'Man') : stageOf(b)}
            {b.trait ? ` · ${b.trait}` : ''}
            {b.job ? ` · ${b.speciality ? CRAFT_AR[b.speciality] : JOB_AR[b.job].name} (${rankOf(b, b.job)})` : ''}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="px-2 py-0.5 text-slate-300 hover:text-white">✕</button>
      </div>
      <div className="text-amber-200">{doing(b)}</div>
      <div>
        <span className="text-slate-400">Feeling: </span>
        {b.grief ? 'Grieving' : (b.mood ?? 75) >= 70 ? 'Happy' : (b.mood ?? 75) >= 40 ? 'All right' : 'Unhappy'}
        <span className="text-slate-400"> · Friend: </span>
        {bestFriend(b) !== undefined ? personName(bestFriend(b)!) : 'none yet'}
      </div>
      {b.size === undefined && (
        <div><span className="text-slate-400">Married to: </span>{b.spouse !== undefined ? personName(b.spouse) : 'no one yet'}</div>
      )}
      {b.dream && (
        <div><span className="text-slate-400">Hopes to: </span>{DREAM_TEXT[b.dream as Dream]}{b.dreamDone ? ' ✅' : ''}</div>
      )}
      <Meter label="Health" value={b.health} good />
      <Meter label="Thirst" value={b.thirst ?? 0} />
      <Meter label="Hunger" value={b.hunger ?? 0} />
      <Meter label="Tired" value={b.tired ?? 0} />
      {(b.cold ?? 0) > 5 && <Meter label="Cold" value={b.cold ?? 0} />}
      <div><span className="text-slate-400">Home: </span>{home}</div>
      <div><span className="text-slate-400">Carrying: </span>{b.wood ?? 0} wood, {b.stone ?? 0} stone, {b.food ?? 0} food</div>
      <div><span className="text-slate-400">Tools: </span>{tools.join(', ') || 'none'}</div>
      <div><span className="text-slate-400">Ideas: </span>{ideas.join(', ') || 'none yet'}</div>
      {store.x >= 0 && (
        <div className="border-t border-white/10 pt-1.5">
          <span className="text-slate-400">Village store: </span>{store.wood} wood, {store.stone} stone, {store.food} food
        </div>
      )}
    </div>
  );
}
