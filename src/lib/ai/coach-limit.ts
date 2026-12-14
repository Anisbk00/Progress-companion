// Best effort per process. Weekly plans retain their separate database limit.
const counts = new Map<string, number>()
let day = -1
export function allowCoachRequest(userId: string, now = Date.now()) {
  const today = Math.floor(now / 86400000)
  if (today !== day) {
    day = today
    counts.clear()
  }
  const count = counts.get(userId) ?? 0
  if (count >= 20 || (!count && counts.size >= 10000)) return false
  counts.set(userId, count + 1)
  return true
}
