import { describe, expect, it } from "vitest";
import { EMPTY_OVERRIDES, parseRecapOverrides } from "../src/recap/overrides";
import { buildSessions, classifyAll, sessionsBetween } from "../src/recap/sessions";
import { HOUR, rec, tpe } from "./recap-helpers";

describe("buildSessions", () => {
  it("merges overlapping records and unions their time", () => {
    const [s] = buildSessions([rec("yt", "2026-03-02 20:00", "2026-03-02 22:00"), rec("twitch:1", "2026-03-02 21:30", "2026-03-02 23:00", { platform: "twitch" })]);
    expect(s!.ms).toBe(3 * HOUR);
    expect([...s!.platforms].sort()).toEqual(["twitch", "youtube"]);
    expect(s!.lead.id).toBe("yt");
  });
  it("keeps back-to-back and gapped records apart", () => {
    expect(buildSessions([rec("a", "2026-03-02 20:00", "2026-03-02 21:00"), rec("b", "2026-03-02 21:00", "2026-03-02 22:00")])).toHaveLength(2);
    expect(buildSessions([rec("a", "2026-03-02 20:00", "2026-03-02 21:00"), rec("b", "2026-03-02 21:05", "2026-03-02 22:00")])).toHaveLength(2);
  });
  it("takes the lead from the earliest YouTube record even when Twitch started first", () => {
    const [s] = buildSessions([rec("twitch:1", "2026-03-02 19:00", "2026-03-02 23:00", { platform: "twitch" }), rec("yt", "2026-03-02 20:00", 60)]);
    expect(s!.lead.id).toBe("yt");
    expect(s!.startMs).toBe(tpe("2026-03-02 19:00"));
    expect(s!.ms).toBe(4 * HOUR);
  });
  it("counts a record inside another one once", () => {
    expect(buildSessions([rec("a", "2026-03-02 20:00", 60), rec("b", "2026-03-02 20:30", 15)])[0]!.ms).toBe(HOUR);
  });
  it("keeps the longest end while shorter records start and end inside it", () => {
    // c starts after b has ended but before a has: it joins only if the session still ends with a.
    const [s, ...more] = buildSessions([rec("c", "2026-03-02 22:00", 30), rec("a", "2026-03-02 20:00", 180), rec("b", "2026-03-02 20:30", 30)]);
    expect(more).toEqual([]);
    expect(s!.records.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(s!.startMs).toBe(tpe("2026-03-02 20:00"));
    expect(s!.endMs).toBe(tpe("2026-03-02 23:00"));
    expect(s!.intervals).toEqual([[tpe("2026-03-02 20:00"), tpe("2026-03-02 23:00")]]);
    expect(s!.ms).toBe(3 * HOUR);
  });
  it("leads with the earliest record when there is no YouTube record", () => {
    const [s] = buildSessions([
      rec("twitch:2", "2026-03-02 20:30", 60, { platform: "twitch" }),
      rec("twitch:1", "2026-03-02 20:00", 60, { platform: "twitch" }),
    ]);
    expect(s!.lead.id).toBe("twitch:1");
    expect([...s!.platforms]).toEqual(["twitch"]);
  });
  it("orders records by start, then end, then id, whatever order they arrive in", () => {
    const records = [rec("b", "2026-03-02 20:00", 60), rec("a", "2026-03-02 20:00", 60), rec("c", "2026-03-02 20:00", 30)];
    for (const input of [records, [...records].reverse()]) {
      const [s] = buildSessions(input);
      expect(s!.records.map((r) => r.id)).toEqual(["c", "a", "b"]);
      expect(s!.lead.id).toBe("c");
    }
  });
  it("returns sessions in start order and leaves its input alone", () => {
    const input = [rec("late", "2026-03-05 20:00", 60), rec("early", "2026-03-02 20:00", 60)];
    expect(buildSessions(input).map((s) => s.lead.id)).toEqual(["early", "late"]);
    expect(input.map((r) => r.id)).toEqual(["late", "early"]);
  });
  it("returns no sessions for no records", () => {
    expect(buildSessions([])).toEqual([]);
  });
});

describe("sessionsBetween", () => {
  it("merges the whole history before giving sessions to periods (Review Focus 1)", () => {
    const sessions = buildSessions([rec("a", "2026-12-31 23:00", "2027-01-01 01:30"), rec("twitch:2", "2027-01-01 00:30", "2027-01-01 02:00", { platform: "twitch" })]);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]!.ms).toBe(3 * HOUR);
    expect(sessionsBetween(sessions, "2026-12-01", "2026-12-31")).toHaveLength(1);
    expect(sessionsBetween(sessions, "2027-01-01", "2027-12-31")).toHaveLength(0);
  });
  it("includes both end dates and reads the start date in Taipei time", () => {
    const sessions = buildSessions([
      rec("before", "2026-03-01 22:00", 60),
      rec("first", "2026-03-02 00:30", 60), // 03-01 16:30 UTC, but 03-02 in Taipei
      rec("last", "2026-03-04 23:30", 60), // runs past midnight; the day it started on counts
      rec("after", "2026-03-05 01:00", 60), // 03-04 17:00 UTC, but 03-05 in Taipei
    ]);
    expect(sessionsBetween(sessions, "2026-03-02", "2026-03-04").map((s) => s.lead.id)).toEqual(["first", "last"]);
    expect(sessionsBetween(sessions, "2026-03-04", "2026-03-04").map((s) => s.lead.id)).toEqual(["last"]);
  });
});

