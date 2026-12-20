import { describe, expect, it, vi } from "vitest";
import { UNGROUPED_FILTER_VALUE, type VTuberChoice } from "@/lib/filter";
import { matchesHubQuery, type HubChannel } from "@/lib/recap/entries";
import { hubChoices, hubGroupOf, hubHref, matchesHubFilter, parseHubFilter, type HubFilter } from "@/lib/recap/hub-filter";

// What the /recap hub keeps in its address, and what it offers the picker: the company and the search that the address holds, and the choices that the period's VTubers make.
// The VTubers are made up, in the order that `hubChannels` lists them (company by company, then 個人勢, then those that the snapshot does not list, whose group is empty), and
// their names are chosen so that a search finds the ones the tests say: 「a」 finds all of them but Merin, whose name, handle and group have none, and 「pi」 finds only Pia.

const vtuber = (id: string, displayName: string, group: string, handle: string | null, avatar: string | null): HubChannel => ({
  channelId: id, slug: id, displayName, avatar, group, name: `${displayName} VT`, handle, href: `/recap/2026/${id}`,
});

const c1 = vtuber("c1", "Fomira", "辰光企劃", "@fomira", "https://img.test/c1.png");
const c2 = vtuber("c2", "Pia", "辰光企劃", "@pia_vt", "https://img.test/c2.png");
const c3 = vtuber("c3", "鏡海 Ceruna", "麟閣", "@ceruna", "https://img.test/c3.png");
const c4 = vtuber("c4", "Merin", "個人勢", "@merin", "https://img.test/c4.png");
const c5 = vtuber("c5", "Nova", "", null, null);
const ALL = [c1, c2, c3, c4, c5];
/** The same five as a hub with no snapshot lists them: `hubChannels` leaves every group empty then, since nobody's company is known. */
const NO_SNAPSHOT = ALL.map((channel) => ({ ...channel, group: "" }));

const NO_FILTER: HubFilter = { group: null, query: "" };
const ids = (list: readonly { channelId: string }[]) => list.map(({ channelId }) => channelId);
/** What the picker is given for a VTuber: the name that the recap gives them, nothing dimmed, and the company it files them under. */
const choice = (channel: HubChannel, group: string | null): VTuberChoice => ({
  channelId: channel.channelId, name: channel.displayName, avatar: channel.avatar, group, itemCount: 1, matches: true,
});

describe("parseHubFilter", () => {
  const read = (search: string) => parseHubFilter(new URLSearchParams(search));

  it("reads the company and the search from the address", () => {
    expect(read("?group=ungrouped&q=se")).toEqual({ group: UNGROUPED_FILTER_VALUE, query: "se" });
    expect(read("?group=其他")).toEqual({ group: "其他", query: "" });
    expect(read("?group=&q=")).toEqual({ group: null, query: "" });
    expect(read("")).toEqual({ group: null, query: "" });
  });

  it("takes a company as the home page does: a name with spaces round it is the name, and spaces alone are no company", () => {
    expect(read(`?group=${encodeURIComponent(" 麟閣 ")}`).group).toBe("麟閣");
    expect(read("?group=%20%20").group).toBeNull();
  });

  it("keeps the search as it was typed, spaces and all, so that the field shows what the address holds", () => {
    expect(read("?q=%20a%20b%20").query).toBe(" a b ");
  });
});

