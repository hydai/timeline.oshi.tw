import { describe, expect, it } from "vitest";
import type { RecapDocument, RecapIndex, RecapPeriod } from "@/lib/recap/types";
import { bookendsView, coverView, teaseView, totalsView, type BookendsView, type CoverView, type TeaseView, type TotalsView } from "@/lib/recap/views/basics";
import { channelPeriods, periodWords, recapPath, streamItem, streamLink } from "@/lib/recap/views/context";
import { MINA_ID, MINA_SLUG, NAME_22, monthDocument, partialYearDocument, partialYearIndex, recapContext, recapIndex, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";

// Every expected string is written out by hand from UI §6 and §12 and from plan decisions 10, 11 and 19, so a test
// never repeats the code it checks. Dates and clocks are Asia/Taipei (UTC+8); every instant in the fixtures is UTC.

const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
const OTHER_ID = "UCotherFictional000000000";

/** An index that lists these periods, in this order, each with 汐月ミナ in it. */
function indexOf(...ids: string[]): RecapIndex {
  const index = recapIndex();
  const template = index.periods[0]!;
  index.periods = ids.map((id): RecapPeriod => {
    const [year = "", month] = id.split("-");
    if (month === undefined) return { ...template, id, kind: "year", from: `${year}-01-01`, to: `${year}-12-31` };
    const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
    return { ...template, id, kind: "month", from: `${id}-01`, to: `${id}-${lastDay}` };
  });
  return index;
}

describe("the recap context fixture", () => {
  it("pairs a document with its period in the index", () => {
    const year = recapContext();
    expect(year.slug).toBe(MINA_SLUG);
    expect(year.doc.period.id).toBe("2026");
    expect(year.period.id).toBe("2026");
    expect(year.period).toBe(year.index.periods[0]);
    expect(recapContext(monthDocument()).period.id).toBe("2026-11");
  });

  it("builds every context from scratch", () => {
    const first = recapContext();
    first.doc.totals.sessions = 1;
    first.index.periods.length = 0;
    const second = recapContext();
    expect(second.doc.totals.sessions).toBe(182);
    expect(second.index.periods).toHaveLength(4);
  });
});

describe("period words", () => {
  it("names a year and a month", () => {
    expect(periodWords(yearDocument().period)).toMatchObject({ span: "這一年", title: "2026 直播回顧", tag: "2026 回顧", name: "2026", monthWord: null });
    expect(periodWords(monthDocument().period)).toMatchObject({ span: "這個月", title: "2026 年 11 月直播回顧", tag: "2026 年 11 月", name: "2026 年 11 月", monthWord: "11 月" });
  });

  // The redrawn cards open a sentence with the period (「11 月，汐月ミナ一共播了」) and number the recap like a collectible (「No.2026-11」).
  it("says when a sentence is about, and numbers the recap", () => {
    expect(periodWords(yearDocument().period)).toMatchObject({ when: "2026 年", no: "No.2026" });
    expect(periodWords(monthDocument().period)).toMatchObject({ when: "11 月", no: "No.2026-11" });
  });

  // The stamp card is dated like a card with a number on it: the year, and for a month its number after a point (「2026.11」).
  it("dates a recap with a point between the year and the month", () => {
    expect(periodWords(yearDocument().period).dotted).toBe("2026");
    expect(periodWords(monthDocument().period).dotted).toBe("2026.11");
    expect(periodWords({ id: "2026-03", kind: "month", from: "2026-03-01", to: "2026-03-31" }).dotted).toBe("2026.03");
  });

  // The note at the foot of a share image says where the numbers stop by the day alone (「算到 11/30」), since the title above it has the year.
  it("says where the numbers stop by the day alone", () => {
    expect(periodWords(yearDocument().period).cutoffDay).toBe("算到 12/31");
    expect(periodWords(monthDocument().period).cutoffDay).toBe("算到 11/30");
  });

  it("tells a month from a year", () => {
    expect(periodWords(yearDocument().period).isMonth).toBe(false);
    expect(periodWords(monthDocument().period).isMonth).toBe(true);
  });

  it("writes the month and the cutoff date without leading zeros", () => {
    expect(periodWords({ id: "2026-03", kind: "month", from: "2026-03-01", to: "2026-03-31" })).toEqual({
      isMonth: true, span: "這個月", title: "2026 年 3 月直播回顧", tag: "2026 年 3 月", name: "2026 年 3 月", cutoffDay: "算到 3/31", monthWord: "3 月",
      when: "3 月", no: "No.2026-03", dotted: "2026.03",
    });
  });

  it("names a later year by its own number", () => {
    expect(periodWords({ id: "2027", kind: "year", from: "2027-01-01", to: "2027-12-31" })).toEqual({
      isMonth: false, span: "這一年", title: "2027 直播回顧", tag: "2027 回顧", name: "2027", cutoffDay: "算到 12/31", monthWord: null,
      when: "2027 年", no: "No.2027", dotted: "2027",
    });
  });
});

describe("recap paths", () => {
  it("builds the page of a year and of a month", () => {
    expect(recapPath("mina", "2026")).toBe("/recap/2026/mina");
    expect(recapPath("mina", "2026-11", "rhythm")).toBe("/recap/2026/mina?month=11#rhythm");
    expect(recapPath("mina", "2026", "cover")).toBe("/recap/2026/mina");
  });

  it("puts a card after the month, and leaves the cover to the page's own start", () => {
    expect(recapPath("mina", "2026-11")).toBe("/recap/2026/mina?month=11");
    expect(recapPath("mina", "2026-11", "cover")).toBe("/recap/2026/mina?month=11");
    expect(recapPath("mina", "2026", "summary")).toBe("/recap/2026/mina#summary");
  });

  // The cards that the redesign adds to a month (spec §7.1) have an address of their own, as any card has.
  it.each(["tease", "longest", "night", "highlight"] as const)("puts the new card %s after the month", (card) => {
    expect(recapPath("mina", "2026-11", card)).toBe(`/recap/2026/mina?month=11#${card}`);
  });

  it("writes the month without a leading zero, and the year of the period into the path", () => {
    expect(recapPath("mina", "2026-03")).toBe("/recap/2026/mina?month=3");
    expect(recapPath("mina", "2027-02", "totals")).toBe("/recap/2027/mina?month=2#totals");
    expect(recapPath("mina", "2027")).toBe("/recap/2027/mina");
  });

  it("encodes a slug the way the channel path does", () => {
    expect(recapPath("奈々", "2026")).toBe("/recap/2026/%E5%A5%88%E3%80%85");
  });
});

describe("a channel's periods", () => {
  it("lists the periods that list the channel, in the order of the index", () => {
    expect(channelPeriods(recapIndex(), MINA_ID).map((p) => p.id)).toEqual(["2026", "2026-12", "2026-11", "2026-10"]);
  });

  it("leaves out a period that lists only other channels", () => {
    const index = recapIndex();
    index.periods[1]!.channels = [{ id: OTHER_ID, displayName: "別人" }];
    index.periods[2]!.channels = [{ id: OTHER_ID, displayName: "別人" }, { id: MINA_ID, displayName: "汐月ミナ" }];
    expect(channelPeriods(index, MINA_ID).map((p) => p.id)).toEqual(["2026", "2026-11", "2026-10"]);
    expect(channelPeriods(index, OTHER_ID).map((p) => p.id)).toEqual(["2026-12", "2026-11"]);
  });

  it("is empty for a channel with no recap, or an index with none", () => {
    expect(channelPeriods(recapIndex(), "UCnobody000000000000000")).toEqual([]);
    expect(channelPeriods({ version: "1.0.0", generated_at: "", periods: [] }, MINA_ID)).toEqual([]);
  });
});

describe("stream links", () => {
  it("sends a YouTube stream to its own page", () => {
    expect(streamLink(yearDocument().first!, null)?.label).toBe("看這一場");
    expect(streamLink(yearDocument().first!, TWITCH_CHANNEL)).toEqual({ href: "https://www.youtube.com/watch?v=minaFirst01", label: "看這一場" });
  });

  it("sends a Twitch stream, which has no page of its own, to the channel", () => {
    const twitchRef = yearDocument().last!;    // Twitch: url null, thumbnail null
    expect(streamLink(twitchRef, "https://www.twitch.tv/mina_fictional")).toEqual({ href: "https://www.twitch.tv/mina_fictional", label: "前往 Twitch 頻道" });
    expect(streamLink(twitchRef, null)).toBeNull();
  });

  it("never links to a place that is not there", () => {
    const twitchRef = yearDocument().last!;
    expect(streamLink(twitchRef, "")).toBeNull();
    // A YouTube stream whose URL is missing must not borrow the Twitch channel.
    expect(streamLink({ ...yearDocument().first!, url: null }, TWITCH_CHANNEL)).toBeNull();
    expect(streamLink({ ...yearDocument().first!, url: "" }, TWITCH_CHANNEL)).toBeNull();
  });
});

describe("stream items", () => {
  it("writes when a stream began and how long it lasted", () => {
    expect(streamItem(yearDocument().first!, null)).toMatchObject({ when: "1/1（四）20:58", length: "2.2 小時", platform: "youtube" });
  });

  it("holds a YouTube stream's title, picture and link", () => {
    expect(streamItem(yearDocument().first!, TWITCH_CHANNEL)).toEqual({
      title: "【新年】2026 第一場直播！", when: "1/1（四）20:58", length: "2.2 小時",
      thumbnail: "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg", platform: "youtube",
      link: { href: "https://www.youtube.com/watch?v=minaFirst01", label: "看這一場" },
    });
  });

  it("holds a Twitch stream with no picture, and links it to the channel when there is one", () => {
    const twitchRef = yearDocument().last!;
    const item = { title: "跨年倒數", when: "12/31（四）21:00", length: "4.5 小時", thumbnail: null, platform: "twitch" as const };
    expect(streamItem(twitchRef, TWITCH_CHANNEL)).toEqual({ ...item, link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" } });
    expect(streamItem(twitchRef, null)).toEqual({ ...item, link: null });
  });

  it("counts the day from the Taipei clock, not the UTC one", () => {
    // 2/1 17:00 UTC is 2/2 01:00 in Taipei, a Monday.
    const late = { ...yearDocument().first!, start: "2026-02-01T17:00:00Z", end: "2026-02-01T19:00:00Z", minutes: 120 };
    expect(streamItem(late, null)).toMatchObject({ when: "2/2（一）01:00", length: "2.0 小時" });
  });

  it("never holds an empty picture address", () => {
    expect(streamItem({ ...yearDocument().first!, thumbnail: "" }, null).thumbnail).toBeNull();
  });
});

describe("the cover", () => {
  it("is the first card of a year", () => {
    const cover = coverView(recapContext());
    expect(cover).toMatchObject({ label: "封面", headline: "2026 直播回顧", name: "汐月ミナ", no: "No.2026", period: ["2026", "直播回顧"],
      coverage: "YouTube 全年 · Twitch 10/1 起",
      note: "數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播", hint: "往上滑，一張一張看", shareLine: null, linksHeading: "月回顧" });
    expect(cover.id).toBe("cover");
    expect(cover.avatar).toBe("https://yt3.ggpht.com/mina-fictional=s800");
    expect(cover.links).toEqual([
      { label: "10 月", href: "/recap/2026/mina?month=10" }, { label: "11 月", href: "/recap/2026/mina?month=11" }, { label: "12 月", href: "/recap/2026/mina?month=12" }]);
  });

  // The cover is a collectible: its number is the recap's, and the period is on two lines, the period over what it is.
  it("numbers the cover like a collectible and names the period on two lines", () => {
    expect(coverView(recapContext(monthDocument()))).toMatchObject({ no: "No.2026-11", period: ["2026 年 11 月", "直播回顧"], headline: "2026 年 11 月直播回顧" });
    expect(coverView(recapContext())).toMatchObject({ no: "No.2026", period: ["2026", "直播回顧"] });
    const march = monthDocument(); march.period = { ...march.period, id: "2026-03", from: "2026-03-01", to: "2026-03-31" };
    expect(coverView(recapContext(march))).toMatchObject({ no: "No.2026-03", period: ["2026 年 3 月", "直播回顧"] });
  });

  // The group is gone from the face of the card: the photo card holds the name and the number.
  it("has no group, which the collectible does not show", () => {
    expect(coverView(recapContext())).not.toHaveProperty("group");
    const solo = yearDocument(); solo.channel.group = null;
    expect(coverView(recapContext(solo))).not.toHaveProperty("group");
  });

  it("holds no avatar when the channel has none", () => {
    const bare = yearDocument(); bare.channel.avatar = null;
    expect(coverView(recapContext(bare)).avatar).toBeNull();
  });

  it("is the first card of a month, and links to the year and the other months", () => {
    const monthCover = coverView(recapContext(monthDocument()));
    expect(monthCover.linksHeading).toBe("其他回顧");
    expect(monthCover.links.map((l) => l.label)).toEqual(["2026 年度", "10 月", "12 月"]);
    expect(monthCover).toMatchObject({ headline: "2026 年 11 月直播回顧", shareLine: null, coverage: "YouTube 和 Twitch 全月" });
    expect(monthCover.links).toEqual([
      { label: "2026 年度", href: "/recap/2026/mina" }, { label: "10 月", href: "/recap/2026/mina?month=10" }, { label: "12 月", href: "/recap/2026/mina?month=12" }]);
  });

  it("lists months from the earliest, whatever order the index has, and numbers them as people do", () => {
    const index = indexOf("2026-10", "2026", "2026-03", "2026-09");
    const cover = coverView(recapContext(yearDocument(), index));
    expect(cover.links).toEqual([
      { label: "3 月", href: "/recap/2026/mina?month=3" }, { label: "9 月", href: "/recap/2026/mina?month=9" }, { label: "10 月", href: "/recap/2026/mina?month=10" }]);
  });

  it("leaves the year out of a month's links while the year is not published", () => {
    const monthCover = coverView(recapContext(monthDocument(), indexOf("2026-12", "2026-11", "2026-10")));
    expect(monthCover.linksHeading).toBe("其他回顧");
    expect(monthCover.links.map((l) => l.label)).toEqual(["10 月", "12 月"]);
  });

  it("leaves out a period that does not list this channel", () => {
    const index = recapIndex();
    index.periods[0]!.channels = [{ id: OTHER_ID, displayName: "別人" }];   // the year
    index.periods[1]!.channels = [{ id: OTHER_ID, displayName: "別人" }];   // December
    const year = coverView(recapContext(yearDocument(), index));
    expect(year.links.map((l) => l.label)).toEqual(["10 月", "11 月"]);
    const month = coverView(recapContext(monthDocument(), index));
    expect(month.links.map((l) => l.label)).toEqual(["10 月"]);
  });

  it("links only to the same year", () => {
    const index = indexOf("2027-01", "2027", "2026", "2026-11", "2026-10", "2025", "2025-12");
    const year = coverView(recapContext(yearDocument(), index));
    expect(year.links).toEqual([{ label: "10 月", href: "/recap/2026/mina?month=10" }, { label: "11 月", href: "/recap/2026/mina?month=11" }]);
    const month = coverView(recapContext(monthDocument(), index));
    expect(month.links).toEqual([{ label: "2026 年度", href: "/recap/2026/mina" }, { label: "10 月", href: "/recap/2026/mina?month=10" }]);
  });

  it("has no heading when there is nothing to link to", () => {
    const aloneYear = coverView(recapContext(yearDocument(), indexOf("2026")));
    expect(aloneYear).toMatchObject({ links: [], linksHeading: null });
    const aloneMonth = coverView(recapContext(monthDocument(), indexOf("2026-11")));
    expect(aloneMonth).toMatchObject({ links: [], linksHeading: null });
    const onlyYear = coverView(recapContext(monthDocument(), indexOf("2026", "2026-11")));
    expect(onlyYear.links).toEqual([{ label: "2026 年度", href: "/recap/2026/mina" }]);
    expect(onlyYear.linksHeading).toBe("其他回顧");
  });

  it("shows the coverage the document has", () => {
    const partial = yearDocument(); partial.coverage = { youtube: { from: "2026-03-02" }, twitch: null, twitchAccountNotCovered: true };
    expect(coverView(recapContext(partial)).coverage).toBe("僅 YouTube 3/2 起 · Twitch 未收錄");
  });

  // A year counted to 11/30 says where its numbers stop, and its platforms are covered from 1/1 rather than 「全年」. A whole year and a month say neither.
  it("the cover of a partial year says where its numbers stop", () => {
    const cover = coverView(recapContext(partialYearDocument(), partialYearIndex()));
    expect(cover).toMatchObject({
      headline: "2026 直播回顧", no: "No.2026", period: ["2026", "直播回顧"],
      coverage: "YouTube 1/1 起 · Twitch 10/1 起",
      note: "數字算到 11/30，是 timeline.oshi.tw 自己算的，只算有收錄到的直播",
      hint: "往上滑，一張一張看",
    });
    // The months it links to are the ones the index has: December is not published yet.
    expect(cover.links.map((link) => link.label)).toEqual(["10 月", "11 月"]);
    // The whole year's note is the one it was, and so is a month's.
    expect(coverView(recapContext()).note).toBe("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播");
    expect(coverView(recapContext(monthDocument())).note).toBe("數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播");
  });

  // Review Focus 4: a late start or a Twitch that is not covered changes the coverage, and the cover still says where the numbers stop.
  it("keeps where the numbers stop on the cover of a partial year with a late start or no Twitch", () => {
    const late = partialYearDocument(); late.coverage.youtube.from = "2026-03-02";
    const lateCover = coverView(recapContext(late, partialYearIndex()));
    expect(lateCover.coverage).toBe("YouTube 3/2 起 · Twitch 10/1 起");
    expect(lateCover.note).toBe("數字算到 11/30，是 timeline.oshi.tw 自己算的，只算有收錄到的直播");
    const solo = partialYearDocument(); solo.coverage = { youtube: { from: "2026-01-01" }, twitch: null, twitchAccountNotCovered: true };
    const soloCover = coverView(recapContext(solo, partialYearIndex()));
    expect(soloCover.coverage).toBe("僅 YouTube · Twitch 未收錄");
    expect(soloCover.note).toBe("數字算到 11/30，是 timeline.oshi.tw 自己算的，只算有收錄到的直播");
  });

  // The page's cover gives its photo card the height that the rest of the cover leaves, and the rest holds the note in the lines that the view
  // says it takes: a partial year's note, which says where its numbers stop, is longer than its 300 px, and the whole period's is not.
  it("says that a partial year's note takes two lines, and a whole year's and a month's one", () => {
    expect(coverView(recapContext(partialYearDocument(), partialYearIndex())).noteLines).toBe(2);
    const late = partialYearDocument(); late.coverage = { youtube: { from: "2026-03-02" }, twitch: null, twitchAccountNotCovered: true };
    expect(coverView(recapContext(late, partialYearIndex())).noteLines).toBe(2);
    expect(coverView(recapContext()).noteLines).toBe(1);
    expect(coverView(recapContext(monthDocument())).noteLines).toBe(1);
  });
});

describe("the tease", () => {
  it("asks how long the VTuber streamed in a month, in two phrases", () => {
    const tease = teaseView(recapContext(monthDocument()));
    expect(tease).toMatchObject({
      id: "tease", label: "猜猜看", phrases: ["11 月，汐月ミナ", "一共播了多久？"], headline: "11 月，汐月ミナ 一共播了多久？",
      shareLine: "一共播了多久？", hint: "先猜猜看，下一張揭曉", avatar: "https://yt3.ggpht.com/mina-fictional=s800", name: "汐月ミナ",
    });
  });

  it("names the year by its number in a year", () => {
    expect(teaseView(recapContext())).toMatchObject({
      phrases: ["2026 年，汐月ミナ", "一共播了多久？"], headline: "2026 年，汐月ミナ 一共播了多久？", shareLine: "一共播了多久？",
    });
  });

  // The headline is the two phrases a space joins, so that what a reader hears is the sentence, and where it breaks is the comma.
  it("has a headline that is its phrases joined by a space", () => {
    for (const ctx of [recapContext(), recapContext(monthDocument())]) {
      const tease = teaseView(ctx);
      expect(tease.headline).toBe(tease.phrases.join(" "));
    }
  });

  it("holds no avatar when the channel has none", () => {
    const bare = monthDocument(); bare.channel.avatar = null;
    expect(teaseView(recapContext(bare)).avatar).toBeNull();
  });

  // The question is asked before the answer is given (spec §7.3): the view reads the name and the period and nothing else, so no number of
  // the recap is in it.
  it("tells nothing of the answer", () => {
    const doc = monthDocument(); doc.totals.minutes = 123 * 60; doc.totals.sessions = 77; doc.totals.activeDays = 29;
    const words = wordsOf(teaseView(recapContext(doc)));
    for (const answer of ["123", "77", "29"]) expect(words.filter((text) => text.includes(answer))).toEqual([]);
  });

  it("says the name the VTuber goes by", () => {
    const doc = monthDocument(); doc.channel.displayName = NAME_22;
    expect(teaseView(recapContext(doc)).phrases[0]).toBe(`11 月，${NAME_22}`);
  });
});

describe("the total hours", () => {
  it("says how long a year was streamed, and what that comes to", () => {
    const totals = totalsView(recapContext());
    expect(totals).toMatchObject({ label: "直播時數", lead: "2026 年，汐月ミナ一共播了", name: "汐月ミナ", headline: "512 小時", hours: "512", hoursValue: 512,
      conversion: ["等於不吃不睡，", "連續播了 21 天又 8 小時"], shareLine: "一共播了 512 小時" });
    expect(totals.id).toBe("totals");
    expect(totals.boxes).toEqual([{ value: "182", label: "場直播" }, { value: "168", label: "天有開台" }]);
  });

  // The counter counts a number and writes every step of it, so the view holds the number as well as the words it is written in.
  it("gives the totals' number to the counter and drops the grid", () => {
    const totals = totalsView(recapContext(monthDocument()));
    expect(totals.hoursValue).toBe(60);
    expect(totals.hours).toBe("60");
    expect(totals).not.toHaveProperty("grid");
    expect(totalsView(recapContext())).not.toHaveProperty("grid");
    const long = yearDocument(); long.totals.minutes = 2000 * 60;
    expect(totalsView(recapContext(long))).toMatchObject({ hours: "2,000", hoursValue: 2000 });
  });

  it("drops the conversion below a day", () => {
    const short = yearDocument(); short.totals.minutes = 20 * 60;
    expect(totalsView(recapContext(short))).toMatchObject({ conversion: null, hoursValue: 20 });
  });

  it("speaks of the month in a month, and breaks the conversion after its comma", () => {
    const totals = totalsView(recapContext(monthDocument()));
    expect(totals).toMatchObject({
      label: "直播時數", lead: "11 月，汐月ミナ一共播了", headline: "60 小時", hours: "60", hoursValue: 60, shareLine: "一共播了 60 小時",
      conversion: ["等於不吃不睡，", "連續播了 2 天又 12 小時"],
    });
    expect(totals.boxes).toEqual([{ value: "18", label: "場直播" }, { value: "17", label: "天有開台" }]);
  });

  it("writes whole hours, the way the hours badge counts them", () => {
    const odd = yearDocument(); odd.totals.minutes = 30720 + 59;   // 512 h 59 min is still 512 h
    expect(totalsView(recapContext(odd))).toMatchObject({ headline: "512 小時", hours: "512", hoursValue: 512 });
    const near = yearDocument(); near.totals.minutes = 23 * 60 + 59;
    expect(totalsView(recapContext(near))).toMatchObject({ headline: "23 小時", hours: "23", hoursValue: 23, conversion: null });
  });

  it("says the days alone when the hours come out even", () => {
    const even = yearDocument(); even.totals.minutes = 528 * 60;   // exactly 22 days
    expect(totalsView(recapContext(even)).conversion).toEqual(["等於不吃不睡，", "連續播了 22 天"]);
    const day = yearDocument(); day.totals.minutes = 24 * 60;
    expect(totalsView(recapContext(day)).conversion).toEqual(["等於不吃不睡，", "連續播了 1 天"]);
  });

  it("has a conversion from a day on, whatever the number of days", () => {
    const edge = yearDocument(); edge.totals.minutes = 1344 * 60;   // 56 days
    expect(totalsView(recapContext(edge)).conversion).toEqual(["等於不吃不睡，", "連續播了 56 天"]);
    const over = yearDocument(); over.totals.minutes = 1345 * 60;
    expect(totalsView(recapContext(over)).conversion).toEqual(["等於不吃不睡，", "連續播了 56 天又 1 小時"]);
  });

  it("counts the hours of a long recap with a thousands separator, and the counter takes the plain number", () => {
    const long = yearDocument(); long.totals.minutes = 2000 * 60;
    const totals = totalsView(recapContext(long));
    expect(totals).toMatchObject({ headline: "2,000 小時", hours: "2,000", hoursValue: 2000, shareLine: "一共播了 2,000 小時", conversion: ["等於不吃不睡，", "連續播了 83 天又 8 小時"] });
  });

  it("has a conversion that reads as the sentence the site always had", () => {
    for (const make of [yearDocument, monthDocument]) {
      const { conversion } = totalsView(recapContext(make()));
      expect(conversion!.join("")).toMatch(/^等於不吃不睡，連續播了 \d+ 天/);
    }
  });

  it("writes the counts with thousands separators", () => {
    const busy = yearDocument(); busy.totals.sessions = 1234; busy.totals.activeDays = 1000;
    expect(totalsView(recapContext(busy)).boxes).toEqual([{ value: "1,234", label: "場直播" }, { value: "1,000", label: "天有開台" }]);
  });

  // A month of one stream of 354 minutes is 5 h 54 min. Whole hours would write 5, under the 5.9 that the collector's card prints for the
  // longest stream beside it, so the total has one decimal, here as on every card and image that prints it, and the count ends on it. So does
  // a month under an hour, which whole hours would answer the tease with 「0 小時」.
  it("writes one decimal where whole hours would be less than the longest stream, or 0, and whole hours otherwise", () => {
    const oneStream = (minutes: number) => {
      const doc = monthDocument();
      doc.totals.minutes = minutes; doc.totals.sessions = 1; doc.totals.activeDays = 1;
      doc.summary.longest = { ...doc.summary.longest!, minutes };
      return recapContext(doc);
    };
    expect(totalsView(oneStream(354))).toMatchObject({
      headline: "5.9 小時", shareLine: "一共播了 5.9 小時", hours: "5.9", hoursValue: 5.9, hoursTenths: true, conversion: null,
    });
    expect(totalsView(oneStream(40))).toMatchObject({ headline: "0.7 小時", hours: "0.7", hoursValue: 0.7, hoursTenths: true });
    expect(totalsView(recapContext(monthDocument()))).toMatchObject({ headline: "60 小時", hours: "60", hoursValue: 60, hoursTenths: false });
    expect(totalsView(recapContext())).toMatchObject({ headline: "512 小時", hours: "512", hoursValue: 512, hoursTenths: false });
  });
});

describe("the first and last streams", () => {
  it("runs from the first stream's date to the last one's", () => {
    const ends = bookendsView(recapContext());
    expect(ends).toMatchObject({ label: "第一場和最後一場", headline: "從 1/1 一路播到 12/31", between: "中間還有 180 場" });
    expect(ends.id).toBe("bookends");
    expect(ends.items[1]).toMatchObject({ thumbnail: null, platform: "twitch", link: { label: "前往 Twitch 頻道" } });
  });

  // The fix PR of the release check: a line of the headline breaks only between where it starts and where it runs to. At 320 px the
  // date was held to the character after it, so a line broke inside 「一路」: 「從 6/12 一 / 路播到 12/8」.
  it("cuts the headline into the phrases a line may break between", () => {
    const ends = bookendsView(recapContext());
    expect(ends.phrases).toEqual(["從 1/1", "一路播到 12/31"]);
    expect(ends.phrases!.join(" ")).toBe(ends.headline);
    expect(bookendsView(recapContext(monthDocument())).phrases).toEqual(["從 11/1", "一路播到 11/30"]);
    // One stream's headline breaks as text, after its comma.
    const one = yearDocument(); one.last = one.first;
    expect(bookendsView(recapContext(one)).phrases).toBeNull();
  });

  it("holds both streams, each with its picture, time, length, link and the caption of its polaroid", () => {
    expect(bookendsView(recapContext()).items).toEqual([
      {
        title: "【新年】2026 第一場直播！", when: "1/1（四）20:58", length: "2.2 小時",
        thumbnail: "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg", platform: "youtube",
        link: { href: "https://www.youtube.com/watch?v=minaFirst01", label: "看這一場" },
        caption: "1/1 第一場",
      },
      {
        title: "跨年倒數", when: "12/31（四）21:00", length: "4.5 小時", thumbnail: null, platform: "twitch",
        link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
        caption: "12/31 最後一場",
      },
    ]);
  });

  // Task 11 (spec §7.8): a polaroid is captioned by the day and by which stream it was, 「11/2 第一場」, and a card of one stream, which has no
  // first or last, names it by its time alone, as it always did.
  it("captions each polaroid by the Taipei day its stream began and by its place", () => {
    expect(bookendsView(recapContext(monthDocument())).items.map((item) => item.caption)).toEqual(["11/1 第一場", "11/30 最後一場"]);
    const doc = yearDocument();
    doc.first = { ...doc.first!, start: "2026-02-01T17:00:00Z", end: "2026-02-01T19:00:00Z", minutes: 120 };
    expect(bookendsView(recapContext(doc)).items.map((item) => item.caption)).toEqual(["2/2 第一場", "12/31 最後一場"]);
    const one = monthDocument(); one.last = one.first; one.totals.sessions = 1;
    expect(bookendsView(recapContext(one)).items.map((item) => item.caption)).toEqual(["11/1（日）09:00"]);
  });

  it("holds the channel's avatar and name, for the picture of a stream that has no thumbnail", () => {
    expect(bookendsView(recapContext())).toMatchObject({ avatar: "https://yt3.ggpht.com/mina-fictional=s800", name: "汐月ミナ" });
    const bare = yearDocument(); bare.channel.avatar = null;
    expect(bookendsView(recapContext(bare))).toMatchObject({ avatar: null, name: "汐月ミナ" });
  });

  it("says one stream when the first is also the last", () => {
    const one = yearDocument(); one.last = one.first; one.totals.sessions = 1;
    expect(bookendsView(recapContext(one))).toMatchObject({ headline: "這一年的第一場，也是最後一場", between: null, items: [expect.anything()] });
    const month = monthDocument(); month.last = month.first; month.totals.sessions = 1;
    expect(bookendsView(recapContext(month))).toMatchObject({ headline: "這個月的第一場，也是最後一場", between: null, items: [expect.anything()] });
  });

  it("takes the same id for one stream even when the session count says otherwise", () => {
    const odd = yearDocument(); odd.last = odd.first;
    expect(bookendsView(recapContext(odd))).toMatchObject({ headline: "這一年的第一場，也是最後一場", between: null, items: [expect.anything()] });
  });

  it("counts the streams in between, and says nothing when there are none", () => {
    const three = yearDocument(); three.totals.sessions = 3;
    expect(bookendsView(recapContext(three)).between).toBe("中間還有 1 場");
    const two = yearDocument(); two.totals.sessions = 2;
    expect(bookendsView(recapContext(two))).toMatchObject({ between: null, items: [expect.anything(), expect.anything()] });
    const many = yearDocument(); many.totals.sessions = 1002;
    expect(bookendsView(recapContext(many)).between).toBe("中間還有 1,000 場");
  });

  it("reads the Taipei date of the start", () => {
    // 2/1 17:00 UTC is already 2/2 in Taipei. The last stream ends after midnight, and its start date still counts.
    const doc = yearDocument();
    doc.first = { ...doc.first!, start: "2026-02-01T17:00:00Z", end: "2026-02-01T19:00:00Z", minutes: 120 };
    expect(doc.last!.end).toBe("2026-12-31T17:30:00Z");
    const ends = bookendsView(recapContext(doc));
    expect(ends.headline).toBe("從 2/2 一路播到 12/31");
    expect(ends.items[0]!.when).toBe("2/2（一）01:00");
  });

  it("is the headline of the share text too", () => {
    const ends = bookendsView(recapContext());
    expect(ends.shareLine).toBe("從 1/1 一路播到 12/31");
    const one = yearDocument(); one.last = one.first;
    expect(bookendsView(recapContext(one)).shareLine).toBe("這一年的第一場，也是最後一場");
  });

  it("describes a month", () => {
    const ends = bookendsView(recapContext(monthDocument()));
    expect(ends).toMatchObject({ headline: "從 11/1 一路播到 11/30", between: "中間還有 16 場" });
    expect(ends.items.map((item) => [item.when, item.length])).toEqual([["11/1（日）09:00", "2.0 小時"], ["11/30（一）20:00", "2.0 小時"]]);
  });

  it("links no stream to a Twitch channel the document does not have", () => {
    const doc = yearDocument(); doc.channel.twitchUrl = null;
    const [first, last] = bookendsView(recapContext(doc)).items;
    expect(last).toMatchObject({ platform: "twitch", thumbnail: null, link: null });
    expect(first!.link).toEqual({ href: "https://www.youtube.com/watch?v=minaFirst01", label: "看這一場" });
  });

  it("has nothing to show without a first or a last stream", () => {
    const noFirst = yearDocument(); noFirst.first = null;
    expect(() => bookendsView(recapContext(noFirst))).toThrow("recap card bookends has no data");
    const noLast = yearDocument(); noLast.last = null;
    expect(() => bookendsView(recapContext(noLast))).toThrow("recap card bookends has no data");
  });
});

describe("the context a view reads", () => {
  it("is left as it was, since the viewer keeps one index for every card", () => {
    for (const doc of [yearDocument(), monthDocument()]) {
      const ctx = recapContext(doc);
      const before = structuredClone(ctx);
      coverView(ctx);
      teaseView(ctx);
      totalsView(ctx);
      bookendsView(ctx);
      expect(ctx).toEqual(before);
    }
  });
});

describe("the views as one union", () => {
  // The typecheck is the assertion: each case reads a field only its own view has, with no cast, and that works only while
  // every view's `id` is its own literal. The values are there so the cases run and the test is not empty.
  function ownField(view: CoverView | TeaseView | TotalsView | BookendsView) {
    switch (view.id) {
      case "cover": return view.avatar;
      case "tease": return view.phrases;
      case "totals": return view.hoursValue;
      case "bookends": return view.between;
    }
  }

  it("is told apart by the id, so each case reads its own view's fields", () => {
    const ctx = recapContext();
    expect(ownField(coverView(ctx))).toBe("https://yt3.ggpht.com/mina-fictional=s800");
    expect(ownField(teaseView(ctx))).toEqual(["2026 年，汐月ミナ", "一共播了多久？"]);
    expect(ownField(totalsView(ctx))).toBe(512);
    expect(ownField(bookendsView(ctx))).toBe("中間還有 180 場");
  });

  it("gives every view the id of its card", () => {
    const ctx = recapContext();
    expect([coverView(ctx).id, teaseView(ctx).id, totalsView(ctx).id, bookendsView(ctx).id]).toEqual(["cover", "tease", "totals", "bookends"]);
  });
});

describe("the words on these cards", () => {
  const makers: [string, () => RecapDocument][] = [["a year", yearDocument], ["a partial year", partialYearDocument], ["a month", monthDocument]];

  it.each(makers)("keep to the third person and to words that are fair to the VTuber in %s", (_name, make) => {
    const ctx = recapContext(make());
    const words = [coverView(ctx), teaseView(ctx), totalsView(ctx), bookendsView(ctx)].flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(30);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it.each(makers)("call the VTuber by the display name, not the channel name, in %s", (_name, make) => {
    const ctx = recapContext(make());
    // The document's channel name is 「汐月ミナ Channel」; cards say 「汐月ミナ」.
    const words = [coverView(ctx), teaseView(ctx), totalsView(ctx), bookendsView(ctx)].flatMap(wordsOf);
    expect(words.filter((text) => text.includes("Channel"))).toEqual([]);
    expect(coverView(ctx).name).toBe("汐月ミナ");
    expect(teaseView(ctx).phrases[0]).toContain("汐月ミナ");
    expect(totalsView(ctx).lead).toContain("汐月ミナ");
  });
});
