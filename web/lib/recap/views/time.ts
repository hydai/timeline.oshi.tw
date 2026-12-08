// The view models of the rhythm, the calendar and the records cards (UI §6.3, §6.4 and §6.5). Each holds every string and
// chart value its card shows, so the page, the share images and the share text cannot disagree. Each view narrows `id` to
// its own card, so a union of views narrows on `view.id`, which `CardBase`'s `CardId` alone cannot do.
import { STREAK_HEADLINE_MIN_DAYS, TYPICAL_START_MIN_SHARE } from "../config";
import {
  formatCount, formatHours1, hoursPhrase, monthDay, monthDayWeekday, spokenHour, spokenSignOff, spokenSlot, taipeiDate, weekdayName,
} from "../format";
import type { RecapDocument } from "../types";
import { shiftDayKey } from "../../time";
import { periodWords, streamItem, type CardBase, type RecapContext, type StreamItem, type StreamLink } from "./context";

/**
 * The hours a tip or a hidden table gives for some minutes: whole hours (the way every total is written), 「不到 1 小時」
 * under one, and 「0 小時」 for none, which `hoursPhrase` alone would call 「不到 1 小時」.
 */
const totalHours = (minutes: number): string => (minutes > 0 ? hoursPhrase(minutes) : "0 小時");

export interface RhythmView extends CardBase {
  id: "rhythm"; weekday: string | null; bars: { hour: number; minutes: number; tip: string }[];
  peakHour: number; peakNote: string; table: { hour: string; hours: string }[];
}

const HOURS_PER_DAY = 24;
/** The Worker counts the day from 05:00 when two start times tie (data §6.2), so the busiest hour does too. */
const DAY_STARTS_AT = 5;

/** `22` → "22:00", and `24` → "24:00" for the end of the last hour. */
const clockLabel = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;

/** The hour with the most minutes, and the one that comes first counting from 05:00 when two have the same. */
function peakHourOf(byHour: number[]): number {
  const sinceDayStart = (hour: number) => (hour - DAY_STARTS_AT + HOURS_PER_DAY) % HOURS_PER_DAY;
  return byHour.reduce(
    (peak, minutes, hour) => {
      const mostSoFar = byHour[peak] ?? 0;
      return minutes > mostSoFar || (minutes === mostSoFar && sinceDayStart(hour) < sinceDayStart(peak)) ? hour : peak;
    },
    0,
  );
}

/**
 * 「週四開得最勤，這一年開了 33 場。」 Two weekdays with the same count share one sentence, from Monday as `byWeekday`
 * runs, and three or more are not worth naming (UI §6.3).
 */
function weekdayLine(byWeekday: number[], span: string): string | null {
  const counts = byWeekday.slice(0, 7);
  const most = Math.max(...counts);
  if (!(most > 0)) return null;
  const [first = "", second = "", third] = counts.flatMap((count, day) => (count === most ? [weekdayName(day)] : []));
  if (third !== undefined) return null;
  if (second === "") return `${first}開得最勤，${span}開了 ${formatCount(most)} 場。`;
  return `${first}和${second}開得最勤，各 ${formatCount(most)} 場。`;
}

/**
 * The headline is the typical start (UI §6.3) while it is the start of enough of the sessions, and the busiest hour of
 * `byHour` when the starts are too scattered for it to mean much (decision 8).
 */
export function rhythmView(ctx: RecapContext): RhythmView {
  const { doc } = ctx;
  const { rhythm } = doc;
  if (!rhythm) throw new Error("recap card rhythm has no data");
  const byHour = Array.from({ length: HOURS_PER_DAY }, (_, hour) => rhythm.byHour[hour] ?? 0);
  const peakHour = peakHourOf(byHour);
  const typical = rhythm.typicalStart.share >= TYPICAL_START_MIN_SHARE ? spokenSlot(rhythm.typicalStart.time) : "";
  const headline = typical === "" ? `最常在${spokenHour(peakHour)}播` : `最常在${typical}開台`;
  return {
    id: "rhythm", label: "作息", headline, shareLine: headline,
    weekday: weekdayLine(rhythm.byWeekday, periodWords(doc.period).span),
    bars: byHour.map((minutes, hour) => ({ hour, minutes, tip: `${clockLabel(hour)}–${clockLabel(hour + 1)}：${totalHours(minutes)}` })),
    peakHour,
    peakNote: `${spokenHour(peakHour)}播最多`,
    table: byHour.map((minutes, hour) => ({ hour: clockLabel(hour), hours: totalHours(minutes) })),
  };
}

