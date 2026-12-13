import { describe, expect, it, vi } from "vitest";
import { formatHours1 } from "@/lib/recap/format";
import { platformsView } from "@/lib/recap/views/content";
import type { Archetype } from "@/lib/recap/types";
import { MONTH_TITLES, bandPercents, bandsStreamed, monthTitle, titleOf, yearTitle } from "@/lib/recap/views/title";
import { monthDocument, recapContext, twitch, yearDebutDocument, yearDocument, yearEdgeDocument, youtube } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";
import { plain, type Plain } from "./untitled-month";

// Every expected string is written out by hand from spec §9.1, so a test never repeats the code it checks. Dates and clocks are
// Asia/Taipei (UTC+8); every instant below is written in UTC. 2026-11-01 is a Sunday, so the full weeks of November, Monday to
// Sunday, are 11/2 to 11/8, 11/9 to 11/15, 11/16 to 11/22 and 11/23 to 11/29. 11/7 is a Saturday and 11/9 a Monday.

/** What each case below changes of `plain()`, the month of untitled-month.ts. */
type Change = (doc: Plain) => void;

/** A stream that starts at 11:00 on 11/10 (03:00 UTC) and ends at this UTC time of the same day, so that its length is the time between. */
const longestEnding = (end: string) => youtube("l", "x", "2026-11-10T03:00:00Z", `2026-11-10T${end}:00Z`);
/** A stream that starts at 21:00 on 11/21 and ends at this UTC instant, so that its lateness is the hours from the noon of 11/21. */
const signedOffAt = (end: string) => twitch("s", "x", "2026-11-21T13:00:00Z", end);

