import type { RecapRulesSnapshot } from "./types";

/** The thresholds the spec fixes (data doc §6.2 and Appendix D). The word lists are in rules.ts. */
export const RECAP_RULES = {
  anomalyMaxMinutes: 1440, premiereMaxMinutes: 30, shortMaxMinutes: 10,
  bands: { morning: [5, 6, 7, 8, 9, 10, 11], afternoon: [12, 13, 14, 15, 16, 17], prime: [18, 19, 20, 21, 22], night: [23, 0, 1, 2, 3, 4] },
  timeAxisOrder: ["morning", "night", "afternoon", "prime"],
  archetype: { time: { morning: 0.15, night: 0.35, afternoon: 0.35, prime: 0.5 }, cadence: { steady: 3, high: 5 }, minDays: 56, minSessions: 20, karaokeShare: 0.4 },
  badges: { hours: [500, 1000], activeDays: [150, 200], streak: [7, 14, 21], marathonHours: 12, karaoke: [50, 100], dualPlatformSessions: 20 },
  lifetime: { sessions: [100, 200, 300, 500, 1000], hours: [500, 1000, 2000, 3000, 5000] },
  series: { minSessions: 10, top: 3 }, categoriesTop: 3,
  cards: { year: { rhythm: 20, calendar: 10, records: 10, platformsEach: 10 }, month: { records: 5 } },
} as const;

export interface RecapSchedule {
  firstYear: number; firstMonth: string; freezeAfterHours: number;
  autoPublishMonthsFrom: string | null; recheckMaxCallsPerRun: number; lockSeconds: number;
  /**
   * The years that may be published while they are still open, each with the last day it is counted to (design
   * 2026-12-14). While such a year is open, every computation counts it from 1 January to that day. The day is the last
   * day of one of the year's months, before December, and that month must be frozen before the year can be published.
   * Keep an entry until its year has frozen. Without it a recompute of the published year counts it whole: after a
   * Twitch withdrawal, that channel's public copy gets the year's running total, December included, at once; after an
   * operator's recompute, the republish is refused, but the whole-year documents stay in D1 for each channel's next
   * sync to publish.
   */
  earlyYears: Readonly<Record<string, string>>;
}
export const RECAP_SCHEDULE: RecapSchedule = {
  firstYear: 2026, firstMonth: "2026-10", freezeAfterHours: 72,
  autoPublishMonthsFrom: "2027-01", recheckMaxCallsPerRun: 200, lockSeconds: 600,
  earlyYears: { "2026": "2026-11-30" },
};

/** The rules `index.json` records for a period, copied so that no caller can change `RECAP_RULES`. */
export function rulesSnapshot(): RecapRulesSnapshot {
  const { archetype, badges, lifetime } = RECAP_RULES;
  return {
    archetype: {
      time: { ...archetype.time }, cadence: { ...archetype.cadence },
      minDays: archetype.minDays, minSessions: archetype.minSessions, karaokeShare: archetype.karaokeShare,
    },
    badges: {
      hours: [...badges.hours], activeDays: [...badges.activeDays], streak: [...badges.streak],
      marathonHours: badges.marathonHours, karaoke: [...badges.karaoke], dualPlatformSessions: badges.dualPlatformSessions,
    },
    lifetime: { sessions: [...lifetime.sessions], hours: [...lifetime.hours] },
  };
}
