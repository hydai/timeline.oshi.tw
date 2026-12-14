import { describe, expect, it } from "vitest";
import {
  coverageText, daysAndHours, displayUrl, formatCount, formatHours1, formatTotalHours, fullDate, hoursPhrase, isPartialYear, largestRemainder,
  monthDay, monthDayWeekday, mondayIndex, shownTenths, signOffLateness, signOffParts, spokenHour, spokenSignOff, spokenSlot, spokenTime,
  sundayIndex, taipeiClock, taipeiDate, tenthsWords, totalHours, untilPhrase, weekdayName, wholeHours,
} from "@/lib/recap/format";
import type { Coverage, Period, StreamRef } from "@/lib/recap/types";
import { SITE_URL } from "@/lib/site";
import { partialYearDocument, twitch, yearDocument, youtube } from "../fixtures/recap";

// Every expected string is written out by hand from UI §6 and §12 and from plan decisions 9 and 10, so a test never
// repeats the code it checks. Dates and clocks are Asia/Taipei (UTC+8). Every instant below is written in UTC, so
// nothing here depends on the time zone of the machine that runs it.

describe("numbers", () => {
  it("writes thousands with a comma", () => {
    expect(formatCount(12400)).toBe("12,400");
    expect(formatCount(1620)).toBe("1,620");
    expect(formatCount(999)).toBe("999");
    expect(formatCount(0)).toBe("0");
  });

  it("counts whole hours and drops the rest", () => {
    expect(wholeHours(30720)).toBe(512);
    expect(wholeHours(0)).toBe(0);
    expect(wholeHours(59)).toBe(0);
    expect(wholeHours(60)).toBe(1);
    expect(wholeHours(119)).toBe(1);
  });

  it("writes one decimal for a single stream or day", () => {
    expect(formatHours1(696)).toBe("11.6");
    expect(formatHours1(480)).toBe("8.0");
    expect(formatHours1(252)).toBe("4.2");
    expect(formatHours1(792)).toBe("13.2");
    expect(formatHours1(0)).toBe("0.0");
  });

  it.each([
    [3, "0.1"], // 0.05 hours
    [9, "0.2"], // 0.15 hours: (9 / 60).toFixed(1) says "0.1", because 0.15 is stored just below itself
    [15, "0.3"],
    [21, "0.4"], // 0.35 hours: toFixed says "0.3"
    [57, "1.0"], // 0.95 hours: toFixed says "0.9"
    [69, "1.2"], // 1.15 hours: toFixed says "1.1"
  ])("rounds the exact half of %i minutes up to %s hours", (minutes, hours) => {
    expect(formatHours1(minutes)).toBe(hours);
  });

  it("stays within 0.05 hours of the true value for every minute, and sends an exact half up", () => {
    for (let minutes = 0; minutes <= 6000; minutes++) {
      const written = Number(formatHours1(minutes));
      const exact = minutes / 60;
      expect(Math.abs(written - exact)).toBeLessThanOrEqual(0.05 + 1e-9);
      if (minutes % 6 === 3) expect(written).toBeGreaterThan(exact);
    }
  });

  it("counts the tenths of an hour that formatHours1 writes, half up", () => {
    expect(shownTenths(716)).toBe(119); // 11.93 hours is written 11.9
    expect(shownTenths(717)).toBe(120); // 11.95 hours is written 12.0
    expect(shownTenths(480)).toBe(80);
    expect(shownTenths(696)).toBe(116);
    expect(shownTenths(0)).toBe(0);
    expect(shownTenths(2)).toBe(0);
    expect(shownTenths(3)).toBe(1); // the exact half of a tenth goes up
  });

  it("counts the minutes of an average, which are not whole, the same way", () => {
    expect(shownTenths(4266 / 18)).toBe(40); // 237 minutes
    expect(shownTenths(4265 / 18)).toBe(39); // 236.94 minutes
  });

  it("counts exactly the tenths that formatHours1 writes, for every minute", () => {
    for (let minutes = 0; minutes <= 6000; minutes++) {
      expect(Math.round(Number(formatHours1(minutes)) * 10)).toBe(shownTenths(minutes));
    }
  });

  it("says the whole hours with their unit", () => {
    expect(hoursPhrase(6120)).toBe("102 小時");
    expect(hoursPhrase(97200)).toBe("1,620 小時");
    expect(hoursPhrase(60)).toBe("1 小時");
    expect(hoursPhrase(119)).toBe("1 小時");
  });

  it("says 不到 1 小時 below an hour", () => {
    expect(hoursPhrase(45)).toBe("不到 1 小時");
    expect(hoursPhrase(59)).toBe("不到 1 小時");
    expect(hoursPhrase(0)).toBe("不到 1 小時");
  });

  it("puts a day count and the hours left over side by side", () => {
    expect(daysAndHours(512)).toBe("21 天又 8 小時");
    expect(daysAndHours(528)).toBe("22 天");
    expect(daysAndHours(24)).toBe("1 天");
    expect(daysAndHours(25)).toBe("1 天又 1 小時");
  });

  it("leaves out the days when there is less than one", () => {
    expect(daysAndHours(8)).toBe("8 小時");
    expect(daysAndHours(23)).toBe("23 小時");
    expect(daysAndHours(0)).toBe("0 小時");
  });
});

