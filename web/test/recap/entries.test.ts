import { describe, expect, it } from "vitest";
import { channelProfiles } from "@/lib/channel-aliases";
import {
  bannerChannelIds, bannerDismissKey, channelRecapLink, defaultHubPeriod, entryWindowEnd, homeBanner, hubChannels, hubPeriods, hubSections,
  matchesHubQuery, pickBannerFaces, withChannelOnly, withYearChannels, type HubChannel, type HubSection,
} from "@/lib/recap/entries";
import type { RecapIndex, RecapPeriod } from "@/lib/recap/types";
import type { Snapshot, SnapshotChannel } from "@/lib/types";
import { MINA_ID, partialYearIndex, recapIndex } from "../fixtures/recap";

// What the /recap hub lists (UI §9.3): the periods to pick from, the one that is picked until the reader picks another,
// and the VTubers who have a recap in it. The channels are the ones of the site's own registry, because a hub only lists a
// channel that has a slug there; 汐月ミナ is not in it, so she is the VTuber that the hub has no page for. The names the tests
// give them are their own, and are put in order by localeCompare("zh-Hant"), the hub's own rule, which has Han characters first.

const idOf = (slug: string): string => Object.entries(channelProfiles).find(([, profile]) => profile.slug === slug)![0];
const FOMIRA = idOf("hitomi");
const SEVARI = idOf("sakuromoonlit");
const PIA = idOf("rei");
const CERUNA = idOf("galaxy");
const ZELMARI = idOf("vaswawa");
const MERIN = idOf("otowaminach");
// A channel of the registry that no snapshot of these tests lists: the VTuber whom a snapshot that was read does not know.
const NOVA = idOf("mslin00");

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

// Who a period lists and what the snapshot knows of them, for the tests of the hub's list and of its sections. 汐月ミナ is not in the registry, so the
// hub has no page for her; 辰光企劃 has three VTubers in the snapshot, 蒼穹工坊 and 麟閣 one each, and Aino has no company.
const listed = [
  { id: MINA_ID, displayName: "汐月ミナ" },
  { id: MERIN, displayName: "Aino" },
  { id: FOMIRA, displayName: "碧Fomira" },
  { id: ZELMARI, displayName: "桃里桃桃" },
  { id: SEVARI, displayName: "Sevari" },
  { id: CERUNA, displayName: "鏡海 Ceruna" },
  { id: PIA, displayName: "pia" },
];
// The snapshot's list of groups is in an order of its own, by code point, which is neither the alphabet nor by size. The hub does not read it: it
// counts the VTubers that the snapshot has in each company.
const snapshot = snapshotOf({
  [MERIN]: channel("霞島千景 / MerinKayo", null, "@merinkayo"),
  [FOMIRA]: channel("碧Fomira Channel", "辰光企劃", "@fomira", "https://yt3.ggpht.com/fomira-fresh=s800"),
  [ZELMARI]: channel("桃里桃桃 Zelmari", "蒼穹工坊"),
  [SEVARI]: channel("紫Sevari Channel", "辰光企劃", "@sevari"),
  [CERUNA]: channel("鏡海 Ceruna", "麟閣"),
  [PIA]: channel("翠Pia Channel", "辰光企劃", "@pia"),
}, ["蒼穹工坊", "辰光企劃", "麟閣"]);

