import { describe, expect, it } from "vitest";
import seed from "../seed/recap-overrides.json";
import { RECAP_RULES, RECAP_SCHEDULE, rulesSnapshot } from "../src/recap/config";
import { EMPTY_OVERRIDES, parseRecapOverrides } from "../src/recap/overrides";
import {
  RecapInputError, countedPeriod, daysInclusive, isFreezeDue, listStartedPeriods, parsePeriodId, periodEndMs, periodStartMs,
} from "../src/recap/period";
import {
  channelNameParts, classifyRecord, extractTags, isGenericTag, isHashtagList, isKaraokeTitle, isMilestoneTitle,
  isPremiereTitle, normalizeTag,
} from "../src/recap/rules";
import { addDays, taipeiDate, taipeiHour, taipeiMidnightMs, taipeiWeekday } from "../src/time";
import { CH, CH2, CH3, HOUR, LATER, NOW, channelInput, rec, tpe } from "./recap-helpers";

describe("classifyRecord", () => {
  it("checks anomaly → premiere → short → live in that order", () => {
    expect(classifyRecord(rec("a", "2026-03-02 21:00", 0))).toBe("anomaly");
    expect(classifyRecord(rec("b", "2026-03-02 00:00", 1441))).toBe("anomaly");
    expect(classifyRecord(rec("c", "2026-03-02 00:00", 1440))).toBe("live");
    expect(classifyRecord(rec("d", "2026-03-02 21:00", 30, { title: "【MV】新曲" }))).toBe("premiere");
    expect(classifyRecord(rec("e", "2026-03-02 21:00", 31, { title: "cover" }))).toBe("live");
    expect(classifyRecord(rec("f", "2026-03-02 21:00", 20, { title: "cover", platform: "twitch" }))).toBe("live");
    expect(classifyRecord(rec("g", "2026-03-02 21:00", 10))).toBe("short");
    expect(classifyRecord(rec("h", "2026-03-02 21:00", 10, { platform: "twitch" }))).toBe("short");
    expect(classifyRecord(rec("i", "2026-03-02 21:00", 5), "live")).toBe("live");
    expect(classifyRecord(rec("j", "2026-03-02 21:00", 120), "premiere")).toBe("premiere");
  });
  it("lets a forced kind win over the anomaly rule too", () => {
    expect(classifyRecord(rec("k", "2026-03-02 21:00", 0), "live")).toBe("live");
    expect(classifyRecord(rec("l", "2026-03-02 00:00", 1441), "premiere")).toBe("premiere");
  });
  it("measures a record in minutes, to the millisecond", () => {
    const start = tpe("2026-03-02 21:00");
    const at = (ms: number) => ({ ...rec("m", "2026-03-02 21:00", 0), startMs: start, endMs: start + ms });
    expect(classifyRecord(at(-1))).toBe("anomaly");
    expect(classifyRecord(at(1))).toBe("short");
    expect(classifyRecord(at(10 * 60_000 + 1))).toBe("live");
    expect(classifyRecord({ ...at(30 * 60_000), title: "MV" })).toBe("premiere");
    expect(classifyRecord({ ...at(30 * 60_000 + 1), title: "MV" })).toBe("live");
    expect(classifyRecord(at(1440 * 60_000 + 1))).toBe("anomaly");
  });
});

