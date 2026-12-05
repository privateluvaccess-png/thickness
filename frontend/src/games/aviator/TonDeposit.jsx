import React, { useEffect, useRef, useState } from 'react';
import { TonConnectButton, useTonConnectUI, useTonWallet } from '@tonconnect/ui-react';
import { commentPayloadBase64 } from './tonPayload';
import { createTonIntent, checkTonDeposits } from '../../api';

// Deposit with TON through TON Connect. The wallet only sends the payment; the
// server credits coins after it finds the transaction on-chain with our unique memo.
export default function TonDeposit({ cfg, initData, notify, onCredited }) {
  const [tonUi] = useTonConnectUI();
  const wallet = useTonWallet();
  const [amount, setAmount] = useState(String(cfg.min_ton || 1));
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const pollRef = useRef(null);

  const ton = Number(amount);
  const coins = Number.isFinite(ton) ? Math.floor(ton * cfg.coins_per_ton) : 0;
  const valid = Number.isFinite(ton) && ton >= cfg.min_ton;

  function stopPolling() { clearInterval(pollRef.current); pollRef.current = null; setWaiting(false); }
  useEffect(() => () => clearInterval(pollRef.current), []);

  async function check(silent) {
    try {
      const r = (await checkTonDeposits(initData)).data;
      const done = r.results.find(x => x.status === 'credited');
      if (done) { stopPolling(); notify(`🎉 TON received — 🪙 ${done.coins} added to your balance.`); onCredited(); return true; }
      if (r.results.some(x => x.status === 'underpaid')) { stopPolling(); notify('Payment received but it was less than the amount you chose. Contact support.'); }
      else if (!silent) notify('Not confirmed yet — payments can take a minute. Try again shortly.');
    } catch (err) { if (!silent) notify(err?.response?.data?.error || 'Could not check the payment.'); }
    return false;
  }

  function startPolling() {
    setWaiting(true);
    let tries = 0;
    clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      tries += 1;
      if (await check(true) || tries >= 40) stopPolling();   // ~3.5 minutes
    }, 5000);
  }

  async function pay() {
    if (!wallet) { tonUi.openModal(); return; }
    setBusy(true);
    try {
      const intent = (await createTonIntent(initData, ton)).data;
      const payload = commentPayloadBase64(intent.memo);
      await tonUi.sendTransaction({
        validUntil: intent.valid_until,
        messages: [{ address: intent.address, amount: intent.nano, payload }],
      });
      notify('Payment sent — waiting for confirmation…');
      startPolling();
    } catch (err) {
      const msg = err?.response?.data?.error;
      if (msg) notify(msg); else if (!/reject|cancel|declin/i.test(String(err?.message || ''))) notify('Could not send the payment.');
    } finally { setBusy(false); }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-gray-400 text-xs">1 TON = 🪙 {cfg.coins_per_ton}</span>
        <TonConnectButton />
      </div>
      <div className="flex items-center gap-2">
        <input type="number" step="0.1" min={cfg.min_ton} value={amount} onChange={e => setAmount(e.target.value)}
          className="flex-1 min-w-0 h-10 bg-zinc-900 text-white text-center text-base font-bold rounded-lg outline-none" />
        <span className="text-gray-300 text-sm font-semibold">TON</span>
      </div>
      <p className="text-center text-sm text-amber-400 font-bold">You get 🪙 {valid ? coins : 0}</p>
      <button disabled={busy || waiting || !valid} onClick={pay}
        className="w-full py-3 rounded-xl bg-sky-500 text-black text-sm font-extrabold disabled:opacity-40">
        {!wallet ? 'Connect wallet' : busy ? 'Opening wallet…' : waiting ? 'Waiting for confirmation…' : `Pay ${valid ? ton : ''} TON`}
      </button>
      {waiting && <button onClick={() => check(false)} className="text-xs text-sky-400">I've paid — check now</button>}
      {!valid && <p className="text-[11px] text-red-400 text-center">Minimum deposit is {cfg.min_ton} TON.</p>}
      <p className="text-gray-500 text-[11px]">Send only from your own wallet. Coins are added automatically once the transaction is confirmed on the TON network. Coins are in-app credit for playing.</p>
    </div>
  );
}
