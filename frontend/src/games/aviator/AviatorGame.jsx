
import React, { useEffect, useRef, useState } from 'react';
import useAviator from './useAviator';
import AviatorCanvas from './AviatorCanvas';
import BettingPanel from './BettingPanel';
import CrashHistory from './CrashHistory';
import PlayerBets from './PlayerBets';
import AviatorLeaderboard from './AviatorLeaderboard';
import AviatorHistory, { VerifyModal } from './AviatorHistory';
import AviatorWallet from './AviatorWallet';
import { placeAviatorBet, aviatorCashout } from '../../api';

const TABS = [['play', '✈️ Play'], ['leaders', '🏆 Leaders'], ['history', '🧾 My bets']];

export default function AviatorGame({ initData, isAdmin }) {
  const { snap, bets, me, setMe, connected, serverNow, refreshMe } = useAviator(initData);
  const [tab, setTab] = useState('play');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [showShop, setShowShop] = useState(false);
  const [verifyId, setVerifyId] = useState(null);
  const [crash, setCrash] = useState(null);

  const prevRound = useRef(null);
  const awaiting = useRef(null);
  const toastTimer = useRef(null);

  const notify = (m) => {
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3500);
  };

  useEffect(() => {
    const r = snap?.round;
    if (!r) return;

    const prev = prevRound.current;

    if (prev && prev.id !== r.id && snap.last_round?.id === prev.id) {
      setCrash({
        multiplier: snap.last_round.crash_multiplier,
        growth_rate: prev.growth_rate
      });
      awaiting.current = prev.id;
      refreshMe();
    }

    prevRound.current = { id: r.id, growth_rate: r.growth_rate };
  }, [snap?.round?.id]);

  useEffect(() => {
    if (!crash) return;
    const id = setTimeout(() => setCrash(null), 4500);
    return () => clearTimeout(id);
  }, [crash]);

  useEffect(() => {
    if (snap?.round?.phase === 'flying' && crash) {
      setCrash(null);
    }
  }, [snap?.round?.phase]);

  useEffect(() => {
    const id = awaiting.current;
    if (!id || !me?.history) return;

    const mine = me.history.filter(h => h.round_id === id);
    if (!mine.length) return;

    awaiting.current = null;

    const won = mine.reduce(
      (s, h) => s + (h.status === 'cashed' ? h.payout : 0), 0
    );

    const staked = mine.reduce((s, h) => s + h.amount, 0);
    const net = won - staked;

    notify(
      net >= 0
        ? `✅ Round #${id}: you won 🪙 ${won}`
        : `💥 Round #${id}: lost 🪙 ${-net}`
    );
  }, [me?.history]);

  const round = snap?.round;
  const limits = snap?.limits || {
    min_bet: 10,
    max_bet: 5000,
    max_auto_cashout: 1000
  };

  const myBets =
    me && round && me.round_id === round.id ? me.my_bets : [];

  const betFor = (slot) =>
    myBets.find(b => b.slot === slot) || null;

  async function handleBet(slot, amount, auto) {
    if (me && me.balance < amount) {
      notify(`Not enough coins — you have 🪙 ${me.balance}.`);
      setShowShop(true);
      return;
    }

    setBusy(true);

    try {
      const key =
        (crypto.randomUUID && crypto.randomUUID()) ||
        `${Date.now()}-${Math.random()}`;

      const res = await placeAviatorBet(initData, {
        slot,
        amount,
        auto_cashout: auto,
        key
      });

      setMe(m => ({
        ...m,
        balance: res.data.balance,
        round_id: round.id,
        my_bets: [
          ...(m?.my_bets || []).filter(b => b.slot !== slot),
          {
            slot,
            amount,
            auto_cashout: auto,
            status: 'open',
            multiplier: null,
            payout: 0
          }
        ]
      }));

      refreshMe();
    } catch (err) {
      const d = err?.response?.data;
      notify(d?.error || 'Could not place the bet.');

      if (d?.reason === 'insufficient') setShowShop(true);
      refreshMe();
    } finally {
      setBusy(false);
    }
  }

  async function handleCashout(slot) {
    setBusy(true);

    try {
      const res = await aviatorCashout(initData, slot);
      const { payout, multiplier, balance } = res.data;

      setMe(m => ({
        ...m,
        balance,
        my_bets: (m?.my_bets || []).map(b =>
          b.slot === slot
            ? { ...b, status: 'cashed', multiplier, payout }
            : b
        )
      }));

      notify(`✅ Cashed out ${multiplier.toFixed(2)}x · +🪙 ${payout}`);
      refreshMe();
    } catch (err) {
      notify(err?.response?.data?.error || 'Could not cash out.');
      refreshMe();
    } finally {
      setBusy(false);
    }
  }

  if (!snap) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-gray-500 text-sm">Connecting to Aviator…</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col" style={{ minHeight: 0 }}>
      <div className="flex-1 overflow-y-auto px-4 pt-3 pb-6 flex flex-col gap-3"
        style={{ minHeight: 0 }}>

        {verifyId && (
          <VerifyModal
            initData={initData}
            roundId={verifyId}
            onClose={() => setVerifyId(null)}
          />
        )}

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-white text-lg font-bold">
            ✈️ Aviator
            <span
              className={`inline-block w-2 h-2 rounded-full align-middle ${
                connected ? 'bg-green-500' : 'bg-amber-500'
              }`}
              title={connected ? 'Live' : 'Reconnecting'}
            />
          </h2>

          <button
            onClick={() => setShowShop(v => !v)}
            className="flex items-center gap-1.5 bg-zinc-800 border border-zinc-700 rounded-full pl-3 pr-1.5 py-1"
          >
            <span className="text-white text-sm font-bold">
              🪙 {me?.balance ?? 0}
            </span>
            <span className="bg-amber-500 text-black text-xs font-bold rounded-full px-2 py-0.5">
              + Buy
            </span>
          </button>
        </div>

        {showShop && (
          <AviatorWallet
            packs={me?.packs}
            ton={me?.ton}
            initData={initData}
            onClose={() => setShowShop(false)}
            onPaid={() =>
              [1500, 4000, 8000].forEach(ms => setTimeout(refreshMe, ms))
            }
            notify={notify}
          />
        )}

        {toast && (
          <p className="sticky top-0 z-10 text-center text-sm text-white bg-zinc-700 border border-zinc-600 rounded-xl py-2.5 px-3 shadow-lg">
            {toast}
          </p>
        )}

        <div className="flex gap-1.5">
          {TABS.map(([k, l]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`flex-1 py-1.5 rounded-full text-xs font-bold ${
                tab === k
                  ? 'bg-amber-500 text-black'
                  : 'bg-zinc-800 text-gray-400'
              }`}
            >
              {l}
            </button>
          ))}
        </div>

        {tab === 'play' && (
          <div className="flex flex-col gap-3 flex-shrink-0">

            {!snap.enabled && !round && (
              <div className="bg-zinc-800/60 rounded-2xl p-6 text-center">
                <p className="text-gray-300 text-sm">
                  Aviator is paused right now. Check back soon.
                </p>
              </div>
            )}

            <CrashHistory
              recent={snap.recent}
              onPick={isAdmin ? setVerifyId : undefined}
            />

            <AviatorCanvas
              snap={snap}
              serverNow={serverNow}
              crash={crash}
            />

            <div className="grid grid-cols-1 gap-2.5">
              {[1, 2].map(slot => (
                <BettingPanel
                  key={slot}
                  slot={slot}
                  snap={snap}
                  serverNow={serverNow}
                  myBet={betFor(slot)}
                  limits={limits}
                  busy={busy}
                  onBet={handleBet}
                  onCashout={handleCashout}
                />
              ))}
            </div>

            <p className="text-gray-500 text-[11px] text-center">
              Bets {limits.min_bet}–{limits.max_bet} 🪙 ·
              auto cash-out up to {limits.max_auto_cashout}x
            </p>

            <PlayerBets
              bets={bets}
              players={snap.players}
              totalBets={snap.total_bets}
              round={round}
              serverNow={serverNow}
            />
          </div>
        )}

        {tab === 'leaders' && (
          <AviatorLeaderboard stats={me?.stats} recent={snap.recent} />
        )}

        {tab === 'history' && (
          <AviatorHistory
            history={me?.history}
            onVerify={isAdmin ? setVerifyId : undefined}
          />
        )}
      </div>
    </div>
  );
}
