import React, { useState, lazy, Suspense } from 'react';
import { createTokenInvoice } from '../../api';

import ErrorBoundary from './ErrorBoundary';

const TonDeposit = lazy(() => import('./TonDeposit'));

// Deposit sheet: lists the admin-configured coin packs and opens Telegram's own
// Stars checkout. Coins are credited by the server only after Telegram confirms.
export default function AviatorWallet({ packs, ton, initData, onClose, onPaid, notify }) {
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState('stars');

  async function buy(pack) {
    if (!window.Telegram?.WebApp?.openInvoice) { notify('Open this inside Telegram to buy coins.'); return; }
    setBusy(true);
    try {
      const res = await createTokenInvoice(initData, pack.id);
      window.Telegram.WebApp.openInvoice(res.data.invoice, status => {
        setBusy(false);
        if (status === 'paid') { notify('🎉 Payment received — adding your coins…'); onPaid(); onClose(); }
        else if (status === 'failed') notify('Payment failed. Please try again.');
      });
    } catch (err) { setBusy(false); notify(err?.response?.data?.error || 'Could not start the payment.'); }
  }

  return (
    <div className="bg-zinc-800/70 border border-zinc-700 rounded-2xl p-3 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <p className="text-white text-sm font-semibold">Buy coins</p>
        <button onClick={onClose} className="text-gray-400 text-sm px-1">✕</button>
      </div>
      {ton?.enabled && (
        <div className="flex gap-1.5">
          {[['stars', '⭐ Stars'], ['ton', '💎 TON']].map(([k, l]) => (
            <button key={k} onClick={() => setMethod(k)} className={`flex-1 py-1.5 rounded-full text-xs font-bold ${method === k ? 'bg-amber-500 text-black' : 'bg-zinc-900 text-gray-400'}`}>{l}</button>
          ))}
        </div>
      )}
      {method === 'ton' && ton?.enabled ? (
        <ErrorBoundary title="TON deposit could not load.">
          <Suspense fallback={<p className="text-gray-500 text-xs text-center py-3">Loading…</p>}>
            <TonDeposit cfg={ton} initData={initData} notify={notify} onCredited={() => { onPaid(); }} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <>
      {(packs || []).length === 0 ? <p className="text-gray-500 text-xs">No packs available right now.</p> : packs.map(p => (
          <button key={p.id} onClick={() => buy(p)} disabled={busy}
            className="flex items-center justify-between bg-zinc-900 rounded-xl px-3 py-2.5 disabled:opacity-50">
            <span className="text-white text-sm font-semibold">🪙 {p.tokens} coins</span>
            <span className="bg-amber-500 text-black text-sm font-bold rounded-full px-3 py-1">⭐ {p.stars}</span>
          </button>
        ))}
        </>
      )}
      <p className="text-gray-500 text-[11px]">{method === 'ton' ? 'Coins are in-app credit for playing.' : 'Coins are in-app credit for playing. Payments are handled by Telegram Stars.'}</p>
    </div>
  );
}
