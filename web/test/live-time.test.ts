import { describe, expect, expectTypeOf, it } from "vitest";
import type { ChannelStatus } from "@/lib/channel-status";
import { bigCardWords, elapsedWords, liveCardTime, statusSticker } from "@/lib/live-time";
import type { TimelineItem } from "@/lib/types";
import { NOW, live, upcoming } from "./fixtures/timeline";

const MIN = 60_000;
/** The moment `offset` ms after NOW (before it when negative), as the UTC ISO string that a test can give a stream as its start. */
const after = (offset: number) => new Date(NOW + offset).toISOString();
/** A time of day on 2026-12-15, or on another day, as an ISO string in Taipei time. */
const at = (clock: string, day = "2026-12-15") => `${day}T${clock}:00+08:00`;
/** A VTuber page that is on air. */
const ON_AIR: ChannelStatus = { live: true, nextStart: null };
/** A VTuber page that is not on air and whose next stream starts at `nextStart`. */
const next = (nextStart: string): ChannelStatus => ({ live: false, nextStart });

describe("elapsedWords", () => {
  // The minutes are whole ones, rounded down, and only the hour changes the unit.
  it.each<[since: string, words: string, elapsed: number]>([
    ["0 seconds", "剛開始", 0],
    ["59.999 seconds", "剛開始", 59_999],
    ["-5 minutes, a start ahead of the clock,", "剛開始", -5 * MIN],
    ["60 seconds", "1 分", MIN],
    ["22 minutes", "22 分", 22 * MIN],
    ["59 minutes 59 seconds", "59 分", 59 * MIN + 59_000],
    ["60 minutes", "1 小時", 60 * MIN],
    ["93 minutes", "1 小時 33 分", 93 * MIN],
    ["120 minutes", "2 小時", 120 * MIN],
  ])("says %s since the start as 「%s」", (_since, words, elapsed) => {
    expect(elapsedWords(after(-elapsed), NOW)).toBe(words);
  });

  it("never writes a number of minutes that it does not have", () => {
    expect(elapsedWords("soon", NOW)).toBe("剛開始");
  });
});

describe("liveCardTime", () => {
  it("says how long the stream has been live, after 已播", () => {
    expect(liveCardTime(after(-22 * MIN), NOW)).toBe("已播 22 分");
    expect(liveCardTime(after(-93 * MIN), NOW)).toBe("已播 1 小時 33 分");
  });

  it("says 剛開始 alone under a minute, with no 已播 before it", () => {
    expect(liveCardTime(after(-30_000), NOW)).toBe("剛開始");
  });

  it("says 直播中 when the start is not known, or is no time at all", () => {
    expect(liveCardTime(undefined, NOW)).toBe("直播中");
    expect(liveCardTime("", NOW)).toBe("直播中");
    expect(liveCardTime("soon", NOW)).toBe("直播中");
  });
});

describe("statusSticker", () => {
  it("counts a live channel from the start of its newest stream", () => {
    expect(statusSticker(ON_AIR, after(-26 * MIN), NOW)).toEqual({ tone: "live", text: "直播中 · 26 分" });
  });

  it("says 剛開始 after the dot for a stream under a minute old, without 已播", () => {
    expect(statusSticker(ON_AIR, after(-30_000), NOW)).toEqual({ tone: "live", text: "直播中 · 剛開始" });
  });

  it("says 直播中 alone when the start is not known, or is no time at all", () => {
    expect(statusSticker(ON_AIR, undefined, NOW)).toEqual({ tone: "live", text: "直播中" });
    expect(statusSticker(ON_AIR, "soon", NOW)).toEqual({ tone: "live", text: "直播中" });
  });

  it("says a channel is live, and not when it is next on air, when it is both", () => {
    expect(statusSticker({ live: true, nextStart: after(30 * MIN) }, after(-26 * MIN), NOW)).toEqual({ tone: "live", text: "直播中 · 26 分" });
  });

  it("counts down to a next stream that starts within the hour, rounding the minutes up", () => {
    expect(statusSticker(next(after(30 * MIN)), undefined, NOW)).toEqual({ tone: "upcoming", text: "還有 30 分開台" });
    expect(statusSticker(next(after(29 * MIN + 30_000)), undefined, NOW)).toEqual({ tone: "upcoming", text: "還有 30 分開台" });
    expect(statusSticker(next(after(1)), undefined, NOW)).toEqual({ tone: "upcoming", text: "還有 1 分開台" });
  });

  it("counts down at exactly 60 minutes, and names the day and the time just past it", () => {
    expect(statusSticker(next(after(60 * MIN)), undefined, NOW)).toEqual({ tone: "upcoming", text: "還有 60 分開台" });
    expect(statusSticker(next(after(60 * MIN + 1)), undefined, NOW)).toEqual({ tone: "upcoming", text: "今天 21:30 開台" });
  });

  it("names the day and the time of a next stream that is further off, as describeChannelStatus does", () => {
    expect(statusSticker(next(at("22:00", "2026-12-16")), undefined, NOW)).toEqual({ tone: "upcoming", text: "明天 22:00 開台" });
    expect(statusSticker(next(at("20:00", "2026-12-17")), undefined, NOW)).toEqual({ tone: "upcoming", text: "12/17 20:00 開台" });
  });

  it("says a next stream that is late is about to begin, from the moment of its start", () => {
    expect(statusSticker(next(after(-10 * MIN)), undefined, NOW)).toEqual({ tone: "upcoming", text: "即將開始" });
    expect(statusSticker(next(after(0)), undefined, NOW)).toEqual({ tone: "upcoming", text: "即將開始" });
  });

  it("puts no sticker on a channel that has no status, or nothing to tell", () => {
    expect(statusSticker(undefined, undefined, NOW)).toBeNull();
    expect(statusSticker({ live: false, nextStart: null }, undefined, NOW)).toBeNull();
  });

  it("has no sticker for a next start that is no time", () => {
    expect(statusSticker(next("soon"), undefined, NOW)).toBeNull();
  });
});

