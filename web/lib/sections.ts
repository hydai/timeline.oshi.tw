// The three lists that the timeline's rail is laid out from (site redesign §8): what is live, what is ahead, and what has no believable date yet.
// They are worked out from the items and the moment alone, so a page that is left open re-groups itself whenever the moment moves on.
import { isScheduledStart } from "./channel-status";
import { timelineChannelId } from "./filter";
import { railDay, railTime } from "./rail";
import { shiftDayKey, taipeiDayKey } from "./time";
import type { TimelineItem } from "./types";

export interface ForwardSections {
  /** Streams on air, the latest `actualStart` first and a stream with no start last. */
  live: TimelineItem[];
  /** Scheduled streams and milestones dated today or later, by day (`railDay`): a day's milestones first, then its streams by time. */
  ahead: TimelineItem[];
  /** Upcoming streams that are not scheduled: those with a `scheduledStart`, by it, then those without. */
  undated: TimelineItem[];
  /** The upcoming streams in `ahead`: a milestone is not a stream. */
  scheduledCount: number;
}

type LiveItem = Extract<TimelineItem, { kind: "live" }>;
type UpcomingItem = Extract<TimelineItem, { kind: "upcoming" }>;

/** An item of `ahead` with what it is sorted by, worked out once. */
interface Placed {
  item: TimelineItem;
  day: string;
  /** A milestone is an all-day event. */
  allDay: boolean;
  at: number;
}

/** A time as epoch ms, or 0 when there is none or it is not a date. */
function ms(iso: string | undefined): number {
  const t = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(t) ? 0 : t;
}

function place(item: TimelineItem, todayKey: string): Placed {
  return { item, day: railDay(item, todayKey), allDay: item.kind === "milestone", at: railTime(item) };
}

/** The earlier day first; within a day the milestones, then the streams by time. The sort is stable, so what ties keeps the order it came in. */
function byDay(left: Placed, right: Placed): number {
  if (left.day !== right.day) return left.day < right.day ? -1 : 1;
  if (left.allDay !== right.allDay) return left.allDay ? -1 : 1;
  return left.at - right.at;
}

/**
 * Splits the timeline into what is on air, what is ahead and what has no believable date. A stream is scheduled when its start is believable
 * (`isScheduledStart`), and is otherwise undated whatever its start says. Finished streams and milestones before today are in none of the lists.
 * Days are Taipei's, and the items it is given are not changed.
 */
export function forwardSections(items: TimelineItem[], nowMs: number): ForwardSections {
  const todayKey = taipeiDayKey(new Date(nowMs).toISOString());
  const live: LiveItem[] = [];
  const ahead: Placed[] = [];
  const withStart: UpcomingItem[] = [];
  const withoutStart: UpcomingItem[] = [];

  for (const item of items) {
    if (item.kind === "live") {
      live.push(item);
    } else if (item.kind === "upcoming") {
      if (isScheduledStart(item.stream.scheduledStart, nowMs)) ahead.push(place(item, todayKey));
      else if (ms(item.stream.scheduledStart) > 0) withStart.push(item);
      else withoutStart.push(item);
    } else if (item.kind === "milestone") {
      const placed = place(item, todayKey);
      if (placed.day >= todayKey) ahead.push(placed);
    }
  }

  ahead.sort(byDay);
  return {
    live: live.sort((left, right) => ms(right.stream.actualStart) - ms(left.stream.actualStart)),
    ahead: ahead.map(({ item }) => item),
    undated: [
      ...withStart.sort((left, right) => ms(left.stream.scheduledStart) - ms(right.stream.scheduledStart)),
      ...withoutStart,
    ],
    scheduledCount: ahead.filter(({ item }) => item.kind === "upcoming").length,
  };
}

/**
 * What the home page lists of `ahead`: the items of today and tomorrow, or when both days are empty the items of the nearest day that has any.
 * `moreCount` is the upcoming streams that this leaves out, for 「看之後的 N 場」. A milestone is not one of them. A stream that is late from
 * yesterday is today's (`railDay`), and today is Taipei's.
 */
export function homeWindow(ahead: TimelineItem[], nowMs: number): { shown: TimelineItem[]; moreCount: number } {
  const todayKey = taipeiDayKey(new Date(nowMs).toISOString());
  const placed = ahead.map((item) => ({ item, day: railDay(item, todayKey) }));
  let days = [todayKey, shiftDayKey(todayKey, 1)];
  if (!placed.some(({ day }) => days.includes(day))) {
    const nearest = placed.map(({ day }) => day).sort()[0];
    if (nearest !== undefined) days = [nearest];
  }
  return {
    shown: placed.filter(({ day }) => days.includes(day)).map(({ item }) => item),
    moreCount: placed.filter(({ item, day }) => item.kind === "upcoming" && !days.includes(day)).length,
  };
}

/** A VTuber who is on air, as the faces of the picker's button draw them: who, by the name that the page shows, and their avatar. */
export interface LiveFace {
  channelId: string;
  name: string;
  avatar: string | null;
}

/**
 * The faces of the VTubers who are on air, for the button of the VTuber picker (site redesign §7.3): one for each channel, in the order of `live`, which
 * is `forwardSections`' latest start first, and at most `count`. A channel that is on air twice is one face, at its latest stream. The name is the
 * channel's `name`, which is the recap name once the page has set it (`showNames`).
 */
export function liveFaces(live: TimelineItem[], count: number): LiveFace[] {
  const faces: LiveFace[] = [];
  for (const item of live) {
    if (faces.length >= count) break;
    const channelId = timelineChannelId(item);
    if (faces.some((face) => face.channelId === channelId)) continue;
    faces.push({ channelId, name: item.channel.name, avatar: item.channel.avatar });
  }
  return faces;
}
