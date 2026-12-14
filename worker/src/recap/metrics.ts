import { addDays, taipeiDate, taipeiHour, taipeiMidnightMs, taipeiWeekday } from "../time";
import { daysInclusive } from "./period";
import { sessionsBetween, type RecapSession } from "./sessions";
import type { ByPlatform, Calendar, ChannelRecapInput, Coverage, Period, Platforms, Records, Rhythm, StreamRef, Totals } from "./types";

/*
 * The numbers of a recap that come from sessions and the clock (data doc §6.2). Every date and
 * hour is Taipei time. Every minute figure is `minutesOf` of milliseconds that were added up
 * first, so nothing is rounded twice.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const NOON_MS = 12 * HOUR_MS;

/** Only a session that starts at 12:00 or later, or before 05:00, can be the latest sign-off. */
const LATE_START_FROM_HOUR = 12;
const LATE_START_UNTIL_HOUR = 5;

/** Typical start: every start is filed under the nearest :00 or :30. */
const SLOT_MINUTES = 30;
const SLOT_MS = SLOT_MINUTES * MINUTE_MS;
const SLOTS_PER_DAY = 48;
const DAY_MINUTES = 24 * 60;
/** A tie between two times goes to the earlier one counting from 05:00, so 04:30 comes last in a day. */
const TIE_BREAK_FROM_MINUTE = 5 * 60;

const zeros = (length: number): number[] => Array.from({ length }, () => 0);

/** `list[index] += amount`, for an index that is in range. */
function add(list: number[], index: number, amount: number): void {
  list[index] = (list[index] ?? 0) + amount;
}

/**
 * The item with the highest `score`. An exact tie goes to the lower `key`, which is how every
 * record here prefers the earlier one. `items` must not be empty.
 */
function topBy<T>(items: T[], score: (item: T) => number, key: (item: T) => number): T {
  return items.reduce((best, item) =>
    score(item) > score(best) || (score(item) === score(best) && key(item) < key(best)) ? item : best);
}

/** The milliseconds covered by at least one of the intervals: a moment covered twice counts once. */
function unionMs(intervals: [number, number][]): number {
  let total = 0;
  let end = -Infinity;
  for (const [from, to] of [...intervals].sort((a, b) => a[0] - b[0])) {
    if (to > end) {
      total += to - Math.max(from, end);
      end = to;
    }
  }
  return total;
}

/** The later of two `YYYY-MM-DD` dates, which sort as plain strings. */
const later = (a: string, b: string): string => (a > b ? a : b);

/** Whole minutes, rounded half up. */
export function minutesOf(ms: number): number {
  return Math.round(ms / MINUTE_MS);
}

/**
 * A session as the document points to it. The id, platform, title and thumbnail are the lead
 * record's. The start, end and length are the session's own, so a session that began on Twitch
 * keeps its Twitch start next to the YouTube link.
 */
export function streamRef(session: RecapSession): StreamRef {
  const { lead } = session;
  return {
    id: lead.id,
    platform: lead.platform,
    title: lead.title,
    start: new Date(session.startMs).toISOString(),
    end: new Date(session.endMs).toISOString(),
    minutes: minutesOf(session.ms),
    url: lead.platform === "youtube" ? `https://www.youtube.com/watch?v=${lead.id}` : null,
    thumbnail: lead.thumbnail,
  };
}

/**
 * Sessions and minutes on each platform, and the minutes both were live at once. A session counts
 * for every platform it has a record on. A platform's minutes are the union of its own record
 * intervals, so `bothMinutes` is YouTube + Twitch − the time either was live.
 */
export function platformSplit(sessions: RecapSession[]): ByPlatform {
  const youtube: [number, number][] = [];
  const twitch: [number, number][] = [];
  let youtubeSessions = 0;
  let twitchSessions = 0;
  for (const session of sessions) {
    if (session.platforms.has("youtube")) youtubeSessions++;
    if (session.platforms.has("twitch")) twitchSessions++;
    for (const record of session.records) {
      (record.platform === "youtube" ? youtube : twitch).push([record.startMs, record.endMs]);
    }
  }
  const youtubeMs = unionMs(youtube);
  const twitchMs = unionMs(twitch);
  const eitherMs = unionMs([...youtube, ...twitch]);
  return {
    youtube: { sessions: youtubeSessions, minutes: minutesOf(youtubeMs) },
    twitch: { sessions: twitchSessions, minutes: minutesOf(twitchMs) },
    bothMinutes: minutesOf(youtubeMs + twitchMs - eitherMs),
  };
}