describe("title words use Python's Unicode \\b", () => {
  it("premiere", () => {
    expect(isPremiereTitle("MV練習")).toBe(false);
    expect(isPremiereTitle("MV 練習")).toBe(true);
    expect(isPremiereTitle("【歌ってみた】")).toBe(true);
    expect(isPremiereTitle("discover")).toBe(true); // the reference: "cover" has no \b
  });
  it("premiere: mv and pv need a boundary after them, in any script", () => {
    for (const title of ["mv", "MV!", "【PV】", "新曲 pv", "MV，公開"]) expect(isPremiereTitle(title), title).toBe(true);
    for (const title of ["MV2", "mv_final", "PV２", "pvp", "新曲MV公開"]) expect(isPremiereTitle(title), title).toBe(false);
  });
  it("premiere: every word matches, in any case", () => {
    const words = ["cover", "MV", "Music Video", "首播", "翻唱", "歌ってみた", "Original", "原創", "オリジナル",
      "SHORTS", "精華", "PV", "Teaser", "預告"];
    for (const word of words) expect(isPremiereTitle(`【${word}】`), word).toBe(true);
    expect(isPremiereTitle("雜談")).toBe(false);
  });
  it("karaoke", () => {
    expect(isKaraokeTitle("Singing stream")).toBe(true);
    expect(isKaraokeTitle("guessing game")).toBe(false);
    expect(isKaraokeTitle("sing歌")).toBe(false);
    expect(isKaraokeTitle("【歌枠】")).toBe(true);
  });
  it("karaoke: sing and singing need a boundary on both sides", () => {
    for (const title of ["sing", "SING!", "Let's sing", "【singing】", "sing，singing"]) expect(isKaraokeTitle(title), title).toBe(true);
    for (const title of ["sings", "ssing", "1sing", "歌sing", "sing_2", "singingly"]) expect(isKaraokeTitle(title), title).toBe(false);
  });
  it("karaoke: every word matches, in any case", () => {
    const words = ["歌回", "歌枠", "歌雜", "唱歌", "歌唱", "KARAOKE", "カラオケ", "點歌", "弾き語り", "彈唱", "清唱", "Sing",
      "Singing"];
    for (const word of words) expect(isKaraokeTitle(`【${word}】`), word).toBe(true);
    expect(isKaraokeTitle("雜談")).toBe(false);
  });
  it("anniversary", () => expect(isMilestoneTitle("出道三週年記念")).toBe(true));
  it("anniversary: every word matches, in any case", () => {
    const words = ["週年", "周年", "紀念", "記念", "Anniversary", "出道", "初配信", "DEBUT"];
    for (const word of words) expect(isMilestoneTitle(`【${word}】`), word).toBe(true);
    expect(isMilestoneTitle("雜談")).toBe(false);
  });
});

