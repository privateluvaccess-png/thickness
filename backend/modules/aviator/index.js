const supabase = require('../../supabase');
const tokens = require('../tokens');
const { sha256, newServerSeed, crashPoint, multiplierAt, floor2, flightSeconds } = require('./fair');

// ── Settings ────────────────────────────────────────────────────────────────
let settingsCache = { data: null, expiresAt: 0 };

async function getSettings() {
  if (settingsCache.data && Date.now() < settingsCache.expiresAt) return settingsCache.data;
  const { data, error } = await supabase.from('aviator_settings').select('*').eq('id', 1).single();
  if (error) throw error;
  settingsCache = { data, expiresAt: Date.now() + 3000 };
  return data;
}

function num(v, min, max, label, int = false) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) {
    throw new Error(`${label} must be ${int ? 'a whole number ' : 'a number '}between ${min} and ${max}.`);
  }
  return n;
}

// House edge changes only ever apply to rounds created AFTER the save; the active
// round keeps the snapshot it was created with. Every change is audit-logged.
async function updateSettings(fields, adminId) {
  const patch = {};
  if (typeof fields.enabled === 'boolean') patch.enabled = fields.enabled;
  if (fields.house_edge_pct !== undefined) patch.house_edge_pct = Math.round(num(fields.house_edge_pct, 0, 50, 'House edge %') * 100) / 100;
  if (fields.min_bet !== undefined) patch.min_bet = num(fields.min_bet, 1, 1000000, 'Minimum bet', true);
  if (fields.max_bet !== undefined) patch.max_bet = num(fields.max_bet, 1, 1000000, 'Maximum bet', true);
  if (fields.betting_seconds !== undefined) patch.betting_seconds = num(fields.betting_seconds, 5, 60, 'Betting countdown', true);
  if (fields.round_interval_seconds !== undefined) patch.round_interval_seconds = num(fields.round_interval_seconds, 2, 60, 'Round interval', true);
  if (fields.max_auto_cashout !== undefined) patch.max_auto_cashout = num(fields.max_auto_cashout, 1.1, 10000, 'Max auto cash-out');
  if (fields.presets !== undefined) {
    const p = Array.isArray(fields.presets) ? fields.presets.slice(0, 6) : null;
    if (!p || !p.length) throw new Error('Presets must be a list.');
    patch.presets = p.map(x => ({
      label: String(x.label || '').trim().slice(0, 20) || 'Preset',
      pct: num(x.pct, 0, 50, 'Preset %'),
    }));
  }
  if (!Object.keys(patch).length) throw new Error('Nothing to change.');

  const old = await getSettings();
  const finalMin = patch.min_bet ?? old.min_bet, finalMax = patch.max_bet ?? old.max_bet;
  if (finalMax < finalMin) throw new Error('Maximum bet cannot be below the minimum bet.');

  const { data, error } = await supabase.from('aviator_settings')
    .update({ ...patch, updated_at: new Date().toISOString(), updated_by: String(adminId) })
    .eq('id', 1).select().single();
  if (error) throw error;
  settingsCache = { data: null, expiresAt: 0 };

  const before = {}, after = {};
  for (const k of Object.keys(patch)) { before[k] = old[k]; after[k] = data[k]; }
  await supabase.from('aviator_config_audit').insert({
    admin_id: String(adminId),
    action: patch.house_edge_pct !== undefined ? 'house_edge_change' : 'settings_change',
    old_value: before, new_value: after,
  });
  return data;
}

// ── Time: use the database clock as the single source of truth ──────────────
let dbOffsetMs = 0, offsetAt = 0;
async function syncClock() {
  const t0 = Date.now();
  const { data, error } = await supabase.rpc('aviator_now');
  if (error || !data) return;
  const t1 = Date.now();
  dbOffsetMs = new Date(data).getTime() - (t0 + t1) / 2;
  offsetAt = t1;
}
const dbNow = () => Date.now() + dbOffsetMs;

// ── Round lifecycle ─────────────────────────────────────────────────────────
let current = null;            // the active round row (server-side only: holds the secret)
let lastRound = null;          // { id, crash_multiplier } of the most recently crashed round
let recent = [];               // [{ id, crash_multiplier }] newest first
let betsCache = { roundId: null, at: 0, rows: [] };
let advancing = null;
let recentLoaded = false;

