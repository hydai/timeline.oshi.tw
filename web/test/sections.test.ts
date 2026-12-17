import { describe, expect, it } from "vitest";
import { forwardSections, homeWindow, liveFaces } from "@/lib/sections";
import type { TimelineItem } from "@/lib/types";
import { NOW, channel, live, milestone, recent, upcoming } from "./fixtures/timeline";

const DAY = 86_400_000;
/** A time of day on 2026-12-15, or on another day, as an ISO string in Taipei time. */
const at = (clock: string, day = "2026-12-15") => `${day}T${clock}:00+08:00`;
/** The moment `days` days after NOW, as a UTC ISO string. */
const afterNow = (days: number) => new Date(NOW + days * DAY).toISOString();
/** The channels of the items in their order: the fixtures name a channel for its id. */
const names = (items: TimelineItem[]) => items.map((item) => item.channel.name);

describe("forwardSections", () => {
  it("puts what is live first, the latest start first", () => {
    const { live: onAir } = forwardSections([
      live("c01", at("16:42")),
      live("c02", at("20:08")),
      live("c03", at("18:26")),
      upcoming("c04", at("21:00")),
    ], NOW);
    expect(names(onAir)).toEqual(["c02", "c03", "c01"]);
  });

  it("puts a live stream with no start after the others", () => {
    const { live: onAir } = forwardSections([
      live("c01", at("20:08"), { actualStart: undefined }),
      live("c02", at("16:42")),
      live("c03", at("18:26")),
    ], NOW);
    expect(names(onAir)).toEqual(["c03", "c02", "c01"]);
  });

  it("counts a stream as scheduled within 90 days or up to an hour late", () => {
    const { ahead, undated } = forwardSections([
      upcoming("c01", at("21:00")),
      upcoming("c02", at("20:00")),
      upcoming("c03", afterNow(89)),
      upcoming("c04", at("18:30")),
      upcoming("c05", afterNow(91)),
      upcoming("c06", undefined),
    ], NOW);
    // The scheduled ones come by time, the late one (30 minutes) first.
    expect(names(ahead)).toEqual(["c02", "c01", "c03"]);
    expect(names(undated)).toEqual(["c04", "c05", "c06"]);
  });

  it("lists the undated with a start by it, then those without", () => {
    const { undated } = forwardSections([
      upcoming("c01", undefined),
      upcoming("c02", afterNow(91)),
      upcoming("c03", at("18:30")),
      upcoming("c04", undefined),
      upcoming("c05", "soon"),
    ], NOW);
    // Those without a start, a start that is not a date among them, keep the order they came in.
    expect(names(undated)).toEqual(["c03", "c02", "c01", "c04", "c05"]);
  });

  it("keeps today's milestones and later ones, and leaves earlier ones out", () => {
    const sections = forwardSections([
      milestone("c01", "2026-12-14"),
      milestone("c02", "2026-12-15"),
      milestone("c03", "2026-12-16"),
    ], NOW);
    expect(names(sections.ahead)).toEqual(["c02", "c03"]);
    expect(names([...sections.live, ...sections.ahead, ...sections.undated])).not.toContain("c01");
  });

  it("moves a milestone on at Taipei's midnight, not at UTC's", () => {
    const milestones = [milestone("c01", "2026-12-15")];
    // 07:00 on the 15th in Taipei is still the 14th in UTC, and 00:00 on the 16th is still the 15th.
    expect(names(forwardSections(milestones, Date.parse("2026-12-15T07:00:00+08:00")).ahead)).toEqual(["c01"]);
    expect(names(forwardSections(milestones, Date.parse("2026-12-15T23:59:59+08:00")).ahead)).toEqual(["c01"]);
    expect(names(forwardSections(milestones, Date.parse("2026-12-16T00:00:00+08:00")).ahead)).toEqual([]);
  });

  it("lists a day's milestones first, then its streams by time", () => {
    // 06:30 on the 15th, so that the 07:00 stream is still ahead. A milestone sits at midnight UTC, which is 08:00 in Taipei: the 07:00 stream is
    // before it by the clock, and the milestone comes first because it is a milestone.
    const { ahead } = forwardSections([
      upcoming("c01", at("21:00")),
      upcoming("c02", at("07:00")),
      milestone("c03", "2026-12-15"),
      upcoming("c04", at("07:00", "2026-12-16")),
      milestone("c05", "2026-12-16"),
    ], Date.parse("2026-12-15T06:30:00+08:00"));
    expect(names(ahead)).toEqual(["c03", "c02", "c01", "c05", "c04"]);
  });

  it("puts a stream that is late from yesterday with today's, after today's milestones", () => {
    // 00:10 on the 16th: the stream of 23:30 on the 15th is 40 minutes late, so it hangs on the 16th, and the milestone of the 15th has gone by.
    const { ahead } = forwardSections([
      upcoming("c01", at("00:30", "2026-12-16")),
      upcoming("c02", at("23:30")),
      milestone("c03", "2026-12-16"),
      milestone("c04", "2026-12-15"),
    ], Date.parse("2026-12-16T00:10:00+08:00"));
    expect(names(ahead)).toEqual(["c03", "c02", "c01"]);
  });

  it("counts the scheduled streams and not the milestones", () => {
    const sections = forwardSections([
      upcoming("c01", at("21:00")),
      upcoming("c02", at("22:00", "2026-12-16")),
      upcoming("c03", at("18:30")),
      upcoming("c04", undefined),
      milestone("c05", "2026-12-15"),
      milestone("c06", "2026-12-16"),
      live("c07", at("20:08")),
      recent("c08", at("12:00"), at("14:00")),
    ], NOW);
    expect(sections.ahead).toHaveLength(4);
    expect(sections.scheduledCount).toBe(2);
  });

  it("leaves finished streams out", () => {
    const sections = forwardSections([
      recent("c01", at("12:00"), at("14:00")),
      recent("c02", at("17:00"), at("19:00")),
    ], NOW);
    expect(sections).toEqual({ live: [], ahead: [], undated: [], scheduledCount: 0 });
  });

  it("has nothing in any list when it is given nothing", () => {
    expect(forwardSections([], NOW)).toEqual({ live: [], ahead: [], undated: [], scheduledCount: 0 });
  });

  it("does not reorder the items it is given", () => {
    const items = [upcoming("c01", at("22:00")), live("c02", at("16:00")), upcoming("c03", at("21:00")), live("c04", at("20:00"))];
    forwardSections(items, NOW);
    expect(names(items)).toEqual(["c01", "c02", "c03", "c04"]);
  });
});

