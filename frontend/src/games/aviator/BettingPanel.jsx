import React, { useEffect, useState } from 'react';

const QUICK = [10, 50, 100, 500];

// One betting slot. All validation is repeated on the server — this is UX only.
export default function BettingPanel({ slot, snap, serverNow, myBet, limits, busy, onBet, onCashout }) {
  const [amount, setAmount] = useState(String(limits?.min_bet || 10));
  const [autoOn, setAutoOn] = useState(false);
  const [auto, setAuto] = useState('2.00');
  const [, tick] = useState(0);

  const round = snap?.round;
  const phase = round?.phase;
  const open = myBet?.status === 'open';

  useEffect(() => {
    if (!(open && phase === 'flying')) return;
    const id = setInterval(() => tick(n => n + 1), 100);
    return () => clearInterval(id);
  }, [open, phase]);

  let liveMult = 1;
  if (phase === 'flying') {
    const t = (serverNow() - new Date(round.betting_ends_at).getTime()) / 1000;
    liveMult = Math.floor(Math.exp(round.growth_rate * Math.max(0, t)) * 100) / 100;
  }

  const num = Number(amount);
  const clamp = (n) => Math.max(limits.min_bet, Math.min(limits.max_bet, Math.floor(n)));
  const canBet = phase === 'betting' && !myBet && !busy && Number.isInteger(num) && num >= limits.min_bet && num <= limits.max_bet;
  const inputsLocked = !!myBet || phase !== 'betting';

  return (
    <div className="bg-zinc-800/60 border border-zinc-700 rounded-2xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-gray-400 text-[11px] font-bold uppercase">Bet {slot}</span>
        {myBet && <span className="text-[11px] text-gray-400">🪙 {myBet.amount}{myBet.auto_cashout ? ` · auto ${myBet.auto_cashout.toFixed(2)}x` : ''}</span>}
      </div>

      {!myBet && (
        <>
          <div className="flex items-center gap-2">
            <button disabled={inputsLocked} onClick={() => setAmount(String(clamp(num / 2 || limits.min_bet)))}
              className="w-9 h-9 rounded-lg bg-zinc-900 text-gray-300 text-sm font-bold disabled:opacity-40">½</button>
            <input type="number" inputMode="numeric" value={amount} disabled={inputsLocked}
              onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))}
              className="flex-1 min-w-0 h-9 bg-zinc-900 text-white text-center text-base font-bold rounded-lg outline-none disabled:opacity-40" />
            <button disabled={inputsLocked} onClick={() => setAmount(String(clamp((num || limits.min_bet) * 2)))}
              className="w-9 h-9 rounded-lg bg-zinc-900 text-gray-300 text-sm font-bold disabled:opacity-40">2×</button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {QUICK.map(q => (
              <button key={q} disabled={inputsLocked} onClick={() => setAmount(String(clamp(q)))}
                className="py-1.5 rounded-lg bg-zinc-900 text-gray-300 text-xs font-bold disabled:opacity-40">{q}</button>
            ))}
          </div>
          <div className="flex items-center justify-between bg-zinc-900 rounded-lg px-2.5 py-1.5">
            <label className="flex items-center gap-2 text-xs text-gray-300">
              <input type="checkbox" checked={autoOn} disabled={inputsLocked} onChange={e => setAutoOn(e.target.checked)} />
              Auto cash-out at
            </label>
            <div className="flex items-center gap-1">
              <input type="number" step="0.01" min="1.01" value={auto} disabled={!autoOn || inputsLocked}
                onChange={e => setAuto(e.target.value)}
                className="w-16 bg-zinc-800 text-white text-xs text-center rounded px-1 py-1 outline-none disabled:opacity-40" />
              <span className="text-gray-500 text-xs">x</span>
            </div>
          </div>
        </>
      )}

      {/* Action button */}
      {!myBet && (
        <button disabled={!canBet}
          onClick={() => onBet(slot, num, autoOn ? Number(auto) : null)}
          className="w-full py-3 rounded-xl bg-green-500 text-black text-base font-extrabold disabled:opacity-40">
          {phase === 'betting' ? `Bet 🪙 ${Number.isFinite(num) ? num : 0}` : phase === 'flying' ? 'Wait for next round' : 'Next round soon…'}
        </button>
      )}
      {open && phase === 'flying' && (
        <button disabled={busy} onClick={() => onCashout(slot)}
          className="w-full py-3.5 rounded-xl bg-amber-400 text-black text-base font-extrabold disabled:opacity-60">
          Cash out 🪙 {Math.floor(myBet.amount * liveMult)} <span className="font-semibold">· {liveMult.toFixed(2)}x</span>
        </button>
      )}
      {open && phase !== 'flying' && (
        <div className="w-full py-3 rounded-xl bg-zinc-900 text-center text-sm font-bold text-green-400">✓ Bet placed — good luck!</div>
      )}
      {myBet?.status === 'cashed' && (
        <div className="w-full py-3 rounded-xl bg-green-500/15 text-center text-sm font-extrabold text-green-400">
          Won 🪙 {myBet.payout} at {myBet.multiplier?.toFixed(2)}x
        </div>
      )}
      {myBet?.status === 'lost' && (
        <div className="w-full py-3 rounded-xl bg-red-500/10 text-center text-sm font-bold text-red-400">Lost 🪙 {myBet.amount}</div>
      )}
    </div>
  );
}
