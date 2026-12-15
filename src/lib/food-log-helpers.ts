export function localFoodDay(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
}

// The range endpoint uses whole UTC days. Filter the response back to local time.
export function supplementRange(day: string): string {
  const start = new Date(day + 'T00:00:00')
  const end = new Date(day + 'T23:59:59.999')
  return '/api/supplement-log?startDate=' + start.toISOString().slice(0, 10) +
    '&endDate=' + end.toISOString().slice(0, 10)
}

export function parseGrams(value: string): number {
  const text = value.trim().replace(',', '.')
  if (!/^\d*\.?\d+$/.test(text)) return 0
  const grams = Number(text)
  return Number.isFinite(grams) && grams > 0 ? grams : 0
}

// Existing entries contain totals for the logged portion. Catalog foods use 100g.
export function portionRatio(quantity: number, basis: number): number {
  if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(basis) || basis <= 0) return 0
  return quantity / basis
}