describe("hubChannels", () => {
  it("lists only the channels that have a slug", () => {
    const channels = hubChannels(periodOf(listed), snapshot);
    expect(channels).toHaveLength(6);
    expect(channels.map((entry) => entry.channelId)).not.toContain(MINA_ID);
  });

  it("goes company by company, the most VTubers in the snapshot first, then 個人勢, and by name inside each", () => {
    // 辰光企劃 has three VTubers and goes first; 蒼穹工坊 and 麟閣 have one each, so they go by name (zh-TW). Names inside a company are compared
    // with localeCompare("zh-Hant"), in which Han characters come before Latin letters and the letters go by the alphabet, whatever their case:
    // 「pia」 comes before 「Sevari」, which a plain code point order would not do.
    expect(hubChannels(periodOf(listed), snapshot).map((entry) => entry.displayName)).toEqual([
      "碧Fomira", "pia", "Sevari", "桃里桃桃", "鏡海 Ceruna", "Aino",
    ]);
    expect(hubChannels(periodOf(listed), snapshot).map((entry) => entry.group)).toEqual([
      "辰光企劃", "辰光企劃", "辰光企劃", "蒼穹工坊", "麟閣", "個人勢",
    ]);
  });

  it("orders the companies by how many VTubers the snapshot has, not by how many the period lists", () => {
    // 麟閣 has three VTubers in this snapshot and 辰光企劃 two, while the period lists two of 辰光企劃 and one of 麟閣: counted by the period,
    // 辰光企劃 would come first.
    const reversed = snapshotOf({
      [CERUNA]: channel("鏡海 Ceruna", "麟閣"),
      [ZELMARI]: channel("桃里桃桃 Zelmari", "麟閣"),
      [MERIN]: channel("霞島千景 / MerinKayo", "麟閣"),
      [FOMIRA]: channel("碧Fomira Channel", "辰光企劃"),
      [SEVARI]: channel("紫Sevari Channel", "辰光企劃"),
    }, ["辰光企劃", "麟閣"]);
    const period = periodOf([
      { id: FOMIRA, displayName: "碧Fomira" }, { id: SEVARI, displayName: "Sevari" }, { id: CERUNA, displayName: "鏡海 Ceruna" },
    ]);
    expect(hubChannels(period, reversed).map((entry) => entry.displayName)).toEqual(["鏡海 Ceruna", "碧Fomira", "Sevari"]);
  });

  it("counts and files a VTuber by the name of their company without the spaces round it, and takes a group of spaces alone for 個人勢", () => {
    // 麟閣 has one VTuber whose group is written plain and one whose group has a space on each side, 蒼穹工坊 one. Counted as written, the padded name would be a company of its own,
    // 麟閣 and 蒼穹工坊 would have one VTuber each, and 蒼穹工坊 would go first by name. Counted trimmed, 麟閣 has two and goes first.
    const padded = snapshotOf({
      [SEVARI]: channel("紫Sevari Channel", "麟閣"),
      [PIA]: channel("翠Pia Channel", " 麟閣 "),
      [ZELMARI]: channel("桃里桃桃 Zelmari", "蒼穹工坊"),
      [MERIN]: channel("霞島千景 / MerinKayo", "   "),
    }, ["蒼穹工坊", "麟閣"]);
    const period = periodOf([
      { id: SEVARI, displayName: "Sevari" }, { id: PIA, displayName: "pia" }, { id: ZELMARI, displayName: "桃里桃桃" }, { id: MERIN, displayName: "Aino" },
    ]);
    const channels = hubChannels(period, padded);
    expect(channels.map((entry) => entry.displayName)).toEqual(["pia", "Sevari", "桃里桃桃", "Aino"]);
    // The padded VTuber is filed under 麟閣, and so is on its shelf; a group of spaces alone names no company, so that VTuber has none.
    expect(channels.map((entry) => entry.group)).toEqual(["麟閣", "麟閣", "蒼穹工坊", "個人勢"]);
    expect(hubSections(channels, true).map(({ heading, channels: shelf }) => [heading, shelf.map((entry) => entry.displayName)])).toEqual([
      ["麟閣", ["pia", "Sevari"]], ["蒼穹工坊", ["桃里桃桃"]], ["個人勢", ["Aino"]],
    ]);
  });

  it("puts those that the snapshot does not list after 個人勢", () => {
    const channels = hubChannels(periodOf([...listed, { id: NOVA, displayName: "Nova" }]), snapshot);
    expect(channels.map((entry) => entry.displayName)).toEqual(["碧Fomira", "pia", "Sevari", "桃里桃桃", "鏡海 Ceruna", "Aino", "Nova"]);
    expect(channels.at(-1)!.group).toBe("");
    // They are not ranked by name among 個人勢: a name that sorts ahead of Aino's still comes after it.
    const early = hubChannels(periodOf([...listed, { id: NOVA, displayName: "Abel" }]), snapshot);
    expect(early.map((entry) => entry.displayName).slice(-2)).toEqual(["Aino", "Abel"]);
  });

  it("links to the main slug's page: the year's, or the month's with ?month=", () => {
    const year = hubChannels(periodOf(listed), snapshot).find((entry) => entry.channelId === FOMIRA)!;
    expect(year.slug).toBe("hitomi");
    expect(year.href).toBe("/recap/2026/hitomi");
    const month = hubChannels(periodOf(listed, "2026-11"), snapshot).find((entry) => entry.channelId === FOMIRA)!;
    expect(month.href).toBe("/recap/2026/hitomi?month=11");
    const october = hubChannels(periodOf(listed, "2026-10"), snapshot).find((entry) => entry.channelId === FOMIRA)!;
    expect(october.href).toBe("/recap/2026/hitomi?month=10");
  });

  it("names a VTuber as the index does, and takes the rest from the snapshot", () => {
    expect(hubChannels(periodOf(listed), snapshot).find((entry) => entry.channelId === FOMIRA)).toEqual({
      channelId: FOMIRA, slug: "hitomi", displayName: "碧Fomira", avatar: "https://yt3.ggpht.com/fomira-fresh=s800",
      group: "辰光企劃", name: "碧Fomira Channel", handle: "@fomira", href: "/recap/2026/hitomi",
    });
  });

  it("falls back to the registry's avatar for a channel whose snapshot entry has none", () => {
    const entry = hubChannels(periodOf(listed), snapshot).find((candidate) => candidate.channelId === SEVARI)!;
    expect(entry.avatar).toBe(channelProfiles[SEVARI]!.avatar);
    expect(entry.avatar).not.toBeNull();
  });

  it("lists a channel that has a slug although the snapshot does not know it, with the registry's name and avatar and no group", () => {
    const partial = snapshotOf({ [FOMIRA]: channel("碧Fomira Channel", "辰光企劃", "@fomira") }, ["辰光企劃"]);
    const entry = hubChannels(periodOf([{ id: CERUNA, displayName: "鏡海 Ceruna" }]), partial)[0]!;
    expect(entry).toEqual({
      channelId: CERUNA, slug: "galaxy", displayName: "鏡海 Ceruna", avatar: channelProfiles[CERUNA]!.avatar,
      group: "", name: channelProfiles[CERUNA]!.name, handle: null, href: "/recap/2026/galaxy",
    });
  });

  it("still lists everybody when there is no snapshot, with the registry's avatars and names, in no group and by name alone", () => {
    const channels = hubChannels(periodOf([
      { id: SEVARI, displayName: "Sevari" }, { id: PIA, displayName: "pia" }, { id: CERUNA, displayName: "Ceruna" }, { id: FOMIRA, displayName: "Fomira" },
      { id: MINA_ID, displayName: "汐月ミナ" },
    ]), null);
    // With no companies to go by, 「Ceruna」 is not behind the VTubers of the company that would have gone first.
    expect(channels.map((entry) => entry.displayName)).toEqual(["Ceruna", "Fomira", "pia", "Sevari"]);
    expect(channels.every((entry) => entry.group === "" && entry.handle === null)).toBe(true);
    const fomira = channels.find((entry) => entry.channelId === FOMIRA)!;
    expect(fomira.avatar).toBe(channelProfiles[FOMIRA]!.avatar);
    expect(fomira.name).toBe("実Hitomi Channel");
  });

  it("falls back to the name of the registry for an index that lists nobody by a name", () => {
    expect(hubChannels(periodOf([{ id: FOMIRA, displayName: "" }]), null)[0]!.displayName).toBe("実Hitomi Channel");
  });

  it("lists nobody for a period that lists nobody", () => {
    expect(hubChannels(periodOf([]), snapshot)).toEqual([]);
  });
});

