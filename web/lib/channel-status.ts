import { formatClock, formatDayHeading, taipeiDayKey } from "./time";
import type { TimelineItem } from "./types";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/**
 * Channels park their weekly-schedule posts as streams scheduled far out, and a stream
 * that never started lingers as "upcoming". Neither is a next stream. Real streams in the
 * data sit within three weeks and the nearest placeholder 206 days out, so a quarter
 * keeps events announced well ahead while leaving the placeholders out.
 */
const LOOKAHEAD = 90 * DAY;
const OVERDUE = HOUR;

export interface ChannelStatus {
  live: boolean;
  /** The earliest believable scheduled start, or null. */
  nextStart: string | null;
}

/**
 * Whether `start` is a believable scheduled start (site redesign §8.3): at most a quarter ahead, or at most an hour behind. A start further ahead
 * is a weekly-schedule post and one further behind is a stream that never began, so neither says when its channel is next on air. Not a date at
 * all, or no start, is not believable either.
 */
export function isScheduledStart(start: string | undefined, nowMs: number): boolean {
  const at = start ? Date.parse(start) : Number.NaN;
  return !Number.isNaN(at) && at >= nowMs - OVERDUE && at <= nowMs + LOOKAHEAD;
}

/** What each channel is doing now, for the VTuber picker. Channels doing nothing are absent. */
export function buildChannelStatuses(items: TimelineItem[], nowMs: number): Map<string, ChannelStatus> {
  const statuses = new Map<string, ChannelStatus>();
  for (const item of items) {
    if (item.kind !== "live" && item.kind !== "upcoming") continue;
    const channelId = item.stream.channelId;
    const status = statuses.get(channelId) ?? { live: false, nextStart: null };
    if (item.kind === "live") {
      status.live = true;
    } else {
      const start = item.stream.scheduledStart;
      if (!start || !isScheduledStart(start, nowMs)) continue;
      if (!status.nextStart || Date.parse(start) < Date.parse(status.nextStart)) status.nextStart = start;
    }
    statuses.set(channelId, status);
  }
  return statuses;
}

/**
 * When a stream starts, in words: 「明天 22:00 開台」, the day as `formatDayHeading` writes it and then the Taipei clock. With `day: false` it is the clock
 * alone, 「20:04 開台」, as the line of a stream that is on air tells it. This is the one place that writes 「開台」 after a time. A start that is missing, or
 * is no time, has no words: null.
 */
export function startWords(startIso: string | undefined, nowMs: number, { day = true }: { day?: boolean } = {}): string | null {
  if (!startIso || Number.isNaN(Date.parse(startIso))) return null;
  const clock = `${formatClock(startIso)} 開台`;
  return day ? `${formatDayHeading(taipeiDayKey(startIso), nowMs).title} ${clock}` : clock;
}

export function describeChannelStatus(
  status: ChannelStatus | undefined,
  nowMs: number,
): { tone: "live" | "upcoming"; text: string } | null {
  if (!status) return null;
  if (status.live) return { tone: "live", text: "直播中" };
  if (!status.nextStart) return null;
  if (Date.parse(status.nextStart) <= nowMs) return { tone: "upcoming", text: "即將開始" };
  const text = startWords(status.nextStart, nowMs);
  return text === null ? null : { tone: "upcoming", text };
}