describe("homeWindow", () => {
  it("shows today and tomorrow, and counts the scheduled streams after them", () => {
    const ahead = [
      upcoming("c01", at("21:00")),
      upcoming("c02", at("21:00", "2026-12-16")),
      milestone("c03", "2026-12-17"),
      upcoming("c04", at("20:00", "2026-12-17")),
    ];
    const { shown, moreCount } = homeWindow(ahead, NOW);
    expect(names(shown)).toEqual(["c01", "c02"]);
    // The milestone of the 17th is not one of them: only the stream is.
    expect(moreCount).toBe(1);
  });

  it("shows today's alone when tomorrow has nothing", () => {
    const ahead = [
      upcoming("c01", at("21:00")),
      upcoming("c02", at("20:00", "2026-12-17")),
    ];
    const { shown, moreCount } = homeWindow(ahead, NOW);
    expect(names(shown)).toEqual(["c01"]);
    expect(moreCount).toBe(1);
  });

  it("shows the nearest day when today and tomorrow have nothing", () => {
    const ahead = [
      milestone("c01", "2026-12-18"),
      upcoming("c02", at("20:00", "2026-12-18")),
      milestone("c03", "2026-12-20"),
      upcoming("c04", at("21:00", "2026-12-20")),
      upcoming("c05", at("22:00", "2026-12-20")),
    ];
    const { shown, moreCount } = homeWindow(ahead, NOW);
    expect(names(shown)).toEqual(["c01", "c02"]);
    expect(moreCount).toBe(2);
  });

  it("counts a stream an hour late from yesterday as today's", () => {
    // 00:10 on the 16th. Taken by its own day the stream of 23:30 on the 15th is neither today's nor tomorrow's, and would be left out.
    const ahead = [
      upcoming("c01", at("23:30")),
      upcoming("c02", at("12:00", "2026-12-16")),
    ];
    const { shown, moreCount } = homeWindow(ahead, Date.parse("2026-12-16T00:10:00+08:00"));
    expect(names(shown)).toEqual(["c01", "c02"]);
    expect(moreCount).toBe(0);
  });

  it("has nothing to show and nothing more when nothing is ahead", () => {
    expect(homeWindow([], NOW)).toEqual({ shown: [], moreCount: 0 });
  });

  it("takes today and tomorrow in Taipei, at 07:00 when UTC is still on the day before", () => {
    // In UTC it is 23:00 on the 14th, whose today and tomorrow are the 14th and the 15th: the 16th would be left out.
    const ahead = [
      milestone("c01", "2026-12-15"),
      upcoming("c02", at("21:00", "2026-12-16")),
      upcoming("c03", at("20:00", "2026-12-17")),
    ];
    const { shown, moreCount } = homeWindow(ahead, Date.parse("2026-12-15T07:00:00+08:00"));
    expect(names(shown)).toEqual(["c01", "c02"]);
    expect(moreCount).toBe(1);
  });

  it("moves on at midnight: tomorrow's becomes today's and the day after joins in", () => {
    const ahead = [
      upcoming("c01", at("21:00", "2026-12-16")),
      upcoming("c02", at("21:00", "2026-12-17")),
    ];
    const before = homeWindow(ahead, Date.parse("2026-12-15T23:59:59+08:00"));
    expect(names(before.shown)).toEqual(["c01"]);
    expect(before.moreCount).toBe(1);
    const after = homeWindow(ahead, Date.parse("2026-12-16T00:00:00+08:00"));
    expect(names(after.shown)).toEqual(["c01", "c02"]);
    expect(after.moreCount).toBe(0);
  });
});

