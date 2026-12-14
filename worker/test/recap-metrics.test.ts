import { describe, expect, it } from "vitest";
import {
  calendarOf, coverageOf, hourMs, minutesOf, platformSplit, platformsOf, recordsOf, rhythmOf, streamRef, totalsOf,
} from "../src/recap/metrics";
import { parsePeriodId } from "../src/recap/period";
import { buildSessions } from "../src/recap/sessions";
import type { Period } from "../src/recap/types";
import { HOUR, channelInput, rec } from "./recap-helpers";

const S = buildSessions;

describe("minutesOf", () => {
  it("rounds half up, from integer milliseconds", () => {
    expect(minutesOf(0)).toBe(0);
    expect(minutesOf(29_999)).toBe(0);
    expect(minutesOf(30_000)).toBe(1);
    expect(minutesOf(90_000)).toBe(2);
    expect(minutesOf(150_000)).toBe(3); // Python's round() would say 2 here; the plan fixes half up (decision 4)
  });
});

describe("totalsOf and platformSplit", () => {
  it("totals and the platform split", () => {
    const sessions = S([rec("a", "2026-03-01 20:00", 120), rec("b", "2026-03-02 20:00", 120), rec("twitch:1", "2026-03-02 21:00", 120, { platform: "twitch" })]);
    expect(totalsOf(sessions, 1, 0)).toEqual({ sessions: 2, minutes: 300, activeDays: 2, premieres: 1, karaokeSessions: 0,
      byPlatform: { youtube: { sessions: 2, minutes: 240 }, twitch: { sessions: 1, minutes: 120 }, bothMinutes: 60 } });
  });
  it("rounds the total once, not each session", () => {
    // Two sessions of 20.5 minutes: 21 + 21 if each were rounded, 41 when the 41 minutes are.
    const sessions = S([rec("a", "2026-03-02 20:00", "2026-03-02 20:20:30"), rec("b", "2026-03-03 20:00", "2026-03-03 20:20:30")]);
    expect(totalsOf(sessions, 0, 0).minutes).toBe(41);
  });
  it("counts an active day once, however many sessions start on it", () => {
    const sessions = S([rec("a", "2026-03-02 20:00", 60), rec("b", "2026-03-02 23:00", 60), rec("c", "2026-03-04 22:00", 60)]);
    expect(totalsOf(sessions, 0, 0)).toMatchObject({ sessions: 3, activeDays: 2 });
  });
  it("counts a platform's own overlapping records once", () => {
    // Two YouTube records that overlap by an hour make one session and 180 minutes, not 240.
    expect(platformSplit(S([rec("a", "2026-03-02 20:00", 120), rec("b", "2026-03-02 21:00", 120)])))
      .toEqual({ youtube: { sessions: 1, minutes: 180 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 });
  });
  it("takes the time on both platforms from the overlap, not from the session", () => {
    // YouTube 20:00-22:00 and Twitch 21:30-23:00 are one session of 3 h; they were live together for 30 minutes.
    const sessions = S([rec("a", "2026-03-02 20:00", 120), rec("twitch:1", "2026-03-02 21:30", 90, { platform: "twitch" })]);
    expect(platformSplit(sessions)).toEqual({ youtube: { sessions: 1, minutes: 120 }, twitch: { sessions: 1, minutes: 90 }, bothMinutes: 30 });
    // The same when Twitch is the one that started first.
    const twitchFirst = S([rec("twitch:2", "2026-03-02 19:00", 120, { platform: "twitch" }), rec("b", "2026-03-02 20:00", 120)]);
    expect(platformSplit(twitchFirst)).toEqual({ youtube: { sessions: 1, minutes: 120 }, twitch: { sessions: 1, minutes: 120 }, bothMinutes: 60 });
  });
  it("is all zeros for no sessions", () => {
    expect(totalsOf([], 2, 1)).toEqual({ sessions: 0, minutes: 0, activeDays: 0, premieres: 2, karaokeSessions: 1,
      byPlatform: { youtube: { sessions: 0, minutes: 0 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 } });
  });
});

describe("hourMs", () => {
  it("cuts a session at every clock hour and keeps milliseconds", () => {
    const hours = hourMs(S([rec("a", "2026-03-02 20:30", "2026-03-02 22:15")]));
    expect(hours).toHaveLength(24);
    expect(hours.slice(20, 23)).toEqual([30 * 60_000, HOUR, 15 * 60_000]);
    expect(hours.reduce((x, y) => x + y)).toBe(105 * 60_000);
  });
  it("adds up a session longer than a day hour by hour", () => {
    // 03-02 20:00 to 03-04 02:00: hours 20-23 and 0-1 come round twice.
    expect(hourMs(S([rec("a", "2026-03-02 20:00", 30 * 60)])).map((ms) => ms / HOUR)).toEqual([2, 2, ...Array<number>(18).fill(1), 2, 2, 2, 2]);
  });
});

describe("rhythmOf", () => {
  it("spreads minutes over every clock hour a session covers", () => {
    const r = rhythmOf(S([rec("a", "2026-03-02 20:00", "2026-03-03 01:00")]));
    expect(r.byHour.slice(20)).toEqual([60, 60, 60, 60]);
    expect(r.byHour[0]).toBe(60);
    expect(r.byHour.reduce((x, y) => x + y)).toBe(300);
    expect(r.byWeekday).toEqual([1, 0, 0, 0, 0, 0, 0]); // 2026-03-02 is a Monday
  });
  it("counts sessions by the weekday they start on, Monday first", () => {
    const r = rhythmOf(S([rec("a", "2026-03-02 20:00", 60), rec("b", "2026-03-08 23:00", "2026-03-09 01:00"), rec("c", "2026-03-09 20:00", 60)]));
    expect(r.byWeekday).toEqual([2, 0, 0, 0, 0, 0, 1]); // b starts on Sunday and runs into Monday
  });
  it("typical start snaps to :00 or :30; ties between times go to the earliest from 05:00", () => {
    expect(rhythmOf(S([rec("a", "2026-03-02 21:15", 60)])).typicalStart).toEqual({ time: "21:30", sessions: 1, share: 1 });
    expect(rhythmOf(S([rec("a", "2026-03-02 21:14:59", 60)])).typicalStart.time).toBe("21:00");
    expect(rhythmOf(S([rec("a", "2026-03-02 23:50", 60)])).typicalStart.time).toBe("00:00");
    const tied = S([rec("a", "2026-03-02 04:30", 60), rec("b", "2026-03-03 04:30", 60), rec("c", "2026-03-04 05:00", 60), rec("d", "2026-03-05 05:00", 60)]);
    expect(rhythmOf(tied).typicalStart).toEqual({ time: "05:00", sessions: 2, share: 0.5 });
  });
  it("counts 23:00 before 00:00 in a tie, and rounds the share to two decimals", () => {
    expect(rhythmOf(S([rec("a", "2026-03-02 23:00", 60), rec("b", "2026-03-04 00:00", 60)])).typicalStart).toEqual({ time: "23:00", sessions: 1, share: 0.5 });
    const three = S([rec("a", "2026-03-02 21:00", 60), rec("b", "2026-03-03 21:00", 60), rec("c", "2026-03-04 22:00", 60)]);
    expect(rhythmOf(three).typicalStart).toEqual({ time: "21:00", sessions: 2, share: 0.67 });
  });
  it("has nothing to say about no sessions", () => {
    expect(() => rhythmOf([])).toThrow("at least one session");
  });
});

describe("calendarOf", () => {
  it("puts all of a session's minutes on its start day", () => {
    const c = calendarOf(S([rec("a", "2026-03-02 23:00", "2026-03-03 02:00")]), parsePeriodId("2026"));
    expect(c.dayMinutes).toHaveLength(365);
    expect(c.dayMinutes[60]).toBe(180);
    expect(c.dayMinutes[61]).toBe(0);
    expect(c.byMonth![2]).toEqual([1, 180]);
    const m = calendarOf(S([rec("a", "2026-10-05 21:00", 60)]), parsePeriodId("2026-10"));
    expect(m.byMonth).toBeNull();
    expect(m.dayMinutes).toHaveLength(31);
  });
  it("has a day for every date of the period, leap days included", () => {
    const c = calendarOf(S([rec("a", "2028-02-29 20:00", 60)]), parsePeriodId("2028"));
    expect(c.dayMinutes).toHaveLength(366);
    expect(c.dayMinutes[59]).toBe(60);
  });
  it("counts sessions and minutes by the month each one starts in", () => {
    const c = calendarOf(S([rec("a", "2026-01-31 23:00", "2026-02-01 02:00"), rec("b", "2026-02-10 20:00", 60), rec("c", "2026-02-11 20:00", 30)]), parsePeriodId("2026"));
    expect(c.byMonth).toHaveLength(12);
    expect(c.byMonth!.slice(0, 3)).toEqual([[1, 180], [2, 90], [0, 0]]);
  });
  it("lists the months a year is counted for: eleven, and 334 days, to 11/30, and leaves out a session after it", () => {
    const early: Period = { id: "2026", kind: "year", from: "2026-01-01", to: "2026-11-30" };
    const calendar = calendarOf(S([rec("a", "2026-11-29 20:00", 120), rec("b", "2026-12-05 20:00", 60)]), early);
    expect(calendar.byMonth).toHaveLength(11);
    expect(calendar.byMonth![10]).toEqual([1, 120]);
    expect(calendar.dayMinutes).toHaveLength(334);
  });
  it("keeps the earlier of two equal streaks", () => {
    const sessions = S(["03-02", "03-03", "03-04", "03-10", "03-11", "03-12"].map((d, i) => rec(`s${i}`, `2026-${d} 21:00`, 60)));
    expect(calendarOf(sessions, parsePeriodId("2026")).streak).toEqual({ days: 3, from: "2026-03-02", to: "2026-03-04" });
  });
  it("finds a streak that crosses a month end, and one that runs to the period's last day", () => {
    const sessions = S(["03-02", "03-03", "03-30", "03-31", "04-01", "12-30", "12-31"].map((d, i) => rec(`s${i}`, `2026-${d} 21:00`, 60)));
    expect(calendarOf(sessions, parsePeriodId("2026")).streak).toEqual({ days: 3, from: "2026-03-30", to: "2026-04-01" });
    expect(calendarOf(S(["12-30", "12-31"].map((d, i) => rec(`t${i}`, `2026-${d} 21:00`, 60))), parsePeriodId("2026")).streak)
      .toEqual({ days: 2, from: "2026-12-30", to: "2026-12-31" });
  });
  it("counts a session shorter than half a minute as an active day", () => {
    const c = calendarOf(S([rec("a", "2026-03-02 20:00", "2026-03-02 20:00:20"), rec("b", "2026-03-03 20:00", 60)]), parsePeriodId("2026-03"));
    expect(c.dayMinutes.slice(1, 3)).toEqual([0, 60]);
    expect(c.streak).toEqual({ days: 2, from: "2026-03-02", to: "2026-03-03" });
  });
  it("leaves a session that starts outside the period off its calendar and its streak", () => {
    const sessions = S(["2026-02-27", "2026-02-28", "2026-03-01", "2026-03-02", "2026-04-01"].map((d, i) => rec(`s${i}`, `${d} 21:00`, 60)));
    const c = calendarOf(sessions, parsePeriodId("2026-03"));
    expect(c.dayMinutes).toHaveLength(31);
    expect(c.dayMinutes.filter((minutes) => minutes > 0)).toHaveLength(2);
    expect(c.streak).toEqual({ days: 2, from: "2026-03-01", to: "2026-03-02" });
  });
  it("a boundary-crossing session stays on 12/31 (Review Focus 1)", () => {
    const sessions = S([rec("a", "2026-12-31 23:00", "2027-01-01 01:00")]);
    expect(calendarOf(sessions, parsePeriodId("2026")).dayMinutes[364]).toBe(120);
    expect(rhythmOf(sessions).byHour[23]).toBe(60);
    expect(rhythmOf(sessions).byHour[0]).toBe(60);
  });
  it("has nothing to say about a period with no session in it", () => {
    expect(() => calendarOf([], parsePeriodId("2026"))).toThrow("at least one session");
    expect(() => calendarOf(S([rec("a", "2025-12-31 21:00", 60)]), parsePeriodId("2026"))).toThrow("at least one session");
  });
});

describe("recordsOf", () => {
  it("records keep the earlier on ties, and a day can pass 24 hours", () => {
    const r = recordsOf(S([rec("a", "2026-08-15 00:00", "2026-08-15 13:00"), rec("b", "2026-08-15 13:30", "2026-08-16 01:30"), rec("c", "2026-08-20 09:00", "2026-08-20 22:00")]));
    expect(r.longest.id).toBe("a");
    expect(r.busiestDay).toEqual({ date: "2026-08-15", minutes: 1500, sessions: 2 });
  });
  it("breaks every tie toward the earlier session, whatever order they come in", () => {
    // Both are 9 hours long, on their own day, and end 18 hours after the noon before they started.
    const sessions = S([rec("a", "2026-05-02 21:00", "2026-05-03 06:00"), rec("b", "2026-05-03 21:00", "2026-05-04 06:00")]);
    for (const list of [sessions, [...sessions].reverse()]) {
      const r = recordsOf(list);
      expect(r.longest.id).toBe("a");
      expect(r.busiestDay).toEqual({ date: "2026-05-02", minutes: 540, sessions: 1 });
      expect(r.latestSignOff!.id).toBe("a");
    }
  });
  it("latest sign-off counts from the noon before the start and skips morning starts", () => {
    const r = recordsOf(S([rec("a", "2026-05-02 21:00", "2026-05-03 06:20"), rec("b", "2026-05-04 01:00", "2026-05-04 06:10"), rec("c", "2026-05-05 06:00", "2026-05-05 23:00")]));
    expect(r.latestSignOff!.id).toBe("a");
    expect(recordsOf(S([rec("m", "2026-05-05 06:00", "2026-05-06 02:00")])).latestSignOff).toBeNull();
  });
  it("lets a session that starts at 12:00 or at 04:59 be a late night, and one at 05:00 or 11:59 not", () => {
    const late = (start: string, end: string) => recordsOf(S([rec("x", start, end)])).latestSignOff?.id ?? null;
    expect(late("2026-05-02 12:00", "2026-05-02 20:00")).toBe("x");
    expect(late("2026-05-03 04:59", "2026-05-03 09:00")).toBe("x");
    expect(late("2026-05-03 05:00", "2026-05-03 09:00")).toBeNull();
    expect(late("2026-05-02 11:59", "2026-05-03 09:00")).toBeNull();
  });
  it("has nothing to say about no sessions", () => {
    expect(() => recordsOf([])).toThrow("at least one session");
  });
});

describe("streamRef", () => {
  it("stream references", () => {
    expect(streamRef(S([rec("vid1", "2026-01-01 20:58", "2026-01-01 23:10")])[0]!)).toEqual({ id: "vid1", platform: "youtube", title: "雜談",
      start: "2026-01-01T12:58:00.000Z", end: "2026-01-01T15:10:00.000Z", minutes: 132,
      url: "https://www.youtube.com/watch?v=vid1", thumbnail: "https://i.ytimg.com/vi/vid1/hqdefault.jpg" });
    expect(streamRef(S([rec("twitch:9", "2026-10-02 20:00", 90, { platform: "twitch" })])[0]!)).toMatchObject({ platform: "twitch", url: null, thumbnail: null, minutes: 90 });
  });
  it("names the lead record but gives the session's own times", () => {
    const session = S([rec("twitch:1", "2026-03-02 19:00", "2026-03-02 23:00", { platform: "twitch" }), rec("yt", "2026-03-02 20:00", 60, { title: "歌回" })])[0]!;
    expect(streamRef(session)).toEqual({ id: "yt", platform: "youtube", title: "歌回", start: "2026-03-02T11:00:00.000Z", end: "2026-03-02T15:00:00.000Z",
      minutes: 240, url: "https://www.youtube.com/watch?v=yt", thumbnail: "https://i.ytimg.com/vi/yt/hqdefault.jpg" });
  });
});

describe("coverageOf and platformsOf", () => {
  it("coverage and the platforms window", () => {
    const input = channelInput([], { twitch: { login: "mina", coveredFrom: "2026-10-01", accountKnown: true } });
    expect(coverageOf(input, parsePeriodId("2026"), "2023-08-20")).toEqual({ youtube: { from: "2026-01-01" }, twitch: { from: "2026-10-01" }, twitchAccountNotCovered: false });
    expect(coverageOf(input, parsePeriodId("2026-11"), "2023-08-20").twitch).toEqual({ from: "2026-11-01" });
    expect(coverageOf(input, parsePeriodId("2026-09"), "2023-08-20")).toMatchObject({ twitch: null, twitchAccountNotCovered: true });
    expect(coverageOf(channelInput([]), parsePeriodId("2026"), "2026-03-02")).toEqual({ youtube: { from: "2026-03-02" }, twitch: null, twitchAccountNotCovered: false });
    const p = platformsOf(S([rec("a", "2026-09-30 21:00", 60), rec("b", "2026-10-01 21:00", 60)]), { from: "2026-10-01", to: "2026-12-31" });
    expect(p).toEqual({ window: { from: "2026-10-01", to: "2026-12-31" }, youtube: { sessions: 1, minutes: 60 }, twitch: { sessions: 0, minutes: 0 }, bothMinutes: 0 });
  });
  it("starts Twitch on the consent date only if that is no later than the period's last day", () => {
    const twitchIn = (coveredFrom: string | null) =>
      coverageOf(channelInput([], { twitch: { login: "mina", coveredFrom, accountKnown: true } }), parsePeriodId("2026-10"), "2023-08-20");
    expect(twitchIn("2026-10-31")).toMatchObject({ twitch: { from: "2026-10-31" }, twitchAccountNotCovered: false });
    expect(twitchIn("2026-11-01")).toMatchObject({ twitch: null, twitchAccountNotCovered: true });
    expect(twitchIn(null)).toMatchObject({ twitch: null, twitchAccountNotCovered: true });
  });
  it("counts the window's first and last day, by the Taipei date a session starts on", () => {
    const sessions = S([rec("a", "2026-10-01 00:30", 60), rec("b", "2026-12-31 23:30", 60), rec("c", "2027-01-01 02:00", 60), rec("twitch:1", "2026-11-05 21:00", 60, { platform: "twitch" })]);
    expect(platformsOf(sessions, { from: "2026-10-01", to: "2026-12-31" })).toEqual({
      window: { from: "2026-10-01", to: "2026-12-31" }, youtube: { sessions: 2, minutes: 120 }, twitch: { sessions: 1, minutes: 60 }, bothMinutes: 0,
    });
  });
});

describe("every metric", () => {
  it("leaves the sessions it reads alone", () => {
    const sessions = S([rec("a", "2026-03-02 20:00", 120), rec("twitch:1", "2026-03-02 21:00", 120, { platform: "twitch" }), rec("b", "2026-03-03 23:00", "2026-03-04 02:00")]);
    const before = structuredClone(sessions);
    const period = parsePeriodId("2026");
    platformSplit(sessions);
    totalsOf(sessions, 0, 0);
    hourMs(sessions);
    rhythmOf(sessions);
    calendarOf(sessions, period);
    recordsOf(sessions);
    platformsOf(sessions, { from: period.from, to: period.to });
    streamRef(sessions[0]!);
    expect(sessions).toEqual(before);
  });
});
