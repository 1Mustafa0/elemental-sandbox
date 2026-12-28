import { useEffect, useState, type MutableRefObject } from 'react';
import { chiefObey, chiefReport } from '../engine/humanChief';
import type { SandboxSimulation } from '../engine/simulation';

/** Real time between two questions, and the most asked in one sitting: each spends the player's Claude usage. */
const GAP_MS = 4 * 60_000;
const MOST = 8;

/**
 * Puts the village's unsolved troubles to Claude, where the page is able to (inside claude.ai).
 * Anywhere else the village simply carries on with its own rules. Returns the chief's last words.
 */
export function useChief(sim: MutableRefObject<SandboxSimulation | null>, playing: () => boolean): string {
  const [words, setWords] = useState('');
  useEffect(() => {
    let timer = 0;
    let hide = 0;
    let gone = false;
    void (async () => {
      const sample = await (window as any).claude?.use?.('sample');
      if (!sample || gone) return;
      let next = 0;
      let asked = 0;
      let busy = false;
      let refused = false;
      timer = window.setInterval(async () => {
        const s = sim.current;
        if (!s || busy || refused || !playing() || document.hidden) return;
        const report = chiefReport(s.entities, s.grid, s.tickCount);
        if (!report || Date.now() < next || asked >= MOST) return;
        busy = true;
        asked++;
        next = Date.now() + GAP_MS;
        try {
          const reply = await sample.json(report, { modelTier: 'quick', cache: false });
          if (gone || sim.current !== s) return;
          const { say } = chiefObey(s.entities, s.grid, s.tickCount, reply);
          if (say) {
            setWords(say);
            window.clearTimeout(hide);
            hide = window.setTimeout(() => setWords(''), 12_000);
          }
        } catch (e) {
          const code = (e as { code?: string }).code;
          if (code === 'not_granted') refused = true;
          else if (code === 'rate_limited') next = Date.now() + 30 * 60_000;
        } finally {
          busy = false;
        }
      }, 3000);
    })();
    return () => {
      gone = true;
      window.clearInterval(timer);
      window.clearTimeout(hide);
    };
  }, [sim, playing]);
  return words;
}
