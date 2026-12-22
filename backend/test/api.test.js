const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

test('Postman API scenarios', { skip: !process.env.TEST_DATABASE_URL }, async t => {
  const schema = 'opd_' + randomUUID().replaceAll('-', '');
  const pool = require('knex')({ client: 'pg', connection: process.env.TEST_DATABASE_URL, searchPath: [schema] });
  await pool.raw('create schema ??', [schema]);
  const url = new URL(process.env.TEST_DATABASE_URL);
  url.searchParams.set('options', '-c search_path=' + schema);
  process.env.DATABASE_URL = url.href;
  const db = require('../src/db');
  const server = require('../src/app').listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();

    await pool.raw('drop schema ?? cascade', [schema]);
    await pool.destroy();
    await db.destroy();
  });
  for (const file of ['schema', 'seed']) await pool.raw(fs.readFileSync('sql/' + file + '.sql', 'utf8'));

  async function request(path, body, expected = 200) {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, body && {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
    });
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    return result;
  }
  const book = (patient_id, source = 'ONLINE', slot_id = 'D1-09') =>
    request('/tokens', { patient_id, slot_id, source });
  const change = (slot_id, status, delay_minutes = 0, expected) =>
    request('/doctor/status', { slot_id, status, delay_minutes }, expected);

  await change('D1-09', 'DELAYED', -15, 400);
  await change('bad', 'ABSENT', 0, 404);
  await change('D1-09', 'DELAYED', 150);
  assert.equal((await book('zero')).status, 'WAITLISTED');
  await change('D1-09', 'DELAYED', 135);
  const pair = await Promise.all([book('a'), book('b')]);
  assert.deepEqual(pair.map(r => r.status).sort(), ['ACTIVE', 'WAITLISTED']);
  const urgent = await book('urgent', 'EMERGENCY');
  assert.equal(urgent.status, 'ACTIVE (PREEMPTED)');
  assert.equal(Number((await request('/slots/D1-09/status')).active), 1);
  await change('D1-09', 'ABSENT');
  assert.equal((await pool('tokens').where({ id: urgent.tokenId }).first()).slot_id, 'D2-09');

  await pool('slots').where({ id: 'D2-10' }).update({ effective_capacity: 1, max_capacity: 1 });
  await book('next', 'ONLINE', 'D1-10');
  await Promise.all([change('D2-09', 'ABSENT'), change('D1-10', 'ABSENT')]);
  const active = await pool('tokens').where({ status: 'ACTIVE' });
  assert.equal(active.length, 1);
  assert.equal(active[0].slot_id, 'D2-10');
  assert.equal((await pool('tokens')).length, 5);
});

test('reject invalid booking sources before querying PostgreSQL', async () => {
  const { createToken } = require('../src/services/token.service');
  await assert.rejects(createToken({ patient_id: 'P', slot_id: 'S', source: 'constructor' }), /valid source/);
});