describe("hubSections", () => {
  /** What a reader takes in of the sections: each heading, and the names under it. */
  const seen = (sections: HubSection[]) => sections.map(({ heading, channels }) => [heading, channels.map((entry) => entry.displayName)]);

  it("splits the list where the company changes, under the company's name", () => {
    expect(seen(hubSections(hubChannels(periodOf(listed), snapshot), true))).toEqual([
      ["辰光企劃", ["碧Fomira", "pia", "Sevari"]],
      ["蒼穹工坊", ["桃里桃桃"]],
      ["麟閣", ["鏡海 Ceruna"]],
      ["個人勢", ["Aino"]],
    ]);
  });

  it("heads those that the snapshot does not list 「其他」", () => {
    const sections = hubSections(hubChannels(periodOf([...listed, { id: NOVA, displayName: "Nova" }]), snapshot), true);
    expect(seen(sections).at(-1)).toEqual(["其他", ["Nova"]]);
    expect(sections.map(({ heading }) => heading)).toEqual(["辰光企劃", "蒼穹工坊", "麟閣", "個人勢", "其他"]);
  });

  it("is one section with no heading without a snapshot", () => {
    const sections = hubSections(hubChannels(periodOf(listed), null), false);
    expect(sections).toHaveLength(1);
    expect(sections[0]!.heading).toBeNull();
    // By name alone, the Han ones first (localeCompare("zh-Hant")).
    expect(sections[0]!.channels.map((entry) => entry.displayName)).toEqual(["桃里桃桃", "碧Fomira", "鏡海 Ceruna", "Aino", "pia", "Sevari"]);
  });

  it("keeps the companies where they were when a search leaves some out", () => {
    const channels = hubChannels(periodOf(listed), snapshot).filter((entry) => entry.group !== "蒼穹工坊");
    expect(hubSections(channels, true).map(({ heading }) => heading)).toEqual(["辰光企劃", "麟閣", "個人勢"]);
  });

  it("has no section for nobody", () => {
    expect(hubSections([], true)).toEqual([]);
    expect(hubSections([], false)).toEqual([]);
  });
});

