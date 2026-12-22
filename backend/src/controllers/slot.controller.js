const db = require('../db');

async function getSlotStatus(req, res) {
  const { slotId } = req.params;

  const slot = await db('slots').where({ id: slotId }).first();
  if (!slot) return res.status(404).json({ error: 'Slot not found' });

  const active = await db('tokens')
    .where({ slot_id: slotId, status: 'ACTIVE' })
    .count('* as count');

  const waitlist = await db('tokens')
    .where({ slot_id: slotId, status: 'WAITLISTED' })
    .count('* as count');

  res.json({
    slot_id: slotId,
    doctor_id: slot.doctor_id,
    capacity: slot.max_capacity,
    effective_capacity: slot.effective_capacity,
    doctor_status: slot.doctor_status,
    active: active[0].count,
    waitlist: waitlist[0].count
  });
}

module.exports = { getSlotStatus };
