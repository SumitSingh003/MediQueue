const express = require('express');
const router = express.Router();
const controller = require('../controllers/slot.controller');

router.get('/slots/:slotId/status', controller.getSlotStatus);

module.exports = router;
