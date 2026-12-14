export const MINUTE = 60_000
export const MAX_GAP = 3 * 60 * MINUTE
export const MAX_AGE = 12 * 60 * MINUTE
export const MAX_CACHE = 5 * MINUTE
export const zone = 'America/New_York'
const local = new Intl.DateTimeFormat('sv-SE', {
  timeZone: zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

// The county publishes Miami wall time without a zone. Round-trip both
// offsets so nonexistent spring hours and invalid calendar dates are rejected.
export function timestamp(value, now = Date.now()) {
  if (typeof value !== 'string') return NaN
  const match = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?(Z|[+-]\d\d:\d\d)?$/.exec(value)
  if (!match) return NaN
  if (match[2]) return Date.parse(value)
  for (const offset of ['-05:00', '-04:00']) {
    const t = Date.parse(value + offset)
    if (Number.isFinite(t) && t <= now + 2 * MINUTE && local.format(t).replace(' ', 'T') === match[1])
      return t
  }
  return NaN
}

export function category(signal) {
  if (/injur/i.test(signal)) return 'injury'
  if (/hit.*run/i.test(signal)) return 'hitrun'
  if (/accident|collision|crash/i.test(signal)) return 'accident'
  return 'other'
}

function clean(s) {
  return typeof s === 'string' ? s.trim().slice(0, 400) : ''
}
export function normalize(rows, now = Date.now()) {
  if (!Array.isArray(rows)) throw Error('Unexpected feed format')
  const reports = new Map()
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const CreateTime = row.createTime ?? row.CreateTime
    const time = timestamp(CreateTime, now)
    const Signal = clean(row.signal ?? row.Signal)
    const Address = clean(row.address ?? row.Address)
    if (!Number.isFinite(time) || time > now + 2 * MINUTE || time < now - MAX_AGE || !Signal || !Address)
      continue
    const lat = Number(row.latitude ?? row.Latitude)
    const lon = Number(row.longitude ?? row.Longitude)
    const located = lat >= 25.1 && lat <= 26.02 && lon >= -81.2 && lon <= -79.98
    const key = CreateTime + '|' + Address
    reports.set(key, {
      CreateTime,
      Signal,
      Address,
      Location: clean(row.location ?? row.Location),
      Grid: clean(String(row.grid ?? row.Grid ?? '')),
      Latitude: located ? lat : null,
      Longitude: located ? lon : null,
      time,
      key,
      type: category(Signal),
    })
  }
  const data = [...reports.values()].sort((a, b) => b.time - a.time)
  if (rows.length && (!data.length || data[0].time < now - MAX_GAP))
    throw Error('No recent valid reports')
  return data
}

export function usable(data, checked, now) {
  return checked > 0 && now - checked < MAX_CACHE && (!data.length || now - data[0].time <= MAX_GAP)
}
