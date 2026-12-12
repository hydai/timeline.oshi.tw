// The view models of the rhythm card (spec §8.2), the calendar card, which is the stamp card of a month (spec §7.5) and the stamp book of a
// year (spec §8.3), and the two cards that the records card of the document is in the deck: the longest stream and the late night (spec §7.6
// and §7.7). Each holds every string and chart value its card shows, so the page, the share images and the share text cannot disagree. Each
// view narrows `id` to its own card, so a union of views narrows on `view.id`, which `CardBase`'s `DeckCardId` alone cannot do; the calendar card
// has two views, which tell each other apart by their `variant`.
import { STREAK_HEADLINE_MIN_DAYS, TITLE_RULES, TYPICAL_START_MIN_SHARE } from "../config";
import {
  formatCount, formatHours1, hoursPhrase, monthDay, monthDayWeekday, parseClock, signOffLateness, signOffParts, spokenHour, spokenSignOff,
  spokenSlot, taipeiClock, taipeiDate, untilPhrase, weekdayName,
} from "../format";
import type { Calendar, Platform, RecapDocument, Records } from "../types";
import { shiftDayKey } from "../../time";
import { periodWords, streamLink, type CardBase, type RecapContext, type StreamLink } from "./context";

/**
 * The hours a tip or a hidden table gives for some minutes: whole hours (the way every total is written), 「不到 1 小時」
 * under one, and 「0 小時」 for none, which `hoursPhrase` alone would call 「不到 1 小時」.
 */
const totalHours = (minutes: number): string => (minutes > 0 ? hoursPhrase(minutes) : "0 小時");

export interface RhythmView extends CardBase {
  id: "rhythm";
  /** 「2026 年，汐月ミナ最常在」: who, which the time finishes. */
  lead: string;
  /** The VTuber's name, which the lead carries: the card cuts the lead for a name beyond the longest that is published (nameTier). */
  name: string;
  /** The time the card sets large, 「晚上 9 點開台」, or 「晚上 10 點播」 when the starts are scattered. The headline is the sentence, 「最常在晚上 9 點開台」. */
  big: string;
  /** What the alarm clock shows: the time of the headline, whether it is night then (a moon beside the clock, or a sun), and its label. */
  clock: { hour: number; minute: number; night: boolean; ariaLabel: string };
  weekday: string | null;
  bars: { hour: number; minutes: number; tip: string }[];
  peakHour: number; peakNote: string;
  /** What the chart shows, under its axis. */
  caption: "每個小時播了多久（台北時間）";
  /** What the page goes on with after the caption, where a tap on a bar shows its number (UI §6.3). An image has no tap, so it has the caption alone. */
  hint: "，點長條看數字";
  table: { hour: string; hours: string }[];
}

const HOURS_PER_DAY = 24;
/** The Worker counts the day from 05:00 when two start times tie (data §6.2), so the busiest hour does too. */
const DAY_STARTS_AT = 5;
/** The alarm clock has a moon beside it from 18:00 until 05:00, and a sun the rest of the day (spec §8.2). */
const NIGHT_FROM = 18;
const NIGHT_UNTIL = 5;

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
 * `byHour` when the starts are too scattered for it to mean much (decision 8). The card sets it as a lead and the time
 * (spec §8.2), and its alarm clock shows the same time: the typical start as the Worker wrote it, or the busiest hour
 * on the hour.
 */
