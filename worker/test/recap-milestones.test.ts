import { describe, expect, it } from "vitest";
import { streamRef } from "../src/recap/metrics";
import { crossesNewYear, lifetimeOf, milestonesOf } from "../src/recap/milestones";
import { parsePeriodId } from "../src/recap/period";
import { buildSessions } from "../src/recap/sessions";
import type { Period } from "../src/recap/types";
import { addDays } from "../src/time";
import { channelInput, rec } from "./recap-helpers";

const y2026 = parsePeriodId("2026");

/** A channel that debuted on 2023-08-20, so 2026-08-20 is its third anniversary: what the stream-picking tests look at. */
const anniversaryInput = channelInput([], {
  milestones: [{ type: "debut", date: "2023-08-20" }, { type: "anniversary", date: "2026-08-20" }],
});

describe("milestonesOf", () => {
  it("an anniversary picks the titled stream, else the longest, else null", () => {
    const input = channelInput([], { milestones: [{ type: "debut", date: "2023-08-20" }, { type: "anniversary", date: "2026-08-20" }, { type: "graduate", date: "2026-09-01" }] });
    const titled = buildSessions([rec("long", "2026-08-20 13:00", 300), rec("party", "2026-08-20 21:00", 120, { title: "出道3週年記念配信" })]);
    expect(milestonesOf(input, y2026, titled)).toEqual([{ type: "anniversary", date: "2026-08-20", years: 3, stream: expect.objectContaining({ id: "party" }) }]);
    const untitled = buildSessions([rec("long", "2026-08-20 13:00", 300), rec("short", "2026-08-20 21:00", 120)]);
    expect(milestonesOf(input, y2026, untitled)[0]!.stream!.id).toBe("long");
    expect(milestonesOf(input, y2026, [])[0]!.stream).toBeNull();
    expect(milestonesOf(channelInput([], { milestones: [{ type: "debut", date: "2026-06-01" }] }), y2026, []))
      .toEqual([{ type: "debut", date: "2026-06-01", years: 0, stream: null }]);
  });

  it("lists the debut and anniversaries dated inside the period, oldest first, and leaves the input as it was", () => {
    const input = channelInput([], {
      milestones: [
        { type: "anniversary", date: "2026-12-31" }, // the period's last day
        { type: "anniversary", date: "2027-01-01" }, // the day after
        { type: "graduate", date: "2026-09-01" },
        { type: "anniversary", date: "2026-01-01" }, // the period's first day
        { type: "anniversary", date: "2025-12-31" }, // the day before
        { type: "debut", date: "2020-01-01" },       // long before: it only says where the years count from
      ],
    });
    const given = input.milestones.map((milestone) => milestone.date);
    expect(milestonesOf(input, y2026, []).map((entry) => [entry.type, entry.date, entry.years])).toEqual([
      ["anniversary", "2026-01-01", 6], ["anniversary", "2026-12-31", 6],
    ]);
    expect(input.milestones.map((milestone) => milestone.date)).toEqual(given);
  });

  it("a month lists only what falls in it, and nothing to list is an empty list", () => {
    expect(milestonesOf(anniversaryInput, parsePeriodId("2026-08"), []))
      .toEqual([{ type: "anniversary", date: "2026-08-20", years: 3, stream: null }]);
    expect(milestonesOf(anniversaryInput, parsePeriodId("2026-09"), [])).toEqual([]);
    expect(milestonesOf(channelInput([]), y2026, [])).toEqual([]);
  });

  it("skips an anniversary with no debut on file, and counts from the earliest debut when there are two", () => {
    const noDebut = channelInput([], { milestones: [{ type: "anniversary", date: "2026-08-20" }] });
    expect(milestonesOf(noDebut, y2026, [])).toEqual([]);
    const twoDebuts = channelInput([], {
      milestones: [{ type: "debut", date: "2024-05-01" }, { type: "anniversary", date: "2026-05-01" }, { type: "debut", date: "2023-05-01" }],
    });
    expect(milestonesOf(twoDebuts, y2026, []).map((entry) => entry.years)).toEqual([3]);
  });

  it("the stream is the chosen session's reference, and the longest wins, the earlier one when they are equally long", () => {
    const sessions = buildSessions([
      rec("early", "2026-08-20 10:00", 120),
      rec("late", "2026-08-20 21:00", 120),
      rec("tomorrow", "2026-08-21 12:00", 600), // longer, but not that day's
    ]);
    const [entry] = milestonesOf(anniversaryInput, y2026, sessions);
    expect(entry!.stream).toEqual(streamRef(sessions[0]!));
    // The pick does not depend on the order the sessions come in.
    expect(milestonesOf(anniversaryInput, y2026, [...sessions].reverse())[0]!.stream!.id).toBe("early");
  });

  it("among the streams that mention the milestone, the longest wins, then the earlier one", () => {
    const sessions = buildSessions([
      rec("a", "2026-08-20 10:00", 60, { title: "週年" }),
      rec("b", "2026-08-20 14:00", 90, { title: "記念" }),
      rec("c", "2026-08-20 18:00", 90, { title: "Anniversary" }),
      rec("long", "2026-08-20 21:00", 300), // longer than all of them, but says nothing
    ]);
    expect(milestonesOf(anniversaryInput, y2026, sessions)[0]!.stream!.id).toBe("b");
  });

  it("a milestone title on any record of a session counts, not only the lead's", () => {
    const sessions = buildSessions([
      rec("long", "2026-08-20 08:00", 300),
      rec("lead", "2026-08-20 20:00", 120),
      rec("twitch:1", "2026-08-20 21:00", 120, { platform: "twitch", title: "debut記念" }),
    ]);
    expect(sessions).toHaveLength(2); // "long", and one session made of the two records that overlap, led by the YouTube one
    expect(milestonesOf(anniversaryInput, y2026, sessions)[0]!.stream!.id).toBe("lead");
  });

  it("a stream belongs to the day it starts on, by Taipei time", () => {
    const sessions = buildSessions([
      rec("night", "2026-08-19 18:00", "2026-08-20 00:15"), // starts on the 19th, however far it runs into the 20th
      rec("small", "2026-08-20 00:30", 60),                 // 16:30 UTC on the 19th, but the 20th in Taipei
      rec("after", "2026-08-21 00:30", 600),                // 16:30 UTC on the 20th, but the 21st in Taipei
    ]);
    expect(milestonesOf(anniversaryInput, y2026, sessions)[0]!.stream!.id).toBe("small");
    expect(milestonesOf(anniversaryInput, y2026, sessions.slice(0, 1))[0]!.stream).toBeNull();
  });
});

