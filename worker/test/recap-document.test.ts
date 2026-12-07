import { describe, expect, it } from "vitest";
import { CARD_ORDER, HIDEABLE_CARDS, computeChannelDocuments, computeChannelMetrics, renderPublicDocument } from "../src/recap/document";
import { EMPTY_OVERRIDES, parseRecapOverrides } from "../src/recap/overrides";
import { parsePeriodId } from "../src/recap/period";
import type { Badge, BadgeId, CardId, ChannelRecapInput, PeriodTarget, RecapDocument, RecapRecord } from "../src/recap/types";
import { addDays } from "../src/time";
import { CH, CH2, NOW, channelInput, rec, sampleDocument, tpe } from "./recap-helpers";

const year = { period: parsePeriodId("2026"), state: "frozen" as const };
const nov = { period: parsePeriodId("2026-11"), state: "frozen" as const };
const ctx = { cutoffDate: "2027-01-04", overrides: EMPTY_OVERRIDES, generatedAt: "2027-01-03T20:40:00.000Z" };
const spaced = (n: number, from = "2026-03-01") => Array.from({ length: n }, (_, i) => rec(`s${i}`, `${addDays(from, 2 * i)} 21:00`, 120));
const daily = (n: number, from: string) => Array.from({ length: n }, (_, i) => rec(`d${i}`, `${addDays(from, i)} 21:00`, 120));
const doc = (records: RecapRecord[], target: PeriodTarget = year, extra: Partial<ChannelRecapInput> = {}) =>
  computeChannelDocuments(channelInput(records, extra), [target], ctx).get(target.period.id)?.document ?? null;

const oct = { period: parsePeriodId("2026-10"), state: "frozen" as const };
const dec = { period: parsePeriodId("2026-12"), state: "frozen" as const };
const titled = (records: RecapRecord[], title: string) => records.map((record) => ({ ...record, title }));
/** Twitch sessions of 90 minutes at 20:00, every other day starting the day after `from`: never on a day `spaced` uses. */
const twitch = (n: number, from = "2026-03-01", category: string | null = "Just Chatting") =>
  Array.from({ length: n }, (_, i) => rec(`t${i}`, `${addDays(from, 2 * i + 1)} 20:00`, 90, { platform: "twitch", category }));
const consent = (coveredFrom: string): Partial<ChannelRecapInput> => ({ twitch: { login: "rei", coveredFrom, accountKnown: true } });
const metricsOf = (records: RecapRecord[], extra: Partial<ChannelRecapInput> = {}, targets: PeriodTarget[] = [year], cutoffDate = ctx.cutoffDate) =>
  computeChannelMetrics(channelInput(records, extra), targets, { cutoffDate, overrides: EMPTY_OVERRIDES });

/**
 * A year that earns every card phase 1 can show: a show tag, both platforms, a debut, a marathon
 * (the 800-minute session) and a window long enough to judge. 30 YouTube sessions and 12 Twitch ones.
 */
function richYear(): RecapDocument {
  const youtube = Array.from({ length: 30 }, (_, i) =>
    rec(`yt${i}`, `${addDays("2026-03-01", 2 * i)} 21:00`, i === 5 ? 800 : 120, { title: "【早安實驗】雜談" }));
  return doc([...youtube, ...twitch(12)], year, { ...consent("2026-01-01"), milestones: [{ type: "debut", date: "2026-03-01" }] })!;
}

/** One of each badge, in BadgeId order, each with a value of its own: what a document that earned all eleven lists. */
const badgeIds: BadgeId[] = ["hours", "activeDays", "streak", "marathon", "karaoke", "dualPlatform", "anniversary", "newYear", "debut", "lifetimeSessions", "lifetimeHours"];
const allBadges: Badge[] = badgeIds.map((id, i) => ({ id, tier: 1, value: 10 + i, from: null, to: null }));

