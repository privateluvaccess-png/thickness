
import React, { useEffect, useMemo, useState } from 'react';
import BotTag from './BotTag';
import {
  SHOW_SEEDED_ACTIVITY,
  getSeededRoundBets
} from './bots';

export default function PlayerBets({
  bets = [],
  players = 0,
  totalBets = 0,
  round,
  serverNow
}) {
  const [, tick] = useState(0);

  useEffect(() => {
    if (!SHOW_SEEDED_ACTIVITY || !round) return undefined;

    const id = setInterval(() => tick(v => v + 1), 250);

    return () => clearInterval(id);
  }, [round?.id]);

  const demo = useMemo(
    () =>
      round && SHOW_SEEDED_ACTIVITY
        ? getSeededRoundBets(round.id)
        : [],
    [round?.id]
  );

  const now =
    typeof serverNow === 'function'
      ? serverNow()
      : Date.now();

  const elapsed = round?.betting_ends_at
    ? Math.max(
        0,
        now - new Date(round.betting_ends_at).getTime()
      )
    : 0;

  const liveMultiplier = round
    ? Math.exp((round.growth_rate || 0) * elapsed / 1000)
    : 1;

  const crashed =
    round?.phase === 'crashed' ||
    round?.phase === 'ended';

  const demoRows = demo
    .filter(b => elapsed >= b.joinDelay)
    .map(b => {
      const cashed =
        !crashed &&
        elapsed >= b.cashDelay &&
        liveMultiplier >= b.target;

      const lost =
        crashed &&
        !(
          elapsed >= b.cashDelay &&
          (round.crash_multiplier || 1) >= b.target
        );

      return {
        ...b,
        status: cashed ? 'cashed' : lost ? 'lost' : 'open',
        multiplier: cashed ? b.target : null,
        payout: cashed
          ? Math.floor(b.amount * b.target)
          : 0
      };
    });

  const realRows = bets.map((b, i) => ({
    ...b,
    key: `real-${i}`,
    demo: false
  }));

  const rows = [
    ...realRows,
    ...demoRows.map(b => ({
      ...b,
      demo: true
    }))
  ];

  rows.sort(
    (a, b) =>
      (a.demo ? a.joinDelay : -1) -
      (b.demo ? b.joinDelay : -1)
  );

  const shownPlayers = players + demoRows.length;

  const shownTotal =
    totalBets +
    demoRows.reduce((sum, b) => sum + b.amount, 0);

  return (
    <div className="bg-zinc-800/50 rounded-2xl p-3 flex flex-col gap-2">

      <div className="flex items-center justify-between text-xs">
        <span className="text-white font-bold">
          Live bets
        </span>

        <span className="text-gray-400">
          👥 {shownPlayers} · 🪙 {shownTotal.toLocaleString()} in play
        </span>
      </div>

      {SHOW_SEEDED_ACTIVITY && (
        <p className="text-amber-300/80 text-[10px]">
          Demo activity · seeded display users only.
          Not real bets or winnings.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="text-gray-500 text-xs text-center py-2">
          No bets yet this round.
        </p>
      ) : (
        <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">

          {rows.map((b, i) => {
            const cashed = b.status === 'cashed';
            const lost = b.status === 'lost';

            return (
              <div
                key={b.key || `${b.name}-${i}`}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                  cashed
                    ? 'bg-green-500/10'
                    : lost
                      ? 'bg-red-500/10'
                      : 'bg-zinc-900'
                }`}
              >
                <span className="text-gray-300 min-w-0 truncate">
                  {b.name}
                  {b.demo && <BotTag />}
                </span>

                <span className="text-gray-400 shrink-0 ml-2">
                  🪙 {b.amount}
                </span>

                <span
                  className={`font-bold w-28 text-right shrink-0 ${
                    cashed
                      ? 'text-green-400'
                      : lost
                        ? 'text-red-400'
                        : 'text-gray-500'
                  }`}
                >
                  {cashed
                    ? `${Number(b.multiplier).toFixed(2)}x · +${b.payout}`
                    : lost
                      ? 'Lost'
                      : 'In play'}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
