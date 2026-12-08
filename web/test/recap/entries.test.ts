import { describe, expect, it } from "vitest";
import { channelProfiles } from "@/lib/channel-aliases";
import {
  defaultHubPeriod, entryWindowEnd, hubChannels, hubPeriods, matchesHubQuery, type HubChannel,
} from "@/lib/recap/entries";
import type { RecapIndex, RecapPeriod } from "@/lib/recap/types";
import type { Snapshot, SnapshotChannel } from "@/lib/types";
import { MINA_ID, recapIndex } from "../fixtures/recap";

// What the /recap hub lists (UI §9.3): the periods to pick from, the one that is picked until the reader picks another,
// and the VTubers who have a recap in it. The channels are the ones of the site's own registry, because a hub only lists a
// channel that has a slug there; 汐月ミナ is not in it, so she is the VTuber that the hub has no page for. The names the tests
// give them are their own, and are put in order by localeCompare("zh-Hant"), the hub's own rule, which has Han characters first.

const idOf = (slug: string): string => Object.entries(channelProfiles).find(([, profile]) => profile.slug === slug)![0];
const HITOMI = idOf("hitomi");
const SAKURO = idOf("sakuromoonlit");
const REI = idOf("rei");
const GALAXY = idOf("galaxy");
const VASWAWA = idOf("vaswawa");
const OTOWA = idOf("otowaminach");

const taipei = (iso: string) => Date.parse(`${iso}+08:00`);

/** The index of the fixtures with the months of January 2027 in front, as the Worker writes it: latest first. */
function indexInJanuary(): RecapIndex {
  const index = recapIndex();
  index.periods.unshift({ ...index.periods[1]!, id: "2027-01", from: "2027-01-01", to: "2027-01-31" });
  return index;
}

/** The index with only these periods in it, in the order the fixtures list them. */
function indexOf(...periodIds: string[]): RecapIndex {
  const index = recapIndex();
  index.periods = index.periods.filter((period) => periodIds.includes(period.id));
  return index;
}

describe("hubPeriods", () => {
  it("lists the published periods, latest first, as the index has them", () => {
    expect(hubPeriods(recapIndex())).toEqual([
      { id: "2026", label: "2026 年度", year: 2026, month: null },
      { id: "2026-12", label: "12 月", year: 2026, month: 12 },
      { id: "2026-11", label: "11 月", year: 2026, month: 11 },
      { id: "2026-10", label: "10 月", year: 2026, month: 10 },
    ]);
  });

  it("names the year of a month once the periods cross into the next year", () => {
    const periods = hubPeriods(indexInJanuary());
    expect(periods[0]!.label).toBe("2027 年 1 月");
    expect(periods[0]).toMatchObject({ id: "2027-01", year: 2027, month: 1 });
    // Every month says its year then, not only the new one: 「12 月」 after 「2027 年 1 月」 would not say which December.
    expect(periods.map((period) => period.label)).toEqual(["2027 年 1 月", "2026 年度", "2026 年 12 月", "2026 年 11 月", "2026 年 10 月"]);
  });

  it("keeps a month without its year while all the periods are of one year, with or without the year's own recap", () => {
    expect(hubPeriods(indexOf("2026-12", "2026-11")).map((period) => period.label)).toEqual(["12 月", "11 月"]);
  });

  it("has nothing to list in an index with no period", () => {
    expect(hubPeriods({ ...recapIndex(), periods: [] })).toEqual([]);
  });
});

describe("entryWindowEnd", () => {
  it("is 00:00 in Taipei on 3/1 of the next year: the end of February is when the year's recap stops being the first thing the hub shows", () => {
    expect(entryWindowEnd(2026)).toBe(Date.UTC(2027, 1, 28, 16));
    expect(entryWindowEnd(2026)).toBe(taipei("2027-03-01T00:00:00"));
  });

  it("counts the 29th of a leap year's February", () => {
    expect(entryWindowEnd(2027)).toBe(Date.UTC(2028, 1, 29, 16));
    expect(entryWindowEnd(2027)).toBe(taipei("2028-03-01T00:00:00"));
  });
});