describe("matchesHubQuery", () => {
  const fomira: HubChannel = {
    channelId: FOMIRA, slug: "fomira", displayName: "碧Fomira", avatar: null, group: "辰光企劃", name: "碧Fomira Channel",
    handle: "@fomira", href: "/recap/2026/fomira",
  };

  it("matches everybody for a query that is empty or only spaces", () => {
    expect(matchesHubQuery(fomira, "")).toBe(true);
    expect(matchesHubQuery(fomira, "   ")).toBe(true);
  });

  it("matches the name in the recap, the name of the channel, the handle and the group", () => {
    expect(matchesHubQuery(fomira, "碧Fomira")).toBe(true);
    expect(matchesHubQuery({ ...fomira, displayName: "Another" }, "channel")).toBe(true);
    expect(matchesHubQuery(fomira, "辰光")).toBe(true);
    expect(matchesHubQuery({ ...fomira, displayName: "Another", name: "Another Channel" }, "@fom")).toBe(true);
  });

  it("is the timeline picker's rule: trimmed, lower case, and `includes`", () => {
    expect(matchesHubQuery(fomira, "  FOMIRA ")).toBe(true);
    expect(matchesHubQuery(fomira, "mira")).toBe(true);
    expect(matchesHubQuery(fomira, "fomira channel")).toBe(true);
  });

  it("finds a handle with or without its @, since the snapshot's handles start with one", () => {
    const byHandle: HubChannel = { ...fomira, displayName: "Another", name: "Another Channel", group: "" };
    expect(matchesHubQuery(byHandle, "fomira")).toBe(true);
    expect(matchesHubQuery(byHandle, "@fomira")).toBe(true);
    expect(matchesHubQuery(byHandle, "@FOMIRA")).toBe(true);
  });

  it("matches 個人勢 to a VTuber with no group, and nothing is found by a handle that is not there", () => {
    expect(matchesHubQuery({ ...fomira, group: "個人勢" }, "個人勢")).toBe(true);
    expect(matchesHubQuery({ ...fomira, handle: null }, "@")).toBe(false);
  });

  it("does not match what is nowhere in the VTuber", () => {
    expect(matchesHubQuery(fomira, "sevari")).toBe(false);
    expect(matchesHubQuery(fomira, "麟閣")).toBe(false);
  });
});

// The entry points on the timeline (UI §9.1, §9.2): the banner on the home page and the link on the page of a VTuber. Both lead with the
// year's recap from its publication until the end of February after it, and then, for the link, with the newest month. Fictional 汐月ミナ
// is the VTuber of the fixtures, and the registry channel that the tests call Fomira is the one who is listed beside her where a test needs a second one.

const jan = Date.UTC(2027, 0, 10);
const mar = Date.UTC(2027, 2, 2);
const NOBODY = "UCnobodyFictional000000000";

/** The fixtures' index in which only these periods list 汐月ミナ; the others are published too, and list somebody else. */
function listedOnlyIn(...periodIds: string[]): RecapIndex {
  const index = recapIndex();
  for (const period of index.periods) {
    if (!periodIds.includes(period.id)) period.channels = [{ id: NOBODY, displayName: "別人" }];
  }
  return index;
}

/** The fixtures' index with the month 2027-02 in front of the rest, which lists 汐月ミナ. */
function indexInFebruary(): RecapIndex {
  const index = recapIndex();
  index.periods.unshift({ ...index.periods[1]!, id: "2027-02", from: "2027-02-01", to: "2027-02-28" });
  return index;
}

/** The fixtures' index in which every period lists Fomira after 汐月ミナ. */
function crowdedIndex(): RecapIndex {
  const index = recapIndex();
  for (const period of index.periods) period.channels.push({ id: FOMIRA, displayName: "Fomira" });
  return index;
}