describe("the cards of a document", () => {
  it("year cards follow the session thresholds", () => {
    expect(doc(spaced(9))!.cards).toEqual(["cover", "totals", "bookends", "summary"]);
    expect(doc(spaced(10))!.cards).toEqual(["cover", "totals", "calendar", "records", "bookends", "summary"]);
    expect(doc(spaced(20))!.cards).toEqual(["cover", "totals", "rhythm", "calendar", "records", "bookends", "archetype", "summary"]);
    const nine = doc(spaced(9))!;
    expect([nine.rhythm, nine.calendar, nine.records, nine.content, nine.platforms, nine.milestones, nine.lifetime, nine.archetype, nine.badges, nine.songs, nine.growth])
      .toEqual(Array(11).fill(null));
    expect(nine.summary.longest).not.toBeNull();
  });
  it("month cards", () => {
    expect(doc(spaced(4, "2026-11-01"), nov)!.cards).toEqual(["cover", "totals", "calendar", "bookends", "summary"]);
    expect(doc(spaced(5, "2026-11-01"), nov)!.cards).toEqual(["cover", "totals", "calendar", "records", "bookends", "summary"]);
    const m = doc(daily(30, "2026-11-01"), nov)!;
    expect(m.cards).toEqual(["cover", "totals", "calendar", "records", "bookends", "summary"]);
    expect([m.rhythm, m.archetype, m.badges, m.content, m.platforms, m.milestones, m.lifetime]).toEqual(Array(7).fill(null));
    expect(doc([rec("x", "2026-10-30 21:00", 120)], nov)).toBeNull();
  });

  it("CARD_ORDER lists every card once in the order of the CardId type, and only cover, totals and summary cannot be hidden", () => {
    expect(CARD_ORDER).toEqual(["cover", "totals", "rhythm", "calendar", "records", "bookends", "series", "songs", "platforms", "milestones", "growth", "archetype", "badges", "summary"]);
    expect(HIDEABLE_CARDS).toEqual(["rhythm", "calendar", "records", "bookends", "series", "songs", "platforms", "milestones", "growth", "archetype", "badges"]);
  });

  it("a year that earns everything lists every phase 1 card in CARD_ORDER, and never the phase 2 ones", () => {
    const d = richYear();
    expect(d.cards).toEqual(["cover", "totals", "rhythm", "calendar", "records", "bookends", "series", "platforms", "milestones", "archetype", "badges", "summary"]);
    expect([d.songs, d.growth]).toEqual([null, null]);
    expect(d.badges!.map((badge) => badge.id)).toEqual(["streak", "marathon", "debut"]); // March 1 to 25 has a session every day: YouTube and Twitch alternate
    expect(JSON.parse(JSON.stringify(d))).toEqual(d); // plain JSON: nothing is undefined or not a number
  });

  it("the series card needs a show tag in 10 sessions or a named Twitch category", () => {
    const show = (n: number) => titled(spaced(n), "【早安實驗】雜談");
    expect(doc(show(10))!.cards).toContain("series");
    expect(doc(show(10))!.content).toEqual({ series: [{ tag: "早安實驗", sessions: 10 }], twitchCategories: [], twitchOtherMinutes: 0 });
    expect(doc(show(9))!.cards).not.toContain("series");
    expect(doc(show(9))!.content).toBeNull();
    // One Twitch session in a named category is enough. Time with no category name is not.
    const named = doc(twitch(1), year, consent("2026-01-01"))!;
    expect(named.cards).toEqual(["cover", "totals", "bookends", "series", "summary"]);
    expect(named.content).toEqual({ series: [], twitchCategories: [{ name: "Just Chatting", sessions: 1, minutes: 90 }], twitchOtherMinutes: 0 });
    const unnamed = doc(twitch(12, "2026-03-01", null), year, consent("2026-01-01"))!;
    expect(unnamed.cards).not.toContain("series");
    expect(unnamed.content).toBeNull();
  });

  it("a tag that is part of the channel's title is not a show, whatever the recap calls the VTuber", () => {
    const d = doc(titled(spaced(10), "【Shiotsuki】雜談"), year, { title: "汐月ミナ / Mina Shiotsuki", displayName: "汐月" })!;
    expect(d.cards).not.toContain("series");
  });

  it("Twitch categories follow the observed changes: the first category also holds the time before it is seen", () => {
    const stream = rec("t0", "2026-03-02 20:00", 120, { platform: "twitch", category: "Just Chatting" });
    const changes = new Map([["t0", [{ atMs: tpe("2026-03-02 20:05"), category: "Just Chatting" }, { atMs: tpe("2026-03-02 21:30"), category: "Minecraft" }]]]);
    expect(doc([stream], year, { ...consent("2026-01-01"), categoryChanges: changes })!.content).toEqual({
      series: [], twitchCategories: [{ name: "Just Chatting", sessions: 1, minutes: 90 }, { name: "Minecraft", sessions: 1, minutes: 30 }], twitchOtherMinutes: 0,
    });
  });

  it("the platforms card needs 10 sessions on each platform, counted inside the platforms window", () => {
    const both = (youtube: number, onTwitch: number) => doc([...spaced(youtube), ...twitch(onTwitch)], year, consent("2026-01-01"))!;
    expect(both(10, 10).cards).toContain("platforms");
    expect(both(10, 10).platforms).toMatchObject({ window: { from: "2026-03-01", to: "2026-12-31" }, youtube: { sessions: 10 }, twitch: { sessions: 10 }, bothMinutes: 0 });
    expect([both(10, 9), both(9, 10)].map((d) => d.platforms)).toEqual([null, null]);
    expect([both(10, 9), both(9, 10)].map((d) => d.cards.includes("platforms"))).toEqual([false, false]);
    // The window starts at the Twitch consent: earlier YouTube sessions are in the totals but not in the comparison.
    const early = daily(15, "2026-03-01");
    const short = doc([...early, ...spaced(9, "2026-10-01"), ...twitch(10, "2026-10-01")], year, consent("2026-10-01"))!;
    expect(short.totals.byPlatform.youtube.sessions).toBe(24);
    expect(short.cards).not.toContain("platforms");
    const enough = doc([...early, ...spaced(10, "2026-10-01"), ...twitch(10, "2026-10-01")], year, consent("2026-10-01"))!;
    expect(enough.platforms).toMatchObject({ window: { from: "2026-10-01", to: "2026-12-31" }, youtube: { sessions: 10 }, twitch: { sessions: 10 } });
    expect(enough.totals.byPlatform.youtube.sessions).toBe(25);
  });

  it("the milestones card appears when the year only crossed a lifetime threshold (R3)", () => {
    const hundred = doc(daily(100, "2026-03-01"))!;
    expect(hundred.cards).toContain("milestones");
    expect(hundred.milestones).toEqual([]);
    expect(hundred.lifetime!.crossed).toEqual([expect.objectContaining({ kind: "sessions", value: 100, date: addDays("2026-03-01", 99) })]);
    const ninetyNine = doc(daily(99, "2026-03-01"))!;
    expect(ninetyNine.cards).not.toContain("milestones");
    expect([ninetyNine.milestones, ninetyNine.lifetime]).toEqual([null, null]);
  });
  it("the milestones card appears for a debut or an anniversary that nobody streamed on (R3)", () => {
    const d = doc(spaced(12), year, { milestones: [{ type: "debut", date: "2026-12-01" }] })!;
    expect(d.cards).toContain("milestones");
    expect(d.milestones).toEqual([{ type: "debut", date: "2026-12-01", years: 0, stream: null }]);
    expect(d.lifetime).toMatchObject({ since: "2026-03-01", sessions: 12, crossed: [] });
  });

  it("the badges card appears for any badge, however few the sessions", () => {
    const d = doc([...spaced(8), rec("long", "2026-03-20 12:00", 12 * 60)])!;
    expect(d.cards).toEqual(["cover", "totals", "bookends", "badges", "summary"]);
    expect(d.badges).toEqual([{ id: "marathon", tier: 1, value: 720, from: null, to: null }]);
  });
  it("a session across New Year earns the New Year badge for the year it began in, and a month has no badges", () => {
    const records = [...spaced(9, "2026-12-01"), rec("nye", "2026-12-31 23:00", 120)];
    expect(doc(records)!.badges).toEqual([{ id: "newYear", tier: 1, value: null, from: null, to: null }]);
    expect(doc(records, dec)!.badges).toBeNull();
  });
});

