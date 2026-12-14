// Fictional recap data for the tests: 汐月ミナ, who does not exist. The values follow the UI spec's own
// examples, so a test reads like the spec. No real channel's numbers belong in this repo (data §6.10).
// Every factory builds its value from scratch, so a test may change what it gets.
import { findPeriod } from "@/lib/recap/data";
import type {
  Badge, RecapDocument, RecapIndex, RecapPeriod, RecapRulesSnapshot, StreamRef,
} from "@/lib/recap/types";
import type { RecapContext } from "@/lib/recap/views/context";

export const MINA_ID = "UCminaFictional000000000";
export const MINA_SLUG = "mina";

/**
 * A fictional name of the shape of the longest that is published: two Han characters and three kana, 「 / 」, and two Latin words of 7 and 6 letters,
 * 22 characters and 14.35 full-width characters wide (nameUnits), each word as wide in Huninn as that name's (widthEm).
 */
export const NAME_22 = "愛海ヒソラ / Manaumi Hisora";
/** Beyond the longest name that is published (NAME_22 is of its shape): two Han characters, two kana and 36 other characters, 23.8 full-width characters wide, which a card cuts to two lines. */
export const NAME_BEYOND = "汐月ミナ / Shiozuki Mina 2nd Season Official";

/** Written out, not imported: web tests never import Worker code. These are the values `rulesSnapshot()` in worker/src/recap/config.ts returns. */
function rules(): RecapRulesSnapshot {
  return {
    archetype: {
      time: { morning: 0.15, night: 0.35, afternoon: 0.35, prime: 0.5 }, cadence: { steady: 3, high: 5 },
      minDays: 56, minSessions: 20, karaokeShare: 0.4,
    },
    badges: { hours: [500, 1000], activeDays: [150, 200], streak: [7, 14, 21], marathonHours: 12, karaoke: [50, 100], dualPlatformSessions: 20 },
    lifetime: { sessions: [100, 200, 300, 500, 1000], hours: [500, 1000, 2000, 3000, 5000] },
  };
}
export const RULES: RecapRulesSnapshot = rules();

const minutesBetween = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 60_000;

/** A YouTube stream has a watch URL and a thumbnail, both built from its id the way YouTube does. */
export function youtube(id: string, title: string, start: string, end: string): StreamRef {
  return {
    id, platform: "youtube", title, start, end, minutes: minutesBetween(start, end),
    url: `https://www.youtube.com/watch?v=${id}`, thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
  };
}

/** A Twitch stream has neither: the Worker knows no URL or thumbnail for one. */
export function twitch(id: string, title: string, start: string, end: string): StreamRef {
  return { id, platform: "twitch", title, start, end, minutes: minutesBetween(start, end), url: null, thumbnail: null };
}

