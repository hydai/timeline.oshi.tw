import { describe, it, expect } from "vitest";
import { buildRail, railDay, railTime } from "@/lib/rail";
import { taipeiDayKey } from "@/lib/time";
import type { SnapshotChannel, TimelineItem } from "@/lib/types";
// The shared builders go by their namespace: this file has its own `channel` and `NOW` for the tests of railTime and of the history rail.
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

const finishedToday = stream("recent", "finished", {
  actualStart: "2026-08-22T05:00:00Z", // 13:00
  actualEnd: "2026-08-22T06:00:00Z",
});
const laterToday = stream("upcoming", "later", { scheduledStart: "2026-08-22T13:00:00Z" }); // 21:00
const oldStream = stream("recent", "old", {
  actualStart: "2026-08-20T05:00:00Z",
  actualEnd: "2026-08-20T06:00:00Z",
});

type Rows = ReturnType<typeof buildRail>;
const types = (rows: Rows) => rows.map((row) => row.type);
const itemRows = (rows: Rows) => rows.flatMap((row) => (row.type === "item" ? [row] : []));
const dayRows = (rows: Rows) => rows.flatMap((row) => (row.type === "day" ? [row] : []));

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

  it("tells Taipei's day from UTC's: 03:00 in Taipei is 19:00 in UTC on the day before", () => {
    const threeInTaipei = fixture.upcoming("c01", "2026-12-16T03:00:00+08:00");
    expect(new Date(railTime(threeInTaipei)).toISOString().slice(0, 10)).toBe("2026-12-15");
    expect(railDay(threeInTaipei, "2026-12-15")).toBe("2026-12-16");
  });
});

describe("buildRail, live", () => {
  it("lays what is live out by start, with no days", () => {
    const newest = fixture.live("c01", "2026-12-15T20:04:00+08:00");
    const earlier = fixture.live("c02", "2026-12-15T18:26:00+08:00");
    // It began before midnight, and is still on air: it keeps its own start, since no day is drawn for it to be pinned to.
    const overnight = fixture.live("c03", "2026-12-14T23:40:00+08:00");
    const rows = buildRail([newest, earlier, overnight], fixture.NOW, "live");

    expect(types(rows)).toEqual(["item", "item", "item", "tail"]);
    expect(itemRows(rows).map(({ item, clock, undated }) => [item, clock, undated])).toEqual([
      [newest, "20:04", false],
      [earlier, "18:26", false],
      [overnight, "23:40", false],
    ]);
  });

  it("leaves the clock of a stream on air with no known start empty", () => {
    const rows = buildRail([fixture.live("c01", "2026-12-15T20:04:00+08:00", { actualStart: undefined })], fixture.NOW, "live");

    expect(itemRows(rows)).toMatchObject([{ clock: "" }]);
  });

  it("ends with a tail row so the rail terminates", () => {
    expect(buildRail([fixture.live("c01", "2026-12-15T20:04:00+08:00")], fixture.NOW, "live").at(-1)).toEqual({ type: "tail", key: "tail" });
  });
});