describe("the summary and the channel", () => {
  it("month highlight: the anniversary first, else the last crossed threshold; years have none", () => {
    const ms = { milestones: [{ type: "debut" as const, date: "2023-11-20" }, { type: "anniversary" as const, date: "2026-11-20" }] };
    expect(doc(spaced(3, "2026-11-19"), nov, ms)!.summary.highlight).toMatchObject({ type: "anniversary", date: "2026-11-20", years: 3, stream: null });
    expect(doc([...daily(99, "2026-07-01"), rec("hundredth", "2026-11-05 21:00", 60)], nov)!.summary.highlight)
      .toMatchObject({ type: "crossed", kind: "sessions", value: 100, date: "2026-11-05", stream: { id: "hundredth" } });
    expect(doc(spaced(3, "2026-11-19"), year, ms)!.summary.highlight).toBeNull();
  });
  it("a month that crossed two thresholds in one session highlights the last one listed", () => {
    // 99 sessions of 5 hours, then one of 6 hours: the 100th session and the 500th hour on the same day, sessions listed first.
    const hours = Array.from({ length: 99 }, (_, i) => rec(`d${i}`, `${addDays("2026-07-01", i)} 21:00`, 300));
    const d = doc([...hours, rec("hundredth", "2026-11-05 21:00", 360)], nov)!;
    expect(d.summary.highlight).toMatchObject({ type: "crossed", kind: "hours", value: 500, date: "2026-11-05", stream: { id: "hundredth" } });
  });
  it("a month with nothing to highlight has no highlight, and the longest session is in the summary whether or not the records card shows", () => {
    expect(doc(spaced(3, "2026-11-19"), nov)!.summary.highlight).toBeNull();
    const d = doc([...spaced(3), rec("long", "2026-03-20 21:00", 240)])!;
    expect(d.records).toBeNull();
    expect(d.summary.longest).toMatchObject({ id: "long", minutes: 240 });
  });
  it("channel block, period block and the Twitch link", () => {
    const d = doc(spaced(1), year, { displayName: "澪Rei", title: "Rei Ch.", twitch: { login: "rei", coveredFrom: "2026-10-01", accountKnown: true } })!;
    expect(d.channel).toEqual({ id: CH, name: "Rei Ch.", avatar: null, group: null, displayName: "澪Rei", twitchUrl: "https://www.twitch.tv/rei" });
    expect(d.period).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-12-31", tz: "Asia/Taipei", state: "frozen" });
    expect([d.version, d.generated_at]).toEqual(["1.0.0", "2027-01-03T20:40:00.000Z"]);
    expect(doc(spaced(1), year, { twitch: { login: "rei", coveredFrom: null, accountKnown: true } })!.channel.twitchUrl).toBeNull();
    expect(doc(spaced(1), year, { twitch: { login: null, coveredFrom: "2026-10-01", accountKnown: true } })!.channel.twitchUrl).toBeNull();
  });
  it("an open period says so, and the channel's avatar and group are carried over", () => {
    const d = doc(spaced(1), { period: year.period, state: "open" }, { avatar: "https://yt3.ggpht.com/a", group: "箱箱" })!;
    expect(d.period.state).toBe("open");
    expect(d.channel).toMatchObject({ avatar: "https://yt3.ggpht.com/a", group: "箱箱" });
  });
});

