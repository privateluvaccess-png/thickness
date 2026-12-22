import React, { useEffect, useState } from 'react';
import { getPromo, updateAdminPromo } from '../api';

const FIELDS = [
  ['title', 'Headline'], ['body', 'Message'], ['button_text', 'Button label'],
  ['button_url', 'Button link (https://)'], ['image_url', 'Image link (blank shows the ThicknessVibe logo)'],
  ['countdown_seconds', 'Seconds before it can be closed'],
];

export default function PromoAdmin({ initData }) {
  const [form, setForm] = useState(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    getPromo().then(r => setForm(r.data.promo)).catch(() => setStatus('Could not load the promo.'));
  }, []);

  async function save(fields, done) {
    setStatus('Saving…');
    try { setForm((await updateAdminPromo(initData, fields)).data.promo); setStatus(done); }
    catch (e) { setStatus(e?.response?.data?.error || 'Could not save.'); }
  }

  if (!form) return <p className="text-gray-500 text-xs">{status || 'Loading promo…'}</p>;
  return (
    <div className="flex flex-col gap-2 bg-zinc-800/50 rounded-xl p-3">
      <div className="flex items-center justify-between">
        <p className="text-white text-sm font-bold">Opening promo</p>
        <button onClick={() => save({ enabled: !form.enabled }, form.enabled ? 'Promo is off.' : 'Promo is on.')}
          className={`text-xs font-bold px-4 py-1.5 rounded-full ${form.enabled ? 'bg-green-500 text-black' : 'bg-zinc-700 text-gray-300'}`}>
          {form.enabled ? 'On' : 'Off'}
        </button>
      </div>
      {FIELDS.map(([key, label]) => (
        <label key={key} className="text-xs text-gray-400">{label}
          <input value={form[key] ?? ''} onChange={e => setForm({ ...form, [key]: e.target.value })}
            className="mt-1 w-full bg-zinc-900 text-white rounded-lg px-3 py-2 text-sm" />
        </label>
      ))}
      <button onClick={() => save(form, 'Promo saved.')} className="bg-amber-500 text-black font-bold text-sm rounded-xl py-2.5">Save promo</button>
      {status && <p className="text-xs text-gray-400">{status}</p>}
    </div>
  );
}
