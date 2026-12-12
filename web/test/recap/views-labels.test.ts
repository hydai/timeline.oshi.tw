import { describe, expect, it } from "vitest";
import type { Badge, BadgeId, CardId, Highlight, RecapDocument, RecapRulesSnapshot } from "@/lib/recap/types";
import { periodWords } from "@/lib/recap/views/context";
import { CADENCE_NAMES, TIME_AXIS_NAMES, archetypeName, titleOf } from "@/lib/recap/views/title";
import * as labels from "@/lib/recap/views/labels";
import {
  archetypeView, badgeItem, badgesView, cardViews, shareText, summaryView, type CardView, type SummaryView,
} from "@/lib/recap/views/labels";
import { RULES, monthDocument, recapContext, recapIndex, twitch, yearDocument } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";
import { untitledMonthDocument } from "./untitled-month";

// Every expected string is written out by hand from UI §6.12 to §6.14, §7.2 and §12 and from plan decision 11, so a test never
// repeats the code it checks. In the fixtures the archetype is 黃金時段 × 穩定, judged on 10/1 to 12/31, which is where Twitch
// begins, and the year has six badges. The month has none, and a highlight of its own: the 500th session, on 11/24.

const YEAR_URL = "https://timeline.oshi.tw/recap/2026/mina";
const MONTH_URL = "https://timeline.oshi.tw/recap/2026/mina?month=11";

/** The cards of the year's deck, in order: the document's twelve, the tease right after the cover (spec §8.1), and the records card as the longest stream and the late night (Task 10). */
const YEAR_DECK = [
  "cover", "tease", "totals", "rhythm", "calendar", "longest", "night", "bookends", "series", "platforms", "milestones", "archetype", "badges", "summary",
];

/** The cards of the fixture month's deck: the year's without the ones only a year has, and the highlight of the month right before the summary (Task 11). */
const MONTH_DECK = ["cover", "tease", "totals", "calendar", "longest", "night", "bookends", "highlight", "summary"];

/** The badge as the Worker writes it, with these fields changed, named under these rules for a year. */
const item = (badge: Partial<Badge>, rules: RecapRulesSnapshot = RULES) =>
  badgeItem({ id: "hours", tier: 1, value: null, from: null, to: null, ...badge }, rules, periodWords(yearDocument().period));