describe("computeChannelMetrics", () => {
  it("has an entry for every target, null where the period has no session", () => {
    const m = metricsOf([rec("x", "2026-11-10 21:00", 120)], {}, [year, oct, nov]);
    expect([...m.keys()]).toEqual(["2026", "2026-10", "2026-11"]);
    expect([m.get("2026") === null, m.get("2026-10"), m.get("2026-11") === null]).toEqual([false, null, false]);
    expect(m.get("2026-11")!.target).toBe(nov);
  });
  it("is null for every target when the channel has no live record", () => {
    const m = metricsOf([rec("short", "2026-11-10 21:00", 5), rec("bad", "2026-11-11 21:00", 1500)], {}, [year, nov]);
    expect([...m]).toEqual([["2026", null], ["2026-11", null]]);
    expect([...metricsOf([], {}, [year])]).toEqual([["2026", null]]);
  });
  it("counts premieres and lists anomalies only in the period they started in", () => {
    const mv = (id: string, start: string) => rec(id, start, 10, { title: "【MV】新曲" });
    const records = [
      rec("live-oct", "2026-10-02 21:00", 120), rec("live-nov", "2026-11-02 21:00", 120),
      mv("mv-oct", "2026-10-15 20:00"), mv("mv-nov", "2026-11-15 20:00"), mv("mv-nov-2", "2026-11-16 20:00"),
      rec("bad-oct", "2026-10-20 00:00", 1500), rec("bad-nov", "2026-11-20 00:00", 1500),
    ];
    const m = metricsOf(records, {}, [year, oct, nov]);
    expect([...m.values()].map((x) => [x!.totals.premieres, x!.anomalies])).toEqual([
      [3, ["bad-oct", "bad-nov"]], [1, ["bad-oct"]], [2, ["bad-nov"]],
    ]);
  });
  it("coverage and lifetime start from the channel's whole history, not from the period's first session", () => {
    const m = metricsOf([rec("old", "2025-06-01 21:00", 120), ...spaced(12)]).get("2026")!;
    expect(m.coverage.youtube.from).toBe("2026-01-01");
    expect([m.lifetime.since, m.lifetime.sessions]).toEqual(["2025-06-01", 13]);
    expect(metricsOf(spaced(12)).get("2026")!.coverage.youtube.from).toBe("2026-03-01");
  });
  it("the archetype and the platform split use the window; everything else uses the whole period", () => {
    const before = titled(spaced(40), "歌回"); // 2026-03-01 to 2026-05-18, before the Twitch consent
    const m = metricsOf([...before, ...daily(30, "2026-10-01")], consent("2026-10-01"), [year], "2026-12-06").get("2026")!;
    const window = { from: "2026-10-01", to: "2026-12-06" };
    expect(m.archetype).toMatchObject({ window, evidence: { sessions: 30 }, flavor: "karaoke" }); // 40 of 70 sessions are karaoke: judged on the whole period
    expect(m.platforms).toMatchObject({ window, youtube: { sessions: 30 }, twitch: { sessions: 0 } });
    expect(m.totals).toMatchObject({ sessions: 70, karaokeSessions: 40 });
    expect(m.totals.byPlatform.youtube.sessions).toBe(70);
    expect(m.rhythm.byWeekday.reduce((sum, n) => sum + n, 0)).toBe(70);
    expect(m.coverage).toEqual({ youtube: { from: "2026-03-01" }, twitch: { from: "2026-10-01" }, twitchAccountNotCovered: false });
  });
  it("a month has no archetype and no badges, even in a month that earned a debut", () => {
    const m = metricsOf(daily(30, "2026-11-01"), { milestones: [{ type: "debut", date: "2026-11-05" }] }, [nov]).get("2026-11")!;
    expect(m.milestones).toHaveLength(1);
    expect([m.archetype, m.badges]).toEqual([null, []]);
  });
});

