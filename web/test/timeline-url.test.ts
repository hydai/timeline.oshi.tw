import { describe, expect, it, vi } from "vitest";
import { channelAliases, channelIdFromPath, channelIdFromSlug, channelPath, channelProfiles, indexChannelAliases } from "@/lib/channel-aliases";
import { changeTimelineSelection, EMPTY_SELECTION, parseTimelineUrl, timelineHref } from "@/lib/timeline-url";
import { UNGROUPED_FILTER_VALUE } from "@/lib/filter";
import { channelMetadata } from "@/lib/site";

// The registry's channel with the slug "mizuki". The alias and metadata tests below need a slug that the registry really has, so this id, the
// `/v/mizuki` paths and the registry's own name stay real; only the name of the const follows the made-up cast.
const KOTONE = "UCjv4bfP_67WLuPheS-Z8Ekg";
const parse = (url: string) => { const u = new URL(url, "https://timeline.oshi.tw"); return parseTimelineUrl(u.pathname, u.searchParams); };

describe("timeline URLs", () => {
  it("makes an alias and an ID link equivalent with every other filter intact", () => {
    const suffix = "group=辰光企劃&type=recent&q=琴&month=2026-08";
    expect(parse(`/v/mizuki?${suffix}`)).toEqual(parse(`/?channel=${KOTONE}&${suffix}`));
    expect(parse(`/v/mizuki?channel=someone-else&${suffix}`).selectedChannelId).toBe(KOTONE);
  });

  it("round trips encoded names, groups, and a chosen month", () => {
    const selection = { ...EMPTY_SELECTION, selectedChannelId: KOTONE, selectedGroup: "A & B", query: "名字 + @handle", selectedKind: "recent" as const, month: "2026-08" };
    const href = timelineHref(selection);
    expect(href).toMatch(/^\/v\/mizuki\?/);
    expect(parse(href)).toEqual(selection);
  });

  it("shares all-types history months and ignores months for live or upcoming filters", () => {
    const selection = { ...EMPTY_SELECTION, selectedChannelId: KOTONE, month: "2026-08" };
    const href = timelineHref(selection);
    expect(href).toBe("/v/mizuki?month=2026-08");
    expect(parse(href)).toEqual(selection);
    expect(changeTimelineSelection(selection, { month: "2026-07" }).month).toBe("2026-07");
    expect(changeTimelineSelection(selection, { selectedKind: "live" }).month).toBeNull();
    expect(parse("/?type=upcoming&month=2026-08").month).toBeNull();
    expect(parse("/?month=invalid").month).toBe("invalid");
  });

  it("keeps unknown channels as ID links and handles nullable/default values", () => {
    expect(timelineHref(EMPTY_SELECTION)).toBe("/");
    expect(timelineHref({ ...EMPTY_SELECTION, selectedChannelId: "new-channel" })).toBe("/?channel=new-channel");
    expect(timelineHref({ ...EMPTY_SELECTION, selectedChannelId: "constructor" })).toBe("/?channel=constructor");
    expect(parse("/?type=unsupported&month=2026-06")).toEqual(EMPTY_SELECTION);
    expect(parse("/?type=recent&month=../../bad").month).toBe("../../bad");
  });

  it("uses a readable ungrouped value and preserves unrelated parameters during browsing", () => {
    const href = timelineHref({ ...EMPTY_SELECTION, selectedGroup: UNGROUPED_FILTER_VALUE }, { params: new URLSearchParams("utm_source=campaign&channel=old&type=live") });
    expect(href).toBe("/?utm_source=campaign&group=ungrouped");
    expect(parse(href).selectedGroup).toBe(UNGROUPED_FILTER_VALUE);
  });

  // `URLSearchParams.size` came with Chrome and Edge 113, Firefox 112 and Safari 17, and the site's floor is Next's own: Chrome and Edge 111, Firefox 111 and Safari 16.4. Where there is no `size` it reads `undefined`, which is falsy,
  // and an address that is decided by it is the bare path for every company, type, search and month. The page reads its filters from its address, so there it would never filter.
  it("writes the same addresses in a browser whose URLSearchParams has no size", () => {
    const size = vi.spyOn(URLSearchParams.prototype, "size", "get").mockReturnValue(undefined as unknown as number);
    try {
      expect(new URLSearchParams("a=b").size).toBeUndefined();
      expect(timelineHref({ ...EMPTY_SELECTION, selectedGroup: "辰光企劃", query: "琴" })).toBe(`/?group=${encodeURIComponent("辰光企劃")}&q=${encodeURIComponent("琴")}`);
      expect(timelineHref({ ...EMPTY_SELECTION, selectedChannelId: KOTONE, month: "2026-08" })).toBe("/v/mizuki?month=2026-08");
      expect(timelineHref({ ...EMPTY_SELECTION, selectedChannelId: "new-channel" })).toBe("/?channel=new-channel");
      expect(timelineHref(EMPTY_SELECTION)).toBe("/");
    } finally {
      size.mockRestore();
    }
    expect(new URLSearchParams("a=b").size).toBe(1);
  });

  it("resets a month only on actual UI filter changes and clears incompatible channel selections", () => {
    const current = parse(`/?channel=${KOTONE}&type=recent&month=2026-08`);
    expect(changeTimelineSelection(current, { selectedKind: "recent" })).toEqual(current);
    expect(changeTimelineSelection(current, { selectedKind: "milestone" }).month).toBeNull();
    expect(changeTimelineSelection(current, { selectedGroup: "新團體" })).toMatchObject({ selectedChannelId: null, month: null });
  });
});

describe("published aliases", () => {
  it("resolves all primary and legacy aliases to the same stable channel ID", () => {
    for (const [slug, channelId] of channelAliases) {
      expect(channelIdFromSlug(slug)).toBe(channelId);
      expect(channelIdFromSlug(encodeURIComponent(slug))).toBe(channelId);
      expect(channelIdFromPath(`/v/${encodeURIComponent(slug)}`)).toBe(channelId);
      expect(channelPath(channelId)).toBe(`/v/${encodeURIComponent(channelProfiles[channelId]!.slug)}`);
    }
    expect(channelIdFromPath("/v/%broken")).toBeNull();
    expect(channelIdFromPath("/v/unknown")).toBeNull();
  });

  it("rejects a duplicate alias instead of pointing a published URL at a different person", () => {
    expect(() => indexChannelAliases({
      [KOTONE]: { slug: "duplicate", aliases: [], name: "A", avatar: null },
      UCfenuFictional000000000: { slug: "fenu", aliases: ["duplicate"], name: "B", avatar: null },
    })).toThrow("Duplicate channel alias");
  });

  it("gives each alias page server-renderable personal metadata and a stable canonical URL", () => {
    const metadata = channelMetadata(KOTONE);
    expect(metadata.title).toContain("浠Mizuki");
    expect(metadata.alternates?.canonical).toBe("https://timeline.oshi.tw/v/mizuki");
    expect(metadata.openGraph).toMatchObject({ url: "https://timeline.oshi.tw/v/mizuki", images: [{ url: channelProfiles[KOTONE]!.avatar, alt: channelProfiles[KOTONE]!.name }] });
  });
});
