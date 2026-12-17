import { formatClock, formatDayHeading, taipeiDayKey } from "./time";
import { timelineItemKey } from "./timeline";
import type { TimelineItem } from "./types";

/**
 * How a list of items is laid out (site redesign §7.5 and §8):
 * - `live` is what is on air, in the order it is given and with no days, since all of it is now.
 * - `ahead` is what is still to come, in the order it is given, under a sticker for each of its days, and then the items that have no believable time,
 *   under a sticker of their own.
 * - `history` reads backwards from the newest item, for what is over.
 */
export type RailMode = "live" | "ahead" | "history";

export type RailRow =
  | { type: "day"; key: string; dayKey: string; title: string; date: string; isToday: boolean }
  /** The sticker that stands before the streams with no believable time. */
  | { type: "undated"; key: "undated" }
  /** `clock` is empty for a milestone, which is an all-day event, and for a stream with no time that anyone believes; `undated` says it is one of those. */
  | { type: "item"; key: string; clock: string; item: TimelineItem; undated: boolean }
  /** The last row of every rail that has anything in it. The timeline draws nothing for it: the line of the rail stops at the last bead of a group because the row after that bead is not an item. */
  | { type: "tail"; key: "tail" };

function ms(iso: string | undefined): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** The Taipei day of an instant, as `YYYY-MM-DD`, so that no day depends on the clock or the zone of the viewer. */
function dayOf(epochMs: number): string {
  return taipeiDayKey(new Date(epochMs).toISOString());
}

/**
 * Where an item hangs on the rail. A timeline is read by when things *start*, so a
 * finished stream sits at its start time, not the moment it ended.
 */
export function railTime(item: TimelineItem): number {
  if (item.kind === "milestone") return ms(item.milestone.date);
  const { actualStart, scheduledStart, actualEnd, estimatedEnd } = item.stream;
  return ms(actualStart) || ms(scheduledStart) || ms(actualEnd ?? estimatedEnd);
}

/**
 * The Taipei day an item hangs on: the day of its railTime, except that what is live or upcoming from before today hangs on today. A stream that
 * began at 23:50 is still on air after midnight and one that is an hour late is still due, so neither is yesterday's; a finished stream and a
 * milestone keep their own day. `todayKey` is Taipei's today (`taipeiDayKey`), so the day does not depend on the clock or the zone of the viewer.
 */
export function railDay(item: TimelineItem, todayKey: string): string {
  const day = dayOf(railTime(item));
  return day < todayKey && (item.kind === "live" || item.kind === "upcoming") ? todayKey : day;
}

/**
 * The clock of an item's start. A milestone is a dated all-day event and an unannounced stream has no time at all; inventing a clock for either would be
 * a lie, so each has none.
 */
function clockOf(item: TimelineItem): string {
  const at = railTime(item);
  return item.kind === "milestone" || at === 0 ? "" : formatClock(new Date(at).toISOString());
}

/** `undated` is for a stream that is listed among those with no believable time: whatever start it has is not a clock to put on the rail. */
function itemRow(item: TimelineItem, undated = false): RailRow {
  return {
    type: "item",
    // Scoped by kind too: the same video can surface as both live and recent.
    key: `${item.kind}:${timelineItemKey(item)}`,
    clock: undated ? "" : clockOf(item),
    item,
    undated,
  };
}

function dayRow(dayKey: string, todayKey: string, nowMs: number): RailRow {
  const { title, date } = formatDayHeading(dayKey, nowMs);
  return { type: "day", key: `day:${dayKey}`, dayKey, title, date, isToday: dayKey === todayKey };
}

/** Lays what is over out newest first, with a sticker for each day it comes to. An item with no time at all comes first, as it always has. */
function buildHistory(items: TimelineItem[], todayKey: string, nowMs: number): RailRow[] {
  const sorted = items
    .map((item) => ({ item, at: railTime(item) }))
    .sort((left, right) => (right.at || Number.MAX_SAFE_INTEGER) - (left.at || Number.MAX_SAFE_INTEGER));

  const rows: RailRow[] = [];
  let currentDay: string | null = null;
  for (const { item, at } of sorted) {
    const day = dayOf(at);
    if (day !== currentDay) {
      currentDay = day;
      rows.push(dayRow(day, todayKey, nowMs));
    }
    rows.push(itemRow(item));
  }
  return rows;
}

/**
 * Lays what is ahead out as it is given, with a sticker before each new day (`railDay`: a stream from before today that is still due is today's), and
 * after the last of them the group with no believable time, which has no day.
 */
function buildAhead(items: TimelineItem[], undated: TimelineItem[], todayKey: string, nowMs: number): RailRow[] {
  const rows: RailRow[] = [];
  let currentDay: string | null = null;
  for (const item of items) {
    const day = railDay(item, todayKey);
    if (day !== currentDay) {
      currentDay = day;
      rows.push(dayRow(day, todayKey, nowMs));
    }
    rows.push(itemRow(item));
  }
  if (undated.length > 0) {
    rows.push({ type: "undated", key: "undated" });
    rows.push(...undated.map((item) => itemRow(item, true)));
  }
  return rows;
}

/**
 * Lays a list of the timeline out as rail rows, which end with a tail row that marks the end of the rail and that the timeline draws nothing for. `items` is in the
 * order it is to be read in, except for `history`, which sorts it; `undated` is the group of an `ahead` rail that has no believable time. A rail with nothing to lay
 * out has no rows at all.
 */
export function buildRail(items: TimelineItem[], nowMs: number, mode: RailMode, undated: TimelineItem[] = []): RailRow[] {
  const todayKey = dayOf(nowMs);
  const rows = mode === "live" ? items.map((item) => itemRow(item))
    : mode === "ahead" ? buildAhead(items, undated, todayKey, nowMs)
      : buildHistory(items, todayKey, nowMs);
  return rows.length === 0 ? [] : [...rows, { type: "tail", key: "tail" }];
}