// A total is written in whole hours (spec §7.4), unless they would print 0, or less than the longest stream printed beside it: then it has
// one decimal, as the longest has, so that no total reads smaller than one of its parts. One formatter decides for every place that prints it.
describe("totalHours", () => {
  it("writes whole hours where they are not less than the longest stream", () => {
    expect(totalHours(3600, 480)).toEqual({ text: "60", value: 60, tenths: false });
    expect(totalHours(97200, 1434)).toEqual({ text: "1,620", value: 1620, tenths: false });
    // 5 h 59 min beside a longest stream of 5.0 h: as much is not less.
    expect(totalHours(359, 300)).toEqual({ text: "5", value: 5, tenths: false });
    expect(totalHours(600, null)).toEqual({ text: "10", value: 10, tenths: false });
  });

  it("writes one decimal where whole hours would be less than the longest stream beside them", () => {
    // A month of one stream of 354 minutes: 5 beside 5.9.
    expect(totalHours(354, 354)).toEqual({ text: "5.9", value: 5.9, tenths: true });
    // 5 h 59 min beside 5.1 h: the total rounds half up, as the longest does.
    expect(totalHours(359, 303)).toEqual({ text: "6.0", value: 6, tenths: true });
    expect(totalHours(1434, 1434)).toEqual({ text: "23.9", value: 23.9, tenths: true });
  });

  it("writes one decimal under an hour, where whole hours would be 0, with a longest stream or without", () => {
    expect(totalHours(40, 40)).toEqual({ text: "0.7", value: 0.7, tenths: true });
    expect(totalHours(30, null)).toEqual({ text: "0.5", value: 0.5, tenths: true });
  });

  it("writes the decimal as formatHours1 writes the longest stream's, and never less than it", () => {
    for (const minutes of [40, 354, 359, 1434, 7218]) {
      expect(totalHours(minutes, minutes).text).toBe(formatHours1(minutes));
      for (const longest of [minutes, minutes - 30, 1]) {
        const total = totalHours(minutes, longest);
        expect(Number(total.text.replace(/,/g, "")), `${minutes} ${longest}`).toBeGreaterThanOrEqual(Number(formatHours1(longest)));
        // The count-up writes its last step, the value, with formatTotalHours: it ends on the very text that is printed.
        expect(formatTotalHours(total.value, total.tenths)).toBe(total.text);
      }
    }
  });
});

describe("formatTotalHours", () => {
  it("writes a step of the count in the form of the total it counts to", () => {
    expect(formatTotalHours(0, true)).toBe("0.0");
    expect(formatTotalHours(5, true)).toBe("5.0");
    expect(formatTotalHours(5.9, true)).toBe("5.9");
    expect(formatTotalHours(120.3, true)).toBe("120.3");
    expect(formatTotalHours(0, false)).toBe("0");
    expect(formatTotalHours(1620, false)).toBe("1,620");
  });
});

describe("tenthsWords", () => {
  it("rounds a share to the nearest tenth", () => {
    expect(tenthsWords(0.42)).toBe("四成");
    expect(tenthsWords(0.68)).toBe("七成");
    expect(tenthsWords(0.5)).toBe("一半");
    expect(tenthsWords(0.04)).toBe("不到一成");
    expect(tenthsWords(0.96)).toBe("幾乎全部");
  });

  it("reads the platform card's own example, 63 of 151 hours on Twitch, as 四成", () => {
    expect(tenthsWords(3780 / (5280 + 3780))).toBe("四成");
  });

  it.each([
    [0.1, "一成"], [0.2, "二成"], [0.3, "三成"], [0.4, "四成"], [0.5, "一半"],
    [0.6, "六成"], [0.7, "七成"], [0.8, "八成"], [0.9, "九成"],
  ])("writes %s as %s", (share, words) => {
    expect(tenthsWords(share)).toBe(words);
  });

  it("calls everything within half a tenth of 0.5 一半", () => {
    expect(tenthsWords(0.45)).toBe("一半");
    expect(tenthsWords(0.54)).toBe("一半");
    expect(tenthsWords(0.44)).toBe("四成");
    expect(tenthsWords(0.55)).toBe("六成");
  });

  it.each([
    [0.05, "一成"], [0.15, "二成"], [0.25, "三成"], [0.35, "四成"],
    [0.65, "七成"], [0.75, "八成"], [0.85, "九成"],
  ])("rounds the exact half %s up to %s", (share, words) => {
    expect(tenthsWords(share)).toBe(words);
  });

  it("says 不到一成 below 5% and 幾乎全部 from 95%", () => {
    expect(tenthsWords(0)).toBe("不到一成");
    expect(tenthsWords(0.049)).toBe("不到一成");
    expect(tenthsWords(0.05)).toBe("一成");
    expect(tenthsWords(0.949)).toBe("九成");
    expect(tenthsWords(0.95)).toBe("幾乎全部");
    expect(tenthsWords(1)).toBe("幾乎全部");
  });
});

