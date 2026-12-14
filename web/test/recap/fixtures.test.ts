import { describe, expect, it } from "vitest";
import { BOTH_SEGMENT_MIN_SHARE, TYPICAL_START_MIN_SHARE } from "@/lib/recap/config";
import { taipeiDate } from "@/lib/recap/format";
import type { BadgeId, RecapDocument } from "@/lib/recap/types";
import { RULES, partialYearDocument, partialYearIndex, recapIndex, yearDebutDocument, yearDocument, yearEdgeDocument } from "../fixtures/recap";

// The three other years of the fictional 汐月ミナ: her year at the edges of what the year's cards draw and a debut year (release 2, Task 1), and her
// year as it is published early, counted to 11/30. Each is the 2026 recap (`yearDocument`) with the changes that the plan lists, and every expected
// value below is written out by hand from that list.
// The edge year follows the Worker's rules wherever a label is derived from numbers that the document carries (what a hidden card takes with
// it, a badge's tier, what 全天候 means, which thresholds exist), so that its labels and its numbers agree. Its blocks do not add up with each
// other in other ways (its totals count 400 sessions, the months of its calendar 170): a view reads its own block.

/** Each of these blocks of `doc` is the year's: the document has changed none of them. */
function expectAsInTheYear(doc: RecapDocument, keys: (keyof RecapDocument)[]) {
  const year = yearDocument();
  for (const key of keys) expect(doc[key], key).toEqual(year[key]);
}