describe("lifetimeOf", () => {
  it("lifetime crossings use the first session that reaches the threshold", () => {
    const history = buildSessions([
      ...Array.from({ length: 99 }, (_, i) => rec(`old${i}`, `${addDays("2025-09-01", i)} 21:00`, 300)), // 99 sessions, 495 h
      rec("hundredth", "2026-01-01 21:00", 60),  // 100 sessions, 496 h
      rec("next", "2026-01-02 20:00", 300),      // 101 sessions, 501 h
    ]);
    const life = lifetimeOf(history, y2026);
    expect([life.since, life.sessions, life.minutes]).toEqual(["2025-09-01", 101, 501 * 60]);
    expect(life.crossed.map((c) => [c.kind, c.value, c.date, c.stream.id])).toEqual([["sessions", 100, "2026-01-01", "hundredth"], ["hours", 500, "2026-01-02", "next"]]);
    expect(lifetimeOf(history, parsePeriodId("2025")).crossed).toEqual([]);
  });

  it("finds every threshold the rules list, in the order they were reached, session thresholds first within one session", () => {
    // 1000 sessions of exactly 5 hours, one a day from 2024-01-01: the n-th session is the n-th and brings the total to 5n hours.
    const sessions = buildSessions(Array.from({ length: 1000 }, (_, i) => rec(`s${i}`, `${addDays("2024-01-01", i)} 12:00`, 300)));
    const day = (i: number) => addDays("2024-01-01", i);
    const reached = (period: string) => lifetimeOf(sessions, parsePeriodId(period)).crossed.map((c) => [c.kind, c.value, c.date]);
    expect(reached("2024")).toEqual([
      ["sessions", 100, day(99)], ["hours", 500, day(99)], ["sessions", 200, day(199)], ["hours", 1000, day(199)], ["sessions", 300, day(299)],
    ]);
    expect(reached("2025")).toEqual([["hours", 2000, day(399)], ["sessions", 500, day(499)], ["hours", 3000, day(599)]]);
    expect(reached("2026")).toEqual([["sessions", 1000, day(999)], ["hours", 5000, day(999)]]);
  });

  it("compares milliseconds with the threshold, not rounded minutes", () => {
    // 99 sessions of 5 h and one of 4 h 59 min 59 s: 100 sessions and 499 h 59 min 59 s, which prints as 30,000 minutes.
    const sessions = buildSessions([
      ...Array.from({ length: 99 }, (_, i) => rec(`s${i}`, `${addDays("2026-01-01", i)} 12:00`, 300)),
      rec("last", "2026-04-10 12:00", "2026-04-10 16:59:59"),
    ]);
    const life = lifetimeOf(sessions, y2026);
    expect([life.sessions, life.minutes]).toEqual([100, 500 * 60]);
    expect(life.crossed.map((c) => [c.kind, c.value])).toEqual([["sessions", 100]]); // 500 hours are a second away
  });

  it("one session can cross several thresholds", () => {
    const life = lifetimeOf(buildSessions([rec("huge", "2026-01-01 00:00", 1100 * 60)]), y2026);
    expect(life.crossed.map((c) => [c.kind, c.value, c.stream.id])).toEqual([["hours", 500, "huge"], ["hours", 1000, "huge"]]);
  });

  it("each crossing carries the reference of the session that made it", () => {
    const sessions = buildSessions(Array.from({ length: 100 }, (_, i) => rec(`s${i}`, `${addDays("2026-01-01", i)} 12:00`, 300)));
    const { crossed } = lifetimeOf(sessions, y2026); // the 100th session brings 100 sessions and 500 h at once
    expect(crossed.map((c) => c.stream)).toEqual([streamRef(sessions[99]!), streamRef(sessions[99]!)]);
  });

  it("counts what started up to the period's last day, and lists only the crossings made inside the period", () => {
    // 100 sessions of 5 h, one a day from 2026-01-01: the 100th, on 2026-04-10, reaches 100 sessions and 500 h.
    const sessions = buildSessions(Array.from({ length: 100 }, (_, i) => rec(`s${i}`, `${addDays("2026-01-01", i)} 12:00`, 300)));
    const through = (id: string) => {
      const life = lifetimeOf(sessions, parsePeriodId(id));
      return [life.sessions, life.minutes, life.crossed.length];
    };
    expect(through("2026-03")).toEqual([90, 90 * 300, 0]);
    expect(through("2026-04")).toEqual([100, 100 * 300, 2]);
    expect(through("2026-05")).toEqual([100, 100 * 300, 0]);
  });

  it("the Taipei date of a session's start says which period counts it", () => {
    // 2027-01-01 00:30 in Taipei is still 2026-12-31 in UTC.
    const sessions = buildSessions([rec("a", "2026-12-31 23:30", 30), rec("b", "2027-01-01 00:30", 30)]);
    expect(lifetimeOf(sessions, y2026)).toMatchObject({ sessions: 1, minutes: 30 });
    expect(lifetimeOf(sessions, parsePeriodId("2027"))).toMatchObject({ sessions: 2, minutes: 60 });
  });

  it("rounds the minutes once, from the milliseconds of all the sessions", () => {
    // Two sessions of 20 min 30 s: 21 + 21 if each were rounded, 41 in all.
    const sessions = buildSessions([rec("a", "2026-03-02 20:00", "2026-03-02 20:20:30"), rec("b", "2026-03-03 20:00", "2026-03-03 20:20:30")]);
    expect(lifetimeOf(sessions, y2026).minutes).toBe(41);
  });

  it("since is the first session ever, even for a period that ends before it", () => {
    const sessions = buildSessions([rec("a", "2026-03-02 20:00", 60), rec("b", "2026-03-03 20:00", 60)]);
    expect(lifetimeOf(sessions, parsePeriodId("2025"))).toEqual({ since: "2026-03-02", sessions: 0, minutes: 0, crossed: [] });
    expect(lifetimeOf(sessions, y2026).since).toBe("2026-03-02");
  });

  it("needs a session to say when the channel began", () => {
    expect(() => lifetimeOf([], y2026)).toThrow("lifetimeOf needs at least one session");
  });
});

