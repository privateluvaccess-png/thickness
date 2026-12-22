// TON Connect deposits. The browser only ASKS the wallet to send TON; coins are
// credited here, and only after the payment is found on-chain (toncenter) with the
// unique memo of a pending intent. Frontend "success" is never trusted.
const { notifyAdmins } = require('../adminNotify');
const crypto = require('crypto');
const supabase = require('../../supabase');

const TONCENTER = process.env.TON_API_URL || 'https://toncenter.com/api/v2';
const ADDRESS_RE = /^[A-Za-z0-9_-]{48}$/;   // friendly (user-friendly) address

async function getSettings() {
  const { data, error } = await supabase.from('ton_settings').select('*').eq('id', 1).single();
  if (error) throw error;
  return data;
}

async function publicConfig() {
  const s = await getSettings();
  const on = s.enabled && !!s.address;
  return { enabled: on, coins_per_ton: s.coins_per_ton, min_ton: Number(s.min_ton) };
}

async function updateSettings(fields, adminId) {
  const old = await getSettings();
  const patch = {};
  if (typeof fields.enabled === 'boolean') patch.enabled = fields.enabled;
  if (fields.address !== undefined) {
    const a = String(fields.address).trim();
    if (a && !ADDRESS_RE.test(a)) throw new Error('Enter your wallet in the normal format (starts with UQ or EQ, 48 characters).');
    patch.address = a || null;
  }
  if (fields.coins_per_ton !== undefined) {
    const n = Number(fields.coins_per_ton);
    if (!Number.isInteger(n) || n < 1 || n > 10000000) throw new Error('Coins per TON must be a whole number.');
    patch.coins_per_ton = n;
  }
  if (fields.min_ton !== undefined) {
    const n = Number(fields.min_ton);
    if (!(n > 0) || n > 100000) throw new Error('Minimum TON must be above 0.');
    patch.min_ton = Math.round(n * 100) / 100;
  }
  if (!Object.keys(patch).length) throw new Error('Nothing to change.');
  const finalAddress = patch.address !== undefined ? patch.address : old.address;
  if ((patch.enabled ?? old.enabled) && !finalAddress) throw new Error('Set the receiving wallet address before enabling TON deposits.');

  const { data, error } = await supabase.from('ton_settings')
    .update({ ...patch, updated_at: new Date().toISOString(), updated_by: String(adminId) }).eq('id', 1).select().single();
  if (error) throw error;
  const before = {}, after = {};
  for (const k of Object.keys(patch)) { before[k] = old[k]; after[k] = data[k]; }
  await supabase.from('aviator_config_audit').insert({ admin_id: String(adminId), action: 'ton_settings_change', old_value: before, new_value: after });
  return data;
}

async function createIntent(userId, tonAmount) {
  const s = await getSettings();
  if (!s.enabled || !s.address) throw new Error('TON deposits are not available right now.');
  const ton = Number(tonAmount);
  if (!Number.isFinite(ton) || ton < Number(s.min_ton)) throw new Error(`Minimum deposit is ${Number(s.min_ton)} TON.`);
  if (ton > 10000) throw new Error('That amount is too large.');
  const nano = Math.round(ton * 1e9);

  const since = new Date(Date.now() - 3600 * 1000).toISOString();
  const { count } = await supabase.from('ton_deposits').select('id', { count: 'exact', head: true })
    .eq('user_id', String(userId)).eq('status', 'pending').gte('created_at', since);
  if ((count || 0) >= 5) throw new Error('You have several unfinished deposits. Finish or wait before starting another.');

  const memo = 'av' + crypto.randomBytes(8).toString('hex');
  const { error } = await supabase.from('ton_deposits').insert({
    user_id: String(userId), memo, nano_expected: nano, coins_per_ton: s.coins_per_ton,
  });
  if (error) throw error;
  return { memo, address: s.address, nano: String(nano), coins: Math.floor(ton * s.coins_per_ton), valid_until: Math.floor(Date.now() / 1000) + 600 };
}

// Short global cache so many users checking at once don't hammer toncenter.
let cache = { at: 0, address: null, txs: [] };
async function recentIncoming(address) {
  if (cache.address === address && Date.now() - cache.at < 4000) return cache.txs;
  const url = `${TONCENTER}/getTransactions?address=${encodeURIComponent(address)}&limit=50&archival=false`;
  const headers = process.env.TON_API_KEY ? { 'X-API-Key': process.env.TON_API_KEY } : {};
  const res = await fetch(url, { headers });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) throw new Error('Could not reach the TON network. Try again in a moment.');
  const txs = [];
  for (const t of json.result || []) {
    const m = t.in_msg;
    if (!m || !m.source || !m.value) continue;           // only incoming internal transfers
    txs.push({ hash: t.transaction_id?.hash, utime: t.utime, value: m.value, comment: typeof m.message === 'string' ? m.message.trim() : '' });
  }
  cache = { at: Date.now(), address, txs };
  return txs;
}

// Match this user's pending intents against on-chain payments and credit them.
async function checkUser(userId) {
  const s = await getSettings();
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data: pending } = await supabase.from('ton_deposits').select('memo, created_at, nano_expected')
    .eq('user_id', String(userId)).eq('status', 'pending').gte('created_at', since);
  const results = [];
  if (pending?.length && s.address) {
    const txs = await recentIncoming(s.address);
    for (const p of pending) {
      const tx = txs.find(t => t.comment === p.memo && t.hash && t.utime * 1000 >= new Date(p.created_at).getTime() - 60000);
      if (!tx) { results.push({ memo: p.memo, status: 'pending' }); continue; }
      const { data, error } = await supabase.rpc('ton_deposit_settle', { p_memo: p.memo, p_tx: tx.hash, p_nano: String(tx.value) });
      if (error) { console.error('[ton] settle error:', error.message); results.push({ memo: p.memo, status: 'pending' }); continue; }
      const row = data?.[0] || {};
      if (row.ok && row.reason !== 'duplicate') {
        notifyAdmins(require('../../bot'), `💎 TON deposit: ${Number(tx.value) / 1e9} TON\nUser ID ${userId}\nCoins credited: ${row.coins || 0}`);
      }
      results.push({ memo: p.memo, status: row.ok ? 'credited' : (row.reason === 'underpaid' ? 'underpaid' : 'pending'), coins: row.coins || 0 });
    }
  }
  const { data: recent } = await supabase.from('ton_deposits').select('nano_expected, nano_received, coins_credited, status, created_at')
    .eq('user_id', String(userId)).order('id', { ascending: false }).limit(10);
  return { results, recent: recent || [] };
}

// Credits (and reports) deposits even if the user closed the app after paying.
async function sweepPending() {
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { data } = await supabase.from('ton_deposits').select('user_id')
    .eq('status', 'pending').gte('created_at', since).limit(200);
  for (const id of new Set((data || []).map(r => r.user_id))) await checkUser(id);
}
let sweeping = false;
setInterval(async () => {
  if (sweeping) return;
  sweeping = true;
  try { await sweepPending(); } catch (err) { console.error('[ton] sweep:', err.message); }
  sweeping = false;
}, 60 * 1000).unref();

async function adminList() {
  const [settings, deposits] = await Promise.all([
    getSettings(),
    supabase.from('ton_deposits').select('user_id, nano_expected, nano_received, coins_credited, status, tx_hash, created_at, credited_at')
      .order('id', { ascending: false }).limit(30),
  ]);
  return { settings, deposits: deposits.data || [] };
}

module.exports = { getSettings, publicConfig, updateSettings, createIntent, checkUser, adminList };
