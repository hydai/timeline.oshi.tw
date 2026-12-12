import { describe, expect, it } from "vitest";
import type { Highlight } from "@/lib/recap/types";
import { highlightText, highlightView, type HighlightView } from "@/lib/recap/views/highlight";
import { cardViews } from "@/lib/recap/views/labels";
import { monthDocument, recapContext, twitch, yearDocument, youtube } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";

// The highlight card's view (spec §7.9): a month's one milestone, with the lead that names the day, the words that go on the medal, and the stream of
// that day when it had one. Every expected string is written out by hand from the spec's table, so a test never repeats the code it checks. Dates
// and clocks are Asia/Taipei (UTC+8); every instant in the fixtures is UTC. The month is 汐月ミナ's 2026-11, whose highlight is the 500th session.

const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";
const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";

/** The stream the fixture's highlight crossed on, 11/24 20:30 in Taipei. */
const CROSSED = youtube("minaCross01", "【雜談】週二晚間閒聊", "2026-11-24T12:30:00Z", "2026-11-24T14:30:00Z");
/** A stream on the day of an anniversary, 11/20 20:00. */
const ANNIVERSARY_DAY = youtube("minaAnni0001", "【週年】謝謝一路陪伴", "2026-11-20T12:00:00Z", "2026-11-20T14:00:00Z");

/** The month of the fixtures with this highlight in its summary. */
function monthWith(highlight: Highlight | null) {
  const doc = monthDocument();
  doc.summary.highlight = highlight;
  return recapContext(doc);
}

const viewOf = (highlight: Highlight | null): HighlightView => highlightView(monthWith(highlight))!;

const SESSIONS: Highlight = { type: "crossed", kind: "sessions", value: 500, date: "2026-11-24", stream: CROSSED };
const HOURS: Highlight = { type: "crossed", kind: "hours", value: 2000, date: "2026-08-03", stream: CROSSED };
const ANNIVERSARY: Highlight = { type: "anniversary", date: "2026-11-20", years: 3, stream: null };
const DEBUT: Highlight = { type: "debut", date: "2026-11-08", years: 0, stream: null };