/** How a day is colored (UI §6.4): 0 for no stream, then 1 to 5 from the least hours to the most. */
export type DayLevel = 0 | 1 | 2 | 3 | 4 | 5;

/** Under 2 hours is 1, under 3 is 2, under 4.5 is 3, under 8 is 4 and 8 or more is 5. */
export function dayLevel(minutes: number): DayLevel {
  if (!(minutes > 0)) return 0;
  if (minutes < 120) return 1;
  if (minutes < 180) return 2;
  if (minutes < 270) return 3;
  if (minutes < 480) return 4;
  return 5;
}

export interface CalendarDay { date: string; day: number; level: DayLevel; streak: boolean; tip: string }
export interface CalendarMonth {
  month: number; label: string; badge: string | null; weeks: (CalendarDay | null)[][];
  /** What the document counts for this month of a year; null for a month's own recap, which has no monthly counts. */
  sessions: number | null; minutes: number | null;
}
export interface CalendarView extends CardBase {
  id: "calendar"; sub: string | null; months: CalendarMonth[]; table: { month: string; sessions: string; hours: string }[] | null;
}

/**
 * A streak is days in a row, so it takes two to be outlined. The Worker's longest streak is one day when the channel never
 * streamed two days running, and that lone day is not 連續開台.
 */
const MIN_RUN_DAYS = 2;

/**
 * 0 for Sunday to 6 for Saturday: where a `YYYY-MM-DD` date falls in a week that starts on Sunday. It is calendar
 * arithmetic on a date, not on an instant, so no time zone is involved.
 */
function sundayIndex(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** A month's days in rows of seven that start on Sunday. The first row and the last are padded with null where the month does not reach. */
function weeksOf(days: CalendarDay[]): (CalendarDay | null)[][] {
  const first = days[0];
  if (!first) return [];
  const cells: (CalendarDay | null)[] = [...new Array<null>(sundayIndex(first.date)).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, (week + 1) * 7));
}

/** The month of a year with the most sessions, and the earlier one on a tie. None when no month has a session. */
function busiestMonthOf(byMonth: [number, number][] | null): { month: number; sessions: number } | null {
  return (byMonth ?? []).reduce<{ month: number; sessions: number } | null>(
    (busiest, [sessions], index) => (sessions > (busiest?.sessions ?? 0) ? { month: index + 1, sessions } : busiest),
    null,
  );
}

/**
 * Twitch is in the data only from `coverage.twitch.from`, so a busiest month on or after that date may owe its lead to it
 * (decision 7). Before it, or when Twitch is covered from the period's first day, there is nothing to explain.
 */
function twitchNote(doc: RecapDocument, busiestMonth: number): string | null {
  const from = doc.coverage.twitch?.from;
  if (!from || from <= doc.period.from) return null;
  return busiestMonth >= Number(from.slice(5, 7)) ? `Twitch 從 ${monthDay(from)} 起才算進來。` : null;
}

/** The sentences one after the other, or null when there are none. */
const sentences = (parts: (string | null)[]): string | null => parts.filter((part) => part !== null).join("") || null;

/**
 * The longest streak is the headline from 3 days on. Below that a year names its busiest month and says the days in the
 * line under it, and a month just says the days (UI §6.4, §10). Months come from the dates `dayMinutes` runs over,
 * which start at the period's first day.
 */