describe("defaultHubPeriod", () => {
  it("is the year's recap until the end of February after it", () => {
    expect(defaultHubPeriod(recapIndex(), Date.UTC(2027, 0, 10))).toBe("2026");
    expect(defaultHubPeriod(recapIndex(), taipei("2027-02-28T23:59:59"))).toBe("2026");
  });

  it("is still the year's recap when a month of the new year is out, until then", () => {
    expect(defaultHubPeriod(indexInJanuary(), taipei("2027-02-15T12:00:00"))).toBe("2026");
  });

  it("is the latest month from 3/1 on, Taipei time", () => {
    expect(defaultHubPeriod(indexInJanuary(), Date.UTC(2027, 2, 2))).toBe("2027-01");
    expect(defaultHubPeriod(indexInJanuary(), taipei("2027-03-01T00:00:00"))).toBe("2027-01");
    expect(defaultHubPeriod(recapIndex(), taipei("2027-03-01T00:00:00"))).toBe("2026-12");
  });

  it("goes by the newest year that has a recap", () => {
    const index = indexInJanuary();
    index.periods.unshift({ ...index.periods[1]!, id: "2027", kind: "year", from: "2027-01-01", to: "2027-12-31" });
    expect(defaultHubPeriod(index, taipei("2028-01-10T12:00:00"))).toBe("2027");
    expect(defaultHubPeriod(index, taipei("2028-03-01T00:00:00"))).toBe("2027-01");
  });

  it("is the latest month while no year has a recap, whatever the date", () => {
    expect(defaultHubPeriod(indexOf("2026-11", "2026-10"), taipei("2026-12-08T12:00:00"))).toBe("2026-11");
    expect(defaultHubPeriod(indexOf("2026-11", "2026-10"), taipei("2027-06-01T12:00:00"))).toBe("2026-11");
  });

  it("is the year when it is all there is, even after its window", () => {
    expect(defaultHubPeriod(indexOf("2026"), taipei("2027-06-01T12:00:00"))).toBe("2026");
  });

  it("is nothing when nothing is published", () => {
    expect(defaultHubPeriod({ ...recapIndex(), periods: [] }, Date.now())).toBeNull();
  });
});

const channel = (name: string, group: string | null, handle: string | null = null, avatar: string | null = null): SnapshotChannel => ({
  name, handle, avatar, group, nationality: "TW", youtube_subs: null, twvtuber_id: null,
});

function snapshotOf(channels: Record<string, SnapshotChannel>, groups: string[]): Snapshot {
  return { version: "1.0.0", generated_at: "2027-01-10T00:00:00Z", heavy_refreshed_at: "2027-01-10T00:00:00Z", channels, groups, live: [], upcoming: [], recent: [], milestones: [] };
}

/** The fixtures' period of this id, listing these channels. */
function periodOf(listed: { id: string; displayName: string }[], periodId = "2026"): RecapPeriod {
  return { ...recapIndex().periods.find((period) => period.id === periodId)!, channels: listed };
}

describe("hubChannels", () => {
  const listed = [
    { id: MINA_ID, displayName: "汐月ミナ" },
    { id: OTOWA, displayName: "Aino" },
    { id: HITOMI, displayName: "実Hitomi" },
    { id: VASWAWA, displayName: "瓦西瓦瓦" },
    { id: SAKURO, displayName: "Sakuro" },
    { id: GALAXY, displayName: "銀河 Galaxy" },
    { id: REI, displayName: "rei" },
  ];
  // The groups come in an order of their own, which is neither the alphabet nor the order the channels are listed in.
  const snapshot = snapshotOf({
    [OTOWA]: channel("音羽米奈 / OtowaMina", null, "@otowamina"),
    [HITOMI]: channel("実Hitomi Channel", "子午計畫", "@hitomi", "https://yt3.ggpht.com/hitomi-fresh=s800"),
    [VASWAWA]: channel("瓦西瓦瓦 Vaswawa", "預見娛樂"),
    [SAKURO]: channel("朔Sakuro Channel", "子午計畫", "@sakuro"),
    [GALAXY]: channel("銀河 Galaxy", "靛堂"),
    [REI]: channel("澪Rei Channel", "子午計畫", "@rei"),
  }, ["預見娛樂", "子午計畫", "靛堂"]);

  it("lists only the channels that have a slug", () => {
    const channels = hubChannels(periodOf(listed), snapshot);
    expect(channels).toHaveLength(6);
    expect(channels.map((entry) => entry.channelId)).not.toContain(MINA_ID);
  });

  it("goes group by group in the order of the snapshot's groups, the VTubers with no group last, and by name inside a group", () => {
    // Names are compared with localeCompare("zh-Hant"), in which Han characters come before Latin letters and the letters go by the
    // alphabet, whatever their case: 「rei」 comes before 「Sakuro」, which a plain code point order would not do.
    expect(hubChannels(periodOf(listed), snapshot).map((entry) => entry.displayName)).toEqual([
      "瓦西瓦瓦", "実Hitomi", "rei", "Sakuro", "銀河 Galaxy", "Aino",
    ]);
    expect(hubChannels(periodOf(listed), snapshot).map((entry) => entry.group)).toEqual([
      "預見娛樂", "子午計畫", "子午計畫", "子午計畫", "靛堂", "個人勢",
    ]);
  });

  it("links to the main slug's page: the year's, or the month's with ?month=", () => {
    const year = hubChannels(periodOf(listed), snapshot).find((entry) => entry.channelId === HITOMI)!;
    expect(year.slug).toBe("hitomi");
    expect(year.href).toBe("/recap/2026/hitomi");
    const month = hubChannels(periodOf(listed, "2026-11"), snapshot).find((entry) => entry.channelId === HITOMI)!;
    expect(month.href).toBe("/recap/2026/hitomi?month=11");
    const october = hubChannels(periodOf(listed, "2026-10"), snapshot).find((entry) => entry.channelId === HITOMI)!;
    expect(october.href).toBe("/recap/2026/hitomi?month=10");
  });

  it("names a VTuber as the index does, and takes the rest from the snapshot", () => {
    expect(hubChannels(periodOf(listed), snapshot).find((entry) => entry.channelId === HITOMI)).toEqual({
      channelId: HITOMI, slug: "hitomi", displayName: "実Hitomi", avatar: "https://yt3.ggpht.com/hitomi-fresh=s800",
      group: "子午計畫", name: "実Hitomi Channel", handle: "@hitomi", href: "/recap/2026/hitomi",
    });
  });

  it("falls back to the registry's avatar for a channel whose snapshot entry has none", () => {
    const entry = hubChannels(periodOf(listed), snapshot).find((candidate) => candidate.channelId === SAKURO)!;
    expect(entry.avatar).toBe(channelProfiles[SAKURO]!.avatar);
    expect(entry.avatar).not.toBeNull();
  });

  it("lists a channel that has a slug although the snapshot does not know it, with the registry's name and avatar and no group", () => {
    const partial = snapshotOf({ [HITOMI]: channel("実Hitomi Channel", "子午計畫", "@hitomi") }, ["子午計畫"]);
    const entry = hubChannels(periodOf([{ id: GALAXY, displayName: "銀河 Galaxy" }]), partial)[0]!;
    expect(entry).toEqual({
      channelId: GALAXY, slug: "galaxy", displayName: "銀河 Galaxy", avatar: channelProfiles[GALAXY]!.avatar,
      group: "", name: channelProfiles[GALAXY]!.name, handle: null, href: "/recap/2026/galaxy",
    });
  });

  it("still lists everybody when there is no snapshot, with the registry's avatars and names, in no group and by name alone", () => {
    const channels = hubChannels(periodOf([
      { id: SAKURO, displayName: "Sakuro" }, { id: REI, displayName: "rei" }, { id: GALAXY, displayName: "Galaxy" }, { id: HITOMI, displayName: "Hitomi" },
      { id: MINA_ID, displayName: "汐月ミナ" },
    ]), null);
    // Without the groups 「Galaxy」 is not behind the VTubers of the group that comes first in the snapshot.
    expect(channels.map((entry) => entry.displayName)).toEqual(["Galaxy", "Hitomi", "rei", "Sakuro"]);
    expect(channels.every((entry) => entry.group === "" && entry.handle === null)).toBe(true);
    const hitomi = channels.find((entry) => entry.channelId === HITOMI)!;
    expect(hitomi.avatar).toBe(channelProfiles[HITOMI]!.avatar);
    expect(hitomi.name).toBe("実Hitomi Channel");
  });

  it("falls back to the name of the registry for an index that lists nobody by a name", () => {
    expect(hubChannels(periodOf([{ id: HITOMI, displayName: "" }]), null)[0]!.displayName).toBe("実Hitomi Channel");
  });

  it("lists nobody for a period that lists nobody", () => {
    expect(hubChannels(periodOf([]), snapshot)).toEqual([]);
  });
});