describe("homeBanner", () => {
  it("is the year whose recap is out, from its publication until the end of February after it", () => {
    expect(homeBanner(recapIndex(), jan)).toEqual({ year: 2026 });
    expect(homeBanner(recapIndex(), taipei("2027-02-28T23:59:59"))).toEqual({ year: 2026 });
  });

  it("is gone from 3/1 on, Taipei time", () => {
    expect(homeBanner(recapIndex(), mar)).toBeNull();
    expect(homeBanner(recapIndex(), taipei("2027-03-01T00:00:00"))).toBeNull();
  });

  it("waits for the year's publication", () => {
    expect(homeBanner(recapIndex(), Date.UTC(2027, 0, 5, 3, 59))).toBeNull();
    expect(homeBanner(recapIndex(), Date.UTC(2027, 0, 5, 4, 0))).toEqual({ year: 2026 });
  });

  it("goes by the recap of the year, and months alone or no period at all have none", () => {
    expect(homeBanner(indexOf("2026-12", "2026-11", "2026-10"), jan)).toBeNull();
    expect(homeBanner({ ...recapIndex(), periods: [] }, jan)).toBeNull();
  });

  it("is the year that has its window open, whichever years are in the index", () => {
    const index = recapIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31", publishedAt: "2028-01-05T04:00:00Z" });
    expect(homeBanner(index, jan)).toEqual({ year: 2026 });
    expect(homeBanner(index, taipei("2027-06-01T12:00:00"))).toBeNull();
    expect(homeBanner(index, taipei("2028-01-10T12:00:00"))).toEqual({ year: 2027 });
  });

  it("does not read who is listed", () => {
    expect(homeBanner(listedOnlyIn(), jan)).toEqual({ year: 2026 });
  });
});

describe("bannerDismissKey", () => {
  it("is one key for each year, so that closing the banner of a year leaves the next year's", () => {
    expect(bannerDismissKey(2026)).toBe("recap-banner-dismissed:2026");
    expect(bannerDismissKey(2027)).toBe("recap-banner-dismissed:2027");
  });
});