async function loadRecent() {
  recentLoaded = true;
  const { data } = await supabase.from('aviator_rounds')
    .select('id, crash_multiplier').eq('status', 'crashed').order('id', { ascending: false }).limit(20);
  recent = (data || []).map(r => ({ id: r.id, crash_multiplier: Number(r.crash_multiplier) }));
  lastRound = recent[0] || null;
}

async function fetchActive() {
  const { data, error } = await supabase.from('aviator_rounds').select('*').eq('status', 'active').maybeSingle();
  if (error) throw error;
  return data || null;
}

async function createRound(settings, afterMs) {
  const { data: nonce, error: nErr } = await supabase.rpc('aviator_next_nonce');
  if (nErr) throw nErr;
  const serverSeed = newServerSeed();
  const clientSeed = settings.client_seed;
  const edge = Number(settings.house_edge_pct);        // snapshot for this round
  const growth = Number(settings.growth_rate);
  const maxCrash = Number(settings.max_crash);
  const crash = crashPoint(serverSeed, clientSeed, nonce, edge, maxCrash);

  const opensMs = Math.max(dbNow(), afterMs);
  const bettingEndsMs = opensMs + settings.betting_seconds * 1000;
  const crashAtMs = bettingEndsMs + Math.ceil(flightSeconds(growth, crash) * 1000);

  const { data, error } = await supabase.from('aviator_rounds').insert({
    nonce, server_seed: serverSeed, seed_hash: sha256(serverSeed), client_seed: clientSeed,
    house_edge_pct: edge, growth_rate: growth, max_crash: maxCrash, crash_multiplier: crash,
    opens_at: new Date(opensMs).toISOString(),
    betting_ends_at: new Date(bettingEndsMs).toISOString(),
    crash_at: new Date(crashAtMs).toISOString(),
  }).select().single();
  // 23505 = another instance created the round first; just use theirs.
  if (error && error.code !== '23505') throw error;
  return data || (await fetchActive());
}

// Finalise a crashed round (idempotent, multi-instance safe) and open the next one.
async function advance() {
  if (advancing) return advancing;
  advancing = (async () => {
    if (Date.now() - offsetAt > 60000) await syncClock();
    if (!recentLoaded) await loadRecent();
    let act = await fetchActive();
    let crashedAtMs = 0;
    if (act && dbNow() >= new Date(act.crash_at).getTime()) {
      const { error } = await supabase.rpc('aviator_finalize_round', { p_round: act.id });
      if (error) throw error;
      crashedAtMs = new Date(act.crash_at).getTime();
      await loadRecent();
      act = await fetchActive(); // still 'active' only if the DB clock says it hasn't crashed yet
    }
    if (!act) {
      const settings = await getSettings();
      if (settings.enabled) {
        if (!crashedAtMs && lastRound == null) await loadRecent();
        act = await createRound(settings, crashedAtMs + settings.round_interval_seconds * 1000);
      }
    }
    if (current?.id !== act?.id) betsCache = { roundId: null, at: 0, rows: [] };
    current = act;
  })().finally(() => { advancing = null; });
  return advancing;
}

async function refreshBets() {
  if (!current) return;
  if (betsCache.roundId === current.id && Date.now() - betsCache.at < 900) return;
  const { data } = await supabase.from('aviator_bets')
    .select('user_id, user_name, slot, amount, status, cashout_multiplier, payout, auto_cashout')
    .eq('round_id', current.id).order('amount', { ascending: false }).limit(300);
  betsCache = { roundId: current.id, at: Date.now(), rows: data || [] };

  // Pay auto cash-outs the live multiplier has already reached.
  const m = liveMultiplier();
  if (m && betsCache.rows.some(b => b.status === 'open' && b.auto_cashout && Number(b.auto_cashout) <= m)) {
    await supabase.rpc('aviator_apply_auto', { p_round: current.id });
    const { data: again } = await supabase.from('aviator_bets')
      .select('user_id, user_name, slot, amount, status, cashout_multiplier, payout, auto_cashout')
      .eq('round_id', current.id).order('amount', { ascending: false }).limit(300);
    betsCache = { roundId: current.id, at: Date.now(), rows: again || [] };
  }
}

function liveMultiplier() {
  if (!current) return 1;
  const flyMs = dbNow() - new Date(current.betting_ends_at).getTime();
  if (flyMs < 0) return 1;
  return Math.min(floor2(multiplierAt(Number(current.growth_rate), flyMs / 1000)), Number(current.crash_multiplier));
}

