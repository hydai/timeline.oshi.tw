import { describe, expect, it } from "vitest";
import {
  calendarView, dayLevel, longestView, nightView, rhythmView, stampsView,
  type CalendarMonth, type CalendarView, type LongestView, type NightView, type RhythmView, type StampDay, type StampsView,
} from "@/lib/recap/views/time";
import { monthDocument, recapContext, twitch, yearDocument, yearEdgeDocument } from "../fixtures/recap";
import { BANNED_WORDS, wordsOf } from "./copy-guard";

// Every expected string is written out by hand from UI §6.3 to §6.5, §10 and §12 and from plan decisions 7, 8 and 9, so a
// test never repeats the code it checks. Dates and clocks are Asia/Taipei (UTC+8); every instant in the fixtures is UTC.
// 2026 starts on a Thursday, so 2/1, 3/1 and 11/1 are Sundays, 8/1 is a Saturday and 12/1 is a Tuesday.

const TWITCH_CHANNEL = "https://www.twitch.tv/mina_fictional";
const AVATAR = "https://yt3.ggpht.com/mina-fictional=s800";

/** A month as its grid lays it out: the day of the month in each cell, or null for a blank. */
const gridOf = (month: CalendarMonth) => month.weeks.map((week) => week.map((cell) => cell?.day ?? null));
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, offset) => from + offset);
/** 24 hours of minutes with these hours filled in. */
function hoursOf(minutes: Record<number, number>): number[] {
  const byHour = new Array<number>(24).fill(0);
  for (const [hour, value] of Object.entries(minutes)) byHour[Number(hour)] = value;
  return byHour;
}

