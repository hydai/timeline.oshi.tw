// How the recap writes its numbers, dates and times (UI §6 and §12). Every card, share image and link preview goes
// through these, so a figure reads the same wherever it shows. All dates and clock times are Asia/Taipei.
import { formatCalendarDay, formatClock, shiftDayKey, taipeiDayKey } from "../time";
import { SITE_HOST } from "./config";
import type { Coverage, Period, StreamRef } from "./types";

const COUNT = new Intl.NumberFormat("en-US");
const ONE_DECIMAL = new Intl.NumberFormat("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** `Math.floor(minutes / 60)`: the whole hours of the 「512 小時」 headline, which is also what the hours badge counts. */
export function wholeHours(minutes: number): number {
  return Math.floor(minutes / 60);
}

/** Thousands with a comma: 12,400. */
export function formatCount(value: number): string {
  return COUNT.format(value);
}

/**
 * The tenths of an hour that `formatHours1` writes for some minutes, rounded half up: 696 → 116, 480 → 80, 717 → 120. Minutes can
 * land exactly halfway between two tenths (9 minutes is 0.15 hours), and `(9 / 60).toFixed(1)` rounds that one down, because 0.15 is
 * stored just below itself. So the tenths are counted in whole numbers: minutes / 6, plus a half, which is 3 / 6. Whatever has to agree
 * with the hours a card prints, such as a title's threshold, counts them here, so that it and the card cannot round differently.
 */
export function shownTenths(minutes: number): number {
  return Math.floor((minutes + 3) / 6);
}

/** Hours with one decimal, rounded half up: 696 → "11.6", 480 → "8.0". */
export function formatHours1(minutes: number): string {
  const tenths = shownTenths(minutes);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

/** 4.1 → "4.1", 4 → "4.0", a half going up. `toFixed` would say 4.0 for the 4.05 the Worker writes, which is stored a hair under itself. */
export function oneDecimal(value: number): string {
  const tenths = Math.round(Math.round(value * 100) / 10);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

/** A month's or a year's total hours as they are printed (`totalHours`). */
export interface TotalHours {
  /** The hours as they are printed: 「60」, 「1,620」, or 「5.9」. */
  text: string;
  /** The number that a count-up counts to, which `formatTotalHours` writes as `text`. */
  value: number;
  /** Whether the hours have one decimal, as `formatTotalHours` is told for every step of a count. */
  tenths: boolean;
}

/**
 * A month's or a year's total hours, as every card and image that prints them writes them: whole hours (spec §7.4), unless whole hours would
 * print 0, or less than the longest stream printed beside them, which has one decimal (`formatHours1`). Then the total has one decimal too,
 * rounded as the longest is, so that a total never reads as less than one of its own streams: a month of one stream of 354 minutes is
 * 「5.9」, beside its longest stream of 5.9, and not 「5」; a month of 40 minutes is 「0.7」, and not 「0」. `longestMinutes` is the longest
 * stream that is printed with the total, or null where none is.
 */
export function totalHours(minutes: number, longestMinutes: number | null): TotalHours {
  const whole = wholeHours(minutes);
  if (whole > 0 && (longestMinutes === null || whole * 10 >= shownTenths(longestMinutes))) {
    return { text: formatCount(whole), value: whole, tenths: false };
  }
  return { text: formatHours1(minutes), value: shownTenths(minutes) / 10, tenths: true };
}

/** Hours in the form of a total (`totalHours`), with one decimal or with none: every step of its count-up is written so, 「0.0」 to 「5.9」. */
export function formatTotalHours(value: number, tenths: boolean): string {
  return tenths ? ONE_DECIMAL.format(value) : formatCount(value);
}

/** The whole hours with their unit, 「102 小時」; under an hour it is 「不到 1 小時」. */
export function hoursPhrase(minutes: number): string {
  const hours = wholeHours(minutes);
  return hours < 1 ? "不到 1 小時" : `${formatCount(hours)} 小時`;
}

/** The Taipei date of an instant, `YYYY-MM-DD`. */
export function taipeiDate(iso: string): string {
  return taipeiDayKey(iso);
}

/** The Taipei clock of an instant, `HH:MM` on 24 hours: "06:20". */
export function taipeiClock(iso: string): string {
  return formatClock(iso);
}

/** `2026-03-02` → "3/2". */
export function monthDay(date: string): string {
  return formatCalendarDay(date).monthDay;
}

/** `2026-08-15` → "8/15（六）". */
export function monthDayWeekday(date: string): string {
  const day = formatCalendarDay(date);
  return day.monthDay === "" ? "" : `${day.monthDay}（${day.weekday.slice(1)}）`;
}

/** `2023-08-20` → "2023/8/20": the form for a date in another year. */
export function fullDate(date: string): string {
  const day = monthDay(date);
  const [year = ""] = date.split("-");
  return day === "" ? "" : `${year}/${day}`;
}

/** UI §6.3's day parts: 0–4 半夜, 5–7 清晨, 8–11 早上, 12 中午, 13–17 下午, 18–23 晚上 (decision 9). */
function dayPart(hour: number): string {
  if (hour < 5) return "半夜";
  if (hour < 8) return "清晨";
  if (hour < 12) return "早上";
  if (hour === 12) return "中午";
  if (hour < 18) return "下午";
  return "晚上";
}

/** On the 12-hour clock midnight and noon are both 12. */
const clock12 = (hour: number): number => (hour % 12 === 0 ? 12 : hour % 12);

/** 0 to 23 → 「半夜 12 點」 … 「晚上 11 點」. */
export function spokenHour(hour: number): string {
  return `${dayPart(hour)} ${clock12(hour)} 點`;
}

/** On the hour 「晚上 9 點」, otherwise H:MM: 「清晨 6:20」. */
function spokenClock(hour: number, minute: number): string {
  return minute === 0 ? spokenHour(hour) : `${dayPart(hour)} ${clock12(hour)}:${String(minute).padStart(2, "0")}`;
}

/** `HH:MM` as hour and minute, or null when it is not a time of day. */
export function parseClock(time: string): [number, number] | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? [hour, minute] : null;
}

/** A start time the Worker rounded to the hour or half hour: "21:30" → 「晚上 9 點半」. Any other minutes are kept: "21:15" → 「晚上 9:15」. */
export function spokenSlot(time: string): string {
  const clock = parseClock(time);
  if (!clock) return "";
  const [hour, minute] = clock;
  return minute === 30 ? `${spokenHour(hour)}半` : spokenClock(hour, minute);
}

/** The Taipei clock of an instant, spoken: 「清晨 6:20」, and on the hour 「晚上 9 點」. */
export function spokenTime(iso: string): string {
  const clock = parseClock(taipeiClock(iso));
  return clock ? spokenClock(...clock) : "";
}

/**
 * When a stream signed off, in its end time's spoken form. 「隔天」 comes first only when the Taipei date of the end is
 * the day after the start's (UI §6.5): from 5/2 21:00 to 5/3 06:20 is 「隔天清晨 6:20」, from 5/3 01:00 just 「清晨 6:20」.
 */
export function spokenSignOff(ref: StreamRef): string {
  const time = spokenTime(ref.end);
  if (time === "") return "";
  const nextDay = taipeiDate(ref.end) === shiftDayKey(taipeiDate(ref.start), 1);
  return nextDay ? `隔天${time}` : time;
}

/**
 * The two halves of how a stream signed off, which the late-night card sets apart: the part of the day on a pill, and the clock in big
 * figures. The part is what `spokenSignOff` opens with: 「隔天」 when the Taipei date of the end is the day after the start's, and the
 * part of the day that the end falls in, 「隔天半夜」. The clock is the end on the 12-hour clock with its minutes always written, 「4:00」,
 * 「1:38」, and 「12:42」 for a quarter to one at night. Both are empty for a stream with no usable times.
 */
export function signOffParts(ref: StreamRef): { day: string; clock: string } {
  const clock = parseClock(taipeiClock(ref.end));
  if (!clock) return { day: "", clock: "" };
  const [hour, minute] = clock;
  const nextDay = taipeiDate(ref.end) === shiftDayKey(taipeiDate(ref.start), 1);
  return { day: `${nextDay ? "隔天" : ""}${dayPart(hour)}`, clock: `${clock12(hour)}:${String(minute).padStart(2, "0")}` };
}

/**
 * Until when a stream ran, as a ticket says it: 「播到 23:10」 on the day it began, 「播到隔天 00:42」 on the next, and from the day
 * after that on the date as well, 「播到 11/24 03:00」. The days are Taipei's, and the clock is the end's on 24 hours. Empty for a stream
 * whose end is not a time.
 */
export function untilPhrase(ref: StreamRef): string {
  const clock = taipeiClock(ref.end);
  if (clock === "") return "";
  const endDate = taipeiDate(ref.end);
  const startDate = taipeiDate(ref.start);
  if (endDate === startDate) return `播到 ${clock}`;
  if (endDate === shiftDayKey(startDate, 1)) return `播到隔天 ${clock}`;
  return `播到 ${monthDay(endDate)} ${clock}`;
}

const HOUR_MS = 3_600_000;

/**
 * How many hours after noon a stream signed off, as the Worker counts it (`lateness` in worker/src/recap/metrics.ts): from 12:00 of
 * the Taipei date the stream started on, or, for a start before 12:00, from 12:00 of the day before. From 5/2 20:00 to 5/3 04:00 is 16,
 * and a sign-off at midnight is 12 exactly, so past midnight is a lateness over 12. It is not a number for a stream with no usable
 * times, and no comparison with a threshold holds for that. Taipei is UTC+8 all year, which is what its noon is written with.
 */
export function signOffLateness(ref: StreamRef): number {
  const startDate = taipeiDate(ref.start);
  const startedAfterNoon = Number(taipeiClock(ref.start).slice(0, 2)) >= 12;
  const noonDate = startedAfterNoon ? startDate : shiftDayKey(startDate, -1);
  return (Date.parse(ref.end) - Date.parse(`${noonDate}T12:00:00+08:00`)) / HOUR_MS;
}

/** 512 → 「21 天又 8 小時」, 528 → 「22 天」; under a day it is only the hours: 8 → 「8 小時」. */
export function daysAndHours(hours: number): string {
  const whole = Math.floor(hours);
  const days = Math.floor(whole / 24);
  const rest = whole % 24;
  if (days === 0) return `${rest} 小時`;
  return rest === 0 ? `${days} 天` : `${days} 天又 ${rest} 小時`;
}

const TENTHS = ["一成", "二成", "三成", "四成", "一半", "六成", "七成", "八成", "九成"];

/**
 * A share in the words of the platform card (UI §6.9): 「不到一成」 below 5%, 「幾乎全部」 from 95%, and between them the
 * nearest tenth, 「一成」 to 「九成」, with five tenths written 「一半」. Halves go up: 0.15 is 「二成」.
 */
export function tenthsWords(share: number): string {
  if (share < 0.05) return "不到一成";
  if (share >= 0.95) return "幾乎全部";
  return TENTHS[Math.round(share * 10) - 1] ?? "";
}

/**
 * Whole percents that add up to 100 (UI §6.9), by the largest remainder method: each value gets the whole part of its
 * share, then the values with the biggest fractions get the points left over, the earlier one when two are equal.
 * Values that are all zero give zeros.
 */
export function largestRemainder(values: number[]): number[] {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return values.map(() => 0);
  // Working on value × 100 divided by the total keeps two equal fractions exactly equal for whole-number values,
  // so a tie is decided by the order and not by rounding noise.
  const shares = values.map((value, index) => ({
    index, percent: Math.floor((value * 100) / total), remainder: (value * 100) % total,
  }));
  const spare = 100 - shares.reduce((sum, share) => sum + share.percent, 0);
  const winners = new Set(
    [...shares]
      .sort((a, b) => b.remainder - a.remainder || a.index - b.index)
      .slice(0, Math.max(spare, 0))
      .map((share) => share.index),
  );
  return shares.map((share) => share.percent + (winners.has(share.index) ? 1 : 0));
}

const WEEKDAYS = ["週一", "週二", "週三", "週四", "週五", "週六", "週日"];

/** 0 → 「週一」 … 6 → 「週日」: the order of `rhythm.byWeekday`. */
export function weekdayName(mondayFirst: number): string {
  return WEEKDAYS[mondayFirst] ?? "";
}

/**
 * 0 for Sunday to 6 for Saturday: where a `YYYY-MM-DD` date falls in a week that starts on Sunday, the way a calendar's rows do. It is calendar
 * arithmetic on a date, not on an instant, so no time zone is involved.
 */
export function sundayIndex(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** 0 for Monday to 6 for Sunday: the same date in a week that starts on Monday, in the order of `weekdayName` and of `rhythm.byWeekday`. */
export function mondayIndex(date: string): number {
  return (sundayIndex(date) + 6) % 7;
}

/**
 * Whether a period is a year that stops before 12/31: one published early, with its numbers counted only to the day its `to` gives. Only `to`
 * decides, so the same year published whole later is not partial. A month is never partial, whatever day it ends on.
 */
export function isPartialYear(period: Period): boolean {
  return period.kind === "year" && !period.to.endsWith("-12-31");
}

/**
 * The coverage pill (UI §6.1, decision 10). A platform covered from the period's first day reads 「全年」 in a year and
 * 「全月」 in a month; one that starts later reads 「4/6 起」. When both cover the whole period they share the word:
 * 「YouTube 和 Twitch 全年」. A year that stops early (`isPartialYear`) is not covered whole, so a platform covered from its
 * first day reads that day, 「1/1 起」, and both together 「YouTube 和 Twitch 1/1 起」. Twitch with no data is 「Twitch 未收錄」
 * only when its account is known to exist, and is left out otherwise.
 */
export function coverageText(coverage: Coverage, period: Period): string {
  const whole = isPartialYear(period) ? `${monthDay(period.from)} 起` : period.kind === "year" ? "全年" : "全月";
  const late = (from: string) => from > period.from;
  const span = (from: string) => (late(from) ? `${monthDay(from)} 起` : whole);
  const { youtube, twitch } = coverage;
  if (twitch === null) {
    if (!coverage.twitchAccountNotCovered) return `YouTube ${span(youtube.from)}`;
    // 「僅 YouTube」 already says it is the only one, so a full period adds no 「全年」 or 「1/1 起」 and only a later start is written.
    return `僅 YouTube${late(youtube.from) ? ` ${span(youtube.from)}` : ""} · Twitch 未收錄`;
  }
  if (!late(youtube.from) && !late(twitch.from)) return `YouTube 和 Twitch ${whole}`;
  return `YouTube ${span(youtube.from)} · Twitch ${span(twitch.from)}`;
}

/** A page's address as a share image shows it, without the scheme: `/recap/2026/mina` → 「timeline.oshi.tw/recap/2026/mina」. */
export function displayUrl(path: string): string {
  return `${SITE_HOST}${path.startsWith("/") ? path : `/${path}`}`;
}
