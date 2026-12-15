import type { TimelineItem } from "@/lib/types";
import { daysUntil } from "@/lib/milestones";
import { formatCalendarDay } from "@/lib/time";
import MilestoneCard from "./MilestoneCard";

export type MilestoneItem = Extract<TimelineItem, { kind: "milestone" }>;

/** Today's date is picked out as the page picks out what is filled: in the page's solid colours, which the VTuber's page has in theirs. */
const TODAY = "bg-[var(--tl-solid-bg)] text-[var(--tl-solid-fg)]";

/**
 * Milestones as an agenda rather than a rail: one card each, dated in its own column, so a month of anniversaries reads at a glance instead of one per
 * screen. Each card says who and what, and ahead of time how long to wait (MilestoneCard); the date column picks out today's.
 */
export default function MilestoneList({ items, nowMs, debutYears, upcoming }: {
  items: MilestoneItem[];
  nowMs: number;
  debutYears: Map<string, number>;
  upcoming: boolean;
}) {
  return (
    <ol className="flex flex-col gap-3">
      {items.map(({ milestone, channel }) => {
        const { monthDay, weekday } = formatCalendarDay(milestone.date);
        const today = upcoming && daysUntil(milestone.date, nowMs) === 0;
        return (
          <li
            key={`${milestone.channelId}:${milestone.type}:${milestone.date}`}
            className="flex items-center gap-3 sm:gap-4"
          >
            <span
              className={[
                "flex w-12 flex-none flex-col items-center rounded-xl py-1.5 sm:w-14",
                today ? TODAY : "text-[var(--tl-fg)]",
              ].join(" ")}
            >
              <span className="tl-num text-[15px] leading-5">{monthDay}</span>
              <span className={`text-[11px] ${today ? "" : "text-[var(--tl-muted)]"}`}>{weekday}</span>
            </span>
            <div className="min-w-0 flex-1">
              <MilestoneCard milestone={milestone} channel={channel} debutYear={debutYears.get(milestone.channelId)} nowMs={nowMs} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}
