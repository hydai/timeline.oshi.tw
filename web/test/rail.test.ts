import { describe, it, expect } from "vitest";
import { buildRail, railDay, railTime } from "@/lib/rail";
import { taipeiDayKey } from "@/lib/time";
import type { SnapshotChannel, TimelineItem } from "@/lib/types";
// The shared builders go by their namespace: this file has its own `channel`, `milestone` and `NOW` for the tests of buildRail.
import * as fixture from "./fixtures/timeline";

const channel: SnapshotChannel = {
  name: "水樹",
  handle: null,
  avatar: null,
  group: "子午計畫",
  nationality: "TW",
  youtube_subs: 1,
  twvtuber_id: "t",
};

// 2026-08-22T12:40:00Z === 8/22 20:40 in Taipei
const NOW = Date.parse("2026-08-22T12:40:00Z");

function stream(
  kind: "live" | "upcoming" | "recent",
  videoId: string,
  times: { actualStart?: string; scheduledStart?: string; actualEnd?: string },
): TimelineItem {
  return {
    kind,
    sortAt: 0,
    channel,
    stream: { videoId, channelId: "c", title: videoId, thumbnail: null, url: "u", ...times },
  } as TimelineItem;
}

function milestone(date: string): TimelineItem {
  return {
    kind: "milestone",
    sortAt: 0,
    channel,
    milestone: { channelId: "c", type: "anniversary", date },
  };
}

const finishedToday = stream("recent", "finished", {
  actualStart: "2026-08-22T05:00:00Z", // 13:00
  actualEnd: "2026-08-22T06:00:00Z",
});
const liveNow = stream("live", "live", { actualStart: "2026-08-22T11:50:00Z" }); // 19:50
const laterToday = stream("upcoming", "later", { scheduledStart: "2026-08-22T13:00:00Z" }); // 21:00
const tomorrow = stream("upcoming", "tomorrow", { scheduledStart: "2026-08-23T13:00:00Z" });
const nextWeek = stream("upcoming", "next-week", { scheduledStart: "2026-08-28T12:00:00Z" });
const oldStream = stream("recent", "old", {
  actualStart: "2026-08-20T05:00:00Z",
  actualEnd: "2026-08-20T06:00:00Z",
});

const types = (rows: ReturnType<typeof buildRail>) => rows.map((row) => row.type);

describe("railTime", () => {
  it("anchors a stream at its start, not its end", () => {
    expect(railTime(finishedToday)).toBe(Date.parse("2026-08-22T05:00:00Z"));
  });
  it("uses the scheduled start for an upcoming stream", () => {
    expect(railTime(laterToday)).toBe(Date.parse("2026-08-22T13:00:00Z"));
  });
  it("falls back to the end time when a finished stream has no start", () => {
    const noStart = stream("recent", "no-start", { actualEnd: "2026-08-22T06:00:00Z" });
    expect(railTime(noStart)).toBe(Date.parse("2026-08-22T06:00:00Z"));
  });
});

describe("railDay", () => {
  // Taipei's Tuesday 2026-12-15, the day the items are hung on.
  const TODAY = "2026-12-15";

  it("hangs a stream that went live before midnight on today", () => {
    expect(railDay(fixture.live("c01", "2026-12-14T23:40:00+08:00"), TODAY)).toBe("2026-12-15");
  });

  it("hangs an upcoming stream that is late from yesterday on today", () => {
    expect(railDay(fixture.upcoming("c01", "2026-12-14T23:30:00+08:00"), TODAY)).toBe("2026-12-15");
  });

  it("leaves a stream that has finished on the day it started", () => {
    expect(railDay(fixture.recent("c01", "2026-12-14T21:00:00+08:00", "2026-12-14T23:50:00+08:00"), TODAY)).toBe("2026-12-14");
  });

  it("leaves a milestone on its own date, at 07:00 in Taipei when UTC is still on the day before", () => {
    const sevenInTaipei = new Date("2026-12-15T07:00:00+08:00").toISOString();
    expect(sevenInTaipei.slice(0, 10)).toBe("2026-12-14");
    expect(taipeiDayKey(sevenInTaipei)).toBe("2026-12-15");
    expect(railDay(fixture.milestone("c01", "2026-12-15"), taipeiDayKey(sevenInTaipei))).toBe("2026-12-15");
  });

  it("leaves what is still to come, and a milestone that has gone by, on their own days", () => {
    expect(railDay(fixture.upcoming("c01", "2026-12-17T20:00:00+08:00"), TODAY)).toBe("2026-12-17");
    expect(railDay(fixture.milestone("c01", "2026-12-14"), TODAY)).toBe("2026-12-14");
  });
});

