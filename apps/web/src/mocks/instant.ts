const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

/** Igual que `z.string().datetime()` del backend real: solo instantes ISO-8601 en UTC (sufijo Z), nunca días sueltos. */
export function parseInstant(value: string): number | null {
  if (!INSTANT.test(value)) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}