describe("the highlight card's view", () => {
  it("is the fixture's 500th session, with the stream that crossed it", () => {
    expect(highlightView(recapContext(monthDocument()))).toEqual({
      id: "highlight", label: "紀念章", headline: "第 500 場直播", shareLine: "11/24 是 timeline 上的第 500 場",
      lead: ["11/24 這場直播，", "是汐月ミナ在 timeline 上的"],
      medal: { above: "第", value: "500", below: "場直播" },
      avatar: AVATAR, name: "汐月ミナ",
      stream: {
        title: "【雜談】週二晚間閒聊", began: "11/24 20:30 開播",
        picture: { src: "https://i.ytimg.com/vi/minaCross01/hqdefault.jpg", kind: "thumbnail" },
        link: { href: "https://www.youtube.com/watch?v=minaCross01", label: "看這一場" },
      },
    });
  });

  // The four kinds of spec §7.9. The medal's three parts are each a line of the medal, and a kind that has no word for one leaves it null.
  it.each([
    ["crossed sessions", SESSIONS, ["11/24 這場直播，", "是汐月ミナ在 timeline 上的"], { above: "第", value: "500", below: "場直播" }, "第 500 場直播", "11/24 是 timeline 上的第 500 場"],
    ["crossed hours", HOURS, ["8/3 這場直播，", "讓汐月ミナ在 timeline 上累計到"], { above: null, value: "2,000", below: "小時" }, "2,000 小時", "8/3 在 timeline 上累計到 2,000 小時"],
    ["anniversary", ANNIVERSARY, ["11/20，汐月ミナ"], { above: "出道", value: "3", below: "週年" }, "出道 3 週年", "11/20 出道 3 週年"],
    ["debut", DEBUT, ["11/8，汐月ミナ"], { above: "出道", value: null, below: null }, "出道", "11/8 出道"],
  ] as const)("writes the %s medal and its lead", (_kind, highlight, lead, medal, headline, shareLine) => {
    const view = viewOf(highlight);
    expect(view).toMatchObject({ id: "highlight", label: "紀念章", lead, medal, headline, shareLine });
    // The share line is the sentence the summary and the badges say it with, from the one place that words a highlight.
    expect(view.shareLine).toBe(highlightText(highlight));
    // The headline is what the medal says, its words joined by spaces.
    expect(view.headline).toBe([medal.above, medal.value, medal.below].filter((part) => part !== null).join(" "));
  });

  it("writes a thousand with its separator, on the medal and in the headline", () => {
    const sessions = viewOf({ ...SESSIONS, value: 1000 });
    expect(sessions.medal).toEqual({ above: "第", value: "1,000", below: "場直播" });
    expect(sessions.headline).toBe("第 1,000 場直播");
    expect(sessions.shareLine).toBe("11/24 是 timeline 上的第 1,000 場");
    expect(viewOf({ ...HOURS, value: 5000 }).medal.value).toBe("5,000");
  });

  // A post's caption is one line under its medal, and a threshold of hours in its whole words does not fit it (MilestonesCard). The short wording drops
  // 「在 timeline 上」, which the box under the medals says; every other highlight has one wording.
  it("words a threshold of hours without 「在 timeline 上」 in the short wording, and every other highlight as it always does", () => {
    expect(highlightText(HOURS, { short: true })).toBe("8/3 累計到 2,000 小時");
    expect(highlightText(HOURS)).toBe("8/3 在 timeline 上累計到 2,000 小時");
    expect(highlightText(HOURS, { short: false })).toBe("8/3 在 timeline 上累計到 2,000 小時");
    expect(highlightText(SESSIONS, { short: true })).toBe("11/24 是 timeline 上的第 500 場");
    expect(highlightText(ANNIVERSARY, { short: true })).toBe("11/20 出道 3 週年");
    expect(highlightText(DEBUT, { short: true })).toBe("11/8 出道");
  });

  it("names the VTuber by the display name, and not by the channel name", () => {
    const doc = monthDocument();
    doc.channel.displayName = "音魂ヒビク / Otodama Hibiku";
    doc.channel.name = "音魂ヒビク Channel";
    const view = highlightView(recapContext(doc))!;
    expect(view.lead).toEqual(["11/24 這場直播，", "是音魂ヒビク / Otodama Hibiku在 timeline 上的"]);
    expect(view.name).toBe("音魂ヒビク / Otodama Hibiku");
    expect(wordsOf(view).filter((text) => text.includes("Channel"))).toEqual([]);
  });

  it("gives the card the channel's avatar, which the share panel swaps for the one it fetched", () => {
    expect(highlightView(recapContext(monthDocument()))).toMatchObject({ avatar: AVATAR, name: "汐月ミナ" });
    const bare = monthDocument();
    bare.channel.avatar = null;
    expect(highlightView(recapContext(bare))).toMatchObject({ avatar: null, name: "汐月ミナ" });
  });
});

