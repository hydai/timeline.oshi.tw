// The title on a month's collector's card and the one line that says why the month has it (spec §9.1). A month is held against 18 rules
// in order, and the first it meets is its title; a month that meets none has no title. A rule reads only the month's own published data
// against the fixed numbers of `TITLE_RULES`, so no title compares a VTuber with anyone else. The same rules, in the same order, give
// the about page its list (`MONTH_TITLES`), so the page and the card cannot disagree about what earns a title.
//
// The names of the archetype are here as well. A year's title is its archetype (spec §9.2), and the archetype card, whose view
// (labels.ts) imports this module, names it with the same words.
import { TITLE_RULES } from "../config";
import { formatCount, formatHours1, monthDay, shownTenths, signOffLateness, spokenSignOff, tenthsWords, wholeHours } from "../format";
import type { Archetype, Cadence, RecapDocument, StreamRef, TimeAxis } from "../types";
import { periodWords, type RecapContext } from "./context";
import { crossedOn, highlightText } from "./highlight";

/** The names of the time axis. They are what the archetype is called, with no nickname added (UI §6.12). */
export const TIME_AXIS_NAMES: Record<TimeAxis, string> = {
  morning: "晨間", afternoon: "午後", prime: "黃金時段", night: "深夜", allday: "全天候",
};

/** The names of the cadence axis. */
export const CADENCE_NAMES: Record<Cadence, string> = { casual: "隨性", steady: "穩定", high: "高頻" };

/** 「黃金時段 × 穩定」: the two axes, which is all the archetype is called. */
export function archetypeName(archetype: Archetype): string {
  return `${TIME_AXIS_NAMES[archetype.time]} × ${CADENCE_NAMES[archetype.cadence]}`;
}

export interface RecapTitle { name: string; reason: string }

/**
 * What a rule reads: the month's document, the month as a sentence says it (「11 月」), and the latest sign-off with how many hours
 * after noon it came (`signOffLateness`). The sign-off is null when the month has no records block (a month under five sessions has
 * none, and a VTuber may hide the card) and when the block has no latest sign-off (only a stream that began at 12:00 or later, or
 * before 05:00, can be one).
 */
interface Facts {
  doc: RecapDocument;
  month: string;
  signOff: { stream: StreamRef; late: number } | null;
}

interface Rule {
  /** The title's name in the list. The third rule is named by the threshold a month crossed, so the list gives the pattern of its two names. */
  name: string;
  /** What it takes, in the words of the about page, with the numbers of `TITLE_RULES`. */
  when: string;
  /** The title and the reason a month meets the rule with, or null for a month that does not. */
  pick: (facts: Facts) => RecapTitle | null;
}

/** A rule with a name of its own: `reason` is the line under the title for a month that meets it, and null for one that does not. */
function rule(name: string, when: string, reason: (facts: Facts) => string | null): Rule {
  return {
    name, when,
    pick: (facts) => {
      const text = reason(facts);
      return text === null ? null : { name, reason: text };
    },
  };
}

/** A length in minutes as the hours the about page says: 「4」 for 240, where `formatHours1` says 「4.0」. */
const hoursWord = (minutes: number): string => formatHours1(minutes).replace(/\.0$/, "");

/**
 * The hour on the clock, 1 to 12, that a lateness lands on: 12 hours after noon is midnight, which is 12; 14 is 2 at night; 18 is 6
 * in the morning. The part of the day is written beside it in the rules below, as the spec words them: 6 is 「早上 6 點」 there, though
 * the rest of the site says 「清晨 6 點」. A threshold that moved into another part of the day would need its word changed as well.
 */
const clockHour = (lateness: number): number => (12 + lateness) % 12 || 12;

/**
 * 「每場都在半夜 12 點前收台」: what a month whose latest sign-off is no later than midnight is told, which is also what the list says
 * it takes.
 */
const BEFORE_MIDNIGHT = `每場都在半夜 ${clockHour(TITLE_RULES.midnightLateness)} 點前收台`;

/** The highlight in its own sentence, 「11/8 出道」, when the month's highlight is of this type. */
function highlightOf(doc: RecapDocument, type: "debut" | "anniversary"): string | null {
  const { highlight } = doc.summary;
  return highlight?.type === type ? highlightText(highlight) : null;
}

/**
 * Whether the hours the recap prints for `minutes` reach the hours `threshold` is printed as. The hours of a title are judged as
 * printed, to one decimal, and not as raw minutes: a stream of 717 minutes is printed 「12.0 小時」 wherever the recap shows its length,
 * so it meets 「12 小時以上」 on the about page. A reader must never see a number that meets a rule while the title says it does not,
 * and the threshold and the length go through `shownTenths` so that both round the way the page does. (The hours badge holds to the
 * same principle: it counts the whole hours the headline prints.)
 */
