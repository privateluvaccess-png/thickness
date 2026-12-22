
import React, { useEffect, useState } from 'react';
import { getAviatorLeaderboard } from '../../api';

const PERIODS = [
  ['daily', 'Daily'],
  ['weekly', 'Weekly'],
  ['all', 'All-time']
];

export default function AviatorLeaderboard({ stats, recent }) {
  const [period, setPeriod] = useState('daily');
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let alive = true;
    setRows(null);

    getAviatorLeaderboard(period)
      .then(r => alive && setRows(r.data.rows))
      .catch(() => alive && setRows([]));

    return () => {
      alive = false;
    };
  }, [period]);

  return (
    <div className="flex flex-col gap-3">

      {stats && (
        <div className="bg-zinc-800/60 rounded-2xl p-3">
          <p className="text-white text-sm font-bold mb-2">
            Your stats
          </p>

          <div className="grid grid-cols-3 gap-2 text-center">
            {[
              ['Games', stats.games],
              ['Wins', stats.wins],
              ['Losses', stats.losses],
              ['Total bet', stats.total_bet],
              ['Total won', stats.total_won],
              [
                'Best',
                stats.best_multiplier
                  ? `${stats.best_multiplier.toFixed(2)}x`
                  : '—'
              ]
            ].map(([l, v]) => (
              <div key={l} className="bg-zinc-900 rounded-lg py-2">
                <p className="text-white text-sm font-bold">{v}</p>
                <p className="text-gray-500 text-[10px]">{l}</p>
              </div>
            ))}
          </div>

          <p className="text-gray-500 text-[11px] mt-2 text-center">
            Biggest win: 🪙 {stats.biggest_win}
          </p>
        </div>
      )}

      <div className="flex gap-1.5">
        {PERIODS.map(([k, l]) => (
          <button
            key={k}
            onClick={() => setPeriod(k)}
            className={`flex-1 py-1.5 rounded-full text-xs font-bold ${
              period === k
                ? 'bg-amber-500 text-black'
                : 'bg-zinc-800 text-gray-400'
            }`}
          >
            {l}
          </button>
        ))}
      </div>

      {rows === null ? (
        <p className="text-gray-500 text-sm text-center py-4">
          Loading…
        </p>
      ) : rows.length === 0 ? (
        <p className="text-gray-500 text-sm text-center py-4">
          No games finished yet.
        </p>
      ) : (
        rows.map((r, i) => (
          <div
            key={i}
            className="flex items-center gap-3 bg-zinc-800/50 rounded-xl px-3 py-2.5"
          >
            <span className="w-6 text-center text-sm font-black text-amber-400">
              {i + 1}
            </span>

            <div className="flex-1 min-w-0">
              <p className="text-white text-sm font-semibold truncate">
                {r.name}
              </p>

              <p className="text-gray-500 text-[11px]">
                {r.games} games · best{' '}
                {r.best_multiplier
                  ? `${r.best_multiplier.toFixed(2)}x`
                  : '—'}
                {' '}· biggest win 🪙 {r.biggest_win}
              </p>
            </div>

            <span
              className={`text-sm font-bold ${
                r.net >= 0 ? 'text-green-400' : 'text-red-400'
              }`}
            >
              {r.net >= 0 ? '+' : ''}{r.net}
            </span>
          </div>
        ))
      )}
    </div>
  );
}
