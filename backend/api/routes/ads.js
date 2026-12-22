const router = require('express').Router();
const { getAdSettings } = require('../../modules/adSettings');

router.get('/settings', async (req, res) => {
  try {
    const settings = await getAdSettings();
    res.json({ success: true, settings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/promo', async (req, res) => {
  try { res.json({ success: true, promo: await require('../../modules/promo').getPromo() }); }
  catch (err) { res.status(500).json({ error: 'Could not load the promo.' }); }
});

module.exports = router;
