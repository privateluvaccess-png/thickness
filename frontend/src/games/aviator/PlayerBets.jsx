import React, {
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react';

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
  lastRound,
  serverNow
}) {
  const [, tick] = useState(0);
  const [archivedDemo, setArchivedDemo] = useState([]);

  const previousRoundId = useRef(null);
  const previousDemoRows = useRef([]);

  // Refresh simulated activity while the round is running.
  useEffect(() => {
    if (!SHOW_SEEDED_ACTIVITY) return undefined;

    const timer = setInterval(() => {
      tick(v => v + 1);
    }, 250);

    return () => clearInterval(timer);
  }, []);

  const demo = useMemo(() => {
    if (!round || !SHOW_SEEDED_ACTIVITY) return [];

    return getSeededRoundBets(round.id);
  }, [round?.id]);

  const now =
    typeof serverNow === 'function'
      ? serverNow()
      : Date.now();

  const opensAt = round?.opens_at
    ? new Date(round.opens_at).getTime()
    : now;

  const bettingEndsAt = round?.betting_ends_at
    ? new Date(round.betting_ends_at).getTime()
    : now;

  // Correct timing: seeded players start joining from opens_at.
  const elapsed = Math.max(0, now - opensAt);

  const flightElapsed = Math.max(0, now - bettingEndsAt);

  const liveMultiplier = Number(round?.multiplier || 1);

  const demoRows = demo
    .filter(player => elapsed >= player.joinDelay)
    .map(player => {
      const cashed =
        round?.phase === 'flying' &&
        flightElapsed >= player.cashoutDelay &&
        liveMultiplier >= player.target;

      return {
        ...player,
        status: cashed ? 'cashed' : 'open',
        multiplier: cashed ? player.target : null,
        payout: cashed
          ? Math.floor(player.amount * player.target)
          : 0,
        demo: true
      };
    });

  // Preserve the previous round's demo activity and settle it
  // using the public last_round crash result.
  useEffect(() => {
    if (!round?.id) return;

    const oldId = previousRoundId.current;

    if (
      oldId !== null &&
      oldId !== round.id &&
      lastRound?.id === oldId
    ) {
      const crashMultiplier = Number(
        lastRound.crash_multiplier || 1
      );

      const oldRows = previousDemoRows.current.map(player => {
        const cashed =
          player.target <= crashMultiplier;

        return {
          ...player,
          status: cashed ? 'cashed' : 'lost',
          multiplier: cashed ? player.target : null,
          payout: cashed
            ? Math.floor(player.amount * player.target)
            : 0,
          demo: true,
          previousRound: true
        };
      });

      setArchivedDemo(oldRows);
    }

    previousRoundId.current = round.id;
  }, [round?.id, lastRound?.id]);

  useEffect(() => {
    previousDemoRows.current = demoRows;
  }, [demoRows]);

  const realRows = bets.map((bet, index) => ({
    ...bet,
    key: `real-${index}`,
    demo: false
  }));

  const currentRows = [
    ...realRows,
    ...demoRows
  ];

  const shownPlayers = players + demoRows.length;

  const shownTotal =
    totalBets +
    demoRows.reduce(
      (sum, player) => sum + player.amount,
      0
    );

  return (
    <div className="bg-zinc-800/50 rounded-2xl p-3 flex flex-col gap-2">

      <div className="flex items-center justify-between text-xs">
        <span className="text-white font-bold">
          Live bets
        </span>

        <span className="text-gray-400">
          👥 {shownPlayers} · 🪙{' '}
          {shownTotal.toLocaleString()} in play
        </span>
      </div>

      {SHOW_SEEDED_ACTIVITY && (
        <p className="text-amber-300/80 text-[10px]">
          Simulated demo activity is separate from real bets.
        </p>
      )}

      {currentRows.length === 0 && archivedDemo.length === 0 ? (
        <p className="text-gray-500 text-xs text-center py-3">
          Waiting for players...
        </p>
      ) : (
        <div className="flex flex-col gap-1 max-h-64 overflow-y-auto">

          {archivedDemo.map((player, index) => (
            <div
              key={`previous-${player.key || index}`}
              className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                player.status === 'cashed'
                  ? 'bg-green-500/10'
                  : 'bg-red-500/10'
              }`}
            >
              <span className="text-gray-300 min-w-0 truncate">
                {player.name}
                <BotTag />
              </span>

              <span className="text-gray-400 ml-2">
                🪙 {player.amount}
              </span>

              <span
                className={`font-bold text-right ${
                  player.status === 'cashed'
                    ? 'text-green-400'
                    : 'text-red-400'
                }`}
              >
                {player.status === 'cashed'
                  ? `${player.multiplier.toFixed(2)}x · +${player.payout}`
                  : 'Lost'}
              </span>
            </div>
          ))}

          {currentRows.map((bet, index) => {
            const cashed = bet.status === 'cashed';
            const lost = bet.status === 'lost';

            return (
              <div
                key={bet.key || `real-${index}`}
                className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs ${
                  cashed
                    ? 'bg-green-500/10'
                    : lost
                      ? 'bg-red-500/10'
                      : 'bg-zinc-900'
                }`}
              >
                <span className="text-gray-300 min-w-0 truncate">
                  {bet.name || 'Player'}
                  {bet.demo && <BotTag />}
                </span>

                <span className="text-gray-400 shrink-0 ml-2">
                  🪙 {bet.amount}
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
                    ? `${Number(bet.multiplier).toFixed(2)}x · +${bet.payout}`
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