describe("buildRail, ahead", () => {
  it("groups what is ahead by day, today first, with no now row, no folds and no counts", () => {
    const anniversary = fixture.milestone("c01", "2026-12-15");
    const tonight = fixture.upcoming("c02", "2026-12-15T21:00:00+08:00");
    const tomorrow = fixture.upcoming("c03", "2026-12-16T22:00:00+08:00");
    const later = fixture.upcoming("c01", "2026-12-18T20:00:00+08:00");
    const rows = buildRail([anniversary, tonight, tomorrow, later], fixture.NOW, "ahead");

    expect(types(rows)).toEqual(["day", "item", "item", "day", "item", "day", "item", "tail"]);
    // Exactly these fields: a day has no count of its streams or of its milestones.
    expect(dayRows(rows)).toEqual([
      { type: "day", key: "day:2026-12-15", dayKey: "2026-12-15", title: "今天", date: "12/15 週二", isToday: true },
      { type: "day", key: "day:2026-12-16", dayKey: "2026-12-16", title: "明天", date: "12/16 週三", isToday: false },
      { type: "day", key: "day:2026-12-18", dayKey: "2026-12-18", title: "12/18", date: "週五", isToday: false },
    ]);
    // A milestone is an all-day event: it has no clock.
    expect(itemRows(rows).map(({ item, clock, undated }) => [item, clock, undated])).toEqual([
      [anniversary, "", false],
      [tonight, "21:00", false],
      [tomorrow, "22:00", false],
      [later, "20:00", false],
    ]);
  });

  it("lays the items out in the order it is given, which is the page's to choose", () => {
    const second = fixture.upcoming("c01", "2026-12-16T22:00:00+08:00");
    const first = fixture.upcoming("c02", "2026-12-16T21:00:00+08:00");
    const rows = buildRail([second, first], fixture.NOW, "ahead");

    expect(itemRows(rows).map(({ item }) => item)).toEqual([second, first]);
  });

  it("adds the undated last, under 時間未定, with no clock", () => {
    const scheduled = fixture.upcoming("c01", "2026-12-15T21:00:00+08:00");
    // A start that nobody believes, which tells no more than none: neither is given a clock.
    const parked = fixture.upcoming("c02", "2027-06-01T20:00:00+08:00");
    const unannounced = fixture.upcoming("c03", undefined);
    const rows = buildRail([scheduled], fixture.NOW, "ahead", [parked, unannounced]);

    expect(types(rows)).toEqual(["day", "item", "undated", "item", "item", "tail"]);
    expect(rows[2]).toEqual({ type: "undated", key: "undated" });
    expect(itemRows(rows).map(({ item, clock, undated }) => [item, clock, undated])).toEqual([
      [scheduled, "21:00", false],
      [parked, "", true],
      [unannounced, "", true],
    ]);
  });

  it("has only the undated group when nothing is scheduled, and no day before it", () => {
    const rows = buildRail([], fixture.NOW, "ahead", [fixture.upcoming("c01", undefined)]);

    expect(types(rows)).toEqual(["undated", "item", "tail"]);
  });

  it("pins a late stream from yesterday to today", () => {
    // Ten past midnight: the stream was due at 23:30, so it is forty minutes late and is still to come, and it is not yesterday's.
    const justAfterMidnight = Date.parse("2026-12-15T00:10:00+08:00");
    const late = fixture.upcoming("c01", "2026-12-14T23:30:00+08:00");
    const rows = buildRail([late], justAfterMidnight, "ahead");

    expect(types(rows)).toEqual(["day", "item", "tail"]);
    expect(rows[0]).toMatchObject({ dayKey: "2026-12-15", title: "今天", isToday: true });
    // It keeps the time that it was announced for.
    expect(rows[1]).toMatchObject({ clock: "23:30" });
  });

  it("reads today as Taipei's, at 07:00 when UTC is still on the day before", () => {
    const sevenInTaipei = Date.parse("2026-12-15T07:00:00+08:00");
    const rows = buildRail([fixture.milestone("c01", "2026-12-15"), fixture.milestone("c02", "2026-12-16")], sevenInTaipei, "ahead");

    expect(dayRows(rows).map(({ dayKey, title, isToday }) => [dayKey, title, isToday])).toEqual([
      ["2026-12-15", "今天", true],
      ["2026-12-16", "明天", false],
    ]);
  });

  it("ends with a tail row so the rail terminates", () => {
    expect(buildRail([fixture.upcoming("c01", "2026-12-15T21:00:00+08:00")], fixture.NOW, "ahead").at(-1)).toEqual({ type: "tail", key: "tail" });
  });
});

describe("buildRail, history", () => {
  it("keeps history newest first, its days without counts", () => {
    const older = fixture.recent("c01", "2026-12-13T20:00:00+08:00", "2026-12-13T22:00:00+08:00");
    const newer = fixture.recent("c02", "2026-12-14T21:00:00+08:00", "2026-12-14T23:00:00+08:00");
    // A milestone is at the start of its date, so on its day it comes after the streams.
    const anniversary = fixture.milestone("c03", "2026-12-14");
    const rows = buildRail([older, anniversary, newer], fixture.NOW, "history");

    expect(types(rows)).toEqual(["day", "item", "item", "day", "item", "tail"]);
    expect(itemRows(rows).map(({ item }) => item)).toEqual([newer, anniversary, older]);
    // Exactly these fields: a day has no count of its streams or of its milestones.
    expect(dayRows(rows)).toEqual([
      { type: "day", key: "day:2026-12-14", dayKey: "2026-12-14", title: "12/14", date: "週一", isToday: false },
      { type: "day", key: "day:2026-12-13", dayKey: "2026-12-13", title: "12/13", date: "週日", isToday: false },
    ]);
    expect(itemRows(rows).every(({ undated }) => !undated)).toBe(true);
  });

  it("orders item rows newest first", () => {
    const rows = buildRail([oldStream, finishedToday], NOW, "history");
    const clocks = rows.flatMap((row) => (row.type === "item" ? [railTime(row.item)] : []));

    expect(clocks).toEqual([...clocks].sort((a, b) => b - a));
  });

  it("keeps days that are already over", () => {
    const rows = buildRail([oldStream], NOW, "history");

    expect(rows.some((row) => row.type === "item" && row.item === oldStream)).toBe(true);
  });

  it("is days, items and a tail: no now row, no fold row and no gap rows", () => {
    const rows = buildRail([oldStream, finishedToday], NOW, "history");

    expect(new Set(types(rows))).toEqual(new Set(["day", "item", "tail"]));
  });
});

describe("buildRail", () => {
  it.each(["live", "ahead", "history"] as const)("returns nothing at all when there is nothing to lay out (%s)", (mode) => {
    expect(buildRail([], fixture.NOW, mode)).toEqual([]);
    expect(buildRail([], fixture.NOW, mode, [])).toEqual([]);
  });

  it("keys each row by what it is, so that no two of a rail share a key", () => {
    // The same video can surface as live and as recent.
    const repeated = [
      fixture.live("c01", "2026-12-15T20:04:00+08:00", { videoId: "same" }),
      fixture.recent("c01", "2026-12-15T10:00:00+08:00", "2026-12-15T11:00:00+08:00", { videoId: "same" }),
    ];
    const keys = buildRail(repeated, fixture.NOW, "history").map((row) => row.key);

    expect(new Set(keys).size).toBe(keys.length);
  });
});