describe("the rhythm card", () => {
  it("names the typical start, the busiest weekday and the busiest hour", () => {
    const rhythm = rhythmView(recapContext());
    expect(rhythm).toMatchObject({ label: "作息", headline: "最常在晚上 9 點開台", weekday: "週四開得最勤，這一年開了 33 場。",
      peakHour: 22, peakNote: "晚上 10 點播最多", shareLine: "最常在晚上 9 點開台" });
    expect(rhythm.bars).toHaveLength(24);
    expect(rhythm.bars[22]!.tip).toBe("22:00–23:00：102 小時");
    expect(rhythm.bars[23]!.tip).toBe("23:00–24:00：80 小時");
  });

  it("falls back to the busiest hour when the typical start is too thin", () => {
    const loose = yearDocument(); loose.rhythm!.typicalStart.share = 0.18;
    expect(rhythmView(recapContext(loose)).headline).toBe("最常在晚上 10 點播");
  });

  // Spec §8.2: the card sets who and when apart, the lead and the time large; the headline is still the sentence that a share says.
  it("leads with who and sets the start time large, and keeps the sentence for sharing", () => {
    expect(rhythmView(recapContext())).toMatchObject({
      lead: "2026 年，汐月ミナ最常在", big: "晚上 9 點開台", headline: "最常在晚上 9 點開台", shareLine: "最常在晚上 9 點開台",
      caption: "每個小時播了多久（台北時間）",
      // What the page goes on with after the caption (UI §6.3), where a tap on a bar shows its number; an image has no tap.
      hint: "，點長條看數字",
      // The name that the lead carries, for the card to size the lead by (nameTier).
      name: "汐月ミナ",
    });
    const half = yearDocument(); half.rhythm!.typicalStart.time = "00:30";
    expect(rhythmView(recapContext(half))).toMatchObject({ big: "半夜 12 點半開台", headline: "最常在半夜 12 點半開台" });
    const month = monthDocument(); month.rhythm = yearDocument().rhythm;
    expect(rhythmView(recapContext(month)).lead).toBe("11 月，汐月ミナ最常在");
  });

  // Spec §8.2: the hands show the time the headline names, and the moon is beside the clock from 18:00 until 05:00, the sun the rest of the day.
  it("sets the clock to the headline's time, with a moon from 6 pm to 5 am and a sun otherwise", () => {
    const clockAt = (time: string) => {
      const doc = yearDocument(); doc.rhythm!.typicalStart.time = time;
      return rhythmView(recapContext(doc)).clock;
    };
    expect(rhythmView(recapContext()).clock).toEqual({ hour: 21, minute: 0, night: true, ariaLabel: "鬧鐘指著晚上 9 點" });
    expect(clockAt("21:30")).toEqual({ hour: 21, minute: 30, night: true, ariaLabel: "鬧鐘指著晚上 9 點半" });
    expect(clockAt("18:00")).toEqual({ hour: 18, minute: 0, night: true, ariaLabel: "鬧鐘指著晚上 6 點" });
    expect(clockAt("17:30")).toEqual({ hour: 17, minute: 30, night: false, ariaLabel: "鬧鐘指著下午 5 點半" });
    expect(clockAt("05:00")).toEqual({ hour: 5, minute: 0, night: false, ariaLabel: "鬧鐘指著清晨 5 點" });
    expect(clockAt("04:30")).toEqual({ hour: 4, minute: 30, night: true, ariaLabel: "鬧鐘指著半夜 4 點半" });
    expect(clockAt("00:30")).toEqual({ hour: 0, minute: 30, night: true, ariaLabel: "鬧鐘指著半夜 12 點半" });
    expect(clockAt("12:00")).toEqual({ hour: 12, minute: 0, night: false, ariaLabel: "鬧鐘指著中午 12 點" });
  });

  // The edge year's typical start is the start of 12% of its sessions, under the 20% that the headline needs (decision 8).
  it("falls back to the busiest hour, 「晚上 10 點播」, when the starts are scattered", () => {
    expect(rhythmView(recapContext(yearEdgeDocument()))).toMatchObject({
      lead: "2026 年，汐月ミナ最常在", big: "晚上 10 點播", headline: "最常在晚上 10 點播", shareLine: "最常在晚上 10 點播",
      clock: { hour: 22, minute: 0, night: true, ariaLabel: "鬧鐘指著晚上 10 點" },
      peakHour: 22, peakNote: "晚上 10 點播最多",
    });
    // The busiest hour stands on the hour, whatever the typical start's minutes were, and an hour of the day takes the sun.
    const day = yearDocument(); day.rhythm!.typicalStart = { time: "13:30", sessions: 10, share: 0.05 }; day.rhythm!.byHour = hoursOf({ 13: 3000, 14: 600 });
    expect(rhythmView(recapContext(day))).toMatchObject({
      big: "下午 1 點播", clock: { hour: 13, minute: 0, night: false, ariaLabel: "鬧鐘指著下午 1 點" },
    });
    // A typical start that is not a time of day is no headline, and the clock falls back with it.
    const broken = yearDocument(); broken.rhythm!.typicalStart.time = "";
    expect(rhythmView(recapContext(broken))).toMatchObject({ big: "晚上 10 點播", clock: { hour: 22, minute: 0, night: true, ariaLabel: "鬧鐘指著晚上 10 點" } });
  });

  it("names two weekdays that tie, and none when three or more do", () => {
    const tie2 = yearDocument(); tie2.rhythm!.byWeekday = [24, 22, 25, 33, 28, 33, 17];
    expect(rhythmView(recapContext(tie2)).weekday).toBe("週四和週六開得最勤，各 33 場。");
    const tie3 = yearDocument(); tie3.rhythm!.byWeekday = [33, 22, 25, 33, 28, 33, 8];
    expect(rhythmView(recapContext(tie3)).weekday).toBeNull();
  });

  it("is the view of the rhythm card, and its headline is what the share text says", () => {
    const rhythm = rhythmView(recapContext());
    expect(rhythm.id).toBe("rhythm");
    expect(rhythm.shareLine).toBe(rhythm.headline);
  });

  it("holds the minutes and a tip for each of the 24 hours", () => {
    const { bars } = rhythmView(recapContext());
    expect(bars.map((bar) => bar.hour)).toEqual(range(0, 23));
    expect(bars.map((bar) => bar.minutes)).toEqual(hoursOf({
      0: 2400, 1: 600, 13: 1200, 14: 1800, 15: 1800, 16: 1200, 18: 600, 19: 1800, 20: 3000, 21: 5400, 22: 6120, 23: 4800,
    }));
    expect(bars[0]!.tip).toBe("00:00–01:00：40 小時");
    expect(bars[1]!.tip).toBe("01:00–02:00：10 小時");
    expect(bars[9]!.tip).toBe("09:00–10:00：0 小時");
    expect(bars[21]!.tip).toBe("21:00–22:00：90 小時");
  });

  it("writes the hours of a tip as whole hours, with a comma, and 不到 1 小時 under one", () => {
    const doc = yearDocument(); doc.rhythm!.byHour = hoursOf({ 5: 45, 6: 60, 7: 119, 22: 66000 });
    const { bars, table } = rhythmView(recapContext(doc));
    expect(bars[5]!.tip).toBe("05:00–06:00：不到 1 小時");
    expect(bars[6]!.tip).toBe("06:00–07:00：1 小時");
    expect(bars[7]!.tip).toBe("07:00–08:00：1 小時");
    expect(bars[22]!.tip).toBe("22:00–23:00：1,100 小時");
    expect(table[5]).toEqual({ hour: "05:00", hours: "不到 1 小時" });
    expect(table[22]).toEqual({ hour: "22:00", hours: "1,100 小時" });
  });

  it("lists every hour in the table the screen reader gets", () => {
    const { table } = rhythmView(recapContext());
    expect(table).toHaveLength(24);
    expect(table.map((row) => row.hour)).toEqual(range(0, 23).map((hour) => `${String(hour).padStart(2, "0")}:00`));
    expect(table.slice(20)).toEqual([
      { hour: "20:00", hours: "50 小時" }, { hour: "21:00", hours: "90 小時" },
      { hour: "22:00", hours: "102 小時" }, { hour: "23:00", hours: "80 小時" },
    ]);
    expect(table[0]).toEqual({ hour: "00:00", hours: "40 小時" });
    expect(table[2]).toEqual({ hour: "02:00", hours: "0 小時" });
  });

  it("takes the typical start as it is written, on the hour or the half hour", () => {
    const half = yearDocument(); half.rhythm!.typicalStart.time = "21:30";
    expect(rhythmView(recapContext(half)).headline).toBe("最常在晚上 9 點半開台");
    const night = yearDocument(); night.rhythm!.typicalStart.time = "00:30";
    expect(rhythmView(recapContext(night)).headline).toBe("最常在半夜 12 點半開台");
    const morning = yearDocument(); morning.rhythm!.typicalStart.time = "07:00";
    expect(rhythmView(recapContext(morning)).headline).toBe("最常在清晨 7 點開台");
  });

  it("names the typical start from 20% of the sessions on, and the busiest hour below it", () => {
    const edge = yearDocument(); edge.rhythm!.typicalStart.share = 0.2;
    expect(rhythmView(recapContext(edge)).headline).toBe("最常在晚上 9 點開台");
    const under = yearDocument(); under.rhythm!.typicalStart.share = 0.19;
    expect(rhythmView(recapContext(under)).headline).toBe("最常在晚上 10 點播");
  });

  it("keeps the fallback headline as the share line, and the peak where it was", () => {
    const loose = yearDocument(); loose.rhythm!.typicalStart.share = 0.18;
    expect(rhythmView(recapContext(loose))).toMatchObject({ headline: "最常在晚上 10 點播", shareLine: "最常在晚上 10 點播", peakHour: 22, peakNote: "晚上 10 點播最多" });
  });

  it("falls back to the busiest hour when the typical start is not a time", () => {
    const broken = yearDocument(); broken.rhythm!.typicalStart.time = "";
    expect(rhythmView(recapContext(broken)).headline).toBe("最常在晚上 10 點播");
  });

  it("takes the earlier hour on a tie, counting the day from 05:00", () => {
    // Hours 1 and 23 tie: counting from 05:00, 23:00 is 18 hours in and 01:00 is 20, though 1 is the smaller number.
    const late = yearDocument(); late.rhythm!.byHour = hoursOf({ 1: 6000, 23: 6000, 20: 600 });
    expect(rhythmView(recapContext(late))).toMatchObject({ peakHour: 23, peakNote: "晚上 11 點播最多" });
    // Hours 4 and 5 tie: the day starts at 05:00, and 04:00 is its last hour.
    const dawn = yearDocument(); dawn.rhythm!.byHour = hoursOf({ 4: 3000, 5: 3000 });
    expect(rhythmView(recapContext(dawn))).toMatchObject({ peakHour: 5, peakNote: "清晨 5 點播最多" });
    // Hours 0 and 12 tie: noon is 7 hours into the day that starts at 05:00, and midnight is 19.
    const noon = yearDocument(); noon.rhythm!.byHour = hoursOf({ 0: 3000, 12: 3000 });
    expect(rhythmView(recapContext(noon))).toMatchObject({ peakHour: 12, peakNote: "中午 12 點播最多" });
    // Hours 0 and 23 tie: 23:00 is 18 hours in and 00:00 is 19.
    const midnight = yearDocument(); midnight.rhythm!.byHour = hoursOf({ 0: 3000, 23: 3000 });
    expect(rhythmView(recapContext(midnight))).toMatchObject({ peakHour: 23, peakNote: "晚上 11 點播最多" });
    // Hours 20 and 22 tie: the earlier one however the day is counted, so the later hour does not win just by coming last.
    const evening = yearDocument(); evening.rhythm!.byHour = hoursOf({ 20: 3000, 22: 3000 });
    expect(rhythmView(recapContext(evening))).toMatchObject({ peakHour: 20, peakNote: "晚上 8 點播最多" });
    // Hours 5 and 23 tie: 05:00 is the first hour of the day.
    const first = yearDocument(); first.rhythm!.byHour = hoursOf({ 5: 3000, 23: 3000 });
    expect(rhythmView(recapContext(first))).toMatchObject({ peakHour: 5, peakNote: "清晨 5 點播最多" });
    // Hours 1, 13 and 23 tie: 13:00 is 8 hours into the day, 23:00 is 18 and 01:00 is 20.
    const three = yearDocument(); three.rhythm!.byHour = hoursOf({ 1: 3000, 13: 3000, 23: 3000 });
    expect(rhythmView(recapContext(three))).toMatchObject({ peakHour: 13, peakNote: "下午 1 點播最多" });
  });

  it("takes the earlier hour on a tie in the fallback headline too", () => {
    const doc = yearDocument(); doc.rhythm!.typicalStart.share = 0.1; doc.rhythm!.byHour = hoursOf({ 0: 3000, 12: 3000 });
    expect(rhythmView(recapContext(doc)).headline).toBe("最常在中午 12 點播");
  });

  it("names the peak at midnight as 半夜 12 點", () => {
    const doc = yearDocument(); doc.rhythm!.byHour = hoursOf({ 0: 3000, 1: 600 });
    expect(rhythmView(recapContext(doc))).toMatchObject({ peakHour: 0, peakNote: "半夜 12 點播最多" });
  });

  it("names the weekdays from Monday, so a tie reads Monday first", () => {
    const sunday = yearDocument(); sunday.rhythm!.byWeekday = [33, 22, 25, 28, 28, 30, 33];
    expect(rhythmView(recapContext(sunday)).weekday).toBe("週一和週日開得最勤，各 33 場。");
    const alone = yearDocument(); alone.rhythm!.byWeekday = [1, 2, 3, 4, 5, 6, 40];
    expect(rhythmView(recapContext(alone)).weekday).toBe("週日開得最勤，這一年開了 40 場。");
    const first = yearDocument(); first.rhythm!.byWeekday = [40, 2, 3, 4, 5, 6, 7];
    expect(rhythmView(recapContext(first)).weekday).toBe("週一開得最勤，這一年開了 40 場。");
  });

  it("says nothing about a weekday when no weekday has a stream", () => {
    const none = yearDocument(); none.rhythm!.byWeekday = [0, 0, 0, 0, 0, 0, 0];
    expect(rhythmView(recapContext(none)).weekday).toBeNull();
    // Two weekdays at zero are a tie too, but not one worth a sentence.
    const two = yearDocument(); two.rhythm!.byWeekday = [0, 0];
    expect(rhythmView(recapContext(two)).weekday).toBeNull();
    const empty = yearDocument(); empty.rhythm!.byWeekday = [];
    expect(rhythmView(recapContext(empty)).weekday).toBeNull();
  });

  it("writes the count of a weekday with a comma", () => {
    const busy = yearDocument(); busy.rhythm!.byWeekday = [24, 22, 25, 1234, 28, 30, 20];
    expect(rhythmView(recapContext(busy)).weekday).toBe("週四開得最勤，這一年開了 1,234 場。");
  });

  it("speaks of the month in a month", () => {
    const doc = monthDocument(); doc.rhythm = yearDocument().rhythm;
    expect(rhythmView(recapContext(doc)).weekday).toBe("週四開得最勤，這個月開了 33 場。");
  });

  it("has nothing to show without a rhythm block", () => {
    const none = yearDocument(); none.rhythm = null;
    expect(() => rhythmView(recapContext(none))).toThrow("recap card rhythm has no data");
    expect(() => rhythmView(recapContext(monthDocument()))).toThrow("recap card rhythm has no data");
  });
});