describe("buildRail — forward mode", () => {
  it("places a live stream above the now marker, because it started before now", () => {
    const rows = buildRail([liveNow, laterToday], NOW, "forward");
    const nowIndex = rows.findIndex((row) => row.type === "now");
    const liveIndex = rows.findIndex((row) => row.type === "item" && row.item === liveNow);
    const laterIndex = rows.findIndex((row) => row.type === "item" && row.item === laterToday);

    expect(liveIndex).toBeLessThan(nowIndex);
    expect(nowIndex).toBeLessThan(laterIndex);
  });

  it("orders every item row by ascending wall-clock time", () => {
    const rows = buildRail([laterToday, liveNow, tomorrow], NOW, "forward");
    const clocks = rows.flatMap((row) => (row.type === "item" ? [railTime(row.item)] : []));

    expect(clocks).toEqual([...clocks].sort((a, b) => a - b));
  });

  it("emits one day divider per Taipei day", () => {
    const rows = buildRail([liveNow, tomorrow], NOW, "forward");
    const days = rows.flatMap((row) => (row.type === "day" ? [row.dayKey] : []));

    expect(days).toEqual(["2026-08-22", "2026-08-23"]);
  });

  it("flags which day divider is today, so the rail can mark the present", () => {
    const rows = buildRail([liveNow, tomorrow], NOW, "forward");
    const days = rows.flatMap((row) => (row.type === "day" ? [{ key: row.dayKey, isToday: row.isToday }] : []));

    expect(days).toEqual([
      { key: "2026-08-22", isToday: true },
      { key: "2026-08-23", isToday: false },
    ]);
  });

  it("folds streams that already finished today into a single row", () => {
    const rows = buildRail([finishedToday, liveNow], NOW, "forward");
    const fold = rows.find((row) => row.type === "fold");

    expect(fold).toMatchObject({ count: 1, clock: "13:00" });
    expect(rows.some((row) => row.type === "item" && row.item === finishedToday)).toBe(false);
  });

  it("keeps a live stream that started before midnight on today's rail", () => {
    // 8/21 22:00 in Taipei — yesterday's calendar day, but still on air right now.
    const overnight = stream("live", "overnight", { actualStart: "2026-08-21T14:00:00Z" });
    const rows = buildRail([overnight], NOW, "forward");
    const dayIndex = rows.findIndex((row) => row.type === "day");
    const itemIndex = rows.findIndex((row) => row.type === "item" && row.item === overnight);
    const nowIndex = rows.findIndex((row) => row.type === "now");

    expect(rows[dayIndex]).toMatchObject({ dayKey: "2026-08-22" });
    expect(itemIndex).toBeGreaterThan(dayIndex);
    expect(itemIndex).toBeLessThan(nowIndex);
  });

  it("keeps an overdue upcoming stream rather than silently dropping it", () => {
    const overdue = stream("upcoming", "overdue", { scheduledStart: "2026-08-21T14:00:00Z" });
    const rows = buildRail([overdue], NOW, "forward");

    expect(rows.some((row) => row.type === "item" && row.item === overdue)).toBe(true);
  });

  it("leaves the clock empty when a stream has no announced time", () => {
    const undated = stream("upcoming", "undated", {});
    const rows = buildRail([undated], NOW, "forward");
    const item = rows.find((row) => row.type === "item");

    expect(item).toMatchObject({ clock: "" });
  });

  it("sorts a stream with no announced time after everything scheduled today", () => {
    const undated = stream("upcoming", "undated", {});
    const rows = buildRail([undated, laterToday], NOW, "forward");
    const undatedIndex = rows.findIndex((row) => row.type === "item" && row.item === undated);
    const laterIndex = rows.findIndex((row) => row.type === "item" && row.item === laterToday);
    const nowIndex = rows.findIndex((row) => row.type === "now");

    expect(nowIndex).toBeLessThan(laterIndex);
    expect(laterIndex).toBeLessThan(undatedIndex);
  });

  it("folds finished streams from earlier days into a row above today", () => {
    const rows = buildRail([oldStream, liveNow], NOW, "forward");
    const foldIndex = rows.findIndex((row) => row.type === "fold");
    const dayIndex = rows.findIndex((row) => row.type === "day");

    expect(rows[foldIndex]).toMatchObject({ scope: "earlier", count: 1 });
    // Earlier days precede today, so the row that stands in for them does too.
    expect(foldIndex).toBeLessThan(dayIndex);
  });

  it("keeps the earlier fold separate from today's fold", () => {
    const rows = buildRail([oldStream, finishedToday, liveNow], NOW, "forward");
    const folds = rows.flatMap((row) => (row.type === "fold" ? [row.scope] : []));

    expect(folds).toEqual(["earlier", "today"]);
  });

  it("emits no earlier fold when nothing older is hidden", () => {
    const rows = buildRail([finishedToday, liveNow], NOW, "forward");
    const folds = rows.flatMap((row) => (row.type === "fold" ? [row.scope] : []));

    expect(folds).toEqual(["today"]);
  });

  it("still builds a rail when every matching stream is already over", () => {
    // A company whose whole schedule is in the past must not render as empty.
    const rows = buildRail([oldStream], NOW, "forward");

    expect(rows.find((row) => row.type === "fold")).toMatchObject({ scope: "earlier", count: 1 });
  });

  it("drops days that are already over", () => {
    const rows = buildRail([oldStream, liveNow], NOW, "forward");

    expect(rows.some((row) => row.type === "item" && row.item === oldStream)).toBe(false);
    expect(rows.flatMap((row) => (row.type === "day" ? [row.dayKey] : []))).toEqual(["2026-08-22"]);
  });

  it("says nothing about empty days — the day dividers already carry the dates", () => {
    const rows = buildRail([tomorrow, nextWeek], NOW, "forward");

    expect(types(rows)).not.toContain("gap");
    // The jump from 8/23 to 8/28 stays legible because both dividers are dated.
    expect(rows.flatMap((row) => (row.type === "day" ? [row.dayKey] : []))).toEqual([
      "2026-08-22",
      "2026-08-23",
      "2026-08-28",
    ]);
  });

  it("still shows today and the now marker when nothing is scheduled", () => {
    const rows = buildRail([], NOW, "forward");

    expect(rows.find((row) => row.type === "day")).toMatchObject({ dayKey: "2026-08-22" });
    expect(rows.find((row) => row.type === "now")).toMatchObject({ clock: "20:40", liveCount: 0 });
  });

  it("counts the live streams on the now marker", () => {
    const rows = buildRail([liveNow, laterToday], NOW, "forward");

    expect(rows.find((row) => row.type === "now")).toMatchObject({ liveCount: 1 });
  });

  it("counts a day's milestones apart from its streams, since a milestone is not a stream", () => {
    const sameDay = stream("upcoming", "anniversary-stream", { scheduledStart: "2026-08-29T12:00:00Z" });
    for (const mode of ["forward", "history"] as const) {
      const rows = buildRail([milestone("2026-08-29"), sameDay], NOW, mode);
      expect(rows.find((row) => row.type === "day" && row.dayKey === "2026-08-29"))
        .toMatchObject({ count: 2, milestones: 1 });
    }
  });

  it("gives a milestone no clock, since it is a dated all-day event", () => {
    const rows = buildRail([milestone("2026-08-29")], NOW, "forward");
    const item = rows.find((row) => row.type === "item");

    expect(item).toMatchObject({ clock: "" });
  });

  it("ends with a tail row so the rail terminates", () => {
    const rows = buildRail([liveNow], NOW, "forward");

    expect(rows.at(-1)).toMatchObject({ type: "tail" });
  });
});

describe("buildRail — history mode", () => {
  it("orders item rows newest first", () => {
    const rows = buildRail([oldStream, finishedToday], NOW, "history");
    const clocks = rows.flatMap((row) => (row.type === "item" ? [railTime(row.item)] : []));

    expect(clocks).toEqual([...clocks].sort((a, b) => b - a));
  });

  it("keeps days that are already over", () => {
    const rows = buildRail([oldStream], NOW, "history");

    expect(rows.some((row) => row.type === "item" && row.item === oldStream)).toBe(true);
  });

  it("has no now marker, no fold row and no gap rows", () => {
    const rows = buildRail([oldStream, finishedToday, liveNow], NOW, "history");

    expect(types(rows)).not.toContain("now");
    expect(types(rows)).not.toContain("fold");
    expect(types(rows)).not.toContain("gap");
  });

  it("returns nothing at all when there are no items", () => {
    expect(buildRail([], NOW, "history")).toEqual([]);
  });
});
