import React, { useEffect, useState } from 'react';
import { verifyAviatorRound } from '../../api';

// Admin-only fairness check: shows the revealed seed and recomputes the crash
// point in the browser (HMAC-SHA256) so players don't have to trust the server.
async function hmacHex(key, msg) {
  const enc = new TextEncoder();
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
  return [...sig].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function sha256Hex(msg) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg)));
  return [...d].map(b => b.toString(16).padStart(2, '0')).join('');
}

export function VerifyModal({ initData, roundId, onClose }) {
  const [info, setInfo] = useState(null);
  const [local, setLocal] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const r = (await verifyAviatorRound(roundId, initData)).data;
        if (!alive) return; setInfo(r);
        if (!r.pending) {
          const hex = await hmacHex(r.server_seed, `${r.client_seed}:${r.nonce}`);
          const rr = parseInt(hex.slice(0, 13), 16) / 2 ** 52;
          const raw = (1 - r.house_edge_pct / 100) / (1 - rr);
          const crash = Math.min(Math.max(Math.floor(raw * 100) / 100, 1), r.max_crash);
          const hashOk = (await sha256Hex(r.server_seed)) === r.seed_hash;
          if (alive) setLocal({ crash, hashOk });
        }
      } catch (e) { if (alive) setErr(e?.response?.data?.error || 'Could not load this round.'); }
    })();
    return () => { alive = false; };
  }, [roundId]);

  return (
    <div className="fixed inset-0 z-[95] bg-black/80 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="w-full max-w-md bg-zinc-900 rounded-t-3xl sm:rounded-3xl p-4 max-h-[85vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-white font-bold">Round #{roundId} — fairness check</h3>
          <button onClick={onClose} className="text-gray-400 text-xl px-2">✕</button>
        </div>
        {err && <p className="text-red-400 text-sm">{err}</p>}
        {!info && !err && <p className="text-gray-500 text-sm">Loading…</p>}
        {info?.pending && <p className="text-gray-300 text-sm">This round is still live. Its seed hash is <span className="break-all text-gray-400">{info.seed_hash}</span>; the seed is revealed after the crash.</p>}
        {info && !info.pending && (
          <div className="flex flex-col gap-2 text-xs">
            {[['Crash multiplier', `${info.crash_multiplier.toFixed(2)}x`], ['House edge (this round)', `${info.house_edge_pct}%`],
              ['Server seed (revealed)', info.server_seed], ['Seed hash (committed before betting)', info.seed_hash],
              ['Client seed', info.client_seed], ['Nonce', info.nonce]].map(([l, v]) => (
              <div key={l} className="bg-zinc-800 rounded-lg px-2.5 py-2"><p className="text-gray-500">{l}</p><p className="text-gray-200 break-all font-mono">{v}</p></div>
            ))}
            <div className={`rounded-lg px-2.5 py-2 font-bold ${info.valid ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
              Server check: {info.valid ? '✓ valid' : '✗ mismatch'}
            </div>
            {local && (
              <div className={`rounded-lg px-2.5 py-2 font-bold ${local.hashOk && local.crash === info.crash_multiplier ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
                Your device recomputed {local.crash.toFixed(2)}x · hash {local.hashOk ? 'matches ✓' : 'does not match ✗'}
              </div>
            )}
            <p className="text-gray-500 leading-relaxed">
              crash = floor(100 × (1 − edge) ÷ (1 − r)) ÷ 100, where r is the first 52 bits of HMAC-SHA256(server seed, “client seed:nonce”) as a fraction.
              The operator sets a global house edge, which is stored with every round; it is a long-run average, not a guarantee for any single round.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AviatorHistory({ history, onVerify }) {
  if (!history?.length) return <p className="text-gray-500 text-sm text-center py-6">Your finished bets will show up here.</p>;
  return (
    <div className="flex flex-col gap-1.5">
      {history.map((h, i) => (
        <button key={i} onClick={() => onVerify?.(h.round_id)} className="flex items-center justify-between bg-zinc-800/50 rounded-xl px-3 py-2.5 text-left">
          <div>
            <p className="text-white text-sm font-semibold">Round #{h.round_id}</p>
            <p className="text-gray-500 text-[11px]">Bet 🪙 {h.amount}{onVerify ? ' · tap to verify' : ''}</p>
          </div>
          <span className={`text-sm font-bold ${h.status === 'cashed' ? 'text-green-400' : 'text-red-400'}`}>
            {h.status === 'cashed' ? `+${h.payout - h.amount} (${h.multiplier.toFixed(2)}x)` : `−${h.amount}`}
          </span>
        </button>
      ))}
    </div>
  );
}