const printsAtLeast = (minutes: number, threshold: number): boolean => shownTenths(minutes) >= shownTenths(threshold);

/**
 * 「最長一場播了 12.4 小時」 when the longest stream is printed as at least this many hours (`printsAtLeast`). It is the summary's
 * longest stream, not the records block's: the Worker keeps it for a month under five sessions, which has no records block, and it is
 * null only when the VTuber hid the records card. A month with none skips the rule.
 */
const longestAtLeast = (minutes: number) => ({ doc }: Facts): string | null => {
  const { longest } = doc.summary;
  return longest && printsAtLeast(longest.minutes, minutes) ? `最長一場播了 ${formatHours1(longest.minutes)} 小時` : null;
};

/**
 * 「最晚播到隔天半夜 2:40」 when the latest sign-off came more than this many hours after noon. A month with no sign-off skips the rule.
 */
const signedOffAfter = (lateness: number) => ({ signOff }: Facts): string | null =>
  signOff && signOff.late > lateness ? `最晚播到${spokenSignOff(signOff.stream)}` : null;

/**
 * 0 for Monday to 6 for Sunday: where a `YYYY-MM-DD` date falls in a week that starts on Monday. It is calendar arithmetic on a date,
 * so no time zone is involved.
 */
function mondayIndex(date: string): number {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  return (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7;
}

/** Saturday, counting from Monday as 0. Sunday is the day after. */
const SATURDAY = 5;

/**
 * The share of a calendar's minutes that fall on a Saturday or a Sunday. `dayMinutes` counts each stream on the Taipei date it began, the
 * first entry being the period's first day, so the weekday of an entry follows from its date. Null when the calendar has no minutes.
 */
function weekendShare(dayMinutes: number[], from: string): number | null {
  const firstDay = mondayIndex(from);
  let weekend = 0;
  let all = 0;
  dayMinutes.forEach((minutes, offset) => {
    all += minutes;
    if ((firstDay + offset) % 7 >= SATURDAY) weekend += minutes;
  });
  return all > 0 ? weekend / all : null;
}

/**
 * Whether every week, Monday to Sunday, that lies wholly inside the period has a day with a stream. A calendar that holds no whole
 * week has no week to have streamed in, and is not every week.
 */
function streamedEveryFullWeek(dayMinutes: number[], from: string): boolean {
  const firstMonday = (7 - mondayIndex(from)) % 7;
  let weeks = 0;
  for (let start = firstMonday; start + 7 <= dayMinutes.length; start += 7) {
    if (!dayMinutes.slice(start, start + 7).some((minutes) => minutes > 0)) return false;
    weeks += 1;
  }
  return weeks > 0;
}

/** The 18 rules in the order the spec gives them, which is the order a month is held against them: the first it meets is its title. */
const RULES: readonly Rule[] = [
  rule("初登場", "這個月出道", ({ doc }) => highlightOf(doc, "debut")),
  rule("週年壽星", "這個月是出道週年", ({ doc }) => highlightOf(doc, "anniversary")),
  {
    name: "N 場紀念／N 小時紀念",
    when: "這個月在 timeline 上的累計場數或時數跨過一個門檻，例如第 500 場",
    pick: ({ doc }) => {
      const { highlight } = doc.summary;
      if (highlight?.type !== "crossed") return null;
      const unit = highlight.kind === "sessions" ? "場" : "小時";
      return { name: `${formatCount(highlight.value)} ${unit}紀念`, reason: crossedOn(highlight.kind, highlight.value, highlight.date) };
    },
  },
  rule("天天見", `連續 ${TITLE_RULES.streakDays} 天以上天天開台`, ({ doc }) => {
    const streak = doc.calendar?.streak;
    return streak && streak.days >= TITLE_RULES.streakDays ? `${monthDay(streak.from)} 到 ${monthDay(streak.to)} 天天開台` : null;
  }),
  rule("同步雙開", `YouTube 和 Twitch 同時開的時間加起來 ${hoursWord(TITLE_RULES.bothMinutes)} 小時以上`, ({ doc }) => {
    const { bothMinutes } = doc.totals.byPlatform;
    return bothMinutes >= TITLE_RULES.bothMinutes ? `YouTube 和 Twitch 同時開了 ${wholeHours(bothMinutes)} 小時` : null;
  }),
  rule("耐久鐵人", `最長的一場播了 ${hoursWord(TITLE_RULES.ironmanMinutes)} 小時以上`, longestAtLeast(TITLE_RULES.ironmanMinutes)),
  rule("週末限定", `${tenthsWords(TITLE_RULES.weekendShare)}以上的時間在週六、週日播`, ({ doc }) => {
    const share = doc.calendar ? weekendShare(doc.calendar.dayMinutes, doc.period.from) : null;
    return share !== null && share >= TITLE_RULES.weekendShare ? `${tenthsWords(share)}的時間在週末播` : null;
  }),
  rule("歌回擔當", `${tenthsWords(TITLE_RULES.karaokeShare)}以上的場次是歌回`, ({ doc }) => {
    const { sessions, karaokeSessions } = doc.totals;
    if (sessions <= 0 || karaokeSessions / sessions < TITLE_RULES.karaokeShare) return null;
    return `${formatCount(sessions)} 場裡有 ${formatCount(karaokeSessions)} 場是歌回`;
  }),
  rule("播到天亮", `最晚收台過了早上 ${clockHour(TITLE_RULES.dawnLateness)} 點`, signedOffAfter(TITLE_RULES.dawnLateness)),
  rule("勤勞小蜜蜂", `${TITLE_RULES.activeDays} 天以上有開台`, ({ doc, month }) => {
    const { activeDays } = doc.totals;
    return activeDays >= TITLE_RULES.activeDays ? `${month}有 ${formatCount(activeDays)} 天開台` : null;
  }),
  rule("長台派", `平均一場播 ${hoursWord(TITLE_RULES.longAverageMinutes)} 小時以上`, ({ doc }) => {
    const { sessions, minutes } = doc.totals;
    if (sessions <= 0 || !printsAtLeast(minutes / sessions, TITLE_RULES.longAverageMinutes)) return null;
    return `平均一場播 ${formatHours1(minutes / sessions)} 小時`;
  }),
  rule("耐久選手", `最長的一場播了 ${hoursWord(TITLE_RULES.marathonMinutes)} 小時以上`, longestAtLeast(TITLE_RULES.marathonMinutes)),
  rule("夜行性", `最晚收台過了半夜 ${clockHour(TITLE_RULES.nightOwlLateness)} 點`, signedOffAfter(TITLE_RULES.nightOwlLateness)),
  rule("雙棲", `YouTube 和 Twitch 各播了 ${TITLE_RULES.dualSessions} 場以上`, ({ doc }) => {
    const { youtube, twitch } = doc.totals.byPlatform;
    if (youtube.sessions < TITLE_RULES.dualSessions || twitch.sessions < TITLE_RULES.dualSessions) return null;
    return `YouTube 播了 ${formatCount(youtube.sessions)} 場，Twitch 播了 ${formatCount(twitch.sessions)} 場`;
  }),
  rule("準時下班", BEFORE_MIDNIGHT, ({ signOff }) => (signOff && signOff.late <= TITLE_RULES.midnightLateness ? BEFORE_MIDNIGHT : null)),
  rule("愛唱歌", `開了 ${TITLE_RULES.karaokeSessions} 場以上歌回`, ({ doc, month }) => {
    const { karaokeSessions } = doc.totals;
    return karaokeSessions >= TITLE_RULES.karaokeSessions ? `${month}開了 ${formatCount(karaokeSessions)} 場歌回` : null;
  }),
  rule("週週見", "每個完整的一週（週一到週日）都有開台", ({ doc, month }) =>
    doc.calendar && streamedEveryFullWeek(doc.calendar.dayMinutes, doc.period.from) ? `${month}每週都有開台` : null),
  rule("隨性派", "上面都不符合，而且整個月都有收錄", ({ doc, month }) =>
    doc.coverage.youtube.from <= doc.period.from ? `${month}開了 ${formatCount(doc.totals.sessions)} 場` : null),
];

/**
 * A month's title, which the 收藏卡 shows with its reason, or null when the month has none: it meets none of the 18 rules, the last of
 * which asks for the month to be covered from its first day (spec §9.1), and the card then leaves the title out (spec §7.10). A
 * document that is not a month's has none.
 */
export function monthTitle(doc: RecapDocument): RecapTitle | null {
  const { monthWord } = periodWords(doc.period);
  if (monthWord === null) return null;
  const stream = doc.records?.latestSignOff ?? null;
  const facts: Facts = { doc, month: monthWord, signOff: stream && { stream, late: signOffLateness(stream) } };
  for (const { pick } of RULES) {
    const title = pick(facts);
    if (title) return title;
  }
  return null;
}

/**
 * The title of the card's period: a month's is `monthTitle`. A year's is its archetype (spec §9.2), which comes with the year's recap,
 * so a year has none yet.
 */
export function titleOf(ctx: RecapContext): RecapTitle | null {
  return ctx.doc.period.kind === "month" ? monthTitle(ctx.doc) : null;
}

/** The 18 titles in the order a month is held against them, each with what it takes, for the about page (spec §9.3). */
export const MONTH_TITLES: readonly { name: string; when: string }[] = RULES.map(({ name, when }) => ({ name, when }));
