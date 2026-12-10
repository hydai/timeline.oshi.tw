import { describe, expect, it } from "vitest";
import type { RecapDocument, RecapIndex, RecapPeriod } from "@/lib/recap/types";
import { bookendsView, coverView, totalsView, type BookendsView, type CoverView, type TotalsView } from "@/lib/recap/views/basics";
import { channelPeriods, periodWords, recapPath, streamItem, streamLink } from "@/lib/recap/views/context";
import { MINA_ID, MINA_SLUG, monthDocument, recapContext, recapIndex, yearDocument } from "../fixtures/recap";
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
    expect(periodWords(yearDocument().period)).toMatchObject({ span: "這一年", title: "2026 直播回顧", tag: "2026 回顧", name: "2026", cutoff: "算到 2026/12/31", monthWord: null });
    expect(periodWords(monthDocument().period)).toMatchObject({ span: "這個月", title: "2026 年 11 月直播回顧", tag: "2026 年 11 月", name: "2026 年 11 月", cutoff: "算到 2026/11/30", monthWord: "11 月" });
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
      isMonth: true, span: "這個月", title: "2026 年 3 月直播回顧", tag: "2026 年 3 月", name: "2026 年 3 月", cutoff: "算到 2026/3/31", cutoffDay: "算到 3/31", monthWord: "3 月",
    });
  });

  it("names a later year by its own number", () => {
    expect(periodWords({ id: "2027", kind: "year", from: "2027-01-01", to: "2027-12-31" })).toEqual({
      isMonth: false, span: "這一年", title: "2027 直播回顧", tag: "2027 回顧", name: "2027", cutoff: "算到 2027/12/31", cutoffDay: "算到 12/31", monthWord: null,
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
    expect(cover).toMatchObject({ label: "封面", headline: "2026 直播回顧", name: "汐月ミナ", group: "星見企劃", coverage: "YouTube 全年 · Twitch 10/1 起",
      note: "數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播", hint: "往上滑，一張一張看", shareLine: null, linksHeading: "月回顧" });
    expect(cover.id).toBe("cover");
    expect(cover.avatar).toBe("https://yt3.ggpht.com/mina-fictional=s800");
    expect(cover.links).toEqual([
      { label: "10 月", href: "/recap/2026/mina?month=10" }, { label: "11 月", href: "/recap/2026/mina?month=11" }, { label: "12 月", href: "/recap/2026/mina?month=12" }]);
  });

  it("calls a channel with no group 個人勢", () => {
    const solo = yearDocument(); solo.channel.group = null;
    expect(coverView(recapContext(solo)).group).toBe("個人勢");
    const blank = yearDocument(); blank.channel.group = "  ";
    expect(coverView(recapContext(blank)).group).toBe("個人勢");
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
});

describe("the total hours", () => {
  it("says how long a year was streamed, and what that comes to", () => {
    const totals = totalsView(recapContext());
    expect(totals).toMatchObject({ label: "直播時數", lead: "這一年，汐月ミナ一共播了", headline: "512 小時", hours: "512",
      conversion: "等於不吃不睡，連續播了 21 天又 8 小時", shareLine: "一共播了 512 小時" });
    expect(totals.id).toBe("totals");
    expect(totals.grid).toMatchObject({ cells: 22, unit: "day", caption: "一格是一整天", ariaLabel: "等於連續播了 21 天又 8 小時，一格是一整天" });
    expect(totals.grid!.lastFill).toBeCloseTo(1 / 3, 2);
    expect(totals.boxes).toEqual([{ value: "182", label: "場直播" }, { value: "168", label: "天有開台" }]);
  });

  it("counts a week as a cell once there would be more than 56 days", () => {
    const long = yearDocument(); long.totals.minutes = 2000 * 60;
    expect(totalsView(recapContext(long)).grid).toMatchObject({ cells: 12, unit: "week", caption: "一格是一週" });
  });

  it("drops the conversion and the grid below a day", () => {
    const short = yearDocument(); short.totals.minutes = 20 * 60;
    expect(totalsView(recapContext(short))).toMatchObject({ conversion: null, grid: null });
  });

  it("speaks of the month in a month", () => {
    const totals = totalsView(recapContext(monthDocument()));
    expect(totals).toMatchObject({
      label: "直播時數", lead: "這個月，汐月ミナ一共播了", headline: "60 小時", hours: "60", shareLine: "一共播了 60 小時",
      conversion: "等於不吃不睡，連續播了 2 天又 12 小時",
    });
    expect(totals.grid).toEqual({ cells: 3, unit: "day", lastFill: 0.5, caption: "一格是一整天", ariaLabel: "等於連續播了 2 天又 12 小時，一格是一整天" });
    expect(totals.boxes).toEqual([{ value: "18", label: "場直播" }, { value: "17", label: "天有開台" }]);
  });

  it("writes whole hours, the way the hours badge counts them", () => {
    const odd = yearDocument(); odd.totals.minutes = 30720 + 59;   // 512 h 59 min is still 512 h
    expect(totalsView(recapContext(odd))).toMatchObject({ headline: "512 小時", hours: "512" });
    const near = yearDocument(); near.totals.minutes = 23 * 60 + 59;
    expect(totalsView(recapContext(near))).toMatchObject({ headline: "23 小時", hours: "23", conversion: null, grid: null });
  });

  it("fills the last cell completely when the hours come out even", () => {
    const even = yearDocument(); even.totals.minutes = 528 * 60;   // exactly 22 days
    const totals = totalsView(recapContext(even));
    expect(totals.conversion).toBe("等於不吃不睡，連續播了 22 天");
    expect(totals.grid).toEqual({ cells: 22, unit: "day", lastFill: 1, caption: "一格是一整天", ariaLabel: "等於連續播了 22 天，一格是一整天" });
    const day = yearDocument(); day.totals.minutes = 24 * 60;
    const one = totalsView(recapContext(day));
    expect(one.conversion).toBe("等於不吃不睡，連續播了 1 天");
    expect(one.grid).toEqual({ cells: 1, unit: "day", lastFill: 1, caption: "一格是一整天", ariaLabel: "等於連續播了 1 天，一格是一整天" });
  });

  it("keeps day cells up to 56 of them and changes to weeks one hour later", () => {
    const edge = yearDocument(); edge.totals.minutes = 1344 * 60;   // 56 days
    expect(totalsView(recapContext(edge)).grid).toEqual({ cells: 56, unit: "day", lastFill: 1, caption: "一格是一整天", ariaLabel: "等於連續播了 56 天，一格是一整天" });
    const over = yearDocument(); over.totals.minutes = 1345 * 60;
    const grid = totalsView(recapContext(over)).grid!;
    expect(grid).toMatchObject({ cells: 9, unit: "week", caption: "一格是一週", ariaLabel: "等於連續播了 56 天又 1 小時，一格是一週" });
    expect(grid.lastFill).toBeCloseTo(1 / 168, 6);
  });

  it("fills the last week cell by the hours left over", () => {
    const long = yearDocument(); long.totals.minutes = 2000 * 60;
    const totals = totalsView(recapContext(long));
    expect(totals).toMatchObject({ headline: "2,000 小時", hours: "2,000", shareLine: "一共播了 2,000 小時", conversion: "等於不吃不睡，連續播了 83 天又 8 小時" });
    expect(totals.grid).toMatchObject({ cells: 12, unit: "week", ariaLabel: "等於連續播了 83 天又 8 小時，一格是一週" });
    expect(totals.grid!.lastFill).toBeCloseTo(152 / 168, 6);   // 11 whole weeks are 1,848 hours
  });

  it("writes the counts with thousands separators", () => {
    const busy = yearDocument(); busy.totals.sessions = 1234; busy.totals.activeDays = 1000;
    expect(totalsView(recapContext(busy)).boxes).toEqual([{ value: "1,234", label: "場直播" }, { value: "1,000", label: "天有開台" }]);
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

  it("holds both streams, each with its picture, time, length and link", () => {
    expect(bookendsView(recapContext()).items).toEqual([
      {
        title: "【新年】2026 第一場直播！", when: "1/1（四）20:58", length: "2.2 小時",
        thumbnail: "https://i.ytimg.com/vi/minaFirst01/hqdefault.jpg", platform: "youtube",
        link: { href: "https://www.youtube.com/watch?v=minaFirst01", label: "看這一場" },
      },
      {
        title: "跨年倒數", when: "12/31（四）21:00", length: "4.5 小時", thumbnail: null, platform: "twitch",
        link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
      },
    ]);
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
      totalsView(ctx);
      bookendsView(ctx);
      expect(ctx).toEqual(before);
    }
  });
});

describe("the views as one union", () => {
  // The typecheck is the assertion: each case reads a field only its own view has, with no cast, and that works only while
  // every view's `id` is its own literal. The values are there so the cases run and the test is not empty.
  function ownField(view: CoverView | TotalsView | BookendsView) {
    switch (view.id) {
      case "cover": return view.avatar;
      case "totals": return view.grid;
      case "bookends": return view.between;
    }
  }

  it("is told apart by the id, so each case reads its own view's fields", () => {
    const ctx = recapContext();
    expect(ownField(coverView(ctx))).toBe("https://yt3.ggpht.com/mina-fictional=s800");
    expect(ownField(totalsView(ctx))).toMatchObject({ cells: 22, unit: "day" });
    expect(ownField(bookendsView(ctx))).toBe("中間還有 180 場");
  });

  it("gives every view the id of its card", () => {
    const ctx = recapContext();
    expect([coverView(ctx).id, totalsView(ctx).id, bookendsView(ctx).id]).toEqual(["cover", "totals", "bookends"]);
  });
});

describe("the words on these cards", () => {
  const makers: [string, () => RecapDocument][] = [["a year", yearDocument], ["a month", monthDocument]];

  it.each(makers)("keep to the third person and to words that are fair to the VTuber in %s", (_name, make) => {
    const ctx = recapContext(make());
    const words = [coverView(ctx), totalsView(ctx), bookendsView(ctx)].flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(30);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it.each(makers)("call the VTuber by the display name, not the channel name, in %s", (_name, make) => {
    const ctx = recapContext(make());
    // The document's channel name is 「汐月ミナ Channel」; cards say 「汐月ミナ」.
    const words = [coverView(ctx), totalsView(ctx), bookendsView(ctx)].flatMap(wordsOf);
    expect(words.filter((text) => text.includes("Channel"))).toEqual([]);
    expect(coverView(ctx).name).toBe("汐月ミナ");
    expect(totalsView(ctx).lead).toContain("汐月ミナ");
  });
});
