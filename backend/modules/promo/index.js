const supabase = require('../../supabase');

async function getPromo() {
  const { data, error } = await supabase.from('app_promo').select('*').eq('id', 1).single();
  if (error) throw error;
  return data;
}

async function updatePromo(f = {}) {
  const patch = {};
  if (typeof f.enabled === 'boolean') patch.enabled = f.enabled;
  for (const [k, max] of [['title', 80], ['body', 300], ['button_text', 40], ['button_url', 500], ['image_url', 500]]) {
    if (typeof f[k] === 'string') patch[k] = f[k].trim().slice(0, max);
  }
  for (const k of ['button_url', 'image_url']) {
    if (patch[k] && !patch[k].startsWith('https://')) throw new Error('Links must start with https://');
  }
  if (f.countdown_seconds !== undefined) {
    patch.countdown_seconds = Math.min(Math.max(parseInt(f.countdown_seconds, 10) || 0, 0), 30);
  }
  const { data, error } = await supabase.from('app_promo').update(patch).eq('id', 1).select().single();
  if (error) throw error;
  return data;
}

module.exports = { getPromo, updatePromo };