/** Each kind of badge, and each tier of the ones that have tiers, with the name and the sentence the card gives it for a year. */
const NAMED: [Partial<Badge>, string, string][] = [
  [{ id: "hours", tier: 1, value: 512 }, "500 小時", "這一年播了 512 小時"],
  [{ id: "hours", tier: 2, value: 1024 }, "1,000 小時", "這一年播了 1,024 小時"],
  [{ id: "activeDays", tier: 1, value: 168 }, "開台 150 天", "這一年有 168 天開台"],
  [{ id: "activeDays", tier: 2, value: 203 }, "開台 200 天", "這一年有 203 天開台"],
  [{ id: "streak", tier: 1, value: 8, from: "2026-03-02", to: "2026-03-09" }, "連續 7 天", "3/2 到 3/9 天天開台"],
  [{ id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" }, "連續 14 天", "3/2 到 3/15 天天開台"],
  [{ id: "streak", tier: 3, value: 23, from: "2026-12-09", to: "2026-12-31" }, "連續 21 天", "12/9 到 12/31 天天開台"],
  [{ id: "marathon", tier: 1, value: 720 }, "12 小時耐久", "最長一場 12.0 小時"],
  [{ id: "karaoke", tier: 1, value: 62 }, "歌回 50 場", "這一年開了 62 場歌回"],
  [{ id: "karaoke", tier: 2, value: 1100 }, "歌回 100 場", "這一年開了 1,100 場歌回"],
  [{ id: "dualPlatform", tier: 1, value: 20 }, "雙平台", "YouTube 和 Twitch 都播了 20 場以上"],
  [{ id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" }, "週年台", "8/20 出道 3 週年那天有開台"],
  [{ id: "newYear", tier: 1 }, "跨年直播", "跨年那一刻正在播"],
  [{ id: "debut", tier: 1, from: "2026-06-01", to: "2026-06-01" }, "出道的一年", "6/1 出道"],
  [{ id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" }, "累計 500 場", "11/24 是 timeline 上的第 500 場"],
  [{ id: "lifetimeSessions", tier: 5, value: 1000, from: "2026-12-01", to: "2026-12-01" }, "累計 1,000 場", "12/1 是 timeline 上的第 1,000 場"],
  [{ id: "lifetimeHours", tier: 3, value: 2000, from: "2026-08-03", to: "2026-08-03" }, "累計 2,000 小時", "8/3 在 timeline 上累計到 2,000 小時"],
];

describe("the archetype card", () => {
  it("names the archetype by its two axes, and marks the deciding time band against its threshold", () => {
    const arch = archetypeView(recapContext());
    expect(arch).toMatchObject({ label: "型態", headline: "黃金時段 × 穩定", flavor: null,
      window: "看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。",
      time: { kind: "band", name: "黃金時段", percent: 57, threshold: 50, note: "50% 以上就算黃金時段" },
      footer: "怎麼分的，統計方式裡有寫。", aboutHref: "/recap/about#archetype" });
    expect(arch.cadence).toEqual({ label: "平均每週 4.1 場", position: 4.1 / 7, endLabel: "7 場以上",
      zones: [
        { name: "隨性", from: 0, start: 0, end: 3 / 7 },
        { name: "穩定", from: 3, start: 3 / 7, end: 5 / 7 },
        { name: "高頻", from: 5, start: 5 / 7, end: 1 },
      ] });
    const allday = yearDocument(); allday.archetype!.time = "allday";
    expect(archetypeView(recapContext(allday)).time).toEqual({ kind: "allday", note: "每個時段都有播，沒有特別集中在哪一段",
      shares: [{ name: "晨間", percent: 3 }, { name: "午後", percent: 15 }, { name: "黃金時段", percent: 57 }, { name: "深夜", percent: 25 }] });
    const whole = yearDocument(); whole.archetype!.window.from = "2026-01-01";
    expect(archetypeView(recapContext(whole)).window).toBe("看的是這一年所有的直播。");
    const singer = yearDocument(); singer.archetype!.flavor = "karaoke";
    expect(archetypeView(recapContext(singer)).flavor).toBe("歌回系");
  });

  it("is the view of the archetype card, and its headline is what the share text says", () => {
    const arch = archetypeView(recapContext());
    expect(arch.id).toBe("archetype");
    expect(arch.shareLine).toBe("黃金時段 × 穩定");
  });

  it("names the axes the way the card says them", () => {
    expect(TIME_AXIS_NAMES).toEqual({ morning: "晨間", afternoon: "午後", prime: "黃金時段", night: "深夜", allday: "全天候" });
    expect(CADENCE_NAMES).toEqual({ casual: "隨性", steady: "穩定", high: "高頻" });
    const archetype = yearDocument().archetype!;
    expect(archetypeName({ ...archetype, time: "allday", cadence: "high" })).toBe("全天候 × 高頻");
    expect(archetypeName({ ...archetype, time: "morning", cadence: "casual" })).toBe("晨間 × 隨性");
    const casual = yearDocument(); casual.archetype!.time = "night"; casual.archetype!.cadence = "casual";
    expect(archetypeView(recapContext(casual)).headline).toBe("深夜 × 隨性");
  });

  it.each([
    ["morning", "晨間", 3, 15, "15% 以上就算晨間"],
    ["afternoon", "午後", 15, 35, "35% 以上就算午後"],
    ["prime", "黃金時段", 57, 50, "50% 以上就算黃金時段"],
    ["night", "深夜", 25, 35, "35% 以上就算深夜"],
  ] as const)("marks the %s band with its own share and its own threshold", (axis, name, percent, threshold, note) => {
    const doc = yearDocument(); doc.archetype!.time = axis;
    expect(archetypeView(recapContext(doc)).time).toEqual({ kind: "band", name, percent, threshold, note });
  });

  it("rounds a share to the nearest whole percent, a half going up, and a threshold likewise", () => {
    const percentOf = (share: number) => {
      const doc = yearDocument(); doc.archetype!.evidence.shares.prime = share;
      return archetypeView(recapContext(doc)).time;
    };
    // 0.575 is stored a hair under itself, so 0.575 * 100 comes out 57.49999999999999.
    expect(percentOf(0.575)).toMatchObject({ percent: 58 });
    expect(percentOf(0.574)).toMatchObject({ percent: 57 });
    expect(percentOf(0.5)).toMatchObject({ percent: 50 });
    expect(percentOf(0)).toMatchObject({ percent: 0 });
    const odd = yearDocument(); odd.archetype!.rules.time.prime = 0.575;
    expect(archetypeView(recapContext(odd)).time).toMatchObject({ threshold: 58 });
  });

  it("reads the thresholds from the document's own rules, not from numbers of its own", () => {
    const strict = yearDocument();
    strict.archetype!.rules = { time: { morning: 0.2, night: 0.4, afternoon: 0.4, prime: 0.6 }, cadence: { steady: 2, high: 4 } };
    const view = archetypeView(recapContext(strict));
    expect(view.time).toMatchObject({ threshold: 60, note: "60% 以上就算黃金時段" });
    expect(view.cadence.zones).toEqual([
      { name: "隨性", from: 0, start: 0, end: 2 / 7 },
      { name: "穩定", from: 2, start: 2 / 7, end: 4 / 7 },
      { name: "高頻", from: 4, start: 4 / 7, end: 1 },
    ]);
  });

  // The review of Task 14 (I-2): where the zones, the marker and the end of the track lie is the view's, as fractions of the track from
  // 0 at its left end to 1 at its right, so that the card draws what it is given and divides nothing of its own.
  describe("the cadence track", () => {
    const cadenceOf = (change: (doc: ReturnType<typeof yearDocument>) => void) => {
      const doc = yearDocument();
      change(doc);
      return archetypeView(recapContext(doc)).cadence;
    };

    it("lays the three zones end to end from the left end of the track to its right end, each from where the one before stops", () => {
      const { zones } = archetypeView(recapContext()).cadence;
      expect(zones.map((zone) => zone.name)).toEqual(["隨性", "穩定", "高頻"]);
      expect(zones[0]!.start).toBe(0);
      expect(zones[1]!.start).toBe(zones[0]!.end);
      expect(zones[2]!.start).toBe(zones[1]!.end);
      expect(zones[2]!.end).toBe(1);
      // They tile the track: their lengths add up to the whole of it.
      expect(zones.reduce((sum, zone) => sum + (zone.end - zone.start), 0)).toBeCloseTo(1, 12);
    });

    it("prints at the start of each zone the threshold it begins at, which is the document's own", () => {
      const { zones } = cadenceOf((doc) => { doc.archetype!.rules.cadence = { steady: 2.5, high: 6 }; });
      expect(zones.map((zone) => zone.from)).toEqual([0, 2.5, 6]);
      expect(zones.map((zone) => zone.start)).toEqual([0, 2.5 / 7, 6 / 7]);
    });

    it("gives the label of the end of the track, which is the length of the track the zones and the marker are worked out on", () => {
      expect(cadenceOf(() => {}).endLabel).toBe("7 場以上");
      // The marker at the end of the track is the average that the label names.
      expect(cadenceOf((doc) => { doc.archetype!.evidence.sessionsPerWeek = 7; }).position).toBe(1);
    });

    it("holds a weekly average past either end of the track to that end", () => {
      const at = (perWeek: number) => cadenceOf((doc) => { doc.archetype!.evidence.sessionsPerWeek = perWeek; }).position;
      expect(at(0)).toBe(0);
      expect(at(3.5)).toBe(0.5);
      expect(at(12)).toBe(1);
      expect(at(-1)).toBe(0);
    });

    it("holds a threshold past the end of the track to it, and never gives a zone a negative length", () => {
      for (const cadence of [{ steady: 8, high: 9 }, { steady: 5, high: 3 }, { steady: 0, high: 0 }]) {
        const { zones } = cadenceOf((doc) => { doc.archetype!.rules.cadence = cadence; });
        for (const zone of zones) {
          expect(zone.start).toBeGreaterThanOrEqual(0);
          expect(zone.end).toBeLessThanOrEqual(1);
          expect(zone.end - zone.start).toBeGreaterThanOrEqual(0);
        }
        expect(zones[0]!.start).toBe(0);
        expect(zones[2]!.end).toBe(1);
      }
    });

    it("does not export the length of the track: the card draws the zones it is given", () => {
      expect(Object.keys(labels)).not.toContain("TRACK_SESSIONS_PER_WEEK");
    });
  });

  it("draws the four time bands for a channel that streams around the clock, the percents adding up to 100", () => {
    const sharesOf = (morning: number, afternoon: number, prime: number, night: number) => {
      const doc = yearDocument(); doc.archetype!.time = "allday"; doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
      const time = archetypeView(recapContext(doc)).time;
      if (time.kind !== "allday") throw new Error("not the allday panel");
      return time.shares.map((share) => share.percent);
    };
    expect(sharesOf(0.25, 0.25, 0.25, 0.25)).toEqual([25, 25, 25, 25]);
    // Rounding each one alone would give 13, 13, 38 and 38, which is 102. The spare points go by the largest fractions, the earlier one first.
    expect(sharesOf(0.125, 0.125, 0.375, 0.375)).toEqual([13, 13, 37, 37]);
    // The shares the Worker writes are rounded to thousandths, so they can add up to a little under or over 1.
    expect(sharesOf(0.1, 0.2, 0.3, 0.399)).toEqual([10, 20, 30, 40]);
    expect(sharesOf(0.334, 0.334, 0.167, 0.167)).toEqual([33, 33, 17, 17]);
    const tables: [number, number, number, number][] = [[0.03, 0.15, 0.57, 0.25], [0.2, 0.3, 0.3, 0.2], [0.001, 0.499, 0.4, 0.1], [0.333, 0.333, 0.167, 0.166]];
    for (const shares of tables) expect(sharesOf(...shares).reduce((sum, percent) => sum + percent, 0)).toBe(100);
  });

  it("places the average sessions a week on a track that runs from 0 to 7, and writes it with one decimal", () => {
    const cadenceOf = (sessionsPerWeek: number) => {
      const doc = yearDocument(); doc.archetype!.evidence.sessionsPerWeek = sessionsPerWeek;
      return archetypeView(recapContext(doc)).cadence;
    };
    expect(cadenceOf(4)).toMatchObject({ label: "平均每週 4.0 場", position: 4 / 7 });
    expect(cadenceOf(2.04)).toMatchObject({ label: "平均每週 2.0 場", position: 2.04 / 7 });
    // 4.05 is stored a hair under itself; a half still goes up.
    expect(cadenceOf(4.05).label).toBe("平均每週 4.1 場");
    expect(cadenceOf(4.04).label).toBe("平均每週 4.0 場");
    expect(cadenceOf(6.25).label).toBe("平均每週 6.3 場");
    expect(cadenceOf(0)).toMatchObject({ label: "平均每週 0.0 場", position: 0 });
    // The track ends at 7: more than that is the end of it, and the label says the number.
    expect(cadenceOf(7)).toMatchObject({ label: "平均每週 7.0 場", position: 1 });
    expect(cadenceOf(9.2)).toMatchObject({ label: "平均每週 9.2 場", position: 1 });
  });

  it("says which stretch it looked at: the whole period, the part where both platforms have data, or some other stretch", () => {
    const windowOf = (from: string, to = "2026-12-31", twitchFrom: string | null = "2026-10-01") => {
      const doc = yearDocument(); doc.archetype!.window = { from, to }; doc.coverage.twitch = twitchFrom === null ? null : { from: twitchFrom };
      return archetypeView(recapContext(doc)).window;
    };
    expect(windowOf("2026-01-01")).toBe("看的是這一年所有的直播。");
    expect(windowOf("2026-10-01")).toBe("看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。");
    expect(windowOf("2026-10-01", "2026-12-15")).toBe("看的是 10/1 到 12/15 的直播，這段期間兩個平台都有資料。");
    // The first stream on file came after Twitch's data began, so Twitch is not why the stretch starts there.
    expect(windowOf("2026-10-15")).toBe("看的是 10/15 到 12/31 的直播。");
    expect(windowOf("2026-03-02", "2026-12-31", null)).toBe("看的是 3/2 到 12/31 的直播。");
    expect(windowOf("2026-10-01", "2026-12-31", null)).toBe("看的是 10/1 到 12/31 的直播。");
    // Both platforms cover the whole period: then the whole period is what it looked at, and there is no gap to explain.
    expect(windowOf("2026-01-01", "2026-12-31", "2026-01-01")).toBe("看的是這一年所有的直播。");
  });

  it("adds the 歌回系 capsule only for a channel that sings a lot", () => {
    const singer = yearDocument(); singer.archetype!.flavor = "karaoke";
    expect(archetypeView(recapContext(singer)).flavor).toBe("歌回系");
    expect(archetypeView(recapContext()).flavor).toBeNull();
  });

  it("has nothing to show without an archetype", () => {
    const none = yearDocument(); none.archetype = null;
    expect(() => archetypeView(recapContext(none))).toThrow("recap card archetype has no data");
    expect(() => archetypeView(recapContext(monthDocument()))).toThrow("recap card archetype has no data");
  });
});

describe("the badges card", () => {
  it("lists the badges the document has, in its order, each with a name and a sentence", () => {
    const badges = badgesView(recapContext());
    expect(badges).toMatchObject({ label: "成就", headline: "拿到 6 個成就", columns: 2, footer: "每個成就怎麼拿，統計方式裡有寫。", aboutHref: "/recap/about#badges" });
    expect(badges.items.map((b) => [b.name, b.description])).toEqual([
      ["500 小時", "這一年播了 512 小時"], ["開台 150 天", "這一年有 168 天開台"], ["連續 14 天", "3/2 到 3/15 天天開台"],
      ["歌回 50 場", "這一年開了 62 場歌回"], ["週年台", "8/20 出道 3 週年那天有開台"], ["累計 500 場", "11/24 是 timeline 上的第 500 場"]]);
    expect(badges.items.map((b) => b.id)).toEqual(["hours", "activeDays", "streak", "karaoke", "anniversary", "lifetimeSessions"]);
  });

  it("is the view of the badges card, and its headline is what the share text says", () => {
    const badges = badgesView(recapContext());
    expect(badges.id).toBe("badges");
    expect(badges.shareLine).toBe("拿到 6 個成就");
  });

  it("names a badge by the threshold of its tier, and says what the channel did", () => {
    expect(item({ id: "hours", tier: 2, value: 1024 }).name).toBe("1,000 小時");
    expect(item({ id: "marathon", value: 744 })).toEqual({ id: "marathon", name: "12 小時耐久", description: "最長一場 12.4 小時" });
    expect(item({ id: "dualPlatform", value: 22 }).description).toBe("YouTube 和 Twitch 都播了 20 場以上");
    expect(item({ id: "newYear" })).toMatchObject({ name: "跨年直播", description: "跨年那一刻正在播" });
    expect(item({ id: "debut", from: "2026-06-01" })).toMatchObject({ name: "出道的一年", description: "6/1 出道" });
    expect(item({ id: "lifetimeHours", value: 2000, from: "2026-08-03" })).toMatchObject({ name: "累計 2,000 小時", description: "8/3 在 timeline 上累計到 2,000 小時" });
  });

  it.each(NAMED)("writes the name and the sentence of %j", (badge, name, description) => {
    expect(item(badge)).toEqual({ id: badge.id, name, description });
  });

  it("reads the lifetime badges' names from their value, which is the threshold itself", () => {
    // The tier is the place in the list of thresholds; the value is already the number the name says, so the rules are not asked.
    const rules = { ...RULES, lifetime: { sessions: [], hours: [] } };
    expect(item({ id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24" }, rules).name).toBe("累計 500 場");
    expect(item({ id: "lifetimeHours", tier: 3, value: 2000, from: "2026-08-03" }, rules).name).toBe("累計 2,000 小時");
  });

  it("reads each tier's name from the rules of the period, not from numbers of its own", () => {
    const rules: RecapRulesSnapshot = {
      ...RULES,
      badges: { hours: [400, 800], activeDays: [100, 120], streak: [5, 10, 15], marathonHours: 10, karaoke: [30, 60], dualPlatformSessions: 15 },
    };
    expect(item({ id: "hours", tier: 2, value: 900 }, rules)).toMatchObject({ name: "800 小時", description: "這一年播了 900 小時" });
    expect(item({ id: "activeDays", tier: 1, value: 110 }, rules).name).toBe("開台 100 天");
    expect(item({ id: "streak", tier: 3, value: 16, from: "2026-03-02", to: "2026-03-17" }, rules).name).toBe("連續 15 天");
    expect(item({ id: "karaoke", tier: 2, value: 70 }, rules).name).toBe("歌回 60 場");
    expect(item({ id: "marathon", value: 660 }, rules)).toMatchObject({ name: "10 小時耐久", description: "最長一場 11.0 小時" });
    expect(item({ id: "dualPlatform", value: 16 }, rules).description).toBe("YouTube 和 Twitch 都播了 15 場以上");
    const index = recapIndex(); index.periods[0]!.rules.badges.hours = [400, 800];
    expect(badgesView(recapContext(yearDocument(), index)).items[0]).toMatchObject({ id: "hours", name: "400 小時" });
  });

  it("names a tier the rules do not list by what the channel did, never by an empty or missing number", () => {
    expect(item({ id: "hours", tier: 3, value: 1500 })).toMatchObject({ name: "1,500 小時", description: "這一年播了 1,500 小時" });
    expect(item({ id: "activeDays", tier: 3, value: 250 }).name).toBe("開台 250 天");
    expect(item({ id: "streak", tier: 4, value: 30, from: "2026-03-02", to: "2026-03-31" }).name).toBe("連續 30 天");
    expect(item({ id: "karaoke", tier: 3, value: 150 }).name).toBe("歌回 150 場");
  });

  it("speaks of the period the words give", () => {
    const words = periodWords(monthDocument().period);
    const inMonth = (badge: Partial<Badge>) => badgeItem({ id: "hours", tier: 1, value: null, from: null, to: null, ...badge }, RULES, words).description;
    expect(inMonth({ id: "hours", value: 60 })).toBe("這個月播了 60 小時");
    expect(inMonth({ id: "activeDays", value: 17 })).toBe("這個月有 17 天開台");
    expect(inMonth({ id: "karaoke", value: 3 })).toBe("這個月開了 3 場歌回");
  });

  it("uses two columns for 1 to 6 badges and three from 7", () => {
    const all: Badge[] = [
      { id: "hours", tier: 1, value: 512, from: null, to: null }, { id: "activeDays", tier: 1, value: 168, from: null, to: null },
      { id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" }, { id: "marathon", tier: 1, value: 744, from: null, to: null },
      { id: "karaoke", tier: 1, value: 62, from: null, to: null }, { id: "dualPlatform", tier: 1, value: 22, from: null, to: null },
      { id: "newYear", tier: 1, value: null, from: null, to: null },
    ];
    const withBadges = (count: number) => {
      const doc = yearDocument(); doc.badges = all.slice(0, count);
      return badgesView(recapContext(doc));
    };
    expect(withBadges(1)).toMatchObject({ columns: 2, headline: "拿到 1 個成就", shareLine: "拿到 1 個成就" });
    expect(withBadges(6)).toMatchObject({ columns: 2, headline: "拿到 6 個成就" });
    expect(withBadges(7)).toMatchObject({ columns: 3, headline: "拿到 7 個成就", shareLine: "拿到 7 個成就" });
    expect(withBadges(7).items).toHaveLength(7);
  });

  it("has nothing to show without any badge", () => {
    const none = yearDocument(); none.badges = null;
    expect(() => badgesView(recapContext(none))).toThrow("recap card badges has no data");
    const empty = yearDocument(); empty.badges = [];
    expect(() => badgesView(recapContext(empty))).toThrow("recap card badges has no data");
    expect(() => badgesView(recapContext(monthDocument()))).toThrow("recap card badges has no data");
  });

  /** A badge of a kind that this page has no words for: an id from a Worker newer than the page, or a name that an object has of its own. */
  const unknownBadge = (id: string): Badge => ({ id: id as BadgeId, tier: 1, value: 3, from: null, to: null });

  // The summary used to list the badges' names too, and this was tested there; the card is the one place that names them now.
  it("names the badges by the rules of the period that the index lists the recap under", () => {
    const index = recapIndex(); index.periods[0]!.rules.badges.activeDays = [100, 120];
    expect(badgesView(recapContext(yearDocument(), index)).items.slice(0, 2).map((b) => b.name)).toEqual(["500 小時", "開台 100 天"]);
  });

  // The review of the whole branch: a badge without a name used to throw while the card was built, and the whole recap answered 「回顧暫時讀不到」.
  // It is left out as a card of a kind the page does not draw is (cardViews), and the badges it knows are drawn.
  it("leaves out a badge of a kind it does not know, and draws the others", () => {
    const doc = yearDocument();
    const known = doc.badges!;
    doc.badges = [known[0]!, unknownBadge("nightOwl"), ...known.slice(1, 3), unknownBadge("constructor"), unknownBadge("__proto__"), ...known.slice(3), unknownBadge("toString")];
    const view = badgesView(recapContext(doc));
    expect(view.items.map((b) => b.id)).toEqual(["hours", "activeDays", "streak", "karaoke", "anniversary", "lifetimeSessions"]);
    expect(view).toMatchObject({ headline: "拿到 6 個成就", shareLine: "拿到 6 個成就", columns: 2 });
    expect(view.items.map((b) => b.name)).toEqual(["500 小時", "開台 150 天", "連續 14 天", "歌回 50 場", "週年台", "累計 500 場"]);
    expect(cardViews(recapContext(doc)).map((v) => v.id)).toContain("badges");
  });

  // The final review (S1): the card has nothing to show, and it used to take the whole deck with it, as 「回顧暫時讀不到」.
  // The card is left out of the deck as a card of a kind the page does not draw is, and the others are drawn.
  it("has nothing to show when it knows none of the badges, as it has when there are none, and the deck goes on without the card", () => {
    const doc = yearDocument();
    doc.badges = [unknownBadge("nightOwl"), unknownBadge("constructor")];
    expect(() => badgesView(recapContext(doc))).toThrow("recap card badges has no data");
    expect(cardViews(recapContext(doc)).map((v) => v.id)).toEqual(YEAR_DECK.filter((id) => id !== "badges"));
  });

  it("leaves the card out of the deck for an empty list of badges as well, but not for a block that is null", () => {
    const empty = yearDocument();
    empty.badges = [];
    expect(cardViews(recapContext(empty)).map((v) => v.id)).toEqual(YEAR_DECK.filter((id) => id !== "badges"));
    const none = yearDocument();
    none.badges = null;
    expect(() => cardViews(recapContext(none))).toThrow("recap card badges has no data");
  });
});

describe("the summary card, which is the collector's card", () => {
  it("numbers the collector's card and gives it the month's title and reason", () => {
    const sum = summaryView(recapContext(monthDocument()));
    expect(sum).toMatchObject({
      id: "summary", label: "收藏卡", headline: "汐月ミナ的 2026 年 11 月", shareLine: "播了 60 小時、開了 18 場",
      name: "汐月ミナ", no: "No.2026-11", titleLabel: "11 月的稱號",
      title: { name: "500 場紀念", reason: "11/24 是 timeline 上的第 500 場" },
      url: "timeline.oshi.tw/recap/2026/mina?month=11", note: "非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月",
    });
    expect(sum.stats).toEqual([{ value: "60", label: "小時" }, { value: "18", label: "場直播" }, { value: "8.0", label: "小時的最長一場" }]);
  });

  it("is the year's the same way: its own number and label, the three numbers, and the title of its archetype", () => {
    const sum = summaryView(recapContext());
    expect(sum).toMatchObject({
      id: "summary", label: "收藏卡", headline: "汐月ミナ的 2026", shareLine: "播了 512 小時、開了 182 場",
      no: "No.2026", titleLabel: "2026 年的稱號", title: { name: "黃金時段 × 穩定", reason: "10 月起，六成的時間在黃金時段播，平均每週 4.1 場" },
      url: "timeline.oshi.tw/recap/2026/mina", note: "非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起",
    });
    expect(sum.stats).toEqual([{ value: "512", label: "小時" }, { value: "182", label: "場直播" }, { value: "11.6", label: "小時的最長一場" }]);
  });

  it("names the title's period the way the cards lead into their numbers: 「11 月」 in a month, 「2026 年」 in a year", () => {
    expect(summaryView(recapContext(monthDocument())).titleLabel).toBe(`${periodWords(monthDocument().period).when}的稱號`);
    expect(summaryView(recapContext(yearDocument())).titleLabel).toBe(`${periodWords(yearDocument().period).when}的稱號`);
  });

  it("is the view of the summary card, and says who, how far the numbers reach and what they cover", () => {
    const sum = summaryView(recapContext());
    expect(sum.id).toBe("summary");
    expect(sum).toMatchObject({ name: "汐月ミナ", avatar: "https://yt3.ggpht.com/mina-fictional=s800", coverage: "YouTube 全年 · Twitch 10/1 起" });
    const bare = yearDocument(); bare.channel.avatar = null;
    expect(summaryView(recapContext(bare)).avatar).toBeNull();
    expect(summaryView(recapContext(monthDocument()))).toMatchObject({ coverage: "YouTube 和 Twitch 全月", hours: "60", name: "汐月ミナ" });
  });

  // hydai (2026-12-11, O13): the landscape names its period, in the words that a card leads into its numbers with, and that the cover's period line
  // has for a month: 「2026 年 11 月」, and a year's 「2026 年」. They are `name` and `when` of the period's words.
  it("names its period: 「2026 年 11 月」 for a month, 「2026 年」 for a year", () => {
    expect(summaryView(recapContext(monthDocument())).period).toBe("2026 年 11 月");
    expect(summaryView(recapContext(untitledMonthDocument())).period).toBe("2026 年 11 月");
    expect(summaryView(recapContext(yearDocument())).period).toBe("2026 年");
    expect(summaryView(recapContext(monthDocument())).period).toBe(periodWords(monthDocument().period).name);
    expect(summaryView(recapContext(yearDocument())).period).toBe(periodWords(yearDocument().period).when);
  });

  // Plan P6: the note at the foot of every share image, and of the collector's card, which has no foot of its own. The cutoff is the day
  // alone, since the title of the image already has the year, and the coverage is the one the cover shows (`coverageText`).
  it("notes the numbers' cutoff day and coverage in one line", () => {
    expect(summaryView(recapContext(monthDocument())).note).toBe("非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月");
    expect(summaryView(recapContext()).note).toBe("非官方統計 · 算到 12/31 · YouTube 全年 · Twitch 10/1 起");
  });

  it("writes the note's coverage as the coverage pill does, whatever it is", () => {
    const late = monthDocument(); late.coverage.twitch = { from: "2026-11-09" };
    expect(summaryView(recapContext(late)).note).toBe("非官方統計 · 算到 11/30 · YouTube 全月 · Twitch 11/9 起");
    const solo = monthDocument(); solo.coverage = { youtube: { from: "2026-11-01" }, twitch: null, twitchAccountNotCovered: true };
    expect(summaryView(recapContext(solo)).note).toBe("非官方統計 · 算到 11/30 · 僅 YouTube · Twitch 未收錄");
    for (const context of [recapContext(), recapContext(monthDocument()), recapContext(late), recapContext(solo)]) {
      expect(summaryView(context).note).toContain(summaryView(context).coverage);
    }
  });

  // Review Focus 4: a channel added in the middle of the month, with no other title, has no title block at all.
  it("has no title for a month that earns none, and still the label that names the month", () => {
    const doc = untitledMonthDocument();
    expect(titleOf(recapContext(doc))).toBeNull();
    const sum = summaryView(recapContext(doc));
    expect(sum.title).toBeNull();
    expect(sum.titleLabel).toBe("11 月的稱號");
    expect(sum).toMatchObject({ no: "No.2026-11", hours: "60" });
    expect(sum.stats).toEqual([{ value: "60", label: "小時" }, { value: "18", label: "場直播" }, { value: "5.0", label: "小時的最長一場" }]);
  });

  it("reads the title from the same place as the about page, so the card cannot name one the rules do not give", () => {
    for (const doc of [monthDocument(), untitledMonthDocument(), yearDocument()]) {
      expect(summaryView(recapContext(doc)).title).toEqual(titleOf(recapContext(doc)));
    }
  });

  it("shows three numbers, and two in a month with no longest stream", () => {
    const none = monthDocument(); none.summary.longest = null;
    expect(summaryView(recapContext(none)).stats).toEqual([{ value: "60", label: "小時" }, { value: "18", label: "場直播" }]);
    const hidden = yearDocument(); hidden.summary.longest = null;
    expect(summaryView(recapContext(hidden)).stats).toEqual([{ value: "512", label: "小時" }, { value: "182", label: "場直播" }]);
    const short = yearDocument(); short.summary.longest = { ...short.summary.longest!, minutes: 150 };
    expect(summaryView(recapContext(short)).stats.map((stat) => stat.value)).toEqual(["512", "182", "2.5"]);
  });

  // R16: the longest stream is the summary's own block, which the Worker keeps for any month with a stream, with a records block or not. It is null
  // only when the VTuber hid the records card.
  it("keeps the third number for a month with fewer than five sessions, which has no records block but keeps its longest stream", () => {
    const few = monthDocument(); few.records = null; few.cards = few.cards.filter((id) => id !== "records");
    expect(few.summary.longest).not.toBeNull();
    expect(summaryView(recapContext(few)).stats).toHaveLength(3);
    expect(summaryView(recapContext(few)).stats[2]).toEqual({ value: "8.0", label: "小時的最長一場" });
  });

  it("has two numbers for a month whose VTuber hid the records card, which takes the summary's longest stream with it", () => {
    const hidden = monthDocument(); hidden.records = null; hidden.summary.longest = null; hidden.cards = hidden.cards.filter((id) => id !== "records");
    expect(summaryView(recapContext(hidden)).stats.map((stat) => stat.label)).toEqual(["小時", "場直播"]);
  });

  it("writes the counts with thousands separators and the hours whole", () => {
    const busy = yearDocument(); busy.totals.sessions = 1234; busy.totals.activeDays = 1000; busy.totals.minutes = 2000 * 60 + 59;
    const sum = summaryView(recapContext(busy));
    expect(sum.hours).toBe("2,000");
    expect(sum.stats.slice(0, 2)).toEqual([{ value: "2,000", label: "小時" }, { value: "1,234", label: "場直播" }]);
    expect(sum.boxes.slice(0, 2)).toEqual([{ value: "1,234", label: "場直播" }, { value: "1,000", label: "天有開台" }]);
    expect(sum.shareLine).toBe("播了 2,000 小時、開了 1,234 場");
  });

  // R34: the hours are the totals card's, one decimal where whole hours would be less than the longest stream printed beside them, or 0.
  it("writes the hours as the totals card does, so that they are never less than the longest stream beside them", () => {
    const oneStream = (minutes: number) => {
      const doc = monthDocument();
      doc.totals.minutes = minutes; doc.totals.sessions = 1; doc.totals.activeDays = 1;
      doc.summary.longest = { ...doc.summary.longest!, minutes };
      return recapContext(doc);
    };
    const one = summaryView(oneStream(354));
    expect(one.stats).toEqual([{ value: "5.9", label: "小時" }, { value: "1", label: "場直播" }, { value: "5.9", label: "小時的最長一場" }]);
    expect(one.shareLine).toBe("播了 5.9 小時、開了 1 場");
    // The link preview's own field is as it was (P11) until release 2 draws that image again: R34 does not name it.
    expect(one.hours).toBe("5");
    expect(summaryView(oneStream(40)).stats[0]).toEqual({ value: "0.7", label: "小時" });
    for (const ctx of [oneStream(354), oneStream(40), oneStream(359), recapContext(monthDocument()), recapContext()]) {
      const [hours, , longest] = summaryView(ctx).stats;
      expect(Number(hours!.value.replace(/,/g, ""))).toBeGreaterThanOrEqual(Number(longest!.value));
    }
  });

  it("has no lead, no badges and no highlights: the collector's card has no room for them", () => {
    for (const doc of [yearDocument(), monthDocument()]) {
      const sum = summaryView(recapContext(doc));
      for (const gone of ["lead", "badges", "highlights"]) expect(sum, gone).not.toHaveProperty(gone);
    }
  });

  // P11: the year's link preview (OgImages.tsx, landscapePills) reads these until release 2 redraws it, so the collector's card keeps them as they were.
  it("keeps the fields that the link preview reads, as they were", () => {
    const sum = summaryView(recapContext());
    expect(sum).toMatchObject({ hours: "512", archetype: "黃金時段 × 穩定", coverage: "YouTube 全年 · Twitch 10/1 起", footnote: "非官方統計 · 算到 2026/12/31" });
    expect(sum.boxes).toEqual([{ value: "182", label: "場直播" }, { value: "168", label: "天有開台" }, { value: "11.6", label: "小時的最長一場" }]);
    const monthSum = summaryView(recapContext(monthDocument()));
    expect(monthSum).toMatchObject({ hours: "60", archetype: null, footnote: "非官方統計 · 算到 2026/11/30" });
    expect(monthSum.boxes).toEqual([{ value: "18", label: "場直播" }, { value: "17", label: "天有開台" }]);
    const hidden = yearDocument(); hidden.summary.longest = null;
    expect(summaryView(recapContext(hidden)).boxes).toEqual([{ value: "182", label: "場直播" }, { value: "168", label: "天有開台" }]);
    const bare = yearDocument(); bare.archetype = null;
    expect(summaryView(recapContext(bare)).archetype).toBeNull();
  });

  it("points at the page by the slug the page was reached by", () => {
    const ctx = { ...recapContext(), slug: "奈々" };
    expect(summaryView(ctx).url).toBe("timeline.oshi.tw/recap/2026/%E5%A5%88%E3%80%85");
    expect(summaryView({ ...recapContext(monthDocument()), slug: "奈々" }).url).toBe("timeline.oshi.tw/recap/2026/%E5%A5%88%E3%80%85?month=11");
  });
});

describe("the list of cards", () => {
  // Each id of the document's list becomes the deck's views for it (spec §7.1): the cover brings the tease with it, and every other card
  // is its one view.
  it("follows the document's list, the views of each card in its place", () => {
    const views = cardViews(recapContext());
    expect(views.map((v) => v.id)).toEqual(YEAR_DECK);
    expect(views).toHaveLength(14);
    expect(cardViews(recapContext(monthDocument())).map((v) => v.id)).toEqual(MONTH_DECK);
    const reordered = yearDocument(); reordered.cards = ["summary", "cover", "badges"];
    expect(cardViews(recapContext(reordered)).map((v) => v.id)).toEqual(["summary", "cover", "tease", "badges"]);
    const none = yearDocument(); none.cards = [];
    expect(cardViews(recapContext(none))).toEqual([]);
  });

  it("puts the tease right after the cover", () => {
    for (const ctx of [recapContext(), recapContext(monthDocument())]) {
      expect(cardViews(ctx).map((v) => v.id).slice(0, 3)).toEqual(["cover", "tease", "totals"]);
    }
    const [cover, tease] = cardViews(recapContext(monthDocument()));
    expect(cover!.id).toBe("cover");
    expect(tease).toMatchObject({ id: "tease", label: "猜猜看", phrases: ["11 月，汐月ミナ", "一共播了多久？"] });
  });

  // Task 11: the highlight is a card of the redesign that the document does not list (the Worker's list has the summary and nothing for it). It
  // stands where the summary does: right before it, in a month that has a highlight (spec §7.1, §7.9). A year has its milestones card instead.
  it("puts the highlight right before the summary of a month, and none in a year", () => {
    const ids = cardViews(recapContext(monthDocument())).map((v) => v.id);
    expect(ids.slice(-3)).toEqual(["bookends", "highlight", "summary"]);
    expect(ids.filter((id) => id === "highlight")).toHaveLength(1);
    expect(cardViews(recapContext()).map((v) => v.id)).not.toContain("highlight");
    const year = yearDocument(); year.summary.highlight = { type: "debut", date: "2026-06-01", years: 0, stream: null };
    expect(cardViews(recapContext(year)).map((v) => v.id)).toEqual(YEAR_DECK);
    // It goes with the summary wherever the document puts that.
    const reordered = monthDocument(); reordered.cards = ["summary", "cover"];
    expect(cardViews(recapContext(reordered)).map((v) => v.id)).toEqual(["highlight", "summary", "cover", "tease"]);
  });

  it("leaves the highlight out of a month that has none, and of a deck that lists no summary", () => {
    const none = monthDocument(); none.summary.highlight = null;
    expect(cardViews(recapContext(none)).map((v) => v.id)).toEqual(MONTH_DECK.filter((id) => id !== "highlight"));
    const unlisted = monthDocument(); unlisted.cards = unlisted.cards.filter((id) => id !== "summary");
    expect(cardViews(recapContext(unlisted)).map((v) => v.id)).toEqual(MONTH_DECK.filter((id) => id !== "highlight" && id !== "summary"));
  });

  it("gives the highlight the label of a medal, and the words of the medal", () => {
    const highlight = cardViews(recapContext(monthDocument())).find((v) => v.id === "highlight")!;
    expect(highlight).toMatchObject({ label: "紀念章", headline: "第 500 場直播", shareLine: "11/24 是 timeline 上的第 500 場" });
  });

  it("makes no tease for a deck with no cover, since the tease follows it", () => {
    const noCover = yearDocument(); noCover.cards = ["totals", "summary"];
    expect(cardViews(recapContext(noCover)).map((v) => v.id)).toEqual(["totals", "summary"]);
  });

  it("skips the cards it does not draw: the ones of phase 2, and any id it does not know", () => {
    const phase2 = yearDocument(); phase2.cards = ["cover", "songs", "summary"];
    expect(cardViews(recapContext(phase2)).map((v) => v.id)).toEqual(["cover", "tease", "summary"]);
    const growth = yearDocument(); growth.cards = ["cover", "growth", "totals"];
    expect(cardViews(recapContext(growth)).map((v) => v.id)).toEqual(["cover", "tease", "totals"]);
    // An id from a Worker newer than this page, and names an object has of its own: none of them is a card.
    const unknown = yearDocument(); unknown.cards = ["cover", "wrapped", "constructor", "toString", "__proto__", "summary"] as string[] as CardId[];
    expect(cardViews(recapContext(unknown)).map((v) => v.id)).toEqual(["cover", "tease", "summary"]);
  });

  it.each([
    ["rhythm", (doc: RecapDocument) => { doc.rhythm = null; }],
    ["calendar", (doc: RecapDocument) => { doc.calendar = null; }],
    ["bookends", (doc: RecapDocument) => { doc.first = null; }],
    ["series", (doc: RecapDocument) => { doc.content = null; }],
    ["platforms", (doc: RecapDocument) => { doc.platforms = null; }],
    ["milestones", (doc: RecapDocument) => { doc.milestones = null; }],
    ["archetype", (doc: RecapDocument) => { doc.archetype = null; }],
    ["badges", (doc: RecapDocument) => { doc.badges = null; }],
  ])("throws when the %s card is listed and its block is null", (id, clear) => {
    const broken = yearDocument(); clear(broken);
    expect(() => cardViews(recapContext(broken))).toThrow(`recap card ${id} has no data`);
  });

  // Task 10: the records card of the document is two cards of the deck, the longest stream and the late night (spec §7.1).
  it("turns the records card into the longest stream and the late night, in its place", () => {
    const views = cardViews(recapContext(monthDocument()));
    expect(views.map((v) => v.id)).toEqual(MONTH_DECK);
    expect(views.find((v) => v.id === "longest")).toMatchObject({ label: "最長的一場", headline: "8.0 小時" });
    expect(views.find((v) => v.id === "night")).toMatchObject({ label: "深夜", headline: "隔天半夜 4 點" });
    expect(cardViews(recapContext()).map((v) => v.id).slice(4, 8)).toEqual(["calendar", "longest", "night", "bookends"]);
  });

  it("leaves the late night out of a deck whose latest sign-off was before midnight, or that has none, and keeps the longest stream", () => {
    const early = monthDocument(); early.records!.latestSignOff = twitch("twitch:1201", "x", "2026-11-14T11:30:00Z", "2026-11-14T15:30:00Z");
    expect(cardViews(recapContext(early)).map((v) => v.id)).toEqual(MONTH_DECK.filter((id) => id !== "night"));
    const none = yearDocument(); none.records!.latestSignOff = null;
    expect(cardViews(recapContext(none)).map((v) => v.id)).toEqual(YEAR_DECK.filter((id) => id !== "night"));
  });

  // Review Focus 4: a month with fewer than five sessions has no `records`. The Worker leaves the card out of the list then, and a deck
  // that was handed the card with no data anyway draws neither of its two, and does not throw.
  it("has no longest stream and no late night when there is no records block, even if the document still lists the card", () => {
    const few = monthDocument(); few.records = null;
    expect(few.cards).toContain("records");
    expect(() => cardViews(recapContext(few))).not.toThrow();
    expect(cardViews(recapContext(few)).map((v) => v.id)).toEqual(MONTH_DECK.filter((id) => id !== "longest" && id !== "night"));
    const year = yearDocument(); year.records = null;
    expect(cardViews(recapContext(year)).map((v) => v.id)).toEqual(YEAR_DECK.filter((id) => id !== "longest" && id !== "night"));
    few.cards = few.cards.filter((id) => id !== "records");
    expect(cardViews(recapContext(few)).map((v) => v.id)).toEqual(MONTH_DECK.filter((id) => id !== "longest" && id !== "night"));
  });

  // Task 12: the deck of a month ends on the collector's card, which has taken the summary's place (spec §7.1, §7.10), whatever the month has.
  it("ends a month deck with the collector's card, nine cards in all", () => {
    const views = cardViews(recapContext(monthDocument()));
    expect(views.map((v) => v.id)).toEqual(["cover", "tease", "totals", "calendar", "longest", "night", "bookends", "highlight", "summary"]);
    expect(views).toHaveLength(9);
    expect(views.at(-1)).toMatchObject({ id: "summary", label: "收藏卡" });
  });

  // Review Focus 4 and R16: a month under five sessions has no records block and the Worker leaves the card out of the list, but it keeps the
  // summary's longest stream, so the collector's card has its three numbers. A VTuber who hid the records card has none of either.
  it("ends the deck of a month under five sessions with the collector's card, which keeps its three numbers", () => {
    const few = monthDocument(); few.records = null; few.cards = few.cards.filter((id) => id !== "records");
    const views = cardViews(recapContext(few));
    expect(views.map((v) => v.id)).toEqual(["cover", "tease", "totals", "calendar", "bookends", "highlight", "summary"]);
    expect(views.at(-1)).toMatchObject({ id: "summary", stats: [{ label: "小時" }, { label: "場直播" }, { label: "小時的最長一場" }] });
    // With no highlight as well, the deck has six cards, and the same collector's card at its end. Its title is the one the rules give the month: the
    // longest stream, 8.0 hours, is read from the summary's block, which the month keeps with no records block.
    few.summary.highlight = null;
    const six = cardViews(recapContext(few));
    expect(six.map((v) => v.id)).toEqual(["cover", "tease", "totals", "calendar", "bookends", "summary"]);
    expect(six).toHaveLength(6);
    expect(six.at(-1)).toMatchObject({ id: "summary", title: { name: "耐久選手", reason: "最長一場播了 8.0 小時" } });
  });

  it("ends the deck of a month whose VTuber hid the records card with the collector's card, which has two numbers", () => {
    const hidden = monthDocument(); hidden.records = null; hidden.summary.longest = null; hidden.cards = hidden.cards.filter((id) => id !== "records");
    const views = cardViews(recapContext(hidden));
    expect(views.map((v) => v.id)).not.toContain("longest");
    expect(views.map((v) => v.id)).not.toContain("night");
    expect(views.at(-1)).toMatchObject({ id: "summary", stats: [{ label: "小時" }, { label: "場直播" }] });
    expect((views.at(-1) as SummaryView).stats).toHaveLength(2);
  });

  it("reads the block of a card only when the document lists the card", () => {
    const broken = yearDocument(); broken.rhythm = null;
    expect(() => cardViews(recapContext(broken))).toThrow("recap card rhythm has no data");
    broken.cards = broken.cards.filter((id) => id !== "rhythm");
    expect(cardViews(recapContext(broken)).map((v) => v.id)).not.toContain("rhythm");
  });
});

describe("the share text", () => {
  it("says whose recap it is, the card's headline, the address and the hashtag", () => {
    const ctx = recapContext();
    const rhythm = cardViews(ctx).find((v) => v.id === "rhythm")!;
    expect(shareText(ctx, rhythm, "https://timeline.oshi.tw/recap/2026/mina#rhythm"))
      .toBe("汐月ミナ的 2026 直播回顧：最常在晚上 9 點開台 https://timeline.oshi.tw/recap/2026/mina#rhythm #2026直播回顧");
    expect(shareText(ctx, cardViews(ctx)[0]!, "https://timeline.oshi.tw/recap/2026/mina"))
      .toBe("汐月ミナ的 2026 直播回顧 https://timeline.oshi.tw/recap/2026/mina #2026直播回顧");
  });

  it("puts the hours and the sessions after the colon on the summary", () => {
    const ctx = recapContext();
    const summary = cardViews(ctx).find((v) => v.id === "summary")!;
    expect(shareText(ctx, summary, `${YEAR_URL}#summary`)).toBe(`汐月ミナ的 2026 直播回顧：播了 512 小時、開了 182 場 ${YEAR_URL}#summary #2026直播回顧`);
  });

  it("names the month, and still ends with the hashtag of its year", () => {
    const ctx = recapContext(monthDocument());
    const [cover, , , , , , bookends] = cardViews(ctx);
    expect(bookends!.id).toBe("bookends");
    expect(shareText(ctx, bookends!, `${MONTH_URL}#bookends`))
      .toBe(`汐月ミナ的 2026 年 11 月直播回顧：從 11/1 一路播到 11/30 ${MONTH_URL}#bookends #2026直播回顧`);
    expect(shareText(ctx, cover!, MONTH_URL)).toBe(`汐月ミナ的 2026 年 11 月直播回顧 ${MONTH_URL} #2026直播回顧`);
  });

  it("says the sentence of the highlight, which is the one the summary and the badges say it with", () => {
    const ctx = recapContext(monthDocument());
    const highlight = cardViews(ctx).find((v) => v.id === "highlight")!;
    expect(shareText(ctx, highlight, `${MONTH_URL}#highlight`))
      .toBe(`汐月ミナ的 2026 年 11 月直播回顧：11/24 是 timeline 上的第 500 場 ${MONTH_URL}#highlight #2026直播回顧`);
  });

  it("says the hours of the longest stream and when the latest sign-off was", () => {
    const ctx = recapContext(monthDocument());
    const longest = cardViews(ctx).find((v) => v.id === "longest")!;
    const night = cardViews(ctx).find((v) => v.id === "night")!;
    expect(shareText(ctx, longest, `${MONTH_URL}#longest`)).toBe(`汐月ミナ的 2026 年 11 月直播回顧：最長的一場播了 8.0 小時 ${MONTH_URL}#longest #2026直播回顧`);
    expect(shareText(ctx, night, `${MONTH_URL}#night`)).toBe(`汐月ミナ的 2026 年 11 月直播回顧：最晚播到隔天半夜 4 點 ${MONTH_URL}#night #2026直播回顧`);
  });

  // 「每張卡都要能分享」: shared, the tease is a teaser, and its text asks the question and tells no answer.
  it("asks the question of the tease, which is a teaser to post", () => {
    const ctx = recapContext(monthDocument());
    const tease = cardViews(ctx).find((v) => v.id === "tease")!;
    expect(shareText(ctx, tease, `${MONTH_URL}#tease`)).toBe(`汐月ミナ的 2026 年 11 月直播回顧：一共播了多久？ ${MONTH_URL}#tease #2026直播回顧`);
  });

  it("takes the hashtag from the year of the period", () => {
    const index = recapIndex();
    index.periods.unshift({ ...index.periods[0]!, id: "2027", from: "2027-01-01", to: "2027-12-31" });
    const doc = yearDocument(); doc.period = { ...doc.period, id: "2027", from: "2027-01-01", to: "2027-12-31" };
    const ctx = recapContext(doc, index);
    expect(shareText(ctx, cardViews(ctx)[0]!, "https://timeline.oshi.tw/recap/2027/mina")).toBe("汐月ミナ的 2027 直播回顧 https://timeline.oshi.tw/recap/2027/mina #2027直播回顧");
  });

  it("has a colon and a line only for a card that has a share line, and says nothing odd for any card", () => {
    for (const make of [yearDocument, monthDocument]) {
      const ctx = recapContext(make());
      for (const view of cardViews(ctx)) {
        const text = shareText(ctx, view, YEAR_URL);
        expect(text.endsWith(` ${YEAR_URL} #2026直播回顧`)).toBe(true);
        expect(text).not.toMatch(/null|undefined|NaN/);
        const title = periodWords(ctx.doc.period).title;
        expect(text.startsWith(view.shareLine === null ? `汐月ミナ的 ${title} ` : `汐月ミナ的 ${title}：${view.shareLine} `)).toBe(true);
      }
    }
  });
});

describe("the context a view reads", () => {
  it("is left as it was, since the viewer keeps one index for every card", () => {
    for (const doc of [yearDocument(), monthDocument()]) {
      const ctx = recapContext(doc);
      const before = structuredClone(ctx);
      const views = cardViews(ctx);
      summaryView(ctx);
      for (const view of views) shareText(ctx, view, YEAR_URL);
      if (ctx.doc.archetype) archetypeView(ctx);
      if (ctx.doc.badges) badgesView(ctx);
      expect(ctx).toEqual(before);
    }
  });
});

describe("the views as one union", () => {
  // The typecheck is the assertion: each case reads a field only its own view has, with no cast, and the `default` assigns the
  // view to `never`, which compiles only while the cases cover every id of `CardView`. That works only while each view's `id`
  // is its own literal. The values are there so the cases run and the test is not empty.
  function ownField(view: CardView) {
    switch (view.id) {
      case "cover": return view.avatar;
      case "tease": return view.phrases;
      case "totals": return view.hoursValue;
      case "rhythm": return view.peakHour;
      // The calendar card has two views, a year's stamp book and a month's stamp card, which their `variant` tells apart.
      case "calendar": return view.variant === "stamps" ? view.weeks.length : view.rows.length;
      case "longest": return view.ticket.no;
      case "night": return view.clock;
      case "bookends": return view.between;
      case "highlight": return view.medal.value;
      case "series": return view.books.length;
      case "platforms": return view.segments.length;
      case "milestones": return view.medals.length;
      case "archetype": return view.window;
      case "badges": return view.columns;
      case "summary": return view.hours;
      default: {
        const unreachable: never = view;
        return unreachable;
      }
    }
  }

  it("is told apart by the id, so each case reads its own view's fields", () => {
    expect(cardViews(recapContext()).map(ownField)).toEqual([
      "https://yt3.ggpht.com/mina-fictional=s800", ["2026 年，汐月ミナ", "一共播了多久？"], 512, 22, 12, "No.2026-08-15", "6:20", "中間還有 180 場", 3, 2, 2,
      "看的是 10/1 到 12/31 的直播，這段期間兩個平台都有資料。", 2, "512",
    ]);
  });

  it("gives every view the id of its card, and the card's own label", () => {
    expect(cardViews(recapContext()).map((v) => [v.id, v.label])).toEqual([
      ["cover", "封面"], ["tease", "猜猜看"], ["totals", "直播時數"], ["rhythm", "作息"], ["calendar", "集點冊"], ["longest", "最長的一場"], ["night", "深夜"], ["bookends", "第一場和最後一場"],
      ["series", "招牌節目"], ["platforms", "YouTube 和 Twitch"], ["milestones", "里程碑"], ["archetype", "型態"], ["badges", "成就"], ["summary", "收藏卡"],
    ]);
  });

  // Task 9: the calendar of a month is the stamp card, with the label of a collector's card; release 2's Task 5: a year's is the stamp book.
  it("gives the calendar of a month the stamp card, and the calendar of a year the stamp book", () => {
    const month = cardViews(recapContext(monthDocument()));
    expect(month.map((v) => [v.id, v.label])).toEqual([
      ["cover", "封面"], ["tease", "猜猜看"], ["totals", "直播時數"], ["calendar", "集點卡"], ["longest", "最長的一場"], ["night", "深夜"], ["bookends", "第一場和最後一場"],
      ["highlight", "紀念章"], ["summary", "收藏卡"],
    ]);
    const stamps = month.find((v) => v.id === "calendar")!;
    expect(stamps).toMatchObject({ variant: "stamps", headline: "11 月有 17 天開台" });
    expect(ownField(stamps)).toBe(5);
    const book = cardViews(recapContext()).find((v) => v.id === "calendar")!;
    expect(book).toMatchObject({ variant: "book", label: "集點冊", headline: "2026 年有 168 天開台" });
    expect(ownField(book)).toBe(12);
  });
});

describe("the words on these cards", () => {
  /** Every string the views of this task hold, and the share text of every card, for a year with the wordings that change what is said. */
  function yearWords(): string[] {
    const singer = yearDocument(); singer.archetype!.flavor = "karaoke";
    const allday = yearDocument(); allday.archetype!.time = "allday"; allday.archetype!.cadence = "high";
    const casual = yearDocument(); casual.archetype!.time = "night"; casual.archetype!.cadence = "casual"; casual.archetype!.window.from = "2026-10-15";
    const whole = yearDocument(); whole.archetype!.window.from = "2026-01-01";
    const full = yearDocument();
    full.badges = [
      { id: "hours", tier: 2, value: 1024, from: null, to: null }, { id: "activeDays", tier: 2, value: 203, from: null, to: null },
      { id: "streak", tier: 3, value: 23, from: "2026-12-09", to: "2026-12-31" }, { id: "marathon", tier: 1, value: 744, from: null, to: null },
      { id: "karaoke", tier: 2, value: 105, from: null, to: null }, { id: "dualPlatform", tier: 1, value: 22, from: null, to: null },
      { id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" }, { id: "newYear", tier: 1, value: null, from: null, to: null },
      { id: "debut", tier: 1, value: null, from: "2026-06-01", to: "2026-06-01" },
      { id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" },
      { id: "lifetimeHours", tier: 3, value: 2000, from: "2026-08-03", to: "2026-08-03" },
    ];
    // A document that lists no archetype and no badges has no block for them either, as the Worker writes it.
    const bare = yearDocument(); bare.archetype = null; bare.badges = null; bare.summary.longest = null;
    bare.cards = bare.cards.filter((id) => id !== "archetype" && id !== "badges");
    const contexts = [yearDocument(), singer, allday, casual, whole, full, bare].map((doc) => recapContext(doc));
    return contexts.flatMap((ctx) => [
      ...(ctx.doc.archetype ? [archetypeView(ctx)] : []),
      ...(ctx.doc.badges ? [badgesView(ctx)] : []),
      summaryView(ctx),
      ...cardViews(ctx).map((view) => shareText(ctx, view, `${YEAR_URL}#${view.id}`)),
    ]).flatMap(wordsOf);
  }

  /** The same for a month, with each kind of highlight its summary can carry. */
  function monthWords(): string[] {
    const stream = monthDocument().summary.longest!;
    const highlights: (Highlight | null)[] = [
      null,
      { type: "anniversary", date: "2026-11-20", years: 2, stream },
      { type: "debut", date: "2026-11-03", years: 0, stream: null },
      { type: "crossed", kind: "sessions", value: 500, date: "2026-11-24", stream },
      { type: "crossed", kind: "hours", value: 2000, date: "2026-11-08", stream },
    ];
    const contexts = highlights.map((highlight) => {
      const doc = monthDocument(); doc.summary.highlight = highlight;
      return recapContext(doc);
    });
    const hidden = monthDocument(); hidden.summary = { longest: null, highlight: null };
    return [...contexts, recapContext(hidden)].flatMap((ctx) => [summaryView(ctx), ...cardViews(ctx).map((view) => shareText(ctx, view, MONTH_URL))]).flatMap(wordsOf);
  }

  it.each([["a year", yearWords], ["a month", monthWords]])("keep to the third person and to words that are fair to the VTuber in %s", (_name, wordsFor) => {
    const words = wordsFor();
    expect(words.length).toBeGreaterThan(100);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it("call the VTuber by the display name, not the channel name", () => {
    // The document's channel name is 「汐月ミナ Channel」; cards say 「汐月ミナ」.
    expect([...yearWords(), ...monthWords()].filter((text) => text.includes("Channel"))).toEqual([]);
    expect(summaryView(recapContext()).headline).toBe("汐月ミナ的 2026");
  });
});
