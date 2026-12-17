import { describe, it, expect } from "vitest";
import { anniversaryYears, daysUntil, debutMonths, debutYears, milestoneCountdown, milestoneLabel } from "@/lib/milestones";
import type { ArchiveIndex } from "@/lib/types";

const index: ArchiveIndex = {
  version: "1.0.0",
  generated_at: "2026-09-27T00:00:00Z",
  facets: "channel",
  months: [
    { month: "2026-10", streams: 0, milestones: 1, by_channel: { fomira: { streams: 0, milestones: 1 } } },
    { month: "2025-10", streams: 9, milestones: 1, by_channel: { fomira: { streams: 8, milestones: 1 }, pia: { streams: 1, milestones: 0 } } },
    { month: "2024-02", streams: 3, milestones: 1, by_channel: { pia: { streams: 3, milestones: 1 } } },
  ],
};

describe("debutMonths", () => {
  it("takes each channel's debut month from its earliest month with a milestone", () => {
    // A channel's first milestone is its debut; streams alone say nothing about it.
    expect(debutMonths(index)).toEqual(new Map([["fomira", "2025-10"], ["pia", "2024-02"]]));
  });

  it("takes the earliest month, of two in one year too, whatever order the months come in", () => {
    const months: ArchiveIndex["months"] = [
      { month: "2025-03", streams: 2, milestones: 1, by_channel: { fomira: { streams: 1, milestones: 1 } } },
      { month: "2023-05", streams: 4, milestones: 0, by_channel: { pia: { streams: 4, milestones: 0 } } },
      { month: "2025-10", streams: 9, milestones: 1, by_channel: { fomira: { streams: 8, milestones: 1 }, pia: { streams: 1, milestones: 1 } } },
    ];
    // pia streamed in 2023-05, and has no milestone before 2025-10: a month of streams alone is no debut.
    const expected = new Map([["fomira", "2025-03"], ["pia", "2025-10"]]);
    expect(debutMonths({ ...index, months })).toEqual(expected);
    expect(debutMonths({ ...index, months: [...months].reverse() })).toEqual(expected);
  });

  it("knows nothing without per-channel counts", () => {
    expect(debutMonths({ ...index, facets: undefined, months: index.months.map(({ by_channel: _, ...month }) => month) }).size).toBe(0);
    expect(debutMonths(null).size).toBe(0);
  });
});

describe("debutYears", () => {
  it("takes each channel's debut from its earliest month with a milestone", () => {
    // A channel's first milestone is its debut; streams alone say nothing about it.
    expect(debutYears(index)).toEqual(new Map([["fomira", 2025], ["pia", 2024]]));
  });

  it("is the years of the debut months", () => {
    const years = new Map([...debutMonths(index)].map(([channelId, month]) => [channelId, Number(month.slice(0, 4))]));
    expect(debutYears(index)).toEqual(years);
  });

  it("knows nothing without per-channel counts", () => {
    expect(debutYears({ ...index, facets: undefined, months: index.months.map(({ by_channel: _, ...month }) => month) }).size).toBe(0);
    expect(debutYears(null).size).toBe(0);
  });
});

describe("milestoneLabel", () => {
  it("counts which anniversary it is from the debut year", () => {
    expect(milestoneLabel({ channelId: "fomira", type: "anniversary", date: "2026-10-06" }, 2025)).toBe("出道 1 週年");
    expect(milestoneLabel({ channelId: "pia", type: "anniversary", date: "2028-02-11" }, 2024)).toBe("出道 4 週年");
  });

  it("falls back to a plain anniversary when the debut year is unknown or makes no sense", () => {
    expect(milestoneLabel({ channelId: "x", type: "anniversary", date: "2026-10-06" }, undefined)).toBe("出道週年");
    expect(milestoneLabel({ channelId: "x", type: "anniversary", date: "2026-10-06" }, 2026)).toBe("出道週年");
  });

  it("names debuts and graduations", () => {
    expect(milestoneLabel({ channelId: "x", type: "debut", date: "2026-09-20" }, 2026)).toBe("出道");
    expect(milestoneLabel({ channelId: "x", type: "graduate", date: "2026-09-20" }, 2021)).toBe("畢業");
  });
});

describe("anniversaryYears", () => {
  it("is the years from the debut year to the year of an anniversary", () => {
    expect(anniversaryYears({ channelId: "fomira", type: "anniversary", date: "2026-10-06" }, 2025)).toBe(1);
    expect(anniversaryYears({ channelId: "pia", type: "anniversary", date: "2028-02-11" }, 2024)).toBe(4);
  });

  it("is not known without a debut year, or when the year does not come after it", () => {
    expect(anniversaryYears({ channelId: "x", type: "anniversary", date: "2026-10-06" }, undefined)).toBeNull();
    expect(anniversaryYears({ channelId: "x", type: "anniversary", date: "2026-10-06" }, 2026)).toBeNull();
    expect(anniversaryYears({ channelId: "x", type: "anniversary", date: "2026-10-06" }, 2027)).toBeNull();
  });

  it("is not known for a debut or a graduation, which are no anniversary", () => {
    expect(anniversaryYears({ channelId: "x", type: "debut", date: "2026-09-20" }, 2021)).toBeNull();
    expect(anniversaryYears({ channelId: "x", type: "graduate", date: "2026-09-20" }, 2021)).toBeNull();
  });
});

describe("daysUntil", () => {
  // 2026-09-27 22:00 in Taipei.
  const NOW = Date.parse("2026-09-27T14:00:00Z");

  it("counts whole Taipei calendar days", () => {
    expect(daysUntil("2026-09-27", NOW)).toBe(0);
    expect(daysUntil("2026-09-28", NOW)).toBe(1);
    expect(daysUntil("2026-10-03", NOW)).toBe(6);
    expect(daysUntil("2026-09-26", NOW)).toBe(-1);
  });

  it("turns the day at Taipei midnight, not UTC midnight", () => {
    // 2026-09-28 01:00 in Taipei, still 9/27 in UTC.
    expect(daysUntil("2026-09-28", Date.parse("2026-09-27T17:00:00Z"))).toBe(0);
  });
});

describe("milestoneCountdown", () => {
  it("reads like the second line of a milestone's card", () => {
    expect(milestoneCountdown(0)).toBe("就是今天");
    expect(milestoneCountdown(1)).toBe("明天");
    expect(milestoneCountdown(3)).toBe("還有 3 天");
    expect(milestoneCountdown(6)).toBe("還有 6 天");
  });

  it("says nothing of a day that has passed", () => {
    expect(milestoneCountdown(-1)).toBeNull();
    expect(milestoneCountdown(-30)).toBeNull();
  });
});