describe("matchesHubQuery", () => {
  const hitomi: HubChannel = {
    channelId: HITOMI, slug: "hitomi", displayName: "実Hitomi", avatar: null, group: "子午計畫", name: "実Hitomi Channel",
    handle: "@hitomi", href: "/recap/2026/hitomi",
  };

  it("matches everybody for a query that is empty or only spaces", () => {
    expect(matchesHubQuery(hitomi, "")).toBe(true);
    expect(matchesHubQuery(hitomi, "   ")).toBe(true);
  });

  it("matches the name in the recap, the name of the channel, the handle and the group", () => {
    expect(matchesHubQuery(hitomi, "実Hitomi")).toBe(true);
    expect(matchesHubQuery({ ...hitomi, displayName: "Another" }, "channel")).toBe(true);
    expect(matchesHubQuery(hitomi, "子午")).toBe(true);
    expect(matchesHubQuery({ ...hitomi, displayName: "Another", name: "Another Channel" }, "@hit")).toBe(true);
  });

  it("is the timeline picker's rule: trimmed, lower case, and `includes`", () => {
    expect(matchesHubQuery(hitomi, "  HITOMI ")).toBe(true);
    expect(matchesHubQuery(hitomi, "tomi")).toBe(true);
    expect(matchesHubQuery(hitomi, "hitomi channel")).toBe(true);
  });

  it("finds a handle with or without its @, since the snapshot's handles start with one", () => {
    const byHandle: HubChannel = { ...hitomi, displayName: "Another", name: "Another Channel", group: "" };
    expect(matchesHubQuery(byHandle, "hitomi")).toBe(true);
    expect(matchesHubQuery(byHandle, "@hitomi")).toBe(true);
    expect(matchesHubQuery(byHandle, "@HITOMI")).toBe(true);
  });

  it("matches 個人勢 to a VTuber with no group, and nothing is found by a handle that is not there", () => {
    expect(matchesHubQuery({ ...hitomi, group: "個人勢" }, "個人勢")).toBe(true);
    expect(matchesHubQuery({ ...hitomi, handle: null }, "@")).toBe(false);
  });

  it("does not match what is nowhere in the VTuber", () => {
    expect(matchesHubQuery(hitomi, "sakuro")).toBe(false);
    expect(matchesHubQuery(hitomi, "靛堂")).toBe(false);
  });
});
