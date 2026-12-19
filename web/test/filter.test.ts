import { describe, it, expect } from "vitest";
import {
  buildGroupFilterOptions,
  buildTimelineFilterStats,
  buildTimelineKindCounts,
  buildVTuberFilterOptions,
  channelMatchesQuery,
  filterTimeline,
  orderGroups,
  timelineChannelId,
  UNGROUPED_FILTER_VALUE,
} from "@/lib/filter";
import type { ArchiveIndex, SnapshotChannel, TimelineItem } from "@/lib/types";

type StreamTimelineKind = Exclude<TimelineItem["kind"], "milestone">;

const channel = (
  name: string,
  handle: string,
  avatar: string | null = null,
  group: string | null = null,
): SnapshotChannel => ({
  name,
  handle,
  avatar,
  group,
  nationality: "TW",
  youtube_subs: 1,
  twvtuber_id: "t",
});

const streamItem = (
  name: string,
  channelId: string,
  handle = `@${name}`,
  avatar: string | null = null,
  kind: StreamTimelineKind = "recent",
  group: string | null = null,
): TimelineItem => ({
  kind,
  sortAt: 0,
  stream: {
    videoId: `video-${channelId}-${name}`,
    channelId,
    title: "t",
    thumbnail: null,
    url: "u",
  },
  channel: channel(name, handle, avatar, group),
});

const milestoneItem = (
  name: string,
  channelId: string,
  handle = `@${name}`,
  avatar: string | null = null,
  group: string | null = null,
): TimelineItem => ({
  kind: "milestone",
  sortAt: 0,
  milestone: {
    channelId,
    type: "anniversary",
    date: "2026-07-24",
  },
  channel: channel(name, handle, avatar, group),
});

const items = [
  streamItem("琴音", "channel-kotone", "@kotone"),
  streamItem("Fenu", "channel-fenu", "@fenu"),
  streamItem("霜霜桔梗", "channel-kikyo", "@kikyo"),
  milestoneItem("琴音", "channel-kotone", "@kotone"),
];