describe("channelRecapLink", () => {
  const link = (index: RecapIndex, nowMs: number) => channelRecapLink(index, MINA_ID, "mina", nowMs);

  it("leads with the year's recap while its window is open, and says which months there are besides", () => {
    expect(link(recapIndex(), jan)).toEqual({ href: "/recap/2026/mina", title: "汐月ミナ的 2026 直播回顧", note: "也有 10 到 12 月的月回顧" });
  });

  it("leads with the newest month recap that lists the VTuber from 3/1 on, with no note", () => {
    expect(link(recapIndex(), mar)).toEqual({ href: "/recap/2026/mina?month=12", title: "汐月ミナ的 2026 年 12 月直播回顧", note: null });
    expect(link(recapIndex(), taipei("2027-03-01T00:00:00"))?.href).toBe("/recap/2026/mina?month=12");
    expect(link(recapIndex(), taipei("2027-02-28T23:59:59"))?.href).toBe("/recap/2026/mina");
  });

  it("leads with the newest month there is, whichever year it is of", () => {
    expect(link(indexInFebruary(), mar)).toEqual({ href: "/recap/2027/mina?month=2", title: "汐月ミナ的 2027 年 2 月直播回顧", note: null });
  });

  it("skips a newer month that does not list the VTuber, and takes the newest that does", () => {
    const index = indexInFebruary();
    for (const id of ["2027-02", "2026-12"]) index.periods.find((period) => period.id === id)!.channels = [{ id: NOBODY, displayName: "別人" }];
    expect(link(index, mar)).toEqual({ href: "/recap/2026/mina?month=11", title: "汐月ミナ的 2026 年 11 月直播回顧", note: null });
  });

  it("leads with the year's recap when that is all the VTuber has, with no note, inside the window and after it", () => {
    const index = listedOnlyIn("2026");
    expect(link(index, jan)).toEqual({ href: "/recap/2026/mina", title: "汐月ミナ的 2026 直播回顧", note: null });
    expect(link(index, mar)).toEqual({ href: "/recap/2026/mina", title: "汐月ミナ的 2026 直播回顧", note: null });
  });

  it("says 「也有 11 月的月回顧」 for a single month, and 「也有 M 到 N 月的月回顧」 from the first month there is to the last", () => {
    expect(link(listedOnlyIn("2026", "2026-11"), jan)?.note).toBe("也有 11 月的月回顧");
    expect(link(listedOnlyIn("2026", "2026-12", "2026-11"), jan)?.note).toBe("也有 11 到 12 月的月回顧");
    expect(link(listedOnlyIn("2026", "2026-10", "2026-11"), jan)?.note).toBe("也有 10 到 11 月的月回顧");
  });

  it("counts the months of that year only, not the January that is out in February", () => {
    expect(link(indexInJanuary(), taipei("2027-02-15T12:00:00"))).toEqual({
      href: "/recap/2026/mina", title: "汐月ミナ的 2026 直播回顧", note: "也有 10 到 12 月的月回顧",
    });
  });

  it("goes to the newest month when the window is open but the year's recap does not list the VTuber, and there is no note to be said", () => {
    expect(link(listedOnlyIn("2026-12", "2026-11"), jan)).toEqual({
      href: "/recap/2026/mina?month=12", title: "汐月ミナ的 2026 年 12 月直播回顧", note: null,
    });
  });

  it("goes to the newest month until the year's recap is out", () => {
    expect(link(recapIndex(), Date.UTC(2027, 0, 5, 3, 59))?.href).toBe("/recap/2026/mina?month=12");
    expect(link(recapIndex(), Date.UTC(2027, 0, 5, 4, 0))?.href).toBe("/recap/2026/mina");
  });

  it("has no link for a VTuber whom no period lists, or when there is no period", () => {
    expect(channelRecapLink(recapIndex(), NOBODY, "nobody", jan)).toBeNull();
    expect(channelRecapLink(recapIndex(), NOBODY, "nobody", mar)).toBeNull();
    expect(link({ ...recapIndex(), periods: [] }, jan)).toBeNull();
    expect(link(listedOnlyIn(), jan)).toBeNull();
  });

  it("names the VTuber as the period it links to does", () => {
    const index = recapIndex();
    index.periods.find((period) => period.id === "2026-12")!.channels = [{ id: MINA_ID, displayName: "Mina" }];
    expect(link(index, jan)?.title).toBe("汐月ミナ的 2026 直播回顧");
    expect(link(index, mar)?.title).toBe("Mina的 2026 年 12 月直播回顧");
  });

  it("names a VTuber whom the index lists by no name as the registry does, and links nobody it cannot name", () => {
    const index = recapIndex();
    for (const period of index.periods) period.channels = [{ id: FOMIRA, displayName: "" }, { id: NOBODY, displayName: "" }];
    expect(channelRecapLink(index, FOMIRA, "hitomi", jan)).toEqual({
      href: "/recap/2026/hitomi", title: "実Hitomi Channel的 2026 直播回顧", note: "也有 10 到 12 月的月回顧",
    });
    expect(channelRecapLink(index, NOBODY, "nobody", jan)).toBeNull();
  });

  it("uses the slug it is given", () => {
    expect(channelRecapLink(recapIndex(), MINA_ID, "someone-else", jan)?.href).toBe("/recap/2026/someone-else");
    expect(channelRecapLink(recapIndex(), MINA_ID, "someone-else", mar)?.href).toBe("/recap/2026/someone-else?month=12");
  });
});

// A year published early, the 2026 year counted to 11/30 while it is open, ends on the day its last month does, so the Worker lists it before that
// month. The fixture dates its publication 12/14, and from that day both entry points lead with it (isOpenYear). December is not published yet.
describe("a year published early, counted to 11/30", () => {
  const publishedOn = Date.parse("2026-12-14T04:00:00Z");

  it("is listed before the month that ends on the same day, with no December", () => {
    expect(hubPeriods(partialYearIndex())).toEqual([
      { id: "2026", label: "2026 年度", year: 2026, month: null },
      { id: "2026-11", label: "11 月", year: 2026, month: 11 },
      { id: "2026-10", label: "10 月", year: 2026, month: 10 },
    ]);
  });

  it("is the period the hub is on by default, from the day it is published", () => {
    expect(defaultHubPeriod(partialYearIndex(), publishedOn)).toBe("2026");
  });

  it("opens the banner on the home page from the day it is published", () => {
    expect(homeBanner(partialYearIndex(), publishedOn)).toEqual({ year: 2026 });
  });

  it("leads the link on a VTuber's page from that day, naming only the months that are there", () => {
    expect(channelRecapLink(partialYearIndex(), MINA_ID, "mina", publishedOn)).toEqual({
      href: "/recap/2026/mina", title: "汐月ミナ的 2026 直播回顧", note: "也有 10 到 11 月的月回顧",
    });
  });
});