describe("tags", () => {
  it("extracts, filters and normalizes", () => {
    expect(extractTags("【深夜雜談】[Minecraft]【#歌回 #雑談】")).toEqual(["深夜雜談", "Minecraft", "#歌回 #雑談"]);
    expect(isHashtagList("#歌回 #雑談")).toBe(true);
    expect(isHashtagList("#深夜雜談")).toBe(false);
    expect(normalizeTag(" ✨深夜雜談✨ ")).toBe("深夜雜談");
    expect(normalizeTag("#深夜雜談")).toBe("深夜雜談");
    expect(normalizeTag("ＡＳＭＲ")).toBe("ASMR");
    expect(isGenericTag("ASMR")).toBe(true);
    expect(isGenericTag("新人Vtuber")).toBe(true);
    expect(isGenericTag("台V")).toBe(true);
    expect(isGenericTag("深夜雜談")).toBe(false);
    expect(channelNameParts("汐月ミナ / Mina Shiotsuki")).toEqual({ whole: "汐月ミナ / mina shiotsuki", parts: ["汐月ミナ", "mina", "shiotsuki"] });
  });
  it("extracts bracketed text of 1 to 24 code points, in order", () => {
    expect(extractTags("沒有括號")).toEqual([]);
    expect(extractTags("【】[]")).toEqual([]);
    expect(extractTags("【早安】[Minecraft】")).toEqual(["早安", "Minecraft"]);
    expect(extractTags(`【${"長".repeat(24)}】`)).toEqual(["長".repeat(24)]);
    expect(extractTags(`【${"長".repeat(25)}】`)).toEqual([]);
    expect(extractTags(`【${"𠮷".repeat(24)}】`)).toEqual(["𠮷".repeat(24)]); // 24 code points, 48 UTF-16 units
  });
  it("tells a hashtag list from a hashtag", () => {
    expect(isHashtagList("##歌回")).toBe(false);
    expect(isHashtagList("  #歌回 #雑談 ")).toBe(true);
    expect(isHashtagList("歌回#雑談")).toBe(true);
    expect(isHashtagList("歌回")).toBe(false);
  });
  it("normalizes only the ends, and keeps underscores", () => {
    expect(normalizeTag("【Ｍｉｎｅｃｒａｆｔ！】")).toBe("Minecraft");
    expect(normalizeTag("#_早安_#")).toBe("_早安_");
    expect(normalizeTag("加班 台")).toBe("加班 台");
    expect(normalizeTag("★ ✨ ♪")).toBe("");
    expect(normalizeTag("")).toBe("");
  });
  it("knows every generic tag, in any case", () => {
    const generic = ["歌回", "歌枠", "歌雜", "雜談", "雑談", "閒聊", "聊天", "突發", "遊戲", "ゲーム", "game", "games", "gaming",
      "asmr", "karaoke", "live", "直播", "配信", "生放送", "初見歡迎", "初見歓迎", "會員限定", "會限", "メン限", "新人", "首播",
      "精華", "shorts", "short", "cover", "mv", "預告", "告知", "公告", "重要告知"];
    for (const tag of generic) {
      expect(isGenericTag(tag), tag).toBe(true);
      expect(isGenericTag(tag.toUpperCase()), tag.toUpperCase()).toBe(true);
    }
    expect(isGenericTag("Minecraft")).toBe(false);
  });
  it("treats a self-introduction as generic only when it is nothing else", () => {
    for (const tag of ["v", "VTuber", "vtuber", "個人勢Vtuber", "個人V", "學生 v", "台灣Vtuber", "新人 V"]) {
      expect(isGenericTag(tag), tag).toBe(true);
    }
    for (const tag of ["vtubers", "新人Vtuber配信", "Vtuber 大賞", "台灣", "vt", "加班V"]) expect(isGenericTag(tag), tag).toBe(false);
  });
  it("splits a channel name on every separator and keeps segments of 2 code points or more", () => {
    expect(channelNameParts("A/B|CD｜EF⁄GH・IJ.KL-MN_OP·QR ST")).toEqual({
      whole: "a/b|cd｜ef⁄gh・ij.kl-mn_op·qr st", parts: ["cd", "ef", "gh", "ij", "kl", "mn", "op", "qr", "st"],
    });
    expect(channelNameParts("𠮷 ab").parts).toEqual(["ab"]);
    expect(channelNameParts("A").parts).toEqual([]);
  });
});

