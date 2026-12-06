import { RECAP_RULES, rulesSnapshot } from "./config";
import { hourMs } from "./metrics";
import type { ChannelOverride } from "./overrides";
import { daysInclusive } from "./period";
import type { RecapSession } from "./sessions";
import type { Archetype, Badge, BadgeId, Cadence, Calendar, Crossed, Lifetime, MilestoneEntry, Period, TimeAxis, Totals } from "./types";

/*
 * The two labels a year's recap gives a channel (data doc §6.4). The archetype is a time-of-day
 * axis and a cadence axis, judged only on the stretch where every platform the channel has on
 * file is covered. The badges are measured over the whole period instead: missing data can only
 * make a channel earn fewer of them, never more. Every date is a Taipei date, and `YYYY-MM-DD`
 * dates sort as plain strings.
 */

type Shares = Archetype["evidence"]["shares"];

const DAYS_PER_WEEK = 7;

/** `value` rounded half up to `decimals` decimal places. */
function round(value: number, decimals: number): number {
  const scale = 10 ** decimals;
  return Math.round(value * scale) / scale;
}

/**
 * The stretch an archetype is judged on: from the latest of the period's start, the channel's
 * first session and the date its Twitch history starts, to the earlier of the period's end and
 * `cutoffDate`, the last date with data. Twitch history starts at the channel's own consent, so
 * before that only the YouTube half of what it streamed is on file. `twitchCoveredFrom` is `null`
 * when there is no consent. A start after the end is a window of no days, which is never judged.
 */
export function archetypeWindow(
  period: Period,
  cutoffDate: string,
  firstSessionDate: string,
  twitchCoveredFrom: string | null,
): { from: string; to: string } {
  const starts = [period.from, firstSessionDate, twitchCoveredFrom ?? period.from];
  return {
    from: starts.reduce((latest, date) => (date > latest ? date : latest)),
    to: cutoffDate < period.to ? cutoffDate : period.to,
  };
}

/** The first band, in the order the rules check them, whose share reaches its threshold; `allday` when none does. */
export function timeAxis(shares: Shares): TimeAxis {
  for (const band of RECAP_RULES.timeAxisOrder) {
    if (shares[band] >= RECAP_RULES.archetype.time[band]) return band;
  }
  return "allday";
}

/** `high` when `perWeek` sessions a week reach the threshold for it, else `steady` when they reach that one, else `casual`. */
export function cadenceAxis(perWeek: number): Cadence {
  const { high, steady } = RECAP_RULES.archetype.cadence;
  if (perWeek >= high) return "high";
  if (perWeek >= steady) return "steady";
  return "casual";
}

/**
 * The share of the sessions' live time that falls in each time band, unrounded because the labels
 * are chosen from it. Time is the integer milliseconds `hourMs` cuts at every clock hour, not the
 * rounded minutes of `rhythm.byHour`. `sessions` must have some time.
 */
function sharesOf(sessions: RecapSession[]): Shares {
  const hours = hourMs(sessions);
  const totalMs = hours.reduce((sum, ms) => sum + ms, 0);
  const shareOf = (band: keyof Shares): number => {
    const bandHours: readonly number[] = RECAP_RULES.bands[band];
    return bandHours.reduce((sum, hour) => sum + (hours[hour] ?? 0), 0) / totalMs;
  };
  return { morning: shareOf("morning"), afternoon: shareOf("afternoon"), prime: shareOf("prime"), night: shareOf("night") };
}

/**
 * A channel's archetype, or `null` when it is not judged: the operator turned it off, the window
 * is shorter than the rules' minimum days, or it holds fewer than their minimum sessions. An
 * override that sets a label does not make an unjudged window judged.
 *
 * `windowSessions` are the sessions that start inside `window`, which the caller picks.
 * `karaokeShare` is the karaoke sessions over all sessions of the whole period, not of the window.
 * The labels are chosen from the unrounded shares and sessions per week, and those are rounded
 * afterwards for the evidence. An override sets the time label, the cadence label, or both; the
 * evidence stays what was measured. `overridden` says whether the operator set a label.
 */