describe("the year at its edges", () => {
  it("is a year whose records card is hidden, covered from 2/1, with a 同時 segment, an allday karaoke archetype and eight badges", () => {
    const doc = yearEdgeDocument();
    const year = yearDocument();

    // The VTuber hid the records card, so it is not listed, has no block, and takes with it what the summary copies from it: the longest stream.
    expect(doc.cards).toEqual(["cover", "totals", "rhythm", "calendar", "bookends", "series", "platforms", "milestones", "archetype", "badges", "summary"]);
    expect(doc.records).toBeNull();
    expect(doc.summary).toEqual({ longest: null, highlight: null });

    // YouTube is covered from 2/1, so January has no minute and no session, and the other eleven months are the year's. The first stream is the
    // first of the covered days that has one, 2/2.
    expect(doc.coverage).toEqual({ youtube: { from: "2026-02-01" }, twitch: { from: "2026-10-01" }, twitchAccountNotCovered: false });
    expect(doc.calendar!.dayMinutes).toHaveLength(365);
    expect(doc.calendar).toEqual({
      ...year.calendar,
      dayMinutes: [...Array<number>(31).fill(0), ...year.calendar!.dayMinutes.slice(31)],
      byMonth: [[0, 0], ...year.calendar!.byMonth!.slice(1)],
    });
    expect(doc.first!.platform).toBe("youtube");
    expect(taipeiDate(doc.first!.start)).toBe("2026-02-02");

    // The year's 1,620 hours in 400 sessions on 157 days (the year's 168 less January's 11), 360 of the sessions on YouTube and 40 on Twitch,
    // with 600 minutes live on both platforms. The active days are the days of the calendar with a minute, and the platforms add up to the totals:
    // their sessions, and their minutes less the time that is counted on both.
    expect(doc.totals).toEqual({
      ...year.totals, sessions: 400, minutes: 97200, activeDays: 157,
      byPlatform: { youtube: { sessions: 360, minutes: 94020 }, twitch: { sessions: 40, minutes: 3780 }, bothMinutes: 600 },
    });
    expect(doc.calendar!.dayMinutes.filter((minutes) => minutes > 0)).toHaveLength(doc.totals.activeDays);
    const { byPlatform } = doc.totals;
    expect(byPlatform.youtube.sessions + byPlatform.twitch.sessions).toBe(doc.totals.sessions);
    expect(byPlatform.youtube.minutes + byPlatform.twitch.minutes - byPlatform.bothMinutes).toBe(doc.totals.minutes);

    // The platforms card holds Twitch's numbers whole, since its data starts where the window does, and the 600 minutes on both are 7% of the time
    // that either is live.
    expect(doc.platforms).toEqual({ ...year.platforms, twitch: { sessions: 40, minutes: 3780 }, bothMinutes: 600 });
    expect(doc.platforms!.twitch).toEqual(byPlatform.twitch);
    const { youtube, twitch, bothMinutes } = doc.platforms!;
    expect(bothMinutes / (youtube.minutes + twitch.minutes - bothMinutes)).toBeGreaterThanOrEqual(BOTH_SEGMENT_MIN_SHARE);

    // The typical start is the start of too few sessions for the headline to name it: 48 of the 400, which is a share of 0.12.
    expect(doc.rhythm).toEqual({ ...year.rhythm, typicalStart: { time: "21:00", sessions: 48, share: 0.12 } });
    const { typicalStart } = doc.rhythm!;
    expect(typicalStart.sessions / doc.totals.sessions).toBeCloseTo(typicalStart.share, 10);
    expect(typicalStart.share).toBeLessThan(TYPICAL_START_MIN_SHARE);

    // A show whose name takes 24 characters, with a short one beside it, and five Twitch categories, one of them 35 characters long.
    const [longShow, shortShow] = doc.content!.series;
    expect(longShow).toEqual({ tag: "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！", sessions: 30 });
    expect([...longShow!.tag]).toHaveLength(24);
    expect(shortShow).toEqual({ tag: "早安", sessions: 2 });
    expect(doc.content!.series).toHaveLength(2);
    expect(doc.content!.twitchCategories).toEqual([
      { name: "Just Chatting", sessions: 10, minutes: 2400 },
      { name: "VALORANT", sessions: 5, minutes: 900 },
      { name: "Grand Theft Auto V: Roleplay Server", sessions: 2, minutes: 240 },
      { name: "Art", sessions: 1, minutes: 180 },
      { name: "Music", sessions: 1, minutes: 60 },
    ]);
    expect([...doc.content!.twitchCategories[2]!.name]).toHaveLength(35);
    expect(doc.content!.twitchOtherMinutes).toBe(120);

    // The 3rd anniversary, on a day that no stream marks, and the thresholds that the career crossed (300 and 500 sessions, 1,000 hours), each a
    // threshold of the rules and each on a YouTube stream of its day.
    expect(doc.milestones).toEqual([{ type: "anniversary", date: "2026-08-20", years: 3, stream: null }]);
    const { crossed, ...career } = doc.lifetime!;
    expect(career).toEqual({ since: "2023-08-20", sessions: 562, minutes: 97200 });
    expect(crossed.map(({ kind, value, date }) => [kind, value, date])).toEqual([
      ["sessions", 300, "2026-04-02"], ["hours", 1000, "2026-06-01"], ["sessions", 500, "2026-11-24"],
    ]);
    for (const { kind, value, date, stream } of crossed) {
      expect(RULES.lifetime[kind], `${value} ${kind}`).toContain(value);
      expect(stream.platform).toBe("youtube");
      expect(taipeiDate(stream.start)).toBe(date);
    }
    expect(crossed[2]).toEqual(year.lifetime!.crossed[0]);

    // 全天候 × 高頻 with the karaoke flavour (which only an override of the operator gives, with 62 of 400 sessions karaoke), judged from 3/15.
    // 全天候 is what a channel is called when no band reaches its threshold, and 高頻 is a weekly average that reaches the rules' high cadence:
    // 263 sessions over the 292 days of the window are 6.3 a week.
    expect(doc.archetype).toEqual({
      ...year.archetype,
      time: "allday", cadence: "high", flavor: "karaoke", window: { from: "2026-03-15", to: "2026-12-31" },
      evidence: { shares: { morning: 0.12, afternoon: 0.3, prime: 0.33, night: 0.25 }, sessions: 263, sessionsPerWeek: 6.3 },
    });
    const { evidence, rules, window: span } = doc.archetype!;
    for (const band of ["morning", "afternoon", "prime", "night"] as const) expect(evidence.shares[band], band).toBeLessThan(rules.time[band]);
    expect(Object.values(evidence.shares).reduce((total, share) => total + share, 0)).toBeCloseTo(1, 10);
    const windowDays = (Date.parse(span.to) - Date.parse(span.from)) / 86_400_000 + 1;
    expect(windowDays).toBe(292);
    expect(Math.round((evidence.sessions / (windowDays / 7)) * 100) / 100).toBe(evidence.sessionsPerWeek);
    expect(evidence.sessionsPerWeek).toBeGreaterThanOrEqual(rules.cadence.high);

    // Eight badges, in the Worker's order, none of them the marathon, which went with the records card. A tier is how many thresholds of the rules the
    // value has reached, and a lifetime badge's is the place in the rules' list of the highest threshold of its kind that the career crossed.
    expect(doc.badges).toEqual([
      { id: "hours", tier: 2, value: 1620, from: null, to: null },
      { id: "activeDays", tier: 1, value: 157, from: null, to: null },
      { id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" },
      { id: "karaoke", tier: 1, value: 62, from: null, to: null },
      { id: "dualPlatform", tier: 1, value: 40, from: null, to: null },
      { id: "newYear", tier: 1, value: null, from: null, to: null },
      { id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" },
      { id: "lifetimeHours", tier: 2, value: 1000, from: "2026-06-01", to: "2026-06-01" },
    ]);
    const badge = (id: BadgeId) => doc.badges!.find((entry) => entry.id === id)!;
    expect(badge("hours").value).toBe(Math.floor(doc.totals.minutes / 60));
    expect(badge("activeDays").value).toBe(doc.totals.activeDays);
    expect(badge("dualPlatform").value).toBe(Math.min(byPlatform.youtube.sessions, byPlatform.twitch.sessions));
    expect(badge("dualPlatform").value).toBeGreaterThanOrEqual(RULES.badges.dualPlatformSessions);

    expectAsInTheYear(doc, ["version", "generated_at", "period", "channel", "last", "songs", "growth"]);
  });
});

describe("the debut year", () => {
  it("is a debut year with no archetype and no platforms card, and Twitch categories but no shows", () => {
    const doc = yearDebutDocument();

    // The platforms and archetype cards are not listed and have no block.
    expect(doc.cards).toEqual(["cover", "totals", "rhythm", "calendar", "records", "bookends", "series", "milestones", "badges", "summary"]);
    expect(doc.platforms).toBeNull();
    expect(doc.archetype).toBeNull();

    // The debut on 8/20 with its stream, and the 70 streams since, none of which crossed a threshold.
    expect(doc.milestones).toEqual([{
      type: "debut", date: "2026-08-20", years: 0,
      stream: {
        id: "minaDebut01", platform: "youtube", title: "【初配信】はじめまして！", start: "2026-08-20T12:00:00Z", end: "2026-08-20T13:30:00Z", minutes: 90,
        url: "https://www.youtube.com/watch?v=minaDebut01", thumbnail: "https://i.ytimg.com/vi/minaDebut01/hqdefault.jpg",
      },
    }]);
    expect(doc.lifetime).toEqual({ since: "2026-08-20", sessions: 70, minutes: 12000, crossed: [] });

    // Her first stream of the year is the one that she debuted on.
    expect(doc.first).toEqual(doc.milestones![0]!.stream);

    // No show, and three Twitch categories with no time left over for an 「其他」.
    expect(doc.content).toEqual({
      series: [],
      twitchCategories: [
        { name: "Just Chatting", sessions: 5, minutes: 1200 },
        { name: "Minecraft", sessions: 3, minutes: 600 },
        { name: "VALORANT", sessions: 2, minutes: 300 },
      ],
      twitchOtherMinutes: 0,
    });

    // The debut and the new year, in the Worker's order: its list of badges has newYear before debut (`badgesOf`, worker/src/recap/labels.ts).
    expect(doc.badges).toEqual([
      { id: "newYear", tier: 1, value: null, from: null, to: null },
      { id: "debut", tier: 1, value: null, from: "2026-08-20", to: "2026-08-20" },
    ]);

    expectAsInTheYear(doc, ["version", "generated_at", "period", "channel", "coverage", "totals", "rhythm", "calendar", "records", "last", "songs", "growth", "summary"]);
  });
});

// The year as it is published early, counted to 11/30 (the early year): the 2026 recap (`yearDocument`) without December. Its numbers are still the
// whole year's, so what is pinned here is what it says about where it stops.

/** Every date that a document holds, in Taipei: the days it writes as dates, and the day that each of its instants falls on. */
function datesIn(value: unknown): string[] {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return [value];
    return /^\d{4}-\d{2}-\d{2}T/.test(value) ? [taipeiDate(value)] : [];
  }
  if (Array.isArray(value)) return value.flatMap(datesIn);
  if (typeof value === "object" && value !== null) return Object.values(value).flatMap(datesIn);
  return [];
}

/** The dates that a document counts: every date it holds but the day it was generated, which says when it was written and not what it covers. */
const countedDates = (doc: RecapDocument): string[] => datesIn({ ...doc, generated_at: null });

describe("the year counted to 11/30", () => {
  it("is the year without December: open, to 11/30, with 334 days over eleven months, and its last stream on 11/29", () => {
    const doc = partialYearDocument();
    const year = yearDocument();

    expect(doc.generated_at).toBe("2026-12-14T04:00:00Z");
    expect(doc.period).toEqual({ id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30", tz: "Asia/Taipei", state: "open" });

    // The calendar keeps the days of 1/1 to 11/30 and the counts of the first eleven months; the streak is in March.
    expect(doc.calendar!.dayMinutes).toHaveLength(334);
    expect(doc.calendar!.dayMinutes).toEqual(year.calendar!.dayMinutes.slice(0, 334));
    expect(doc.calendar!.byMonth).toHaveLength(11);
    expect(doc.calendar!.byMonth).toEqual(year.calendar!.byMonth!.slice(0, 11));
    expect(doc.calendar!.streak).toEqual(year.calendar!.streak);

    // Her last stream is on 11/29, in the evening, and not the year's 跨年 stream on Twitch.
    expect(doc.last).toEqual({
      id: "minaLast011", platform: "youtube", title: "【雜談】十一月的最後一場", start: "2026-11-29T12:00:00Z", end: "2026-11-29T14:12:00Z", minutes: 132,
      url: "https://www.youtube.com/watch?v=minaLast011", thumbnail: "https://i.ytimg.com/vi/minaLast011/hqdefault.jpg",
    });
    expect(taipeiDate(doc.last!.start)).toBe("2026-11-29");

    // The windows of the platforms and of the archetype end where the numbers do, and start where they did.
    expect(doc.platforms).toEqual({ ...year.platforms, window: { from: "2026-10-01", to: "2026-11-30" } });
    expect(doc.archetype).toEqual({ ...year.archetype, window: { from: "2026-10-01", to: "2026-11-30" } });

    expectAsInTheYear(doc, ["version", "channel", "cards", "coverage", "totals", "rhythm", "records", "first", "content", "songs", "milestones", "lifetime", "growth", "badges", "summary"]);
  });

  // The whole year's document has dates in December (its last stream, the windows of its platforms and of its archetype), so the scan can tell the two apart.
  it("holds no date after 11/30, except the day it was generated", () => {
    const dates = countedDates(partialYearDocument());
    expect(dates.length).toBeGreaterThan(20);
    expect(dates.filter((date) => date > "2026-11-30")).toEqual([]);
    expect(countedDates(yearDocument()).filter((date) => date > "2026-11-30")).not.toEqual([]);
  });
});

describe("the index while the year is counted to 11/30", () => {
  it("lists the year first, to 11/30 and published on 12/14, then November and October, and no December, in an index written on 12/14", () => {
    const whole = recapIndex();
    const index = partialYearIndex();
    expect(index.periods.map(({ id, kind, from, to }) => [id, kind, from, to])).toEqual([
      ["2026", "year", "2026-01-01", "2026-11-30"],
      ["2026-11", "month", "2026-11-01", "2026-11-30"],
      ["2026-10", "month", "2026-10-01", "2026-10-31"],
    ]);
    // Everything else is the index of the whole year's: it was written on 12/14, the year differs by its end and by the day it went out, and the
    // months keep their dates.
    expect(index).toEqual({
      ...whole,
      generated_at: "2026-12-14T04:00:00Z",
      periods: [{ ...whole.periods[0]!, to: "2026-11-30", publishedAt: "2026-12-14T04:00:00Z" }, ...whole.periods.slice(2)],
    });
  });
});