export function rhythmView(ctx: RecapContext): RhythmView {
  const { doc } = ctx;
  const { rhythm } = doc;
  if (!rhythm) throw new Error("recap card rhythm has no data");
  const words = periodWords(doc.period);
  const byHour = Array.from({ length: HOURS_PER_DAY }, (_, hour) => rhythm.byHour[hour] ?? 0);
  const peakHour = peakHourOf(byHour);
  const start = rhythm.typicalStart.share >= TYPICAL_START_MIN_SHARE ? parseClock(rhythm.typicalStart.time) : null;
  const [clockHour, clockMinute] = start ?? [peakHour, 0];
  const spoken = start ? spokenSlot(rhythm.typicalStart.time) : spokenHour(peakHour);
  const big = start ? `${spoken}開台` : `${spoken}播`;
  const headline = `最常在${big}`;
  return {
    id: "rhythm", label: "作息", headline, shareLine: headline,
    lead: `${words.when}，${doc.channel.displayName}最常在`, name: doc.channel.displayName, big,
    clock: {
      hour: clockHour, minute: clockMinute, night: clockHour >= NIGHT_FROM || clockHour < NIGHT_UNTIL, ariaLabel: `鬧鐘指著${spoken}`,
    },
    weekday: weekdayLine(rhythm.byWeekday, words.span),
    bars: byHour.map((minutes, hour) => ({ hour, minutes, tip: `${clockLabel(hour)}–${clockLabel(hour + 1)}：${totalHours(minutes)}` })),
    peakHour,
    peakNote: `${spokenHour(peakHour)}播最多`,
    caption: "每個小時播了多久（台北時間）",
    hint: "，點長條看數字",
    table: byHour.map((minutes, hour) => ({ hour: clockLabel(hour), hours: totalHours(minutes) })),
  };
}

/**
 * A streak is days in a row, so it takes two to be banded. The Worker's longest streak is one day when the channel never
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
function weeksOf<Day extends { date: string }>(days: Day[]): (Day | null)[][] {
  const first = days[0];
  if (!first) return [];
  const cells: (Day | null)[] = [...new Array<null>(sundayIndex(first.date)).fill(null), ...days];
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

/** One day of a stamp card: streamed (it gets a stamp), in the longest streak (the band runs under it), and the busiest day (the ring is round it). */
export interface StampDay { date: string; day: number; stamped: boolean; streak: boolean; busiest: boolean }

/**
 * A month's calendar as the deck draws it (spec §7.5): a collector's card with a stamp on each day that was streamed. A year's is the stamp book
 * (StampBookView), and the two views of the card tell each other apart by `variant`, while `id` stays the address of the card. A day is stamped,
 * or not: the hours of each day are not on the card, and wait in `table` for a screen reader (§13).
 */
export interface StampsView extends CardBase {
  id: "calendar"; variant: "stamps";
  /** 「11 月，汐月ミナ有」, then the days as the number the card sets large, 「17」, and the unit beside it. */
  lead: string; days: string; unit: "天開台";
  /** 「11/14 到 11/21 連開 8 天」, for the pill, from three days in a row; null under that. */
  streak: string | null;
  /** The title bar of the card, 「汐月ミナ 集點卡」, and the month it is dated, 「2026.11」. `name` is the VTuber's alone: the bar is set by its width. */
  title: string; stamp: string; name: string;
  weeks: (StampDay | null)[][];
  /** The last sentence, 「11/22 播最久，播了 8.0 小時」; null when the month has no records, which also leaves the ring out. */
  busiest: string | null;
  /** What the card is to a screen reader, which reads it as one picture; the hours of each day are in `table`. */
  ariaLabel: string;
  table: { date: string; hours: string }[];
}

/** 「11/22 播最久，播了 8.0 小時」, or 「11/21 播最久，2 場加起來 6.4 小時」 when the day held more than one stream (spec §7.5). */
function busiestSentence({ date, minutes, sessions }: { date: string; minutes: number; sessions: number }): string {
  const hours = `${formatHours1(minutes)} 小時`;
  return sessions === 1 ? `${monthDay(date)} 播最久，播了 ${hours}` : `${monthDay(date)} 播最久，${formatCount(sessions)} 場加起來 ${hours}`;
}

