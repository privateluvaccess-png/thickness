const router = require('express').Router();
const rateLimit = require('express-rate-limit');
const { verifyTelegramInitData } = require('../../modules/users');
const requireAdmin = require('../../middleware/requireAdmin');
const aviator = require('../../modules/aviator');
const { listPacks } = require('../../modules/tokens');
const ton = require('../../modules/aviator/ton');

// Identity always comes from SIGNED Telegram initData, never a client-claimed id.
function verifiedUser(req) {
  const initData = req.headers['x-telegram-init-data'];
  return initData ? verifyTelegramInitData(initData) : null;
}
const needUser = (req, res) => {
  const u = verifiedUser(req);
  if (!u) res.status(403).json({ error: 'Please reopen the app and try again.' });
  return u;
};

// Aviator polls/streams more than the rest of the app, so it has its own limits
// (the global 60/min limiter skips /aviator — see index.js).
router.use(rateLimit({ windowMs: 60 * 1000, max: 240, message: { error: 'Too many requests, slow down.' } }));

// Per-user throttle on money actions (in-memory; fine for one instance + DB guards).
const actions = new Map();
function throttled(userId) {
  const now = Date.now(), arr = (actions.get(userId) || []).filter(t => now - t < 5000);
  if (arr.length >= 8) { actions.set(userId, arr); return true; }
  arr.push(now); actions.set(userId, arr); return false;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of actions) if (!v.some(t => now - t < 5000)) actions.delete(k); }, 60000).unref();

// ── Live stream (Server-Sent Events) ────────────────────────────────────────
const clients = new Set();
let loopTimer = null, busy = false, tickCount = 0;

function send(res, event, data) { res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); }

async function loop() {
  if (busy || !clients.size) return;
  busy = true;
  try {
    tickCount++;
    const fullTick = tickCount % 4 === 0;                  // bets feed ~1/s, state ~4/s
    const snap = await aviator.snapshot({ withBets: fullTick });
    for (const res of clients) {
      send(res, 'state', { ...snap, bets: undefined });
      if (fullTick) send(res, 'bets', snap.bets);
    }
  } catch (err) {
    console.error('[aviator] loop error:', err.message);
  } finally { busy = false; }
}

router.get('/stream', (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive', 'X-Accel-Buffering': 'no',
  });
  res.flushHeaders?.();
  res.write('retry: 1500\n\n');
  clients.add(res);
  if (!loopTimer) loopTimer = setInterval(loop, 250);
  loop();
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => {
    clearInterval(ping); clients.delete(res);
    if (!clients.size && loopTimer) { clearInterval(loopTimer); loopTimer = null; }
  });
});

