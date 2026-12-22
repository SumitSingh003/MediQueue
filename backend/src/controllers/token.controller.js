const tokenService = require('../services/token.service');

async function createToken(req, res) {
  try {
    const result = await tokenService.createToken(req.body);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
}

module.exports = { createToken };