export function archetypeOf(
  windowSessions: RecapSession[],
  window: { from: string; to: string },
  karaokeShare: number,
  override?: ChannelOverride,
): Archetype | null {
  const labelOverride = override?.archetype;
  if (labelOverride === "off") return null;
  const { minDays, minSessions, karaokeShare: flavorMinShare } = RECAP_RULES.archetype;
  const days = daysInclusive(window.from, window.to);
  if (days < minDays || windowSessions.length < minSessions) return null;

  const shares = sharesOf(windowSessions);
  const perWeek = windowSessions.length / (days / DAYS_PER_WEEK);
  const { time: forcedTime, cadence: forcedCadence } = labelOverride ?? {};
  const { time: timeRules, cadence: cadenceRules } = rulesSnapshot().archetype;
  return {
    time: forcedTime ?? timeAxis(shares),
    cadence: forcedCadence ?? cadenceAxis(perWeek),
    flavor: (override?.karaokeFlavor ?? karaokeShare >= flavorMinShare) ? "karaoke" : null,
    overridden: forcedTime !== undefined || forcedCadence !== undefined,
    window: { from: window.from, to: window.to },
    evidence: {
      shares: { morning: round(shares.morning, 3), afternoon: round(shares.afternoon, 3), prime: round(shares.prime, 3), night: round(shares.night, 3) },
      sessions: windowSessions.length,
      sessionsPerWeek: round(perWeek, 2),
    },
    rules: { time: timeRules, cadence: cadenceRules },
  };
}

/** What `badgesOf` reads: blocks the period already has, so nothing is measured twice. */
export interface BadgeInputs {
  totals: Totals;
  streak: Calendar["streak"];
  longestMinutes: number;
  milestones: MilestoneEntry[];
  lifetime: Lifetime;
  newYear: boolean;
}

/** A badge earned by reaching counts: its tier is how many of the ascending `thresholds` `value` has reached, and `value` is the count itself. */
function counted(id: BadgeId, value: number, thresholds: readonly number[]): Badge {
  return { id, tier: thresholds.filter((threshold) => value >= threshold).length, value, from: null, to: null };
}

/**
 * A lifetime badge: the highest threshold of one kind that the period crossed, dated by the day it
 * was crossed. The tier is that threshold's place in the full list of `thresholds`, counting from 1.
 */
function crossedBadge(id: BadgeId, kind: Crossed["kind"], thresholds: readonly number[], crossed: Crossed[]): Badge {
  let top: Crossed | undefined;
  for (const entry of crossed) {
    if (entry.kind === kind && (!top || entry.value > top.value)) top = entry;
  }
  return { id, tier: top ? thresholds.indexOf(top.value) + 1 : 0, value: top?.value ?? null, from: top?.date ?? null, to: top?.date ?? null };
}

/**
 * The badges a period earned (data doc §6.4), in `BadgeId` order, measured over the whole period.
 *
 * An anniversary badge needs an anniversary entry with a stream that day, the first one if there
 * are several; its value is that entry's years. A debut badge needs only a debut entry, with or
 * without a stream. A debut never earns the anniversary badge.
 */
export function badgesOf({ totals, streak, longestMinutes, milestones, lifetime, newYear }: BadgeInputs): Badge[] {
  const rules = RECAP_RULES.badges;
  const anniversary = milestones.find((entry) => entry.type === "anniversary" && entry.stream !== null);
  const debut = milestones.find((entry) => entry.type === "debut");
  const candidates: Badge[] = [
    counted("hours", Math.floor(totals.minutes / 60), rules.hours),
    counted("activeDays", totals.activeDays, rules.activeDays),
    { ...counted("streak", streak.days, rules.streak), from: streak.from, to: streak.to },
    counted("marathon", longestMinutes, [rules.marathonHours * 60]), // the rules say hours, the session's length is in minutes
    counted("karaoke", totals.karaokeSessions, rules.karaoke),
    counted("dualPlatform", Math.min(totals.byPlatform.youtube.sessions, totals.byPlatform.twitch.sessions), [rules.dualPlatformSessions]),
    { id: "anniversary", tier: anniversary ? 1 : 0, value: anniversary?.years ?? null, from: anniversary?.date ?? null, to: anniversary?.date ?? null },
    { id: "newYear", tier: newYear ? 1 : 0, value: null, from: null, to: null },
    { id: "debut", tier: debut ? 1 : 0, value: null, from: debut?.date ?? null, to: debut?.date ?? null },
    crossedBadge("lifetimeSessions", "sessions", RECAP_RULES.lifetime.sessions, lifetime.crossed),
    crossedBadge("lifetimeHours", "hours", RECAP_RULES.lifetime.hours, lifetime.crossed),
  ];
  return candidates.filter((badge) => badge.tier >= 1);
}