describe("the calendar card of a year", () => {
  it("names the longest streak and the busiest month", () => {
    const cal = calendarView(recapContext());
    expect(cal).toMatchObject({ label: "年曆", headline: "最長連續開了 14 天",
      sub: "3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。" });
    const noTwitch = yearDocument(); noTwitch.coverage.twitch = null;
    expect(calendarView(recapContext(noTwitch)).sub).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。");
    expect(cal.months).toHaveLength(12);
    expect(cal.months[9]).toMatchObject({ label: "10 月", badge: "22 場" });
  });

  it("lays a month out from Sunday, colors each day by its hours, and outlines the streak", () => {
    const cal = calendarView(recapContext());
    const march = cal.months[2]!.weeks.flat().filter(Boolean);
    expect(march.find((d) => d!.date === "2026-03-05")).toMatchObject({ streak: true, tip: "3/5（四）· 4.2 小時", level: 3 });   // 3 to under 4.5 hours
    expect(march.find((d) => d!.date === "2026-03-16")).toMatchObject({ streak: false, level: 0 });
    expect(cal.months[2]!.weeks[0]!.slice(0, 1)).toEqual([expect.objectContaining({ date: "2026-03-01" })]);   // 3/1 is a Sunday
  });

  it("colors a day by the hours it ran", () => {
    expect([dayLevel(0), dayLevel(119), dayLevel(120), dayLevel(180), dayLevel(270), dayLevel(480)]).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("gives the headline to the busiest month when the longest streak is under three days", () => {
    const brief = yearDocument(); brief.calendar!.streak = { days: 2, from: "2026-04-01", to: "2026-04-02" }; brief.coverage.twitch = null;
    expect(calendarView(recapContext(brief))).toMatchObject({ headline: "10 月開得最多，有 22 場", sub: "這一年有 168 天開台。" });
  });

  it("is the view of the calendar card, and its headline is what the share text says", () => {
    const cal = calendarView(recapContext());
    expect(cal.id).toBe("calendar");
    expect(cal.shareLine).toBe("最長連續開了 14 天");
    const brief = yearDocument(); brief.calendar!.streak = { days: 2, from: "2026-04-01", to: "2026-04-02" };
    expect(calendarView(recapContext(brief)).shareLine).toBe("10 月開得最多，有 22 場");
  });

  it("puts the streak in the headline from three days on", () => {
    const three = yearDocument(); three.calendar!.streak = { days: 3, from: "2026-04-06", to: "2026-04-08" };
    expect(calendarView(recapContext(three))).toMatchObject({
      headline: "最長連續開了 3 天", sub: "4/6 到 4/8 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。",
    });
    const two = yearDocument(); two.calendar!.streak = { days: 2, from: "2026-04-06", to: "2026-04-07" };
    expect(calendarView(recapContext(two)).headline).toBe("10 月開得最多，有 22 場");
  });

  it("adds the Twitch note to the line that gives the busiest month, wherever it stands", () => {
    const brief = yearDocument(); brief.calendar!.streak = { days: 2, from: "2026-04-01", to: "2026-04-02" };
    expect(calendarView(recapContext(brief)).sub).toBe("這一年有 168 天開台。Twitch 從 10/1 起才算進來。");
  });

  it("adds the Twitch note only when Twitch starts late and the busiest month is not before it", () => {
    const note = (from: string, byMonth?: [number, number][]) => {
      const doc = yearDocument(); doc.coverage.twitch = { from };
      if (byMonth) doc.calendar!.byMonth = byMonth;
      return calendarView(recapContext(doc)).sub;
    };
    const sessions = [12, 13, 15, 14, 16, 15, 14, 17, 16, 22, 14, 14].map((count): [number, number] => [count, 1000]);
    // October is the busiest month, so a start in September, in October, or on the last day of October counts.
    expect(note("2026-09-01")).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 9/1 起才算進來。");
    expect(note("2026-10-01")).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/1 起才算進來。");
    expect(note("2026-10-31")).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。Twitch 從 10/31 起才算進來。");
    // A start in November is after the busiest month: nothing in October lacks Twitch.
    expect(note("2026-11-01")).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。");
    // Covered from the first day of the period, so there is nothing to explain.
    expect(note("2026-01-01")).toBe("3/2 到 3/15 天天開台。10 月開得最多，有 22 場。");
    // The busiest month is August, which is before October: no note, though Twitch starts late.
    const august = [...sessions]; august[7] = [22, 1000];
    august[9] = [20, 1000];
    expect(note("2026-10-01", august)).toBe("3/2 到 3/15 天天開台。8 月開得最多，有 22 場。");
    // The busiest month is December, after October: the note stays.
    const december = [...sessions]; december[9] = [14, 1000]; december[11] = [23, 1000];
    expect(note("2026-10-01", december)).toBe("3/2 到 3/15 天天開台。12 月開得最多，有 23 場。Twitch 從 10/1 起才算進來。");
  });

  it("takes the earlier month when two months have the most sessions", () => {
    const tied = yearDocument();
    tied.calendar!.byMonth = [[12, 100], [13, 100], [15, 100], [14, 100], [16, 100], [15, 100], [14, 100], [22, 100], [16, 100], [22, 100], [14, 100], [14, 100]];
    const cal = calendarView(recapContext(tied));
    expect(cal.sub).toBe("3/2 到 3/15 天天開台。8 月開得最多，有 22 場。");   // August, so Twitch from October is not an issue
    expect(cal.months.map((month) => month.badge)).toEqual([null, null, null, null, null, null, null, "22 場", null, null, null, null]);
  });

  it("marks only the busiest month with its sessions", () => {
    const { months } = calendarView(recapContext());
    expect(months.map((month) => month.badge)).toEqual([null, null, null, null, null, null, null, null, null, "22 場", null, null]);
    expect(months.map((month) => month.label)).toEqual(range(1, 12).map((month) => `${month} 月`));
    expect(months.map((month) => month.month)).toEqual(range(1, 12));
  });

  it("holds the sessions and minutes of each month", () => {
    const { months } = calendarView(recapContext());
    expect(months.map((month) => month.sessions)).toEqual([12, 13, 15, 14, 16, 15, 14, 17, 16, 22, 14, 14]);
    expect(months.map((month) => month.minutes)).toEqual([1554, 2250, 3258, 2376, 2580, 2886, 1920, 3126, 2736, 3552, 2034, 2448]);
  });

  it("lists every month in the table the screen reader gets", () => {
    const { table } = calendarView(recapContext());
    expect(table).toEqual([
      { month: "1 月", sessions: "12 場", hours: "25 小時" }, { month: "2 月", sessions: "13 場", hours: "37 小時" },
      { month: "3 月", sessions: "15 場", hours: "54 小時" }, { month: "4 月", sessions: "14 場", hours: "39 小時" },
      { month: "5 月", sessions: "16 場", hours: "43 小時" }, { month: "6 月", sessions: "15 場", hours: "48 小時" },
      { month: "7 月", sessions: "14 場", hours: "32 小時" }, { month: "8 月", sessions: "17 場", hours: "52 小時" },
      { month: "9 月", sessions: "16 場", hours: "45 小時" }, { month: "10 月", sessions: "22 場", hours: "59 小時" },
      { month: "11 月", sessions: "14 場", hours: "33 小時" }, { month: "12 月", sessions: "14 場", hours: "40 小時" },
    ]);
  });

  it("writes the table's counts with a comma and its hours whole", () => {
    const doc = yearDocument(); doc.calendar!.byMonth = [[1234, 66000], [1, 40], [0, 0], ...yearDocument().calendar!.byMonth!.slice(3)];
    const { table } = calendarView(recapContext(doc));
    expect(table!.slice(0, 3)).toEqual([
      { month: "1 月", sessions: "1,234 場", hours: "1,100 小時" },
      { month: "2 月", sessions: "1 場", hours: "不到 1 小時" },
      { month: "3 月", sessions: "0 場", hours: "0 小時" },
    ]);
  });

  it("lays every month out in weeks of seven that start on Sunday, with blanks around the month", () => {
    const { months } = calendarView(recapContext());
    // January starts on a Thursday and ends on a Saturday.
    expect(gridOf(months[0]!)).toEqual([
      [null, null, null, null, 1, 2, 3], range(4, 10), range(11, 17), range(18, 24), range(25, 31)]);
    // February starts on a Sunday and has four whole weeks: no blanks at all.
    expect(gridOf(months[1]!)).toEqual([range(1, 7), range(8, 14), range(15, 21), range(22, 28)]);
    // March starts on a Sunday, and the 31st is a Tuesday.
    expect(gridOf(months[2]!)).toEqual([range(1, 7), range(8, 14), range(15, 21), range(22, 28), [29, 30, 31, null, null, null, null]]);
    // August starts on a Saturday: six blanks before the 1st, and the last week holds the 30th and the 31st.
    expect(gridOf(months[7]!)).toEqual([
      [null, null, null, null, null, null, 1], range(2, 8), range(9, 15), range(16, 22), range(23, 29), [30, 31, null, null, null, null, null]]);
    // December starts on a Tuesday.
    expect(gridOf(months[11]!)).toEqual([
      [null, null, 1, 2, 3, 4, 5], range(6, 12), range(13, 19), range(20, 26), [27, 28, 29, 30, 31, null, null]]);
  });

  it("holds every day of the year once, in order, and every week has seven cells", () => {
    const { months } = calendarView(recapContext());
    const cells = months.flatMap((month) => month.weeks.flat());
    for (const month of months) for (const week of month.weeks) expect(week).toHaveLength(7);
    const dates = cells.flatMap((cell) => (cell ? [cell.date] : []));
    const year = Array.from({ length: 365 }, (_, offset) => new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10));
    expect(dates).toEqual(year);
    // Blanks only pad the first and the last week of a month.
    for (const month of months) {
      const flat = month.weeks.flat();
      const first = flat.findIndex((cell) => cell !== null);
      const last = flat.length - 1 - [...flat].reverse().findIndex((cell) => cell !== null);
      expect(flat.slice(first, last + 1).every((cell) => cell !== null)).toBe(true);
      expect(first).toBeLessThan(7);
      expect(flat.length - 1 - last).toBeLessThan(7);
    }
  });

  it("holds a day's date, number, color level, streak flag and tip", () => {
    const { months } = calendarView(recapContext());
    const day = (month: number, date: string) => months[month - 1]!.weeks.flat().find((cell) => cell?.date === date);
    expect(day(3, "2026-03-05")).toEqual({ date: "2026-03-05", day: 5, level: 3, streak: true, tip: "3/5（四）· 4.2 小時" });
    expect(day(8, "2026-08-15")).toEqual({ date: "2026-08-15", day: 15, level: 5, streak: false, tip: "8/15（六）· 13.2 小時" });
    expect(day(3, "2026-03-01")).toEqual({ date: "2026-03-01", day: 1, level: 0, streak: false, tip: "3/1（日）· 沒開台" });
    expect(day(3, "2026-03-16")).toEqual({ date: "2026-03-16", day: 16, level: 0, streak: false, tip: "3/16（一）· 沒開台" });
    expect(day(1, "2026-01-01")).toEqual({ date: "2026-01-01", day: 1, level: 2, streak: false, tip: "1/1（四）· 2.2 小時" });
    expect(day(10, "2026-10-17")).toMatchObject({ level: 5, tip: "10/17（六）· 9.6 小時" });
    expect(day(12, "2026-12-31")).toMatchObject({ level: 4, tip: "12/31（四）· 4.5 小時" });
  });

  it("outlines exactly the days of the streak", () => {
    const { months } = calendarView(recapContext());
    const flagged = months.flatMap((month) => month.weeks.flat()).flatMap((cell) => (cell?.streak ? [cell.date] : []));
    expect(flagged).toEqual(range(2, 15).map((day) => `2026-03-${String(day).padStart(2, "0")}`));
  });

  it("outlines a streak that runs over a month's end in both months", () => {
    const doc = yearDocument(); doc.calendar!.streak = { days: 5, from: "2026-04-29", to: "2026-05-03" };
    const { months } = calendarView(recapContext(doc));
    const flagged = (month: number) => months[month - 1]!.weeks.flat().flatMap((cell) => (cell?.streak ? [cell.day] : []));
    expect(flagged(4)).toEqual([29, 30]);
    expect(flagged(5)).toEqual([1, 2, 3]);
  });

  it("outlines a streak of two days, but a lone day is not a streak", () => {
    const flagged = (streak: { days: number; from: string; to: string }) => {
      const doc = yearDocument(); doc.calendar!.streak = streak;
      return calendarView(recapContext(doc)).months.flatMap((month) => month.weeks.flat()).flatMap((cell) => (cell?.streak ? [cell.date] : []));
    };
    expect(flagged({ days: 2, from: "2026-04-01", to: "2026-04-02" })).toEqual(["2026-04-01", "2026-04-02"]);
    expect(flagged({ days: 1, from: "2026-04-02", to: "2026-04-02" })).toEqual([]);
  });

  it("colors a day by where its minutes fall between the thresholds", () => {
    const levels = [0, 1, 59, 60, 119, 120, 121, 179, 180, 181, 269, 270, 271, 479, 480, 481, 1500].map(dayLevel);
    expect(levels).toEqual([0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5]);
  });

  it("colors a day with no valid minutes as no stream", () => {
    expect([dayLevel(-30), dayLevel(Number.NaN)]).toEqual([0, 0]);
  });

  it("drops the busiest month and the table when the document has no monthly counts", () => {
    const doc = yearDocument(); doc.calendar!.byMonth = null;
    const cal = calendarView(recapContext(doc));
    expect(cal.table).toBeNull();
    expect(cal.months).toHaveLength(12);
    expect(cal.months.map((month) => [month.badge, month.sessions, month.minutes])).toEqual(Array.from({ length: 12 }, () => [null, null, null]));
    expect(cal).toMatchObject({ headline: "最長連續開了 14 天", sub: "3/2 到 3/15 天天開台。" });
    const short = yearDocument(); short.calendar!.byMonth = null; short.calendar!.streak = { days: 2, from: "2026-04-01", to: "2026-04-02" };
    expect(calendarView(recapContext(short))).toMatchObject({ headline: "這一年有 168 天開台", sub: null });
  });

  it("names no busiest month when no month has a stream", () => {
    const doc = yearDocument(); doc.calendar!.byMonth = Array.from({ length: 12 }, (): [number, number] => [0, 0]);
    expect(calendarView(recapContext(doc)).months.every((month) => month.badge === null)).toBe(true);
    expect(calendarView(recapContext(doc)).sub).toBe("3/2 到 3/15 天天開台。");
  });

  it("has nothing to show without a calendar block", () => {
    const none = yearDocument(); none.calendar = null;
    expect(() => calendarView(recapContext(none))).toThrow("recap card calendar has no data");
  });
});

describe("the calendar card of a month", () => {
  it("names the longest streak", () => {
    const monthCal = calendarView(recapContext(monthDocument()));
    expect(monthCal).toMatchObject({ label: "月曆", headline: "最長連續開了 8 天", sub: "11/14 到 11/21 天天開台。", table: null });
    expect(monthCal.months).toHaveLength(1);
  });

  it("names the days that ran when the streak is under three days", () => {
    const choppy = monthDocument(); choppy.calendar!.streak = { days: 2, from: "2026-11-03", to: "2026-11-04" };
    expect(calendarView(recapContext(choppy))).toMatchObject({ headline: "11 月有 17 天開台", sub: null });   // UI §10
  });

  it("is the view of the calendar card, and its headline is what the share text says", () => {
    const month = calendarView(recapContext(monthDocument()));
    expect(month.id).toBe("calendar");
    expect(month.shareLine).toBe("最長連續開了 8 天");
    const choppy = monthDocument(); choppy.calendar!.streak = { days: 1, from: "2026-11-03", to: "2026-11-03" };
    expect(calendarView(recapContext(choppy)).shareLine).toBe("11 月有 17 天開台");
  });

  it("writes the month's own number, and counts the days from the totals", () => {
    const december = monthDocument();
    december.period = { id: "2026-12", kind: "month", from: "2026-12-01", to: "2026-12-31", tz: "Asia/Taipei", state: "frozen" };
    december.calendar = { dayMinutes: new Array<number>(31).fill(0), byMonth: null, streak: { days: 1, from: "2026-12-09", to: "2026-12-09" } };
    december.totals.activeDays = 9;
    const cal = calendarView(recapContext(december));
    expect(cal).toMatchObject({ headline: "12 月有 9 天開台", sub: null });
    expect(cal.months[0]).toMatchObject({ month: 12, label: "12 月" });
    // December starts on a Tuesday.
    expect(gridOf(cal.months[0]!)[0]).toEqual([null, null, 1, 2, 3, 4, 5]);
  });

  it("holds the month's one grid, with no badge and no counts of its own", () => {
    const [month, ...rest] = calendarView(recapContext(monthDocument())).months;
    expect(rest).toEqual([]);
    expect(month).toMatchObject({ month: 11, label: "11 月", badge: null, sessions: null, minutes: null });
    // November starts on a Sunday and ends on a Monday.
    expect(gridOf(month!)).toEqual([range(1, 7), range(8, 14), range(15, 21), range(22, 28), [29, 30, null, null, null, null, null]]);
  });

  it("colors each day, tips it, and outlines the days of the streak", () => {
    const [month] = calendarView(recapContext(monthDocument())).months;
    const cells = month!.weeks.flat().filter((cell) => cell !== null);
    expect(cells).toHaveLength(30);
    const day = (date: string) => cells.find((cell) => cell.date === date);
    expect(day("2026-11-22")).toEqual({ date: "2026-11-22", day: 22, level: 5, streak: false, tip: "11/22（日）· 8.0 小時" });
    expect(day("2026-11-16")).toEqual({ date: "2026-11-16", day: 16, level: 4, streak: true, tip: "11/16（一）· 4.5 小時" });
    expect(day("2026-11-01")).toMatchObject({ level: 2, tip: "11/1（日）· 2.0 小時" });
    expect(day("2026-11-02")).toEqual({ date: "2026-11-02", day: 2, level: 0, streak: false, tip: "11/2（一）· 沒開台" });
    expect(cells.filter((cell) => cell.streak).map((cell) => cell.day)).toEqual(range(14, 21));
  });

  it("adds no Twitch note, since a month has no busiest month to explain", () => {
    const doc = monthDocument(); doc.coverage.twitch = { from: "2026-11-15" };
    expect(calendarView(recapContext(doc)).sub).toBe("11/14 到 11/21 天天開台。");
  });

  it("has nothing to show without a calendar block", () => {
    const none = monthDocument(); none.calendar = null;
    expect(() => calendarView(recapContext(none))).toThrow("recap card calendar has no data");
  });
});

// The stamp card is what a month's calendar is in the deck (spec §7.5): a stamp on each day that was streamed, a band under the longest
// streak and a ring round the busiest day. A year keeps its calendar. Every expected string is written out by hand from the spec and the
// fixture, 汐月ミナ's 2026-11: 17 days streamed, the streak 11/14 to 11/21, and 11/22 the busiest day with 8 hours in one stream.
describe("the stamp card of a month", () => {
  const stamps = (doc = monthDocument()) => stampsView(recapContext(doc));
  /** The days of the card as their numbers, a blank as null. */
  const gridOfStamps = (view: StampsView) => view.weeks.map((week) => week.map((cell) => cell?.day ?? null));
  const daysOf = (view: StampsView) => view.weeks.flat().filter((cell): cell is StampDay => cell !== null);
  /** The numbers of the days that carry this flag. */
  const flagged = (view: StampsView, flag: "stamped" | "streak" | "busiest") => daysOf(view).filter((cell) => cell[flag]).map((cell) => cell.day);
  /** A month of this length from `from`, every day without a stream but the ones that are given (by day of the month), and no records. */
  function monthOf(id: string, length: number, streamed: Record<number, number>) {
    const doc = monthDocument();
    doc.period = { id, kind: "month", from: `${id}-01`, to: `${id}-${String(length).padStart(2, "0")}`, tz: "Asia/Taipei", state: "frozen" };
    const dayMinutes = new Array<number>(length).fill(0);
    for (const [day, minutes] of Object.entries(streamed)) dayMinutes[Number(day) - 1] = minutes;
    doc.calendar = { dayMinutes, byMonth: null, streak: { days: 1, from: `${id}-01`, to: `${id}-01` } };
    doc.totals.activeDays = Object.keys(streamed).length;
    doc.records = null;
    return doc;
  }

  it("says the days that were streamed, who they belong to, and where the card is dated", () => {
    expect(stamps()).toMatchObject({
      id: "calendar", variant: "stamps", label: "集點卡", headline: "11 月有 17 天開台", shareLine: "11 月有 17 天開台",
      ariaLabel: "11 月有 17 天開台", lead: "11 月，汐月ミナ有", days: "17", unit: "天開台", title: "汐月ミナ 集點卡", stamp: "2026.11",
    });
  });

  // R23: the card sets its title bar by the width of the name, which is the name alone and not the title that it is part of.
  it("holds the name of the VTuber that the title says, for the card to set the title by its width", () => {
    expect(stamps().name).toBe("汐月ミナ");
    const doc = monthDocument();
    doc.channel.displayName = "星乃ミナト / Hoshino Minato";
    const view = stamps(doc);
    expect(view.name).toBe("星乃ミナト / Hoshino Minato");
    expect(view.title).toBe("星乃ミナト / Hoshino Minato 集點卡");
    expect(view.lead).toBe("11 月，星乃ミナト / Hoshino Minato有");
  });

  it("is the view of the calendar card, and its headline is what the share text says", () => {
    const view = stamps();
    expect(view.id).toBe("calendar");
    expect(view.shareLine).toBe(view.headline);
    expect(view.ariaLabel).toBe(view.headline);
  });

  it("lays the month out from Sunday, with blanks round it, the way the calendar does", () => {
    // November starts on a Sunday and ends on a Monday.
    expect(gridOfStamps(stamps())).toEqual([range(1, 7), range(8, 14), range(15, 21), range(22, 28), [29, 30, null, null, null, null, null]]);
  });

  it("holds the date and the number of every day, and which of the three marks it has", () => {
    const view = stamps();
    expect(daysOf(view)).toHaveLength(30);
    const day = (date: string) => daysOf(view).find((cell) => cell.date === date);
    expect(day("2026-11-01")).toEqual({ date: "2026-11-01", day: 1, stamped: true, streak: false, busiest: false });
    expect(day("2026-11-02")).toEqual({ date: "2026-11-02", day: 2, stamped: false, streak: false, busiest: false });
    expect(day("2026-11-16")).toEqual({ date: "2026-11-16", day: 16, stamped: true, streak: true, busiest: false });
    expect(day("2026-11-22")).toEqual({ date: "2026-11-22", day: 22, stamped: true, streak: false, busiest: true });
  });

  it("stamps the days that have minutes, and only those", () => {
    expect(flagged(stamps(), "stamped")).toEqual([1, 4, 7, 10, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 26, 28, 30]);
  });

  it("flags the days of the longest streak, for the band under them", () => {
    expect(flagged(stamps(), "streak")).toEqual(range(14, 21));
  });

  it("puts the streak in a pill from three days, and bands it from two", () => {
    const three = monthDocument(); three.calendar!.streak = { days: 3, from: "2026-11-14", to: "2026-11-16" };
    expect(stamps(three).streak).toBe("11/14 到 11/16 連開 3 天");
    expect(flagged(stamps(three), "streak")).toEqual([14, 15, 16]);
    // Under three days there is no pill, but two days in a row are still a streak, as they are on the calendar of a year.
    const two = monthDocument(); two.calendar!.streak = { days: 2, from: "2026-11-15", to: "2026-11-16" };
    expect(stamps(two).streak).toBeNull();
    expect(flagged(stamps(two), "streak")).toEqual([15, 16]);
  });

  it("bands no day for a lone day, which is not a streak", () => {
    const one = monthDocument(); one.calendar!.streak = { days: 1, from: "2026-11-16", to: "2026-11-16" };
    expect(stamps(one).streak).toBeNull();
    expect(flagged(stamps(one), "streak")).toEqual([]);
  });

  it("writes the longest streak with the days it ran, from the document", () => {
    expect(stamps().streak).toBe("11/14 到 11/21 連開 8 天");
    const longer = monthDocument(); longer.calendar!.streak = { days: 12, from: "2026-11-01", to: "2026-11-12" };
    expect(stamps(longer).streak).toBe("11/1 到 11/12 連開 12 天");
  });

  it("says the busiest day and its hours, and rings it", () => {
    const view = stamps();
    expect(view.busiest).toBe("11/22 播最久，播了 8.0 小時");
    expect(flagged(view, "busiest")).toEqual([22]);
  });

  it("counts the streams of a busiest day that had more than one, and rings that day", () => {
    const doc = monthDocument(); doc.records!.busiestDay = { date: "2026-11-21", minutes: 384, sessions: 2 };
    const view = stamps(doc);
    expect(view.busiest).toBe("11/21 播最久，2 場加起來 6.4 小時");
    expect(flagged(view, "busiest")).toEqual([21]);
  });

  // Review Focus 4: the busiest day is `records.busiestDay`, so a month with no records block has no ring and no last sentence.
  it("leaves out the ring and the last sentence of a month with no records", () => {
    const doc = monthDocument(); doc.records = null;
    const view = stamps(doc);
    expect(view.busiest).toBeNull();
    expect(flagged(view, "busiest")).toEqual([]);
    expect(flagged(view, "stamped")).toHaveLength(17);
    expect(view.streak).toBe("11/14 到 11/21 連開 8 天");
  });

  it("lists every day of the month in the table the screen reader gets, with its hours or that it had no stream", () => {
    const { table } = stamps();
    expect(table).toHaveLength(30);
    expect(table[0]).toEqual({ date: "11/1（日）", hours: "2.0 小時" });
    expect(table[1]).toEqual({ date: "11/2（一）", hours: "沒開台" });
    expect(table[15]).toEqual({ date: "11/16（一）", hours: "4.5 小時" });
    expect(table[21]).toEqual({ date: "11/22（日）", hours: "8.0 小時" });
    expect(table[29]).toEqual({ date: "11/30（一）", hours: "2.0 小時" });
    expect(table.filter((row) => row.hours === "沒開台")).toHaveLength(13);
  });

  it("writes the month's own number, with the month under ten padded on the stamp and not in the sentence", () => {
    const view = stamps(monthOf("2026-03", 31, { 2: 60, 5: 90, 30: 120 }));
    expect(view).toMatchObject({ lead: "3 月，汐月ミナ有", headline: "3 月有 3 天開台", days: "3", stamp: "2026.03" });
    expect(stamps(monthOf("2026-12", 31, { 9: 60 }))).toMatchObject({ lead: "12 月，汐月ミナ有", stamp: "2026.12", days: "1" });
  });

  it("lays a month that starts on a Saturday out in six rows", () => {
    // 2026-08-01 is a Saturday: a week of one day, four whole weeks and the 30th and the 31st.
    const view = stamps(monthOf("2026-08", 31, { 1: 60, 31: 120 }));
    expect(gridOfStamps(view)).toEqual([
      [null, null, null, null, null, null, 1], range(2, 8), range(9, 15), range(16, 22), range(23, 29), [30, 31, null, null, null, null, null],
    ]);
    expect(flagged(view, "stamped")).toEqual([1, 31]);
  });

  it("lays February of a year that starts on a Sunday out in four whole rows", () => {
    const view = stamps(monthOf("2026-02", 28, { 3: 60 }));
    expect(gridOfStamps(view)).toEqual([range(1, 7), range(8, 14), range(15, 21), range(22, 28)]);
    expect(view.weeks.flat().every((cell) => cell !== null)).toBe(true);
  });

  it("stamps no day of a month with no minutes, and still says the days from the totals", () => {
    const doc = monthOf("2026-12", 31, {});
    doc.totals.activeDays = 9;
    const view = stamps(doc);
    expect(flagged(view, "stamped")).toEqual([]);
    expect(view.days).toBe("9");
    expect(view.table.every((row) => row.hours === "沒開台")).toBe(true);
  });

  it("has nothing to show without a calendar block", () => {
    const none = monthDocument(); none.calendar = null;
    expect(() => stamps(none)).toThrow("recap card calendar has no data");
  });

  it("leaves the calendar view of a month, which a test or a share may still ask for, as it is", () => {
    expect(calendarView(recapContext(monthDocument()))).toMatchObject({ label: "月曆", headline: "最長連續開了 8 天" });
  });
});

describe("the longest stream's card", () => {
  // Task 10 (spec §7.6): the longest stream is a card of its own now, a number and a ticket. A Twitch stream has no picture, so its ticket
  // shows the channel's avatar; a YouTube stream shows its thumbnail. The ticket is numbered by the Taipei day the stream began.
  it("leads into the hours of a month's longest stream, and puts the stream on a ticket", () => {
    expect(longestView(recapContext(monthDocument()))).toEqual({
      id: "longest", label: "最長的一場", headline: "8.0 小時", shareLine: "最長的一場播了 8.0 小時",
      lead: "11 月最長的一場，播了", hours: "8.0", avatar: AVATAR, name: "汐月ミナ",
      ticket: {
        title: "週日聊天台", time: "11/22 20:00 開播，播到隔天 04:00", no: "No.2026-11-22",
        picture: { src: AVATAR, kind: "avatar" }, platform: "twitch", link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
      },
    });
  });

  it("reads a year's the same way, with the YouTube thumbnail on the ticket and the link to the stream", () => {
    expect(longestView(recapContext())).toEqual({
      id: "longest", label: "最長的一場", headline: "11.6 小時", shareLine: "最長的一場播了 11.6 小時",
      lead: "2026 年最長的一場，播了", hours: "11.6", avatar: AVATAR, name: "汐月ミナ",
      ticket: {
        title: "【耐久】唱到天亮", time: "8/15 19:00 開播，播到隔天 06:36", no: "No.2026-08-15",
        picture: { src: "https://i.ytimg.com/vi/minaLong001/hqdefault.jpg", kind: "thumbnail" }, platform: "youtube",
        link: { href: "https://www.youtube.com/watch?v=minaLong001", label: "看這一場" },
      },
    });
  });

  it("is the view of the longest card", () => {
    expect(longestView(recapContext()).id).toBe("longest");
    expect(longestView(recapContext(monthDocument())).id).toBe("longest");
  });

  it("writes the hours to one decimal, a half going up, in the number and the share line", () => {
    const doc = yearDocument(); doc.records!.longest = { ...doc.records!.longest, minutes: 9 * 60 + 9 };
    // 549 minutes is 9.15 hours.
    expect(longestView(recapContext(doc))).toMatchObject({ hours: "9.2", headline: "9.2 小時", shareLine: "最長的一場播了 9.2 小時" });
    doc.records!.longest = { ...doc.records!.longest, minutes: 30 };
    expect(longestView(recapContext(doc))).toMatchObject({ hours: "0.5", headline: "0.5 小時" });
  });

  it("numbers the ticket by the Taipei date the stream began, not the UTC one", () => {
    const doc = monthDocument();
    // 2026-11-22T17:00Z is 11/23 01:00 in Taipei.
    doc.records!.longest = twitch("twitch:1102", "深夜雜談", "2026-11-22T17:00:00Z", "2026-11-22T19:30:00Z");
    expect(longestView(recapContext(doc)).ticket).toMatchObject({ no: "No.2026-11-23", time: "11/23 01:00 開播，播到 03:30" });
  });

  it("says until when the stream ran: the same day, the next, or a later date", () => {
    const doc = monthDocument();
    doc.records!.longest = twitch("a", "x", "2026-11-14T11:30:00Z", "2026-11-14T15:10:00Z");
    expect(longestView(recapContext(doc)).ticket.time).toBe("11/14 19:30 開播，播到 23:10");
    doc.records!.longest = twitch("b", "x", "2026-11-14T11:30:00Z", "2026-11-14T16:42:00Z");
    expect(longestView(recapContext(doc)).ticket.time).toBe("11/14 19:30 開播，播到隔天 00:42");
    doc.records!.longest = twitch("c", "x", "2026-11-22T11:00:00Z", "2026-11-23T19:00:00Z");
    expect(longestView(recapContext(doc)).ticket.time).toBe("11/22 19:00 開播，播到 11/24 03:00");
  });

  it("puts the avatar on the ticket of a YouTube stream that has no thumbnail, and no address when the channel has no avatar", () => {
    const bare = yearDocument(); bare.records!.longest = { ...bare.records!.longest, thumbnail: null };
    expect(longestView(recapContext(bare)).ticket.picture).toEqual({ src: AVATAR, kind: "avatar" });
    const empty = yearDocument(); empty.records!.longest = { ...empty.records!.longest, thumbnail: "" };
    expect(longestView(recapContext(empty)).ticket.picture).toEqual({ src: AVATAR, kind: "avatar" });
    const none = monthDocument(); none.channel.avatar = null;
    expect(longestView(recapContext(none))).toMatchObject({ avatar: null, name: "汐月ミナ", ticket: { picture: { src: null, kind: "avatar" } } });
  });

  it("links a YouTube stream to its page, a Twitch stream to the channel, and nothing when the channel has no Twitch page", () => {
    expect(longestView(recapContext()).ticket.link).toEqual({ href: "https://www.youtube.com/watch?v=minaLong001", label: "看這一場" });
    expect(longestView(recapContext(monthDocument())).ticket.link).toEqual({ href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" });
    const doc = monthDocument(); doc.channel.twitchUrl = null;
    expect(longestView(recapContext(doc)).ticket.link).toBeNull();
  });

  it("leaves out what a stream with no usable times cannot say: its number, and the words about when it began and ended", () => {
    const doc = monthDocument(); doc.records!.longest = twitch("a", "x", "not-a-date", "not-a-date");
    expect(longestView(recapContext(doc)).ticket).toMatchObject({ time: "", no: "" });
  });

  it("has nothing to show without a records block", () => {
    const none = yearDocument(); none.records = null;
    expect(() => longestView(recapContext(none))).toThrow("recap card records has no data");
  });
});

describe("the late night's card", () => {
  // Task 10 (spec §7.7, P2, P4): the latest sign-off, in the sky, when it was past midnight. The pill is the part of the day and the big
  // figures are the clock, which are the two halves of what the headline and the share line speak.
  it("names the sign-off by its part of the day and its clock, with the stream it was", () => {
    expect(nightView(recapContext(monthDocument()))).toEqual({
      id: "night", label: "深夜", headline: "隔天半夜 4 點", shareLine: "最晚播到隔天半夜 4 點",
      lead: "最晚的一次，播到", day: "隔天半夜", clock: "4:00",
      title: "週日聊天台", began: "11/22 20:00 開播", sameAsLongest: "也是 11 月最長的一場",
      link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
    });
  });

  it("reads a year's, which is another stream than its longest, and says nothing of the longest", () => {
    expect(nightView(recapContext())).toEqual({
      id: "night", label: "深夜", headline: "隔天清晨 6:20", shareLine: "最晚播到隔天清晨 6:20",
      lead: "最晚的一次，播到", day: "隔天清晨", clock: "6:20",
      title: "深夜聊天台", began: "10/17 20:44 開播", sameAsLongest: null,
      link: { href: TWITCH_CHANNEL, label: "前往 Twitch 頻道" },
    });
  });

  it("says 「也是 2026 年最長的一場」 in a year whose latest sign-off is also its longest stream", () => {
    const doc = yearDocument(); doc.records!.latestSignOff = { ...doc.records!.longest };
    expect(nightView(recapContext(doc))).toMatchObject({
      day: "隔天清晨", clock: "6:36", title: "【耐久】唱到天亮", began: "8/15 19:00 開播", sameAsLongest: "也是 2026 年最長的一場",
      link: { href: "https://www.youtube.com/watch?v=minaLong001", label: "看這一場" },
    });
  });

  it("is the same stream as the longest only when the platform and the id are both the same", () => {
    const doc = monthDocument();
    doc.records!.latestSignOff = { ...doc.records!.longest, platform: "youtube" };
    expect(nightView(recapContext(doc))!.sameAsLongest).toBeNull();
    doc.records!.latestSignOff = { ...doc.records!.longest, id: "twitch:1102" };
    expect(nightView(recapContext(doc))!.sameAsLongest).toBeNull();
    doc.records!.latestSignOff = { ...doc.records!.longest };
    expect(nightView(recapContext(doc))!.sameAsLongest).toBe("也是 11 月最長的一場");
  });

  it("is the view of the night card", () => {
    expect(nightView(recapContext())!.id).toBe("night");
  });

  it("is there only when the sign-off was past midnight, which the Worker counts from noon of the day it began", () => {
    const late = (start: string, end: string) => {
      const doc = monthDocument(); doc.records!.latestSignOff = twitch("twitch:1201", "x", start, end);
      return nightView(recapContext(doc));
    };
    // 19:30 to 23:30: before midnight.
    expect(late("2026-11-14T11:30:00Z", "2026-11-14T15:30:00Z")).toBeNull();
    // 20:00 to 00:00 exactly: a lateness of 12, which is not past midnight.
    expect(late("2026-11-14T12:00:00Z", "2026-11-14T16:00:00Z")).toBeNull();
    expect(late("2026-11-14T12:00:00Z", "2026-11-14T16:01:00Z")).toMatchObject({ day: "隔天半夜", clock: "12:01" });
    // Began 11/15 01:00, so it is counted from the noon before.
    expect(late("2026-11-14T17:00:00Z", "2026-11-14T19:00:00Z")).toMatchObject({ day: "半夜", clock: "3:00" });
  });

  it("is none when there is no latest sign-off, a stream with no usable times, or no records block", () => {
    const none = monthDocument(); none.records!.latestSignOff = null;
    expect(nightView(recapContext(none))).toBeNull();
    const broken = monthDocument(); broken.records!.latestSignOff = twitch("a", "x", "not-a-date", "not-a-date");
    expect(nightView(recapContext(broken))).toBeNull();
    const bare = monthDocument(); bare.records = null;
    expect(nightView(recapContext(bare))).toBeNull();
  });

  it("links the stream like the ticket does, and to nothing when the channel has no Twitch page", () => {
    const doc = yearDocument(); doc.channel.twitchUrl = null;
    expect(nightView(recapContext(doc))!.link).toBeNull();
  });
});

describe("the context a view reads", () => {
  it("is left as it was, since the viewer keeps one index for every card", () => {
    for (const doc of [yearDocument(), monthDocument()]) {
      const ctx = recapContext(doc);
      const before = structuredClone(ctx);
      if (doc.rhythm) rhythmView(ctx);
      calendarView(ctx);
      longestView(ctx);
      nightView(ctx);
      expect(ctx).toEqual(before);
    }
  });
});

describe("the views as one union", () => {
  // The typecheck is the assertion: each case reads a field only its own view has, with no cast, and that works only while
  // every view's `id` is its own literal. The values are there so the cases run and the test is not empty.
  // The calendar card has two views, a year's calendar and a month's stamp card, which share the id and tell each other apart by `variant`,
  // which only the stamp card has.
  function ownField(view: RhythmView | CalendarView | StampsView | LongestView | NightView) {
    switch (view.id) {
      case "rhythm": return view.peakHour;
      case "calendar": return "variant" in view ? view.weeks.length : view.months.length;
      case "longest": return view.ticket.no;
      case "night": return view.clock;
    }
  }

  it("is told apart by the id, so each case reads its own view's fields", () => {
    const ctx = recapContext();
    expect(ownField(rhythmView(ctx))).toBe(22);
    expect(ownField(calendarView(ctx))).toBe(12);
    expect(ownField(stampsView(recapContext(monthDocument())))).toBe(5);
    expect(ownField(longestView(ctx))).toBe("No.2026-08-15");
    expect(ownField(nightView(ctx)!)).toBe("6:20");
  });

  it("gives every view the id of its card", () => {
    const ctx = recapContext();
    expect([rhythmView(ctx).id, calendarView(ctx).id, stampsView(recapContext(monthDocument())).id, longestView(ctx).id, nightView(ctx)!.id])
      .toEqual(["rhythm", "calendar", "calendar", "longest", "night"]);
  });

  it("tells the stamp card from the calendar of a year by its variant, which the calendar does not have", () => {
    expect("variant" in calendarView(recapContext())).toBe(false);
    expect("variant" in calendarView(recapContext(monthDocument()))).toBe(false);
    expect(stampsView(recapContext(monthDocument())).variant).toBe("stamps");
  });
});

describe("the words on these cards", () => {
  it("keep to the third person and to words that are fair to the VTuber in a year", () => {
    const ctx = recapContext();
    const words = [rhythmView(ctx), calendarView(ctx), longestView(ctx), nightView(ctx)!].flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(300);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it("keep to the third person and to words that are fair to the VTuber in a month", () => {
    const ctx = recapContext(monthDocument());
    const words = [calendarView(ctx), stampsView(ctx), longestView(ctx), nightView(ctx)!].flatMap(wordsOf);
    expect(words.length).toBeGreaterThan(150);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });

  it("keep to them on the short-streak and fallback wordings too", () => {
    const brief = yearDocument(); brief.calendar!.streak = { days: 2, from: "2026-04-01", to: "2026-04-02" };
    const loose = yearDocument(); loose.rhythm!.typicalStart.share = 0.1; loose.rhythm!.byWeekday = [33, 22, 25, 33, 28, 33, 8];
    const choppy = monthDocument(); choppy.calendar!.streak = { days: 2, from: "2026-11-03", to: "2026-11-04" };
    const words = [calendarView(recapContext(brief)), rhythmView(recapContext(loose)), calendarView(recapContext(choppy)), stampsView(recapContext(choppy))].flatMap(wordsOf);
    for (const word of BANNED_WORDS) expect(words.filter((text) => text.includes(word))).toEqual([]);
  });
});