describe("crossesNewYear", () => {
  it("New Year means live at the next year's first instant (Review Focus 1)", () => {
    expect(crossesNewYear(buildSessions([rec("a", "2026-12-31 23:00", "2027-01-01 01:00")]), y2026)).toBe(true);
    expect(crossesNewYear(buildSessions([rec("b", "2026-12-31 22:00", "2027-01-01 00:00")]), y2026)).toBe(true);
    expect(crossesNewYear(buildSessions([rec("c", "2026-12-31 20:00", "2026-12-31 23:59")]), y2026)).toBe(false);
  });

  it("is judged to the second: ending on the instant counts, a second short does not", () => {
    expect(crossesNewYear(buildSessions([rec("a", "2026-12-31 20:00", "2026-12-31 23:59:59")]), y2026)).toBe(false);
    expect(crossesNewYear(buildSessions([rec("b", "2026-12-31 20:00", "2027-01-01 00:00:01")]), y2026)).toBe(true);
  });

  it("is only for years", () => {
    const overNewYear = buildSessions([rec("a", "2026-12-31 23:00", "2027-01-01 01:00")]);
    expect(crossesNewYear(overNewYear, y2026)).toBe(true);
    expect(crossesNewYear(overNewYear, parsePeriodId("2026-12"))).toBe(false);
  });

  it("only the end of the year counts: other midnights do not, and one session among many is enough", () => {
    const monthEnd = rec("m", "2026-06-30 23:00", "2026-07-01 01:00");
    expect(crossesNewYear(buildSessions([monthEnd]), y2026)).toBe(false);
    expect(crossesNewYear(buildSessions([monthEnd, rec("n", "2026-09-01 20:00", 60), rec("y", "2026-12-31 23:30", "2027-01-01 00:30")]), y2026)).toBe(true);
    expect(crossesNewYear([], y2026)).toBe(false);
  });

  it("looks at the end of the period's own year", () => {
    const y2027 = parsePeriodId("2027");
    expect(crossesNewYear(buildSessions([rec("a", "2027-01-01 00:00", "2027-01-01 02:00")]), y2027)).toBe(false);
    expect(crossesNewYear(buildSessions([rec("b", "2027-12-31 23:00", "2028-01-01 01:00")]), y2027)).toBe(true);
  });

  it("judges New Year at the end of the real year when the year is counted to an earlier day", () => {
    const early: Period = { id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" };
    // 11/30 23:30 to 12/1 01:00 runs past the day the year is counted to, but not past New Year.
    expect(crossesNewYear(buildSessions([rec("a", "2026-11-30 23:30", "2026-12-01 01:00")]), early)).toBe(false);
    // A stream live at 2027-01-01 00:00 still crosses it.
    // It starts after the counted period on purpose: live at New Year and not at 12/1 00:00, it tells which instant is tested.
    expect(crossesNewYear(buildSessions([rec("b", "2026-12-31 23:30", "2027-01-01 01:00")]), early)).toBe(true);
  });
});
