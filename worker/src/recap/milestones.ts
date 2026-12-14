import { taipeiDate } from "../time";
import { RECAP_RULES } from "./config";
import { minutesOf, streamRef } from "./metrics";
import { parsePeriodId, periodEndMs } from "./period";
import { isMilestoneTitle } from "./rules";
import { sessionsBetween, type RecapSession } from "./sessions";
import type { ChannelRecapInput, Crossed, Lifetime, MilestoneEntry, Period, StreamRef } from "./types";

/*
 * What a channel's history says about its milestones (data doc §6.2): the debut and anniversaries
 * that fall in a period and the stream that marks each, the lifetime thresholds a period crossed,
 * and whether a stream was live across New Year. Every date is a Taipei date, and `YYYY-MM-DD`
 * dates sort as plain strings.
 */

const HOUR_MS = 60 * 60 * 1000;

/** The calendar year of a `YYYY-MM-DD` date. */
const yearOf = (date: string): number => Number(date.slice(0, 4));

/**
 * The stream that marks a milestone: of the sessions that start on `date`, those with a record
 * titled for an anniversary or a debut if there are any, else all of them. Of those the longest,
 * and the earlier one when two are equally long. `null` when no session starts that day.
 */
function milestoneStream(sessions: RecapSession[], date: string): StreamRef | null {
  const onTheDay = sessionsBetween(sessions, date, date);
  const titled = onTheDay.filter((session) => session.records.some((record) => isMilestoneTitle(record.title)));
  let best: RecapSession | undefined;
  for (const session of titled.length > 0 ? titled : onTheDay) {
    if (!best || session.ms > best.ms || (session.ms === best.ms && session.startMs < best.startMs)) best = session;
  }
  return best ? streamRef(best) : null;
}

/**
 * The debut and the anniversaries dated inside the period, oldest first, each with the stream that
 * marks it. A debut is year 0. An anniversary is the calendar years since the debut's year, and is
 * left out when the channel has no debut on file to count from. A channel has one debut, but if the
 * roster ever left two, the earliest is the one counted from, so the answer does not depend on the
 * order of the rows. Graduations are not milestones here.
 *
 * `periodSessions` are the sessions that start inside the period. The list is empty when nothing
 * falls in the period.
 */
export function milestonesOf(input: ChannelRecapInput, period: Period, periodSessions: RecapSession[]): MilestoneEntry[] {
  const debutYears = input.milestones.filter((milestone) => milestone.type === "debut").map((milestone) => yearOf(milestone.date));
  const debutYear = debutYears.length > 0 ? Math.min(...debutYears) : null;

  const entries: MilestoneEntry[] = [];
  for (const { type, date } of input.milestones) {
    if (type === "graduate" || date < period.from || date > period.to) continue;
    if (type === "debut") {
      entries.push({ type, date, years: 0, stream: milestoneStream(periodSessions, date) });
    } else if (debutYear !== null) {
      entries.push({ type, date, years: yearOf(date) - debutYear, stream: milestoneStream(periodSessions, date) });
    }
  }
  return entries.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * A channel's lifetime up to the end of the period: when its first session started, how many
 * sessions and minutes it has had by then, and the thresholds the period crossed.
 *
 * A threshold is crossed by the first session whose running total reaches it: the total before the
 * session is below it and the total after is at or above it. Only sessions that start inside the
 * period are listed, with the Taipei date they started on, but every earlier session counts toward
 * the totals. `crossed` is empty when the period crossed nothing. Hours are compared in
 * milliseconds, so 499 h 59 min 59 s has not reached 500 h even though it prints as 30,000 minutes.
 * When one session crosses several thresholds they are all listed, the session thresholds before
 * the hour ones.
 *
 * `allSessions` is the channel's whole history in start order, as `buildSessions` returns it, and
 * must not be empty: there is no first session to date a channel with none.
 */
export function lifetimeOf(allSessions: RecapSession[], period: Period): Lifetime {
  const first = allSessions[0];
  if (!first) throw new Error("lifetimeOf needs at least one session");

  const crossed: Crossed[] = [];
  let count = 0;
  let totalMs = 0;
  for (const session of allSessions) {
    const date = taipeiDate(session.startMs);
    if (date > period.to) break; // in start order, so no later session starts inside the period either
    const countBefore = count;
    const msBefore = totalMs;
    count += 1;
    totalMs += session.ms;
    if (date < period.from) continue;

    for (const value of RECAP_RULES.lifetime.sessions) {
      if (countBefore < value && value <= count) crossed.push({ kind: "sessions", value, date, stream: streamRef(session) });
    }
    for (const value of RECAP_RULES.lifetime.hours) {
      const thresholdMs = value * HOUR_MS;
      if (msBefore < thresholdMs && thresholdMs <= totalMs) crossed.push({ kind: "hours", value, date, stream: streamRef(session) });
    }
  }
  return { since: taipeiDate(first.startMs), sessions: count, minutes: minutesOf(totalMs), crossed };
}

/**
 * Whether a stream was live at the first instant of the year after the period's year: some interval
 * of a period session starts before that instant and ends at or after it, so a stream that ends
 * exactly then was live at it. That instant is the end of the real year, not of the period, so a
 * year counted only to an earlier day, such as 11/30, is still judged at the 1/1 after its 12/31.
 * Only a year has a New Year, so a month is always false. `periodSessions` are the sessions that
 * start inside the period.
 */
export function crossesNewYear(periodSessions: RecapSession[], period: Period): boolean {
  if (period.kind !== "year") return false;
  const newYear = periodEndMs(parsePeriodId(period.id));
  return periodSessions.some((session) => session.intervals.some(([from, to]) => from < newYear && newYear <= to));
}