describe("largestRemainder", () => {
  it("hands the leftover points to the largest remainders, the earlier value first on a tie", () => {
    expect(largestRemainder([1, 1, 1])).toEqual([34, 33, 33]);
    expect(largestRemainder([1, 1, 4])).toEqual([17, 17, 66]);
    expect(largestRemainder([1, 4, 4])).toEqual([11, 45, 44]);
    expect(largestRemainder([1, 1, 1, 1, 1, 1, 1])).toEqual([15, 15, 14, 14, 14, 14, 14]);
  });

  it("gives a later value the point when its remainder is bigger", () => {
    expect(largestRemainder([1, 2])).toEqual([33, 67]);
    expect(largestRemainder([5280, 3780])).toEqual([58, 42]);
    expect(largestRemainder([10, 20, 31])).toEqual([16, 33, 51]);
    expect(largestRemainder([3, 3, 1])).toEqual([43, 43, 14]);
  });

  it("keeps exact shares as they are", () => {
    expect(largestRemainder([1, 1])).toEqual([50, 50]);
    expect(largestRemainder([2, 3])).toEqual([40, 60]);
    expect(largestRemainder([3, 1])).toEqual([75, 25]);
    expect(largestRemainder([7])).toEqual([100]);
  });

  it("leaves a zero at zero", () => {
    expect(largestRemainder([0, 5])).toEqual([0, 100]);
    expect(largestRemainder([1, 0, 1, 1])).toEqual([34, 0, 33, 33]);
  });

  it("returns zeros when there is nothing to share", () => {
    expect(largestRemainder([0, 0])).toEqual([0, 0]);
    expect(largestRemainder([])).toEqual([]);
  });

  it("always adds up to 100, each value within one point of its exact share", () => {
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (let round = 0; round < 500; round++) {
      const values = Array.from({ length: 1 + (next() % 6) }, () => next() % 5000);
      const total = values.reduce((sum, value) => sum + value, 0);
      const percents = largestRemainder(values);
      if (total === 0) {
        expect(percents).toEqual(values.map(() => 0));
        continue;
      }
      expect(percents.reduce((sum, percent) => sum + percent, 0)).toBe(100);
      percents.forEach((percent, index) => {
        const exact = (values[index]! * 100) / total;
        expect(percent).toBeGreaterThanOrEqual(Math.floor(exact));
        expect(percent).toBeLessThanOrEqual(Math.ceil(exact));
      });
    }
  });
});

describe("weekdayName", () => {
  it("counts from Monday", () => {
    expect(weekdayName(3)).toBe("週四");
    expect([0, 1, 2, 3, 4, 5, 6].map(weekdayName)).toEqual(["週一", "週二", "週三", "週四", "週五", "週六", "週日"]);
  });

  it("reads an index outside the week as empty", () => {
    expect(weekdayName(-1)).toBe("");
    expect(weekdayName(7)).toBe("");
  });
});