// The home page is sent the lists of VTubers of the year's recap and none of the months', since the banner draws three of the year's VTubers and reads
// nothing of the months' (the page is seen far more often than a recap is).
describe("withYearChannels", () => {
  it("keeps the year's channels and thins the months", () => {
    const thin = withYearChannels(crowdedIndex());
    expect(thin.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
    expect(thin.periods.map((period) => period.channels)).toEqual([
      [{ id: MINA_ID, displayName: "汐月ミナ" }, { id: FOMIRA, displayName: "Fomira" }], [], [], [],
    ]);
  });

  it("keeps the rest of the index as it was", () => {
    const expected = crowdedIndex();
    for (const period of expected.periods) if (period.kind === "month") period.channels = [];
    expect(withYearChannels(crowdedIndex())).toEqual(expected);
  });

  it("keeps the channels of every year there is, and thins the months of each", () => {
    const index = crowdedIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31" }, { ...index.periods[1]!, id: "2027-01", from: "2027-01-01", to: "2027-01-31" });
    expect(withYearChannels(index).periods.map((period) => [period.id, period.channels.length])).toEqual([
      ["2027", 2], ["2027-01", 0], ["2026", 2], ["2026-12", 0], ["2026-11", 0], ["2026-10", 0],
    ]);
  });

  it("leaves the index it is given as it was", () => {
    const index = crowdedIndex();
    withYearChannels(index);
    expect(index).toEqual(crowdedIndex());
  });

  it("gives the banner the answer the whole index gives, at any time", () => {
    for (const now of [Date.UTC(2027, 0, 5, 3, 59), jan, taipei("2027-02-28T23:59:59"), mar, taipei("2028-01-10T12:00:00")]) {
      expect(homeBanner(withYearChannels(crowdedIndex()), now)).toEqual(homeBanner(crowdedIndex(), now));
    }
    expect(homeBanner(withYearChannels(crowdedIndex()), jan)).toEqual({ year: 2026 });
  });

  it("has nobody in any period when no period is a year", () => {
    expect(withYearChannels(indexOf("2026-12", "2026-11")).periods.map((period) => period.channels)).toEqual([[], []]);
  });
});

describe("bannerChannelIds", () => {
  it("lists the channels of a year", () => {
    expect(bannerChannelIds(crowdedIndex(), 2026)).toEqual([MINA_ID, FOMIRA]);
  });

  it("reads the year's recap and no month's, and lists nobody for a year that has none", () => {
    const index = crowdedIndex();
    index.periods.find((period) => period.id === "2026-12")!.channels = [{ id: NOBODY, displayName: "別人" }];
    expect(bannerChannelIds(index, 2026)).toEqual([MINA_ID, FOMIRA]);
    expect(bannerChannelIds(index, 2025)).toEqual([]);
    expect(bannerChannelIds(indexOf("2026-12", "2026-11"), 2026)).toEqual([]);
    expect(bannerChannelIds({ ...recapIndex(), periods: [] }, 2026)).toEqual([]);
  });

  it("takes the year that it is asked for, whichever years are in the index", () => {
    const index = crowdedIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31", channels: [{ id: NOBODY, displayName: "別人" }] });
    expect(bannerChannelIds(index, 2027)).toEqual([NOBODY]);
    expect(bannerChannelIds(index, 2026)).toEqual([MINA_ID, FOMIRA]);
  });

  it("lists the same channels from the index that the home page is sent as from the whole one", () => {
    expect(bannerChannelIds(withYearChannels(crowdedIndex()), 2026)).toEqual(bannerChannelIds(crowdedIndex(), 2026));
  });

  it("lists nobody from an index whose periods have no list of VTubers", () => {
    const index = crowdedIndex();
    for (const period of index.periods) period.channels = [];
    expect(bannerChannelIds(index, 2026)).toEqual([]);
  });
});

/** A seeded `random` (mulberry32): the same numbers for the same seed, each in [0, 1). */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

describe("pickBannerFaces", () => {
  const six = ["a", "b", "c", "d", "e", "f"];

  it("draws three faces, none twice, all of them when fewer, and none from none", () => {
    for (let seed = 1; seed <= 200; seed++) {
      const drawn = pickBannerFaces(six, 3, seeded(seed));
      expect(drawn).toHaveLength(3);
      expect(new Set(drawn).size).toBe(3);
      for (const face of drawn) expect(six).toContain(face);
    }
    // Fewer than are asked for: every one that there is, whatever the order of the draw.
    expect([...pickBannerFaces(["a", "b"], 3, seeded(7))].sort()).toEqual(["a", "b"]);
    expect(pickBannerFaces(["a"], 3, seeded(7))).toEqual(["a"]);
    expect([...pickBannerFaces(["a", "b", "c"], 3, seeded(7))].sort()).toEqual(["a", "b", "c"]);
    // Nobody to draw.
    expect(pickBannerFaces([], 3, seeded(7))).toEqual([]);
    expect(pickBannerFaces(six, 0, seeded(7))).toEqual([]);
  });

  it("draws with the random it is given: the same one draws the same, another draws another, and any of them can come up", () => {
    expect(pickBannerFaces(six, 3, seeded(5))).toEqual(pickBannerFaces(six, 3, seeded(5)));
    const draws = new Set<string>();
    const seen = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const drawn = pickBannerFaces(six, 3, seeded(seed));
      draws.add(drawn.join(""));
      for (const face of drawn) seen.add(face);
    }
    expect(draws.size).toBeGreaterThan(20);
    expect([...seen].sort()).toEqual(six);
    // A random that always says 0 takes the first of what is left, three times.
    expect(pickBannerFaces(six, 3, () => 0)).toEqual(["a", "b", "c"]);
  });

  it("draws from the end of the list too, and never past it, for a random that is as high as it gets", () => {
    const drawn = pickBannerFaces(six, 3, () => 0.9999999);
    expect(new Set(drawn).size).toBe(3);
    expect(drawn.every((face) => six.includes(face))).toBe(true);
  });

  it("draws about as often each of them, and leaves the list it is given as it was", () => {
    const given = [...six];
    const counts = new Map<string, number>();
    const random = seeded(99);
    for (let round = 0; round < 3000; round++) {
      for (const face of pickBannerFaces(given, 3, random)) counts.set(face, (counts.get(face) ?? 0) + 1);
    }
    expect(given).toEqual(six);
    // Each of the six is in half of the draws: 1500 of 3000, give or take a hundred and fifty.
    for (const face of six) expect(Math.abs((counts.get(face) ?? 0) - 1500)).toBeLessThan(150);
  });
});