describe("the archetype window", () => {
  it("a Twitch consent dated after the period ended neither empties the window nor shows Twitch coverage (R12)", () => {
    const d = doc(spaced(30), year, consent("2027-01-15"))!; // 30 sessions over 58 days
    expect(d.cards).toContain("archetype");
    expect(d.archetype).toMatchObject({ window: { from: "2026-03-01", to: "2026-12-31" }, evidence: { sessions: 30 } });
    expect(d.coverage).toEqual({ youtube: { from: "2026-03-01" }, twitch: null, twitchAccountNotCovered: true });
  });
  it("every other consent date gives the window the period, the first session and the consent give", () => {
    const window = (extra: Partial<ChannelRecapInput>) => doc(spaced(30), year, extra)!.archetype!.window;
    expect(window({})).toEqual({ from: "2026-03-01", to: "2026-12-31" });
    expect(window(consent("2025-10-01"))).toEqual({ from: "2026-03-01", to: "2026-12-31" }); // before the first session
    expect(window(consent("2026-03-15"))).toEqual({ from: "2026-03-15", to: "2026-12-31" }); // inside the period
    expect(metricsOf(spaced(30), {}, [year], "2026-12-06").get("2026")!.archetype!.window).toEqual({ from: "2026-03-01", to: "2026-12-06" }); // the cutoff
  });
});

