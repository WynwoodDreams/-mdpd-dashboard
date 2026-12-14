const tiles = 'https://tiles.openfreemap.org'
export const imagery =
  'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
export const credit = 'Imagery © Esri, Maxar, Earthstar Geographics & GIS User Community'
const zoom = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops]
const classes = (...list) => ['in', ['get', 'class'], ['literal', list]]
const name = ['coalesce', ['get', 'name:en'], ['get', 'name']]
function layer(id, type, src, paint, filter, minzoom = 0, layout = {}) {
  return { id, type, source: 'city', 'source-layer': src, paint, filter, minzoom, layout }
}
const area = (id, src, color, filter, min) =>
  layer(id, 'fill', src, { 'fill-color': color }, filter, min)
function road(id, filter, color, width, min = 7) {
  return layer(id, 'line', 'transportation', { 'line-color': color, 'line-width': width }, filter, min, {
    'line-cap': 'round',
    'line-join': 'round',
  })
}
function label(id, src, filter, min, size, color, layout = {}) {
  return layer(
    id,
    'symbol',
    src,
    { 'text-color': color, 'text-halo-color': '#07141e', 'text-halo-width': 1.5 },
    filter,
    min,
    {
      'text-field': name,
      'text-font': ['Noto Sans Regular'],
      'text-size': size,
      'text-padding': 5,
      ...layout,
    },
  )
}
const highways = classes('motorway', 'trunk')
const major = classes('primary', 'secondary', 'tertiary')
export function streetStyle() {
  return {
    version: 8,
    glyphs: tiles + '/fonts/{fontstack}/{range}.pbf',
    sources: {
      city: { type: 'vector', url: tiles + '/planet' },
      aerial: { type: 'raster', tiles: [imagery], tileSize: 256, maxzoom: 19, attribution: credit },
    },
    layers: [
      { id: 'land', type: 'background', paint: { 'background-color': '#101e27' } },
      area('neighborhood', 'landuse', '#172632', classes('residential', 'commercial', 'industrial')),
      area(
        'parks',
        'landuse',
        '#12322f',
        classes('park', 'grass', 'wood', 'recreation_ground', 'cemetery', 'forest', 'pitch'),
      ),
      area('vegetation', 'landcover', '#112e2d', classes('wood', 'grass', 'wetland', 'scrub')),
      area('airport', 'aeroway', '#233340'),
      area('water', 'water', '#062237'),
      layer('shore', 'line', 'water', { 'line-color': '#12516a', 'line-width': 0.85 }),
      layer('canals', 'line', 'waterway', {
        'line-color': '#0f4961',
        'line-width': zoom(9, 0.45, 15, 3),
      }),
      area('buildings', 'building', '#283c48', undefined, 13),
      layer(
        'runways',
        'line',
        'aeroway',
        { 'line-color': '#445764', 'line-width': zoom(9, 1.3, 15, 14) },
        classes('runway'),
      ),
      road(
        'streets',
        classes('minor', 'service', 'residential', 'unclassified', 'living_street'),
        '#324452',
        zoom(9, 0.25, 11, 0.52, 14, 1.8, 18, 8),
        9,
      ),
      road('paths', classes('path', 'track'), '#43505b', zoom(13, 0.4, 18, 3), 13),
      road('arteries', major, '#465c6d', zoom(8, 0.45, 11, 1.25, 14, 3, 18, 14)),
      road('primary', classes('primary'), '#607786', zoom(8, 0.65, 11, 1.6, 14, 3.6, 18, 15)),
      road('expressway', highways, '#758c97', zoom(8, 1, 11, 2.5, 14, 5, 18, 18)),
      {
        id: 'satellite',
        source: 'aerial',
        type: 'raster',
        layout: { visibility: 'none' },
        paint: { 'raster-brightness-max': 0.84 },
      },
      road('highlights', highways, '#35adbd', zoom(8, 1, 11, 2.5, 14, 5, 18, 18)),
      label('streets-text', 'transportation_name', null, 12, zoom(12, 10, 17, 14), '#c2d3de', {
        'symbol-placement': 'line',
        'symbol-spacing': 340,
      }),
      label('bay', 'water_name', null, 8, 13, '#64adca', { 'text-letter-spacing': 0.13 }),
      label('routes', 'transportation_name', ['all', highways, ['has', 'ref']], 8, 11, '#a6f1f3', {
        'text-field': ['get', 'ref'],
        'symbol-placement': 'line',
        'text-rotation-alignment': 'viewport',
        'symbol-spacing': 245,
      }),
      label('points', 'poi', ['<=', ['get', 'rank'], 15], 15, 11, '#b4c9d6'),
      label(
        'suburbs',
        'place',
        classes('quarter', 'suburb', 'neighbourhood', 'hamlet'),
        11,
        12,
        '#a4b7bf',
        { 'text-letter-spacing': 0.05 },
      ),
      label('towns', 'place', classes('village', 'town'), 8, zoom(8, 10, 12, 14, 16, 18), '#d1dbe0', {
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      }),
      label('cities', 'place', classes('city'), 6, zoom(7, 12, 10, 16, 14, 23), '#f5f3ea', {
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.1,
        'text-font': ['Noto Sans Bold'],
      }),
    ].map((l) => {
      if (!l.filter) delete l.filter
      return l
    }),
  }
}
