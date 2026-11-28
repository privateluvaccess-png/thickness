import React from 'react';

const color = (m) => (m >= 10 ? 'text-fuchsia-400 bg-fuchsia-500/15' : m >= 2 ? 'text-green-400 bg-green-500/15' : 'text-sky-400 bg-sky-500/15');

export default function CrashHistory({ recent, onPick }) {
  if (!recent?.length) return null;
  return (
    <div className="flex gap-1.5 overflow-x-auto pb-0.5" style={{ scrollbarWidth: 'none' }}>
      {recent.map(r => (
        <button key={r.id} onClick={() => onPick?.(r.id)}
          className={`flex-shrink-0 text-xs font-bold rounded-full px-2.5 py-1 ${color(r.crash_multiplier)}`}>
          {r.crash_multiplier.toFixed(2)}x
        </button>
      ))}
    </div>
  );
}
