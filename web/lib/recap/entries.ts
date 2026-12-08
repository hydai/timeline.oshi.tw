// What the /recap hub lists (UI §9.3): the periods to pick from, the period that is picked until the reader picks another, and the
// VTubers who have a recap in it. Plain functions of the published index and the timeline's snapshot, so the page only draws them.
import { channelProfiles } from "../channel-aliases";
import type { Snapshot } from "../types";
import type { RecapIndex, RecapPeriod } from "./types";
import { recapPath } from "./views/context";

/** One of the choices of periods: 「2026 年度」, 「11 月」. `month` is null for a year. */
export interface HubPeriod { id: string; label: string; year: number; month: number | null }

/**
 * The published periods, in the order of the index, which is latest first (the Worker writes it so, and a year comes before the month that
 * ends with it). A month is named by its number alone while every period is of one year; once the periods cross into another, each month
 * names its year too (「2027 年 1 月」), since a bare 「12 月」 would not say which one (UI §9.3).
 */
export function hubPeriods(index: RecapIndex): HubPeriod[] {
  const periods = index.periods.map((period) => ({
    id: period.id,
    year: Number(period.id.slice(0, 4)),
    month: period.kind === "month" ? Number(period.id.slice(5)) : null,
  }));
  const crossesYears = new Set(periods.map(({ year }) => year)).size > 1;
  return periods.map(({ id, year, month }) => ({
    id, year, month,
    label: month === null ? `${year} 年度` : crossesYears ? `${year} 年 ${month} 月` : `${month} 月`,
  }));
}

/**
 * When the recap of a year stops being the first thing the entry points show (UI §9.1 to §9.3: until the end of February): 00:00 in Taipei on
 * 3/1 of the next year. Taipei has no daylight saving time, so it is 16:00 UTC the day before, the 28th or in a leap year the 29th.
 */
export function entryWindowEnd(year: number): number {
  return Date.UTC(year + 1, 2, 1, -8);
}

/**
 * The period the hub is on until the reader picks another (UI §9.3): the newest year's recap while the end of its entry window is ahead,
 * after that the latest month. Where there is no year's recap, or no month after the window, it is whichever period there is; where there
 * is none, it is null.
 */
export function defaultHubPeriod(index: RecapIndex, nowMs: number): string | null {
  const periods = hubPeriods(index);
  const year = periods.find((period) => period.month === null);
  if (year && nowMs < entryWindowEnd(year.year)) return year.id;
  return (periods.find((period) => period.month !== null) ?? periods[0])?.id ?? null;
}

/**
 * One VTuber in the hub's grid. `displayName` is what the recap calls them, which is what the grid shows; `name` is the channel's name, and
 * `group` the company, 「個人勢」 for a VTuber with none and empty when there is no snapshot to say. `handle` starts with a @.
 */
export interface HubChannel {
  channelId: string;
  slug: string;
  displayName: string;
  avatar: string | null;
  group: string;
  name: string;
  handle: string | null;
  href: string;
}

const UNGROUPED = "個人勢";

/**
 * The VTubers who have a recap in a period and a slug on this site, as the grid lists them: company by company in the order of the
 * snapshot's groups, VTubers with no company after them, and inside a company by name, never by any number (data decision 3). The
 * snapshot only adds to what the registry knows: without it, or without an entry for a channel, the registry's avatar and name stand in
 * and there is no company to sort by.
 */
export function hubChannels(period: RecapPeriod, snapshot: Snapshot | null): HubChannel[] {
  const groups = (snapshot?.groups ?? []).map((group) => group.trim());
  // A group the snapshot does not list, which it never lacks, is placed with those who have none.
  const rank = (group: string) => {
    const at = groups.indexOf(group);
    return at === -1 ? groups.length : at;
  };
  const channels: HubChannel[] = [];
  for (const listed of period.channels) {
    const profile = channelProfiles[listed.id];
    if (!profile) continue;
    const known = snapshot?.channels[listed.id];
    channels.push({
      channelId: listed.id,
      slug: profile.slug,
      displayName: listed.displayName || known?.name || profile.name,
      avatar: known?.avatar || profile.avatar,
      group: known ? known.group?.trim() || UNGROUPED : "",
      name: known?.name ?? profile.name,
      handle: known?.handle ?? null,
      href: recapPath(profile.slug, period.id),
    });
  }
  return channels.sort((a, b) => rank(a.group) - rank(b.group) || a.displayName.localeCompare(b.displayName, "zh-Hant"));
}

/**
 * The timeline picker's rule for a search (lib/filter.ts): the query trimmed and in lower case, found anywhere in the name in the recap, the
 * channel's name, the handle or the group. The snapshot's handles start with a @, so 「hitomi」 and 「@hitomi」 both find 「@hitomi」.
 */
export function matchesHubQuery(channel: HubChannel, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [channel.displayName, channel.name, channel.handle ?? "", channel.group].some((text) => text.toLowerCase().includes(q));
}
