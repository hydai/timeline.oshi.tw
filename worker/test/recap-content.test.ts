import { describe, expect, it } from "vitest";
import { isKaraokeSession, seriesOf, twitchCategoriesOf } from "../src/recap/content";
import { buildSessions } from "../src/recap/sessions";
import { addDays } from "../src/time";
import { rec, tpe } from "./recap-helpers";

const CHANNEL = "汐月ミナ / Mina Shiotsuki";

/** One 60-minute YouTube record a day from 2026-01-01, so every title is a session of its own. */
const daily = (titles: string[]) => buildSessions(titles.map((title, i) => rec(`v${i}`, `${addDays("2026-01-01", i)} 21:00`, 60, { title })));

describe("isKaraokeSession", () => {
  it("a session is karaoke when any of its records says so", () => {
    const [s] = buildSessions([rec("a", "2026-03-02 20:00", 120), rec("twitch:1", "2026-03-02 21:00", 120, { platform: "twitch", title: "歌回" })]);
    expect(isKaraokeSession(s!)).toBe(true);
  });
  it("is karaoke whichever record says so, the lead or not", () => {
    const [viaLead] = buildSessions([rec("a", "2026-03-02 20:00", 120, { title: "【歌枠】" }), rec("twitch:1", "2026-03-02 21:00", 120, { platform: "twitch", title: "雜談" })]);
    expect(viaLead!.lead.id).toBe("a");
    expect(isKaraokeSession(viaLead!)).toBe(true);
    const [viaLater] = buildSessions([rec("a", "2026-03-02 20:00", 120), rec("b", "2026-03-02 21:00", 60, { title: "Singing time" })]);
    expect(viaLater!.lead.id).toBe("a");
    expect(isKaraokeSession(viaLater!)).toBe(true);
  });
  it("is not karaoke when none of its records says so, with Unicode word boundaries", () => {
    const [s] = buildSessions([rec("a", "2026-03-02 20:00", 120, { title: "guessing game" }), rec("twitch:1", "2026-03-02 21:00", 120, { platform: "twitch", title: "sing歌" })]);
    expect(isKaraokeSession(s!)).toBe(false);
  });
});

