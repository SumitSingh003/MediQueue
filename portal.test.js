const test = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
test("live patient, admin and doctor workflow", async (t) => {
  const root = require("knex")({
    client: "pg",
    connection: process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  });
  const schema = "test_" + randomUUID().replaceAll("-", "");
  await root.raw("create schema ??", [schema]);
  t.after(async () => {
    await root.raw("drop schema ?? cascade", [schema]);
    await root.destroy();
  });
  const url = new URL(
    process.env.TEST_DATABASE_URL || process.env.DATABASE_URL,
  );
  url.searchParams.set("options", "-c search_path=" + schema);
  const password = randomUUID();
  Object.assign(process.env, {
    DATABASE_URL: url.href,
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: password,
    JWT_SECRET: randomUUID(),
    DEMO: "true",
  });
  execFileSync(process.execPath, ["setup.js"]);
  const { server, io } = require("./server");
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = "http://127.0.0.1:" + server.address().port;
  t.after(async () => {
    io.close();
    await require("./backend/src/db").destroy();
  });
  async function send(token, body, status = 200) {
    const res = await fetch(
      base + (token === null ? "/auth" : body ? "/api/action" : "/api/state"),
      {
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        method: body ? "POST" : "GET",
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result));
    return result;
  }
  const login = async (name, register = false) =>
    (
      await send(null, {
        name,
        email: name + "@example.test",
        password,
        register,
        role: "admin",
      })
    ).token;
  const patient = await login("test", true),
    admin = await login("admin"),
    doctor = await login("d1");
  await send("invalid", null, 401);
  const state = await send(patient);
  assert.equal(state.user.role, "patient");
  assert.equal(state.tokens.length, 0);
  const slot_id = "D1-1";
  const status = {
    action: "status",
    slot_id,
    capacity: 1,
    status: "AVAILABLE",
    delay: 0,
  };
  await send(patient, status, 403);
  await send(doctor, { ...status, slot_id: "D2-1" }, 403);
  await send(admin, status);
  const socket = require("socket.io-client").io(base, {
    auth: { token: patient },
  });
  t.after(() => socket.close());
  await require("events").once(socket, "connect", {
    signal: AbortSignal.timeout(4000),
  });
  const update = require("events").once(socket, "refresh", {
    signal: AbortSignal.timeout(4000),
  });
  const booking = await send(patient, {
    action: "book",
    slot_id,
    source: "EMERGENCY",
  });
  await update;
  await send(patient, { action: "book", slot_id }, 409);
  assert.equal((await send(patient)).tokens[0].source, "ONLINE");
  const emergency = await send(admin, {
    action: "book",
    slot_id,
    patient: "Guest",
    source: "EMERGENCY",
  });
  assert.equal((await send(patient)).tokens[0].status, "WAITLISTED");
  await send(admin, { action: "cancel", slot_id, id: emergency.tokenId });
  assert.equal((await send(patient)).tokens[0].status, "ACTIVE");
  await send(doctor, { action: "call", slot_id });
  assert.equal((await send(patient)).tokens[0].status, "CALLED");
  await send(doctor, { action: "complete", slot_id, id: booking.tokenId });
  assert.equal((await send(patient)).tokens[0].status, "COMPLETED");
  await send(admin, {
    action: "doctor",
    name: "Dr Test",
    email: "new@example.test",
    password,
    specialization: "Radiology",
  });
  const doc = (await send(admin)).doctors.find((d) => d.name === "Dr Test");
  await send(admin, {
    action: "schedule",
    doctor_id: doc.id,
    start: new Date(Date.now() + 7200000),
    capacity: 5,
  });
  const session = (await send(patient)).slots.find(
    (s) => s.doctor_id === doc.id,
  );
  const second = await send(patient, { action: "book", slot_id: session.id });
  await send(patient, {
    action: "cancel",
    slot_id: session.id,
    id: second.tokenId,
  });
  assert.equal(
    (await send(patient)).tokens.find((t) => t.id === second.tokenId).status,
    "CANCELLED",
  );
});
