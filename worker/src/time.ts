/** Taipei is UTC+8 with no daylight saving, ever, so the whole conversion is one shift. */
export const TAIPEI_OFFSET_MS = 8 * 60 * 60 * 1000;

/**
 * The Taipei calendar month (`YYYY-MM`) an instant falls in. Archive month files are
 * grouped this way — see TAIPEI_MONTH_SQL in db.ts, which must agree with this.
 */
export function taipeiMonth(iso: string): string {
  return new Date(new Date(iso).getTime() + TAIPEI_OFFSET_MS).toISOString().slice(0, 7);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The Taipei calendar date (`YYYY-MM-DD`) of an epoch instant. */
export function taipeiDate(ms: number): string {
  return new Date(ms + TAIPEI_OFFSET_MS).toISOString().slice(0, 10);
}

/** The Taipei clock hour, 0 to 23, of an epoch instant. */
export function taipeiHour(ms: number): number {
  return new Date(ms + TAIPEI_OFFSET_MS).getUTCHours();
}

/** The Taipei day of the week of an epoch instant, counting from Monday = 0 to Sunday = 6. */
export function taipeiWeekday(ms: number): number {
  return (new Date(ms + TAIPEI_OFFSET_MS).getUTCDay() + 6) % 7;
}

/** The epoch instant at which a Taipei calendar date (`YYYY-MM-DD`) begins. */
export function taipeiMidnightMs(date: string): number {
  return Date.parse(`${date}T00:00:00.000Z`) - TAIPEI_OFFSET_MS;
}

/** A calendar date (`YYYY-MM-DD`) moved by a whole number of days, which may be negative. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) + days * DAY_MS).toISOString().slice(0, 10);
}