describe("hubHref", () => {
  it("writes the period, the company and the search in that order, and nothing that is empty", () => {
    // A company's name and a search may hold what an address uses for itself, and each is written escaped and read back as it was.
    const written: [string | null, HubFilter, string][] = [
      ["2026", { group: "辰光企劃", query: "sa" }, `/recap?period=2026&group=${encodeURIComponent("辰光企劃")}&q=sa`],
      [null, { group: UNGROUPED_FILTER_VALUE, query: "" }, "/recap?group=ungrouped"],
      [null, NO_FILTER, "/recap"],
      ["2026-11", { group: null, query: "a b" }, "/recap?period=2026-11&q=a+b"],
      ["2026", { group: "夜&燈 社+=#%", query: "a&b=c #d+e%" }, "/recap?period=2026&group=%E5%A4%9C%26%E7%87%88+%E7%A4%BE%2B%3D%23%25&q=a%26b%3Dc+%23d%2Be%25"],
    ];
    for (const [period, filter, href] of written) {
      expect(hubHref(period, filter)).toBe(href);
      expect(parseHubFilter(new URL(href, "https://x.test").searchParams)).toEqual(filter);
    }
  });

  // `URLSearchParams.size` came with Chrome and Edge 113, Firefox 112 and Safari 17, and the site's floor is Next's own: Chrome and Edge 111, Firefox 111 and Safari 16.4. Where there is no `size` it reads `undefined`, which is falsy,
  // and an address that is decided by it is the bare `/recap` for every period, company and search. So the address is decided by what is written, and a browser with no `size` writes the same addresses.
  it("writes the same addresses in a browser whose URLSearchParams has no size", () => {
    const size = vi.spyOn(URLSearchParams.prototype, "size", "get").mockReturnValue(undefined as unknown as number);
    try {
      expect(new URLSearchParams("a=b").size).toBeUndefined();
      expect(hubHref("2026", { group: "辰光企劃", query: "sa" })).toBe(`/recap?period=2026&group=${encodeURIComponent("辰光企劃")}&q=sa`);
      expect(hubHref(null, { group: UNGROUPED_FILTER_VALUE, query: "" })).toBe("/recap?group=ungrouped");
      expect(hubHref(null, NO_FILTER)).toBe("/recap");
    } finally {
      size.mockRestore();
    }
    expect(new URLSearchParams("a=b").size).toBe(1);
  });
});

describe("hubGroupOf", () => {
  it("names a VTuber's company as the picker does", () => {
    expect(hubGroupOf(c1, true)).toBe("辰光企劃");
    expect(hubGroupOf(c4, true)).toBe(UNGROUPED_FILTER_VALUE);
    expect(hubGroupOf(c5, true)).toBe("其他");
    for (const channel of ALL) expect(hubGroupOf(channel, false)).toBeNull();
  });
});

describe("matchesHubFilter", () => {
  const found = (filter: HubFilter, hasSnapshot = true) => ids(ALL.filter((channel) => matchesHubFilter(channel, hasSnapshot, filter)));

  it("finds a VTuber by the company and the search together", () => {
    expect(found({ group: "辰光企劃", query: "pi" })).toEqual(["c2"]);
    expect(found({ group: UNGROUPED_FILTER_VALUE, query: "" })).toEqual(["c4"]);
    expect(found({ group: "其他", query: "" })).toEqual(["c5"]);
    // The company and the search must both agree, and with neither, everybody is found.
    expect(found({ group: "辰光企劃", query: "" })).toEqual(["c1", "c2"]);
    expect(found({ group: "麟閣", query: "pi" })).toEqual([]);
    expect(found({ group: null, query: "pi" })).toEqual(["c2"]);
    expect(found(NO_FILTER)).toEqual(["c1", "c2", "c3", "c4", "c5"]);

    // With no snapshot nobody's company is known, so a company finds nobody; a search alone finds as `matchesHubQuery` does.
    expect(found({ group: "辰光企劃", query: "" }, false)).toEqual([]);
    expect(found({ group: UNGROUPED_FILTER_VALUE, query: "" }, false)).toEqual([]);
    expect(found({ group: "其他", query: "" }, false)).toEqual([]);
    for (const query of ["", "a", "pi", "辰光"]) {
      expect(ALL.map((channel) => matchesHubFilter(channel, false, { group: null, query }))).toEqual(ALL.map((channel) => matchesHubQuery(channel, query)));
    }
  });
});

