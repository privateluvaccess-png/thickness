import React, { useEffect, useState } from 'react';
import { getAdminTon, updateAdminTon } from '../api';

// Admin: TON deposit switch, receiving wallet, rate and minimum, plus recent deposits.
// All changes are validated and audit-logged by the server.
export default function TonDepositAdmin({ initData }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [address, setAddress] = useState('');

  async function load() {
    try { const r = await getAdminTon(initData); setData(r.data); setAddress(r.data.settings.address || ''); }
    catch (err) { setError(err?.response?.data?.error || err.message); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  async function save(fields) {
    setBusy(true); setError('');
    try { await updateAdminTon(initData, fields); await load(); }
    catch (err) { setError(err?.response?.data?.error || err.message); }
    finally { setBusy(false); }
  }

  const s = data?.settings;
  const inputCls = 'w-24 flex-shrink-0 bg-zinc-800 text-white text-sm rounded-lg px-2 py-1 text-center outline-none';
  return (
    <div className="flex flex-col gap-2 bg-zinc-900 rounded-lg p-3">
      <span className="text-gray-400 text-xs font-semibold uppercase">💎 TON deposits</span>
      {error && <p className="text-red-400 text-xs">{error}</p>}
      {!data ? <p className="text-gray-500 text-xs">Loading…</p> : (
        <>
          <div className="flex items-center justify-between">
            <span className="text-white text-sm">Accept TON deposits</span>
            <button disabled={busy} onClick={() => save({ enabled: !s.enabled })}
              className={`flex-shrink-0 w-12 h-7 rounded-full relative disabled:opacity-50 ${s.enabled ? 'bg-green-600' : 'bg-zinc-700'}`}>
              <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white transition-transform ${s.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </div>
          <div className="flex flex-col gap-1">
            <p className="text-gray-400 text-[11px]">Receiving wallet address (UQ… / EQ…)</p>
            <input value={address} onChange={e => setAddress(e.target.value)} className="w-full bg-zinc-800 text-white text-xs rounded-lg px-2 py-2 outline-none font-mono" />
            <button disabled={busy || address.trim() === (s.address || '')}
              onClick={() => confirm('Change the wallet that receives all TON deposits?') && save({ address })}
              className="py-1.5 rounded-lg bg-zinc-700 text-white text-xs font-semibold disabled:opacity-40">Save address</button>
          </div>
          {[['coins_per_ton', 'Coins per 1 TON'], ['min_ton', 'Minimum deposit (TON)']].map(([k, label]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-white text-sm">{label}</span>
              <input type="number" defaultValue={s[k]} className={inputCls}
                onBlur={e => { const n = Number(e.target.value); if (Number.isFinite(n) && n !== Number(s[k])) save({ [k]: n }); }} />
            </div>
          ))}
          <p className="text-gray-500 text-[11px]">The rate is fixed — update it yourself when the TON price moves. Each deposit keeps the rate it was quoted at.</p>
          <span className="text-gray-400 text-xs font-semibold uppercase mt-1">Recent TON deposits</span>
          {data.deposits.length === 0 ? <p className="text-gray-500 text-xs">None yet.</p> : data.deposits.map((d, i) => (
            <div key={i} className="flex items-center justify-between bg-zinc-800 rounded-lg px-2.5 py-1.5 text-[11px]">
              <span className="text-gray-300">user {d.user_id}</span>
              <span className="text-gray-400">{(Number(d.nano_received || d.nano_expected) / 1e9).toFixed(2)} TON</span>
              <span className={d.status === 'credited' ? 'text-green-400' : 'text-amber-400'}>{d.status === 'credited' ? `+🪙 ${d.coins_credited}` : 'pending'}</span>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
