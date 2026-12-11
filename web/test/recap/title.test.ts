import { describe, expect, it, vi } from "vitest";
import { formatHours1 } from "@/lib/recap/format";
import type { Calendar, RecapDocument, Records } from "@/lib/recap/types";
import { MONTH_TITLES, monthTitle, titleOf } from "@/lib/recap/views/title";
import { monthDocument, recapContext, twitch, yearDocument, youtube } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";

// Every expected string is written out by hand from spec §9.1, so a test never repeats the code it checks. Dates and clocks are
// Asia/Taipei (UTC+8); every instant below is written in UTC. 2026-11-01 is a Sunday, so the full weeks of November, Monday to
// Sunday, are 11/2 to 11/8, 11/9 to 11/15, 11/16 to 11/22 and 11/23 to 11/29. 11/7 is a Saturday and 11/9 a Monday.

/** A month whose calendar and records are there, which is what every case below changes. */
type Plain = RecapDocument & { calendar: Calendar; records: Records };
type Change = (doc: Plain) => void;

/**
 * The fixture month changed so that it wins nothing before 隨性派: no highlight; a streak of 3 days; no stream on 11/23 to 11/29;
 * 2 karaoke sessions; all 18 sessions on YouTube; a longest stream of 5 hours; and a latest sign-off at 01:00, 13 hours after noon.
 */
function plain(): Plain {
  const doc = monthDocument();
  const { calendar, records } = doc;
  if (!calendar || !records) throw new Error("the month fixture has a calendar and records");
  doc.summary.highlight = null;
  calendar.streak = { days: 3, from: "2026-11-14", to: "2026-11-16" };
  calendar.dayMinutes[23] = calendar.dayMinutes[25] = calendar.dayMinutes[27] = 0;
  doc.totals.karaokeSessions = 2;
  doc.totals.byPlatform = { youtube: { sessions: 18, minutes: 3600 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 };
  const longest = youtube("t1", "長", "2026-11-10T11:00:00Z", "2026-11-10T16:00:00Z");
  doc.summary.longest = longest;
  records.longest = longest;
  records.latestSignOff = twitch("t2", "晚", "2026-11-21T13:00:00Z", "2026-11-21T17:00:00Z");
  return { ...doc, calendar, records };
}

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
  // A title is judged on the hours the recap prints, to one decimal: 717 minutes are printed 12.0 hours, 716 are printed 11.9 (R18).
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

describe("titleOf", () => {
  it("is a month's title", () => {
    expect(titleOf(recapContext(monthDocument()))).toEqual({ name: "500 場紀念", reason: "11/24 是 timeline 上的第 500 場" });
    const doc = plain();
    WITH.streak14(doc);
    expect(titleOf(recapContext(doc))).toEqual({ name: "天天見", reason: "11/3 到 11/16 天天開台" });
  });

  it("gives a year no title in this release", () => {
    expect(titleOf(recapContext(yearDocument()))).toBeNull();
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
    const earned = [...CASES, ...EDGES].map(([, change]) => {
      const doc = plain();
      change(doc);
      return monthTitle(doc);
    });
    const words = [...MONTH_TITLES.flatMap(wordsOf), ...earned.flatMap(wordsOf)];
    expect(earned.every((title) => title !== null && title.name !== "" && title.reason !== "")).toBe(true);
    expect(words.length).toBeGreaterThan(100);
    for (const word of [...BANNED_WORDS, "\u00a0"]) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });
});
