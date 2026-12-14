import React from 'react';
import { PRESETS } from '../data/presets';

interface TitleScreenProps {
  onStart: (presetId?: string) => void;
  onContinue?: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ onStart, onContinue }) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#181434]/70 px-6">
      <div className="w-full max-w-xl rounded-xl border border-white/15 bg-[#1d183f]/92 p-8 shadow-2xl">
        {/* Bespoke inline SVG title lockup */}
        <div className="flex items-center gap-4 mb-5">
          <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0" aria-hidden="true">
            <rect x="4" y="4" width="48" height="48" rx="10" fill="#2c245c" stroke="#818cf8" strokeWidth="2" />
            <path d="M28 13c7 9 11 15 11 21a11 11 0 0 1-22 0c0-6 4-12 11-21z" fill="#38bdf8" />
            <path d="M28 21c4 5 6 9 6 13a6 6 0 0 1-12 0c0-4 2-8 6-13z" fill="#facc15" />
            <circle cx="17" cy="18" r="2.2" fill="#a3e635" />
            <circle cx="39" cy="16" r="1.8" fill="#f472b6" />
          </svg>
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white">
              Elemental Particle Sandbox
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              115+ materials · Living ecosystems · Analogue &amp; 8-bit electronics
            </p>
          </div>
        </div>

        <p className="text-sm text-slate-300 leading-relaxed mb-6">
          Draw with falling sands, reactive chemicals, thermal physics, growing plants, curious creatures, and full digital bus circuits in a calm, ad-free sandbox.
        </p>

        <div className="flex flex-wrap items-center gap-3 mb-6">
          {onContinue && (
            <button
              onClick={onContinue}
              className="px-6 py-2.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 active:scale-[0.99] text-slate-950 font-semibold text-sm transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-300"
            >
              Continue last world
            </button>
          )}
          <button
            onClick={() => onStart()}
            className="px-6 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-slate-950 font-semibold text-sm transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-300"
          >
            Start Sandbox
          </button>
          <button
            onClick={() => onStart('digital_bus')}
            className="px-4 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-100 font-medium text-sm transition-colors cursor-pointer"
          >
            Load 8-Bit Circuit Lab
          </button>
          <button
            onClick={() => onStart('steam_tesla')}
            className="px-4 py-2.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-slate-100 font-medium text-sm transition-colors cursor-pointer"
          >
            Load Steam &amp; Tesla
          </button>
        </div>

        <div className="border-t border-white/10 pt-4">
          <p className="text-xs text-slate-400 mb-2">Quick-start worlds</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => onStart(p.id)}
                className="text-left px-3 py-2 rounded-lg border border-white/10 bg-[#251f4d]/75 hover:bg-[#312966] transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-slate-100 truncate">{p.name}</div>
                <div className="text-[11px] text-slate-400 truncate">{p.subtitle}</div>
              </button>
            ))}
          </div>
        </div>

        <p className="mt-5 text-xs text-slate-400 font-mono-tabular">
          Click/Drag Draw · Double-Click Tile for Tap · Space Pause · V View Mode
        </p>
      </div>
    </div>
  );
};
