import { describe, expect, it } from "vitest";
import { archetypeOf, archetypeWindow, badgesOf, cadenceAxis, timeAxis, type BadgeInputs } from "../src/recap/labels";
import { streamRef } from "../src/recap/metrics";
import type { ChannelOverride } from "../src/recap/overrides";
import { parsePeriodId } from "../src/recap/period";
import { buildSessions } from "../src/recap/sessions";
import type { BadgeId, Crossed, MilestoneEntry, StreamRef, Totals } from "../src/recap/types";
import { addDays } from "../src/time";
import { rec } from "./recap-helpers";

const y2026 = parsePeriodId("2026");
const daily = (n: number, hour = "19:00") => buildSessions(Array.from({ length: n }, (_, i) => rec(`s${i}`, `${addDays("2026-10-01", i)} ${hour}`, 120)));
const ref = streamRef(buildSessions([rec("x", "2026-08-20 21:00", 60)])[0]!);
/** 2026-10-01 to 2026-11-25: 56 days, the shortest window that can be judged. */
const eightWeeks = { from: "2026-10-01", to: "2026-11-25" };

describe("archetypeWindow", () => {
  it("the window starts at the latest of period start, first session and Twitch coverage, and ends at the cutoff", () => {
    expect(archetypeWindow(y2026, "2026-12-06", "2023-08-20", "2026-10-01")).toEqual({ from: "2026-10-01", to: "2026-12-06" });
    expect(archetypeWindow(y2026, "2027-01-04", "2026-03-02", null)).toEqual({ from: "2026-03-02", to: "2026-12-31" });
  });

  it("any one of the three can set the start, and the earlier of the cutoff and the period's end sets the end", () => {
    expect(archetypeWindow(y2026, "2026-12-06", "2023-08-20", null)).toEqual({ from: "2026-01-01", to: "2026-12-06" }); // the period's start
    expect(archetypeWindow(y2026, "2026-12-06", "2023-08-20", "2025-11-01")).toEqual({ from: "2026-01-01", to: "2026-12-06" }); // the period's start, with the history and the consent both before it
    expect(archetypeWindow(y2026, "2026-12-06", "2026-03-02", "2025-11-01")).toEqual({ from: "2026-03-02", to: "2026-12-06" }); // the first session, after an earlier consent
    expect(archetypeWindow(y2026, "2026-12-06", "2026-03-02", "2026-10-01")).toEqual({ from: "2026-10-01", to: "2026-12-06" }); // the consent
    expect(archetypeWindow(y2026, "2026-12-31", "2026-03-02", null).to).toBe("2026-12-31"); // the cutoff is the period's last day
    expect(archetypeWindow(y2026, "2027-01-01", "2026-03-02", null).to).toBe("2026-12-31"); // the day after is already the next year
  });
});

describe("the axes", () => {
  it("axes check their thresholds in order", () => {
    expect(timeAxis({ morning: 0.15, afternoon: 0, prime: 0.45, night: 0.4 })).toBe("morning");
    expect(timeAxis({ morning: 0.149, afternoon: 0.36, prime: 0.141, night: 0.35 })).toBe("night");
    expect(timeAxis({ morning: 0, afternoon: 0.35, prime: 0.65, night: 0 })).toBe("afternoon");
    expect(timeAxis({ morning: 0, afternoon: 0.3, prime: 0.5, night: 0.2 })).toBe("prime");
    expect(timeAxis({ morning: 0.1, afternoon: 0.3, prime: 0.4, night: 0.2 })).toBe("allday");
    expect([cadenceAxis(5), cadenceAxis(4.99), cadenceAxis(3), cadenceAxis(2.99)]).toEqual(["high", "steady", "steady", "casual"]);
  });

  it("a share just under its threshold does not count, for every band", () => {
    expect(timeAxis({ morning: 0.1499, afternoon: 0.3499, prime: 0.4999, night: 0.3499 })).toBe("allday");
  });
});

