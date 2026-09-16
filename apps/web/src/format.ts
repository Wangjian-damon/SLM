export function formatNumber(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined) return 'N/A'
  return value.toFixed(digits)
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'N/A'
  if (value >= 1000) return `${(value / 1000).toFixed(2)} s`
  return `${value.toFixed(0)} ms`
}

export function formatPercent(rate: number | null | undefined): string {
  if (rate === null || rate === undefined) return 'N/A'
  return `${(rate * 100).toFixed(1)}%`
}
