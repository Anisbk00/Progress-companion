import type { StyleSpecification, LayerSpecification } from 'maplibre-gl'

const host = 'https://tiles.openfreemap.org'

export function streetStyle(fallback = false): StyleSpecification {
  if (fallback) return {
    version: 8,
    sources: { streets: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, maxzoom: 19 } },
    layers: [{ id: 'street-map', type: 'raster', source: 'streets' }],
  }
  const layers: LayerSpecification[] = [
    { id: 'paper', type: 'background', paint: { 'background-color': '#f5f3ed' } },
  ]
  function fill(id: string, sourceLayer: string, color: string, classes?: string[], minzoom = 0) {
    layers.push({ id, type: 'fill', source: 'streets', 'source-layer': sourceLayer, minzoom,
      ...(classes ? { filter: ['in', 'class', ...classes] as ['in', string, ...string[]] } : {}),
      paint: { 'fill-color': color } })
  }
  fill('meadow', 'landcover', '#d2e7d1', ['grass', 'wood', 'wetland'])
  fill('parks', 'park', '#c4e3c9')
  fill('fields', 'landuse', '#b6dcbf', ['pitch', 'recreation_ground', 'cemetery', 'village_green'])
  fill('rivers', 'water', '#a7d6ef')
  fill('blocks', 'building', '#e3e1da', undefined, 14)
  layers.push({ id: 'streams', type: 'line', source: 'streets', 'source-layer': 'waterway',
    paint: { 'line-color': '#a7d6ef', 'line-width': 2 } })
  for (const [id, width, color] of [
    ['edges', 1.65, '#d5d4ce'], ['roads', 0, '#ffffff'],
  ] as const) {
    layers.push({ id, type: 'line', source: 'streets', 'source-layer': 'transportation',
      filter: ['in', 'class', 'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'raceway'],
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'],
        9, 0.6, 14, 3 + width, 17, 11 + width, 19, 24 + width] } })
  }
  layers.push({ id: 'trails', type: 'line', source: 'streets', 'source-layer': 'transportation',
    minzoom: 13, filter: ['in', 'class', 'path', 'track'],
    paint: { 'line-color': '#ac9880', 'line-width': 1.5, 'line-dasharray': [2, 2] } })
  for (const streets of [true, false]) {
    layers.push({ id: streets ? 'road-labels' : 'places', type: 'symbol', source: 'streets',
      'source-layer': streets ? 'transportation_name' : 'place',
      minzoom: streets ? 13 : 4, maxzoom: streets ? 24 : 16,
      layout: { 'symbol-placement': streets ? 'line' : 'point', 'text-field': ['get', 'name'],
        'text-font': ['Noto Sans Regular'], 'text-size': streets ? 12 : 14, 'text-padding': 6 },
      paint: { 'text-color': '#455464', 'text-halo-color': '#ffffff', 'text-halo-width': 1.6 } })
  }
  return { version: 8, glyphs: host + '/fonts/{fontstack}/{range}.pbf',
    sources: { streets: { type: 'vector', url: host + '/planet' } }, layers }
}

export function StreetCredit() {
  return (
    <div className="absolute left-0 bottom-0 z-10 rounded-tr bg-white/95 px-1.5 py-0.5 text-[10px] text-slate-800">
      <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>
      {' · '}<a href="https://openmaptiles.org" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>
      {' · '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
    </div>
  )
}
