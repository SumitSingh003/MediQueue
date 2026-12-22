const db = require("./backend/src/db");
const bcrypt = require("bcryptjs");
const fs = require("node:fs");
async function setup() {
  if (
    !process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PASSWORD.length < 12 ||
    Buffer.byteLength(process.env.ADMIN_PASSWORD) > 72
  )
    throw Error("Set ADMIN_PASSWORD with 12+ characters");
  await db.transaction(async (t) => {
    await t.raw("select pg_advisory_xact_lock(739104)");
    if (await t.schema.hasTable("accounts")) return;
    for (const file of ["schema", "portal"])
      await t.raw(fs.readFileSync("backend/sql/" + file + ".sql", "utf8"));
    const hash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
    await t("accounts").insert({
      id: "admin",
      name: "Clinic admin",
      role: "admin",
      email:
        process.env.ADMIN_EMAIL?.trim().toLowerCase() || "admin@example.test",
      hash,
    });
    if (process.env.DEMO !== "true") return;
    for (const [i, [name, specialization]] of [
      ["Anika Rao", "Cardiology"],
      ["Vihaan Shah", "Cardiology"],
      ["Meera Sen", "Neurology"],
      ["Kabir Kapoor", "Orthopedics"],
    ].entries()) {
      const id = "D" + (i + 1);
      await t("doctors").insert({ id, name, specialization });
      await t("accounts").insert({
        id,
        name,
        doctor_id: id,
        role: "doctor",
        email: id.toLowerCase() + "@example.test",
        hash,
      });
      for (let j = 0; j < 3; j++)
        await t("slots").insert({
          id: id + "-" + j,
          doctor_id: id,
          start_time: new Date(Date.now() + (j * 60 + 30) * 60000),
          max_capacity: 8,
          effective_capacity: 8,
        });
    }
    const people = [
      "Ira Patel",
      "Dev Singh",
      "Sam Roy",
      "Sara Ali",
      "Leah Das",
      "Noah Paul",
      "Asha Shah",
      "Ravi Kumar",
      "Nina Rao",
      "Jay Bose",
    ];
    for (const [i, name] of people.entries()) {
      const id = "P" + i,
        doctor_id = "D" + ((i % 4) + 1);
      await t("accounts").insert({
        id,
        name,
        role: "patient",
        email: id.toLowerCase() + "@example.test",
        hash,
      });
      await t("tokens").insert({
        id: crypto.randomUUID(),
        doctor_id,
        slot_id: doctor_id + "-0",
        patient_id: id,
        status: "ACTIVE",
        source: "ONLINE",
        priority: 4,
      });
    }
  });
}
setup().finally(() => db.destroy());
