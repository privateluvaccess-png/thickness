// Provably-fair crash point generation. Pure functions — no I/O — so they can be
// unit-tested and re-run by anyone (the /verify endpoint and the in-app verifier
// use exactly this formula).
const crypto = require('crypto');

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

function newServerSeed() {
  return crypto.randomBytes(32).toString('hex');
}

// crash = floor(100 * (1 - edge) / (1 - r)) / 100,  r uniform in [0, 1) from HMAC-SHA256.
// P(crash >= x) = (1 - edge) / x for every x >= 1, so any cash-out target returns
// exactly (1 - edge) in expectation: the house edge is the same for every player.
function crashPoint(serverSeed, clientSeed, nonce, edgePct, maxCrash = 10000) {
  const hmac = crypto.createHmac('sha256', serverSeed).update(`${clientSeed}:${nonce}`).digest('hex');
  const h = parseInt(hmac.slice(0, 13), 16);          // 52 bits
  const r = h / 2 ** 52;                               // [0, 1)
  const edge = Math.min(Math.max(Number(edgePct) / 100, 0), 0.5);
  const raw = (1 - edge) / (1 - r);
  const crash = Math.floor(raw * 100) / 100;
  return Math.min(Math.max(crash, 1), maxCrash);
}

// Multiplier after `seconds` of flight.
const multiplierAt = (growthRate, seconds) => Math.exp(growthRate * Math.max(0, seconds));
const floor2 = (n) => Math.floor(n * 100) / 100;
// Seconds of flight until the multiplier reaches `crash`.
const flightSeconds = (growthRate, crash) => Math.log(crash) / growthRate;

module.exports = { sha256, newServerSeed, crashPoint, multiplierAt, floor2, flightSeconds };