describe("filterTimeline", () => {
  it("no filters returns all", () => {
    expect(filterTimeline(items, "", null)).toEqual(items);
  });

  it("name substring, case-insensitive", () => {
    expect(filterTimeline(items, "fen", null).map((i) => i.channel.name)).toEqual(["Fenu"]);
  });

  it("matches handle too", () => {
    expect(filterTimeline(items, "@KOTONE", null).map((i) => i.channel.name)).toEqual(["琴音", "琴音"]);
  });

  it("finds a channel by its recap name, its title or its handle", () => {
    const shown = streamItem("測試用名字", "c01", "@c01");
    shown.channel.channelTitle = "Test Ch. c01";
    for (const query of ["測試", "test ch", "@C01", "c01"]) expect(filterTimeline([shown], query, null), query).toEqual([shown]);
    expect(filterTimeline([shown], "nobody", null)).toEqual([]);
  });

  it("filters by an exact channel ID", () => {
    expect(filterTimeline(items, "", "channel-kotone").map(timelineChannelId)).toEqual([
      "channel-kotone",
      "channel-kotone",
    ]);
    expect(filterTimeline(items, "", "channel")).toEqual([]);
  });

  it("combines search and VTuber filters with AND", () => {
    expect(filterTimeline(items, "霜", "channel-kotone")).toEqual([]);
    expect(filterTimeline(items, "琴", "channel-kotone").map((i) => i.channel.name)).toEqual([
      "琴音",
      "琴音",
    ]);
  });

  it("filters by live, upcoming, completed, and milestone kinds", () => {
    const categorized = [
      streamItem("Live", "channel-live", "@live", null, "live"),
      streamItem("Upcoming", "channel-upcoming", "@upcoming", null, "upcoming"),
      streamItem("Completed", "channel-completed", "@completed", null, "recent"),
      milestoneItem("Milestone", "channel-milestone"),
    ];

    expect(filterTimeline(categorized, "", null, "live").map((item) => item.kind)).toEqual(["live"]);
    expect(filterTimeline(categorized, "", null, "upcoming").map((item) => item.kind)).toEqual(["upcoming"]);
    expect(filterTimeline(categorized, "", null, "recent").map((item) => item.kind)).toEqual(["recent"]);
    expect(filterTimeline(categorized, "", null, "milestone").map((item) => item.kind)).toEqual(["milestone"]);
  });

  it("combines content type with search and VTuber filters", () => {
    const categorized = [
      streamItem("琴音", "channel-kotone", "@kotone", null, "live"),
      streamItem("琴音", "channel-kotone", "@kotone", null, "recent"),
      streamItem("Fenu", "channel-fenu", "@fenu", null, "live"),
    ];

    expect(filterTimeline(categorized, "琴", "channel-kotone", "live")).toEqual([categorized[0]]);
    expect(filterTimeline(categorized, "琴", "channel-kotone", "upcoming")).toEqual([]);
  });

  it("uses milestone channel IDs when filtering", () => {
    const result = filterTimeline(items, "", "channel-kotone");

    expect(result).toContain(items[3]);
    expect(result.some((item) => item.kind === "milestone")).toBe(true);
    expect(result.every((item) => timelineChannelId(item) === "channel-kotone")).toBe(true);
  });

  it("filters companies and ungrouped VTubers and composes with other filters", () => {
    const grouped = [
      streamItem("琴音", "channel-kotone", "@kotone", null, "live", "辰光企劃"),
      streamItem("霧", "channel-velora", "@velora", null, "recent", "辰光企劃"),
      streamItem("Fenu", "channel-fenu", "@fenu", null, "live"),
      milestoneItem("蝶蝶燈", "channel-lantern", "@lantern", null, "NovaHarbor"),
    ];

    expect(filterTimeline(grouped, "", null, null, "辰光企劃").map((item) => item.channel.name)).toEqual([
      "琴音",
      "霧",
    ]);
    expect(filterTimeline(grouped, "", null, null, UNGROUPED_FILTER_VALUE)).toEqual([grouped[2]]);
    expect(filterTimeline(grouped, "琴", "channel-kotone", "live", "辰光企劃")).toEqual([grouped[0]]);
    expect(filterTimeline(grouped, "", null, "recent", "NovaHarbor")).toEqual([]);
  });
});

describe("channelMatchesQuery", () => {
  const shown = { ...channel("測試用名字", "@c01"), channelTitle: "Test Ch. c01" };

  it("matches the name, the title and the handle, in any case and anywhere in them", () => {
    for (const query of ["測試", "用名", "test ch", "ch. c0", "@c01", "c01"]) expect(channelMatchesQuery(shown, query), query).toBe(true);
    expect(channelMatchesQuery(shown, "nobody")).toBe(false);
  });

  it("matches every channel when there is nothing to look for, and none that is not there", () => {
    expect(channelMatchesQuery(undefined, "")).toBe(true);
    expect(channelMatchesQuery(undefined, "c01")).toBe(false);
  });

  it("reads a channel that has no title or no handle", () => {
    const bare = { ...shown, channelTitle: undefined, handle: null };
    expect(channelMatchesQuery(bare, "測試")).toBe(true);
    expect(channelMatchesQuery(bare, "c01")).toBe(false);
  });
});

describe("buildGroupFilterOptions", () => {
  it("puts individual VTubers first, counts items, and preserves known empty groups", () => {
    const grouped = [
      streamItem("琴音", "channel-kotone", "@kotone", null, "live", "辰光企劃"),
      milestoneItem("霧", "channel-velora", "@velora", null, "辰光企劃"),
      streamItem("Fenu", "channel-fenu"),
      streamItem("蝶蝶燈", "channel-lantern", "@lantern", null, "recent", "NovaHarbor"),
    ];

    const options = buildGroupFilterOptions(grouped, ["空團體", "辰光企劃"]);

    expect(options[0]).toEqual({
      value: UNGROUPED_FILTER_VALUE,
      name: "個人勢",
      itemCount: 1,
    });
    expect(options.find((option) => option.value === "辰光企劃")?.itemCount).toBe(2);
    expect(options.find((option) => option.value === "NovaHarbor")?.itemCount).toBe(1);
    expect(options.find((option) => option.value === "空團體")?.itemCount).toBe(0);
    expect(options.slice(1).map((option) => option.name)).toEqual(
      options.slice(1).map((option) => option.name).sort((left, right) => left.localeCompare(right, "zh-TW")),
    );
  });
});

