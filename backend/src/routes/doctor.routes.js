const express = require('express');
const router = express.Router();
const controller = require('../controllers/doctor.controller');

router.post('/doctor/status', controller.updateDoctorStatus);

module.exports = router;
