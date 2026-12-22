// Lock every potential destination in the same order for concurrent updates.
// Read token counts in a separate statement after any lock waits.
async function lockSchedule(trx, slotId) {
  const origin = await trx('slots as s')
    .join('doctors as d', 's.doctor_id', 'd.id')
    .where('s.id', slotId)
    .first('d.specialization', 's.start_time');
  if (!origin) return [];

  return trx('slots as s')
    .join('doctors as d', 's.doctor_id', 'd.id')
    .where('d.specialization', origin.specialization)
    .where('s.start_time', '>=', origin.start_time)
    .select('s.*')
    .orderBy(['s.start_time', 's.id'])
    .forUpdate('s');
}

module.exports = { lockSchedule };