describe("classifyAll", () => {
  it("applies the overrides and drops shorts", () => {
    const overrides = parseRecapOverrides({ excludeVideos: ["x"], forceKind: { s: "live" }, channels: {} });
    const out = classifyAll([rec("x", "2026-03-02 20:00", 120), rec("s", "2026-03-03 20:00", 5), rec("p", "2026-03-04 20:00", 20, { title: "MV" }), rec("short", "2026-03-05 20:00", 8), rec("bad", "2026-03-06 20:00", 0), rec("l", "2026-03-07 20:00", 120)], overrides);
    expect(out.live.map((r) => r.id)).toEqual(["s", "l"]);
    expect(out.premieres.map((r) => r.id)).toEqual(["p"]);
    expect(out.anomalies.map((r) => r.id)).toEqual(["bad"]);
  });
  it("keeps the input order, not the order of time", () => {
    const out = classifyAll([rec("late", "2026-03-09 20:00", 120), rec("early", "2026-03-02 20:00", 120), rec("mid", "2026-03-05 20:00", 120)], EMPTY_OVERRIDES);
    expect(out.live.map((r) => r.id)).toEqual(["late", "early", "mid"]);
  });
  it("drops an excluded id before anything else looks at it", () => {
    const overrides = parseRecapOverrides({ excludeVideos: ["forced", "bad"], forceKind: { forced: "live" }, channels: {} });
    const out = classifyAll([rec("forced", "2026-03-02 20:00", 120), rec("bad", "2026-03-03 20:00", 0)], overrides);
    expect(out).toEqual({ live: [], premieres: [], anomalies: [] });
  });
  it("applies a forced kind only to a record that has a length", () => {
    const overrides = parseRecapOverrides({ excludeVideos: [], forceKind: { zero: "live", backwards: "premiere", long: "live" }, channels: {} });
    const out = classifyAll([
      rec("zero", "2026-03-02 20:00", 0),
      rec("backwards", "2026-03-03 20:00", -30),
      rec("long", "2026-03-04 00:00", 25 * 60),
    ], overrides);
    // No time to count, and a negative interval would take time off the totals: still an anomaly.
    expect(out.anomalies.map((r) => r.id)).toEqual(["zero", "backwards"]);
    // The 24-hour rule is an anomaly rule like the others, so a forced kind beats it.
    expect(out.live.map((r) => r.id)).toEqual(["long"]);
    expect(out.premieres).toEqual([]);
  });
});
