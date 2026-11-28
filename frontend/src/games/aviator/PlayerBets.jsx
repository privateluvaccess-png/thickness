import React from 'react';

export default function PlayerBets({ bets, players, totalBets }) {
  return (
    <div className="bg-zinc-800/50 rounded-2xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between text-xs">
        <span className="text-white font-bold">Live bets</span>
        <span className="text-gray-400">👥 {players} · 🪙 {totalBets.toLocaleString()} in play</span>
      </div>
      {bets.length === 0 ? <p className="text-gray-500 text-xs text-center py-2">No bets yet this round.</p> : (
        <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
          {bets.map((b, i) => (
            <div key={i} className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${b.status === 'cashed' ? 'bg-green-500/10' : 'bg-zinc-900'}`}>
              <span className="text-gray-300">{b.name}</span>
              <span className="text-gray-400">🪙 {b.amount}</span>
              <span className={`font-bold w-24 text-right ${b.status === 'cashed' ? 'text-green-400' : 'text-gray-600'}`}>
                {b.status === 'cashed' ? `${b.multiplier.toFixed(2)}x · +${b.payout}` : '—'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
