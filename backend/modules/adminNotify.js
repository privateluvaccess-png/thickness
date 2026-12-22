// Sends a private Telegram message to every ID in ADMIN_TELEGRAM_IDS.
// Never throws: a failed alert must not affect a payment.
async function notifyAdmins(bot, text) {
  const ids = (process.env.ADMIN_TELEGRAM_IDS || '').split(',').map(s => s.trim()).filter(Boolean);
  for (const id of ids) {
    try { await bot.telegram.sendMessage(id, text); }
    catch (err) { console.error('[adminNotify]', err.message); }
  }
}

module.exports = { notifyAdmins };
