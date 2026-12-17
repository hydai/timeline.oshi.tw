import { describe, expect, it } from "vitest";
import { activeDaysInMonth, careerLength } from "@/lib/vtuber-stats";
import type { Milestone } from "@/lib/types";
import { live, milestone, recent, upcoming } from "./fixtures/timeline";

// The two numbers on a VTuber's page that are worked out from what the page already holds (site redesign §9.2): the days of this month that the VTuber streamed on, and how long
// they have been at it. Times are written in Taipei, as the page reads them.

const END = "2026-12-20T23:00:00+08:00";

describe("activeDaysInMonth", () => {
  const streams = [
    // Two streams on 12/1 are one day.
    recent("c01", "2026-12-01T10:00:00+08:00", "2026-12-01T11:00:00+08:00"),
    recent("c01", "2026-12-01T22:00:00+08:00", "2026-12-01T23:30:00+08:00"),
    // One second before the day turns, and the minute it does: two days.
    recent("c01", "2026-12-03T23:59:59+08:00", "2026-12-04T01:00:00+08:00"),
    recent("c01", "2026-12-04T00:00:00+08:00", "2026-12-04T02:00:00+08:00"),
  ];
  const onAirToday = live("c01", "2026-12-15T20:00:00+08:00");

  it("counts the days on which a live or a past stream of the channel started", () => {
    expect(activeDaysInMonth([...streams, onAirToday], "c01", "2026-12")).toBe(4);
  });

  it("counts none of what has not started, what began in another month, or another channel's", () => {
    const others = [
      upcoming("c01", "2026-12-15T21:00:00+08:00"),
      recent("c01", "2026-11-30T23:00:00+08:00", "2026-11-30T23:50:00+08:00"),
      recent("c02", "2026-12-02T20:00:00+08:00", "2026-12-02T21:00:00+08:00"),
    ];
    expect(activeDaysInMonth([...streams, onAirToday, ...others], "c01", "2026-12")).toBe(4);
  });

  it("does not count a scheduled stream on a day of its own either", () => {
    // Tomorrow has nothing but a stream that is still to come, and it is not a day that they streamed on.
    expect(activeDaysInMonth([...streams, upcoming("c01", "2026-12-16T21:00:00+08:00")], "c01", "2026-12")).toBe(3);
  });

  it("goes by the day in Taipei, at both ends of the month", () => {
    const edges = [
      // 00:30 on the 1st in Taipei is still November in UTC.
      recent("c01", "2026-12-01T00:30:00+08:00", "2026-12-01T01:30:00+08:00"),
      recent("c01", "2026-12-31T23:30:00+08:00", "2027-01-01T00:10:00+08:00"),
      // An hour later it is January in Taipei, and still December in UTC.
      recent("c01", "2027-01-01T00:30:00+08:00", "2027-01-01T01:30:00+08:00"),
    ];
    expect(activeDaysInMonth(edges, "c01", "2026-12")).toBe(2);
    expect(activeDaysInMonth(edges, "c01", "2027-01")).toBe(1);
    expect(activeDaysInMonth(edges, "c01", "2026-11")).toBe(0);
  });

  it("takes the start that was announced for a stream that has no start of its own", () => {
    const unstarted = recent("c01", "2026-12-09T20:00:00+08:00", END, { actualStart: undefined, scheduledStart: "2026-12-09T20:00:00+08:00" });
    expect(activeDaysInMonth([unstarted], "c01", "2026-12")).toBe(1);
    // The start that happened wins over the one that was announced.
    const moved = recent("c01", "2026-12-10T01:00:00+08:00", "2026-12-10T03:00:00+08:00", { scheduledStart: "2026-12-09T22:00:00+08:00" });
    expect(activeDaysInMonth([moved], "c01", "2026-12")).toBe(1);
    expect(activeDaysInMonth([moved, unstarted], "c01", "2026-12")).toBe(2);
  });

  it("puts a stream with no start at all on no day, and counts no milestone", () => {
    const nowhere = recent("c01", "2026-12-09T20:00:00+08:00", END, { actualStart: undefined, scheduledStart: undefined });
    expect(activeDaysInMonth([nowhere, milestone("c01", "2026-12-12")], "c01", "2026-12")).toBe(0);
  });

  it("is 0 when there is nothing to count", () => {
    expect(activeDaysInMonth([], "c01", "2026-12")).toBe(0);
  });
});

describe("careerLength", () => {
  const anniversary = (date: string): Milestone => ({ channelId: "c01", type: "anniversary", date });
  const debut = (date: string): Milestone => ({ channelId: "c01", type: "debut", date });
  const TODAY = "2026-12-15";

  it.each([
    ["2021-08", "none", [], { value: 5, unit: "年" }],
    ["2021-12", "an anniversary later this month, which has not come yet", [anniversary("2026-12-20")], { value: 4, unit: "年" }],
    ["2021-12", "an anniversary today", [anniversary("2026-12-15")], { value: 5, unit: "年" }],
    ["2021-12", "none", [], { value: 5, unit: "年" }],
    ["2026-09", "none", [], { value: 3, unit: "個月" }],
    ["2026-12", "none", [], { value: 0, unit: "個月" }],
  ] as const)("from %s with %s", (debutMonth, _milestones, milestones, expected) => {
    expect(careerLength(debutMonth, TODAY, milestones)).toEqual(expected);
  });

  it("is not known for a debut that is still to come this month, which gives no tile", () => {
    expect(careerLength("2026-12", TODAY, [debut("2026-12-20")])).toBeNull();
  });

  it("is not known when the debut month is not", () => {
    expect(careerLength(undefined, TODAY, [])).toBeNull();
    expect(careerLength(undefined, TODAY, [anniversary("2026-12-20")])).toBeNull();
  });

  it("counts whole months up to 11, and whole years from 12", () => {
    expect(careerLength("2026-01", TODAY, [])).toEqual({ value: 11, unit: "個月" });
    expect(careerLength("2025-12", TODAY, [])).toEqual({ value: 1, unit: "年" });
    expect(careerLength("2025-01", TODAY, [])).toEqual({ value: 1, unit: "年" });
    expect(careerLength("2024-12", TODAY, [])).toEqual({ value: 2, unit: "年" });
  });

  it("takes one month off for a debut or an anniversary later this month, and for nothing else", () => {
    expect(careerLength("2026-09", TODAY, [anniversary("2026-12-20")])).toEqual({ value: 2, unit: "個月" });
    expect(careerLength("2026-09", TODAY, [debut("2026-12-31")])).toEqual({ value: 2, unit: "個月" });
    // Over a year: 12 months become 11, so the length is still months.
    expect(careerLength("2025-12", TODAY, [anniversary("2026-12-16")])).toEqual({ value: 11, unit: "個月" });
    // Passed already, or in another month, or not a debut or an anniversary.
    expect(careerLength("2026-09", TODAY, [anniversary("2026-12-10")])).toEqual({ value: 3, unit: "個月" });
    expect(careerLength("2026-09", TODAY, [anniversary("2027-01-02")])).toEqual({ value: 3, unit: "個月" });
    expect(careerLength("2026-09", TODAY, [{ channelId: "c01", type: "graduate", date: "2026-12-20" }])).toEqual({ value: 3, unit: "個月" });
  });

  it("is not known for a debut month that comes after this one", () => {
    expect(careerLength("2027-01", TODAY, [])).toBeNull();
  });
});