/**
 * What a card of stamps says around its days, in one place, so that every card of stamps says it alike. The lead and the number of days that
 * the card sets large, 「11 月，汐月ミナ有」 「17」 「天開台」, and the sentence that a share says and a screen reader reads for the picture, which
 * names the heading as well: 「11 月有 17 天開台」. The number is the totals' count of the days with a stream. The longest streak on its pill, from
 * three days in a row (`STREAK_HEADLINE_MIN_DAYS`, UI §6.4). The title bar, the name and what the card is, 「汐月ミナ 集點卡」, and the period it
 * is dated, 「2026.11」, with the name alone, which the card sets the bar by. And the busiest day, which `records` names: none without records.
 */
function stampWords(doc: RecapDocument, { streak }: Calendar, label: string) {
  const words = periodWords(doc.period);
  const days = formatCount(doc.totals.activeDays);
  const headline = `${words.when}有 ${days} 天開台`;
  const name = doc.channel.displayName;
  return {
    label, headline, shareLine: headline, ariaLabel: headline,
    lead: `${words.when}，${name}有`, days, unit: "天開台" as const,
    streak: streak.days >= STREAK_HEADLINE_MIN_DAYS ? `${monthDay(streak.from)} 到 ${monthDay(streak.to)} 連開 ${formatCount(streak.days)} 天` : null,
    title: `${name} ${label}`, stamp: words.dotted, name,
    busiest: doc.records ? busiestSentence(doc.records.busiestDay) : null,
  };
}

/**
 * The marks of a day of a card of stamps, a month's or a year's: a stamp when it has minutes (`dayMinutes`), the band of the longest streak once it
 * runs two days or more, and the ring of the busiest day, which `records` names: a period without records rings none.
 */
function dayMarks({ streak }: Calendar, records: Records | null) {
  const banded = streak.days >= MIN_RUN_DAYS;
  const busiest = records?.busiestDay.date ?? null;
  return (date: string, minutes: number) => ({
    stamped: minutes > 0, streak: banded && date >= streak.from && date <= streak.to, busiest: date === busiest,
  });
}

/**
 * The stamp card of a month: a stamp on each day that has minutes, the longest streak banded and on its pill, and the busiest day ringed and
 * said under the card (stampWords, dayMarks). A month without a records block has neither the ring nor the sentence.
 */
export function stampsView(ctx: RecapContext): StampsView {
  const { doc } = ctx;
  const { calendar } = doc;
  if (!calendar) throw new Error("recap card calendar has no data");
  const marks = dayMarks(calendar, doc.records);
  const dates = calendar.dayMinutes.map((_, offset) => shiftDayKey(doc.period.from, offset));
  const days = calendar.dayMinutes.map((minutes, offset): StampDay => {
    const date = dates[offset]!;
    return { date, day: Number(date.slice(8)), ...marks(date, minutes) };
  });
  return {
    id: "calendar", variant: "stamps", ...stampWords(doc, calendar, "集點卡"),
    weeks: weeksOf(days),
    table: calendar.dayMinutes.map((minutes, offset) => ({
      date: monthDayWeekday(dates[offset]!), hours: minutes > 0 ? `${formatHours1(minutes)} 小時` : "沒開台",
    })),
  };
}

/**
 * One day of the stamp book: its date, and its marks as a stamp card's (dayMarks), and whether it is covered: on or after the day from which the
 * channel's streams are counted (`coverage.youtube.from`). A day before it is unknown, which is not a day without a stream, and has no dot.
 */
export interface BookDay { date: string; stamped: boolean; streak: boolean; busiest: boolean; covered: boolean }

/** A month of the stamp book, a row of it: the month, its name, 「1 月」, and its days from the 1st. */
export interface BookRow { month: number; label: string; days: BookDay[] }

/**
 * A year's calendar as the deck draws it (spec §8.3): a collector's book of the year, a row for each month and a dot for each day, stamped when
 * the day was streamed. It says what the stamp card of a month says around its days (stampWords), and under the book the busiest month too, with
 * Twitch's late start where the busiest month may owe its lead to it. The hours are not in the book: each month's streams and hours wait in `table`
 * for a screen reader (§13).
 */
