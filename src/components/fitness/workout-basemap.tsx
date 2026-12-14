export const STREET_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

// Tile zoom and camera zoom differ by one level with 256px raster tiles.
// Cap requests at the source, leaving the layer visible at maximum zoom.
export function streetStyle() {
  return {
    version: 8 as const,
    sources: {
      streets: {
        type: 'raster' as const,
        tiles: [STREET_TILES],
        tileSize: 256,
        maxzoom: 19,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [{ id: 'street-map', type: 'raster' as const, source: 'streets' }],
  }
}

export function StreetCredit() {
  return (
    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
      className="absolute left-0 bottom-0 z-10 rounded-tr bg-white/95 px-1.5 py-0.5 text-[10px] text-slate-800 underline">
      © OpenStreetMap contributors
    </a>
  )
}
