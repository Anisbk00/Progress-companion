type Reading = {
  alpha: number | null
  absolute: boolean
  type: string
  webkitCompassHeading?: number
  webkitCompassAccuracy?: number
}

const normalize = (degrees: number) => ((degrees % 360) + 360) % 360

export function compassReading(event: Reading, screenAngle: number) {
  const ios = event.webkitCompassHeading
  if (ios != null && Number.isFinite(ios) && ios >= 0 && ios <= 360) {
    if (event.webkitCompassAccuracy != null && event.webkitCompassAccuracy < 0) return null
    return { angle: normalize(ios + screenAngle), absolute: true }
  }
  if (event.alpha == null || !Number.isFinite(event.alpha)) return null
  return {
    angle: normalize(screenAngle - event.alpha),
    absolute: event.absolute || event.type === 'deviceorientationabsolute',
  }
}

// Keep the angle continuous across north. Time-based damping gives the
// same response at 30, 60 and 120 Hz, independent of sensor event rate.
export function stepHeading(current: number | null, target: number, elapsedMs: number, reduced = false) {
  if (current == null || !Number.isFinite(current)) return target
  const delta = normalize(target - current + 180) - 180
  if (reduced || Math.abs(delta) < 0.1) return current + delta
  return current + delta * (1 - Math.exp(-Math.max(0, elapsedMs) / 85))
}

// Permission must be requested inside a user gesture on iOS.
export async function requestPhoneHeading() {
  if (typeof DeviceOrientationEvent === 'undefined') return false
  const api = DeviceOrientationEvent as typeof DeviceOrientationEvent & {
    requestPermission?: (absolute?: boolean) => Promise<string>
  }
  if (!api.requestPermission) return true
  try {
    return await api.requestPermission(true) === 'granted'
  } catch {
    return false
  }
}

export function watchPhoneHeading(update: (angle: number | null) => void) {
  let absolute = false
  let previous: DeviceOrientationEvent | null = null
  function read(event: DeviceOrientationEvent) {
    const angle = window.screen.orientation?.angle ?? window.orientation ?? 0
    const sample = compassReading(event, angle)
    // Android can dispatch both streams with different north references.
    if (!sample || (absolute && !sample.absolute)) return
    absolute = sample.absolute
    previous = event
    update(sample.angle)
  }
  function rotate() {
    if (previous) read(previous)
  }
  function reset() {
    absolute = false
    previous = null
    update(null)
  }
  window.addEventListener('deviceorientation', read)
  window.addEventListener('deviceorientationabsolute', read as EventListener)
  window.screen.orientation?.addEventListener?.('change', rotate)
  window.addEventListener('orientationchange', rotate)
  document.addEventListener('visibilitychange', reset)
  return () => {
    window.removeEventListener('deviceorientation', read)
    window.removeEventListener('deviceorientationabsolute', read as EventListener)
    window.screen.orientation?.removeEventListener?.('change', rotate)
    window.removeEventListener('orientationchange', rotate)
    document.removeEventListener('visibilitychange', reset)
    reset()
  }
}