describe("archetypeOf", () => {
  it("needs 56 days and 20 sessions", () => {
    const twenty = daily(20);
    expect(archetypeOf(twenty, { from: "2026-10-01", to: "2026-11-25" }, 0, undefined)).not.toBeNull();
    expect(archetypeOf(twenty, { from: "2026-10-01", to: "2026-11-24" }, 0, undefined)).toBeNull();
    expect(archetypeOf(twenty.slice(1), { from: "2026-10-01", to: "2026-11-25" }, 0, undefined)).toBeNull();
  });

  it("an override cannot make a window judgeable, and a window that ends before it starts is not", () => {
    const twenty = daily(20);
    expect(archetypeOf(twenty.slice(1), eightWeeks, 0, { archetype: { time: "night" } })).toBeNull();
    expect(archetypeOf(twenty, { from: "2026-10-01", to: "2026-11-24" }, 0, { archetype: { cadence: "high" } })).toBeNull();
    expect(archetypeOf(twenty, { from: "2026-11-25", to: "2026-10-01" }, 0, undefined)).toBeNull();
  });

  it("labels, evidence, flavor and overrides", () => {
    const s = daily(40); // 19:00–21:00, all prime
    const w = { from: "2026-10-01", to: "2026-11-25" };
    expect(archetypeOf(s, w, 0.4, undefined)).toEqual({ time: "prime", cadence: "high", flavor: "karaoke", overridden: false, window: w,
      evidence: { shares: { morning: 0, afternoon: 0, prime: 1, night: 0 }, sessions: 40, sessionsPerWeek: 5 },
      rules: { time: { morning: 0.15, night: 0.35, afternoon: 0.35, prime: 0.5 }, cadence: { steady: 3, high: 5 } } });
    expect(archetypeOf(s, w, 0.375, undefined)!.flavor).toBeNull();
    expect(archetypeOf(s, w, 0.4, { karaokeFlavor: false })!.flavor).toBeNull();
    expect(archetypeOf(s, w, 0.4, { archetype: { time: "night" } })).toMatchObject({ time: "night", cadence: "high", overridden: true });
    expect(archetypeOf(s, w, 0.4, { archetype: "off" })).toBeNull();
  });

  it("the karaoke flavor is a share of 0.4 or more, unless the operator says otherwise", () => {
    const s = daily(40);
    const flavor = (share: number, override?: ChannelOverride) => archetypeOf(s, eightWeeks, share, override)!.flavor;
    expect([flavor(0.4), flavor(0.399), flavor(0), flavor(1)]).toEqual(["karaoke", null, null, "karaoke"]);
    expect([flavor(0, { karaokeFlavor: true }), flavor(1, { karaokeFlavor: false })]).toEqual(["karaoke", null]);
  });

  it("an override of one axis leaves the other to the rules, and only an axis override marks the label as overridden", () => {
    const s = daily(40);
    const measured = archetypeOf(s, eightWeeks, 0.4, undefined)!;
    expect(archetypeOf(s, eightWeeks, 0.4, { archetype: { cadence: "casual" } })).toMatchObject({ time: "prime", cadence: "casual", overridden: true });
    expect(archetypeOf(s, eightWeeks, 0.4, { archetype: { time: "morning", cadence: "steady" } })).toMatchObject({ time: "morning", cadence: "steady", overridden: true });
    expect(archetypeOf(s, eightWeeks, 0.4, { archetype: {} })).toEqual(measured);
    expect(archetypeOf(s, eightWeeks, 0.4, {})).toEqual(measured);
    expect(archetypeOf(s, eightWeeks, 0, { karaokeFlavor: true })).toMatchObject({ flavor: "karaoke", overridden: false });
    // The evidence is still what was measured, so a card can show it next to the label that was set.
    expect(archetypeOf(s, eightWeeks, 0.4, { archetype: { time: "night", cadence: "casual" } })!.evidence).toEqual(measured.evidence);
  });

  it("every clock hour falls in the band the spec gives it: morning 05–12, afternoon 12–18, prime 18–23, night 23–05", () => {
    const bandOf = (hour: number) => (hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 18 ? "afternoon" : hour >= 18 && hour < 23 ? "prime" : "night");
    for (let hour = 0; hour < 24; hour++) {
      const at = `${String(hour).padStart(2, "0")}:00`;
      const sessions = buildSessions(Array.from({ length: 20 }, (_, i) => rec(`h${hour}-${i}`, `${addDays("2026-10-01", i)} ${at}`, 60)));
      expect(archetypeOf(sessions, eightWeeks, 0)!.evidence.shares, at).toEqual({ morning: 0, afternoon: 0, prime: 0, night: 0, [bandOf(hour)]: 1 });
    }
  });

  it("time is cut at the hour, so a session that crosses a band boundary is shared between the two bands", () => {
    // 22:30 to 23:30: half an hour in prime (22:00–23:00) and half in night (23:00–24:00).
    const sessions = buildSessions(Array.from({ length: 20 }, (_, i) => rec(`s${i}`, `${addDays("2026-10-01", i)} 22:30`, 60)));
    const archetype = archetypeOf(sessions, eightWeeks, 0)!;
    expect(archetype.evidence.shares).toEqual({ morning: 0, afternoon: 0, prime: 0.5, night: 0.5 });
    expect(archetype.time).toBe("night"); // prime also reaches its 0.5, but night is checked first and needs only 0.35
  });

  it("a share that reaches its threshold exactly counts", () => {
    // Twenty one-hour sessions, a day apart; each count is how many start in that band (08:00, 14:00, 20:00 or 01:00).
    const starts = { morning: "08:00", afternoon: "14:00", prime: "20:00", night: "01:00" } as const;
    const timeOf = (counts: Partial<Record<keyof typeof starts, number>>) => {
      const bands = (Object.keys(starts) as (keyof typeof starts)[]).flatMap((band) => Array.from({ length: counts[band] ?? 0 }, () => starts[band]));
      expect(bands).toHaveLength(20);
      return archetypeOf(buildSessions(bands.map((at, i) => rec(`m${i}`, `${addDays("2026-10-01", i)} ${at}`, 60))), eightWeeks, 0)!.time;
    };
    expect(timeOf({ morning: 3, prime: 17 })).toBe("morning"); // 0.15
    expect(timeOf({ morning: 2, prime: 18 })).toBe("prime"); // 0.10
    expect(timeOf({ night: 7, prime: 13 })).toBe("night"); // 0.35
    expect(timeOf({ night: 6, prime: 14 })).toBe("prime"); // 0.30
    expect(timeOf({ afternoon: 7, prime: 13 })).toBe("afternoon"); // 0.35
    expect(timeOf({ prime: 10, afternoon: 6, night: 4 })).toBe("prime"); // 0.50
    expect(timeOf({ prime: 9, afternoon: 6, night: 5 })).toBe("allday"); // 0.45, 0.30 and 0.25
  });

  it("sessions per week are the sessions over the window's weeks", () => {
    const cadenceOf = (sessions: number, days: number) => {
      const { cadence, evidence } = archetypeOf(daily(sessions), { from: "2026-10-01", to: addDays("2026-10-01", days - 1) }, 0)!;
      return [cadence, evidence.sessionsPerWeek];
    };
    expect(cadenceOf(20, 56)).toEqual(["casual", 2.5]);
    expect(cadenceOf(24, 56)).toEqual(["steady", 3]);
    expect(cadenceOf(39, 56)).toEqual(["steady", 4.88]); // 4.875
    expect(cadenceOf(40, 56)).toEqual(["high", 5]);
    expect(cadenceOf(40, 70)).toEqual(["steady", 4]); // the same sessions over a longer window
  });

  it("the labels come from the unrounded values, which are rounded only for the evidence", () => {
    // One 334-minute session at 06:00 and nineteen of 100 minutes at 19:00: morning is 334 / 2234 = 0.14951.
    const mostlyPrime = buildSessions([
      rec("m", "2026-10-01 06:00", 334),
      ...Array.from({ length: 19 }, (_, i) => rec(`p${i}`, `${addDays("2026-10-02", i)} 19:00`, 100)),
    ]);
    const archetype = archetypeOf(mostlyPrime, eightWeeks, 0)!;
    expect(archetype.evidence.shares).toEqual({ morning: 0.15, afternoon: 0, prime: 0.85, night: 0 }); // prints as 0.15
    expect(archetype.time).toBe("prime"); // but 0.14951 is under 0.15

    // 86 sessions in 201 days are 2.995 a week, which prints as 3 and is still casual; 147 in 206 days are 4.995, printed 5 and still steady.
    const casual = archetypeOf(daily(86), { from: "2026-10-01", to: addDays("2026-10-01", 200) }, 0)!;
    expect([casual.cadence, casual.evidence.sessionsPerWeek]).toEqual(["casual", 3]);
    const steady = archetypeOf(daily(147), { from: "2026-10-01", to: addDays("2026-10-01", 205) }, 0)!;
    expect([steady.cadence, steady.evidence.sessionsPerWeek]).toEqual(["steady", 5]);
  });

  it("the evidence rounds the shares to three decimals and the sessions per week to two", () => {
    // Five sessions each of 30 minutes at 08:00 and 14:00 and of 60 minutes at 20:00 and 01:00, over 60 days:
    // 150, 150, 300 and 300 of 900 minutes, and 20 / (60 / 7) sessions a week.
    const starts = [["08:00", 30], ["14:00", 30], ["20:00", 60], ["01:00", 60]] as const;
    const sessions = buildSessions(starts.flatMap(([at, minutes], band) =>
      Array.from({ length: 5 }, (_, i) => rec(`b${band}-${i}`, `${addDays("2026-10-01", band * 5 + i)} ${at}`, minutes))));
    expect(archetypeOf(sessions, { from: "2026-10-01", to: addDays("2026-10-01", 59) }, 0)!.evidence)
      .toEqual({ shares: { morning: 0.167, afternoon: 0.167, prime: 0.333, night: 0.333 }, sessions: 20, sessionsPerWeek: 2.33 });
  });

  it("builds the shares from milliseconds, not from the minutes rhythm.byHour rounds to", () => {
    // One session of 59.6 minutes at 08:00 and nineteen of 340 minutes in all at 20:00: morning is 59.6 / 399.6 = 0.14915.
    // Rounded to whole minutes an hour, as byHour does, it would be 60 / 400 = 0.15, which is morning.
    const sessions = buildSessions([
      rec("m", "2026-10-01 08:00", 59.6),
      ...Array.from({ length: 18 }, (_, i) => rec(`p${i}`, `${addDays("2026-10-02", i)} 20:00`, 18)),
      rec("q", "2026-10-20 20:00", 16),
    ]);
    const archetype = archetypeOf(sessions, eightWeeks, 0)!;
    expect(archetype.evidence.shares.morning).toBe(0.149);
    expect(archetype.time).toBe("prime");
  });

  it("copies the rules from the config, so changing one archetype cannot change the next", () => {
    const first = archetypeOf(daily(40), eightWeeks, 0)!;
    first.rules.time.morning = 0.99;
    first.rules.cadence.high = 99;
    expect(archetypeOf(daily(40), eightWeeks, 0)!.rules).toEqual({ time: { morning: 0.15, night: 0.35, afternoon: 0.35, prime: 0.5 }, cadence: { steady: 3, high: 5 } });
  });
});