describe("overrides", () => {
  const overridden = (channels: Record<string, unknown>, records: RecapRecord[]) =>
    computeChannelDocuments(channelInput(records), [year], { ...ctx, overrides: parseRecapOverrides({ excludeVideos: [], forceKind: {}, channels }) }).get("2026")!.document;
  const show = titled(spaced(10), "【早安實驗】雜談");

  it("an archetype override of off drops the card, for its own channel only", () => {
    expect(overridden({ [CH]: { archetype: "off" } }, spaced(30)).cards).not.toContain("archetype");
    expect(overridden({ [CH2]: { archetype: "off" } }, spaced(30)).cards).toContain("archetype");
  });
  it("a label override and a flavor override reach the archetype", () => {
    expect(overridden({ [CH]: { archetype: { time: "night" }, karaokeFlavor: true } }, spaced(30)).archetype)
      .toMatchObject({ time: "night", flavor: "karaoke", overridden: true });
  });
  it("excluded series tags are not counted as shows", () => {
    expect(overridden({}, show).cards).toContain("series");
    expect(overridden({ [CH]: { excludeSeriesTags: ["早安實驗"] } }, show).cards).not.toContain("series");
  });
  it("lists anomalies and applies record overrides", () => {
    const out = computeChannelDocuments(channelInput([rec("bad", "2026-03-01 00:00", 1500), rec("ok", "2026-03-03 21:00", 120), rec("gone", "2026-03-04 21:00", 120)]), [year],
      { ...ctx, overrides: parseRecapOverrides({ excludeVideos: ["gone"], forceKind: {}, channels: {} }) }).get("2026")!;
    expect(out.anomalies).toEqual(["bad"]);
    expect(out.document.totals.sessions).toBe(1);
  });
});