describe("periods", () => {
  it("parses ids", () => {
    expect(parsePeriodId("2026")).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-12-31" });
    expect(parsePeriodId("2026-10")).toEqual({ id: "2026-10", kind: "month", from: "2026-10-01", to: "2026-10-31" });
    expect(parsePeriodId("2028-02").to).toBe("2028-02-29");
    for (const bad of ["2026-13", "26", "2026-1", "../x", "2026-10/x", ""]) {
      expect(() => parsePeriodId(bad)).toThrow(RecapInputError);
    }
  });
  it("ends every month on its own last day", () => {
    const lastDays = ["31", "28", "31", "30", "31", "30", "31", "31", "30", "31", "30", "31"];
    lastDays.forEach((day, i) => {
      const id = `2027-${String(i + 1).padStart(2, "0")}`;
      expect(parsePeriodId(id).to, id).toBe(`${id}-${day}`);
    });
    expect(parsePeriodId("2000-02").to).toBe("2000-02-29");
    expect(parsePeriodId("2100-02").to).toBe("2100-02-28");
  });
  it("rejects ids that would build a bad key, and says what it is", () => {
    for (const bad of ["2026-00", "2026-123", "2026-1-1", " 2026", "2026 ", "2026\n", "2026-10\n", "20266", "٢٠٢٦", "2026/10", "2026-1x", "-2026"]) {
      expect(() => parsePeriodId(bad), JSON.stringify(bad)).toThrow(RecapInputError);
    }
    expect(new RecapInputError("bad")).toBeInstanceOf(Error);
    expect(new RecapInputError("bad").name).toBe("RecapInputError");
  });
  it("knows its bounds and when to freeze", () => {
    const y = parsePeriodId("2026");
    expect(periodStartMs(y)).toBe(Date.parse("2025-12-31T16:00:00Z"));
    expect(periodEndMs(y)).toBe(Date.parse("2026-12-31T16:00:00Z"));
    expect(isFreezeDue(y, Date.parse("2027-01-03T15:59:59Z"), 72)).toBe(false);
    expect(isFreezeDue(y, Date.parse("2027-01-03T16:00:00Z"), 72)).toBe(true);
    expect(daysInclusive("2026-10-01", "2026-11-25")).toBe(56);
  });
  it("bounds a month the same way", () => {
    const m = parsePeriodId("2026-10");
    expect(periodStartMs(m)).toBe(Date.parse("2026-09-30T16:00:00Z"));
    expect(periodEndMs(m)).toBe(Date.parse("2026-10-31T16:00:00Z"));
    expect(periodEndMs(parsePeriodId("2026-12"))).toBe(periodEndMs(parsePeriodId("2026")));
    expect(isFreezeDue(m, periodEndMs(m) + 72 * HOUR - 1, 72)).toBe(false);
    expect(isFreezeDue(m, periodEndMs(m) + 72 * HOUR, 72)).toBe(true);
    expect(isFreezeDue(m, periodEndMs(m), 0)).toBe(true);
  });
  it("counts days inclusively", () => {
    expect(daysInclusive("2026-03-02", "2026-03-02")).toBe(1);
    expect(daysInclusive("2026-12-31", "2027-01-01")).toBe(2);
    expect(daysInclusive("2026-01-01", "2026-12-31")).toBe(365);
    expect(daysInclusive("2028-01-01", "2028-12-31")).toBe(366);
  });
  it("lists the periods that have started", () => {
    expect(listStartedPeriods(Date.parse("2027-01-02T00:00:00Z"), { firstYear: 2026, firstMonth: "2026-10" }).map((p) => p.id))
      .toEqual(["2026", "2027", "2026-10", "2026-11", "2026-12", "2027-01"]);
  });
  it("starts a period at Taipei midnight and returns full periods", () => {
    const schedule = { firstYear: 2026, firstMonth: "2026-10" };
    const ids = (iso: string) => listStartedPeriods(Date.parse(iso), schedule).map((p) => p.id);
    expect(ids("2025-12-31T15:59:59.999Z")).toEqual([]);
    expect(ids("2025-12-31T16:00:00.000Z")).toEqual(["2026"]);
    expect(ids("2026-09-30T16:00:00.000Z")).toEqual(["2026", "2026-10"]);
    expect(ids("2026-12-31T15:59:59.999Z")).toEqual(["2026", "2026-10", "2026-11", "2026-12"]);
    expect(ids("2026-12-31T16:00:00.000Z")).toEqual(["2026", "2027", "2026-10", "2026-11", "2026-12", "2027-01"]);
    expect(listStartedPeriods(Date.parse("2028-02-29T00:00:00Z"), schedule).slice(0, 3)).toEqual([
      parsePeriodId("2026"), parsePeriodId("2027"), parsePeriodId("2028"),
    ]);
    expect(listStartedPeriods(Date.parse("2028-02-29T00:00:00Z"), schedule).at(-1)).toEqual(parsePeriodId("2028-02"));
  });
  it("counts an open year to its early cutoff, and anything else whole", () => {
    const early = { "2026": "2026-11-30" };
    expect(countedPeriod(parsePeriodId("2026"), "open", early)).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" });
    expect(countedPeriod(parsePeriodId("2026"), "frozen", early)).toEqual(parsePeriodId("2026"));
    expect(countedPeriod(parsePeriodId("2027"), "open", early)).toEqual(parsePeriodId("2027"));
    expect(countedPeriod(parsePeriodId("2026-11"), "open", { "2026-11": "2026-11-15" })).toEqual(parsePeriodId("2026-11"));
  });
  it("cuts every early year on the last day of one of its months before December", () => {
    expect(RECAP_SCHEDULE.earlyYears).toEqual({ "2026": "2026-11-30" });
    for (const [id, to] of Object.entries(RECAP_SCHEDULE.earlyYears)) {
      expect(parsePeriodId(id).kind).toBe("year");
      expect(to.slice(0, 4)).toBe(id);
      expect(to < `${id}-12-01`).toBe(true);
      expect(parsePeriodId(to.slice(0, 7)).to).toBe(to);
    }
  });
  it("shifts to Taipei time", () => {
    expect(taipeiDate(Date.parse("2026-12-31T16:30:00Z"))).toBe("2027-01-01");
    expect(taipeiHour(Date.parse("2026-12-31T16:30:00Z"))).toBe(0);
    expect(taipeiWeekday(tpe("2026-03-02 12:00"))).toBe(0); // a Monday
    expect(taipeiMidnightMs("2026-03-02")).toBe(Date.parse("2026-03-01T16:00:00Z"));
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("shifts the edges of a day, a week and a month", () => {
    expect(taipeiDate(Date.parse("2026-12-31T15:59:59.999Z"))).toBe("2026-12-31");
    expect(taipeiHour(Date.parse("2026-12-31T15:59:59.999Z"))).toBe(23);
    expect(taipeiHour(Date.parse("2026-03-02T16:00:00.000Z"))).toBe(0);
    expect(taipeiWeekday(tpe("2026-03-08 23:59"))).toBe(6); // a Sunday
    expect(taipeiWeekday(Date.parse("2026-03-08T16:00:00Z"))).toBe(0); // Monday 00:00 in Taipei, still Sunday in UTC
    expect(taipeiWeekday(tpe("2026-03-04 05:00"))).toBe(2);
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2026-12-31", 365)).toBe("2027-12-31");
    expect(addDays("2026-03-02", 0)).toBe("2026-03-02");
    expect(taipeiMidnightMs(addDays("2026-03-02", 1)) - taipeiMidnightMs("2026-03-02")).toBe(24 * HOUR);
  });
});

describe("config", () => {
  it("fixes the schedule the spec gives", () => {
    expect(RECAP_SCHEDULE).toEqual({
      firstYear: 2026, firstMonth: "2026-10", freezeAfterHours: 72,
      autoPublishMonthsFrom: "2027-01", recheckMaxCallsPerRun: 200, lockSeconds: 600,
      earlyYears: { "2026": "2026-11-30" },
    });
  });
  it("puts every clock hour in exactly one time band", () => {
    const hours = Object.values(RECAP_RULES.bands).flat().sort((a, b) => a - b);
    expect(hours).toEqual(Array.from({ length: 24 }, (_, hour) => hour));
    expect(RECAP_RULES.timeAxisOrder).toEqual(["morning", "night", "afternoon", "prime"]);
  });
  it("snapshots the thresholds the index records", () => {
    expect(rulesSnapshot()).toEqual({
      archetype: {
        time: { morning: 0.15, night: 0.35, afternoon: 0.35, prime: 0.5 }, cadence: { steady: 3, high: 5 },
        minDays: 56, minSessions: 20, karaokeShare: 0.4,
      },
      badges: { hours: [500, 1000], activeDays: [150, 200], streak: [7, 14, 21], marathonHours: 12, karaoke: [50, 100], dualPlatformSessions: 20 },
      lifetime: { sessions: [100, 200, 300, 500, 1000], hours: [500, 1000, 2000, 3000, 5000] },
    });
  });
  it("hands out a fresh copy every time", () => {
    const first = rulesSnapshot();
    first.badges.hours.push(1);
    first.badges.streak.length = 0;
    first.lifetime.sessions[0] = 0;
    first.archetype.time.morning = 0;
    first.archetype.cadence.high = 0;
    first.archetype.minDays = 0;
    const second = rulesSnapshot();
    expect(second).not.toBe(first);
    expect(second.badges.hours).toEqual([500, 1000]);
    expect(second.badges.streak).toEqual([7, 14, 21]);
    expect(second.lifetime.sessions).toEqual([100, 200, 300, 500, 1000]);
    expect(second.archetype).toMatchObject({ time: { morning: 0.15 }, cadence: { high: 5 }, minDays: 56 });
    expect(RECAP_RULES.badges.hours).toEqual([500, 1000]);
    expect(RECAP_RULES.archetype.time.morning).toBe(0.15);
  });
});

describe("overrides", () => {
  it("parses the committed file", () => expect(parseRecapOverrides(seed).channels.size).toBe(0));
  it("rejects bad labels, kinds and channel ids", () => {
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { [CH]: { archetype: { time: "noon" } } } })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: { abc: "short" }, channels: {} })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { UCbad: {} } })).toThrow();
  });
  it("reads every field into sets and maps", () => {
    const overrides = parseRecapOverrides({
      excludeVideos: ["x", "y", "x"],
      forceKind: { a: "premiere", twitch: "live", "twitch:316804189553": "live" },
      channels: {
        [CH]: { displayName: " 澪 ", archetype: "off", karaokeFlavor: false, excludeSeriesTags: ["加班台"] },
        [CH2]: { archetype: { time: "allday", cadence: "casual" } },
        [CH3]: {},
      },
    });
    expect([...overrides.excludeVideos]).toEqual(["x", "y"]);
    expect([...overrides.forceKind]).toEqual([["a", "premiere"], ["twitch", "live"], ["twitch:316804189553", "live"]]);
    expect([...overrides.channels.keys()]).toEqual([CH, CH2, CH3]);
    expect(overrides.channels.get(CH)).toEqual({ displayName: "澪", archetype: "off", karaokeFlavor: false, excludeSeriesTags: ["加班台"] });
    expect(overrides.channels.get(CH2)).toEqual({ archetype: { time: "allday", cadence: "casual" } });
    expect(overrides.channels.get(CH3)).toEqual({});
  });
  it("accepts every archetype label and nothing else", () => {
    const archetype = (value: unknown) => () =>
      parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { [CH]: { archetype: value } } });
    for (const time of ["morning", "night", "afternoon", "prime", "allday"]) expect(archetype({ time }), time).not.toThrow();
    for (const cadence of ["high", "steady", "casual"]) expect(archetype({ cadence }), cadence).not.toThrow();
    expect(archetype("off")).not.toThrow();
    for (const bad of ["on", "", { cadence: "fast" }, { time: "Night" }, { time: 1 }, { speed: "high" }, null, ["off"]]) {
      expect(archetype(bad), JSON.stringify(bad)).toThrow();
    }
  });
  it("rejects what the file shape does not allow", () => {
    const file = (channel: unknown) => () => parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { [CH]: channel } });
    expect(file({ karaokeFlavor: "yes" })).toThrow();
    expect(file({ displayName: "  " })).toThrow();
    expect(file({ displayName: 3 })).toThrow();
    expect(file({ excludeSeriesTags: "加班台" })).toThrow();
    expect(file({ excludeSeriesTags: [""] })).toThrow();
    expect(file({ karaokeFlavour: true })).toThrow(); // a typo must not pass silently
    expect(file(null)).toThrow();
    for (const bad of ["UC" + "a".repeat(21), "UC" + "a".repeat(23), "XX" + "a".repeat(22), "UC" + "a".repeat(21) + "!", `${CH}\n`]) {
      expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: { [bad]: {} } }), bad).toThrow();
    }
    expect(() => parseRecapOverrides({ excludeVideos: [""], forceKind: {}, channels: {} })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: "x", forceKind: {}, channels: {} })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: { x: "anomaly" }, channels: {} })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: {} })).toThrow();
    expect(() => parseRecapOverrides({ forceKind: {}, channels: {} })).toThrow();
    expect(() => parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels: {}, extra: 1 })).toThrow();
    expect(() => parseRecapOverrides(null)).toThrow();
    expect(() => parseRecapOverrides([])).toThrow();
  });
  it("has an empty default", () => {
    expect(EMPTY_OVERRIDES.excludeVideos.size).toBe(0);
    expect(EMPTY_OVERRIDES.forceKind.size).toBe(0);
    expect(EMPTY_OVERRIDES.channels.size).toBe(0);
  });
});