describe("the stream of the highlight's day", () => {
  it("is shown for an anniversary only when the day had one", () => {
    expect(viewOf(ANNIVERSARY).stream).toBeNull();
    expect(viewOf({ ...ANNIVERSARY, stream: ANNIVERSARY_DAY }).stream).toEqual({
      title: "【週年】謝謝一路陪伴", began: "11/20 20:00 開播",
      picture: { src: "https://i.ytimg.com/vi/minaAnni0001/hqdefault.jpg", kind: "thumbnail" },
      link: { href: "https://www.youtube.com/watch?v=minaAnni0001", label: "看這一場" },
    });
    // The words on the medal are the same with or without it.
    expect(viewOf({ ...ANNIVERSARY, stream: ANNIVERSARY_DAY })).toMatchObject({ lead: ["11/20，汐月ミナ"], medal: { above: "出道", value: "3", below: "週年" } });
  });

  it("is shown for a debut only when the day had one", () => {
    expect(viewOf(DEBUT).stream).toBeNull();
    const debutDay = youtube("minaDebut001", "【出道】初次見面", "2026-11-08T11:00:00Z", "2026-11-08T13:00:00Z");
    expect(viewOf({ ...DEBUT, stream: debutDay }).stream).toMatchObject({ title: "【出道】初次見面", began: "11/8 19:00 開播" });
  });

  it("is always there for a threshold, which is crossed in a stream", () => {
    expect(viewOf(SESSIONS).stream).not.toBeNull();
    expect(viewOf(HOURS).stream).not.toBeNull();
  });

  it("says when it began by the Taipei time of its start, the day after the UTC one included", () => {
    const late = youtube("minaLate0001", "【深夜】晚安前的閒聊", "2026-11-24T17:30:00Z", "2026-11-24T19:00:00Z");
    expect(viewOf({ ...SESSIONS, stream: late }).stream!.began).toBe("11/25 01:30 開播");
  });

  it("puts the channel's avatar where a Twitch stream has no thumbnail, and links it to the channel", () => {
    const view = viewOf({ ...SESSIONS, stream: twitch("twitch:5001", "【雜談】Twitch 的一場", "2026-11-24T12:30:00Z", "2026-11-24T14:30:00Z") });
    expect(view.stream).toEqual({
      title: "【雜談】Twitch 的一場", began: "11/24 20:30 開播",
      picture: { src: AVATAR, kind: "avatar" },
      link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
    });
  });

  it("leaves the link out of a Twitch stream when the channel has no Twitch page, rather than leave a dead one", () => {
    const doc = monthDocument();
    doc.channel.twitchUrl = null;
    doc.summary.highlight = { ...SESSIONS, stream: twitch("twitch:5001", "【雜談】Twitch 的一場", "2026-11-24T12:30:00Z", "2026-11-24T14:30:00Z") };
    expect(highlightView(recapContext(doc))!.stream).toMatchObject({ title: "【雜談】Twitch 的一場", link: null });
  });

  it("takes the avatar for a YouTube stream that has no thumbnail, and an empty address for none", () => {
    const bare = { ...CROSSED, thumbnail: null };
    expect(viewOf({ ...SESSIONS, stream: bare }).stream!.picture).toEqual({ src: AVATAR, kind: "avatar" });
    expect(viewOf({ ...SESSIONS, stream: { ...CROSSED, thumbnail: "" } }).stream!.picture).toEqual({ src: AVATAR, kind: "avatar" });
    // The link of a YouTube stream is its page, thumbnail or not.
    expect(viewOf({ ...SESSIONS, stream: bare }).stream!.link).toEqual({ href: "https://www.youtube.com/watch?v=minaCross01", label: "看這一場" });
  });

  it("says nothing of when a stream began that has no start time to read", () => {
    const broken = { ...CROSSED, start: "not a time" };
    expect(viewOf({ ...SESSIONS, stream: broken }).stream).toMatchObject({ title: "【雜談】週二晚間閒聊", began: "" });
  });
});

describe("a deck with and without a highlight", () => {
  it("has none for a month that has none", () => {
    expect(highlightView(monthWith(null))).toBeNull();
    expect(cardViews(monthWith(null)).map((view) => view.id)).not.toContain("highlight");
  });

  it("has none for a year, whatever its summary holds, since a year's milestones are a card of their own", () => {
    expect(highlightView(recapContext(yearDocument()))).toBeNull();
    const year = yearDocument();
    year.summary.highlight = SESSIONS;
    expect(highlightView(recapContext(year))).toBeNull();
    expect(cardViews(recapContext(year)).map((view) => view.id)).not.toContain("highlight");
  });

  it("leaves the context as it was", () => {
    const ctx = recapContext(monthDocument());
    const before = structuredClone(ctx);
    highlightView(ctx);
    expect(ctx).toEqual(before);
  });
});

describe("the words of the highlight card", () => {
  it("keep to the third person and to words that are fair to the VTuber, in every kind", () => {
    const words = [SESSIONS, HOURS, ANNIVERSARY, DEBUT, { ...ANNIVERSARY, stream: ANNIVERSARY_DAY }].flatMap((highlight) => wordsOf(viewOf(highlight)));
    expect(words.length).toBeGreaterThan(40);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
    expect(words.filter((text) => /null|undefined|NaN/.test(text))).toEqual([]);
  });

  it("names no rank, no comparison and no number of viewers", () => {
    const words = [SESSIONS, HOURS, ANNIVERSARY, DEBUT].flatMap((highlight) => wordsOf(viewOf(highlight)));
    expect(words.filter((text) => /第一名|排名|最多人|觀看|人氣|比別人/.test(text))).toEqual([]);
  });
});