export function totalsOf(sessions: RecapSession[], premieres: number, karaokeSessions: number): Totals {
  return {
    sessions: sessions.length,
    minutes: minutesOf(sessions.reduce((total, session) => total + session.ms, 0)),
    activeDays: new Set(sessions.map((session) => taipeiDate(session.startMs))).size,
    premieres,
    karaokeSessions,
    byPlatform: platformSplit(sessions),
  };
}

/**
 * Milliseconds live in each Taipei clock hour, 0 to 23: an interval is cut at every hour boundary
 * and each piece goes to the hour it starts in. 20:00 to 01:00 puts an hour into 20, 21, 22, 23
 * and 0.
 */
export function hourMs(sessions: RecapSession[]): number[] {
  const hours = zeros(24);
  for (const { intervals } of sessions) {
    for (const [from, to] of intervals) {
      // Taipei's offset is a whole number of hours, so an hour boundary in UTC is one in Taipei.
      let at = from;
      while (at < to) {
        const next = Math.min(to, (Math.floor(at / HOUR_MS) + 1) * HOUR_MS);
        add(hours, taipeiHour(at), next - at);
        at = next;
      }
    }
  }
  return hours;
}

/** The time most sessions start at, with how many did and what share of all that is. `sessions` must not be empty. */
function typicalStartOf(sessions: RecapSession[]): Rhythm["typicalStart"] {
  const counts = new Map<number, number>();
  for (const session of sessions) {
    const sinceMidnight = session.startMs - taipeiMidnightMs(taipeiDate(session.startMs));
    // A slot runs from a quarter hour before its time up to, not including, a quarter hour after it,
    // so 21:15 is already 21:30's and 21:14:59 is still 21:00's.
    const slot = Math.floor((sinceMidnight + SLOT_MS / 2) / SLOT_MS) % SLOTS_PER_DAY;
    counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  const best = topBy(
    [...counts].map(([slot, count]) => ({ minute: slot * SLOT_MINUTES, count })),
    ({ count }) => count,
    ({ minute }) => (minute - TIE_BREAK_FROM_MINUTE + DAY_MINUTES) % DAY_MINUTES,
  );
  return {
    time: `${String(Math.floor(best.minute / 60)).padStart(2, "0")}:${String(best.minute % 60).padStart(2, "0")}`,
    sessions: best.count,
    share: Math.round((best.count / sessions.length) * 100) / 100,
  };
}

/**
 * When the channel is live: minutes in each clock hour, how many sessions started on each day of
 * the week (Monday first), and the typical start time. `sessions` must not be empty.
 */
export function rhythmOf(sessions: RecapSession[]): Rhythm {
  if (sessions.length === 0) throw new Error("rhythmOf needs at least one session");
  const byWeekday = zeros(7);
  for (const session of sessions) add(byWeekday, taipeiWeekday(session.startMs), 1);
  return { byHour: hourMs(sessions).map(minutesOf), byWeekday, typicalStart: typicalStartOf(sessions) };
}

/**
 * One entry per date of the period. A session's minutes all go to the date it started on, even if
 * it runs past midnight, so a day can hold more than 24 hours. A session that starts outside the
 * period is not on its calendar. `byMonth` is `[sessions, minutes]` by start month, for a year only,
 * one entry for each month from the year's first to the one it is counted to: twelve for a whole
 * year, eleven for a year counted to 11/30. `streak` is the longest run of dates with a session,
 * the earlier one when two are equally long. The period must have at least one session.
 */
export function calendarOf(sessions: RecapSession[], period: Period): Calendar {
  const days = daysInclusive(period.from, period.to);
  const dayMs = zeros(days);
  // A slot for each month from the period's first to its last. Only a year lists them, but a
  // month's single slot keeps every write below in range.
  const firstMonth = Number(period.from.slice(5, 7));
  const months = Number(period.to.slice(5, 7)) - firstMonth + 1;
  const monthSessions = zeros(months);
  const monthMs = zeros(months);
  const active = new Set<number>(); // the 0-based days that have a session, however short
  for (const session of sessions) {
    const date = taipeiDate(session.startMs);
    if (date < period.from || date > period.to) continue;
    const day = daysInclusive(period.from, date) - 1;
    const month = Number(date.slice(5, 7)) - firstMonth;
    add(dayMs, day, session.ms);
    add(monthSessions, month, 1);
    add(monthMs, month, session.ms);
    active.add(day);
  }

  let streak: Calendar["streak"] | undefined;
  let run = 0;
  for (let day = 0; day < days; day++) {
    run = active.has(day) ? run + 1 : 0;
    if (run > (streak?.days ?? 0)) streak = { days: run, from: addDays(period.from, day - run + 1), to: addDays(period.from, day) };
  }
  if (!streak) throw new Error("calendarOf needs at least one session that starts inside the period");

  return {
    dayMinutes: dayMs.map(minutesOf),
    byMonth: period.kind === "year" ? monthMs.map((ms, month): [number, number] => [monthSessions[month] ?? 0, minutesOf(ms)]) : null,
    streak,
  };
}

/**
 * How far past the noon before it started a session ended. A session that starts from 05:00 to
 * 11:59 is never a late night, however long it runs, so it has none.
 */
function lateness(session: RecapSession): number | null {
  const hour = taipeiHour(session.startMs);
  if (hour >= LATE_START_UNTIL_HOUR && hour < LATE_START_FROM_HOUR) return null;
  const midnight = taipeiMidnightMs(taipeiDate(session.startMs));
  // From noon on it is the noon of the start date; after midnight it is the noon of the day before.
  return session.endMs - (hour >= LATE_START_FROM_HOUR ? midnight + NOON_MS : midnight - NOON_MS);
}

/**
 * The longest session, the day with the most minutes across its sessions (by start date), and the
 * session that ended latest after its noon, which is null when none started late enough. A tie
 * goes to the earlier one. `sessions` must not be empty.
 */
export function recordsOf(sessions: RecapSession[]): Records {
  if (sessions.length === 0) throw new Error("recordsOf needs at least one session");

  const days = new Map<string, { date: string; ms: number; sessions: number }>();
  for (const session of sessions) {
    const date = taipeiDate(session.startMs);
    const day = days.get(date) ?? { date, ms: 0, sessions: 0 };
    day.ms += session.ms;
    day.sessions += 1;
    days.set(date, day);
  }
  const busiest = topBy([...days.values()], (day) => day.ms, (day) => taipeiMidnightMs(day.date));

  const late = sessions.flatMap((session) => {
    const behind = lateness(session);
    return behind === null ? [] : [{ session, lateness: behind }];
  });

  return {
    longest: streamRef(topBy(sessions, (session) => session.ms, (session) => session.startMs)),
    busiestDay: { date: busiest.date, minutes: minutesOf(busiest.ms), sessions: busiest.sessions },
    latestSignOff: late.length > 0 ? streamRef(topBy(late, (entry) => entry.lateness, (entry) => entry.session.startMs).session) : null,
  };
}

/** The platform split of the sessions that start inside `window`, the dates both platforms are covered. */
export function platformsOf(sessions: RecapSession[], window: { from: string; to: string }): Platforms {
  return { window: { from: window.from, to: window.to }, ...platformSplit(sessionsBetween(sessions, window.from, window.to)) };
}

/**
 * From which date each platform has data in this period. YouTube from the later of the period's
 * start and the channel's first session. Twitch from the later of the period's start and the
 * consent date, and not at all when there was no consent by the period's end.
 */
export function coverageOf(input: ChannelRecapInput, period: Period, firstSessionDate: string): Coverage {
  const { coveredFrom, accountKnown } = input.twitch;
  const twitch = coveredFrom !== null && coveredFrom <= period.to ? { from: later(period.from, coveredFrom) } : null;
  return {
    youtube: { from: later(period.from, firstSessionDate) },
    twitch,
    twitchAccountNotCovered: accountKnown && twitch === null,
  };
}
