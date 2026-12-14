import { describe, expect, it } from "vitest";
import type { Crossed, MilestoneEntry, RecapDocument, StreamRef } from "@/lib/recap/types";
import {
  milestonesView, platformsView, seriesView,
  type MilestonesView, type PlatformsView, type SeriesView,
} from "@/lib/recap/views/content";
import { BOOK_MIN_HEIGHT, SEGMENT_LABEL_MIN_PERCENT } from "@/lib/recap/config";
import { monthDocument, partialYearDocument, partialYearIndex, recapContext, recapIndex, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";

// Every expected string is written out by hand from UI §6.7, §6.9, §6.10 and §12 and from plan decision 11, so a test never
// repeats the code it checks. Dates are Asia/Taipei. In the fixtures Twitch is covered from 10/1, which is also where the
// platform window starts, and the platform numbers are the window's: YouTube 36 sessions in 5280 minutes, Twitch 18 in 3780.

const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";

/** A YouTube stream for a milestone the fixtures do not have. */
const debutStream = (): StreamRef => ({
  id: "minaDebut01", platform: "youtube", title: "【出道】初次見面", start: "2026-06-01T12:00:00Z", end: "2026-06-01T14:00:00Z", minutes: 120,
  url: "https://www.youtube.com/watch?v=minaDebut01", thumbnail: "https://i.ytimg.com/vi/minaDebut01/hqdefault.jpg",
});

const debutEntry = (date = "2026-06-01", stream: StreamRef | null = debutStream()): MilestoneEntry => ({ type: "debut", date, years: 0, stream });

/** A threshold the period crossed, on the stream the fixtures give the 500th session. */
function crossedAt(kind: Crossed["kind"], value: number, date: string): Crossed {
  return { ...yearDocument().lifetime!.crossed[0]!, kind, value, date };
}

/**
 * A month's document given the year's blocks for these three cards, which a month's own recap does not have, so the
 * cards can be read in a month's words. Twitch is covered from 11/15, which is also where the platform window starts.
 */
function monthWithBlocks(): RecapDocument {
  const year = yearDocument();
  const doc = monthDocument();
  doc.content = year.content;
  doc.coverage.twitch = { from: "2026-11-15" };
  doc.platforms = { ...year.platforms!, window: { from: "2026-11-15", to: "2026-11-30" } };
  doc.milestones = [debutEntry("2026-11-03")];
  doc.lifetime = year.lifetime;
  return doc;
}

// The series card (spec §8.4, §13): a lead into the show that ran the most, set large, the line under it, the top three shows as books on a
// shelf, each as tall as its sessions against the tallest's, and Twitch's categories as pills. A VTuber with no show has her categories on the shelf,
// by hours, under the site's headline, and no pills. The numbers are 汐月ミナ's year, her year at its edges and the year she debuted.
describe("the series card", () => {
  // A show opens the big words with its bracket, which the card hangs in the margin (`hang`), so that the card need not look for it in the words.
  it("leads into the top show, and says how often it ran", () => {
    expect(seriesView(recapContext())).toMatchObject({
      id: "series", label: "招牌節目", lead: "2026 年，汐月ミナ最常開的是", name: "汐月ミナ", big: "〈深夜雜談〉", headlineUser: "〈深夜雜談〉",
      headline: "最常開的是〈深夜雜談〉", shareLine: "最常開的是〈深夜雜談〉", sub: "這一年開了 41 場。", hang: true,
    });
  });

  // A book is as tall as its sessions against the tallest's, and never under 35% of it, so that its spine has room for a few characters; the
  // count over it keeps the true number. 早安台's 18 of 41 is 0.439, and 耐久's 12 of 41, 0.293, is raised to 0.35.
  it("shelves the top three shows as books as tall as their sessions, never under 35% of the tallest", () => {
    expect(BOOK_MIN_HEIGHT).toBe(0.35);
    expect(seriesView(recapContext()).books).toEqual([
      { name: "深夜雜談", value: "41 場", height: 1 },
      { name: "早安台", value: "18 場", height: expect.closeTo(0.439, 3) },
      { name: "耐久", value: "12 場", height: 0.35 },
    ]);
    // 2 of 30 is 0.067.
    expect(seriesView(recapContext(yearEdgeDocument())).books).toEqual([
      { name: "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！", value: "30 場", height: 1 },
      { name: "早安", value: "2 場", height: 0.35 },
    ]);
    // The shelf holds three: a fourth show is not on it.
    const four = yearDocument(); four.content!.series.push({ tag: "歌回", sessions: 10 });
    expect(seriesView(recapContext(four)).books.map((book) => book.name)).toEqual(["深夜雜談", "早安台", "耐久"]);
  });

  // The card cuts a name that its spine has no room for, and the shelf's label names every book whole, with its count.
  it("names every book whole, with its count, for a screen reader", () => {
    expect(seriesView(recapContext()).shelfLabel).toBe("深夜雜談 41 場、早安台 18 場、耐久 12 場");
    expect(seriesView(recapContext(yearEdgeDocument())).shelfLabel).toBe("深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！ 30 場、早安 2 場");
  });

  // Review Focus 2: the top three categories by minutes, then 其他, which holds the fourth and later as well as the time with no category.
  it("pills the top three Twitch categories with their hours, and the rest as 其他", () => {
    expect(seriesView(recapContext()).categories).toEqual({
      heading: "Twitch 上的分類 · 10/1 起",
      pills: [
        { name: "Just Chatting", hours: "40 小時" }, { name: "VALORANT", hours: "15 小時" }, { name: "Minecraft", hours: "4 小時" }, { name: "其他", hours: "4 小時" },
      ],
    });
    // Art's 180 minutes and Music's 60, the fourth and the fifth, and the 120 with no category: 360 minutes, 6 hours.
    expect(seriesView(recapContext(yearEdgeDocument())).categories).toEqual({
      heading: "Twitch 上的分類 · 10/1 起",
      pills: [
        { name: "Just Chatting", hours: "40 小時" }, { name: "VALORANT", hours: "15 小時" }, { name: "Grand Theft Auto V: Roleplay Server", hours: "4 小時" },
        { name: "其他", hours: "6 小時" },
      ],
    });
  });

  // Review Focus 1: with no show, the shelf is the top three categories by hours, under the site's headline, which has no bracket to hang,
  // and pills would say them again.
  it("shelves the categories by hours under the site's headline when there is no show, with no pills", () => {
    const debut = seriesView(recapContext(yearDebutDocument()));
    expect(debut).toMatchObject({
      lead: "2026 年，汐月ミナ", big: "在 Twitch 上最常播 Just Chatting", headlineUser: "Just Chatting",
      headline: "在 Twitch 上最常播 Just Chatting", shareLine: "在 Twitch 上最常播 Just Chatting", sub: null, categories: null, hang: false,
      shelfLabel: "Just Chatting 20 小時、Minecraft 10 小時、VALORANT 5 小時",
    });
    // 600 of 1200 minutes is 0.5, and 300 of 1200, 0.25, is raised to 0.35.
    expect(debut.books).toEqual([
      { name: "Just Chatting", value: "20 小時", height: 1 }, { name: "Minecraft", value: "10 小時", height: 0.5 }, { name: "VALORANT", value: "5 小時", height: 0.35 },
    ]);
  });

  it("is the view of the series card, and its headline is what the share text says", () => {
    const series = seriesView(recapContext());
    expect(series.id).toBe("series");
    expect(series.shareLine).toBe("最常開的是〈深夜雜談〉");
    const twitchOnly = yearDocument(); twitchOnly.content!.series = [];
    expect(seriesView(recapContext(twitchOnly)).shareLine).toBe("在 Twitch 上最常播 Just Chatting");
  });

  // The card sets this part of the big words apart (it is the VTuber's own words, which a headline's line breaking suits badly), and finds it by
  // where they end, so it must be what ends them, and the headline, in both wordings.
  it("gives the part of the big words that is the VTuber's own, which is what ends them", () => {
    const show = seriesView(recapContext());
    expect(show.headlineUser).toBe("〈深夜雜談〉");
    expect(show.big.endsWith(show.headlineUser)).toBe(true);
    expect(show.headline.endsWith(show.headlineUser)).toBe(true);
    const twitchOnly = yearDocument(); twitchOnly.content!.series = [];
    const category = seriesView(recapContext(twitchOnly));
    expect(category.headlineUser).toBe("Just Chatting");
    expect(category.big.endsWith(category.headlineUser)).toBe(true);
    // A name that is in the words around it too: the words of the VTuber are still the last of them.
    twitchOnly.content!.twitchCategories[0]!.name = "Twitch";
    const named = seriesView(recapContext(twitchOnly));
    expect(named).toMatchObject({ big: "在 Twitch 上最常播 Twitch", headlineUser: "Twitch" });
    expect(named.big.lastIndexOf(named.headlineUser)).toBe("在 Twitch 上最常播 ".length);
  });

  it("adds the date Twitch starts to the categories' heading only when it starts after the period does", () => {
    const heading = (from: string | null) => {
      const doc = yearDocument(); doc.coverage.twitch = from === null ? null : { from };
      return seriesView(recapContext(doc)).categories!.heading;
    };
    expect(heading("2026-10-15")).toBe("Twitch 上的分類 · 10/15 起");
    expect(heading("2026-01-02")).toBe("Twitch 上的分類 · 1/2 起");
    expect(heading("2026-01-01")).toBe("Twitch 上的分類");
    expect(heading(null)).toBe("Twitch 上的分類");
    expect(seriesView(recapContext(monthWithBlocks())).categories!.heading).toBe("Twitch 上的分類 · 11/15 起");
    const wholeMonth = monthWithBlocks(); wholeMonth.coverage.twitch = { from: "2026-11-01" };
    expect(seriesView(recapContext(wholeMonth)).categories!.heading).toBe("Twitch 上的分類");
  });

  it("leaves out the 其他 pill when there is no other time, and the pills when no category has a name", () => {
    const noRest = yearDocument(); noRest.content!.twitchOtherMinutes = 0;
    expect(seriesView(recapContext(noRest)).categories!.pills.map((pill) => pill.name)).toEqual(["Just Chatting", "VALORANT", "Minecraft"]);
    // Time with no category name is counted in twitchOtherMinutes and is never a category of its own.
    const unnamed = yearDocument(); unnamed.content!.twitchCategories = [];
    expect(seriesView(recapContext(unnamed)).categories).toBeNull();
    expect(seriesView(recapContext(unnamed))).toMatchObject({ headline: "最常開的是〈深夜雜談〉", sub: "這一年開了 41 場。" });
  });

  it("takes the shows and the categories most first, and lets equal counts keep the order of the document", () => {
    const messy = yearDocument();
    messy.content!.series = [{ tag: "耐久", sessions: 12 }, { tag: "早安台", sessions: 12 }, { tag: "深夜雜談", sessions: 41 }];
    messy.content!.twitchCategories = [{ name: "VALORANT", sessions: 5, minutes: 900 }, { name: "Just Chatting", sessions: 10, minutes: 2400 }];
    const view = seriesView(recapContext(messy));
    expect(view.headline).toBe("最常開的是〈深夜雜談〉");
    expect(view.books.map((book) => [book.name, book.height])).toEqual([["深夜雜談", 1], ["耐久", 0.35], ["早安台", 0.35]]);
    expect(view.categories!.pills.map((pill) => pill.name)).toEqual(["Just Chatting", "VALORANT", "其他"]);
    messy.content!.series = [];
    const categories = seriesView(recapContext(messy));
    expect(categories.headline).toBe("在 Twitch 上最常播 Just Chatting");
    expect(categories.books.map((book) => [book.name, book.height])).toEqual([["Just Chatting", 1], ["VALORANT", 0.375]]);
  });

  it("writes the counts with a comma and the hours whole, 不到 1 小時 under one", () => {
    const big = yearDocument();
    big.content!.series = [{ tag: "深夜雜談", sessions: 1234 }];
    big.content!.twitchCategories = [
      { name: "Just Chatting", sessions: 10, minutes: 66000 }, { name: "VALORANT", sessions: 5, minutes: 119 }, { name: "Minecraft", sessions: 2, minutes: 59 },
    ];
    big.content!.twitchOtherMinutes = 0;
    const view = seriesView(recapContext(big));
    expect(view.sub).toBe("這一年開了 1,234 場。");
    expect(view.books).toEqual([{ name: "深夜雜談", value: "1,234 場", height: 1 }]);
    expect(view.shelfLabel).toBe("深夜雜談 1,234 場");
    expect(view.categories!.pills.map((pill) => pill.hours)).toEqual(["1,100 小時", "1 小時", "不到 1 小時"]);
    big.content!.series = [];
    expect(seriesView(recapContext(big)).books.map((book) => book.value)).toEqual(["1,100 小時", "1 小時", "不到 1 小時"]);
  });

  it("speaks of the month in a month", () => {
    expect(seriesView(recapContext(monthWithBlocks()))).toMatchObject({ lead: "11 月，汐月ミナ最常開的是", sub: "這個月開了 41 場。" });
  });

  it("has nothing to show without a content block, or with neither a show nor a category", () => {
    const none = yearDocument(); none.content = null;
    expect(() => seriesView(recapContext(none))).toThrow("recap card series has no data");
    expect(() => seriesView(recapContext(monthDocument()))).toThrow("recap card series has no data");
    const empty = yearDocument(); empty.content = { series: [], twitchCategories: [], twitchOtherMinutes: 0 };
    expect(() => seriesView(recapContext(empty))).toThrow("recap card series has no data");
  });
});

// The platforms card (spec §8.5, §13, §14): a lead that says when and who, Twitch's share of the time in tenths set large, and in a
// white panel the time compared, one bar of whole percents, the 同時 key when there is time on both, and a legend of each platform's hours and
// sessions. Under the panel, the notes on what was compared. The numbers are 汐月ミナ's year and her year at its edges, whose 600 minutes on both
// platforms are 7% of the time.
describe("the platforms card", () => {
  // Spec §8.5: the lead says when the window starts and who, and the card sets the share large; the headline is the whole sentence, which
  // a share says. The total, the notes and the legend are the panel's and the page's words.
  it("leads with when and who, and says Twitch's share in tenths", () => {
    expect(platformsView(recapContext())).toMatchObject({
      id: "platforms", label: "YouTube 和 Twitch", name: "汐月ミナ", lead: "10 月起，汐月ミナ有", big: "四成的時間在 Twitch",
      headline: "10 月起，四成的時間在 Twitch", shareLine: "10 月起，四成的時間在 Twitch",
      total: "10/1 到 12/31 一共播了 151 小時", both: null, ariaLabel: "YouTube 58%，Twitch 42%",
      notes: { coverage: "Twitch 從 10/1 才開始收錄，所以只比這段。", year: "整年算的話，YouTube 播了 164 場、449 小時。" },
    });
    // A window that is the whole year starts with the year, and has nothing to explain.
    const fullYear = yearDocument(); fullYear.platforms!.window.from = "2026-01-01";
    expect(platformsView(recapContext(fullYear))).toMatchObject({
      lead: "2026 年，汐月ミナ有", big: "四成的時間在 Twitch", headline: "這一年，四成的時間在 Twitch", total: "這一年一共播了 151 小時",
      notes: { coverage: null, year: null },
    });
  });

  it("is the view of the platforms card, and its headline is what the share text says", () => {
    const platforms = platformsView(recapContext());
    expect(platforms.id).toBe("platforms");
    expect(platforms.shareLine).toBe("10 月起，四成的時間在 Twitch");
  });

  // Review Focus 2: a segment prints its percent inside from 12%, and a narrower one prints nothing, which the aria-label and the table keep.
  it("splits the bar into whole percents, printed inside a segment from 12%", () => {
    expect(SEGMENT_LABEL_MIN_PERCENT).toBe(12);
    expect(platformsView(recapContext()).segments).toEqual([
      { kind: "youtube", percent: 58, label: "58%" }, { kind: "twitch", percent: 42, label: "42%" },
    ]);
    const split = (youtube: number, twitch: number) => {
      const doc = yearDocument(); doc.platforms!.youtube.minutes = youtube; doc.platforms!.twitch.minutes = twitch;
      return platformsView(recapContext(doc));
    };
    expect(split(8800, 1200).segments).toEqual([{ kind: "youtube", percent: 88, label: "88%" }, { kind: "twitch", percent: 12, label: "12%" }]);
    expect(split(8900, 1100).segments).toEqual([{ kind: "youtube", percent: 89, label: "89%" }, { kind: "twitch", percent: 11, label: null }]);
    expect(split(8900, 1100).ariaLabel).toBe("YouTube 89%，Twitch 11%");
  });

  it("counts the time on both platforms once, and gives it a segment of its own from 1% of the time", () => {
    const withBoth = (youtube: number, both: number) => {
      const doc = yearDocument(); doc.platforms!.youtube.minutes = youtube; doc.platforms!.bothMinutes = both;
      return platformsView(recapContext(doc));
    };
    // Twitch stays at 3780 minutes. 90 of 9000 minutes is exactly 1%: the segment is there, too narrow for its percent.
    expect(withBoth(5310, 90).segments).toEqual([
      { kind: "youtube", percent: 58, label: "58%" }, { kind: "both", percent: 1, label: null }, { kind: "twitch", percent: 41, label: "41%" },
    ]);
    expect(withBoth(5310, 90)).toMatchObject({ both: "同時開 1%", ariaLabel: "YouTube 58%，同時 1%，Twitch 41%" });
    // 89 of 9001 minutes is just under 1%: no segment, and those few minutes stay with Twitch.
    expect(withBoth(5310, 89).segments).toEqual([{ kind: "youtube", percent: 58, label: "58%" }, { kind: "twitch", percent: 42, label: "42%" }]);
    expect(withBoth(5310, 89)).toMatchObject({ both: null, ariaLabel: "YouTube 58%，Twitch 42%" });
    expect(withBoth(5280, 0).segments.map((segment) => segment.kind)).toEqual(["youtube", "twitch"]);
  });

  // The edge year's 600 minutes on both are 7% of the 8460: YouTube alone 55%, both 7%, Twitch alone 38%.
  it("adds the 同時 segment with its key, and names every segment in the bar's label", () => {
    const edge = platformsView(recapContext(yearEdgeDocument()));
    expect(edge.segments).toEqual([
      { kind: "youtube", percent: 55, label: "55%" }, { kind: "both", percent: 7, label: null }, { kind: "twitch", percent: 38, label: "38%" },
    ]);
    expect(edge).toMatchObject({ both: "同時開 7%", ariaLabel: "YouTube 55%，同時 7%，Twitch 38%" });
    expect(edge.legend).toEqual([
      { kind: "youtube", name: "YouTube", hours: "88", sessions: "36 場" }, { kind: "twitch", name: "Twitch", hours: "63", sessions: "40 場" },
    ]);
    expect(edge.notes).toEqual({ coverage: "Twitch 從 10/1 才開始收錄，所以只比這段。", year: "整年算的話，YouTube 播了 360 場、1,567 小時。" });
  });

  it("makes the percents add up to 100, the extra point going to the earlier one when they tie", () => {
    const segmentsOf = (youtube: number, twitch: number, both: number) => {
      const doc = yearDocument(); doc.platforms!.youtube.minutes = youtube; doc.platforms!.twitch.minutes = twitch; doc.platforms!.bothMinutes = both;
      return platformsView(recapContext(doc)).segments;
    };
    // 1000 minutes of each of the three segments: a third each, and the spare point goes to YouTube. Each is wide enough for its percent.
    expect(segmentsOf(2000, 2000, 1000)).toEqual([
      { kind: "youtube", percent: 34, label: "34%" }, { kind: "both", percent: 33, label: "33%" }, { kind: "twitch", percent: 33, label: "33%" },
    ]);
    for (const [youtube, twitch, both] of [[5280, 3780, 0], [5280, 3780, 600], [1, 2, 0], [7, 11, 3], [1000, 1, 0], [999, 999, 998], [3, 3, 0]] as const) {
      expect(segmentsOf(youtube, twitch, both).reduce((sum, segment) => sum + segment.percent, 0)).toBe(100);
    }
  });

  it("says Twitch's share of the time in the words of the platform card, the time on both counting for Twitch too", () => {
    const viewOf = (youtube: number, twitch: number, both = 0) => {
      const doc = yearDocument(); doc.platforms!.youtube.minutes = youtube; doc.platforms!.twitch.minutes = twitch; doc.platforms!.bothMinutes = both;
      return platformsView(recapContext(doc));
    };
    expect(viewOf(4500, 4500)).toMatchObject({ big: "一半的時間在 Twitch", headline: "10 月起，一半的時間在 Twitch" });
    expect(viewOf(9000, 300)).toMatchObject({ big: "不到一成的時間在 Twitch", headline: "10 月起，不到一成的時間在 Twitch" });
    expect(viewOf(300, 9000)).toMatchObject({ big: "幾乎全部的時間在 Twitch", headline: "10 月起，幾乎全部的時間在 Twitch" });
    // Twitch is live in 2000 of the 3000 minutes, though its segment alone is a third of the bar.
    expect(viewOf(2000, 2000, 1000).headline).toBe("10 月起，七成的時間在 Twitch");
  });

  it("names where the window starts by the month when it starts on the 1st, and by the day otherwise", () => {
    const startingAt = (from: string, twitchFrom = from) => {
      const doc = yearDocument(); doc.platforms!.window.from = from; doc.coverage.twitch = { from: twitchFrom };
      return platformsView(recapContext(doc));
    };
    expect(startingAt("2026-07-01")).toMatchObject({ lead: "7 月起，汐月ミナ有", headline: "7 月起，四成的時間在 Twitch" });
    expect(startingAt("2026-02-01").headline).toBe("2 月起，四成的時間在 Twitch");
    expect(startingAt("2026-12-01").headline).toBe("12 月起，四成的時間在 Twitch");
    expect(startingAt("2026-10-15")).toMatchObject({
      lead: "10/15 起，汐月ミナ有", headline: "10/15 起，四成的時間在 Twitch", total: "10/15 到 12/31 一共播了 151 小時",
      notes: { coverage: "Twitch 從 10/15 才開始收錄，所以只比這段。", year: "整年算的話，YouTube 播了 164 場、449 小時。" },
    });
    expect(startingAt("2026-01-02").headline).toBe("1/2 起，四成的時間在 Twitch");
    // The first day of the period is the whole period, whatever day that is, and Twitch's data starting then explains nothing.
    expect(startingAt("2026-01-01")).toMatchObject({
      lead: "2026 年，汐月ミナ有", headline: "這一年，四成的時間在 Twitch", total: "這一年一共播了 151 小時", notes: { coverage: null, year: null },
    });
  });

  it("does not blame Twitch for a window that starts later for another reason", () => {
    // Twitch is covered from 10/1, but the first stream on file is 11/5: Twitch's date is not why the window starts there.
    const lateStart = yearDocument(); lateStart.platforms!.window.from = "2026-11-05";
    expect(platformsView(recapContext(lateStart))).toMatchObject({
      headline: "11/5 起，四成的時間在 Twitch", total: "11/5 到 12/31 一共播了 151 小時",
      notes: { coverage: null, year: "整年算的話，YouTube 播了 164 場、449 小時。" },
    });
    const noTwitchDate = yearDocument(); noTwitchDate.coverage.twitch = null;
    expect(platformsView(recapContext(noTwitchDate))).toMatchObject({ total: "10/1 到 12/31 一共播了 151 小時", notes: { coverage: null } });
  });

  it("gives the whole period's YouTube numbers in a note only when the window is a part of it", () => {
    const big = yearDocument(); big.totals.byPlatform.youtube = { sessions: 1234, minutes: 66000 };
    expect(platformsView(recapContext(big)).notes.year).toBe("整年算的話，YouTube 播了 1,234 場、1,100 小時。");
    const short = yearDocument(); short.totals.byPlatform.youtube = { sessions: 12, minutes: 119 };
    expect(platformsView(recapContext(short)).notes.year).toBe("整年算的話，YouTube 播了 12 場、1 小時。");
    const whole = yearDocument(); whole.platforms!.window.from = "2026-01-01";
    expect(platformsView(recapContext(whole)).notes.year).toBeNull();
  });

  // A year counted to 11/30 is not a whole year, so its note does not say 「整年」: it counts from the year's first day. The window ends on 11/30, where the
  // platforms block ends it, and the note on Twitch is as it is in a whole year. The numbers are the fixture's, which keeps the whole year's totals.
  it("counts from the first day, and not the whole year, in a year that stops early", () => {
    const early = platformsView(recapContext(partialYearDocument(), partialYearIndex()));
    expect(early).toMatchObject({
      lead: "10 月起，汐月ミナ有", headline: "10 月起，四成的時間在 Twitch", total: "10/1 到 11/30 一共播了 151 小時",
      notes: { coverage: "Twitch 從 10/1 才開始收錄，所以只比這段。", year: "從 1/1 算的話，YouTube 播了 164 場、449 小時。" },
    });
    expect(platformsView(recapContext()).notes.year).toBe("整年算的話，YouTube 播了 164 場、449 小時。");
  });

  it("has nothing to explain when the window of a year that stops early starts with the year", () => {
    const early = partialYearDocument(); early.platforms!.window.from = "2026-01-01";
    expect(platformsView(recapContext(early, partialYearIndex()))).toMatchObject({
      lead: "2026 年，汐月ミナ有", headline: "這一年，四成的時間在 Twitch", total: "這一年一共播了 151 小時", notes: { coverage: null, year: null },
    });
  });

  // Spec §8.5: the legend has each platform's hours, which the card sets large and writes 「小時」 after, and its sessions; the bar has the percents,
  // so the legend has none. The hours are written as a total is (totalHours): whole, with a comma, and with a tenth under an hour.
  it("puts each platform's hours and sessions in the legend, and no percent", () => {
    const { legend } = platformsView(recapContext());
    expect(legend).toEqual([
      { kind: "youtube", name: "YouTube", hours: "88", sessions: "36 場" }, { kind: "twitch", name: "Twitch", hours: "63", sessions: "18 場" },
    ]);
    expect(wordsOf(legend).filter((text) => text.includes("%"))).toEqual([]);
    const doc = yearDocument(); doc.platforms!.youtube = { sessions: 1234, minutes: 66000 }; doc.platforms!.twitch = { sessions: 12, minutes: 45 };
    expect(platformsView(recapContext(doc)).legend).toEqual([
      { kind: "youtube", name: "YouTube", hours: "1,100", sessions: "1,234 場" }, { kind: "twitch", name: "Twitch", hours: "0.8", sessions: "12 場" },
    ]);
  });

  it("lists each platform in the table the screen reader gets", () => {
    expect(platformsView(recapContext()).table).toEqual([
      { platform: "YouTube", sessions: "36 場", hours: "88 小時", share: "58%" },
      { platform: "Twitch", sessions: "18 場", hours: "63 小時", share: "42%" },
    ]);
  });

  it("adds the percent of the segment on both platforms to each platform's share in the table", () => {
    const both = yearDocument(); both.platforms!.bothMinutes = 600;
    // The bar reads 55%, 7% and 38%: YouTube is live in the first two, Twitch in the last two.
    expect(platformsView(recapContext(both)).table.map((row) => row.share)).toEqual(["62%", "45%"]);
    const few = yearDocument(); few.platforms!.youtube.minutes = 5310; few.platforms!.bothMinutes = 89;
    expect(platformsView(recapContext(few)).table.map((row) => row.share)).toEqual(["58%", "42%"]);
  });

  it("speaks of the month in a month", () => {
    const doc = monthWithBlocks();
    expect(platformsView(recapContext(doc))).toMatchObject({
      lead: "11/15 起，汐月ミナ有", headline: "11/15 起，四成的時間在 Twitch", total: "11/15 到 11/30 一共播了 151 小時",
      notes: { coverage: "Twitch 從 11/15 才開始收錄，所以只比這段。", year: "整個月算的話，YouTube 播了 10 場、30 小時。" },
    });
    doc.platforms!.window.from = "2026-11-01";
    expect(platformsView(recapContext(doc))).toMatchObject({
      lead: "11 月，汐月ミナ有", headline: "這個月，四成的時間在 Twitch", total: "這個月一共播了 151 小時", notes: { coverage: null, year: null },
    });
  });

  it("has nothing to show without a platforms block", () => {
    const none = yearDocument(); none.platforms = null;
    expect(() => platformsView(recapContext(none))).toThrow("recap card platforms has no data");
    expect(() => platformsView(recapContext(monthDocument()))).toThrow("recap card platforms has no data");
  });
});

// The milestones card (spec §8.6, §17.7): a lead that says when and who, the headline's milestone as a dated sentence, and a medal for
// each milestone of the period, the headline's first and the rest by date. Under the first medal is what its day held and the stream's title, and
// under each of the others its dated sentence. The box under them is the VTuber's whole record on timeline, with the day it starts. The numbers are
// 汐月ミナ's year (an anniversary and the 500th stream), her year at its edges (an anniversary with no stream and three thresholds) and the year she
// debuted.
describe("the milestones card", () => {
  const YOUTUBE = (id: string) => ({ href: `https://www.youtube.com/watch?v=${id}`, label: "看這一場" });

  // Spec §8.6: the headline is the anniversary, else the debut, else the largest number of sessions crossed, else the largest number of hours, each
  // said with its day (highlightText's words); its medal comes first, and the others follow by date, a milestone before a threshold on the same day.
  it("heads the card with the anniversary's day and puts its medal first, the rest by date", () => {
    const ms = milestonesView(recapContext());
    expect(ms).toMatchObject({
      id: "milestones", label: "里程碑", name: "汐月ミナ", lead: "2026 年，汐月ミナ", headline: "8/20 出道 3 週年", shareLine: "8/20 出道 3 週年",
    });
    expect(ms.medals.map((medal) => medal.sentence)).toEqual(["8/20 出道 3 週年", "11/24 是 timeline 上的第 500 場"]);
    expect(milestonesView(recapContext(yearEdgeDocument())).medals.map((medal) => medal.sentence)).toEqual([
      "8/20 出道 3 週年", "4/2 是 timeline 上的第 300 場", "6/1 在 timeline 上累計到 1,000 小時", "11/24 是 timeline 上的第 500 場",
    ]);
    expect(milestonesView(recapContext(yearDebutDocument()))).toMatchObject({ headline: "8/20 出道", shareLine: "8/20 出道" });

    const sentencesOf = (entries: MilestoneEntry[], crossed: Crossed[]) => {
      const doc = yearDocument(); doc.milestones = entries; doc.lifetime!.crossed = crossed;
      const view = milestonesView(recapContext(doc));
      expect(view.headline).toBe(view.medals[0]!.sentence);
      expect(view.shareLine).toBe(view.headline);
      return view.medals.map((medal) => medal.sentence);
    };
    const anniversary = yearDocument().milestones![0]!;
    const sessions = [crossedAt("sessions", 100, "2026-05-01"), crossedAt("sessions", 500, "2026-11-24")];
    const hours = [crossedAt("hours", 500, "2026-04-01"), crossedAt("hours", 2000, "2026-08-03")];
    expect(sentencesOf([debutEntry("2026-03-01"), anniversary], [...sessions, ...hours])[0]).toBe("8/20 出道 3 週年");
    expect(sentencesOf([debutEntry("2026-03-01")], [...sessions, ...hours])[0]).toBe("3/1 出道");
    expect(sentencesOf([], [...sessions, ...hours])[0]).toBe("11/24 是 timeline 上的第 500 場");
    expect(sentencesOf([], [...hours, ...sessions].reverse())[0]).toBe("11/24 是 timeline 上的第 500 場");
    expect(sentencesOf([], hours)[0]).toBe("8/3 在 timeline 上累計到 2,000 小時");
    expect(sentencesOf([], [crossedAt("hours", 5000, "2026-08-03"), crossedAt("sessions", 100, "2026-05-01")])[0]).toBe("5/1 是 timeline 上的第 100 場");
    expect(sentencesOf([], [crossedAt("sessions", 1000, "2026-08-03")])).toEqual(["8/3 是 timeline 上的第 1,000 場"]);
    // The headline's medal leaves its place in the dates: the rest keep theirs, and on one day the milestone stays ahead of the threshold.
    expect(sentencesOf(
      [debutEntry("2026-06-01"), anniversary],
      [crossedAt("sessions", 500, "2026-11-24"), crossedAt("hours", 2000, "2026-03-02"), crossedAt("sessions", 300, "2026-06-01")],
    )).toEqual([
      "8/20 出道 3 週年", "3/2 在 timeline 上累計到 2,000 小時", "6/1 出道", "6/1 是 timeline 上的第 300 場", "11/24 是 timeline 上的第 500 場",
    ]);
    expect(sentencesOf([], [crossedAt("hours", 2000, "2026-03-02"), crossedAt("sessions", 500, "2026-11-24"), crossedAt("sessions", 300, "2026-08-20")])).toEqual([
      "11/24 是 timeline 上的第 500 場", "3/2 在 timeline 上累計到 2,000 小時", "8/20 是 timeline 上的第 300 場",
    ]);
  });

  // A face has two lines, the number over its unit, and a debut has 出道 alone, as the month's medal has it.
  it("faces each medal with a number and its unit, and a debut with 出道 alone", () => {
    expect(milestonesView(recapContext(yearEdgeDocument())).medals.map((medal) => medal.medal)).toEqual([
      { above: null, value: "3", below: "週年" },
      { above: null, value: "300", below: "場" },
      { above: null, value: "1,000", below: "小時" },
      { above: null, value: "500", below: "場" },
    ]);
    expect(milestonesView(recapContext(yearDebutDocument())).medals.map((medal) => medal.medal)).toEqual([{ above: "出道", value: null, below: null }]);
    const doc = yearDocument(); doc.milestones = []; doc.lifetime!.crossed = [crossedAt("sessions", 10000, "2026-08-03")];
    expect(milestonesView(recapContext(doc)).medals[0]!.medal).toEqual({ above: null, value: "10,000", below: "場" });
  });

  // Under the first medal, what its day held and the stream's title in 〈〉, which a threshold that heads the card has alone; a first medal with no
  // stream has neither. Every other medal has its dated sentence alone. Each medal links to its stream, a Twitch one to the channel.
  it("says what the day held under the first medal, with its title, and a dated sentence under the others", () => {
    expect(milestonesView(recapContext()).medals).toEqual([
      {
        medal: { above: null, value: "3", below: "週年" }, sentence: "8/20 出道 3 週年", postSentence: "8/20 出道 3 週年", day: "當天開了週年台",
        title: "〈【3週年】謝謝一路陪伴〉", link: YOUTUBE("minaAnniv01"),
      },
      {
        medal: { above: null, value: "500", below: "場" }, sentence: "11/24 是 timeline 上的第 500 場", postSentence: "11/24 是 timeline 上的第 500 場", day: null,
        title: null, link: YOUTUBE("minaCross01"),
      },
    ]);
    expect(milestonesView(recapContext(yearDebutDocument())).medals).toEqual([{
      medal: { above: "出道", value: null, below: null }, sentence: "8/20 出道", postSentence: "8/20 出道", day: "出道當天的直播", title: "〈【初配信】はじめまして！〉",
      link: YOUTUBE("minaDebut01"),
    }]);
    const edge = milestonesView(recapContext(yearEdgeDocument())).medals;
    expect(edge[0]).toEqual({
      medal: { above: null, value: "3", below: "週年" }, sentence: "8/20 出道 3 週年", postSentence: "8/20 出道 3 週年", day: null, title: null, link: null,
    });
    expect(edge.slice(1).map(({ day, title, link }) => [day, title, link])).toEqual([
      [null, null, YOUTUBE("minaCross02")], [null, null, YOUTUBE("minaCross03")], [null, null, YOUTUBE("minaCross01")],
    ]);
    const crossedOnly = yearDocument(); crossedOnly.milestones = [];
    expect(milestonesView(recapContext(crossedOnly)).medals[0]).toMatchObject({ day: null, title: "〈【雜談】週二晚間閒聊〉", link: YOUTUBE("minaCross01") });
  });

  // A post's caption is one line under its medal, which a threshold of hours in its whole words does not fit: in a post it drops 「在 timeline 上」, which
  // the box under the medals says. Its sentence keeps the whole words, and so do the headline and the share line, also when it heads the card; a threshold
  // of streams, a debut and an anniversary say the same in a post.
  it("gives each medal the sentence of a post's caption: short for a threshold of hours, and the sentence itself for the rest", () => {
    expect(milestonesView(recapContext(yearEdgeDocument())).medals.map((medal) => [medal.sentence, medal.postSentence])).toEqual([
      ["8/20 出道 3 週年", "8/20 出道 3 週年"],
      ["4/2 是 timeline 上的第 300 場", "4/2 是 timeline 上的第 300 場"],
      ["6/1 在 timeline 上累計到 1,000 小時", "6/1 累計到 1,000 小時"],
      ["11/24 是 timeline 上的第 500 場", "11/24 是 timeline 上的第 500 場"],
    ]);
    const hours = yearDocument(); hours.milestones = []; hours.lifetime!.crossed = [crossedAt("hours", 2000, "2026-08-03")];
    expect(milestonesView(recapContext(hours))).toMatchObject({
      headline: "8/3 在 timeline 上累計到 2,000 小時", shareLine: "8/3 在 timeline 上累計到 2,000 小時",
      medals: [{ sentence: "8/3 在 timeline 上累計到 2,000 小時", postSentence: "8/3 累計到 2,000 小時" }],
    });
  });

  it("links a Twitch stream to the channel, and leaves out the link when the document has no Twitch channel", () => {
    const twitchStream: StreamRef = { ...debutStream(), id: "twitch:2001", platform: "twitch", url: null, thumbnail: null };
    const doc = yearDocument(); doc.milestones = [debutEntry("2026-06-01", twitchStream)];
    expect(milestonesView(recapContext(doc)).medals[0]).toMatchObject({
      day: "出道當天的直播", title: "〈【出道】初次見面〉", link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
    });
    doc.channel.twitchUrl = null;
    expect(milestonesView(recapContext(doc)).medals[0]).toMatchObject({ day: "出道當天的直播", title: "〈【出道】初次見面〉", link: null });
  });

  it("speaks of the month in a month", () => {
    expect(milestonesView(recapContext(monthWithBlocks()))).toMatchObject({ lead: "11 月，汐月ミナ", headline: "11/3 出道" });
  });

  it("writes the lifetime from the document, from the day it began", () => {
    expect(milestonesView(recapContext()).lifetime).toEqual({
      lead: "在 timeline 上累計", value: "562 場 · 1,620 小時", note: "從 2023/8/20 開始收錄，只算這之後的直播。",
    });
    expect(milestonesView(recapContext(yearDebutDocument())).lifetime).toEqual({
      lead: "在 timeline 上累計", value: "70 場 · 200 小時", note: "從 8/20 開始收錄，只算這之後的直播。",
    });
    const doc = yearDocument(); doc.lifetime!.sessions = 1234; doc.lifetime!.minutes = 66000;
    expect(milestonesView(recapContext(doc)).lifetime).toEqual({
      lead: "在 timeline 上累計", value: "1,234 場 · 1,100 小時", note: "從 2023/8/20 開始收錄，只算這之後的直播。",
    });
    doc.lifetime!.minutes = 45;
    expect(milestonesView(recapContext(doc)).lifetime!.value).toBe("1,234 場 · 不到 1 小時");
  });

  it("writes the day the lifetime began with its year only when that is not the year of the period (UI §12)", () => {
    const noteOf = (since: string, doc = yearDocument()) => {
      doc.lifetime!.since = since;
      return milestonesView(recapContext(doc)).lifetime!.note;
    };
    // In a 2026 recap a day in an earlier year keeps its year, and a day in 2026 has none: a channel first recorded in the period.
    expect(noteOf("2023-08-20")).toBe("從 2023/8/20 開始收錄，只算這之後的直播。");
    expect(noteOf("2025-12-31")).toBe("從 2025/12/31 開始收錄，只算這之後的直播。");
    expect(noteOf("2026-01-01")).toBe("從 1/1 開始收錄，只算這之後的直播。");
    expect(noteOf("2026-06-01")).toBe("從 6/1 開始收錄，只算這之後的直播。");
    expect(noteOf("2026-12-31")).toBe("從 12/31 開始收錄，只算這之後的直播。");
    // A month goes by the year it is in, too.
    expect(noteOf("2026-06-01", monthWithBlocks())).toBe("從 6/1 開始收錄，只算這之後的直播。");
    expect(noteOf("2025-06-01", monthWithBlocks())).toBe("從 2025/6/1 開始收錄，只算這之後的直播。");
  });

  it("goes by the year of its own period and not by 2026", () => {
    const index = recapIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31" });
    const doc = yearDocument();
    doc.period = { ...doc.period, id: "2027", from: "2027-01-01", to: "2027-12-31" };
    const noteOf = (since: string) => {
      doc.lifetime!.since = since;
      return milestonesView(recapContext(doc, index)).lifetime!.note;
    };
    expect(noteOf("2026-12-31")).toBe("從 2026/12/31 開始收錄，只算這之後的直播。");
    expect(noteOf("2027-02-14")).toBe("從 2/14 開始收錄，只算這之後的直播。");
  });

  it("has the medals alone when the document has no lifetime", () => {
    const doc = yearDocument(); doc.lifetime = null;
    const ms = milestonesView(recapContext(doc));
    expect(ms.lifetime).toBeNull();
    expect(ms.medals.map((medal) => medal.sentence)).toEqual(["8/20 出道 3 週年"]);
  });

  it("has nothing to show without a milestones block, or with no milestone and no threshold", () => {
    const none = yearDocument(); none.milestones = null;
    expect(() => milestonesView(recapContext(none))).toThrow("recap card milestones has no data");
    expect(() => milestonesView(recapContext(monthDocument()))).toThrow("recap card milestones has no data");
    const empty = yearDocument(); empty.milestones = []; empty.lifetime!.crossed = [];
    expect(() => milestonesView(recapContext(empty))).toThrow("recap card milestones has no data");
    const noLifetime = yearDocument(); noLifetime.milestones = []; noLifetime.lifetime = null;
    expect(() => milestonesView(recapContext(noLifetime))).toThrow("recap card milestones has no data");
  });
});

describe("the context a view reads", () => {
  it("is left as it was, since the viewer keeps one index for every card", () => {
    const messy = yearDocument();
    messy.content!.series = [{ tag: "耐久", sessions: 12 }, { tag: "深夜雜談", sessions: 41 }];
    messy.content!.twitchCategories = [{ name: "VALORANT", sessions: 5, minutes: 900 }, { name: "Just Chatting", sessions: 10, minutes: 2400 }];
    messy.lifetime!.crossed = [crossedAt("sessions", 500, "2026-11-24"), crossedAt("hours", 2000, "2026-03-02")];
    for (const doc of [yearDocument(), messy, monthWithBlocks()]) {
      const ctx = recapContext(doc);
      const before = structuredClone(ctx);
      seriesView(ctx);
      platformsView(ctx);
      milestonesView(ctx);
      expect(ctx).toEqual(before);
    }
  });
});

describe("the views as one union", () => {
  // The typecheck is the assertion: each case reads a field only its own view has, with no cast, and that works only while
  // every view's `id` is its own literal. The values are there so the cases run and the test is not empty.
  function ownField(view: SeriesView | PlatformsView | MilestonesView) {
    switch (view.id) {
      case "series": return view.books.length;
      case "platforms": return view.segments.length;
      case "milestones": return view.medals.length;
    }
  }

  it("is told apart by the id, so each case reads its own view's fields", () => {
    const ctx = recapContext();
    expect(ownField(seriesView(ctx))).toBe(3);
    expect(ownField(platformsView(ctx))).toBe(2);
    expect(ownField(milestonesView(ctx))).toBe(2);
  });

  it("gives every view the id of its card", () => {
    const ctx = recapContext();
    expect([seriesView(ctx).id, platformsView(ctx).id, milestonesView(ctx).id]).toEqual(["series", "platforms", "milestones"]);
  });
});

describe("the words on these cards", () => {
  const makers: [string, () => RecapDocument][] = [["a year", yearDocument], ["a partial year", partialYearDocument], ["a month", monthWithBlocks]];

  it.each(makers)("keep to the third person and to words that are fair to the VTuber in %s", (_name, make) => {
    const ctx = recapContext(make());
    const words = [seriesView(ctx), platformsView(ctx), milestonesView(ctx)].flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(50);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it("keep to them on the other wordings too", () => {
    const twitchOnly = yearDocument(); twitchOnly.content!.series = [];
    const both = yearDocument(); both.platforms!.bothMinutes = 600;
    const late = yearDocument(); late.platforms!.window.from = "2026-10-15";
    const whole = yearDocument(); whole.platforms!.window.from = "2026-01-01";
    const partialLate = partialYearDocument(); partialLate.platforms!.window.from = "2026-10-15";
    const debut = yearDocument(); debut.milestones = [debutEntry()]; debut.lifetime!.crossed = [];
    const hours = yearDocument(); hours.milestones = []; hours.lifetime!.crossed = [crossedAt("hours", 2000, "2026-08-03")];
    const bare = yearDocument(); bare.milestones = [{ type: "anniversary", date: "2026-08-20", years: 3, stream: null }]; bare.lifetime = null;
    const views = [
      seriesView(recapContext(twitchOnly)), platformsView(recapContext(both)), platformsView(recapContext(late)), platformsView(recapContext(whole)),
      platformsView(recapContext(partialLate, partialYearIndex())),
      milestonesView(recapContext(debut)), milestonesView(recapContext(hours)), milestonesView(recapContext(bare)),
    ];
    const words = views.flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(90);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });
});
