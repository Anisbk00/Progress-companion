import { NextRequest, NextResponse } from 'next/server';

// Older installed clients still use this URL. Let the browser cache the
// actual street tile and report network errors instead of caching a pixel.
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const [z, x, y] = ['z', 'x', 'y'].map(key => {
    const value = params.get(key);
    return value && /^\d+$/.test(value) ? Number(value) : -1;
  });
  if (z < 0 || z > 19 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) {
    return NextResponse.json({ error: 'Invalid tile coordinates' }, { status: 400 });
  }
  return NextResponse.redirect(`https://tile.openstreetmap.org/${z}/${x}/${y}.png`, 307);
}
