export type Platform = "youtube" | "twitch";
export type PeriodKind = "year" | "month";
export type PeriodState = "open" | "frozen";
export interface Period { id: string; kind: PeriodKind; from: string; to: string } // Taipei dates, inclusive
export interface PeriodTarget { period: Period; state: PeriodState }

/** One timeline_streams row that passed the inclusion filter. */
export interface RecapRecord {
  id: string;              // timeline video id; Twitch ids look like "twitch:316804189553"
  platform: Platform;
  title: string;
  thumbnail: string | null;
  startMs: number;         // UTC epoch milliseconds
  endMs: number;
  category: string | null; // Twitch: category at the first observation; YouTube: null
}

export interface ChannelRecapInput {
  channelId: string;
  title: string;           // channel title: series exclusion and last-resort name
  displayName: string;     // already resolved: override → twvtuber name → title
  avatar: string | null;
  group: string | null;
  twitch: { login: string | null; coveredFrom: string | null; accountKnown: boolean };
  records: RecapRecord[];  // the whole history, not yet classified
  categoryChanges: ReadonlyMap<string, { atMs: number; category: string }[]>; // key: record id
  milestones: { type: "debut" | "anniversary" | "graduate"; date: string }[];
}

export type CardId = "cover" | "totals" | "rhythm" | "calendar" | "records" | "bookends" | "series"
  | "songs" | "platforms" | "milestones" | "growth" | "archetype" | "badges" | "summary";
export type TimeAxis = "morning" | "night" | "afternoon" | "prime" | "allday";
export type Cadence = "high" | "steady" | "casual";
export type BadgeId = "hours" | "activeDays" | "streak" | "marathon" | "karaoke" | "dualPlatform"
  | "anniversary" | "newYear" | "debut" | "lifetimeSessions" | "lifetimeHours";

export interface StreamRef {
  id: string; platform: Platform; title: string;
  start: string; end: string;   // ISO UTC
  minutes: number;
  url: string | null;            // YouTube watch URL; null for Twitch
  thumbnail: string | null;
}
export interface PlatformCount { sessions: number; minutes: number }
export interface ByPlatform { youtube: PlatformCount; twitch: PlatformCount; bothMinutes: number }
export interface Coverage { youtube: { from: string }; twitch: { from: string } | null; twitchAccountNotCovered: boolean }
export interface Totals { sessions: number; minutes: number; activeDays: number; premieres: number; karaokeSessions: number; byPlatform: ByPlatform }
export interface Rhythm { byHour: number[]; byWeekday: number[]; typicalStart: { time: string; sessions: number; share: number } }
export interface Calendar { dayMinutes: number[]; byMonth: [number, number][] | null; streak: { days: number; from: string; to: string } }
export interface Records { longest: StreamRef; busiestDay: { date: string; minutes: number; sessions: number }; latestSignOff: StreamRef | null }
export interface Content { series: { tag: string; sessions: number }[]; twitchCategories: { name: string; sessions: number; minutes: number }[]; twitchOtherMinutes: number }
export interface Platforms extends ByPlatform { window: { from: string; to: string } }
export interface MilestoneEntry { type: "debut" | "anniversary"; date: string; years: number; stream: StreamRef | null }
export interface Crossed { kind: "sessions" | "hours"; value: number; date: string; stream: StreamRef }
export interface Lifetime { since: string; sessions: number; minutes: number; crossed: Crossed[] }
export interface ArchetypeRules { time: { morning: number; night: number; afternoon: number; prime: number }; cadence: { steady: number; high: number } }
export interface Archetype {
  time: TimeAxis; cadence: Cadence; flavor: "karaoke" | null; overridden: boolean;
  window: { from: string; to: string };
  evidence: { shares: { morning: number; afternoon: number; prime: number; night: number }; sessions: number; sessionsPerWeek: number };
  rules: ArchetypeRules;
}
export interface Badge { id: BadgeId; tier: number; value: number | null; from: string | null; to: string | null }
export type Highlight =
  | { type: "anniversary" | "debut"; date: string; years: number; stream: StreamRef | null }
  | ({ type: "crossed" } & Crossed);

export interface RecapDocument {
  version: "1.0.0";
  generated_at: string;
  period: Period & { tz: "Asia/Taipei"; state: PeriodState };
  channel: { id: string; name: string; avatar: string | null; group: string | null; displayName: string; twitchUrl: string | null };
  cards: CardId[];
  coverage: Coverage;
  totals: Totals;
  rhythm: Rhythm | null;
  calendar: Calendar | null;
  records: Records | null;
  first: StreamRef | null;
  last: StreamRef | null;
  content: Content | null;
  songs: null;   // phase 2
  platforms: Platforms | null;
  milestones: MilestoneEntry[] | null;
  lifetime: Lifetime | null;
  growth: null;  // phase 2
  archetype: Archetype | null;
  badges: Badge[] | null;
  summary: { longest: StreamRef | null; highlight: Highlight | null };
}

/** Every block, before card conditions and hidden cards. Built per period by document.ts. */
export interface RecapMetrics {
  target: PeriodTarget;
  coverage: Coverage; totals: Totals; rhythm: Rhythm; calendar: Calendar; records: Records;
  first: StreamRef; last: StreamRef; content: Content; platforms: Platforms;
  milestones: MilestoneEntry[]; lifetime: Lifetime;
  archetype: Archetype | null; // null for months, ineligible windows and "off" overrides
  badges: Badge[];             // [] for months
  anomalies: string[];         // record ids
}

export interface RecapRulesSnapshot {
  archetype: ArchetypeRules & { minDays: number; minSessions: number; karaokeShare: number };
  badges: { hours: number[]; activeDays: number[]; streak: number[]; marathonHours: number; karaoke: number[]; dualPlatformSessions: number };
  lifetime: { sessions: number[]; hours: number[] };
}

export interface RecapIndex {
  version: "1.0.0";
  generated_at: string;
  periods: (Period & { publishedAt: string; rules: RecapRulesSnapshot; channels: { id: string; displayName: string }[] })[];
}
