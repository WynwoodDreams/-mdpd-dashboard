import test from 'node:test'
import assert from 'node:assert/strict'
import handler from '../api/traffic.js'
import { timestamp, normalize, usable, MINUTE, MAX_CACHE } from '../src/traffic.js'

const now = Date.parse('2026-12-14T18:01:00Z')
const report = {
  createTime: '2026-12-14T12:59:00.000',
  signal: 'HIT AND RUN',
  address: 'US 1',
  latitude: 25.7,
  longitude: -80.3,
}
test('Miami winter and summer time, UTC and nonexistent wall times', () => {
  assert.equal(timestamp(report.createTime, now), now - 2 * MINUTE)
  assert.equal(timestamp('2026-08-01T10:00:00', now), Date.parse('2026-08-01T14:00:00Z'))
  assert.equal(timestamp('2026-08-01T14:00:00Z', now), Date.parse('2026-08-01T14:00:00Z'))
  assert.ok(Number.isNaN(timestamp('2026-03-08T02:30:00', now)))
  assert.ok(Number.isNaN(timestamp('2026-02-30T02:30:00', now)))
})
test('current and historical field casing, deduplication and ordering', () => {
  const data = normalize(
    [
      report,
      report,
      { CreateTime: '2026-12-14T13:00:00', Address: 'SW 8', Signal: 'TRAFFIC ACCIDENT WITH INJURIES' },
    ],
    now,
  )
  assert.deepEqual(
    data.map((r) => r.type),
    ['injury', 'hitrun'],
  )
  assert.equal(data[0].Latitude, null)
  assert.equal(data[1].Longitude, -80.3)
  assert.deepEqual(normalize(data, now), data)
})
test('never show months-old, malformed or future-only feeds as current', () => {
  const stale = { ...report, createTime: '2026-03-11T19:57:47' }
  for (const input of [
    null,
    {},
    [{}],
    [stale],
    [{ ...report, createTime: '2026-12-14T09:00:00' }],
    [{ ...report, createTime: '2026-12-14T13:30:00' }],
  ])
    assert.throws(() => normalize(input, now))
  assert.equal(normalize([report, stale], now).length, 1)
  assert.deepEqual(normalize([], now), [])
})
test('invalid coordinates do not move the map away from Miami', () => {
  assert.equal(normalize([{ ...report, longitude: 0 }], now)[0].Longitude, null)
})
test('snapshot expires when either the check or newest report is too old', () => {
  const rows = normalize([report], now)
  assert.ok(usable(rows, now, now + MAX_CACHE - 1))
  assert.ok(!usable(rows, now, now + MAX_CACHE))
  assert.ok(!usable([{ time: now - 181 * MINUTE }], now, now))
  assert.ok(!usable([], NaN, now))
})
test('proxy contacts the current county URL on every GET, and never caches failures', async (t) => {
  const source = t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://traffic.mdpd.com/api/')
    assert.equal(init.cache, 'no-store')
    return Response.json([{ ...report, createTime: new Date().toISOString() }])
  })
  const res = {
    setHeader(k, v) {
      this[k] = v
    },
    status(code) {
      this.code = code
      return this
    },
    json(body) {
      this.body = body
    },
  }
  for (let i = 0; i < 2; i++) {
    await handler({ method: 'GET' }, res)
    assert.equal(res.code, 200)
    assert.equal(res.body[0].Signal, report.signal)
    assert.ok(Date.parse(res['X-Checked-At']))
    assert.match(res['Cache-Control'], /no-store/)
  }
  assert.equal(source.mock.callCount(), 2)
  source.mock.mockImplementation(async () => new Response('', { status: 404 }))
  await handler({ method: 'GET' }, res)
  assert.equal(res.code, 502)
  assert.match(res['Cache-Control'], /no-store/)
  await handler({ method: 'POST' }, res)
  assert.equal(res.code, 405)
})
