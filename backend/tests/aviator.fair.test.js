const test = require('node:test');
const assert = require('node:assert');
const { sha256, newServerSeed, crashPoint, multiplierAt, floor2, flightSeconds } = require('../modules/aviator/fair');

test('crash point is deterministic and verifiable from the revealed seed', () => {
  const seed = newServerSeed();
  const a = crashPoint(seed, 'thickness-aviator', 42, 5);
  const b = crashPoint(seed, 'thickness-aviator', 42, 5);
  assert.strictEqual(a, b);
  assert.strictEqual(sha256(seed).length, 64);
  assert.notStrictEqual(crashPoint(seed, 'thickness-aviator', 43, 5), undefined);
});

test('crash point is always >= 1.00 and <= cap', () => {
  for (let i = 0; i < 20000; i++) {
    const c = crashPoint(newServerSeed(), 'x', i, 12, 10000);
    assert.ok(c >= 1 && c <= 10000);
  }
});

// For any cash-out target t, expected return = (1 - edge). Simulate several edges/targets.
for (const edge of [2, 5, 8, 12]) {
  test(`simulated RTP ≈ ${100 - edge}% at ${edge}% house edge (all targets)`, () => {
    const N = 200000;
    const crashes = Array.from({ length: N }, (_, i) => crashPoint(newServerSeed(), 'rtp', i, edge, 1e9));
    for (const target of [1.5, 2, 5]) {
      const wins = crashes.filter(c => c >= target).length;
      const rtp = (wins / N) * target;
      const expected = 1 - edge / 100;
      // Wide tolerance for high targets (variance), tight enough to catch a wrong formula.
      assert.ok(Math.abs(rtp - expected) < 0.04, `edge ${edge} target ${target}: rtp ${rtp.toFixed(4)} vs ${expected}`);
    }
  });
}

test('higher house edge produces more instant crashes', () => {
  const rate = (edge) => Array.from({ length: 50000 }, (_, i) => crashPoint(newServerSeed(), 'i', i, edge)).filter(c => c === 1).length / 50000;
  assert.ok(rate(12) > rate(2));
});

test('flight time and multiplier curve are consistent', () => {
  const g = 0.06, crash = 7.35;
  const t = flightSeconds(g, crash);
  assert.ok(Math.abs(multiplierAt(g, t) - crash) < 1e-9);
  assert.ok(floor2(multiplierAt(g, t - 0.01)) <= crash);
});