export interface StampBookView extends CardBase {
  id: "calendar"; variant: "book";
  /** 「2026 年，汐月ミナ有」, then the days as the number the card sets large, 「168」, and the unit beside it. */
  lead: string; days: string; unit: "天開台";
  /** 「3/2 到 3/15 連開 14 天」, for the pill, from three days in a row; null under that. */
  streak: string | null;
  /** The title bar of the book, 「汐月ミナ 集點冊」, and the year it is dated, 「2026」. `name` is the VTuber's alone: the bar is set by its width. */
  title: string; stamp: string; name: string;
  /** The months of the year, a row to each. */
  rows: BookRow[];
  /** 「8/15 播最久，2 場加起來 13.2 小時」; null when the year has no records, which also leaves the ring out. */
  busiest: string | null;
  /** 「10 月開得最多，有 22 場。」; null when no month has a stream. */
  month: string | null;
  /** 「Twitch 從 10/1 起才算進來。」 under the busiest month, when Twitch is counted from late in the year and that month is not before it (twitchNote). */
  twitchNote: string | null;
  /** What the book is to a screen reader, which reads it as one picture; each month's streams and hours are in `table`. */
  ariaLabel: string;
  table: { month: string; sessions: string; hours: string }[];
}

/**
 * The stamp book of a year. The days come from the dates that `dayMinutes` runs over, which start at the period's first day, and a row is each
 * month they run through: twelve for a year, which the Worker always runs from 1/1 to 12/31. A day has the marks of a stamp card's day (dayMarks)
 * and is covered from `coverage.youtube.from`. The busiest month is the month with the most sessions (busiestMonthOf), and its sentence has
 * Twitch's late start after it (twitchNote); a document without the months' counts has neither, and an empty table.
 */
export function stampBookView(ctx: RecapContext): StampBookView {
  const { doc } = ctx;
  const { calendar } = doc;
  if (!calendar) throw new Error("recap card calendar has no data");
  const marks = dayMarks(calendar, doc.records);
  const coveredFrom = doc.coverage.youtube.from;
  const rows: BookRow[] = [];
  calendar.dayMinutes.forEach((minutes, offset) => {
    const date = shiftDayKey(doc.period.from, offset);
    const month = Number(date.slice(5, 7));
    let row = rows.at(-1);
    if (row?.month !== month) {
      row = { month, label: `${month} 月`, days: [] };
      rows.push(row);
    }
    row.days.push({ date, ...marks(date, minutes), covered: date >= coveredFrom });
  });
  const busiestMonth = busiestMonthOf(calendar.byMonth);
  return {
    id: "calendar", variant: "book", ...stampWords(doc, calendar, "集點冊"),
    rows,
    month: busiestMonth ? `${busiestMonth.month} 月開得最多，有 ${formatCount(busiestMonth.sessions)} 場。` : null,
    twitchNote: busiestMonth ? twitchNote(doc, busiestMonth.month) : null,
    table: (calendar.byMonth ?? []).map(([sessions, minutes], index) => ({
      month: `${index + 1} 月`, sessions: `${formatCount(sessions)} 場`, hours: totalHours(minutes),
    })),
  };
}

export interface LongestView extends CardBase {
  id: "longest";
  /** 「11 月最長的一場，播了」: the period at the head of the sentence, which the number finishes. */
  lead: string;
  /** The hours of the stream to one decimal, 「8.0」. The unit is the card's own, and the headline has it: 「8.0 小時」. */
  hours: string;
  /**
   * The channel's avatar and name, where the ticket of a stream with no thumbnail (Twitch's among them) draws the avatar, and the initial
   * when that does not load. The share panel fetches the avatar itself and puts what it got in this field, as it does for the cover and
   * the tease; the card draws this one, and `ticket.picture` says only which of the two a ticket wants.
   */
  avatar: string | null;
  name: string;
  ticket: {
    /** The stream's own title, which the card sets in two lines at most. */
    title: string;
    /** 「11/14 19:30 開播，播到隔天 00:42」: Taipei time, with the day written in the end only when it is not the day the stream began. */
    time: string;
    /** 「No.2026-11-14」: the Taipei date the stream began, which numbers the ticket. */
    no: string;
    picture: { src: string | null; kind: "thumbnail" | "avatar" };
    platform: Platform;
    link: StreamLink | null;
  };
}

