import Supercluster from 'supercluster'
import { icon, types } from './icons.js'
import { streetStyle, imagery, credit } from './style.js'
import { LANDMARKS } from './landmarks.js'

const $ = (id) => document.getElementById(id)
const node = $('map')
const padding = () => ({
  top: Math.min(node.clientHeight * 0.27, node.clientWidth < 590 ? 132 : 88),
  bottom: Math.min(node.clientHeight * 0.22, 85),
  left: 42,
  right: node.clientWidth < 590 ? 68 : 50,
})
const home = [-80.31, 25.745]
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
const duration = reduce ? 0 : 420
const point = (row) => [row.Longitude, row.Latitude]
const box = (pts) =>
  [0, 1].map((i) => [0, 1].map((axis) => (i === 0 ? Math.min : Math.max)(...pts.map((p) => p[axis]))))
const invert = ([x, y]) => [y, x]
function imageryLoading(active) {
  $('sat').classList.toggle('loading', active)
  $('sat').setAttribute('aria-busy', String(active))
}
const streetsUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

async function raster(moved, close, toast) {
  const { default: L } = await import('leaflet')
  await import('leaflet/dist/leaflet.css')
  $('roads').parentElement.hidden = true
  const map = L.map(node, { zoomControl: false, minZoom: 8, maxZoom: 19, zoomSnap: 0.25 }).setView(
    invert(home),
    10,
  )
  const streets = L.tileLayer(streetsUrl, {
    className: 'osm-streets',
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map)
  const sat = L.tileLayer(imagery, { attribution: credit })
  sat.on('loading', () => imageryLoading(true))
  sat.on('load', () => imageryLoading(false))
  sat.on('tileerror', () => toast('Some satellite tiles are unavailable.'))
  let failures = 0
  streets.on('tileerror', () => {
    if (++failures === 4) toast('Street tiles unavailable. Try Satellite.')
  })
  map.on('moveend', moved)
  map.on('click', close)
  return {
    fit: (pts) =>
      map.fitBounds(box(pts).map(invert), {
        paddingTopLeft: [padding().left, padding().top],
        paddingBottomRight: [padding().right, padding().bottom],
        maxZoom: 14,
      }),
    go: (p, z) => map.setView(invert(p), z + 1),
    zoom: () => map.getZoom() - 1,
    bounds: () => map.getBounds().toBBoxString().split(',').map(Number),
    resize: () => map.invalidateSize(),
    step: (n) => map.setZoom(map.getZoom() + n),
    layers: (s) => {
      map.removeLayer(s ? streets : sat)
      map.addLayer(s ? sat : streets)
    },
    marker: (p, el) =>
      L.marker(invert(p), {
        icon: L.divIcon({ html: el, className: 'leafPin', iconSize: [0, 0] }),
        keyboard: false,
      }).addTo(map),
    polygon: (data) => L.geoJSON(data, { style: { color: '#b887ff', weight: 2 } }).addTo(map),
  }
}

async function vector(moved, close, fallback, toast) {
  const [{ default: gl }] = await Promise.all([
    import('maplibre-gl'),
    import('maplibre-gl/dist/maplibre-gl.css'),
  ])
  const map = new gl.Map({
    container: node,
    style: streetStyle(),
    center: home,
    zoom: 9.4,
    minZoom: 7,
    maxZoom: 18,
    renderWorldCopies: false,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: false,
  })
  map.touchZoomRotate.disableRotation()
  map.addControl(new gl.AttributionControl({ compact: true }))
  map.on('moveend', moved)
  map.on('click', close)
  let failed = 0,
    hasTiles = false
  map.on('sourcedata', (e) => {
    if (e.sourceId === 'city' && e.tile?.state === 'loaded') hasTiles = true
    if (e.sourceId === 'aerial' && e.isSourceLoaded) imageryLoading(false)
  })
  map.on('idle', () => imageryLoading(false))
  map.on('sourcedataloading', (e) => {
    if (e.sourceId === 'aerial' && e.tile) imageryLoading(true)
  })
  map.on('error', (e) => {
    console.warn('Basemap:', e.error.message)
    if (e.sourceId === 'aerial') toast('Some satellite tiles are unavailable.')
    if (
      !hasTiles &&
      (e.sourceId === 'city' || e.error.message.includes('/planet')) &&
      (!e.tile || ++failed >= 4)
    )
      fallback()
  })
  let ready = false
  const pending = new Map()
  const update = (id, fn) => (ready ? fn() : pending.set(id, fn))
  map.once('style.load', () => {
    ready = true
    for (const fn of pending.values()) fn()
    pending.clear()
  })
  return {
    destroy: () => map.remove(),
    fit: (pts) => map.fitBounds(box(pts), { padding: padding(), maxZoom: 13, duration: 0 }),
    go: (center, zoom) => map.easeTo({ center, zoom, duration }),
    zoom: () => map.getZoom(),
    bounds: () => map.getBounds().toArray().flat(),
    resize: () => map.resize(),
    step: (n) => map.zoomTo(map.getZoom() + n, { duration: 200 }),
    layers: (sat, roads) =>
      update('base', () => {
        map.setLayoutProperty('satellite', 'visibility', sat ? 'visible' : 'none')
        map.setLayoutProperty('highlights', 'visibility', roads ? 'visible' : 'none')
      }),
    marker: (p, el) => new gl.Marker({ element: el, anchor: 'center' }).setLngLat(p).addTo(map),
    polygon: (data) => {
      const clear = () => {
        if (map.getLayer('flood')) map.removeLayer('flood')
        if (map.getSource('flood')) map.removeSource('flood')
      }
      update('flood', () => {
        clear()
        map.addSource('flood', { type: 'geojson', data })
        map.addLayer({
          id: 'flood',
          type: 'fill',
          source: 'flood',
          paint: { 'fill-color': '#bc80fc', 'fill-opacity': 0.3, 'fill-outline-color': '#ccabff' },
        })
      })
      return { remove: () => update('flood', clear) }
    },
  }
}

export function initMap({ select, close, toast, onMove }) {
  let autoFit = true
  for (const kind of ['pointerdown', 'wheel', 'keydown'])
    node.addEventListener(kind, () => (autoFit = false), { capture: true })
  let map,
    rows = [],
    selected,
    me,
    cluster,
    initial = true,
    sat = false,
    backup = false,
    alertData,
    polygon
  let markers = [],
    pins = new Map(),
    pendingGo
  const clear = () => {
    for (const marker of markers) marker.remove()
    markers = []
    pins.clear()
  }
  function add(p, cls, content, label, action) {
    const el = document.createElement(action ? 'button' : 'div')
    el.className = 'pin ' + cls
    el.innerHTML = '<span>' + content + '</span>'
    el.title = label
    el.setAttribute('aria-label', label)
    if (action)
      el.onclick = (e) => {
        e.stopPropagation()
        action()
      }
    markers.push(map.marker(p, el))
    return el
  }
  function render() {
    if (!map || !cluster) return
    clear()
    if ($('places').checked)
      for (const lm of LANDMARKS) {
        const glyph = {
          hospital: 'Hospital',
          airport: 'Plane',
          stadium: 'Star',
          police: 'Shield',
          fire: 'Flame',
          port: 'Anchor',
          gov: 'Landmark',
        }[lm.t]
        add([lm.lng, lm.lat], 'landmark', icon(glyph), lm.n, () => toast(lm.n))
      }
    const z = Math.floor(map.zoom())
    for (const f of cluster.getClusters([-180, -85, 180, 85], z)) {
      const p = f.geometry.coordinates
      const { cluster_id: id, point_count: n, row } = f.properties
      if (n) {
        const members = cluster.getLeaves(id, Infinity).map((l) => l.properties.row)
        const el = add(p, 'cluster', n, n + ' reports. Zoom in', () => {
          if (z >= 17) {
            select(members[(members.findIndex((r) => r.key === selected) + 1) % n])
            return
          }
          map.go(p, Math.min(17, cluster.getClusterExpansionZoom(id) + 0.2))
        })
        el.style.setProperty(
          '--segments',
          'conic-gradient(' +
            members
              .map((r, i) => 'var(--' + r.type + ') ' + (100 * i) / n + '% ' + (100 * (i + 1)) / n + '%')
              .join(',') +
            ')',
        )
        for (const member of members) pins.set(member.key, el)
      } else {
        const el = add(p, row.type, icon(types[row.type][1]), row.Signal + ' · ' + row.Address, () =>
          select(row),
        )
        pins.set(row.key, el)
      }
    }
    if (me) add(me, 'user', '', 'Your location')
    if (selected) pins.get(selected)?.classList.add('selected')
  }
  function fit() {
    autoFit = true
    pendingGo = null
    if (!map) return
    const pts = rows.filter((r) => r.Latitude).map(point)
    if (pts.length) map.fit(pts)
    else map.go(home, 9.4)
    initial = false
  }
  function moved() {
    render()
    onMove()
  }
  function layers(value = sat) {
    sat = value
    if (!sat) imageryLoading(false)
    $('street').setAttribute('aria-pressed', String(!sat))
    $('sat').setAttribute('aria-pressed', String(sat))
    map?.layers(sat, $('roads').checked)
  }
  function flood(data) {
    alertData = data
    polygon?.remove()
    polygon = map && data ? map.polygon(data) : null
  }
  function ready(view) {
    map = view
    layers()
    flood(alertData)
    if (pendingGo) {
      map.go(...pendingGo)
      pendingGo = null
    } else if (rows.length) fit()
    render()
    onMove()
  }
  async function fallback() {
    if (backup) return
    backup = true
    clear()
    polygon?.remove()
    polygon = null
    map?.destroy()
    map = null
    node.replaceChildren()
    try {
      ready(await raster(moved, close, toast))
    } catch {
      toast('Map unavailable. Open the feed for address details.')
    }
  }
  vector(moved, close, fallback, toast)
    .then(ready)
    .catch((e) => {
      console.warn('Using raster map', e.message)
      fallback()
    })
  const go = (p, z) => {
    autoFit = false
    initial = false
    if (map) map.go(p, z)
    else pendingGo = [p, z]
  }
  $('fit').onclick = () => {
    close()
    fit()
  }
  $('street').onclick = () => layers(false)
  $('sat').onclick = () => layers(true)
  $('plus').onclick = () => {
    autoFit = false
    map?.step(1)
  }
  $('minus').onclick = () => {
    autoFit = false
    map?.step(-1)
  }
  $('roads').onchange = () => layers()
  $('places').onchange = render
  new ResizeObserver(() => {
    if (node.offsetWidth && map) {
      map.resize()
      if (autoFit && rows.length) fit()
    }
  }).observe(node)
  return {
    set(data, refit = false) {
      rows = data
      cluster = new Supercluster({ radius: 38, maxZoom: 17, minPoints: 2 }).load(
        data
          .filter((r) => r.Latitude)
          .map((row) => ({
            type: 'Feature',
            properties: { row },
            geometry: { type: 'Point', coordinates: point(row) },
          })),
      )
      if ((initial || refit) && data.length && !pendingGo) fit()
      render()
    },
    focus(row) {
      pins.get(selected)?.classList.remove('selected')
      selected = row?.key
      if (!row?.Latitude) return
      pins.get(selected)?.classList.add('selected')
      go(point(row), Math.max(map?.zoom() || 0, 14.2))
    },
    highlight(key, active) {
      pins.get(key)?.classList.toggle('hover', active)
    },
    locate(p, recenter) {
      me = p
      render()
      if (recenter) go(p, 12)
    },
    visible(r) {
      if (!map) return true
      const [w, s, e, n] = map.bounds()
      return r.Longitude >= w && r.Longitude <= e && r.Latitude >= s && r.Latitude <= n
    },
    go,
    fit,
    flood,
  }
}