export function calendarView(ctx: RecapContext): CalendarView {
  const { doc } = ctx;
  const { calendar } = doc;
  if (!calendar) throw new Error("recap card calendar has no data");
  const words = periodWords(doc.period);
  const { streak, byMonth } = calendar;
  const outlineStreak = streak.days >= MIN_RUN_DAYS;

  const daysByMonth = new Map<string, CalendarDay[]>();
  calendar.dayMinutes.forEach((minutes, offset) => {
    const date = shiftDayKey(doc.period.from, offset);
    const day: CalendarDay = {
      date, day: Number(date.slice(8)), level: dayLevel(minutes),
      streak: outlineStreak && date >= streak.from && date <= streak.to,
      tip: `${monthDayWeekday(date)}· ${minutes > 0 ? `${formatHours1(minutes)} 小時` : "沒開台"}`,
    };
    const key = date.slice(0, 7);
    const days = daysByMonth.get(key);
    if (days) days.push(day);
    else daysByMonth.set(key, [day]);
  });

  const busiest = busiestMonthOf(byMonth);
  const months = [...daysByMonth].map(([key, days]): CalendarMonth => {
    const month = Number(key.slice(5));
    const counts = byMonth?.[month - 1];
    return {
      month, label: `${month} 月`, badge: busiest?.month === month ? `${formatCount(busiest.sessions)} 場` : null,
      weeks: weeksOf(days), sessions: counts?.[0] ?? null, minutes: counts?.[1] ?? null,
    };
  });

  const busiestClaim = busiest ? `${busiest.month} 月開得最多，有 ${formatCount(busiest.sessions)} 場` : null;
  const note = busiest ? twitchNote(doc, busiest.month) : null;
  const activeDays = `${words.span}有 ${formatCount(doc.totals.activeDays)} 天開台`;
  let headline: string;
  let sub: string | null;
  if (streak.days >= STREAK_HEADLINE_MIN_DAYS) {
    headline = `最長連續開了 ${formatCount(streak.days)} 天`;
    sub = sentences([`${monthDay(streak.from)} 到 ${monthDay(streak.to)} 天天開台。`, busiestClaim && `${busiestClaim}。`, note]);
  } else if (busiestClaim) {
    headline = busiestClaim;
    sub = sentences([`${activeDays}。`, note]);
  } else {
    headline = `${words.monthWord ?? words.span}有 ${formatCount(doc.totals.activeDays)} 天開台`;
    sub = null;
  }

  return {
    id: "calendar", label: words.isMonth ? "月曆" : "年曆", headline, shareLine: headline, sub, months,
    table: byMonth
      ? byMonth.map(([sessions, minutes], index) => ({
        month: `${index + 1} 月`, sessions: `${formatCount(sessions)} 場`, hours: totalHours(minutes),
      }))
      : null,
  };
}

export interface RecordRow { kind: "longest" | "busiestDay" | "latestSignOff"; title: string; value: string; detail: string; link: StreamLink | null }
export interface RecordsView extends CardBase { id: "records"; rows: RecordRow[] }

/** 「8/15（六）19:00 開台〈【耐久】唱到天亮〉」: when the stream began (Taipei time) and what it was called. */
const beganAt = (item: StreamItem): string => `${item.when} 開台〈${item.title}〉`;

/**
 * Three rows that each stand alone (UI §6.5): the longest stream, the day with the most hours, and the latest sign-off,
 * which a channel may have none of. The day's row says it is that day's streams added up, since it can pass 24 hours. It
 * is left out when it would only repeat the first row: one stream that day, which is the longest.
 */
export function recordsView(ctx: RecapContext): RecordsView {
  const { doc } = ctx;
  const { records } = doc;
  if (!records) throw new Error("recap card records has no data");
  const { longest, busiestDay, latestSignOff } = records;
  const twitchUrl = doc.channel.twitchUrl;
  const longestItem = streamItem(longest, twitchUrl);
  const rows: RecordRow[] = [
    { kind: "longest", title: "最長的一場", value: longestItem.length, detail: beganAt(longestItem), link: longestItem.link },
  ];
  const repeatsLongest = busiestDay.sessions === 1 && busiestDay.date === taipeiDate(longest.start) && busiestDay.minutes === longest.minutes;
  if (!repeatsLongest) {
    rows.push({
      kind: "busiestDay", title: "播最久的一天", value: `${formatHours1(busiestDay.minutes)} 小時`,
      detail: `${monthDayWeekday(busiestDay.date)}開的 ${formatCount(busiestDay.sessions)} 場加起來`, link: null,
    });
  }
  if (latestSignOff) {
    const item = streamItem(latestSignOff, twitchUrl);
    rows.push({ kind: "latestSignOff", title: "最晚收播", value: spokenSignOff(latestSignOff), detail: beganAt(item), link: item.link });
  }
  return {
    id: "records", label: "紀錄", headline: `${periodWords(doc.period).span}最拚的時候`,
    shareLine: `最長的一場播了 ${longestItem.length}`, rows,
  };
}