/** What each case changes of `plain()`, by name, so that a case that needs two of them can say so. */
const WITH = {
  debut: (d) => { d.summary.highlight = { type: "debut", date: "2026-11-08", years: 0, stream: null }; },
  anniversary: (d) => { d.summary.highlight = { type: "anniversary", date: "2026-11-20", years: 3, stream: null }; },
  sessions500: (d) => { d.summary.highlight = monthDocument().summary.highlight; },
  hours2000: (d) => {
    d.summary.highlight = { type: "crossed", kind: "hours", value: 2000, date: "2026-11-03", stream: youtube("h", "x", "2026-11-03T12:00:00Z", "2026-11-03T14:00:00Z") };
  },
  streak14: (d) => { d.calendar.streak = { days: 14, from: "2026-11-03", to: "2026-11-16" }; },
  bothFor7Hours: (d) => { d.totals.byPlatform.bothMinutes = 420; },
  longest12Point4: (d) => { d.summary.longest = longestEnding("15:24"); },
  sixTenthsOnWeekends: (d) => { d.calendar.dayMinutes = Array.from({ length: 30 }, (_, i) => (i === 6 ? 360 : i === 8 ? 240 : 0)); },
  karaoke8of18: (d) => { d.totals.karaokeSessions = 8; },
  signOffAt0640: (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T22:40:00Z"); },
  days22: (d) => { d.totals.activeDays = 22; },
  hours4Point3: (d) => { d.totals.minutes = 4644; },
  longest8Point5: (d) => { d.summary.longest = longestEnding("11:30"); },
  signOffAt0240: (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T18:40:00Z"); },
  sessions8and20: (d) => { d.totals.byPlatform.youtube.sessions = 8; d.totals.byPlatform.twitch.sessions = 20; },
  signOffAt2330: (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T15:30:00Z"); },
  karaoke3: (d) => { d.totals.karaokeSessions = 3; },
  everyWeek: (d) => { d.calendar.dayMinutes[23] = 120; },
} satisfies Record<string, Change>;

const NOTHING_ELSE = { name: "隨性派", reason: "11 月開了 18 場" };

/** The title of the plain month with these changes made to it, in this order. */
function titleWith(...changes: Change[]) {
  const doc = plain();
  for (const change of changes) change(doc);
  return monthTitle(doc);
}

type Case = [label: string, change: Change, name: string, reason: string];

/** The spec's own example for each of the 18 titles, so that each is earned by one change to the plain month. */
const CASES: Case[] = [
  ["nothing else", (d) => d, "隨性派", "11 月開了 18 場"],
  ["a debut", WITH.debut, "初登場", "11/8 出道"],
  ["an anniversary", WITH.anniversary, "週年壽星", "11/20 出道 3 週年"],
  ["500 sessions crossed", WITH.sessions500, "500 場紀念", "11/24 是 timeline 上的第 500 場"],
  ["2,000 hours crossed", WITH.hours2000, "2,000 小時紀念", "11/3 在 timeline 上累計到 2,000 小時"],
  ["a 14-day streak", WITH.streak14, "天天見", "11/3 到 11/16 天天開台"],
  ["7 hours on both platforms at once", WITH.bothFor7Hours, "同步雙開", "YouTube 和 Twitch 同時開了 7 小時"],
  ["a 12.4-hour stream", WITH.longest12Point4, "耐久鐵人", "最長一場播了 12.4 小時"],
  ["six tenths on weekends", WITH.sixTenthsOnWeekends, "週末限定", "六成的時間在週末播"],
  ["8 karaoke of 18", WITH.karaoke8of18, "歌回擔當", "18 場裡有 8 場是歌回"],
  ["a sign-off at 6:40", WITH.signOffAt0640, "播到天亮", "最晚播到隔天清晨 6:40"],
  ["22 days", WITH.days22, "勤勞小蜜蜂", "11 月有 22 天開台"],
  ["4.3 hours a session", WITH.hours4Point3, "長台派", "平均一場播 4.3 小時"],
  ["an 8.5-hour stream", WITH.longest8Point5, "耐久選手", "最長一場播了 8.5 小時"],
  ["a sign-off at 2:40", WITH.signOffAt0240, "夜行性", "最晚播到隔天半夜 2:40"],
  ["8 and 20 sessions", WITH.sessions8and20, "雙棲", "YouTube 播了 8 場，Twitch 播了 20 場"],
  ["every sign-off before midnight", WITH.signOffAt2330, "準時下班", "每場都在半夜 12 點前收台"],
  ["3 karaoke", WITH.karaoke3, "愛唱歌", "11 月開了 3 場歌回"],
  ["every full week", WITH.everyWeek, "週週見", "11 月每週都有開台"],
];

/** Each threshold at its least and at its most: the least that earns the title, or the most that does not. */
const EDGES: Case[] = [
  ["a 13-day streak", (d) => { d.calendar.streak = { days: 13, from: "2026-11-03", to: "2026-11-15" }; }, "隨性派", "11 月開了 18 場"],
  ["60 minutes on both platforms at once", (d) => { d.totals.byPlatform.bothMinutes = 60; }, "同步雙開", "YouTube 和 Twitch 同時開了 1 小時"],
  ["59 minutes on both platforms at once", (d) => { d.totals.byPlatform.bothMinutes = 59; }, "隨性派", "11 月開了 18 場"],
  // A title is judged on the hours the recap prints, to one decimal: 717 minutes are printed 12.0 hours, 716 are printed 11.9.
  ["a 12-hour stream", (d) => { d.summary.longest = longestEnding("15:00"); }, "耐久鐵人", "最長一場播了 12.0 小時"],
  ["a stream of 717 minutes, printed as 12.0 hours", (d) => { d.summary.longest = longestEnding("14:57"); }, "耐久鐵人", "最長一場播了 12.0 小時"],
  ["a stream of 716 minutes, printed as 11.9 hours", (d) => { d.summary.longest = longestEnding("14:56"); }, "耐久選手", "最長一場播了 11.9 小時"],
  ["an 8-hour stream", (d) => { d.summary.longest = longestEnding("11:00"); }, "耐久選手", "最長一場播了 8.0 小時"],
  ["a stream of 477 minutes, printed as 8.0 hours", (d) => { d.summary.longest = longestEnding("10:57"); }, "耐久選手", "最長一場播了 8.0 小時"],
  ["a stream of 476 minutes, printed as 7.9 hours", (d) => { d.summary.longest = longestEnding("10:56"); }, "隨性派", "11 月開了 18 場"],
  ["354 of 600 minutes on weekends", (d) => {
    // 11/7 is a Saturday and 11/9 a Monday.
    d.calendar.dayMinutes = Array.from({ length: 30 }, (_, i) => (i === 6 ? 354 : i === 8 ? 246 : 0));
  }, "隨性派", "11 月開了 18 場"],
  ["400 of 600 minutes on a Saturday and a Sunday, 40 on each weekday", (d) => {
    // Monday 11/9 to Sunday 11/15: 40 minutes on each of the five weekdays, 150 on the Saturday and 250 on the Sunday.
    d.calendar.dayMinutes = new Array<number>(30).fill(0);
    [40, 40, 40, 40, 40, 150, 250].forEach((minutes, day) => { d.calendar.dayMinutes[8 + day] = minutes; });
  }, "週末限定", "七成的時間在週末播"],
  ["every minute on a Saturday and a Sunday", (d) => {
    // 11/7 is a Saturday and 11/8 a Sunday: a share of 100% is 「幾乎全部」, which is what a share of 95% or more is called.
    d.calendar.dayMinutes = Array.from({ length: 30 }, (_, i) => (i === 6 ? 360 : i === 7 ? 240 : 0));
  }, "週末限定", "幾乎全部的時間在週末播"],
  ["no stream on the two days of the partial weeks", (d) => {
    // 11/1 is a Sunday and 11/30 a Monday: each is alone in a week that is not wholly in the month, so neither week counts.
    d.calendar.dayMinutes = Array.from({ length: 30 }, (_, i) => (i === 0 || i === 29 ? 0 : 60));
  }, "週週見", "11 月每週都有開台"],
  ["8 karaoke of 20", (d) => { d.totals.sessions = 20; d.totals.karaokeSessions = 8; }, "歌回擔當", "20 場裡有 8 場是歌回"],
  ["7 karaoke of 20", (d) => { d.totals.sessions = 20; d.totals.karaokeSessions = 7; }, "愛唱歌", "11 月開了 7 場歌回"],
  ["a sign-off at 6:00 sharp", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T22:00:00Z"); }, "夜行性", "最晚播到隔天清晨 6 點"],
  ["a sign-off at 6:01", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T22:01:00Z"); }, "播到天亮", "最晚播到隔天清晨 6:01"],
  ["a sign-off at 2:00 sharp", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T18:00:00Z"); }, "隨性派", "11 月開了 18 場"],
  ["a sign-off at 2:01", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T18:01:00Z"); }, "夜行性", "最晚播到隔天半夜 2:01"],
  ["a sign-off at midnight sharp", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T16:00:00Z"); }, "準時下班", "每場都在半夜 12 點前收台"],
  ["a sign-off at 0:01", (d) => { d.records.latestSignOff = signedOffAt("2026-11-21T16:01:00Z"); }, "隨性派", "11 月開了 18 場"],
  ["20 days", (d) => { d.totals.activeDays = 20; }, "勤勞小蜜蜂", "11 月有 20 天開台"],
  ["19 days", (d) => { d.totals.activeDays = 19; }, "隨性派", "11 月開了 18 場"],
  ["4,320 minutes over 18 sessions", (d) => { d.totals.minutes = 4320; }, "長台派", "平均一場播 4.0 小時"],
  ["4,266 minutes over 18 sessions, an average of 237, printed as 4.0 hours", (d) => { d.totals.minutes = 4266; }, "長台派", "平均一場播 4.0 小時"],
  ["4,265 minutes over 18 sessions, an average a shade under 237, printed as 3.9 hours", (d) => { d.totals.minutes = 4265; }, "隨性派", "11 月開了 18 場"],
  ["3 and 3 sessions", (d) => { d.totals.byPlatform.youtube.sessions = 3; d.totals.byPlatform.twitch.sessions = 3; }, "雙棲", "YouTube 播了 3 場，Twitch 播了 3 場"],
  ["2 and 20 sessions", (d) => { d.totals.byPlatform.youtube.sessions = 2; d.totals.byPlatform.twitch.sessions = 20; }, "隨性派", "11 月開了 18 場"],
  ["20 and 2 sessions", (d) => { d.totals.byPlatform.youtube.sessions = 20; d.totals.byPlatform.twitch.sessions = 2; }, "隨性派", "11 月開了 18 場"],
];

describe("the title of a month", () => {
  it.each(CASES)("names a month with %s", (_label, change, name, reason) => {
    const doc = plain();
    change(doc);
    expect(monthTitle(doc)).toEqual({ name, reason });
  });

  it.each(EDGES)("names a month at the edge of a threshold with %s", (_label, change, name, reason) => {
    const doc = plain();
    change(doc);
    expect(monthTitle(doc)).toEqual({ name, reason });
  });

  it("names the fixture month 500 場紀念", () => {
    expect(monthTitle(monthDocument())).toEqual({ name: "500 場紀念", reason: "11/24 是 timeline 上的第 500 場" });
  });

  it("names the month by its period", () => {
    const doc = plain();
    WITH.days22(doc);
    doc.period = { ...doc.period, id: "2026-12", from: "2026-12-01", to: "2026-12-31" };
    expect(monthTitle(doc)).toEqual({ name: "勤勞小蜜蜂", reason: "12 月有 22 天開台" });
  });

  it("gives no title to a document that is a year's", () => {
    expect(monthTitle(yearDocument())).toBeNull();
  });
});

describe("the hours a title is judged on", () => {
  // The recap prints every hour to one decimal, and a reader must never see a number that meets a rule while the title says it does
  // not. So for every length the title and the printed number agree, whatever the rounding does to the minutes in between.
  const endingAfter = (minutes: number) => new Date(Date.parse("2026-11-10T03:00:00Z") + minutes * 60_000).toISOString();

  it("calls a longest stream 耐久鐵人 exactly when its printed hours reach 12, and 耐久選手 when they reach 8 and no more", () => {
    for (let minutes = 400; minutes <= 800; minutes++) {
      const doc = plain();
      doc.summary.longest = youtube("l", "x", "2026-11-10T03:00:00Z", endingAfter(minutes));
      const printed = Number(formatHours1(minutes));
      const name = monthTitle(doc)?.name;
      expect({ minutes, ironman: name === "耐久鐵人" }).toEqual({ minutes, ironman: printed >= 12 });
      expect({ minutes, marathon: name === "耐久選手" }).toEqual({ minutes, marathon: printed >= 8 && printed < 12 });
    }
  });

  it("calls an average 長台派 exactly when its printed hours reach 4", () => {
    for (let minutes = 3600; minutes <= 5400; minutes++) {
      const doc = plain();
      doc.totals.minutes = minutes; // over the 18 sessions of the plain month
      const printed = Number(formatHours1(minutes / 18));
      expect({ minutes, long: monthTitle(doc)?.name === "長台派" }).toEqual({ minutes, long: printed >= 4 });
    }
  });
});

describe("the first title a month earns wins", () => {
  it.each<[label: string, changes: Change[], name: string]>([
    ["a debut and a 14-day streak", [WITH.debut, WITH.streak14], "初登場"],
    ["a 500th session and a 14-day streak", [WITH.sessions500, WITH.streak14], "500 場紀念"],
    ["a 14-day streak and 22 days", [WITH.streak14, WITH.days22], "天天見"],
    ["22 days and 4.3 hours a session", [WITH.days22, WITH.hours4Point3], "勤勞小蜜蜂"],
    ["4.3 hours a session and an 8.5-hour stream", [WITH.hours4Point3, WITH.longest8Point5], "長台派"],
    ["an 8.5-hour stream and a sign-off at 2:40", [WITH.longest8Point5, WITH.signOffAt0240], "耐久選手"],
    ["a sign-off at 2:40 and 8 and 20 sessions", [WITH.signOffAt0240, WITH.sessions8and20], "夜行性"],
    ["8 and 20 sessions and a sign-off before midnight", [WITH.sessions8and20, WITH.signOffAt2330], "雙棲"],
    ["a sign-off before midnight and 3 karaoke", [WITH.signOffAt2330, WITH.karaoke3], "準時下班"],
    ["3 karaoke and every full week", [WITH.karaoke3, WITH.everyWeek], "愛唱歌"],
  ])("gives a month with %s the earlier title", (_label, changes, name) => {
    expect(titleWith(...changes)?.name).toBe(name);
  });
});

describe("a month that is not covered from its first day", () => {
  it("gets no title when it wins nothing else", () => {
    const doc = plain();
    doc.coverage.youtube.from = "2026-11-10";
    expect(monthTitle(doc)).toBeNull();
  });

  it("keeps the title it wins, and a month covered since before it began is 隨性派", () => {
    const winner = plain();
    winner.coverage.youtube.from = "2026-11-10";
    WITH.days22(winner);
    expect(monthTitle(winner)).toEqual({ name: "勤勞小蜜蜂", reason: "11 月有 22 天開台" });
    const early = plain();
    early.coverage.youtube.from = "2026-10-15";
    expect(monthTitle(early)).toEqual(NOTHING_ELSE);
  });
});

describe("a month with a block left out", () => {
  it("is not called 準時下班 with no records, nor with no latest sign-off", () => {
    // The sign-off at 23:30 is 準時下班 above. Without the records block, or without the sign-off in it, nothing says so.
    const noRecords = plain();
    WITH.signOffAt2330(noRecords);
    expect(monthTitle({ ...noRecords, records: null })).toEqual(NOTHING_ELSE);
    const noSignOff = plain();
    WITH.signOffAt2330(noSignOff);
    noSignOff.records.latestSignOff = null;
    expect(monthTitle(noSignOff)).toEqual(NOTHING_ELSE);
  });

  it.each([
    ["a sign-off at 6:40", WITH.signOffAt0640],
    ["a sign-off at 2:40", WITH.signOffAt0240],
  ])("has no sign-off to find %s in without the records", (_label, change) => {
    const doc = plain();
    change(doc);
    expect(monthTitle(doc)?.name).not.toBe("隨性派");
    expect(monthTitle({ ...doc, records: null })).toEqual(NOTHING_ELSE);
    doc.records.latestSignOff = null;
    expect(monthTitle(doc)).toEqual(NOTHING_ELSE);
  });

  it.each([
    ["a 14-day streak", WITH.streak14],
    ["six tenths on weekends", WITH.sixTenthsOnWeekends],
    ["every full week", WITH.everyWeek],
  ])("has no calendar to find %s in", (_label, change) => {
    const doc = plain();
    change(doc);
    expect(monthTitle(doc)?.name).not.toBe("隨性派");
    expect(monthTitle({ ...doc, calendar: null })).toEqual(NOTHING_ELSE);
  });

  it("finds no weekend share or full week in a calendar with no minutes", () => {
    const doc = plain();
    doc.calendar.dayMinutes = new Array<number>(30).fill(0);
    expect(monthTitle(doc)).toEqual(NOTHING_ELSE);
  });

  it("finds no full week in a calendar too short to hold one", () => {
    // A calendar of three days holds no Monday-to-Sunday week. A month with no week without a stream is not a month with a stream every week.
    const doc = plain();
    doc.calendar.dayMinutes = [60, 60, 60];
    expect(monthTitle(doc)).toEqual(NOTHING_ELSE);
  });

  it("finds no karaoke share and no average in a month with no sessions", () => {
    // Two karaoke sessions and 3,600 minutes over no sessions would be an infinite share and an endless average.
    const doc = plain();
    doc.totals.sessions = 0;
    expect(monthTitle(doc)?.name).toBe("隨性派");
  });

  it("reads the longest stream from the summary, which a month with no records still has", () => {
    // A month under five sessions has no records block, but its summary has the longest stream.
    const doc = plain();
    WITH.longest12Point4(doc);
    expect(monthTitle({ ...doc, records: null })).toEqual({ name: "耐久鐵人", reason: "最長一場播了 12.4 小時" });
  });

  it("finds no long stream where the summary has none, though the records block has one", () => {
    // The VTuber hid the records card: the summary's longest stream goes with it.
    const doc = plain();
    doc.records.longest = longestEnding("15:24");
    doc.summary.longest = null;
    expect(monthTitle(doc)).toEqual(NOTHING_ELSE);
  });
});

describe("the full weeks of a month that is made of them", () => {
  // February 2027 begins on a Monday and has 28 days: four full weeks, the first starting on the 1st and the last ending on the 28th.
  const february = (dayMinutes: number[]) => {
    const doc = plain();
    doc.period = { ...doc.period, id: "2027-02", from: "2027-02-01", to: "2027-02-28" };
    doc.calendar.dayMinutes = dayMinutes;
    return monthTitle(doc);
  };

  it.each([0, 1, 2, 3])("is not 週週見 when week %i has no stream", (week) => {
    expect(february(Array.from({ length: 28 }, (_, i) => (Math.floor(i / 7) === week ? 0 : 60)))).toEqual({ name: "隨性派", reason: "2 月開了 18 場" });
  });

  it("is 週週見 when each of the four has a stream, however few", () => {
    expect(february(Array.from({ length: 28 }, (_, i) => (i % 7 === 3 ? 60 : 0)))).toEqual({ name: "週週見", reason: "2 月每週都有開台" });
  });
});

// Spec §9.2: a year's title is its archetype, and its reason says how much of the time was in the band that decided it, or which bands a channel that no
// band decided has streams in (「每個時段都有播」 for all four, 「午後、黃金時段和深夜都有播」 for some, 「只在深夜播」 for one), and how many sessions a week.
// The archetype is judged on a window, and one that starts after 1/1 starts the reason with where it starts, as the platform card writes it. A karaoke
// channel's title carries the 歌回系 sticker. A year with no archetype is 初登場 when it is the year of the debut, and has no title otherwise (Review
// Focus 1). The fixture year's window is 10/1 to 12/31, with 57% of it in prime time.
describe("the title of a year", () => {
  const ARCHETYPE = { name: "黃金時段 × 穩定", reason: "10 月起，六成的時間在黃金時段播，平均每週 4.1 場" };

  /** The fixture year with its archetype judged on a window that starts on `from`. */
  const windowFrom = (from: string) => {
    const doc = yearDocument();
    doc.archetype!.window.from = from;
    return doc;
  };

  it("titles a year with its archetype and says why, starting from the month its window starts", () => {
    // No sticker: the fixture year's archetype has no flavour, and the title has no key for one.
    expect(yearTitle(yearDocument())).toStrictEqual(ARCHETYPE);
    // The band is the archetype's own, with its own share: 42% at night is 四成, and 2.5 sessions a week is written with its decimal.
    const night = yearDocument();
    night.archetype = {
      ...night.archetype!, time: "night", cadence: "casual",
      evidence: { shares: { morning: 0.08, afternoon: 0.2, prime: 0.3, night: 0.42 }, sessions: 30, sessionsPerWeek: 2.5 },
    };
    expect(yearTitle(night)).toStrictEqual({ name: "深夜 × 隨性", reason: "10 月起，四成的時間在深夜播，平均每週 2.5 場" });
  });

  it("leaves the start out of a window from 1/1, and writes a later day as the platform card does", () => {
    expect(yearTitle(windowFrom("2026-01-01"))).toStrictEqual({ name: "黃金時段 × 穩定", reason: "六成的時間在黃金時段播，平均每週 4.1 場" });
    // A window from the 1st of a month is 「M 月起」, and from any other day 「M/D 起」, 1/15 as well: the platform card's headline starts
    // with the same words for a window of its own that starts on that day.
    for (const [from, start] of [["2026-01-15", "1/15 起"], ["2026-03-15", "3/15 起"], ["2026-10-01", "10 月起"], ["2026-12-01", "12 月起"]] as const) {
      expect(yearTitle(windowFrom(from))?.reason, from).toBe(`${start}，六成的時間在黃金時段播，平均每週 4.1 場`);
      const compared = yearDocument();
      compared.platforms!.window.from = from;
      expect(platformsView(recapContext(compared)).headline, from).toBe(`${start}，四成的時間在 Twitch`);
    }
  });

  it("titles an allday channel by its cadence and sticks 歌回系 on a karaoke one", () => {
    expect(yearTitle(yearEdgeDocument())).toStrictEqual({ name: "全天候 × 高頻", reason: "3/15 起，每個時段都有播，平均每週 6.3 場", sticker: "歌回系" });
    // The sticker is the flavour's, whatever the band: an allday channel that does not sing has none, and a prime-time one that does has it.
    const quiet = yearEdgeDocument();
    quiet.archetype!.flavor = null;
    expect(yearTitle(quiet)).toStrictEqual({ name: "全天候 × 高頻", reason: "3/15 起，每個時段都有播，平均每週 6.3 場" });
    const singing = yearDocument();
    singing.archetype!.flavor = "karaoke";
    expect(yearTitle(singing)).toStrictEqual({ ...ARCHETYPE, sticker: "歌回系" });
  });

  // 全天候 is what a channel is called when no band reaches its threshold (morning 0.15, night 0.35, afternoon 0.35, prime 0.5). That does not say that it
  // has streams in all four: a channel can have none in a band (morning 0, afternoon 0.30, prime 0.40, night 0.30), and an operator's override sets 全天候
  // whatever the shares are. The reason names the bands that have streams, in the order of the day, 晨間, 午後, 黃金時段 and 深夜. Of the Worker's own rule
  // only a morning with no stream makes a 全天候 (the thresholds of the other three leave no room for one of them to be empty), so the tables with another band
  // empty, and those of two bands or of one, are an override's.
  describe("of a channel that no band decided", () => {
    type Shares = [morning: number, afternoon: number, prime: number, night: number];

    /** The edge year, 全天候 from 3/15 at 6.3 sessions a week, with these shares of the day, and its window from `from`. */
    const edgeWith = ([morning, afternoon, prime, night]: Shares, from = "2026-03-15") => {
      const doc = yearEdgeDocument();
      doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
      doc.archetype!.window.from = from;
      return doc;
    };
    /** The edge year's reason with these shares: with its window's start, or from the year's first day. */
    const reasonOf = (shares: Shares, from?: string) => yearTitle(edgeWith(shares, from))?.reason;

    it("says 「每個時段都有播」 of a channel that has streams in all four bands", () => {
      expect(reasonOf([0.12, 0.3, 0.33, 0.25])).toBe("3/15 起，每個時段都有播，平均每週 6.3 場");
      expect(reasonOf([0.12, 0.3, 0.33, 0.25], "2026-01-01")).toBe("每個時段都有播，平均每週 6.3 場");
      // A band of 0.004 is 1% when the spare point goes to it, as it does here, beside three of about a third: it has streams.
      expect(reasonOf([0.004, 0.333, 0.333, 0.33])).toBe("3/15 起，每個時段都有播，平均每週 6.3 場");
    });

    it("names the three bands that have streams, with the start of its window when it has one", () => {
      expect(reasonOf([0, 0.3, 0.4, 0.3])).toBe("3/15 起，午後、黃金時段和深夜都有播，平均每週 6.3 場");
      expect(reasonOf([0, 0.3, 0.4, 0.3], "2026-01-01")).toBe("午後、黃金時段和深夜都有播，平均每週 6.3 場");
      // A window that starts on the 1st of a month is 「M 月起」, as for any other title.
      expect(reasonOf([0, 0.3, 0.4, 0.3], "2026-10-01")).toBe("10 月起，午後、黃金時段和深夜都有播，平均每週 6.3 場");
      // The fixture year's own 4.1 sessions a week, judged 全天候 over the whole year.
      const whole = yearDocument();
      whole.archetype = { ...whole.archetype!, time: "allday", window: { from: "2026-01-01", to: "2026-12-31" } };
      whole.archetype.evidence.shares = { morning: 0, afternoon: 0.3, prime: 0.4, night: 0.3 };
      expect(yearTitle(whole)).toStrictEqual({ name: "全天候 × 穩定", reason: "午後、黃金時段和深夜都有播，平均每週 4.1 場", keepWhole: "午後、黃金時段和深夜" });
    });

    it.each<[which: string, shares: Shares, bands: string]>([
      ["the morning", [0, 0.3, 0.4, 0.3], "午後、黃金時段和深夜"],
      ["the afternoon", [0.3, 0, 0.4, 0.3], "晨間、黃金時段和深夜"],
      ["the prime time", [0.3, 0.4, 0, 0.3], "晨間、午後和深夜"],
      ["the night", [0.2, 0.4, 0.4, 0], "晨間、午後和黃金時段"],
    ])("names the other three bands of a channel with no stream in %s, in the order of the day", (_which, shares, bands) => {
      expect(reasonOf(shares)).toBe(`3/15 起，${bands}都有播，平均每週 6.3 場`);
      expect(reasonOf(shares, "2026-01-01")).toBe(`${bands}都有播，平均每週 6.3 場`);
    });

    // Only an operator's override can make a channel with streams in two bands, or in one, 全天候: with so few bands no share can stay under its threshold.
    it.each<[shares: Shares, bands: string]>([
      [[0, 0.5, 0, 0.5], "午後和深夜"],
      [[0.5, 0, 0.5, 0], "晨間和黃金時段"],
      [[0.3, 0.7, 0, 0], "晨間和午後"],
      [[0, 0, 0.4, 0.6], "黃金時段和深夜"],
    ])("names the two bands that have streams of %j with 「和」 between them", (shares, bands) => {
      expect(reasonOf(shares)).toBe(`3/15 起，${bands}都有播，平均每週 6.3 場`);
      expect(reasonOf(shares, "2026-01-01")).toBe(`${bands}都有播，平均每週 6.3 場`);
    });

    it.each<[shares: Shares, band: string]>([
      [[1, 0, 0, 0], "晨間"],
      [[0, 1, 0, 0], "午後"],
      [[0, 0, 1, 0], "黃金時段"],
      [[0, 0, 0, 1], "深夜"],
    ])("says that a channel with streams in one band only streams there: %j", (shares, band) => {
      expect(reasonOf(shares)).toBe(`3/15 起，只在${band}播，平均每週 6.3 場`);
      expect(reasonOf(shares, "2026-01-01")).toBe(`只在${band}播，平均每週 6.3 場`);
    });

    // The sentence goes by the whole percents that the member card prints beside it, which the largest remainder method gives (the platform bar's way), and not
    // by each share rounded on its own: 0.004 beside 0.333 and 0.663 is 1%, since the spare point goes to its remainder, and 0.005 beside 0.497 and 0.498 is
    // 0%, since the two spare points go to theirs, where rounded alone 0.005 would be 1%.
    it("names a band that the card shows above 0% and leaves out one it shows at 0%, as the largest remainder decides", () => {
      expect(reasonOf([0, 0.004, 0.333, 0.663])).toBe("3/15 起，午後、黃金時段和深夜都有播，平均每週 6.3 場");
      expect(reasonOf([0, 0.004, 0.498, 0.498])).toBe("3/15 起，黃金時段和深夜都有播，平均每週 6.3 場");
      expect(reasonOf([0, 0.005, 0.497, 0.498])).toBe("3/15 起，黃金時段和深夜都有播，平均每週 6.3 場");
    });

    // The card holds the list of bands whole (NoBreakUnits' `whole`), so the title says which text of the reason that is: the names as the reason writes them, with no 「都有播」
    // after them, and the same with the start of the window before them or without it. A reason that lists two or three bands has one.
    it.each<[shares: Shares, list: string]>([
      [[0, 0.3, 0.4, 0.3], "午後、黃金時段和深夜"],
      [[0.3, 0, 0.4, 0.3], "晨間、黃金時段和深夜"],
      [[0.3, 0.4, 0, 0.3], "晨間、午後和深夜"],
      [[0.2, 0.4, 0.4, 0], "晨間、午後和黃金時段"],
      [[0, 0.5, 0, 0.5], "午後和深夜"],
      [[0.5, 0, 0.5, 0], "晨間和黃金時段"],
      [[0.3, 0.7, 0, 0], "晨間和午後"],
      [[0, 0, 0.4, 0.6], "黃金時段和深夜"],
    ])("says of the shares %j that the list of bands in its reason is 「%s」", (shares, list) => {
      for (const from of [undefined, "2026-01-01", "2026-10-01"]) {
        const title = yearTitle(edgeWith(shares, from));
        expect(title?.keepWhole, String(from)).toBe(list);
        // It stands in the reason exactly as it is written there, once, with 「都有播」 right after it.
        expect(title?.reason.split(list), String(from)).toHaveLength(2);
        expect(title?.reason, String(from)).toContain(`${list}都有播`);
      }
    });

    // A reason that names one band or all four lists no bands, and no other title has a list: a band-decided year's, a debut year's, and a month's.
    it("says no list of bands for a reason that names one band or all four, and for the title of any other period", () => {
      const noList: Shares[] = [[0.12, 0.3, 0.33, 0.25], [1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1], [0, 0, 0, 0]];
      for (const shares of noList) expect(yearTitle(edgeWith(shares)), String(shares)).not.toHaveProperty("keepWhole");
      expect(yearTitle(yearDocument())).not.toHaveProperty("keepWhole");
      expect(yearTitle(yearDebutDocument())).not.toHaveProperty("keepWhole");
      expect(monthTitle(monthDocument())).not.toHaveProperty("keepWhole");
    });

    it("gives the cadence in the name, the sticker, and the window's start, along with the bands", () => {
      const title = yearTitle(edgeWith([0, 0.3, 0.4, 0.3]));
      expect(title).toStrictEqual({
        name: "全天候 × 高頻", reason: "3/15 起，午後、黃金時段和深夜都有播，平均每週 6.3 場", sticker: "歌回系", keepWhole: "午後、黃金時段和深夜",
      });
    });
  });

  it("titles a debut year 初登場 from its milestones, or from its badge when that card is hidden", () => {
    const DEBUT = { name: "初登場", reason: "8/20 出道" };
    expect(yearTitle(yearDebutDocument())).toStrictEqual(DEBUT);
    // The VTuber hid the milestones card: its block is null, and the debut badge still has the day.
    const hidden = yearDebutDocument();
    hidden.cards = hidden.cards.filter((id) => id !== "milestones");
    hidden.milestones = null;
    expect(yearTitle(hidden)).toStrictEqual(DEBUT);
    // The milestone has the day by itself: with the badges hidden as well, it is still the title.
    const noBadges = yearDebutDocument();
    noBadges.cards = noBadges.cards.filter((id) => id !== "badges");
    noBadges.badges = null;
    expect(yearTitle(noBadges)).toStrictEqual(DEBUT);
    // A debut year that has an archetype is titled by it, as every year with one is.
    const typed = yearDebutDocument();
    typed.archetype = yearDocument().archetype;
    expect(yearTitle(typed)).toStrictEqual(ARCHETYPE);
  });

  // The day of the debut is the milestone's, and the debut badge's only where the milestones card is hidden: a document whose two days differ is
  // titled by the milestone's day, and by the badge's once the milestones are gone.
  it("takes the day of the debut from its milestone when its badge gives another day", () => {
    const apart = yearDebutDocument();
    const badge = apart.badges?.find((entry) => entry.id === "debut");
    expect(badge).toBeDefined();
    badge!.from = "2026-08-21";
    badge!.to = "2026-08-21";
    expect(apart.milestones?.find((entry) => entry.type === "debut")?.date).toBe("2026-08-20");
    expect(yearTitle(apart)).toStrictEqual({ name: "初登場", reason: "8/20 出道" });
    apart.cards = apart.cards.filter((id) => id !== "milestones");
    apart.milestones = null;
    expect(yearTitle(apart)).toStrictEqual({ name: "初登場", reason: "8/21 出道" });
  });

  it("has no title for a year with neither an archetype nor a debut", () => {
    // The fixture year without its archetype: its milestone is an anniversary and it has no debut badge.
    const plainYear = yearDocument();
    plainYear.archetype = null;
    expect(yearTitle(plainYear)).toBeNull();
    // The debut year with both the milestones and the badges hidden has nothing that says it debuted.
    const hidden = yearDebutDocument();
    hidden.milestones = null;
    hidden.badges = null;
    expect(yearTitle(hidden)).toBeNull();
  });
});

// The bands of the day that a channel has streams in, which the year's reason and the member card's note both say (`bandsStreamed`). A band has streams when the
// whole percent that the member card prints for it is above 0: the percents of the thousandths that the Worker wrote, by the largest remainder method.
describe("the bands a channel has streams in", () => {
  /** The fixture year's archetype, 全天候, with these shares of the day. */
  const archetypeOf = (morning: number, afternoon: number, prime: number, night: number): Archetype => {
    const archetype = yearDocument().archetype!;
    return { ...archetype, time: "allday", evidence: { ...archetype.evidence, shares: { morning, afternoon, prime, night } } };
  };

  it("gives the whole percent of each band in the order of the day, which add up to 100", () => {
    expect(bandPercents(yearDocument().archetype!)).toEqual([
      { band: "morning", percent: 3 }, { band: "afternoon", percent: 15 }, { band: "prime", percent: 57 }, { band: "night", percent: 25 },
    ]);
    // Rounding each one alone would give 13, 13, 38 and 38, which is 102. The spare points go by the largest fractions, the earlier one first.
    expect(bandPercents(archetypeOf(0.125, 0.125, 0.375, 0.375)).map(({ percent }) => percent)).toEqual([13, 13, 37, 37]);
    // The shares that the Worker writes are rounded to thousandths, so they can add up to a little under 1 or over it.
    expect(bandPercents(archetypeOf(0.1, 0.2, 0.3, 0.399)).map(({ percent }) => percent)).toEqual([10, 20, 30, 40]);
    expect(bandPercents(archetypeOf(0.334, 0.334, 0.167, 0.167)).map(({ percent }) => percent)).toEqual([33, 33, 17, 17]);
  });

  it("says 「每個時段都有播」 of four bands, and names three or two, with 「和」 before the last", () => {
    expect(bandsStreamed(archetypeOf(0.12, 0.3, 0.33, 0.25))).toStrictEqual({ clause: "每個時段都有播", several: true });
    // The list is the names of the clause without 「都有播」, which the year's card holds whole; the clause of four bands and of one has none.
    expect(bandsStreamed(archetypeOf(0, 0.3, 0.4, 0.3))).toStrictEqual({ clause: "午後、黃金時段和深夜都有播", several: true, list: "午後、黃金時段和深夜" });
    expect(bandsStreamed(archetypeOf(0.2, 0.4, 0.4, 0))).toStrictEqual({ clause: "晨間、午後和黃金時段都有播", several: true, list: "晨間、午後和黃金時段" });
    expect(bandsStreamed(archetypeOf(0, 0.5, 0, 0.5))).toStrictEqual({ clause: "午後和深夜都有播", several: true, list: "午後和深夜" });
  });

  it("says of one band alone that the channel streams only there, and that it is not several", () => {
    expect(bandsStreamed(archetypeOf(0, 0, 0, 1))).toStrictEqual({ clause: "只在深夜播", several: false });
    expect(bandsStreamed(archetypeOf(0, 0, 1, 0))).toStrictEqual({ clause: "只在黃金時段播", several: false });
  });

  // A share that the Worker writes is a thousandth or more, and the percent that the card prints can still be 0, as a band of 0.004 is beside two of 0.498.
  it("counts a band by its percent on the card, and not by its share", () => {
    expect(bandPercents(archetypeOf(0, 0.004, 0.498, 0.498)).map(({ percent }) => percent)).toEqual([0, 0, 50, 50]);
    expect(bandsStreamed(archetypeOf(0, 0.004, 0.498, 0.498)).clause).toBe("黃金時段和深夜都有播");
    expect(bandPercents(archetypeOf(0, 0.004, 0.333, 0.663)).map(({ percent }) => percent)).toEqual([0, 1, 33, 66]);
    expect(bandsStreamed(archetypeOf(0, 0.004, 0.333, 0.663)).clause).toBe("午後、黃金時段和深夜都有播");
    // A tie in the remainders gives the spare point to the earlier band: 0.005 and 0.495 are 1% and 49% beside a band of 0.5.
    expect(bandPercents(archetypeOf(0, 0.005, 0.495, 0.5)).map(({ percent }) => percent)).toEqual([0, 1, 49, 50]);
    expect(bandsStreamed(archetypeOf(0, 0.005, 0.495, 0.5)).clause).toBe("午後、黃金時段和深夜都有播");
  });

  // The Worker never writes shares of nothing, since a stream has some time. A document that does has no band to name, so the clause is 「每個時段都有播」.
  it("says 「每個時段都有播」 of a document whose shares are all 0, which has no band to name", () => {
    expect(bandsStreamed(archetypeOf(0, 0, 0, 0))).toStrictEqual({ clause: "每個時段都有播", several: true });
  });
});

describe("titleOf", () => {
  it("is a month's title", () => {
    expect(titleOf(recapContext(monthDocument()))).toEqual({ name: "500 場紀念", reason: "11/24 是 timeline 上的第 500 場" });
    const doc = plain();
    WITH.streak14(doc);
    expect(titleOf(recapContext(doc))).toEqual({ name: "天天見", reason: "11/3 到 11/16 天天開台" });
  });

  it("is a year's title", () => {
    for (const doc of [yearDocument(), yearEdgeDocument(), yearDebutDocument()]) {
      expect(titleOf(recapContext(doc))).not.toBeNull();
      expect(titleOf(recapContext(doc))).toStrictEqual(yearTitle(doc));
    }
  });
});

describe("the list of titles", () => {
  it("lists the 18 titles in order with their conditions, from the rules", () => {
    expect(MONTH_TITLES.map(({ name, when }) => [name, when])).toEqual([
      ["初登場", "這個月出道"],
      ["週年壽星", "這個月是出道週年"],
      ["N 場紀念／N 小時紀念", "這個月在 timeline 上的累計場數或時數跨過一個門檻，例如第 500 場"],
      ["天天見", "連續 14 天以上天天開台"],
      ["同步雙開", "YouTube 和 Twitch 同時開的時間加起來 1 小時以上"],
      ["耐久鐵人", "最長的一場播了 12 小時以上"],
      ["週末限定", "六成以上的時間在週六、週日播"],
      ["歌回擔當", "四成以上的場次是歌回"],
      ["播到天亮", "最晚收台過了早上 6 點"],
      ["勤勞小蜜蜂", "20 天以上有開台"],
      ["長台派", "平均一場播 4 小時以上"],
      ["耐久選手", "最長的一場播了 8 小時以上"],
      ["夜行性", "最晚收台過了半夜 2 點"],
      ["雙棲", "YouTube 和 Twitch 各播了 3 場以上"],
      ["準時下班", "每場都在半夜 12 點前收台"],
      ["愛唱歌", "開了 3 場以上歌回"],
      ["週週見", "每個完整的一週（週一到週日）都有開台"],
      ["隨性派", "上面都不符合，而且整個月都有收錄"],
    ]);
  });

  it("reads each threshold from one config, both to pick a title and to say when it is earned", async () => {
    vi.resetModules();
    vi.doMock("@/lib/recap/config", async (importOriginal) => {
      const original = await importOriginal<typeof import("@/lib/recap/config")>();
      const rules = { ...original.TITLE_RULES, streakDays: 10, activeDays: 25, longAverageMinutes: 300, dawnLateness: 17, nightOwlLateness: 13, dualSessions: 5 };
      return { ...original, TITLE_RULES: rules };
    });
    try {
      const { MONTH_TITLES: listed, monthTitle: pick } = await import("@/lib/recap/views/title");
      const when = (name: string) => listed.find((title) => title.name === name)?.when;
      expect(when("天天見")).toBe("連續 10 天以上天天開台");
      expect(when("勤勞小蜜蜂")).toBe("25 天以上有開台");
      expect(when("長台派")).toBe("平均一場播 5 小時以上");
      expect(when("播到天亮")).toBe("最晚收台過了早上 5 點");
      expect(when("夜行性")).toBe("最晚收台過了半夜 1 點");
      expect(when("雙棲")).toBe("YouTube 和 Twitch 各播了 5 場以上");
      // Under these a 10-day streak is enough, where the real rules ask for 14, and so is a sign-off at 2:00, 14 hours after noon.
      // 22 days and 3 and 3 sessions, which the real rules take, fall short.
      const streak = plain();
      streak.calendar.streak = { days: 10, from: "2026-11-03", to: "2026-11-12" };
      expect(pick(streak)).toEqual({ name: "天天見", reason: "11/3 到 11/12 天天開台" });
      const short = plain();
      WITH.days22(short);
      short.totals.byPlatform.youtube.sessions = 3;
      short.totals.byPlatform.twitch.sessions = 3;
      expect(pick(short)).toEqual(NOTHING_ELSE);
      const night = plain();
      night.records.latestSignOff = signedOffAt("2026-11-21T18:00:00Z");
      expect(pick(night)).toEqual({ name: "夜行性", reason: "最晚播到隔天半夜 2 點" });
    } finally {
      vi.doUnmock("@/lib/recap/config");
      vi.resetModules();
    }
  });
});

describe("the words of the titles", () => {
  it("keep to the third person and to words that are fair to the VTuber, with no no-break spaces", () => {
    const months = [...CASES, ...EDGES].map(([, change]) => {
      const doc = plain();
      change(doc);
      return monthTitle(doc);
    });
    // The reasons of a 全天候 year that names the bands it streams in: three, two and one.
    const allday = ([[0, 0.3, 0.4, 0.3], [0, 0.5, 0, 0.5], [0, 0, 0, 1]] as const).map(([morning, afternoon, prime, night]) => {
      const doc = yearEdgeDocument();
      doc.archetype!.evidence.shares = { morning, afternoon, prime, night };
      return yearTitle(doc);
    });
    const earned = [...months, ...[yearDocument(), yearEdgeDocument(), yearDebutDocument()].map(yearTitle), ...allday];
    const words = [...MONTH_TITLES.flatMap(wordsOf), ...earned.flatMap(wordsOf)];
    expect(earned.every((title) => title !== null && title.name !== "" && title.reason !== "")).toBe(true);
    expect(words.length).toBeGreaterThan(100);
    for (const word of [...BANNED_WORDS, "\u00a0"]) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });
});
