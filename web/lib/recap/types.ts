// The public JSON contract of the recap documents and of index.json, copied from worker/src/recap/types.ts
// as shipped. Where it differs from the data spec's Appendix A, that file wins. Copy changes over by hand:
// web/ never imports Worker code. Left out are the Worker's own types (PeriodTarget, RecapRecord,
// ChannelRecapInput and RecapMetrics), which no page reads.

export type Platform = "youtube" | "twitch";
export type PeriodKind = "year" | "month";
export type PeriodState = "open" | "frozen";
export interface Period { id: string; kind: PeriodKind; from: string; to: string } // Taipei dates, inclusive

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

/** One published period in the index: its kind and dates, when it went public, the rules it was computed under, and the channels that have a recap in it. */
export type RecapPeriod = RecapIndex["periods"][number];