describe("seriesOf", () => {
  it("series: once per session, 10 sessions minimum, top 3, the most common spelling (Review Focus 3)", () => {
    const titles = [
      ...Array(10).fill("【深夜雜談】【深夜雜談】今晚"),
      ...Array(6).fill("[minecraft] 生存"), ...Array(5).fill("[Minecraft] 生存"),
      ...Array(9).fill("【早安台】"),
      ...Array(12).fill("【#歌回 #雑談】"), ...Array(12).fill("【歌回】"), ...Array(12).fill("【ＡＳＭＲ】"),
      ...Array(12).fill("【汐月ミナ】"), ...Array(12).fill("【Mina的晚安台】"),
      ...Array(13).fill("【 ✨伴睡歌回✨ 】"),
      ...Array(10).fill("【加班台】"),
    ];
    expect(seriesOf(daily(titles), "汐月ミナ / Mina Shiotsuki", [])).toEqual([
      { tag: "伴睡歌回", sessions: 13 }, { tag: "minecraft", sessions: 11 }, { tag: "深夜雜談", sessions: 10 },
    ]);
    expect(seriesOf(daily(titles), "汐月ミナ / Mina Shiotsuki", ["伴睡歌回"])[0]).toEqual({ tag: "minecraft", sessions: 11 });
  });

  it("counts sessions, not records: a session's records that all carry the tag are one", () => {
    // Every evening is one session: a YouTube and a Twitch record that overlap, both titled 加班台.
    const evenings = (count: number) => buildSessions(Array.from({ length: count }, (_, i) => {
      const day = addDays("2026-01-01", i);
      return [
        rec(`v${i}`, `${day} 21:00`, 120, { title: "【加班台】" }),
        rec(`twitch:${i}`, `${day} 21:30`, 90, { platform: "twitch", title: "【加班台】" }),
      ];
    }).flat());
    expect(seriesOf(evenings(10), CHANNEL, [])).toEqual([{ tag: "加班台", sessions: 10 }]);
    expect(seriesOf(evenings(9), CHANNEL, [])).toEqual([]); // 18 records, but 9 sessions
  });

  it("counts a tag in every session that has it, whichever of the session's records it is on", () => {
    // 加班台 is on the Twitch record in four sessions, on the YouTube record in six: ten sessions.
    const sessions = buildSessions(Array.from({ length: 10 }, (_, i) => {
      const day = addDays("2026-01-01", i);
      const onTwitch = i < 4;
      return [
        rec(`v${i}`, `${day} 21:00`, 120, { title: onTwitch ? "雜談" : "【加班台】" }),
        rec(`twitch:${i}`, `${day} 21:30`, 90, { platform: "twitch", title: onTwitch ? "【加班台】" : "雜談" }),
      ];
    }).flat());
    expect(seriesOf(sessions, CHANNEL, [])).toEqual([{ tag: "加班台", sessions: 10 }]);
  });

  it("skips hashtag lists, generic words, self-introductions and the channel's own name", () => {
    const skipped = [
      "【#歌回 #雑談】", "【歌回】", "【ＡＳＭＲ】", "【GAMES】", "【新人Vtuber】", "【台V】",
      "【汐月ミナ】", "【ミナ】", "【汐月】", "【Mina Shiotsuki】", "【Mina的晚安台】", "【shiotsuki fans】", "【✨】",
    ];
    for (const title of skipped) expect(seriesOf(daily(Array(10).fill(title)), CHANNEL, []), title).toEqual([]);
    // The same ten sessions do make a series when the tag is an ordinary one.
    expect(seriesOf(daily(Array(10).fill("【加班台】")), CHANNEL, [])).toEqual([{ tag: "加班台", sessions: 10 }]);
  });

  it("skips the excluded tags, however they are spelled", () => {
    const titles = [...Array(10).fill("【Minecraft】"), ...Array(10).fill("【加班台】")];
    expect(seriesOf(daily(titles), CHANNEL, ["MINECRAFT"])).toEqual([{ tag: "加班台", sessions: 10 }]);
    expect(seriesOf(daily(titles), CHANNEL, [" ✨ＭＩＮＥＣＲＡＦＴ✨ "])).toEqual([{ tag: "加班台", sessions: 10 }]);
    expect(seriesOf(daily(titles), CHANNEL, ["【加班台】"])).toEqual([{ tag: "Minecraft", sessions: 10 }]);
    expect(seriesOf(daily(titles), CHANNEL, ["Minecraft", "加班台"])).toEqual([]);
    expect(seriesOf(daily(titles), CHANNEL, ["✨", ""])).toHaveLength(2); // nothing left of them to exclude
  });

  it("breaks a tie by which tag appeared first: session by session, then record by record, then tag by tag", () => {
    // Beta is named first in the very first title; Alpha comes first in the alphabet.
    expect(seriesOf(daily(Array(10).fill("【Beta】【Alpha】")), CHANNEL, [])).toEqual([
      { tag: "Beta", sessions: 10 }, { tag: "Alpha", sessions: 10 },
    ]);
    // Within a session, the earlier record's tag is first.
    const sessions = buildSessions(Array.from({ length: 10 }, (_, i) => {
      const day = addDays("2026-01-01", i);
      return [
        rec(`v${i}`, `${day} 21:00`, 120, { title: "【Zed】" }),
        rec(`twitch:${i}`, `${day} 21:30`, 60, { platform: "twitch", title: "【Ant】" }),
      ];
    }).flat());
    expect(seriesOf(sessions, CHANNEL, [])).toEqual([{ tag: "Zed", sessions: 10 }, { tag: "Ant", sessions: 10 }]);
    // Across sessions: Zed shows up in the first session, Ant in the second, and both end on 10.
    const titles = ["【Zed】", ...Array(9).fill("【Zed】【Ant】"), "【Ant】"];
    expect(seriesOf(daily(titles), CHANNEL, [])).toEqual([{ tag: "Zed", sessions: 10 }, { tag: "Ant", sessions: 10 }]);
  });

  it("ranks by sessions before it looks at who came first", () => {
    const titles = [...Array(10).fill("【First】"), ...Array(12).fill("【Second】")];
    expect(seriesOf(daily(titles), CHANNEL, [])).toEqual([{ tag: "Second", sessions: 12 }, { tag: "First", sessions: 10 }]);
  });

  it("shows the spelling that was counted most, and the first one seen on a tie", () => {
    // Three sessions say Minecraft and eight say minecraft: the common one wins although it came later.
    expect(seriesOf(daily([...Array(3).fill("【Minecraft】"), ...Array(8).fill("【minecraft】")]), CHANNEL, []))
      .toEqual([{ tag: "minecraft", sessions: 11 }]);
    expect(seriesOf(daily([...Array(5).fill("【MineCraft】"), ...Array(5).fill("【minecraft】")]), CHANNEL, []))
      .toEqual([{ tag: "MineCraft", sessions: 10 }]);
  });

  it("counts one spelling per session, the first one the session has", () => {
    // Four sessions say foo. Eight say Foo on the YouTube record and foo on the Twitch record,
    // so only Foo is counted for them: Foo 8 against foo 4. Counting every record's spelling
    // would make it foo 12 against Foo 8.
    const alone = Array.from({ length: 4 }, (_, i) => [rec(`v${i}`, `${addDays("2026-01-01", i)} 21:00`, 60, { title: "【foo】" })]);
    const both = Array.from({ length: 8 }, (_, i) => {
      const day = addDays("2026-02-01", i);
      return [
        rec(`w${i}`, `${day} 21:00`, 120, { title: "【Foo】" }),
        rec(`twitch:${i}`, `${day} 21:30`, 60, { platform: "twitch", title: "【foo】" }),
      ];
    });
    expect(seriesOf(buildSessions([...alone, ...both].flat()), CHANNEL, [])).toEqual([{ tag: "Foo", sessions: 12 }]);
  });

  it("shows the normalized spelling, not the raw one", () => {
    expect(seriesOf(daily(Array(10).fill("【 ✨Ｍｉｎｅｃｒａｆｔ！✨ 】")), CHANNEL, [])).toEqual([{ tag: "Minecraft", sessions: 10 }]);
  });

  it("has no series without sessions or without a tag in 10 of them", () => {
    expect(seriesOf([], CHANNEL, [])).toEqual([]);
    expect(seriesOf(daily(Array(30).fill("沒有括號")), CHANNEL, [])).toEqual([]);
    expect(seriesOf(daily(Array(9).fill("【加班台】")), CHANNEL, [])).toEqual([]);
  });
});