describe("buildTimelineKindCounts", () => {
  it("counts each content type independently", () => {
    const categorized = [
      streamItem("Live 1", "channel-live-1", "@live1", null, "live"),
      streamItem("Live 2", "channel-live-2", "@live2", null, "live"),
      streamItem("Upcoming", "channel-upcoming", "@upcoming", null, "upcoming"),
      streamItem("Completed", "channel-completed", "@completed", null, "recent"),
      milestoneItem("Milestone", "channel-milestone"),
    ];

    expect(buildTimelineKindCounts(categorized)).toEqual({
      live: 2,
      upcoming: 1,
      recent: 1,
      milestone: 1,
    });
  });
});

describe("orderGroups", () => {
  it("puts the companies with the most VTubers first, and those of one size by name (zh-TW: Han before Latin)", () => {
    const sizes = new Map([["Aster Lab", 1], ["星環社", 2], ["麟閣", 1], ["辰光企劃", 4], ["Lumen Works", 2], ["蒼穹工坊", 1]]);
    expect(orderGroups(sizes)).toEqual(["辰光企劃", "星環社", "Lumen Works", "蒼穹工坊", "麟閣", "Aster Lab"]);
  });
  it("orders nothing for no company", () => expect(orderGroups(new Map())).toEqual([]));
});

