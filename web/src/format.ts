const UNITS: Record<string, string> = { D: "day", W: "week", M: "month", Y: "year" };

/**
 * Formats an ISO 8601 duration such as "P1M" as "month" or "3 months".
 * Returns null for a missing or unsupported value (one-time products).
 */
export function formatPeriod(isoDuration: string | null): string | null {
  if (isoDuration === null) return null;
  const match = /^P(\d+)([DWMY])$/.exec(isoDuration);
  if (match === null) return null;
  const count = Number(match[1]);
  const unit = UNITS[match[2] ?? ""];
  if (unit === undefined || !Number.isFinite(count) || count <= 0) return null;
  return count === 1 ? unit : `${count} ${unit}s`;
}

export function formatPriceLine(formattedPrice: string, isoDuration: string | null): string {
  const period = formatPeriod(isoDuration);
  return period === null ? `${formattedPrice} one-time` : `${formattedPrice} / ${period}`;
}