describe("twitchCategoriesOf", () => {
  it("Twitch categories split each stream at its observations", () => {
    const sessions = buildSessions([
      rec("twitch:1", "2026-10-02 20:00", 180, { platform: "twitch", category: "Just Chatting" }),
      rec("twitch:2", "2026-10-03 20:00", 50, { platform: "twitch", category: "Art" }),
      rec("twitch:3", "2026-10-04 20:00", 30, { platform: "twitch", category: "" }),
      rec("twitch:4", "2026-10-05 20:00", 20, { platform: "twitch", category: "Chess" }),
      rec("yt", "2026-10-06 20:00", 60),
    ]);
    const changes = new Map([["twitch:1", [{ atMs: tpe("2026-10-02 20:05"), category: "Just Chatting" }, { atMs: tpe("2026-10-02 21:00"), category: "Minecraft" }]]]);
    expect(twitchCategoriesOf(sessions, changes)).toEqual({
      twitchCategories: [{ name: "Minecraft", sessions: 1, minutes: 120 }, { name: "Just Chatting", sessions: 1, minutes: 60 }, { name: "Art", sessions: 1, minutes: 50 }],
      twitchOtherMinutes: 50,
    });
  });

  const stream = (changes: [string, string][], start = "2026-10-02 20:00", minutes = 180) => {
    const sessions = buildSessions([rec("twitch:1", start, minutes, { platform: "twitch", category: "Initial" })]);
    return twitchCategoriesOf(sessions, new Map([["twitch:1", changes.map(([at, category]) => ({ atMs: tpe(at), category }))]]));
  };

  it("runs each observed category until the next, and the last one to the end of the stream", () => {
    // Art from the start (20:30 is the first observation) to 21:00, Chess to 22:30, Art again to 23:00.
    expect(stream([["2026-10-02 20:30", "Art"], ["2026-10-02 21:00", "Chess"], ["2026-10-02 22:30", "Art"]])).toEqual({
      twitchCategories: [{ name: "Art", sessions: 1, minutes: 90 }, { name: "Chess", sessions: 1, minutes: 90 }],
      twitchOtherMinutes: 0,
    });
  });

  it("gives the time before the first observation to the first observed category, not to the initial one", () => {
    expect(stream([["2026-10-02 22:00", "Art"]])).toEqual({ twitchCategories: [{ name: "Art", sessions: 1, minutes: 180 }], twitchOtherMinutes: 0 });
  });

  it("keeps only the time inside the stream", () => {
    // An observation from before the stream and one from after it: Old holds 20:00-20:30, Art 20:30-22:00,
    // and Late, which starts after the stream has ended, has no time at all.
    expect(stream([["2026-10-02 19:00", "Old"], ["2026-10-02 20:30", "Art"], ["2026-10-02 23:00", "Late"]], "2026-10-02 20:00", 120)).toEqual({
      twitchCategories: [{ name: "Art", sessions: 1, minutes: 90 }, { name: "Old", sessions: 1, minutes: 30 }],
      twitchOtherMinutes: 0,
    });
    // Observations that were all made before the stream started: the latest of them held the whole stream.
    expect(stream([["2026-10-02 18:00", "A"], ["2026-10-02 19:00", "B"]], "2026-10-02 20:00", 120)).toEqual({
      twitchCategories: [{ name: "B", sessions: 1, minutes: 120 }], twitchOtherMinutes: 0,
    });
  });

  it("sorts observations that arrive out of order", () => {
    expect(stream([["2026-10-02 21:00", "Minecraft"], ["2026-10-02 20:05", "Just Chatting"]])).toEqual({
      twitchCategories: [{ name: "Minecraft", sessions: 1, minutes: 120 }, { name: "Just Chatting", sessions: 1, minutes: 60 }],
      twitchOtherMinutes: 0,
    });
  });

  it("gives a category that was replaced the same instant no time, and no part in the order", () => {
    expect(stream([["2026-10-02 20:00", "Art"], ["2026-10-02 20:00", "Chess"]])).toEqual({
      twitchCategories: [{ name: "Chess", sessions: 1, minutes: 180 }], twitchOtherMinutes: 0,
    });
  });

  it("puts the empty name, observed or initial, into twitchOtherMinutes only", () => {
    expect(stream([["2026-10-02 20:00", ""], ["2026-10-02 21:00", "Art"]])).toEqual({
      twitchCategories: [{ name: "Art", sessions: 1, minutes: 120 }], twitchOtherMinutes: 60,
    });
    // A stream with no observations and no category at all (null, as a stream that was never polled has).
    const sessions = buildSessions([rec("twitch:1", "2026-10-02 20:00", 45, { platform: "twitch" })]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({ twitchCategories: [], twitchOtherMinutes: 45 });
    expect(twitchCategoriesOf(sessions, new Map([["twitch:1", []]]))).toEqual({ twitchCategories: [], twitchOtherMinutes: 45 });
  });

  it("uses the initial category when there are no observations, and ignores it when there are", () => {
    const sessions = buildSessions([rec("twitch:1", "2026-10-02 20:00", 60, { platform: "twitch", category: "Art" })]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({ twitchCategories: [{ name: "Art", sessions: 1, minutes: 60 }], twitchOtherMinutes: 0 });
    expect(twitchCategoriesOf(sessions, new Map([["twitch:1", [{ atMs: tpe("2026-10-02 20:00"), category: "Chess" }]]])))
      .toEqual({ twitchCategories: [{ name: "Chess", sessions: 1, minutes: 60 }], twitchOtherMinutes: 0 });
  });

  it("counts a category once per session, however many of the session's records have it", () => {
    const sessions = buildSessions([
      // One session: a YouTube record around two separate Twitch records, both in Art.
      rec("yt", "2026-10-02 20:00", 180),
      rec("twitch:1", "2026-10-02 20:00", 60, { platform: "twitch", category: "Art" }),
      rec("twitch:2", "2026-10-02 22:00", 60, { platform: "twitch", category: "Art" }),
      // And another session on another day.
      rec("twitch:3", "2026-10-03 20:00", 30, { platform: "twitch", category: "Art" }),
    ]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({ twitchCategories: [{ name: "Art", sessions: 2, minutes: 150 }], twitchOtherMinutes: 0 });
  });

  it("counts a session once in each category it has time in", () => {
    const sessions = buildSessions([rec("twitch:1", "2026-10-02 20:00", 120, { platform: "twitch" })]);
    const changes = new Map([["twitch:1", [{ atMs: tpe("2026-10-02 20:00"), category: "Art" }, { atMs: tpe("2026-10-02 21:00"), category: "Chess" }]]]);
    expect(twitchCategoriesOf(sessions, changes).twitchCategories).toEqual([{ name: "Art", sessions: 1, minutes: 60 }, { name: "Chess", sessions: 1, minutes: 60 }]);
  });

  it("counts only the Twitch record's own time, not the session's", () => {
    // The session runs 20:00-23:00; Twitch was live for the last two hours of it.
    const sessions = buildSessions([rec("yt", "2026-10-02 20:00", 120), rec("twitch:1", "2026-10-02 21:00", 120, { platform: "twitch", category: "Just Chatting" })]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({ twitchCategories: [{ name: "Just Chatting", sessions: 1, minutes: 120 }], twitchOtherMinutes: 0 });
  });

  it("does not read observations of a YouTube record", () => {
    const sessions = buildSessions([rec("yt", "2026-10-02 20:00", 120, { category: "Art" })]);
    const changes = new Map([["yt", [{ atMs: tpe("2026-10-02 20:00"), category: "Chess" }]]]);
    expect(twitchCategoriesOf(sessions, changes)).toEqual({ twitchCategories: [], twitchOtherMinutes: 0 });
  });

  it("breaks a tie by which category appeared first, not by name", () => {
    const sessions = buildSessions([
      rec("twitch:1", "2026-10-02 20:00", 60, { platform: "twitch", category: "Chess" }),
      rec("twitch:2", "2026-10-03 20:00", 60, { platform: "twitch", category: "Art" }),
    ]);
    expect(twitchCategoriesOf(sessions, new Map()).twitchCategories.map((category) => category.name)).toEqual(["Chess", "Art"]);
  });

  it("ranks by exact milliseconds: categories that print the same minutes keep their true order", () => {
    // Art ran 10 min 24 s and came first; Chess ran 10 min 27 s. Both print as 10 minutes, Chess is longer.
    const sessions = buildSessions([
      rec("twitch:1", "2026-10-02 20:00", "2026-10-02 20:10:24", { platform: "twitch", category: "Art" }),
      rec("twitch:2", "2026-10-03 20:00", "2026-10-03 20:10:27", { platform: "twitch", category: "Chess" }),
    ]);
    expect(twitchCategoriesOf(sessions, new Map()).twitchCategories).toEqual([
      { name: "Chess", sessions: 1, minutes: 10 }, { name: "Art", sessions: 1, minutes: 10 },
    ]);
  });

  it("keeps the top 3 named categories and puts the rest, with the unnamed, in twitchOtherMinutes", () => {
    const names = ["A", "B", "C", "D", "E"];
    const sessions = buildSessions(names.map((name, i) => rec(`twitch:${i}`, `${addDays("2026-10-02", i)} 20:00`, 100 - i * 10, { platform: "twitch", category: name })));
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({
      twitchCategories: [{ name: "A", sessions: 1, minutes: 100 }, { name: "B", sessions: 1, minutes: 90 }, { name: "C", sessions: 1, minutes: 80 }],
      twitchOtherMinutes: 70 + 60,
    });
  });

  /** A Twitch stream that lasts exactly `ms` milliseconds, all of it in one category. */
  const twitchMs = (id: string, day: string, ms: number, category: string) => {
    const record = rec(id, `${day} 20:00`, 0, { platform: "twitch", category });
    return { ...record, endMs: record.startMs + ms };
  };

  it("does not list a category seen for only a few seconds, such as a switch just before the stream ends", () => {
    // Two hours of Just Chatting, with Art observed 20 seconds before the end: Art would print as 0 minutes.
    expect(stream([["2026-10-02 20:00", "Just Chatting"], ["2026-10-02 21:59:40", "Art"]], "2026-10-02 20:00", 120)).toEqual({
      twitchCategories: [{ name: "Just Chatting", sessions: 1, minutes: 120 }], twitchOtherMinutes: 0,
    });
  });

  it("lists a category from 30,000 ms, which prints as 1 minute, and not from 29,999 ms, which prints as 0", () => {
    const sessions = buildSessions([twitchMs("twitch:1", "2026-10-02", 30_000, "Half"), twitchMs("twitch:2", "2026-10-03", 29_999, "Almost")]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({
      twitchCategories: [{ name: "Half", sessions: 1, minutes: 1 }], twitchOtherMinutes: 0,
    });
  });

  it("adds the categories it does not list to twitchOtherMinutes before it rounds", () => {
    // Three categories of 20 seconds each print as 0 minutes and are not listed, but together they are 1 minute.
    const observed: [string, string][] = [
      ["2026-10-02 20:00", "Just Chatting"], ["2026-10-02 21:59:00", "A"], ["2026-10-02 21:59:20", "B"], ["2026-10-02 21:59:40", "C"],
    ];
    expect(stream(observed, "2026-10-02 20:00", 120)).toEqual({
      twitchCategories: [{ name: "Just Chatting", sessions: 1, minutes: 119 }], twitchOtherMinutes: 1,
    });
  });

  it("judges a category by its total time, not by each stretch of it", () => {
    // Two stretches of Art, 20 seconds each, are 40 seconds, which prints as 1 minute: Art is listed. Chess's 20 seconds are not.
    const sessions = buildSessions([
      twitchMs("twitch:1", "2026-10-02", 20_000, "Art"), twitchMs("twitch:2", "2026-10-03", 20_000, "Art"), twitchMs("twitch:3", "2026-10-04", 20_000, "Chess"),
    ]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({
      twitchCategories: [{ name: "Art", sessions: 2, minutes: 1 }], twitchOtherMinutes: 0,
    });
  });

  it("adds up milliseconds before it rounds", () => {
    // Two Art streams of 20.5 minutes make 41 minutes, not 21 + 21. Four more streams of 10.5 minutes
    // follow: Chess, Go, Poker and one with no category. The first two of them fill the top 3 with 11
    // minutes each; Poker and the unnamed one are 21 minutes together, not 11 + 11.
    const sessions = buildSessions([
      rec("twitch:1", "2026-10-02 20:00", "2026-10-02 20:20:30", { platform: "twitch", category: "Art" }),
      rec("twitch:2", "2026-10-03 20:00", "2026-10-03 20:20:30", { platform: "twitch", category: "Art" }),
      rec("twitch:3", "2026-10-04 20:00", "2026-10-04 20:10:30", { platform: "twitch", category: "Chess" }),
      rec("twitch:4", "2026-10-05 20:00", "2026-10-05 20:10:30", { platform: "twitch", category: "Go" }),
      rec("twitch:5", "2026-10-06 20:00", "2026-10-06 20:10:30", { platform: "twitch", category: "Poker" }),
      rec("twitch:6", "2026-10-07 20:00", "2026-10-07 20:10:30", { platform: "twitch", category: "" }),
    ]);
    expect(twitchCategoriesOf(sessions, new Map())).toEqual({
      twitchCategories: [{ name: "Art", sessions: 2, minutes: 41 }, { name: "Chess", sessions: 1, minutes: 11 }, { name: "Go", sessions: 1, minutes: 11 }],
      twitchOtherMinutes: 21,
    });
  });

  it("has nothing to show without a Twitch record", () => {
    expect(twitchCategoriesOf([], new Map())).toEqual({ twitchCategories: [], twitchOtherMinutes: 0 });
    expect(twitchCategoriesOf(buildSessions([rec("yt", "2026-10-02 20:00", 60)]), new Map())).toEqual({ twitchCategories: [], twitchOtherMinutes: 0 });
  });
});