/**
 * The longest stream of the period (spec §7.6): the hours it ran, and the stream as a ticket, with its thumbnail or, for a stream with no
 * thumbnail, the channel's avatar. The ticket is numbered by the day the stream began. It is the first of the two cards that the records
 * card of the document is in the deck, and a period with no records block has none.
 */
export function longestView(ctx: RecapContext): LongestView {
  const { doc } = ctx;
  if (!doc.records) throw new Error("recap card records has no data");
  const { longest } = doc.records;
  const hours = formatHours1(longest.minutes);
  const date = taipeiDate(longest.start);
  const began = date === "" ? "" : `${monthDay(date)} ${taipeiClock(longest.start)} 開播`;
  const thumbnail = longest.thumbnail || null;
  return {
    id: "longest", label: "最長的一場", headline: `${hours} 小時`, shareLine: `最長的一場播了 ${hours} 小時`,
    lead: `${periodWords(doc.period).when}最長的一場，播了`, hours,
    avatar: doc.channel.avatar, name: doc.channel.displayName,
    ticket: {
      title: longest.title,
      time: [began, untilPhrase(longest)].filter((part) => part !== "").join("，"),
      no: date === "" ? "" : `No.${date}`,
      picture: thumbnail ? { src: thumbnail, kind: "thumbnail" } : { src: doc.channel.avatar, kind: "avatar" },
      platform: longest.platform,
      link: streamLink(longest, doc.channel.twitchUrl),
    },
  };
}

export interface NightView extends CardBase {
  id: "night";
  lead: "最晚的一次，播到";
  /** The part of the day the sign-off falls in, which opens the pill: 「隔天半夜」. */
  day: string;
  /** The clock of the sign-off in big figures, on 12 hours: 「4:00」. */
  clock: string;
  /** The stream that signed off then, and when it began: 「11/22 20:00 開播」. */
  title: string;
  began: string;
  /** 「也是 11 月最長的一場」, when the stream is the period's longest too, and null when it is not. */
  sameAsLongest: string | null;
  link: StreamLink | null;
}

/**
 * The latest sign-off of the period, when it was past midnight (spec §7.7, P2): the card is the sky, and says when the stream stopped, in a
 * pill for the part of the day and the big figures of the clock (P4), and which stream it was. A stream signed off past midnight when it
 * did so more than twelve hours after the noon that the Worker counts from (`signOffLateness`), which is none for a stream that has no
 * usable times. A period with no records block, or no latest sign-off, or one that was before midnight, has no card, and this is null.
 */
export function nightView(ctx: RecapContext): NightView | null {
  const { doc } = ctx;
  const { records } = doc;
  const signOff = records?.latestSignOff ?? null;
  if (!records || !signOff || !(signOffLateness(signOff) > TITLE_RULES.midnightLateness)) return null;
  const spoken = spokenSignOff(signOff);
  const { day, clock } = signOffParts(signOff);
  const sameStream = signOff.platform === records.longest.platform && signOff.id === records.longest.id;
  return {
    id: "night", label: "深夜", headline: spoken, shareLine: `最晚播到${spoken}`,
    lead: "最晚的一次，播到", day, clock,
    title: signOff.title, began: `${monthDay(taipeiDate(signOff.start))} ${taipeiClock(signOff.start)} 開播`,
    sameAsLongest: sameStream ? `也是 ${periodWords(doc.period).when}最長的一場` : null,
    link: streamLink(signOff, doc.channel.twitchUrl),
  };
}
