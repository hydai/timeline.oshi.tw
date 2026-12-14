import { addDays, taipeiDate, taipeiMidnightMs } from "../time";
import type { RecapSchedule } from "./config";
import type { Period, PeriodState } from "./types";

/** Input the recap code refuses, such as a period id that is not `YYYY` or `YYYY-MM`. */
export class RecapInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecapInputError";
  }
}

const YEAR_ID = /^\d{4}$/;
const MONTH_ID = /^\d{4}-(?:0[1-9]|1[0-2])$/;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

function daysInMonth(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return month === 4 || month === 6 || month === 9 || month === 11 ? 30 : 31;
}

/** `2026` is a year, `2026-10` a month. Anything else, including a padded or suffixed id, throws. */
export function parsePeriodId(id: string): Period {
  if (YEAR_ID.test(id)) return { id, kind: "year", from: `${id}-01-01`, to: `${id}-12-31` };
  if (MONTH_ID.test(id)) {
    const last = String(daysInMonth(Number(id.slice(0, 4)), Number(id.slice(5)))).padStart(2, "0");
    return { id, kind: "month", from: `${id}-01`, to: `${id}-${last}` };
  }
  throw new RecapInputError("Period id must be YYYY or YYYY-MM");
}

/**
 * The period a document is computed for: an open year that `earlyYears` lists, from its first day to the cutoff given
 * there, and anything else, a frozen year and every month, whole. Only the computation takes this period: the freeze
 * and the recheck keep the real one from `parsePeriodId`, or the year would fall due 72 hours after its cutoff and
 * freeze without the months after it.
 */
export function countedPeriod(period: Period, state: PeriodState, earlyYears: Readonly<Record<string, string>>): Period {
  const to = period.kind === "year" && state === "open" ? earlyYears[period.id] : undefined;
  return to === undefined ? period : { ...period, to };
}

/** The first instant of the period. */
export function periodStartMs(p: Period): number {
  return taipeiMidnightMs(p.from);
}

/** The first instant after the period, so a period holds `periodStartMs <= t < periodEndMs`. */
export function periodEndMs(p: Period): number {
  return taipeiMidnightMs(addDays(p.to, 1));
}

/** True once `afterHours` hours have passed since the period ended. */
export function isFreezeDue(p: Period, nowMs: number, afterHours: number): boolean {
  return nowMs >= periodEndMs(p) + afterHours * HOUR_MS;
}

/**
 * Every year from `firstYear`, then every month from `firstMonth`, up to the Taipei year
 * and month of `nowMs`. Years come first, each group in ascending order.
 */
export function listStartedPeriods(nowMs: number, s: Pick<RecapSchedule, "firstYear" | "firstMonth">): Period[] {
  const today = taipeiDate(nowMs);
  const lastYear = Number(today.slice(0, 4));
  const lastMonth = today.slice(0, 7);
  const periods: Period[] = [];
  for (let year = s.firstYear; year <= lastYear; year++) periods.push(parsePeriodId(String(year).padStart(4, "0")));
  let month = parsePeriodId(s.firstMonth);
  if (month.kind !== "month") throw new RecapInputError("firstMonth must be YYYY-MM");
  while (month.id <= lastMonth) {
    periods.push(month);
    month = parsePeriodId(addDays(month.to, 1).slice(0, 7)); // the day after the last day is in the next month
  }
  return periods;
}

/** The number of calendar days from `from` to `to`, counting both ends. */
export function daysInclusive(from: string, to: string): number {
  return (taipeiMidnightMs(to) - taipeiMidnightMs(from)) / DAY_MS + 1;
}