/** Inputs that earn nothing: each test changes the one thing it is about. */
const quiet: BadgeInputs = {
  totals: { sessions: 30, minutes: 0, activeDays: 0, premieres: 0, karaokeSessions: 0,
    byPlatform: { youtube: { sessions: 0, minutes: 0 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 } },
  streak: { days: 1, from: "2026-03-02", to: "2026-03-02" }, longestMinutes: 60, milestones: [],
  lifetime: { since: "2026-03-02", sessions: 30, minutes: 0, crossed: [] }, newYear: false,
};
const withTotals = (change: Partial<Totals>): BadgeInputs => ({ ...quiet, totals: { ...quiet.totals, ...change } });
const withPlatforms = (youtube: number, twitch: number): BadgeInputs =>
  withTotals({ byPlatform: { youtube: { sessions: youtube, minutes: 0 }, twitch: { sessions: twitch, minutes: 0 }, bothMinutes: 0 } });
const withMilestones = (milestones: MilestoneEntry[]): BadgeInputs => ({ ...quiet, milestones });
const withCrossed = (...crossed: Crossed[]): BadgeInputs => ({ ...quiet, lifetime: { ...quiet.lifetime, crossed } });
/** `[tier, value]` of one badge, or null when it is not earned. */
const tierAndValue = (id: BadgeId, inputs: BadgeInputs) => {
  const badge = badgesOf(inputs).find((earned) => earned.id === id);
  return badge ? [badge.tier, badge.value] : null;
};
const anniversary = (date: string, years: number, stream: StreamRef | null): MilestoneEntry => ({ type: "anniversary", date, years, stream });
const debut = (date: string, stream: StreamRef | null): MilestoneEntry => ({ type: "debut", date, years: 0, stream });
const crossed = (kind: Crossed["kind"], value: number, date: string): Crossed => ({ kind, value, date, stream: ref });
/**
 * Inputs that earn all eleven badges, listing the milestones and the crossings in the opposite order to the badges. A real
 * channel has a debut or an anniversary in a period, not both; both are here so that every badge is earned at once.
 */
const everything: BadgeInputs = {
  totals: { sessions: 1500, minutes: 5000 * 60, activeDays: 250, premieres: 0, karaokeSessions: 120,
    byPlatform: { youtube: { sessions: 900, minutes: 0 }, twitch: { sessions: 700, minutes: 0 }, bothMinutes: 0 } },
  streak: { days: 25, from: "2026-03-02", to: "2026-03-26" }, longestMinutes: 900,
  milestones: [anniversary("2026-08-20", 3, ref), debut("2026-02-01", null)],
  lifetime: { since: "2023-08-20", sessions: 1500, minutes: 0, crossed: [crossed("hours", 5000, "2026-12-01"), crossed("sessions", 1000, "2026-11-01")] },
  newYear: true,
};

describe("badgesOf", () => {
  it("badges: tiers, values and a fixed order", () => {
    const earned = badgesOf({
      totals: { sessions: 200, minutes: 1000 * 60, activeDays: 150, premieres: 0, karaokeSessions: 50,
        byPlatform: { youtube: { sessions: 20, minutes: 0 }, twitch: { sessions: 20, minutes: 0 }, bothMinutes: 0 } },
      streak: { days: 14, from: "2026-03-02", to: "2026-03-15" }, longestMinutes: 720,
      milestones: [{ type: "anniversary", date: "2026-08-20", years: 3, stream: ref }],
      lifetime: { since: "2023-08-20", sessions: 620, minutes: 0, crossed: [{ kind: "sessions", value: 500, date: "2026-09-24", stream: ref }] },
      newYear: true,
    });
    expect(earned.map((b) => [b.id, b.tier, b.value])).toEqual([
      ["hours", 2, 1000], ["activeDays", 1, 150], ["streak", 2, 14], ["marathon", 1, 720], ["karaoke", 1, 50],
      ["dualPlatform", 1, 20], ["anniversary", 1, 3], ["newYear", 1, null], ["lifetimeSessions", 4, 500],
    ]);
    expect(earned.find((b) => b.id === "streak")).toMatchObject({ from: "2026-03-02", to: "2026-03-15" });
    expect(earned.find((b) => b.id === "anniversary")).toMatchObject({ from: "2026-08-20", to: "2026-08-20" });
    expect(badgesOf({
      totals: { sessions: 30, minutes: 29_999, activeDays: 149, premieres: 0, karaokeSessions: 49,
        byPlatform: { youtube: { sessions: 19, minutes: 0 }, twitch: { sessions: 20, minutes: 0 }, bothMinutes: 0 } },
      streak: { days: 6, from: "2026-03-02", to: "2026-03-07" }, longestMinutes: 719, milestones: [],
      lifetime: { since: "2023-08-20", sessions: 30, minutes: 0, crossed: [] }, newYear: false,
    })).toEqual([]);
  });

  it("hours, active days and streak step up at each of their thresholds, and the value is the count", () => {
    expect([29_999, 30_000, 59_999, 60_000, 90_000].map((minutes) => tierAndValue("hours", withTotals({ minutes }))))
      .toEqual([null, [1, 500], [1, 999], [2, 1000], [2, 1500]]);
    expect([149, 150, 199, 200, 365].map((activeDays) => tierAndValue("activeDays", withTotals({ activeDays }))))
      .toEqual([null, [1, 150], [1, 199], [2, 200], [2, 365]]);
    expect([6, 7, 13, 14, 20, 21, 30].map((days) => tierAndValue("streak", { ...quiet, streak: { days, from: "2026-03-02", to: addDays("2026-03-02", days - 1) } })))
      .toEqual([null, [1, 7], [1, 13], [2, 14], [2, 20], [3, 21], [3, 30]]);
  });

  it("a marathon is one session of 12 hours, and karaoke is 50 or 100 sessions", () => {
    expect([719, 720, 1440].map((longestMinutes) => tierAndValue("marathon", { ...quiet, longestMinutes }))).toEqual([null, [1, 720], [1, 1440]]);
    expect([49, 50, 99, 100, 150].map((karaokeSessions) => tierAndValue("karaoke", withTotals({ karaokeSessions }))))
      .toEqual([null, [1, 50], [1, 99], [2, 100], [2, 150]]);
  });

  it("dual platform is 20 sessions on each platform, and its value is the smaller count", () => {
    expect([[19, 20], [20, 19], [20, 20], [35, 25], [25, 35], [0, 90]].map(([youtube, twitch]) => tierAndValue("dualPlatform", withPlatforms(youtube!, twitch!))))
      .toEqual([null, null, [1, 20], [1, 25], [1, 25], null]);
  });

  it("an anniversary needs a stream that day, a debut does not (ruling R11)", () => {
    // The milestones card still lists an anniversary with no stream, but it earns no badge.
    expect(badgesOf(withMilestones([anniversary("2026-08-20", 3, null)]))).toEqual([]);
    expect(badgesOf(withMilestones([debut("2026-06-01", null)]))).toEqual([{ id: "debut", tier: 1, value: null, from: "2026-06-01", to: "2026-06-01" }]);
    expect(badgesOf(withMilestones([anniversary("2026-08-20", 3, ref)]))).toEqual([{ id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" }]);
  });

  it("a debut earns the debut badge and never the anniversary badge, with a stream or without", () => {
    expect(badgesOf(withMilestones([debut("2026-06-01", ref)])).map((badge) => badge.id)).toEqual(["debut"]);
    expect(badgesOf(withMilestones([debut("2026-06-01", null)])).map((badge) => badge.id)).toEqual(["debut"]);
  });

  it("the anniversary badge takes the years and the date of the first anniversary that has a stream", () => {
    expect(badgesOf(withMilestones([anniversary("2026-03-01", 2, null), anniversary("2026-08-20", 3, ref)])))
      .toEqual([{ id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" }]);
    expect(tierAndValue("anniversary", withMilestones([anniversary("2026-03-01", 2, ref), anniversary("2026-08-20", 3, ref)]))).toEqual([1, 2]);
  });

  it("a lifetime badge takes the highest threshold of its kind the period crossed, with the day it was crossed", () => {
    expect(badgesOf(withCrossed(crossed("sessions", 100, "2026-02-01"), crossed("sessions", 200, "2026-09-10"))))
      .toEqual([{ id: "lifetimeSessions", tier: 2, value: 200, from: "2026-09-10", to: "2026-09-10" }]);
    expect(badgesOf(withCrossed(crossed("hours", 1000, "2026-12-01"), crossed("hours", 500, "2026-04-01"))))
      .toEqual([{ id: "lifetimeHours", tier: 2, value: 1000, from: "2026-12-01", to: "2026-12-01" }]);
  });

  it("a lifetime tier is the threshold's place in its list, counting from 1", () => {
    expect([100, 200, 300, 500, 1000].map((value) => tierAndValue("lifetimeSessions", withCrossed(crossed("sessions", value, "2026-05-05")))))
      .toEqual([[1, 100], [2, 200], [3, 300], [4, 500], [5, 1000]]);
    expect([500, 1000, 2000, 3000, 5000].map((value) => tierAndValue("lifetimeHours", withCrossed(crossed("hours", value, "2026-05-05")))))
      .toEqual([[1, 500], [2, 1000], [3, 2000], [4, 3000], [5, 5000]]);
  });

  it("session crossings and hour crossings earn their own badges", () => {
    expect(badgesOf(withCrossed(crossed("hours", 500, "2026-05-05"))).map((badge) => badge.id)).toEqual(["lifetimeHours"]);
    expect(badgesOf(withCrossed(crossed("sessions", 100, "2026-05-05"))).map((badge) => badge.id)).toEqual(["lifetimeSessions"]);
  });

  it("only a streak and a dated milestone or crossing carry dates; every other badge has none", () => {
    expect(badgesOf(everything).map((badge) => [badge.id, badge.from, badge.to])).toEqual([
      ["hours", null, null], ["activeDays", null, null], ["streak", "2026-03-02", "2026-03-26"], ["marathon", null, null], ["karaoke", null, null],
      ["dualPlatform", null, null], ["anniversary", "2026-08-20", "2026-08-20"], ["newYear", null, null], ["debut", "2026-02-01", "2026-02-01"],
      ["lifetimeSessions", "2026-11-01", "2026-11-01"], ["lifetimeHours", "2026-12-01", "2026-12-01"],
    ]);
  });

  it("keeps the BadgeId order, however the inputs list things", () => {
    expect(badgesOf(everything).map((badge) => badge.id)).toEqual([
      "hours", "activeDays", "streak", "marathon", "karaoke", "dualPlatform", "anniversary", "newYear", "debut", "lifetimeSessions", "lifetimeHours",
    ]);
  });
});