// ── Plain reads (also the fallback if the stream is unavailable) ────────────
router.get('/state', async (req, res) => {
  try { res.json({ success: true, ...(await aviator.snapshot()) }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/me', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  try {
    await aviator.advance();
    const [me, packs, tonCfg] = await Promise.all([aviator.getMe(u.id), listPacks({ activeOnly: true }), ton.publicConfig().catch(() => ({ enabled: false }))]);
    res.json({ success: true, ...me, packs, ton: tonCfg });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/leaderboard', async (req, res) => {
  try {
    const period = ['daily', 'weekly', 'all'].includes(req.query.period) ? req.query.period : 'daily';
    res.json({ success: true, period, rows: await aviator.getLeaderboard(period) });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/verify/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id < 1) return res.status(400).json({ error: 'Bad round id.' });
    const r = await aviator.verifyRound(id);
    if (!r) return res.status(404).json({ error: 'Round not found.' });
    res.json({ success: true, ...r });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Money actions ───────────────────────────────────────────────────────────
const BET_ERRORS = {
  insufficient: 'Not enough coins.', closed: 'Betting is closed for this round.',
  already_bet: 'You already have a bet in this slot.', bad_amount: 'That bet amount is not allowed.',
  bad_auto: 'Invalid auto cash-out.', disabled: 'Aviator is paused right now.', bad_slot: 'Invalid bet slot.',
};

router.post('/bet', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  if (throttled(String(u.id))) return res.status(429).json({ error: 'Slow down a little.' });
  try {
    const { slot, amount, auto_cashout, key } = req.body || {};
    const r = await aviator.placeBet({
      userId: u.id, name: u.first_name || u.username, slot, amount, auto: auto_cashout, key,
    });
    if (!r.ok) return res.status(400).json({ error: BET_ERRORS[r.reason] || 'Bet not accepted.', reason: r.reason, balance: r.balance });
    res.json({ success: true, balance: r.balance, duplicate: r.reason === 'duplicate' });
  } catch (err) { res.status(500).json({ error: 'Could not place the bet.' }); console.error('[aviator] bet:', err.message); }
});

router.post('/cashout', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  if (throttled(String(u.id))) return res.status(429).json({ error: 'Slow down a little.' });
  try {
    const r = await aviator.cashOut({ userId: u.id, slot: req.body?.slot });
    if (!r.ok) {
      const msg = r.reason === 'crashed' ? 'Too late — the plane flew away.'
        : r.reason === 'already_settled' ? 'That bet is already settled.'
        : r.reason === 'not_started' ? 'The round has not started yet.' : 'No active bet to cash out.';
      return res.status(400).json({ error: msg, reason: r.reason });
    }
    res.json({ success: true, payout: r.payout, multiplier: r.multiplier, balance: r.balance });
  } catch (err) { res.status(500).json({ error: 'Could not cash out.' }); console.error('[aviator] cashout:', err.message); }
});

// Stars invoice for a coin pack. Coins are credited only after Telegram confirms
// payment (bot.js → payments module → token_credit, which dedupes by charge id).
router.post('/tokens/invoice', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  try {
    const packs = await listPacks({ activeOnly: true });
    const pack = packs.find(p => String(p.id) === String(req.body?.pack_id));
    if (!pack) return res.status(400).json({ error: 'That pack is no longer available.' });
    const bot = require('../../bot');
    const invoice = await bot.telegram.createInvoiceLink({
      title: `${pack.tokens} Coins`, description: 'Coins to play Aviator in Thickness',
      payload: `tk_${pack.tokens}_${u.id}`, currency: 'XTR',
      prices: [{ label: `${pack.tokens} coins`, amount: pack.stars }],
    });
    res.json({ success: true, invoice });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── TON Connect deposits (server verifies on-chain; frontend success is never trusted) ──
router.post('/ton/intent', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  if (throttled(String(u.id))) return res.status(429).json({ error: 'Slow down a little.' });
  try { res.json({ success: true, ...(await ton.createIntent(u.id, req.body?.ton)) }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});
router.post('/ton/check', async (req, res) => {
  const u = needUser(req, res); if (!u) return;
  try { res.json({ success: true, ...(await ton.checkUser(u.id)) }); }
  catch (err) { res.status(502).json({ error: err.message }); }
});

// ── Admin (server-side ADMIN_TELEGRAM_IDS check on every route) ─────────────
router.get('/admin/overview', requireAdmin, async (req, res) => {
  try { res.json({ success: true, ...(await aviator.adminOverview()) }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/admin/settings', requireAdmin, async (req, res) => {
  try { res.json({ success: true, settings: await aviator.updateSettings(req.body || {}, req.adminTelegramId) }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

router.get('/admin/ton', requireAdmin, async (req, res) => {
  try { res.json({ success: true, ...(await ton.adminList()) }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});
router.post('/admin/ton', requireAdmin, async (req, res) => {
  try { res.json({ success: true, settings: await ton.updateSettings(req.body || {}, req.adminTelegramId) }); }
  catch (err) { res.status(400).json({ error: err.message }); }
});

module.exports = router;