/** `length` zeros with `values` written in at their keys, the first slot being key `first`. */
function sparse(length: number, values: Record<number, number>, first = 0): number[] {
  const result = new Array<number>(length).fill(0);
  for (const [key, value] of Object.entries(values)) result[Number(key) - first] = value;
  return result;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

const channel = (): RecapDocument["channel"] => ({
  id: MINA_ID, name: "汐月ミナ Channel", avatar: "https://yt3.ggpht.com/mina-fictional=s800", group: "星見企劃",
  displayName: "汐月ミナ", twitchUrl: "https://www.twitch.tv/mina_fictional",
});

// The 500th session of the channel's history, which both documents mention.
const crossedStream = () => youtube("minaCross01", "【雜談】週二晚間閒聊", "2026-11-24T12:30:00Z", "2026-11-24T14:30:00Z");

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SESSIONS_BY_MONTH = [12, 13, 15, 14, 16, 15, 14, 17, 16, 22, 14, 14];
/**
 * 2026's minutes by month and day of the month; a day that is not listed has no stream. A session's minutes go
 * to the day it started on. The totals are 168 days and 30720 minutes. 3/2 to 3/15 is the one run of 14 days,
 * 8/15 the busiest day, and October the busiest month.
 */
const YEAR_DAYS: Record<number, number>[] = [
  { 1: 132, 3: 174, 6: 90, 9: 114, 12: 252, 15: 84, 18: 90, 21: 96, 24: 150, 27: 126, 30: 246 }, // Jan
  { 2: 294, 4: 114, 6: 252, 9: 198, 11: 198, 13: 174, 16: 192, 18: 126, 20: 60, 23: 252, 25: 186, 27: 204 }, // Feb
  { 2: 246, 3: 114, 4: 132, 5: 252, 6: 234, 7: 216, 8: 300, 9: 252, 10: 84, 11: 288, 12: 300, 13: 258, 14: 288, 15: 294 }, // Mar
  { 2: 90, 4: 60, 6: 204, 9: 294, 11: 228, 13: 102, 16: 234, 18: 150, 20: 276, 22: 276, 25: 84, 27: 186, 29: 192 }, // Apr
  { 2: 222, 4: 156, 6: 60, 8: 174, 10: 282, 12: 282, 14: 120, 16: 192, 18: 228, 20: 264, 22: 72, 24: 60, 26: 180, 28: 156, 30: 132 }, // May
  { 2: 186, 4: 258, 6: 258, 8: 282, 10: 288, 12: 246, 14: 288, 17: 84, 19: 138, 21: 210, 23: 180, 25: 72, 27: 300, 29: 96 }, // Jun
  { 2: 282, 4: 234, 6: 66, 9: 60, 11: 66, 14: 174, 16: 120, 18: 258, 21: 162, 23: 300, 26: 78, 28: 60, 30: 60 }, // Jul
  { 2: 198, 4: 72, 6: 120, 8: 78, 11: 228, 13: 198, 15: 792, 16: 78, 18: 300, 20: 180, 21: 300, 24: 102, 26: 186, 28: 108, 30: 186 }, // Aug
  { 2: 192, 4: 174, 6: 78, 8: 246, 10: 204, 12: 252, 14: 288, 16: 162, 18: 192, 20: 198, 22: 132, 24: 186, 26: 84, 28: 168, 30: 180 }, // Sep
  { 1: 162, 3: 60, 4: 210, 6: 186, 8: 126, 9: 156, 11: 90, 12: 246, 14: 180, 16: 258, 17: 576, 18: 162, 20: 282, 21: 72, 23: 144, 24: 60, 26: 162, 28: 84, 29: 234, 31: 102 }, // Oct
  { 2: 180, 4: 210, 7: 156, 9: 114, 11: 180, 14: 306, 16: 126, 19: 72, 21: 210, 23: 150, 24: 120, 27: 78, 29: 132 }, // Nov
  { 2: 282, 4: 210, 7: 192, 9: 174, 12: 156, 14: 72, 17: 168, 19: 294, 22: 276, 24: 60, 27: 186, 29: 108, 31: 270 }, // Dec
];

/** The 2026 recap of 汐月ミナ, with all twelve cards of phase 1. */
export function yearDocument(): RecapDocument {
  const longest = () => youtube("minaLong001", "【耐久】唱到天亮", "2026-08-15T11:00:00Z", "2026-08-15T22:36:00Z");
  const badges: Badge[] = [
    { id: "hours", tier: 1, value: 512, from: null, to: null },
    { id: "activeDays", tier: 1, value: 168, from: null, to: null },
    { id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" },
    { id: "karaoke", tier: 1, value: 62, from: null, to: null },
    { id: "anniversary", tier: 1, value: 3, from: "2026-08-20", to: "2026-08-20" },
    { id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" },
  ];
  return {
    version: "1.0.0",
    generated_at: "2027-01-04T04:00:00Z",
    period: { id: "2026", kind: "year", from: "2026-01-01", to: "2026-12-31", tz: "Asia/Taipei", state: "frozen" },
    channel: channel(),
    cards: ["cover", "totals", "rhythm", "calendar", "records", "bookends", "series", "platforms", "milestones", "archetype", "badges", "summary"],
    coverage: { youtube: { from: "2026-01-01" }, twitch: { from: "2026-10-01" }, twitchAccountNotCovered: false },
    totals: {
      sessions: 182, minutes: 30720, activeDays: 168, premieres: 4, karaokeSessions: 62,
      byPlatform: { youtube: { sessions: 164, minutes: 26940 }, twitch: { sessions: 18, minutes: 3780 }, bothMinutes: 0 },
    },
    rhythm: {
      byHour: sparse(24, { 0: 2400, 1: 600, 13: 1200, 14: 1800, 15: 1800, 16: 1200, 18: 600, 19: 1800, 20: 3000, 21: 5400, 22: 6120, 23: 4800 }),
      byWeekday: [24, 22, 25, 33, 28, 30, 20],
      typicalStart: { time: "21:00", sessions: 52, share: 0.29 },
    },
    calendar: {
      dayMinutes: YEAR_DAYS.flatMap((days, month) => sparse(MONTH_LENGTHS[month]!, days, 1)),
      byMonth: SESSIONS_BY_MONTH.map((sessions, month): [number, number] => [sessions, sum(Object.values(YEAR_DAYS[month]!))]),
      streak: { days: 14, from: "2026-03-02", to: "2026-03-15" },
    },
    records: {
      longest: longest(),
      busiestDay: { date: "2026-08-15", minutes: 792, sessions: 2 },
      latestSignOff: twitch("twitch:1001", "深夜聊天台", "2026-10-17T12:44:00Z", "2026-10-17T22:20:00Z"),
    },
    first: youtube("minaFirst01", "【新年】2026 第一場直播！", "2026-01-01T12:58:00Z", "2026-01-01T15:10:00Z"),
    last: twitch("twitch:1002", "跨年倒數", "2026-12-31T13:00:00Z", "2026-12-31T17:30:00Z"),
    content: {
      series: [{ tag: "深夜雜談", sessions: 41 }, { tag: "早安台", sessions: 18 }, { tag: "耐久", sessions: 12 }],
      twitchCategories: [
        { name: "Just Chatting", sessions: 10, minutes: 2400 },
        { name: "VALORANT", sessions: 5, minutes: 900 },
        { name: "Minecraft", sessions: 2, minutes: 240 },
      ],
      twitchOtherMinutes: 240,
    },
    songs: null,
    platforms: {
      window: { from: "2026-10-01", to: "2026-12-31" },
      youtube: { sessions: 36, minutes: 5280 }, twitch: { sessions: 18, minutes: 3780 }, bothMinutes: 0,
    },
    milestones: [{
      type: "anniversary", date: "2026-08-20", years: 3,
      stream: youtube("minaAnniv01", "【3週年】謝謝一路陪伴", "2026-08-20T12:00:00Z", "2026-08-20T15:00:00Z"),
    }],
    lifetime: {
      since: "2023-08-20", sessions: 562, minutes: 97200,
      crossed: [{ kind: "sessions", value: 500, date: "2026-11-24", stream: crossedStream() }],
    },
    growth: null,
    archetype: {
      time: "prime", cadence: "steady", flavor: null, overridden: false,
      window: { from: "2026-10-01", to: "2026-12-31" },
      evidence: { shares: { morning: 0.03, afternoon: 0.15, prime: 0.57, night: 0.25 }, sessions: 54, sessionsPerWeek: 4.1 },
      rules: { time: rules().archetype.time, cadence: rules().archetype.cadence },
    },
    badges,
    summary: { longest: longest(), highlight: null },
  };
}

/**
 * The 2026 recap of 汐月ミナ at the edges of what the year's cards draw: she hid the records card, and the longest stream and the marathon badge went
 * with it; YouTube is covered from 2/1, so January has no minute and the first stream is in February; 600 minutes were live on both platforms; the
 * typical start is too thin to be named; one show's name takes 24 characters and one Twitch category's 35; five categories are more than the pills
 * hold; the anniversary has no stream; three thresholds were crossed; the archetype is 全天候 × 高頻 with the karaoke flavour; and eight badges were
 * earned. What the Worker derives from the numbers is what it would write (the labels, the active days, the typical start's share and the weekly
 * average), but the blocks do not add up with each other in other ways (the totals count 400 sessions, the months of the calendar 170): a view
 * reads its own.
 */
export function yearEdgeDocument(): RecapDocument {
  const doc = yearDocument();
  doc.cards = doc.cards.filter((id) => id !== "records");
  doc.records = null;
  doc.summary.longest = null; // the longest stream is the records card's
  doc.coverage.youtube.from = "2026-02-01";
  doc.first = youtube("minaFirst02", "【雜談】二月的第一場直播", "2026-02-02T12:00:00Z", "2026-02-02T16:54:00Z"); // 2/2 is the first covered day with a stream
  doc.calendar!.dayMinutes.fill(0, 0, 31); // January
  doc.calendar!.byMonth![0] = [0, 0];
  doc.totals.sessions = 400;
  doc.totals.minutes = 97200;
  doc.totals.activeDays = doc.calendar!.dayMinutes.filter((minutes) => minutes > 0).length; // the days with a minute: 157 once January is empty
  // 360 + 40 sessions, and 94020 + 3780 − 600 minutes. Twitch's numbers are the platforms card's, since its data starts where the window does.
  doc.totals.byPlatform = { youtube: { sessions: 360, minutes: 94020 }, twitch: { sessions: 40, minutes: 3780 }, bothMinutes: 600 };
  doc.platforms!.twitch.sessions = 40;
  doc.platforms!.bothMinutes = 600;
  doc.rhythm!.typicalStart = { time: "21:00", sessions: 48, share: 0.12 }; // 48 of the 400 sessions
  doc.content = {
    series: [{ tag: "深夜雜談與歌回的長篇特別企劃第二季完全收錄版！！", sessions: 30 }, { tag: "早安", sessions: 2 }],
    twitchCategories: [
      { name: "Just Chatting", sessions: 10, minutes: 2400 },
      { name: "VALORANT", sessions: 5, minutes: 900 },
      { name: "Grand Theft Auto V: Roleplay Server", sessions: 2, minutes: 240 },
      { name: "Art", sessions: 1, minutes: 180 },
      { name: "Music", sessions: 1, minutes: 60 },
    ],
    twitchOtherMinutes: 120,
  };
  doc.milestones = [{ type: "anniversary", date: "2026-08-20", years: 3, stream: null }];
  doc.lifetime!.crossed = [
    { kind: "sessions", value: 300, date: "2026-04-02", stream: youtube("minaCross02", "【雜談】週四晚間閒聊", "2026-04-02T12:30:00Z", "2026-04-02T14:30:00Z") },
    { kind: "hours", value: 1000, date: "2026-06-01", stream: youtube("minaCross03", "【歌回】六月第一天的歌回", "2026-06-01T11:00:00Z", "2026-06-01T14:00:00Z") },
    { kind: "sessions", value: 500, date: "2026-11-24", stream: crossedStream() },
  ];
  // 全天候: no band reaches its threshold (morning 0.15, night 0.35, afternoon 0.35, prime 0.5). 高頻: 263 sessions in the 292 days of the window are
  // 6.3 a week. The karaoke flavour is the operator's override, since 62 of the 400 sessions are less than the 0.4 that would give it.
  doc.archetype = {
    ...doc.archetype!,
    time: "allday", cadence: "high", flavor: "karaoke", window: { from: "2026-03-15", to: "2026-12-31" },
    evidence: { shares: { morning: 0.12, afternoon: 0.3, prime: 0.33, night: 0.25 }, sessions: 263, sessionsPerWeek: 6.3 },
  };
  // In the Worker's order. The marathon is not here, since it goes with the records card.
  doc.badges = [
    { id: "hours", tier: 2, value: 1620, from: null, to: null },
    { id: "activeDays", tier: 1, value: doc.totals.activeDays, from: null, to: null },
    { id: "streak", tier: 2, value: 14, from: "2026-03-02", to: "2026-03-15" },
    { id: "karaoke", tier: 1, value: 62, from: null, to: null },
    { id: "dualPlatform", tier: 1, value: 40, from: null, to: null },
    { id: "newYear", tier: 1, value: null, from: null, to: null },
    { id: "lifetimeSessions", tier: 4, value: 500, from: "2026-11-24", to: "2026-11-24" },
    { id: "lifetimeHours", tier: 2, value: 1000, from: "2026-06-01", to: "2026-06-01" },
  ];
  return doc;
}

/**
 * The 2026 recap of 汐月ミナ in the year she debuted, on 8/20: the debut and its stream are her one milestone and her first stream of the year, and
 * the 70 streams since have crossed no threshold. She runs no show, only Twitch categories, and has neither a platforms card nor an archetype. Apart
 * from the first stream, the blocks are a full year's and do not add up with each other: a view reads its own.
 */
export function yearDebutDocument(): RecapDocument {
  const doc = yearDocument();
  const debut = () => youtube("minaDebut01", "【初配信】はじめまして！", "2026-08-20T12:00:00Z", "2026-08-20T13:30:00Z"); // one object for each block
  doc.cards = doc.cards.filter((id) => id !== "platforms" && id !== "archetype");
  doc.platforms = null;
  doc.archetype = null;
  doc.first = debut();
  doc.milestones = [{ type: "debut", date: "2026-08-20", years: 0, stream: debut() }];
  doc.lifetime = { since: "2026-08-20", sessions: 70, minutes: 12000, crossed: [] };
  doc.content = {
    series: [],
    twitchCategories: [
      { name: "Just Chatting", sessions: 5, minutes: 1200 },
      { name: "Minecraft", sessions: 3, minutes: 600 },
      { name: "VALORANT", sessions: 2, minutes: 300 },
    ],
    twitchOtherMinutes: 0,
  };
  // In the Worker's order: the new year's badge comes before the debut's.
  doc.badges = [
    { id: "newYear", tier: 1, value: null, from: null, to: null },
    { id: "debut", tier: 1, value: null, from: "2026-08-20", to: "2026-08-20" },
  ];
  return doc;
}

/**
 * The 2026 recap of 汐月ミナ as it is published early, while the year is open and counted to 11/30: `yearDocument()` without December. It was
 * generated on 12/14 and its period is open and ends on 11/30; its calendar runs 334 days over eleven months; nothing in it is dated after 11/30,
 * so her last stream is on 11/29, and the windows of the platforms and of the archetype end on 11/30. Its numbers are still the whole year's, so the
 * blocks do not add up with each other (the totals count 182 sessions, the eleven months of the calendar 168): a view reads its own.
 */
export function partialYearDocument(): RecapDocument {
  const doc = yearDocument();
  doc.generated_at = "2026-12-14T04:00:00Z";
  doc.period = { ...doc.period, to: "2026-11-30", state: "open" };
  // 1/1 to 11/30 is 334 days, and the months of the calendar are the first eleven.
  doc.calendar!.dayMinutes = doc.calendar!.dayMinutes.slice(0, 334);
  doc.calendar!.byMonth = doc.calendar!.byMonth!.slice(0, 11);
  doc.last = youtube("minaLast011", "【雜談】十一月的最後一場", "2026-11-29T12:00:00Z", "2026-11-29T14:12:00Z");
  doc.platforms!.window.to = "2026-11-30";
  doc.archetype!.window.to = "2026-11-30";
  return doc;
}

/** The 2026-11 recap of 汐月ミナ: the six cards of a month with 5 sessions or more. Every block of a card it does not list is null. */
export function monthDocument(): RecapDocument {
  const longest = () => twitch("twitch:1101", "週日聊天台", "2026-11-22T12:00:00Z", "2026-11-22T20:00:00Z");
  return {
    version: "1.0.0",
    generated_at: "2026-12-04T04:00:00Z",
    period: { id: "2026-11", kind: "month", from: "2026-11-01", to: "2026-11-30", tz: "Asia/Taipei", state: "frozen" },
    channel: channel(),
    cards: ["cover", "totals", "calendar", "records", "bookends", "summary"],
    coverage: { youtube: { from: "2026-11-01" }, twitch: { from: "2026-11-01" }, twitchAccountNotCovered: false },
    totals: {
      sessions: 18, minutes: 3600, activeDays: 17, premieres: 0, karaokeSessions: 3,
      byPlatform: { youtube: { sessions: 10, minutes: 1800 }, twitch: { sessions: 8, minutes: 1800 }, bothMinutes: 0 },
    },
    rhythm: null,
    calendar: {
      // The streak is 11/14 to 11/21, but the busiest day, 11/22, comes right after it, so the days with a stream
      // really run 9 in a row. The Worker would have counted 9. Nothing in the frontend recounts it.
      dayMinutes: sparse(30, {
        1: 120, 4: 180, 7: 150, 10: 210, 14: 240, 15: 150, 16: 270, 17: 180, 18: 240, 19: 150, 20: 210, 21: 240,
        22: 480, 24: 120, 26: 240, 28: 300, 30: 120,
      }, 1),
      byMonth: null,
      streak: { days: 8, from: "2026-11-14", to: "2026-11-21" },
    },
    records: {
      longest: longest(),
      busiestDay: { date: "2026-11-22", minutes: 480, sessions: 1 },
      latestSignOff: longest(),
    },
    first: youtube("minaNov0001", "【早安】十一月第一場", "2026-11-01T01:00:00Z", "2026-11-01T03:00:00Z"),
    last: youtube("minaNov0030", "【晚安】月底雜談", "2026-11-30T12:00:00Z", "2026-11-30T14:00:00Z"),
    content: null,
    songs: null,
    platforms: null,
    milestones: null,
    lifetime: null,
    growth: null,
    archetype: null,
    badges: null,
    summary: { longest: longest(), highlight: { type: "crossed", kind: "sessions", value: 500, date: "2026-11-24", stream: crossedStream() } },
  };
}

/** The published periods, latest first: the year, then its months from December back to October. */
export function recapIndex(): RecapIndex {
  const period = (id: string, kind: RecapPeriod["kind"], from: string, to: string): RecapPeriod => ({
    id, kind, from, to, publishedAt: "2027-01-05T04:00:00Z", rules: rules(), channels: [{ id: MINA_ID, displayName: "汐月ミナ" }],
  });
  return {
    version: "1.0.0",
    generated_at: "2027-01-05T04:00:00Z",
    periods: [
      period("2026", "year", "2026-01-01", "2026-12-31"),
      period("2026-12", "month", "2026-12-01", "2026-12-31"),
      period("2026-11", "month", "2026-11-01", "2026-11-30"),
      period("2026-10", "month", "2026-10-01", "2026-10-31"),
    ],
  };
}

/**
 * The published periods while the 2026 year is counted to 11/30, in the order the Worker lists them (latest end first, and on the same last day a
 * year before the month that ends with it): the year, then November and October. December is not published yet. The early year went out the day it
 * was published, 12/14, so its window is open from then, and the index was written that day; the months keep the dates that `recapIndex()` gives them.
 */
export function partialYearIndex(): RecapIndex {
  const index = recapIndex();
  index.generated_at = "2026-12-14T04:00:00Z";
  index.periods = index.periods
    .filter((period) => period.id !== "2026-12")
    .map((period) => (period.id === "2026" ? { ...period, to: "2026-11-30", publishedAt: "2026-12-14T04:00:00Z" } : period));
  return index;
}

/** What a view is built from: a document, its period as the index lists it, the index, and the slug 「mina」 the page was reached by. */
export function recapContext(doc: RecapDocument = yearDocument(), index: RecapIndex = recapIndex()): RecapContext {
  return { doc, period: findPeriod(index, doc.period.id)!, index, slug: MINA_SLUG };
}
