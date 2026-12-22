
export const SHOW_SEEDED_ACTIVITY = true;

export const SEEDED_PLAYERS = [
  'anya_xo',
  'Mila_real',
  'sofia.tm',
  'Nastya_v',
  'kris_daily',
  'Dasha99',
  'lera.xo',
  'Vika_active',
  'polina_tm',
  'Kate_real',
  'Nika_wave',
  'Alina_rose',
  'Masha_live',
  'Tanya_07',
  'Liza_star',
  'Vera_play',
  'Kira_sky',
  'Nadia_x',
  'Eva_moon',
  'Sasha_win',
  'Mila_sun',
  'Dina_flow',
  'Arina_q',
  'Yana_daily',
  'Rita_bloom',
  'Olya_vibe',
  'Luna_fox',
  'Ira_spark',
  'Ksenia_m',
  'Sonya_ray',
  'Vika_m',
  'Nina_joy',
  'Mira_play',
  'Alisa_k',
  'Toma_live'
];

function hash(value) {
  let h = 2166136261;

  for (const ch of String(value)) {
    h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  }

  return h >>> 0;
}

export function getSeededRoundBets(roundId, roundStartMs = 0) {
  const seed = hash(`${roundId}:${roundStartMs}`);

  // Random-looking round population: 5 to 10 players.
  const count = 5 + (seed % 6);

  const shuffled = [...SEEDED_PLAYERS].sort(
    (a, b) =>
      hash(`${roundId}:${a}`) -
      hash(`${roundId}:${b}`)
  );

  return shuffled
    .slice(0, count)
    .map((name, index) => {
      const n = hash(`${roundId}:${name}:${index}`);

      const amount = [
        20, 30, 50, 75, 100,
        150, 200, 300, 500
      ][n % 9];

      const target =
        1.15 + ((n >>> 5) % 420) / 100;

      const joinDelay =
        250 + ((n >>> 13) % 5200);

      const cashDelay =
        7000 + ((n >>> 19) % 15000);

      return {
        name,
        amount,
        target,
        joinDelay,
        cashDelay,
        key: `${roundId}-${index}`
      };
    })
    .sort((a, b) => a.joinDelay - b.joinDelay);
}
