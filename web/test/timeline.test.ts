import { describe, it, expect } from "vitest";
import { buildArchiveTimeline, buildTimeline, mergeTimelines } from "@/lib/timeline";
import type { ArchiveMonth, Snapshot } from "@/lib/types";
import fixture from "./fixtures/snapshot.json";

const ch = (name: string) => ({ name, handle: null, avatar: null, group: "G", nationality: "TW", youtube_subs: 1, twvtuber_id: "t" });

const mini: Snapshot = {
  version: "1.0.0", generated_at: "", heavy_refreshed_at: "",
  channels: { A: ch("A"), B: ch("B"), C: ch("C"), D: ch("D"), E: ch("E") },
  groups: ["G"],
  live: [{ videoId: "L", channelId: "A", title: "l", thumbnail: null, url: "u", actualStart: "2026-07-21T10:00:00Z", concurrentViewers: 50 }],
  upcoming: [
    { videoId: "U2", channelId: "B", title: "later", thumbnail: null, url: "u", scheduledStart: "2026-07-22T00:00:00Z" },
    { videoId: "U1", channelId: "C", title: "soon", thumbnail: null, url: "u", scheduledStart: "2026-07-21T13:00:00Z" },
    { videoId: "U0", channelId: "D", title: "untimed", thumbnail: null, url: "u" },
  ],
  recent: [{ videoId: "R", channelId: "E", title: "r", thumbnail: null, url: "u", actualEnd: "2026-07-21T09:00:00Z" }],
  milestones: [{ channelId: "A", type: "anniversary", date: "2026-07-20" }],
};
const now = Date.parse("2026-07-21T12:00:00Z");

describe("buildTimeline", () => {
  it("expires unapproved Twitch cache and merges history using its estimated end", () => {
    const snapshot: Snapshot = { ...mini, live: [{ ...mini.live[0]!, platform: "twitch", videoId: "twitch:L", expiresAt: "2026-07-21T10:00:00Z" }],
      recent: [{ ...mini.recent[0]!, platform: "twitch", videoId: "twitch:R", actualEnd: undefined, estimatedEnd: "2026-07-21T11:00:00Z", url: null }] };
    const items = buildTimeline(snapshot, Date.parse("2026-07-21T10:00:00Z"));
    expect(items.some(item => item.kind === "live")).toBe(false);
    expect(items.find(item => item.kind === "recent")?.sortAt).toBe(Date.parse("2026-07-21T11:00:00Z"));
  });
  it("orders live → upcoming(soonest, untimed last) → recent+milestones(newest)", () => {
    const ids = buildTimeline(mini, now).map((it) => (it.kind === "milestone" ? `M:${it.milestone.channelId}` : it.stream.videoId));
    expect(ids).toEqual(["L", "U1", "U2", "U0", "R", "M:A"]);
  });

  it.each([
    ["within grace", "2026-07-21T06:00:00.001Z", undefined, true],
    ["exactly six hours", "2026-07-21T06:00:00Z", undefined, true],
    ["over six hours", "2026-07-21T05:59:59.999Z", undefined, false],
    ["future", "2026-07-22T00:00:00Z", undefined, true],
    ["no schedule", undefined, undefined, true],
    ["invalid schedule", "invalid", undefined, true],
    ["already started", "2026-07-21T00:00:00Z", "2026-07-21T06:00:00Z", true],
  ])("expires upcoming streams in cached snapshots: %s", (_name, scheduledStart, actualStart, visible) => {
    const snapshot: Snapshot = { ...mini, upcoming: [{ ...mini.upcoming[0]!, scheduledStart, actualStart }] };
    const items = buildTimeline(snapshot, now);
    expect(items.filter((item) => item.kind === "upcoming").map((item) => item.stream.videoId))
      .toEqual(visible ? ["U2"] : []);
  });

  it("keeps live streams with an overdue scheduled start", () => {
    const snapshot: Snapshot = { ...mini, live: [{ ...mini.live[0]!, scheduledStart: "2026-07-21T00:00:00Z" }] };
    expect(buildTimeline(snapshot, now).filter((item) => item.kind === "live").map((item) => item.stream.videoId)).toEqual(["L"]);
  });

  it("drops items whose channel is absent", () => {
    const orphan: Snapshot = { ...mini, live: [{ videoId: "X", channelId: "ZZ", title: "x", thumbnail: null, url: "u" }], upcoming: [], recent: [], milestones: [] };
    expect(buildTimeline(orphan)).toEqual([]);
  });

  it("handles the real fixture without throwing and resolves channels", () => {
    const items = buildTimeline(fixture as Snapshot);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((it) => it.channel && typeof it.channel.name === "string")).toBe(true);
    expect(items[0]!.kind).toBe("live");
  });

  it("maps monthly archives and deduplicates their overlap with the current snapshot", () => {
    const archive: ArchiveMonth = {
      version: "1.0.0",
      generated_at: "2026-07-21T00:00:00Z",
      month: "2026-07",
      channels: mini.channels,
      streams: [
        mini.recent[0]!,
        { videoId: "OLD", channelId: "E", title: "old", thumbnail: null, url: "u", actualEnd: "2026-07-01T00:00:00Z" },
      ],
      milestones: [mini.milestones[0]!],
    };

    const merged = mergeTimelines(buildTimeline(mini, now), buildArchiveTimeline([archive]));
    const ids = merged.map((item) => item.kind === "milestone" ? `M:${item.milestone.date}` : item.stream.videoId);

    expect(ids).toEqual(["L", "U1", "U2", "U0", "R", "M:2026-07-20", "OLD"]);
    expect(ids.filter((id) => id === "R")).toHaveLength(1);
    expect(ids.filter((id) => id === "M:2026-07-20")).toHaveLength(1);
  });
});