describe("bigCardWords", () => {
  it("tells when a live stream began and how long it has been live, and sends to the stream", () => {
    expect(bigCardWords(live("c01", at("20:04")), NOW)).toEqual({ line: "20:04 開台，已經播了 26 分", button: "去看直播" });
  });

  it("says 剛開始 for a stream under a minute old, without 已經播了", () => {
    expect(bigCardWords(live("c01", after(-30_000)), NOW)).toEqual({ line: "20:29 開台，剛開始", button: "去看直播" });
  });

  it("says 直播中 for a live stream with no start, or one that is no time at all", () => {
    expect(bigCardWords(live("c01", at("20:04"), { actualStart: undefined }), NOW)).toEqual({ line: "直播中", button: "去看直播" });
    expect(bigCardWords(live("c01", "soon"), NOW)).toEqual({ line: "直播中", button: "去看直播" });
  });

  it("counts down to a stream that starts today within the hour, and sends to wait for it", () => {
    expect(bigCardWords(upcoming("c01", at("21:00")), NOW)).toEqual({ line: "今天 21:00 開台，還有 30 分", button: "先去等" });
  });

  it("counts down to a stream that starts tomorrow within the hour", () => {
    const lateEvening = Date.parse(at("23:30"));
    expect(bigCardWords(upcoming("c01", at("00:10", "2026-12-16")), lateEvening)).toEqual({ line: "明天 00:10 開台，還有 40 分", button: "先去等" });
  });

  it("counts down at exactly 60 minutes, and only names the day and the time just past it", () => {
    expect(bigCardWords(upcoming("c01", after(60 * MIN)), NOW)).toEqual({ line: "今天 21:30 開台，還有 60 分", button: "先去等" });
    expect(bigCardWords(upcoming("c01", after(60 * MIN + 1)), NOW)).toEqual({ line: "今天 21:30 開台", button: "先去等" });
  });

  it("names the day of a stream that is further off, as formatDayHeading does", () => {
    expect(bigCardWords(upcoming("c01", at("22:00", "2026-12-16")), NOW)).toEqual({ line: "明天 22:00 開台", button: "先去等" });
    expect(bigCardWords(upcoming("c01", at("20:00", "2026-12-17")), NOW)).toEqual({ line: "12/17 20:00 開台", button: "先去等" });
  });

  it("names a stream that should have started by its time, and does not count down to it", () => {
    expect(bigCardWords(upcoming("c01", at("20:00")), NOW)).toEqual({ line: "今天 20:00 開台", button: "先去等" });
  });

  it("has no line for a stream with no start, which the page never draws as the big card", () => {
    expect(bigCardWords(upcoming("c01", undefined), NOW)).toEqual({ line: "", button: "先去等" });
  });

  it("takes only a stream that is on air or to come", () => {
    expectTypeOf(bigCardWords).parameter(0).toEqualTypeOf<Extract<TimelineItem, { kind: "live" | "upcoming" }>>();
  });
});