describe("liveFaces", () => {
  it("makes one face per channel, the newest live first, at most three", () => {
    const { live: onAir } = forwardSections([
      live("c01", at("16:42")),
      live("c02", at("20:08")),
      // c02 is on air twice, and its older stream is no second face.
      live("c02", at("19:00"), { videoId: "c02-second" }),
      live("c03", at("18:26")),
      live("c04", at("17:15")),
      upcoming("c05", at("21:00")),
    ], NOW);
    // Five channels are on air, and the fourth and fifth, c04 and c01, are left out.
    expect(liveFaces(onAir, 3).map((face) => face.channelId)).toEqual(["c02", "c03", "c04"]);
    expect(liveFaces(onAir, 2).map((face) => face.channelId)).toEqual(["c02", "c03"]);
  });

  it("makes as many faces as there are channels when there are fewer than it may make, and none for nobody", () => {
    const { live: onAir } = forwardSections([live("c01", at("16:42")), live("c02", at("20:08"))], NOW);
    expect(liveFaces(onAir, 3).map((face) => face.channelId)).toEqual(["c02", "c01"]);
    expect(liveFaces([], 3)).toEqual([]);
    expect(liveFaces(onAir, 0)).toEqual([]);
  });

  it("gives a face the name that the page shows and the avatar, and nothing else", () => {
    const named = { ...live("c01", at("20:08")), channel: channel("c01", { name: "測試用名字", avatar: "https://example.test/c01.png", group: "測試用團體" }) };
    const bare = live("c02", at("19:00"));
    expect(liveFaces([named, bare], 3)).toEqual([
      { channelId: "c01", name: "測試用名字", avatar: "https://example.test/c01.png" },
      { channelId: "c02", name: "c02", avatar: null },
    ]);
  });

  it("does not change the items it is given", () => {
    const items = [live("c01", at("20:08")), live("c01", at("19:00")), live("c02", at("18:00"))];
    liveFaces(items, 3);
    expect(names(items)).toEqual(["c01", "c01", "c02"]);
  });
});
