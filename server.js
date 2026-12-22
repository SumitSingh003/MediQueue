const express = require("express"),
  jwt = require("jsonwebtoken"),
  bcrypt = require("bcryptjs");
const db = require("./backend/src/db");
const { createToken } = require("./backend/src/services/token.service");
const { lockSchedule } = require("./backend/src/services/slotFinder.service");
const {
  handleOverflow,
} = require("./backend/src/services/reallocation.service");
const { randomUUID } = require("node:crypto");
const app = express(),
  server = require("http").createServer(app),
  io = new (require("socket.io").Server)(server);
const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32)
  throw Error("Set JWT_SECRET to a random secret of at least 32 characters");
if (process.env.RENDER) app.set("trust proxy", 1);
app.use(express.json({ limit: "10kb" }));
const fail = (message, status = 400) => {
  throw Object.assign(Error(message), { publicStatus: status });
};
const str = (v) => (typeof v === "string" ? v.trim().slice(0, 100) : "");
const fields = ["id", "name", "email", "role", "doctor_id"];
async function account(t, b, role, doctor_id = null) {
  const name = str(b.name),
    email = str(b.email).toLowerCase();
  if (
    !name ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    typeof b.password !== "string" ||
    b.password.length < 10 ||
    Buffer.byteLength(b.password) > 72
  )
    fail("Provide a name, valid email and password of 10–72 bytes.");
  const [user] = await t("accounts")
    .insert({
      id: randomUUID(),
      name,
      email,
      role,
      doctor_id,
      hash: await bcrypt.hash(b.password, 12),
    })
    .returning(fields);
  return user;
}
app.get("/health", async (req, res) => {
  await db("accounts").first("id");
  res.json({ ok: true });
});
app.post(
  "/auth",
  require("express-rate-limit").rateLimit({ windowMs: 60000, limit: 25 }),
  async (req, res) => {
    const b = req.body || {};
    let user;
    if (b.register) user = await account(db, b, "patient");
    else {
      user = await db("accounts")
        .where({ email: str(b.email).toLowerCase() })
        .first();
      if (
        !user ||
        typeof b.password !== "string" ||
        !(await bcrypt.compare(b.password, user.hash))
      )
        fail("Check email and password.", 401);
    }
    res.json({
      token: jwt.sign({ sub: user.id }, secret, { expiresIn: "8h" }),
    });
  },
);
app.use("/api", async (req, res, next) => {
  res.set("Cache-Control", "no-store");
  let id;
  try {
    id = jwt.verify(req.headers.authorization?.split(" ")[1], secret).sub;
  } catch {
    fail("Please sign in again.", 401);
  }
  req.user = await db("accounts").select(fields).where({ id }).first();
  if (!req.user) fail("Please sign in again.", 401);
  next();
});
app.get("/api/state", async (req, res) => {
  const user = req.user;
  const result = await db.transaction(async (t) => {
    await t.raw("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
    const doctors = await t("doctors").orderBy("name");
    const slots = await t("slots").orderBy("start_time");
    const all = await t("tokens as t")
      .leftJoin("accounts as a", "a.id", "t.patient_id")
      .select("t.*", "a.name")
      .orderBy(["priority", "number"]);
    const tokens = [];
    for (const slot of slots) {
      const list = all.filter((v) => v.slot_id === slot.id);
      slot.used = list.filter((v) =>
        ["ACTIVE", "CALLED", "COMPLETED"].includes(v.status),
      ).length;
      let position = list.some((v) => v.status === "CALLED") ? 1 : 0;
      for (const v of list) {
        if (v.status === "ACTIVE") v.position = ++position;
        if (
          user.role === "admin" ||
          (user.role === "doctor"
            ? v.doctor_id === user.doctor_id
            : v.patient_id === user.id)
        )
          tokens.push(v);
      }
    }
    return { user, doctors, slots, tokens };
  });
  res.json(result);
});
async function promote(t, slot) {
  const { n } = await t("tokens")
    .where({ slot_id: slot.id })
    .whereIn("status", ["ACTIVE", "COMPLETED", "CALLED"])
    .count("* as n")
    .first();
  const ids = await t("tokens")
    .where({ slot_id: slot.id, status: "WAITLISTED" })
    .orderBy(["priority", "number"])
    .limit(Math.max(0, slot.effective_capacity - Number(n)))
    .pluck("id");
  if (ids.length)
    await t("tokens").whereIn("id", ids).update({ status: "ACTIVE" });
}
app.post("/api/action", async (req, res) => {
  const b = req.body || {},
    u = req.user,
    admin = u.role === "admin",
    id = str(b.slot_id);
  const result = await db.transaction(async (t) => {
    // Serialize schedule mutations, including cancellation and waitlist promotion.
    await t.raw("select pg_advisory_xact_lock(739104)");
    if (admin && b.action === "doctor") {
      const doctor_id = randomUUID();
      if (!str(b.specialization)) fail("Enter department.");
      await t("doctors").insert({
        id: doctor_id,
        name: str(b.name),
        specialization: str(b.specialization),
      });
      await account(t, b, "doctor", doctor_id);
      return;
    }
    if (admin && b.action === "schedule") {
      const start = new Date(b.start);
      if (
        !(start.getTime() > Date.now()) ||
        !Number.isInteger(b.capacity) ||
        b.capacity < 1 ||
        b.capacity > 200
      )
        fail("Select a future time and capacity of 1–200.");
      await t("slots").insert({
        id: randomUUID(),
        doctor_id: str(b.doctor_id),
        start_time: start,
        max_capacity: b.capacity,
        effective_capacity: b.capacity,
      });
      return;
    }
    const slot = await t("slots").where({ id }).first();
    if (!slot) fail("Select a session.");
    const own = admin || slot.doctor_id === u.doctor_id;
    const queue = () => t("tokens").where({ slot_id: id });
    if (b.action === "book" && (admin || u.role === "patient")) {
      if (
        slot.doctor_status === "ABSENT" ||
        +slot.start_time + 3600000 < Date.now()
      )
        fail("Session closed.");
      const patient_id = admin ? str(b.patient) : u.id;
      if (
        admin &&
        (!patient_id ||
          !["WALK_IN", "EMERGENCY", "PAID", "FOLLOW_UP"].includes(b.source))
      )
        fail("Enter a walk-in name and source.");
      return createToken(
        {
          slot_id: id,
          patient_id: admin ? "guest:" + patient_id : patient_id,
          source: admin ? b.source : "ONLINE",
        },
        t,
      );
    }
    if (b.action === "cancel") {
      const q = queue()
        .where({ id: str(b.id) })
        .whereIn("status", ["ACTIVE", "WAITLISTED"]);
      if (!admin) q.where({ patient_id: u.id });
      if (!(await q.update({ status: "CANCELLED" })))
        fail("Booking unavailable.", 403);
      await promote(t, slot);
      return;
    }
    if (!own) fail("Access denied.", 403);
    if (b.action === "status") {
      if (
        !["ABSENT", "AVAILABLE", "DELAYED"].includes(b.status) ||
        !Number.isInteger(b.delay) ||
        b.delay < 0
      )
        fail("Invalid status or delay.");
      const cap =
        admin && b.capacity !== undefined ? b.capacity : slot.max_capacity;
      if (!Number.isInteger(cap) || cap < 1 || cap > 200)
        fail("Capacity must be 1–200.");
      const effective =
        b.status === "ABSENT"
          ? 0
          : Math.max(
              0,
              cap - (b.status === "DELAYED" ? Math.floor(b.delay / 15) : 0),
            );
      const schedule = await lockSchedule(t, id);
      await t("slots")
        .where({ id })
        .update({
          max_capacity: cap,
          effective_capacity: effective,
          doctor_status: b.status,
        });
      await handleOverflow(t, slot, effective, schedule);
      await promote(t, { ...slot, effective_capacity: effective });
      return;
    }
    if (b.action === "call") {
      const next = await queue()
        .where({ status: "ACTIVE" })
        .orderBy(["priority", "number"])
        .first();
      if (!next) fail("Nobody waiting.");
      await queue().where({ id: next.id }).update({ status: "CALLED" });
      return;
    }
    if (
      b.action === "complete" &&
      (await queue()
        .where({ status: "CALLED", id: str(b.id) })
        .update({ status: "COMPLETED" }))
    )
      return;
    fail("Action unavailable.");
  });
  io.emit("refresh");
  res.json(result || { ok: true });
});
io.use((socket, next) => {
  try {
    jwt.verify(socket.handshake.auth.token, secret);
    next();
  } catch {
    next(Error("Unauthorized"));
  }
});
app.use(express.static("dist"));
app.use((err, req, res, next) => {
  if (err.code === "23505")
    return res
      .status(409)
      .json({ error: "Duplicate entry or consultation already in progress." });
  res
    .status(err.publicStatus || 500)
    .json({
      error: err.publicStatus ? err.message : "Request failed. Please retry.",
    });
});
if (require.main === module) server.listen(Number(process.env.PORT || 3000));
module.exports = { server, io };
