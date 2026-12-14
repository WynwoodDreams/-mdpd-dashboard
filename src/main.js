import '@fontsource/barlow-condensed/latin-800-italic.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/ibm-plex-mono/latin-500.css'
import './main.css'
import { inject } from '@vercel/analytics'
import { icon, types, esc } from './icons.js'
import { initMap } from './map.js'
import { zone, MINUTE, MAX_AGE, MAX_CACHE, normalize, usable } from './traffic.js'

const $ = (id) => document.getElementById(id)
const mobile = matchMedia('(max-width: 760px)')
const value = (id, text) => {
  if ($(id).textContent !== text) $(id).textContent = text
}
document.querySelectorAll('[data-i]').forEach((i) => (i.outerHTML = icon(i.dataset.i)))
const format = (opts) => new Intl.DateTimeFormat('en-US', { timeZone: zone, ...opts }).format
const clock = format({ hour: 'numeric', minute: '2-digit', second: '2-digit' })
const time = format({ hour: 'numeric', minute: '2-digit' })
const date = format({ month: 'short', day: 'numeric', year: 'numeric' })
function age(t) {
  const minutes = Math.max(0, Math.floor((Date.now() - t) / MINUTE))
  if (!minutes) return 'Just now'
  if (minutes < 60) return minutes + 'm ago'
  return Math.floor(minutes / 60) + 'h ' + (minutes % 60) + 'm ago'
}
let toastTimer
function toast(message) {
  value('toast', message)
  $('toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4000)
}
let data = [],
  matches = [],
  list = [],
  filter = 'all',
  selected,
  locationPoint
let checked = 0,
  failed = false,
  busy = false,
  due = 0,
  excluded = 0,
  timer,
  linked = false
for (const id of ['roads', 'places', 'weather']) {
  try {
    const saved = localStorage.getItem('mia.layer.' + id)
    if (saved !== null) $(id).checked = saved === 'true'
  } catch {}
  $(id).addEventListener('change', () => {
    try {
      localStorage.setItem('mia.layer.' + id, String($(id).checked))
    } catch {}
  })
}
const map = initMap({
  select,
  close,
  toast,
  onMove: () => {
    if ($('viewport').checked) feed()
  },
})
function tab(feed) {
  document.body.classList.toggle('showFeed', feed)
  $('feedTab').setAttribute('aria-pressed', String(feed))
  $('mapTab').setAttribute('aria-pressed', String(!feed))
}
$('feedTab').onclick = () => tab(true)
$('mapTab').onclick = () => tab(false)
function panel(open) {
  $('options').hidden = !open
  $('layers').setAttribute('aria-expanded', String(open))
}
$('layers').onclick = () => panel($('options').hidden)
document.addEventListener('click', (e) => {
  if (!e.target.closest('#layers,#options')) panel(false)
})
$('expand').onclick = () => {
  const expanded = document.body.classList.toggle('expanded')
  $('expand').innerHTML = icon(expanded ? 'Minimize' : 'Maximize')
  $('expand').title = expanded ? 'Restore feed' : 'Expand map'
  $('expand').setAttribute('aria-label', $('expand').title)
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || $('trend').open) return
  if (!$('options').hidden) panel(false)
  else if (selected) close()
  else if (document.body.classList.contains('expanded')) $('expand').click()
})
function distance(r) {
  if (!r.Latitude || !locationPoint) return Infinity
  const rad = Math.PI / 180,
    [lon, lat] = locationPoint
  const a =
    Math.sin(((r.Latitude - lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(r.Latitude * rad) * Math.sin(((r.Longitude - lon) * rad) / 2) ** 2
  return 7918 * Math.asin(Math.sqrt(a))
}
function locate(recenter) {
  const error = () => {
    $('near').disabled = false
    if (!locationPoint) $('sort').value = 'new'
    toast('Location unavailable. Allow location access to use nearby reports.')
  }
  if (!navigator.geolocation) return error()
  $('near').disabled = true
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      $('near').disabled = false
      locationPoint = [coords.longitude, coords.latitude]
      map.locate(locationPoint, recenter)
      feed()
    },
    error,
    { timeout: 9000, maximumAge: 60000 },
  )
}
$('near').onclick = () => locate(true)
$('sort').onchange = () => {
  if ($('sort').value === 'near' && !locationPoint) locate(false)
  feed()
}
function close() {
  selected = null
  $('detail').hidden = true
  $('detail').replaceChildren()
  document.querySelector('.report.active')?.classList.remove('active')
  map.focus(null)
}
function select(row) {
  tab(false)
  panel(false)
  close()
  selected = row.key
  map.focus(row)
  detail(row)
  const card = $('reports').children[list.indexOf(row)]
  if (card) {
    card.classList.add('active')
    if (!mobile.matches) card.scrollIntoView({ block: 'nearest' })
  }
}
function detail(r) {
  const pos = r.Latitude + ',' + r.Longitude
  const maps = 'https://www.google.com/maps/'
  $('detail').hidden = false
  $('detail').className = r.type
  $('detail').innerHTML =
    '<button class="dismiss" aria-label="Close details">' +
    icon('X') +
    '</button><b>' +
    icon(types[r.type][1]) +
    esc(r.Signal) +
    '</b><h3>' +
    esc(r.Address) +
    '</h3>' +
    (r.Location ? '<p>' + esc(r.Location) + '</p>' : '') +
    '<small>' +
    date(r.time) +
    ' · ' +
    time(r.time) +
    ' ET' +
    (r.Grid ? ' · Grid ' + esc(r.Grid) : '') +
    '</small><div>' +
    (r.Latitude
      ? '<a target="_blank" rel="noopener" href="' +
        maps +
        'search/?api=1&query=' +
        pos +
        '">' +
        icon('Navigation') +
        'Maps</a><a target="_blank" rel="noopener" href="' +
        maps +
        '@?api=1&map_action=pano&viewpoint=' +
        pos +
        '">Street View</a>'
      : 'No map point') +
    '<button id="copy">' +
    icon('Share2') +
    'Copy link</button></div>'
  $('detail').querySelector('.dismiss').onclick = close
  $('copy').onclick = async () => {
    const url = location.origin + location.pathname + '#i=' + encodeURIComponent(r.key)
    try {
      await navigator.clipboard.writeText(url)
      toast('Link copied')
    } catch {
      window.prompt('Copy report link', url)
    }
  }
}
function label(r) {
  return { accident: 'Accident', injury: 'With injuries', hitrun: 'Hit & run' }[r.type] || r.Signal
}
function feed() {
  list = $('viewport').checked ? matches.filter(map.visible) : [...matches]
  if ($('sort').value === 'old') list.reverse()
  if ($('sort').value === 'near') list.sort((a, b) => distance(a) - distance(b))
  const count = checked || failed ? String(list.length) : '…'
  value('count', count)
  value('mobileCount', count)
  $('area').options[0].textContent = $('viewport').checked ? 'Map area · ' + count : 'Jump to area'
  $('reset').hidden = !$('viewport').checked && filter === 'all' && !$('search').value
  if (!list.length) {
    const message =
      failed && !data.length
        ? 'County feed unavailable. Retrying automatically.'
        : !checked
          ? 'Checking county reports…'
          : !data.length
            ? 'The county currently lists no traffic incidents.'
            : 'No matches. Try another area or clear filters.'
    $('reports').innerHTML = '<p>' + message + '</p>'
    return
  }
  const scroll = $('reports').scrollTop
  const focused = document.activeElement?.dataset.key
  $('reports').innerHTML = list
    .map((r, i) => {
      const miles = distance(r)
      return (
        '<button data-index="' +
        i +
        '" data-key="' +
        esc(r.key) +
        '" class="report ' +
        r.type +
        (r.key === selected ? ' active' : '') +
        '">' +
        '<span class="glyph">' +
        icon(types[r.type][1]) +
        '</span><span class="info"><b>' +
        esc(label(r)) +
        '</b><strong>' +
        esc(r.Address) +
        '</strong><small>' +
        time(r.time) +
        ' ET' +
        (Number.isFinite(miles) ? ' · ' + miles.toFixed(1) + ' mi' : '') +
        (r.Grid ? ' · Grid ' + esc(r.Grid) : '') +
        (r.Latitude ? '' : ' · No coordinates') +
        '</small></span>' +
        '<span class="age" data-time="' +
        r.time +
        '">' +
        age(r.time) +
        '</span>' +
        icon('ChevronRight') +
        '</button>'
      )
    })
    .join('')
  for (const card of $('reports').children) {
    const row = list[card.dataset.index]
    card.onclick = () => select(row)
    card.onmouseenter = () => map.highlight(row.key, true)
    card.onmouseleave = () => map.highlight(row.key, false)
    if (row.key === focused) card.focus({ preventScroll: true })
  }
  $('reports').scrollTop = scroll
}
function apply(refit = false) {
  const query = $('search').value.toUpperCase().trim()
  const results = data.filter((r) =>
    [r.Address, r.Location, r.Grid, r.Signal].join(' ').toUpperCase().includes(query),
  )
  matches = results.filter((r) => filter === 'all' || r.type === filter)
  if (selected) {
    const r = matches.find((r) => r.key === selected)
    if (r) detail(r)
    else close()
  }
  $('filters').innerHTML = Object.entries(types)
    .map(([key, [title, glyph]]) => {
      const n = key === 'all' ? results.length : results.filter((r) => r.type === key).length
      if (key === 'other' && !n && filter !== key) return ''
      return (
        '<button class="' +
        key +
        '" aria-pressed="' +
        (key === filter) +
        '" data-type="' +
        key +
        '">' +
        (key === 'all' ? '' : icon(glyph)) +
        '<span>' +
        title +
        '</span><b>' +
        (checked || failed ? n : '–') +
        '</b></button>'
      )
    })
    .join('')
  map.set(matches, refit && !$('viewport').checked)
  feed()
}
$('filters').onclick = (e) => {
  const type = e.target.closest('button')?.dataset.type
  if (!type) return
  filter = filter === type ? 'all' : type
  close()
  apply(true)
}
$('search').oninput = () => {
  close()
  apply(true)
}
$('viewport').onchange = feed
$('area').onchange = () => {
  close()
  const area = $('area')
  $('viewport').checked = area.value !== 'county'
  if ($('viewport').checked) {
    map.go(area.value.split(',').map(Number), 11.55)
    toast('Feed limited to the visible map area.')
  } else map.fit()
  area.value = ''
  feed()
}
$('reset').onclick = () => {
  filter = 'all'
  $('viewport').checked = false
  $('search').value = ''
  close()
  apply(true)
}

const historyKey = 'mia.traffic.checks.v3'
function historyData() {
  try {
    return JSON.parse(localStorage.getItem(historyKey) || '[]').filter(
      ([t, n]) => t > Date.now() - MAX_AGE && t <= Date.now() && Number.isInteger(n),
    )
  } catch {
    return []
  }
}
function saveHistory() {
  const points = historyData()
  if (points.length && checked - points.at(-1)[0] < MINUTE) points.pop()
  points.push([checked, data.length])
  try {
    localStorage.setItem(historyKey, JSON.stringify(points))
  } catch {}
}
$('history').onclick = () => {
  const points = historyData(),
    max = Math.max(1, ...points.map(([, n]) => n)),
    now = Date.now()
  $('plot').innerHTML = points.length
    ? '<svg viewBox="0 0 480 115" role="img" aria-label="Observed incident counts, past 12 hours">' +
      points
        .map(
          ([t, n]) =>
            '<path stroke="currentColor" stroke-width="2" d="M' +
            (478 - (476 * (now - t)) / MAX_AGE) +
            ' 112v-' +
            (2 + (n * 104) / max) +
            '"><title>' +
            time(t) +
            ' · ' +
            n +
            '</title></path>',
        )
        .join('') +
      '</svg><small>' +
      time(now - MAX_AGE) +
      ' to ' +
      time(now) +
      ' · Peak ' +
      Math.max(...points.map(([, n]) => n)) +
      ' · ' +
      points.length +
      ' samples</small>'
    : 'No checks recorded yet.'
  $('trend').showModal()
}
$('close').onclick = () => $('trend').close()
async function weather() {
  $('alerts').hidden = !$('weather').checked
  map.flood(null)
  if (!$('weather').checked) return
  value('alerts', 'Checking Miami-Dade…')
  try {
    const res = await fetch('https://api.weather.gov/alerts/active?zone=FLC086', {
      cache: 'no-store',
      signal: AbortSignal.timeout(7500),
    })
    if (!res.ok) throw Error()
    const features = (await res.json()).features.filter(
      (f) => /flood/i.test(f.properties.event) && Date.parse(f.properties.expires) > Date.now(),
    )
    if (!$('weather').checked) return
    const shapes = features.filter((f) => f.geometry)
    value(
      'alerts',
      features.length
        ? features
            .map(
              (f) =>
                f.properties.event +
                ' · ' +
                f.properties.areaDesc +
                (!f.geometry ? ' (no polygon)' : ''),
            )
            .join(' / ')
        : 'No active county flood alerts.',
    )
    if (shapes.length) map.flood({ type: 'FeatureCollection', features: shapes })
  } catch {
    value('alerts', 'NWS alerts unavailable.')
  }
}
$('weather').onchange = weather
if ($('weather').checked) weather()
setInterval(() => {
  if (!document.hidden && $('weather').checked) weather()
}, 5 * MINUTE)

function status() {
  const message = failed
    ? data.length
      ? 'Last check failed. Showing a recent snapshot for up to five minutes.'
      : 'Current reports unavailable. Automatic retry is on.'
    : ''
  value('notice', message)
  $('notice').hidden = !message
  $('checked').title = excluded ? excluded + ' old, invalid or duplicate records excluded' : ''
  const mode = failed ? (data.length ? 'Cached' : 'Offline') : checked ? 'Live' : 'Checking'
  value('status', mode)
  $('status').className = 'status ' + mode.toLowerCase()
  value(
    'checked',
    checked ? 'Checked ' + clock(checked) + ' ET' : failed ? 'Check failed' : 'Connecting…',
  )
  value('latest', data.length ? 'Newest ' + time(data[0].time) + ' ET' : '')
}
function tick() {
  const now = Date.now()
  value('time', clock(now) + ' ET')
  value('date', date(now))
  if (checked && !usable(data, checked, now)) {
    checked = 0
    failed = true
    data = []
    apply()
    status()
  } else if (data.length && data.at(-1).time < now - MAX_AGE) {
    data = data.filter((r) => r.time >= now - MAX_AGE)
    apply()
  }
  value(
    'next',
    busy
      ? 'Checking…'
      : (failed ? 'Retry in ' : 'Refresh in ') + Math.max(0, Math.ceil((due - now) / 1000)) + 's',
  )
  document.querySelectorAll('[data-time]').forEach((el) => {
    const text = age(+el.dataset.time)
    if (text !== el.textContent) el.textContent = text
  })
}
async function refresh() {
  if (busy) return
  busy = true
  clearTimeout(timer)
  $('refresh').disabled = true
  tick()
  try {
    const res = await fetch('/api/traffic', { cache: 'no-store', signal: AbortSignal.timeout(12000) })
    if (!res.ok) throw Error('Unavailable')
    const at = Date.parse(res.headers.get('X-Checked-At'))
    const rows = normalize(await res.json())
    if (!usable(rows, at, Date.now()) || at > Date.now() + 2 * MINUTE) throw Error('Expired')
    const changed = !checked || JSON.stringify(data) !== JSON.stringify(rows)
    data = rows
    checked = at
    failed = false
    excluded = Number(res.headers.get('X-Excluded-Reports')) || 0
    saveHistory()
    if (changed) apply()
    if (!linked && location.hash.startsWith('#i=')) {
      linked = true
      let key
      try {
        key = decodeURIComponent(location.hash.slice(3))
      } catch {}
      const row = data.find((r) => r.key === key)
      if (row) select(row)
      else toast('This incident is no longer listed.')
    }
  } catch {
    failed = true
    if (!usable(data, checked, Date.now())) {
      data = []
      checked = 0
      apply()
    }
  } finally {
    busy = false
    $('refresh').disabled = false
    const delay = document.hidden ? MAX_CACHE : MINUTE
    due = Date.now() + delay
    timer = setTimeout(refresh, delay)
    status()
    tick()
  }
}
$('refresh').onclick = refresh
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    tick()
    refresh()
    if ($('weather').checked) weather()
  }
})
window.addEventListener('online', refresh)
window.addEventListener('pageshow', (e) => {
  if (e.persisted) {
    tick()
    refresh()
  }
})
try {
  localStorage.removeItem('mdpd_last_feed')
} catch {}
apply()
status()
refresh()
setInterval(tick, 1000)
if (import.meta.env.PROD) {
  if (!['127.0.0.1', 'localhost'].includes(location.hostname)) inject()
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
}
