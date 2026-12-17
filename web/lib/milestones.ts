import { taipeiDayKey } from "./time";
import type { ArchiveIndex, Milestone } from "./types";

const DAY = 86_400_000;

/**
 * Each channel's debut month, as "YYYY-MM". The worker derives every anniversary from the debut date,
 * so a channel's earliest month with a milestone is the month it debuted; the archive
 * index already counts milestones per channel per month, so no month file is needed.
 */
export function debutMonths(index: ArchiveIndex | null): Map<string, string> {
  const months = new Map<string, string>();
  for (const summary of index?.months ?? []) {
    for (const [channelId, counts] of Object.entries(summary.by_channel ?? {})) {
      if (counts.milestones <= 0) continue;
      const known = months.get(channelId);
      // A month is written with two digits, so that the earlier of two is the one that sorts first.
      if (known === undefined || summary.month < known) months.set(channelId, summary.month);
    }
  }
  return months;
}

/** Each channel's debut year: the year of its debut month. */
export function debutYears(index: ArchiveIndex | null): Map<string, number> {
  return new Map([...debutMonths(index)].map(([channelId, month]) => [channelId, Number(month.slice(0, 4))]));
}

/**
 * Which anniversary an anniversary is: the years from the channel's debut year to the year of the milestone, once there is at least one. It is null for a
 * debut or a graduation, for an anniversary of a channel whose debut year is not known, and for one that falls in the debut year or before it.
 */
export function anniversaryYears(milestone: Milestone, debutYear: number | undefined): number | null {
  if (milestone.type !== "anniversary" || debutYear === undefined) return null;
  const years = Number(milestone.date.slice(0, 4)) - debutYear;
  return years >= 1 ? years : null;
}

/** What the milestone is: 出道, 畢業, or which anniversary — 出道 3 週年. */
export function milestoneLabel(milestone: Milestone, debutYear: number | undefined): string {
  if (milestone.type === "debut") return "出道";
  if (milestone.type === "graduate") return "畢業";
  const years = anniversaryYears(milestone, debutYear);
  return years === null ? "出道週年" : `出道 ${years} 週年`;
}

/** Whole Taipei calendar days from today until `date` (YYYY-MM-DD); negative once past. */
export function daysUntil(date: string, nowMs: number): number {
  const today = taipeiDayKey(new Date(nowMs).toISOString());
  return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY);
}

/** The second line of a milestone's card, the countdown to its day: 就是今天, 明天 or 還有 3 天. A day that has passed has none. */
export function milestoneCountdown(days: number): string | null {
  if (days < 0) return null;
  if (days === 0) return "就是今天";
  if (days === 1) return "明天";
  return `還有 ${days} 天`;
}
