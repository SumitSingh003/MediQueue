async function handleOverflow(trx, slot, capacity, schedule) {
  const reserved = await trx("tokens")
    .where({ slot_id: slot.id })
    .whereIn("status", ["CALLED", "COMPLETED"])
    .count("* as n")
    .first();
  // Keep the highest priorities in place and offer remaining seats in priority order.
  const overflow = await trx("tokens")
    .where({ slot_id: slot.id, status: "ACTIVE" })
    .orderBy(["priority", "id"])
    .offset(Math.max(0, capacity - Number(reserved.n)));
  if (!overflow.length) return;

  const alternatives = schedule.filter(
    (s) => s.id !== slot.id && s.doctor_status === "AVAILABLE",
  );
  const counts = await trx("tokens")
    .whereIn(
      "slot_id",
      alternatives.map((s) => s.id),
    )
    .whereIn("status", ["ACTIVE", "CALLED", "COMPLETED"])
    .groupBy("slot_id")
    .select("slot_id")
    .count("* as used");
  const used = new Map(counts.map((row) => [row.slot_id, Number(row.used)]));

  for (const token of overflow) {
    let next;
    for (const s of alternatives) {
      if ((used.get(s.id) || 0) >= s.effective_capacity) continue;
      const duplicate = await trx("tokens")
        .where({ slot_id: s.id, patient_id: token.patient_id })
        .whereIn("status", ["ACTIVE", "CALLED", "WAITLISTED"])
        .first();
      if (!duplicate) {
        next = s;
        break;
      }
    }
    if (next) used.set(next.id, (used.get(next.id) || 0) + 1);
    await trx("tokens")
      .where({ id: token.id })
      .update(
        next
          ? { slot_id: next.id, doctor_id: next.doctor_id }
          : { status: "WAITLISTED" },
      );
  }
}

module.exports = { handleOverflow };