describe("renderPublicDocument", () => {
  it("hidden cards leave no data behind, in the summary either", () => {
    const d = doc(spaced(20))!;
    const r = renderPublicDocument(d, ["records", "bookends", "archetype", "cover"]);
    expect(r.cards).toEqual(["cover", "totals", "rhythm", "calendar", "summary"]);
    expect([r.records, r.first, r.last, r.archetype, r.summary.longest]).toEqual([null, null, null, null, null]);
    expect(d.records).not.toBeNull(); // the input is not mutated
    const withHighlight = doc([...daily(99, "2026-07-01"), rec("hundredth", "2026-11-05 21:00", 60)], nov)!;
    expect(renderPublicDocument(withHighlight, ["milestones"]).summary.highlight).toBeNull();
  });

  it("ignores the cards that cannot be hidden, and the cards the document does not have", () => {
    const rich = richYear();
    expect(renderPublicDocument(rich, ["cover", "totals", "summary"])).toEqual(rich);
    expect(renderPublicDocument(rich, [])).toEqual(rich);
    const plain = doc(spaced(20))!;
    expect(renderPublicDocument(plain, ["songs", "growth", "series", "platforms", "milestones", "badges"])).toEqual(plain);
  });

  it("hiding the records card takes the longest session out of the summary, even from a document that never had the card", () => {
    const nine = doc(spaced(9))!;
    expect(nine.cards).not.toContain("records");
    expect(nine.summary.longest).not.toBeNull();
    expect(renderPublicDocument(nine, ["records"]).summary.longest).toBeNull();
  });

  it("each hideable card takes its own blocks and the badges that copy them with it, and nothing else", () => {
    const rich = richYear(); // its badges: streak, marathon, debut
    const blocks: [CardId, (keyof RecapDocument)[], BadgeId[]][] = [
      ["rhythm", ["rhythm"], []], ["calendar", ["calendar"], ["streak"]], ["records", ["records"], ["marathon"]],
      ["bookends", ["first", "last"], []], ["series", ["content"], []], ["songs", ["songs"], []], ["platforms", ["platforms"], []],
      ["milestones", ["milestones", "lifetime"], ["anniversary", "debut", "lifetimeSessions", "lifetimeHours"]],
      ["growth", ["growth"], []], ["archetype", ["archetype"], []], ["badges", ["badges"], []],
    ];
    expect(blocks.map(([card]) => card)).toEqual([...HIDEABLE_CARDS]);
    for (const [card, owned, badgesWithIt] of blocks) {
      expect(renderPublicDocument(rich, [card]), card).toEqual({
        ...rich,
        badges: rich.badges!.filter((badge) => !badgesWithIt.includes(badge.id)),
        ...Object.fromEntries(owned.map((key) => [key, null])),
        cards: rich.cards.filter((id) => id !== card),
        summary: { longest: card === "records" ? null : rich.summary.longest, highlight: card === "milestones" ? null : rich.summary.highlight },
      });
    }
  });

  it("with every card hidden, no session, title or link is left anywhere in the document", () => {
    const rich = richYear();
    const r = renderPublicDocument(rich, HIDEABLE_CARDS);
    expect(r.cards).toEqual(["cover", "totals", "summary"]);
    expect(r.summary).toEqual({ longest: null, highlight: null });
    expect([r.channel, r.period, r.coverage, r.totals]).toEqual([rich.channel, rich.period, rich.coverage, rich.totals]);
    expect(JSON.stringify(r)).not.toMatch(/youtube\.com|ytimg|早安實驗|yt\d|tw\d/);
  });

  it("does not change the document it is given", () => {
    const rich = richYear();
    const before = structuredClone(rich);
    renderPublicDocument(rich, HIDEABLE_CARDS);
    expect(rich).toEqual(before);
  });
});