describe("buildTimelineFilterStats", () => {
  const kotone = channel("琴音", "@kotone", null, "辰光企劃");
  const fenu = channel("Fenu", "@fenu");
  const archive: ArchiveIndex = {
    version: "1.0.0",
    generated_at: "2026-08-24T00:00:00Z",
    facets: "channel",
    months: [{
      month: "2026-08",
      streams: 8,
      milestones: 3,
      by_channel: {
        kotone: { streams: 3, milestones: 1 },
        fenu: { streams: 5, milestones: 2 },
      },
    }],
  };
  const current = [
    streamItem("琴音", "kotone", "@kotone", null, "live", "辰光企劃"),
    streamItem("琴音", "kotone", "@kotone", null, "recent", "辰光企劃"),
    streamItem("Fenu", "fenu", "@fenu", null, "upcoming"),
  ];

  it("scopes kind counts to the selected VTuber while leaving VTuber choices faceted", () => {
    const stats = buildTimelineFilterStats(
      current,
      archive,
      { kotone, fenu },
      ["辰光企劃"],
      { query: "", selectedChannelId: "kotone", selectedKind: null, selectedGroup: null },
    );

    expect(stats.kindCounts).toEqual({ live: 1, upcoming: 0, recent: 3, milestone: 1 });
    expect(stats.vtubers.map(({ channelId, itemCount }) => ({ channelId, itemCount }))).toEqual([
      { channelId: "fenu", itemCount: 8 },
      { channelId: "kotone", itemCount: 5 },
    ]);
  });

  it("applies the selected kind to the other facet counts without zeroing kind choices", () => {
    const stats = buildTimelineFilterStats(
      current,
      archive,
      { kotone, fenu },
      ["辰光企劃"],
      { query: "", selectedChannelId: null, selectedKind: "recent", selectedGroup: "辰光企劃" },
    );

    expect(stats.kindCounts).toEqual({ live: 1, upcoming: 0, recent: 3, milestone: 1 });
    expect(stats.vtubers).toHaveLength(1);
    expect(stats.vtubers[0]).toMatchObject({ channelId: "kotone", itemCount: 3 });
  });

  it("keeps VTubers with nothing of the selected kind, so a picker can still offer them", () => {
    const newbie = channel("Newbie", "@newbie");
    const stats = buildTimelineFilterStats(
      current,
      archive,
      { kotone, fenu, newbie },
      ["辰光企劃"],
      { query: "", selectedChannelId: null, selectedKind: "upcoming", selectedGroup: null },
    );

    expect([...stats.vtubers].sort((left, right) => left.channelId.localeCompare(right.channelId))).toEqual([
      { channelId: "fenu", name: "Fenu", avatar: null, group: null, itemCount: 1, matches: true },
      { channelId: "kotone", name: "琴音", avatar: null, group: "辰光企劃", itemCount: 0, matches: true },
      { channelId: "newbie", name: "Newbie", avatar: null, group: null, itemCount: 0, matches: true },
    ]);
  });

  it("keeps the selected VTuber when the search excludes it, but marks it as not matching", () => {
    const stats = buildTimelineFilterStats(
      current,
      archive,
      { kotone, fenu },
      ["辰光企劃"],
      { query: "fen", selectedChannelId: "kotone", selectedKind: null, selectedGroup: null },
    );

    expect(stats.vtubers.map(({ channelId, matches, itemCount }) => ({ channelId, matches, itemCount })))
      .toEqual([
        { channelId: "fenu", matches: true, itemCount: 8 },
        { channelId: "kotone", matches: false, itemCount: 0 },
      ]);
  });

  it("counts each group's members among the VTubers matching the search, largest group first", () => {
    const velora = channel("霧", "@velora", null, "辰光企劃");
    const lantern = channel("蝶蝶燈", "@lantern", null, "NovaHarbor");
    const channels = { kotone, fenu, velora, lantern };

    // Members are members whichever type or VTuber is selected.
    const stats = buildTimelineFilterStats(current, archive, channels, ["NovaHarbor", "辰光企劃", "空團體"], {
      query: "", selectedChannelId: "fenu", selectedKind: "live", selectedGroup: "辰光企劃",
    });
    expect(stats.groups).toEqual([
      { value: "辰光企劃", name: "辰光企劃", memberCount: 2, size: 2 },
      { value: "NovaHarbor", name: "NovaHarbor", memberCount: 1, size: 1 },
      { value: "空團體", name: "空團體", memberCount: 0, size: 0 },
      { value: UNGROUPED_FILTER_VALUE, name: "個人勢", memberCount: 1, size: 1 },
    ]);
    expect(stats.memberTotalCount).toBe(4);

    // Typing narrows the counts but must not reshuffle the chips under the cursor.
    const searched = buildTimelineFilterStats(current, archive, channels, ["NovaHarbor", "辰光企劃"], {
      query: "LANT", selectedChannelId: null, selectedKind: null, selectedGroup: null,
    });
    expect(searched.groups.map(({ name, memberCount, size }) => [name, memberCount, size])).toEqual([
      ["辰光企劃", 0, 2],
      ["NovaHarbor", 1, 1],
      ["個人勢", 0, 1],
    ]);
    expect(searched.memberTotalCount).toBe(1);
  });
});

describe("buildVTuberFilterOptions", () => {
  it("counts stream and milestone items and orders by count, then name", () => {
    const optionItems = [
      streamItem("Beta", "channel-beta", "@beta", "https://example.com/beta.png"),
      streamItem("Alpha", "channel-alpha", "@alpha", "https://example.com/alpha.png"),
      milestoneItem("Alpha", "channel-alpha", "@alpha", "https://example.com/alpha.png"),
      milestoneItem("Beta", "channel-beta", "@beta", "https://example.com/beta.png"),
      streamItem("Gamma", "channel-gamma", "@gamma"),
    ];

    expect(buildVTuberFilterOptions(optionItems)).toEqual([
      {
        channelId: "channel-alpha",
        name: "Alpha",
        avatar: "https://example.com/alpha.png",
        itemCount: 2,
      },
      {
        channelId: "channel-beta",
        name: "Beta",
        avatar: "https://example.com/beta.png",
        itemCount: 2,
      },
      {
        channelId: "channel-gamma",
        name: "Gamma",
        avatar: null,
        itemCount: 1,
      },
    ]);
  });
});
