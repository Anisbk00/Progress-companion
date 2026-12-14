type Fix = { lat: number; lon: number }
export type Motion = { from: Fix; to: Fix; start: number; duration: number }

export function validFix(fix: Fix | null | undefined): fix is Fix {
  return !!fix && Number.isFinite(fix.lat) && Number.isFinite(fix.lon) &&
    Math.abs(fix.lat) <= 90 && Math.abs(fix.lon) <= 180
}

export function sample(motion: Motion, now: number): Fix {
  const { from, to, start, duration } = motion
  if (!duration || now >= start + duration) return to
  const t = Math.max(0, (now - start) / duration)
  return { lat: from.lat + (to.lat - from.lat) * t, lon: from.lon + (to.lon - from.lon) * t }
}

// Display only. Never extrapolate when the GPS goes silent.
export function retarget(previous: Motion | null, to: Fix, now: number, reduced: boolean): Motion {
  const from = previous ? sample(previous, now) : to
  const gap = previous ? now - previous.start : 0
  const snap = reduced || gap > 5000 || Math.abs(from.lon - to.lon) > 180
  return { from, to, start: now, duration: snap ? 0 : Math.min(900, gap) }
}