const maskName = (n) => {
  const s = String(n || 'Player').trim() || 'Player';
  return s.length <= 2 ? s[0] + '*' : s.slice(0, 2) + '***';
};

// Public snapshot — never contains the crash point or server seed of a live round.
async function snapshot({ withBets = true } = {}) {
  await advance();
  if (withBets) await refreshBets();
  const settings = await getSettings();
  const now = dbNow();
  let round = null;
  if (current) {
    const open = new Date(current.opens_at).getTime(), bend = new Date(current.betting_ends_at).getTime();
    const phase = now < open ? 'waiting' : now < bend ? 'betting' : 'flying';
    round = {
      id: current.id, nonce: Number(current.nonce), phase,
      seed_hash: current.seed_hash, client_seed: current.client_seed,
      house_edge_pct: Number(current.house_edge_pct), growth_rate: Number(current.growth_rate),
      opens_at: current.opens_at, betting_ends_at: current.betting_ends_at,
      multiplier: phase === 'flying' ? liveMultiplier() : 1,
    };
  }
  const rows = betsCache.roundId === current?.id ? betsCache.rows : [];
  return {
    server_now: Math.round(now),
    enabled: settings.enabled,
    limits: { min_bet: settings.min_bet, max_bet: settings.max_bet, max_auto_cashout: Number(settings.max_auto_cashout) },
    round, last_round: lastRound, recent,
    players: new Set(rows.map(b => b.user_id)).size,
    total_bets: rows.reduce((s, b) => s + b.amount, 0),
    bets: withBets ? rows.slice(0, 30).map(b => ({
      name: maskName(b.user_name), amount: b.amount, status: b.status,
      multiplier: b.cashout_multiplier ? Number(b.cashout_multiplier) : null,
      payout: b.status === 'cashed' ? Number(b.payout) : 0,
    })) : undefined,
  };
}

// ── Player actions ──────────────────────────────────────────────────────────
async function placeBet({ userId, name, slot, amount, auto, key }) {
  const s = await getSettings();
  await advance();
  if (!current) return { ok: false, reason: 'disabled', balance: await tokens.getBalance(userId) };
  const a = Number(amount);
  const autoN = auto === null || auto === undefined || auto === '' ? null : Number(auto);
  if (!Number.isInteger(a)) return { ok: false, reason: 'bad_amount', balance: await tokens.getBalance(userId) };
  if (autoN !== null && !Number.isFinite(autoN)) return { ok: false, reason: 'bad_auto', balance: await tokens.getBalance(userId) };

  const { data, error } = await supabase.rpc('aviator_place_bet', {
    p_user: String(userId), p_name: name || null, p_round: current.id, p_slot: Number(slot),
    p_amount: a, p_auto: autoN === null ? null : Math.round(autoN * 100) / 100,
    p_key: key ? String(key).slice(0, 80) : null,
  });
  if (error) throw error;
  const row = data?.[0] || {};
  betsCache.at = 0;
  return { ok: !!row.ok, reason: row.reason || null, balance: Number(row.new_balance) || 0, roundId: current.id, minBet: s.min_bet, maxBet: s.max_bet };
}

async function cashOut({ userId, slot }) {
  await advance();
  if (!current) return { ok: false, reason: 'crashed' };
  const { data, error } = await supabase.rpc('aviator_cashout', { p_user: String(userId), p_round: current.id, p_slot: Number(slot) });
  if (error) throw error;
  const row = data?.[0] || {};
  betsCache.at = 0;
  return {
    ok: !!row.ok, reason: row.reason || null,
    payout: Number(row.payout) || 0, multiplier: row.multiplier ? Number(row.multiplier) : null,
    balance: row.new_balance === null || row.new_balance === undefined ? await tokens.getBalance(userId) : Number(row.new_balance),
  };
}