describe("test helpers", () => {
  it("gives three channel ids, an hour and two run times", () => {
    for (const id of [CH, CH2, CH3]) expect(id).toMatch(/^UC[\w-]{22}$/);
    expect(new Set([CH, CH2, CH3]).size).toBe(3);
    expect([CH[2], CH2[2], CH3[2]]).toEqual(["a", "b", "c"]);
    expect(HOUR).toBe(3_600_000);
    expect(NOW).toBe("2026-12-07T00:00:00.000Z");
    expect(LATER).toBe("2026-12-08T00:00:00.000Z");
  });
  it("reads Taipei time with or without seconds", () => {
    expect(tpe("2026-03-02 21:00")).toBe(Date.parse("2026-03-02T13:00:00Z"));
    expect(tpe("2026-03-02 21:00:30")).toBe(Date.parse("2026-03-02T13:00:30Z"));
    expect(() => tpe("2026-03-02T21:00")).toThrow();
    expect(() => tpe("2026-02-30 21:00")).toThrow();
  });
  it("builds a record with the documented defaults", () => {
    expect(rec("abc", "2026-03-02 21:00", 90)).toEqual({
      id: "abc", platform: "youtube", title: "雜談", thumbnail: "https://i.ytimg.com/vi/abc/hqdefault.jpg",
      startMs: tpe("2026-03-02 21:00"), endMs: tpe("2026-03-02 22:30"), category: null,
    });
    expect(rec("abc", "2026-03-02 21:00", "2026-03-03 01:00:30").endMs).toBe(tpe("2026-03-03 01:00:30"));
    expect(rec("abc", "2026-03-02 21:00", 0).endMs).toBe(tpe("2026-03-02 21:00"));
    expect(rec("twitch:1", "2026-03-02 21:00", 60, { platform: "twitch", category: "Just Chatting" })).toEqual({
      id: "twitch:1", platform: "twitch", title: "雜談", thumbnail: null,
      startMs: tpe("2026-03-02 21:00"), endMs: tpe("2026-03-02 22:00"), category: "Just Chatting",
    });
    expect(rec("abc", "2026-03-02 21:00", 60, { title: "歌枠", thumbnail: "t" })).toMatchObject({ title: "歌枠", thumbnail: "t" });
  });
  it("builds a channel input with the documented defaults", () => {
    const records = [rec("abc", "2026-03-02 21:00", 90)];
    expect(channelInput(records)).toEqual({
      channelId: CH, title: "汐月ミナ / Mina Shiotsuki", displayName: "汐月ミナ", avatar: null, group: null,
      twitch: { login: null, coveredFrom: null, accountKnown: false }, records, categoryChanges: new Map(), milestones: [],
    });
    expect(channelInput(records, { channelId: CH2, group: "Teraz" })).toMatchObject({ channelId: CH2, group: "Teraz", records });
    expect(channelInput([]).categoryChanges).not.toBe(channelInput([]).categoryChanges);
  });
});
