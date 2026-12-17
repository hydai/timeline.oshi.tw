// The two numbers on a VTuber's page that the page works out from what it holds (site redesign §9.2): the days of this month that they streamed on, and how long
// they have been at it. Days and months are Taipei's, as everywhere on the timeline.
import { timelineChannelId } from "./filter";
import { taipeiDayKey } from "./time";
import type { Milestone, TimelineItem } from "./types";

/**
 * The days of `month` (Taipei, "YYYY-MM") on which a live or a past stream of the channel started: by its `actualStart`, and by its `scheduledStart` where it has
 * none. A stream that is still to come has not started, and a milestone is no stream, so neither counts, and a stream with no start at all is on no day. Two
 * streams that started on one day are one day.
 */
export function activeDaysInMonth(items: TimelineItem[], channelId: string, month: string): number {
  const days = new Set<string>();
  for (const item of items) {
    if (item.kind !== "live" && item.kind !== "recent") continue;
    if (timelineChannelId(item) !== channelId) continue;
    const start = item.stream.actualStart ?? item.stream.scheduledStart;
    if (!start) continue;
    const day = taipeiDayKey(start);
    if (day.slice(0, 7) === month) days.add(day);
  }
  return days.size;
}

/** How long a VTuber has been at it: whole years from 12 months on, and whole months before that. */
export interface CareerLength { value: number; unit: "年" | "個月" }

/**
 * The time from the VTuber's debut to today, in whole months from their debut month to this one, which it gives as whole years once it is 12 months or more. A
 * debut or an anniversary of theirs that is still to come this month has not happened yet, and the card of an anniversary says 「還有 N 天」 while it is ahead, so
 * the length does not count that month yet: it is one less until the day. A debut that is still ahead gives a length below nothing, which is no length, and so is a
 * debut month that is not known.
 *
 * `today` is the day, as YYYY-MM-DD, and `milestones` are the VTuber's own.
 */
export function careerLength(debutMonth: string | undefined, today: string, milestones: readonly Milestone[]): CareerLength | null {
  if (debutMonth === undefined) return null;
  let months = (Number(today.slice(0, 4)) - Number(debutMonth.slice(0, 4))) * 12 + (Number(today.slice(5, 7)) - Number(debutMonth.slice(5, 7)));
  const thisMonth = today.slice(0, 7);
  if (milestones.some((milestone) => (milestone.type === "debut" || milestone.type === "anniversary")
    && milestone.date > today && milestone.date.slice(0, 7) === thisMonth)) months -= 1;
  // Written so that a month that is not a number, which makes no length, is none.
  if (!(months >= 0)) return null;
  return months >= 12 ? { value: Math.floor(months / 12), unit: "年" } : { value: months, unit: "個月" };
}