async function getMe(userId) {
  const id = String(userId);
  const [balance, mine, stats, hist] = await Promise.all([
    tokens.getBalance(id),
    current ? supabase.from('aviator_bets').select('slot, amount, auto_cashout, status, cashout_multiplier, payout, round_id')
      .eq('round_id', current.id).eq('user_id', id) : Promise.resolve({ data: [] }),
    supabase.rpc('aviator_user_stats', { p_user: id }),
    supabase.from('aviator_bets').select('round_id, amount, status, cashout_multiplier, payout, created_at')
      .eq('user_id', id).in('status', ['cashed', 'lost']).order('id', { ascending: false }).limit(30),
  ]);
  const st = stats.data?.[0] || {};
  return {
    balance,
    round_id: current?.id || null,
    my_bets: (mine.data || []).map(b => ({
      slot: b.slot, amount: b.amount, auto_cashout: b.auto_cashout ? Number(b.auto_cashout) : null,
      status: b.status, multiplier: b.cashout_multiplier ? Number(b.cashout_multiplier) : null, payout: Number(b.payout) || 0,
    })),
    stats: {
      games: Number(st.games) || 0, wins: Number(st.wins) || 0, losses: Number(st.losses) || 0,
      total_bet: Number(st.total_bet) || 0, total_won: Number(st.total_won) || 0,
      best_multiplier: st.best_multiplier ? Number(st.best_multiplier) : 0, biggest_win: Number(st.biggest_win) || 0,
    },
    history: (hist.data || []).map(h => ({
      round_id: h.round_id, amount: h.amount, status: h.status,
      multiplier: h.cashout_multiplier ? Number(h.cashout_multiplier) : null, payout: Number(h.payout) || 0, at: h.created_at,
    })),
  };
}

async function getLeaderboard(period) {
  const now = Date.now();
  const since = period === 'daily' ? new Date(now - 86400000).toISOString()
    : period === 'weekly' ? new Date(now - 7 * 86400000).toISOString() : null;
  const { data, error } = await supabase.rpc('aviator_leaderboard', { p_since: since });
  if (error) throw error;
  return (data || []).map(r => ({
    name: maskName(r.user_name), games: Number(r.games), net: Number(r.net),
    best_multiplier: r.best_multiplier ? Number(r.best_multiplier) : 0, biggest_win: Number(r.biggest_win) || 0,
  }));
}

// Public verification — only for rounds that have already crashed.
async function verifyRound(roundId) {
  const { data: r } = await supabase.from('aviator_rounds').select('*').eq('id', roundId).maybeSingle();
  if (!r) return null;
  if (r.status !== 'crashed') return { pending: true, seed_hash: r.seed_hash };
  const recomputed = crashPoint(r.server_seed, r.client_seed, r.nonce, Number(r.house_edge_pct), Number(r.max_crash));
  return {
    pending: false, round_id: r.id, nonce: Number(r.nonce), client_seed: r.client_seed,
    server_seed: r.server_seed, seed_hash: r.seed_hash, house_edge_pct: Number(r.house_edge_pct),
    max_crash: Number(r.max_crash), crash_multiplier: Number(r.crash_multiplier), recomputed,
    hash_matches: sha256(r.server_seed) === r.seed_hash,
    valid: sha256(r.server_seed) === r.seed_hash && recomputed === Number(r.crash_multiplier),
  };
}

// ── Admin ───────────────────────────────────────────────────────────────────
async function adminOverview() {
  const [settings, stats, rounds, audit, packs, tokenStats] = await Promise.all([
    getSettings(),
    supabase.rpc('aviator_admin_stats'),
    supabase.from('aviator_rounds').select('id, crash_multiplier, house_edge_pct, created_at')
      .eq('status', 'crashed').order('id', { ascending: false }).limit(20),
    supabase.from('aviator_config_audit').select('admin_id, action, old_value, new_value, created_at')
      .order('id', { ascending: false }).limit(20),
    tokens.listPacks({ activeOnly: false }),
    tokens.getStats(),
  ]);
  const st = stats.data?.[0] || {};
  const bets = Number(st.total_bets) || 0, pay = Number(st.total_payouts) || 0;
  return {
    settings,
    theoretical_rtp_pct: Math.round((100 - Number(settings.house_edge_pct)) * 100) / 100,
    stats: {
      players: Number(st.players) || 0, active_players: Number(st.active_players) || 0,
      rounds: Number(st.rounds) || 0, total_bets: bets, total_payouts: pay,
      house_net: bets - pay, avg_crash: st.avg_crash ? Number(st.avg_crash) : 0,
      actual_rtp_pct: bets > 0 ? Math.round((pay / bets) * 10000) / 100 : null,
    },
    current_round_id: current?.id || null,
    rounds: rounds.data || [], audit: audit.data || [], packs, token_stats: tokenStats,
  };
}

module.exports = {
  getSettings, updateSettings, snapshot, advance, placeBet, cashOut, getMe,
  getLeaderboard, verifyRound, adminOverview,
};