describe("hubChoices", () => {
  it("offers the companies of the period in the order of its shelves, each with how many the search finds and how many it has", () => {
    const choices = hubChoices(ALL, true, NO_FILTER);
    expect(choices.groups).toEqual([
      { value: "辰光企劃", name: "辰光企劃", memberCount: 2, size: 2 },
      { value: "麟閣", name: "麟閣", memberCount: 1, size: 1 },
      { value: UNGROUPED_FILTER_VALUE, name: "個人勢", memberCount: 1, size: 1 },
      { value: "其他", name: "其他", memberCount: 1, size: 1 },
    ]);
    expect(choices.memberTotalCount).toBe(5);
    // Each VTuber is a choice that matches and is not dimmed: the hub has no types. They keep the order they came in, and 個人勢 has no company to name.
    expect(choices.vtubers).toEqual([choice(c1, "辰光企劃"), choice(c2, "辰光企劃"), choice(c3, "麟閣"), choice(c4, null), choice(c5, "其他")]);
  });

  it("counts what the search finds, and lists what the search and the company find", () => {
    const searched = hubChoices(ALL, true, { group: null, query: "a" });
    expect(searched.groups.map(({ memberCount }) => memberCount)).toEqual([2, 1, 0, 1]);
    expect(searched.groups.map(({ size }) => size)).toEqual([2, 1, 1, 1]);
    expect(searched.memberTotalCount).toBe(4);
    expect(ids(searched.vtubers)).toEqual(["c1", "c2", "c3", "c5"]);

    // A company narrows the VTubers and nothing else: the companies and the total keep what the search leaves, as on the home page.
    const company = hubChoices(ALL, true, { group: "辰光企劃", query: "" });
    expect(ids(company.vtubers)).toEqual(["c1", "c2"]);
    expect(company.memberTotalCount).toBe(5);
    expect(company.groups).toEqual(hubChoices(ALL, true, NO_FILTER).groups);
    expect(hubChoices(ALL, true, { group: "辰光企劃", query: "a" }).groups).toEqual(searched.groups);
  });

  it("lists nobody for a company that the period does not have, and keeps the companies that it has", () => {
    const unknown = hubChoices(ALL, true, { group: "不在這一期的企劃", query: "" });
    expect(unknown.vtubers).toEqual([]);
    expect(unknown.memberTotalCount).toBe(5);
    expect(unknown.groups).toEqual(hubChoices(ALL, true, NO_FILTER).groups);
  });

  it("lists the VTubers of 個人勢 and of 其他 when either is the company picked, as the search finds them", () => {
    expect(hubChoices(ALL, true, { group: UNGROUPED_FILTER_VALUE, query: "" }).vtubers).toEqual([choice(c4, null)]);
    expect(hubChoices(ALL, true, { group: "其他", query: "" }).vtubers).toEqual([choice(c5, "其他")]);
    // 「a」 finds Nova, and not Merin.
    expect(hubChoices(ALL, true, { group: "其他", query: "a" }).vtubers).toEqual([choice(c5, "其他")]);
    expect(hubChoices(ALL, true, { group: UNGROUPED_FILTER_VALUE, query: "a" }).vtubers).toEqual([]);
  });

  it("lists nobody for a period that lists nobody", () => {
    expect(hubChoices([], true, NO_FILTER)).toEqual({ groups: [], memberTotalCount: 0, vtubers: [] });
    expect(hubChoices([], false, NO_FILTER)).toEqual({ groups: [], memberTotalCount: 0, vtubers: [] });
  });

  it("offers no company without a snapshot, names none, and lists nobody for a company", () => {
    // Whether or not the channels still carry a group: it is the snapshot that says who is of which company.
    for (const channels of [NO_SNAPSHOT, ALL]) {
      const choices = hubChoices(channels, false, NO_FILTER);
      expect(choices.groups).toEqual([]);
      expect(choices.memberTotalCount).toBe(5);
      expect(choices.vtubers.map(({ group }) => group)).toEqual([null, null, null, null, null]);
      expect(ids(choices.vtubers)).toEqual(["c1", "c2", "c3", "c4", "c5"]);
      expect(hubChoices(channels, false, { group: "辰光企劃", query: "" }).vtubers).toEqual([]);
      expect(hubChoices(channels, false, { group: UNGROUPED_FILTER_VALUE, query: "" }).vtubers).toEqual([]);
    }
  });
});