describe("withChannelOnly", () => {
  it("keeps the VTuber in every period that lists them, and nobody else", () => {
    const thin = withChannelOnly(crowdedIndex(), FOMIRA);
    expect(thin.periods.map((period) => period.channels)).toEqual(Array.from({ length: 4 }, () => [{ id: FOMIRA, displayName: "Fomira" }]));
  });

  it("keeps every period, the ones that do not list the VTuber among them: what is thinned is the lists", () => {
    const index = listedOnlyIn("2026");
    const thin = withChannelOnly(index, MINA_ID);
    expect(thin.periods.map((period) => period.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
    expect(thin.periods.map((period) => period.channels.length)).toEqual([1, 0, 0, 0]);
    expect({ ...thin, periods: [] }).toEqual({ ...index, periods: [] });
  });

  it("leaves the index it is given as it was", () => {
    const index = crowdedIndex();
    withChannelOnly(index, MINA_ID);
    expect(index).toEqual(crowdedIndex());
  });

  it("has nobody in a period for a VTuber that none of them lists", () => {
    expect(withChannelOnly(crowdedIndex(), NOBODY).periods.map((period) => period.channels)).toEqual([[], [], [], []]);
  });

  it.each<[string, () => RecapIndex]>([
    ["the fixtures", crowdedIndex],
    ["with a January of the next year", () => { const index = indexInJanuary(); index.periods[2]!.channels.push({ id: FOMIRA, displayName: "Fomira" }); return index; }],
    ["with a February of the next year", () => { const index = indexInFebruary(); index.periods[0]!.channels = [{ id: FOMIRA, displayName: "Fomira" }]; return index; }],
    ["where only the year lists the VTuber", () => { const index = listedOnlyIn("2026"); index.periods[1]!.channels.push({ id: FOMIRA, displayName: "Fomira" }); return index; }],
    ["where only a month lists the VTuber", () => listedOnlyIn("2026-11")],
  ])("gives the link the answer the whole index gives, at any time: %s", (_name, make) => {
    const nows = [Date.UTC(2027, 0, 5, 3, 59), jan, taipei("2027-02-28T23:59:59"), mar, taipei("2028-01-10T12:00:00")];
    for (const channelId of [MINA_ID, FOMIRA]) {
      for (const now of nows) {
        expect(channelRecapLink(withChannelOnly(make(), channelId), channelId, "slug", now)).toEqual(channelRecapLink(make(), channelId, "slug", now));
      }
    }
  });
});
