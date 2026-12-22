const db = require('../db');
const { lockSchedule } = require('../services/slotFinder.service');
const { handleOverflow } = require('../services/reallocation.service');

async function updateDoctorStatus(req, res) {
  const { slot_id, status, delay_minutes = 0 } = req.body || {};
  if (!slot_id || !['AVAILABLE', 'DELAYED', 'ABSENT'].includes(status) ||
      !Number.isSafeInteger(delay_minutes) || delay_minutes < 0) {
    return res.status(400).json({ error: 'Invalid slot_id, status or delay_minutes' });
  }

  const result = await db.transaction(async trx => {
    const schedule = await lockSchedule(trx, slot_id);
    const slot = schedule.find(s => String(s.id) === String(slot_id));
    if (!slot) return null;

    const reduction = status === 'DELAYED' ? Math.floor(delay_minutes / 15) : 0;
    const capacity = status === 'ABSENT' ? 0 : Math.max(slot.max_capacity - reduction, 0);
    await trx('slots').where({ id: slot.id }).update({
      doctor_status: status, effective_capacity: capacity
    });
    await handleOverflow(trx, slot, capacity, schedule);
    return { slot_id, status, effective_capacity: capacity };
  });

  if (!result) return res.status(404).json({ error: 'Slot not found' });
  res.json(result);
}

module.exports = { updateDoctorStatus };
