const express = require('express');
const router = express.Router();
const controller = require('../controllers/token.controller');

router.post('/tokens', controller.createToken);

module.exports = router;