describe("renderPublicDocument and the badges (R13)", () => {
  // renderPublicDocument only reads the document, so one that lists all eleven badges need not be a real one.
  const withEveryBadge = (): RecapDocument => ({ ...richYear(), badges: allBadges });
  const badgesAfterHiding = (document: RecapDocument, ...hidden: CardId[]) => renderPublicDocument(document, hidden).badges?.map((badge) => badge.id);
  const marathonOnly = () => doc([...spaced(8), rec("long", "2026-03-20 12:00", 12 * 60)])!;
  const streakOnly = () => doc(daily(7, "2026-03-01"))!;

  it("a badge that copies the block of a hidden card goes with the card, and the others stay in order", () => {
    const d = withEveryBadge();
    expect(badgesAfterHiding(d, "calendar")).toEqual(["hours", "activeDays", "marathon", "karaoke", "dualPlatform", "anniversary", "newYear", "debut", "lifetimeSessions", "lifetimeHours"]);
    expect(badgesAfterHiding(d, "records")).toEqual(["hours", "activeDays", "streak", "karaoke", "dualPlatform", "anniversary", "newYear", "debut", "lifetimeSessions", "lifetimeHours"]);
    expect(badgesAfterHiding(d, "milestones")).toEqual(["hours", "activeDays", "streak", "marathon", "karaoke", "dualPlatform", "newYear"]);
    // The five that stay copy the totals, which cannot be hidden, or nothing at all.
    const left = renderPublicDocument(d, ["calendar", "records", "milestones"]);
    expect(left.badges).toEqual(allBadges.filter((badge) => ["hours", "activeDays", "karaoke", "dualPlatform", "newYear"].includes(badge.id)));
    expect(left.cards).toContain("badges");
  });

  it("hiding any other card leaves every badge", () => {
    const others = HIDEABLE_CARDS.filter((card) => !["calendar", "records", "milestones", "badges"].includes(card));
    expect(renderPublicDocument(withEveryBadge(), others).badges).toEqual(allBadges);
  });

  it("drops a badge whose id it does not know, since nothing says which card it copies, even with no card hidden", () => {
    const unknown: Badge = { id: "mystery" as BadgeId, tier: 1, value: 1, from: null, to: null };
    const hours = allBadges[0]!;
    expect(renderPublicDocument({ ...withEveryBadge(), badges: [hours, unknown] }, []).badges).toEqual([hours]);
    const alone = renderPublicDocument({ ...withEveryBadge(), badges: [unknown] }, []);
    expect([alone.badges, alone.cards.includes("badges")]).toEqual([null, false]);
  });

  it("hiding a card whose badges were not earned changes nothing", () => {
    const marathon = marathonOnly();
    expect(marathon.badges!.map((badge) => badge.id)).toEqual(["marathon"]);
    expect(renderPublicDocument(marathon, ["calendar", "milestones"])).toEqual(marathon);
    const streak = streakOnly();
    expect(streak.badges!.map((badge) => badge.id)).toEqual(["streak"]);
    const kept = renderPublicDocument(streak, ["records", "milestones"]);
    expect([kept.badges, kept.cards]).toEqual([streak.badges, streak.cards]);
  });

  it("when every earned badge is dropped, the badges card and block go too, as when none is earned", () => {
    const marathon = marathonOnly();
    expect(marathon.cards).toEqual(["cover", "totals", "bookends", "badges", "summary"]);
    const r = renderPublicDocument(marathon, ["records"]);
    expect(r.cards).toEqual(["cover", "totals", "bookends", "summary"]);
    expect(r.badges).toBeNull();
    // The same through a year that earned three badges, each from a card the VTuber can hide.
    const rich = richYear();
    expect(rich.badges!.map((badge) => badge.id)).toEqual(["streak", "marathon", "debut"]);
    const none = renderPublicDocument(rich, ["calendar", "records", "milestones"]);
    expect([none.badges, none.cards.includes("badges")]).toEqual([null, false]);
    const one = renderPublicDocument(rich, ["calendar", "records"]);
    expect([one.badges!.map((badge) => badge.id), one.cards.includes("badges")]).toEqual([["debut"], true]);
  });

  it("does not change the document it is given", () => {
    for (const d of [withEveryBadge(), marathonOnly()]) {
      const before = structuredClone(d);
      renderPublicDocument(d, ["calendar", "records", "milestones"]);
      expect(d).toEqual(before);
    }
  });
});

describe("sampleDocument", () => {
  it("is 12 two-hour sessions two days apart from the period's first day, generated at NOW", () => {
    for (const target of [year, nov]) {
      const d = sampleDocument(target);
      expect(d.totals).toMatchObject({ sessions: 12, minutes: 1440 });
      expect(d.first!.start).toBe(new Date(tpe(`${target.period.from} 21:00`)).toISOString());
      expect(d.last!.start).toBe(new Date(tpe(`${addDays(target.period.from, 22)} 21:00`)).toISOString());
      expect(d.cards).toContain("records");
      expect([d.generated_at, d.period.state, d.channel.id, d.channel.displayName]).toEqual([NOW, "frozen", CH, "汐月ミナ"]);
    }
    expect(sampleDocument({ period: nov.period, state: "open" }, CH2, "澪Rei")).toMatchObject({ period: { state: "open" }, channel: { id: CH2, displayName: "澪Rei" } });
  });
});