// The one place that says where a date falls in a week, for the title rules, which count from Monday as `rhythm.byWeekday` does, and for
// the calendar's rows, which start on Sunday. 2026 starts on a Thursday. The weekdays are written out by hand, not read from a Date.
describe("the weekday of a date", () => {
  const DATES: [string, string, number, number][] = [
    // date, the day it is, from Sunday, from Monday
    ["2026-11-01", "a Sunday", 0, 6],
    ["2026-02-02", "a Monday", 1, 0],
    ["2026-12-01", "a Tuesday", 2, 1],
    ["2026-01-01", "a Thursday, the first of the year", 4, 3],
    ["2026-08-01", "a Saturday", 6, 5],
    ["2028-02-29", "a Tuesday, a leap day", 2, 1],
    ["2026-12-31", "a Thursday, the last of the year", 4, 3],
  ];

  it.each(DATES)("counts %s, %s, as %d from Sunday and %d from Monday", (date, _day, fromSunday, fromMonday) => {
    expect(sundayIndex(date)).toBe(fromSunday);
    expect(mondayIndex(date)).toBe(fromMonday);
  });

  it("puts a week that starts on Monday one day behind one that starts on Sunday, with Sunday last", () => {
    // 2026-02-01 is a Sunday: seven days from it run 0 to 6 from Sunday, and 6, 0, 1, 2, 3, 4, 5 from Monday.
    const week = ["2026-02-01", "2026-02-02", "2026-02-03", "2026-02-04", "2026-02-05", "2026-02-06", "2026-02-07"];
    expect(week.map(sundayIndex)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(week.map(mondayIndex)).toEqual([6, 0, 1, 2, 3, 4, 5]);
    expect(week.map(mondayIndex).map(weekdayName)).toEqual(["週日", "週一", "週二", "週三", "週四", "週五", "週六"]);
  });
});

describe("Taipei dates and clocks", () => {
  it("takes the date in Taipei", () => {
    expect(taipeiDate("2026-08-21T20:00:00Z")).toBe("2026-08-22");
    expect(taipeiDate("2026-05-02T15:59:00Z")).toBe("2026-05-02");
    expect(taipeiDate("2026-05-02T16:00:00Z")).toBe("2026-05-03");
  });

  it("takes the clock in Taipei with its leading zero", () => {
    expect(taipeiClock("2026-05-02T22:20:00Z")).toBe("06:20");
    expect(taipeiClock("2026-05-02T16:00:00Z")).toBe("00:00");
    expect(taipeiClock("2026-05-02T15:59:00Z")).toBe("23:59");
  });

  it("reads a timestamp that is not one as empty", () => {
    expect(taipeiDate("not-a-date")).toBe("");
    expect(taipeiClock("not-a-date")).toBe("");
  });
});

describe("calendar dates", () => {
  it("writes the month and day without zeros", () => {
    expect(monthDay("2026-03-02")).toBe("3/2");
    expect(monthDay("2026-12-31")).toBe("12/31");
    expect(monthDay("2026-01-01")).toBe("1/1");
  });

  it("adds the weekday in full-width brackets", () => {
    expect(monthDayWeekday("2026-08-15")).toBe("8/15（六）");
    expect(monthDayWeekday("2026-03-05")).toBe("3/5（四）");
    expect(monthDayWeekday("2026-03-01")).toBe("3/1（日）");
    expect(monthDayWeekday("2026-03-02")).toBe("3/2（一）");
  });

  it("writes the year only in the full form", () => {
    expect(fullDate("2023-08-20")).toBe("2023/8/20");
    expect(fullDate("2026-12-31")).toBe("2026/12/31");
  });

  it("reads a date that is not one as empty", () => {
    expect(monthDay("")).toBe("");
    expect(monthDayWeekday("")).toBe("");
    expect(fullDate("")).toBe("");
    expect(monthDay("soon")).toBe("");
  });
});

// The day parts are UI §6.3's table, with 清晨 for 5 to 7 (decision 9).
const SPOKEN_HOURS = [
  "半夜 12 點", "半夜 1 點", "半夜 2 點", "半夜 3 點", "半夜 4 點",
  "清晨 5 點", "清晨 6 點", "清晨 7 點",
  "早上 8 點", "早上 9 點", "早上 10 點", "早上 11 點",
  "中午 12 點",
  "下午 1 點", "下午 2 點", "下午 3 點", "下午 4 點", "下午 5 點",
  "晚上 6 點", "晚上 7 點", "晚上 8 點", "晚上 9 點", "晚上 10 點", "晚上 11 點",
];

describe("spoken hours", () => {
  it.each(SPOKEN_HOURS.map((spoken, hour): [number, string] => [hour, spoken]))("says hour %i as %s", (hour, spoken) => {
    expect(spokenHour(hour)).toBe(spoken);
  });

  it("knows the cases the spec names", () => {
    expect(spokenHour(22)).toBe("晚上 10 點");
    expect(spokenHour(0)).toBe("半夜 12 點");
  });
});

describe("spokenSlot", () => {
  it("says a start time as the nearest hour or half hour", () => {
    expect(spokenSlot("21:00")).toBe("晚上 9 點");
    expect(spokenSlot("21:30")).toBe("晚上 9 點半");
    expect(spokenSlot("00:30")).toBe("半夜 12 點半");
    expect(spokenSlot("12:00")).toBe("中午 12 點");
    expect(spokenSlot("05:00")).toBe("清晨 5 點");
    expect(spokenSlot("07:30")).toBe("清晨 7 點半"); // decision 9: 5 to 7 is 清晨
    expect(spokenSlot("08:00")).toBe("早上 8 點");
    expect(spokenSlot("08:30")).toBe("早上 8 點半");
    expect(spokenSlot("13:00")).toBe("下午 1 點");
  });

  it("adds 半 to every hour's wording on the half hour", () => {
    SPOKEN_HOURS.forEach((spoken, hour) => {
      const clock = `${String(hour).padStart(2, "0")}:30`;
      expect(spokenSlot(clock)).toBe(`${spoken}半`);
      expect(spokenSlot(`${String(hour).padStart(2, "0")}:00`)).toBe(spoken);
    });
  });

  it("keeps the minutes of a time that is not on a half hour", () => {
    expect(spokenSlot("21:15")).toBe("晚上 9:15");
    expect(spokenSlot("00:05")).toBe("半夜 12:05");
  });

  it("reads a time that is not one as empty", () => {
    expect(spokenSlot("")).toBe("");
    expect(spokenSlot("9pm")).toBe("");
    expect(spokenSlot("24:00")).toBe("");
    expect(spokenSlot("21:60")).toBe("");
  });
});

describe("spokenTime", () => {
  it("writes H:MM in Taipei time", () => {
    expect(spokenTime("2026-05-02T18:10:00Z")).toBe("半夜 2:10");
    expect(spokenTime("2026-05-02T22:20:00Z")).toBe("清晨 6:20");
    expect(spokenTime("2026-05-02T13:05:00Z")).toBe("晚上 9:05");
    expect(spokenTime("2026-05-02T13:30:00Z")).toBe("晚上 9:30"); // a half hour is 9:30 here; 點半 is for slots
  });

  it("writes H 點 on the hour", () => {
    expect(spokenTime("2026-05-02T13:00:00Z")).toBe("晚上 9 點");
    expect(spokenTime("2026-05-02T16:00:00Z")).toBe("半夜 12 點");
    expect(spokenTime("2026-05-02T04:00:00Z")).toBe("中午 12 點");
  });

  it("uses 12 for both midnight and noon", () => {
    expect(spokenTime("2026-05-02T16:40:00Z")).toBe("半夜 12:40");
    expect(spokenTime("2026-05-02T04:07:00Z")).toBe("中午 12:07");
    expect(spokenTime("2026-05-02T05:30:00Z")).toBe("下午 1:30");
  });

  it.each([
    ["2026-05-02T20:59:00Z", "半夜 4:59"], // 04:59
    ["2026-05-02T21:00:00Z", "清晨 5 點"], // 05:00
    ["2026-05-02T23:59:00Z", "清晨 7:59"], // 07:59
    ["2026-05-03T00:00:00Z", "早上 8 點"], // 08:00
    ["2026-05-02T03:59:00Z", "早上 11:59"], // 11:59
    ["2026-05-02T04:59:00Z", "中午 12:59"], // 12:59
    ["2026-05-02T05:00:00Z", "下午 1 點"], // 13:00
    ["2026-05-02T09:59:00Z", "下午 5:59"], // 17:59
    ["2026-05-02T10:00:00Z", "晚上 6 點"], // 18:00
    ["2026-05-02T15:59:00Z", "晚上 11:59"], // 23:59
  ])("puts %s on the right side of its day part: %s", (iso, spoken) => {
    expect(spokenTime(iso)).toBe(spoken);
  });

  it("reads a timestamp that is not one as empty", () => {
    expect(spokenTime("not-a-date")).toBe("");
  });
});

describe("spokenSignOff", () => {
  const stream = (start: string, end: string): StreamRef => ({
    id: "x", platform: "youtube", title: "t", start, end, minutes: 1, url: null, thumbnail: null,
  });
  const signOff = (start: string, end: string) => spokenSignOff(stream(start, end));

  it("says 隔天 when the stream ends on the day after it started", () => {
    expect(signOff("2026-05-02T13:00:00Z", "2026-05-02T22:20:00Z")).toBe("隔天清晨 6:20"); // 5/2 21:00 to 5/3 06:20
    expect(signOff("2026-05-02T13:00:00Z", "2026-05-03T00:40:00Z")).toBe("隔天早上 8:40"); // 5/2 21:00 to 5/3 08:40
  });

  it("leaves 隔天 out when it started after midnight and ended the same Taipei day", () => {
    expect(signOff("2026-05-02T17:00:00Z", "2026-05-02T22:20:00Z")).toBe("清晨 6:20"); // 5/3 01:00 to 5/3 06:20
    expect(signOff("2026-05-02T16:30:00Z", "2026-05-02T22:20:00Z")).toBe("清晨 6:20"); // 5/3 00:30 to 5/3 06:20
  });

  it("counts the Taipei date, not the hours between", () => {
    expect(signOff("2026-05-02T15:59:00Z", "2026-05-02T16:01:00Z")).toBe("隔天半夜 12:01"); // 5/2 23:59 to 5/3 00:01
    expect(signOff("2026-05-02T13:00:00Z", "2026-05-02T16:00:00Z")).toBe("隔天半夜 12 點"); // 5/2 21:00 to 5/3 00:00
    expect(signOff("2026-05-02T14:00:00Z", "2026-05-02T15:59:00Z")).toBe("晚上 11:59"); // 5/2 22:00 to 5/2 23:59
  });

  it("carries over a month and a year", () => {
    expect(signOff("2026-12-31T14:00:00Z", "2026-12-31T22:20:00Z")).toBe("隔天清晨 6:20"); // 12/31 22:00 to 1/1 06:20
    expect(signOff("2026-04-30T14:00:00Z", "2026-04-30T19:00:00Z")).toBe("隔天半夜 3 點"); // 4/30 22:00 to 5/1 03:00
  });

  it("says 隔天 only for the very next date, as UI §6.5 words it", () => {
    expect(signOff("2026-05-02T13:00:00Z", "2026-05-03T22:20:00Z")).toBe("清晨 6:20"); // 5/2 21:00 to 5/4 06:20
  });

  it("reads a stream without usable times as empty", () => {
    expect(signOff("not-a-date", "not-a-date")).toBe("");
  });
});

describe("signOffParts", () => {
  // Task 10: the night card sets the part of the day in a pill and the clock under it, in big figures. The part is what
  // `spokenSignOff` opens with, 「隔天」 and the day part, and the clock is the 12-hour H:MM of the end, 「4:00」, with the minutes always.
  it("splits the clock of a sign-off from the part of the day it falls in", () => {
    expect(signOffParts(twitch("a", "x", "2026-11-22T12:00:00Z", "2026-11-22T20:00:00Z"))).toEqual({ day: "隔天半夜", clock: "4:00" });
    expect(signOffParts(twitch("b", "x", "2026-11-21T13:00:00Z", "2026-11-21T17:38:00Z"))).toEqual({ day: "隔天半夜", clock: "1:38" });
    expect(signOffParts(twitch("c", "x", "2026-11-22T17:00:00Z", "2026-11-22T19:00:00Z"))).toEqual({ day: "半夜", clock: "3:00" });
  });

  it("says 隔天 only for the very next Taipei date, as spokenSignOff does", () => {
    expect(signOffParts(twitch("a", "x", "2026-05-02T13:00:00Z", "2026-05-02T22:20:00Z"))).toEqual({ day: "隔天清晨", clock: "6:20" }); // 5/2 21:00 to 5/3 06:20
    expect(signOffParts(twitch("b", "x", "2026-05-02T17:00:00Z", "2026-05-02T22:20:00Z"))).toEqual({ day: "清晨", clock: "6:20" });   // 5/3 01:00 to 5/3 06:20
    expect(signOffParts(twitch("c", "x", "2026-05-02T13:00:00Z", "2026-05-03T22:20:00Z"))).toEqual({ day: "清晨", clock: "6:20" });   // 5/2 21:00 to 5/4 06:20
  });

  it("writes midnight and noon as 12, and keeps the minutes of an hour on the hour", () => {
    expect(signOffParts(twitch("a", "x", "2026-05-02T13:00:00Z", "2026-05-02T16:42:00Z"))).toEqual({ day: "隔天半夜", clock: "12:42" }); // 00:42
    expect(signOffParts(twitch("b", "x", "2026-05-02T13:00:00Z", "2026-05-02T16:00:00Z"))).toEqual({ day: "隔天半夜", clock: "12:00" }); // 00:00
    expect(signOffParts(twitch("c", "x", "2026-05-02T01:00:00Z", "2026-05-02T04:05:00Z"))).toEqual({ day: "中午", clock: "12:05" });     // 12:05
    expect(signOffParts(twitch("d", "x", "2026-05-02T13:00:00Z", "2026-05-02T15:59:00Z"))).toEqual({ day: "晚上", clock: "11:59" });     // 23:59
  });

  it("is the words of spokenSignOff, cut in two, for every hour of the day", () => {
    for (let hour = 0; hour < 24; hour++) {
      const end = new Date(Date.UTC(2026, 4, 3, hour - 8, 20)).toISOString();   // 5/3 at `hour`:20 Taipei
      const stream = twitch("a", "x", "2026-05-02T13:00:00Z", end);
      const { day, clock } = signOffParts(stream);
      expect(`${day} ${clock}`).toBe(spokenSignOff(stream));
    }
  });

  it("reads a stream without usable times as nothing", () => {
    expect(signOffParts(twitch("a", "x", "not-a-date", "not-a-date"))).toEqual({ day: "", clock: "" });
  });
});

describe("untilPhrase", () => {
  // Task 10: where a ticket says when the stream stopped, by the Taipei date: the same day, the next, or a later one.
  it("says until when a stream ran: the same day, the next, or a later date", () => {
    expect(untilPhrase(youtube("a", "x", "2026-11-14T11:30:00Z", "2026-11-14T15:10:00Z"))).toBe("播到 23:10");
    expect(untilPhrase(youtube("b", "x", "2026-11-14T11:30:00Z", "2026-11-14T16:42:00Z"))).toBe("播到隔天 00:42");
    expect(untilPhrase(youtube("c", "x", "2026-11-22T11:00:00Z", "2026-11-23T19:00:00Z"))).toBe("播到 11/24 03:00");
  });

  it("counts the Taipei date, not the hours between, and not the UTC date", () => {
    expect(untilPhrase(twitch("a", "x", "2026-11-14T15:59:00Z", "2026-11-14T16:01:00Z"))).toBe("播到隔天 00:01"); // 23:59 to 00:01
    expect(untilPhrase(twitch("b", "x", "2026-11-14T16:30:00Z", "2026-11-14T17:30:00Z"))).toBe("播到 01:30");    // 00:30 to 01:30, one date
    expect(untilPhrase(twitch("c", "x", "2026-11-14T00:00:00Z", "2026-11-14T15:59:00Z"))).toBe("播到 23:59");    // 08:00 to 23:59
  });

  it("writes the later date without a leading zero, across a month and a year", () => {
    expect(untilPhrase(twitch("a", "x", "2026-11-29T11:00:00Z", "2026-12-01T19:00:00Z"))).toBe("播到 12/2 03:00");
    expect(untilPhrase(twitch("b", "x", "2026-12-30T11:00:00Z", "2027-01-01T19:00:00Z"))).toBe("播到 1/2 03:00");
    expect(untilPhrase(twitch("c", "x", "2026-12-31T14:00:00Z", "2026-12-31T22:20:00Z"))).toBe("播到隔天 06:20");
  });

  it("reads a stream without usable times as nothing", () => {
    expect(untilPhrase(twitch("a", "x", "not-a-date", "not-a-date"))).toBe("");
  });
});

describe("signOffLateness", () => {
  it("counts lateness from noon of the start's day, or of the day before for a start before noon", () => {
    expect(signOffLateness(twitch("a", "x", "2026-11-22T12:00:00Z", "2026-11-22T20:00:00Z"))).toBe(16); // 20:00 → 04:00
    expect(signOffLateness(twitch("b", "x", "2026-11-22T17:00:00Z", "2026-11-22T19:00:00Z"))).toBe(15); // starts 01:00, ends 03:00
    expect(signOffLateness(twitch("c", "x", "2026-11-21T13:00:00Z", "2026-11-21T16:00:00Z"))).toBe(12); // ends 00:00 exactly: not past midnight
  });

  it("switches from the day before to the same day at 12:00 sharp", () => {
    expect(signOffLateness(twitch("a", "x", "2026-11-22T04:00:00Z", "2026-11-22T06:00:00Z"))).toBe(2); // 12:00 → 14:00, from that day's noon
    expect(signOffLateness(twitch("b", "x", "2026-11-22T03:59:00Z", "2026-11-22T05:00:00Z"))).toBe(25); // 11:59 → 13:00, from the noon before
  });

  it("keeps the minutes as a fraction of an hour", () => {
    // 11/21 21:00 → 11/22 06:40 is 18 hours and 40 minutes after the noon of 11/21.
    expect(signOffLateness(twitch("a", "x", "2026-11-21T13:00:00Z", "2026-11-21T22:40:00Z"))).toBeCloseTo(18 + 2 / 3, 10);
    expect(signOffLateness(twitch("b", "x", "2026-11-21T13:00:00Z", "2026-11-21T22:00:00Z"))).toBe(18);
    expect(signOffLateness(twitch("c", "x", "2026-11-21T13:00:00Z", "2026-11-21T16:01:00Z"))).toBeGreaterThan(12);
  });

  it("goes back across a month and a year to the noon before", () => {
    expect(signOffLateness(twitch("a", "x", "2026-12-31T17:00:00Z", "2026-12-31T19:00:00Z"))).toBe(15); // 1/1 01:00 → 03:00, from 12/31 noon
    expect(signOffLateness(twitch("b", "x", "2026-11-30T17:00:00Z", "2026-11-30T19:00:00Z"))).toBe(15); // 12/1 01:00 → 03:00, from 11/30 noon
  });

  it("is not a number for a stream without usable times, which no threshold is met by", () => {
    const lateness = signOffLateness(twitch("a", "x", "soon", "later"));
    expect(lateness).toBeNaN();
    expect(lateness > 12).toBe(false);
    expect(lateness <= 12).toBe(false);
  });
});

describe("coverageText", () => {
  const year: Period = { id: "2026", kind: "year", from: "2026-01-01", to: "2026-12-31" };
  const nov: Period = { id: "2026-11", kind: "month", from: "2026-11-01", to: "2026-11-30" };
  const cov = (youtube: string, twitch: string | null, notCovered = false): Coverage => ({
    youtube: { from: youtube }, twitch: twitch ? { from: twitch } : null, twitchAccountNotCovered: notCovered,
  });

  it("names each platform's start in a year", () => {
    expect(coverageText(cov("2026-01-01", "2026-10-01"), year)).toBe("YouTube 全年 · Twitch 10/1 起");
    expect(coverageText(cov("2026-04-06", "2026-10-01"), year)).toBe("YouTube 4/6 起 · Twitch 10/1 起");
    expect(coverageText(cov("2026-06-01", "2026-01-01"), year)).toBe("YouTube 6/1 起 · Twitch 全年");
  });

  it("joins the platforms when both cover the whole year", () => {
    expect(coverageText(cov("2026-01-01", "2026-01-01"), year)).toBe("YouTube 和 Twitch 全年");
  });

  it("keeps two partial starts apart even on the same day", () => {
    expect(coverageText(cov("2026-04-06", "2026-04-06"), year)).toBe("YouTube 4/6 起 · Twitch 4/6 起");
  });

  it("says Twitch is not covered when the account is known but unrecorded", () => {
    expect(coverageText(cov("2026-01-01", null, true), year)).toBe("僅 YouTube · Twitch 未收錄");
    expect(coverageText(cov("2026-05-27", null, true), year)).toBe("僅 YouTube 5/27 起 · Twitch 未收錄");
  });

  it("names only YouTube when there is no Twitch account to mention", () => {
    expect(coverageText(cov("2026-01-01", null), year)).toBe("YouTube 全年");
    expect(coverageText(cov("2026-08-03", null), year)).toBe("YouTube 8/3 起");
  });

  it("says 全月 where a year says 全年", () => {
    expect(coverageText(cov("2026-11-01", "2026-11-01"), nov)).toBe("YouTube 和 Twitch 全月");
    expect(coverageText(cov("2026-11-01", "2026-11-15"), nov)).toBe("YouTube 全月 · Twitch 11/15 起");
    expect(coverageText(cov("2026-11-01", null), nov)).toBe("YouTube 全月");
    expect(coverageText(cov("2026-11-10", "2026-11-15"), nov)).toBe("YouTube 11/10 起 · Twitch 11/15 起");
    expect(coverageText(cov("2026-11-01", null, true), nov)).toBe("僅 YouTube · Twitch 未收錄");
    expect(coverageText(cov("2026-11-15", null, true), nov)).toBe("僅 YouTube 11/15 起 · Twitch 未收錄");
  });

  it("reads a start before the period as covering all of it", () => {
    expect(coverageText(cov("2025-06-01", null), year)).toBe("YouTube 全年");
    expect(coverageText(cov("2025-06-01", "2025-12-01"), nov)).toBe("YouTube 和 Twitch 全月");
  });

  // Review Focus 4: a year counted only to 11/30 is not covered 「全年」, so a platform that starts with it says its first day. A later start and
  // 「未收錄」 are written as in a whole year.
  describe("in a year counted to 11/30", () => {
    const early = partialYearDocument().period;

    it.each([
      ["YouTube and Twitch from different days", cov("2026-01-01", "2026-10-01"), "YouTube 1/1 起 · Twitch 10/1 起"],
      ["both platforms from the first day", cov("2026-01-01", "2026-01-01"), "YouTube 和 Twitch 1/1 起"],
      ["Twitch with no data and no account to mention", cov("2026-01-01", null), "YouTube 1/1 起"],
      ["Twitch known and not covered", cov("2026-01-01", null, true), "僅 YouTube · Twitch 未收錄"],
      ["YouTube from 3/2", cov("2026-03-02", "2026-10-01"), "YouTube 3/2 起 · Twitch 10/1 起"],
      ["YouTube from 5/27 and Twitch known and not covered", cov("2026-05-27", null, true), "僅 YouTube 5/27 起 · Twitch 未收錄"],
    ])("reads %s", (_name, coverage, expected) => {
      expect(coverageText(coverage, early)).toBe(expected);
    });

    it("reads a start before the year as its first day", () => {
      expect(coverageText(cov("2025-06-01", "2025-12-01"), early)).toBe("YouTube 和 Twitch 1/1 起");
    });

    it("still reads 「全年」 in the whole year, and 「全月」 in the month that ends on the same day", () => {
      const whole = yearDocument();
      expect(coverageText(whole.coverage, whole.period)).toBe("YouTube 全年 · Twitch 10/1 起");
      expect(coverageText(cov("2026-11-01", "2026-11-01"), nov)).toBe("YouTube 和 Twitch 全月");
    });
  });
});

// A year is partial when its numbers stop before its last day. Only the end tells: the Worker counts an open year to the day it is published for,
// and the same year, frozen, is published whole.
describe("isPartialYear", () => {
  const period = (id: string, kind: Period["kind"], from: string, to: string): Period => ({ id, kind, from, to });

  it("is a year that ends before 12/31", () => {
    expect(isPartialYear(period("2026", "year", "2026-01-01", "2026-11-30"))).toBe(true);
    expect(isPartialYear(period("2026", "year", "2026-01-01", "2026-06-30"))).toBe(true);
    expect(isPartialYear(period("2026", "year", "2026-01-01", "2026-12-30"))).toBe(true);
  });

  it("is not a year that ends on 12/31", () => {
    expect(isPartialYear(period("2026", "year", "2026-01-01", "2026-12-31"))).toBe(false);
  });

  it("is never a month, whatever day the month ends on", () => {
    expect(isPartialYear(period("2026-11", "month", "2026-11-01", "2026-11-30"))).toBe(false);
    expect(isPartialYear(period("2026-12", "month", "2026-12-01", "2026-12-31"))).toBe(false);
    expect(isPartialYear(period("2026-02", "month", "2026-02-01", "2026-02-28"))).toBe(false);
  });

  it("tells the period of each fixture", () => {
    expect(isPartialYear(partialYearDocument().period)).toBe(true);
    expect(isPartialYear(yearDocument().period)).toBe(false);
  });
});

describe("displayUrl", () => {
  it("puts the site in front of a path, without a scheme", () => {
    expect(displayUrl("/recap/2026/mina")).toBe("timeline.oshi.tw/recap/2026/mina");
    expect(displayUrl("/recap")).toBe("timeline.oshi.tw/recap");
  });

  it("adds the slash a path forgot", () => {
    expect(displayUrl("recap/2026/mina")).toBe("timeline.oshi.tw/recap/2026/mina");
  });

  // format.ts keeps its own copy of the host so that it does not pull in site.ts and the channel registry behind it.
  it("shows the host the site is served from", () => {
    expect(displayUrl("/recap")).toBe(`${new URL(SITE_URL).host}/recap`);
  });
});
