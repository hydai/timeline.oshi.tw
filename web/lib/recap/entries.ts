// What the entry points to the recaps show. The /recap hub lists (UI §9.3) the periods to pick from, the period that is picked until the
// reader picks another, and the VTubers who have a recap in it. The timeline has the banner on its home page and the link on the page of a
// VTuber (UI §9.1, §9.2). Plain functions of the published index and the timeline's snapshot, so the pages only draw them.
import { channelProfiles } from "../channel-aliases";
import { orderGroups } from "../filter";
import type { Snapshot } from "../types";
import type { RecapIndex, RecapPeriod } from "./types";
import { channelPeriods, periodWords, recapPath } from "./views/context";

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
 * One VTuber in the hub's list. `displayName` is what the recap calls them, which is what the hub shows; `name` is the channel's name, and
 * `group` the company: 「個人勢」 for a VTuber that the snapshot lists with none, and empty for one that it does not list, which is every VTuber
 * when there is no snapshot to say. `handle` starts with a @.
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

export const UNGROUPED = "個人勢";
/**
 * The heading of the VTubers that a snapshot that was read does not list. It names no company, and it is not 個人勢 either, which would say that
 * they have none.
 */
export const UNLISTED = "其他";

/**
 * The VTubers who have a recap in a period and a slug on this site, as the hub lists them: company by company, the company with the most
 * VTubers in the snapshot first and those of one size by name (`orderGroups`, the order of the home page's picker), then the VTubers with no
 * company, and last those that the snapshot does not list. Inside a company they go by name, never by any number (data decision 3): how many
 * VTubers a company has ranks the company and no VTuber. Every VTuber of the snapshot counts, not only those that the period lists, so that a
 * company keeps its place from one period to the next. The snapshot only adds to what the registry knows: without it, or without an entry for
 * a channel, the registry's avatar and name stand in and there is no company to sort by.
 */
export function hubChannels(period: RecapPeriod, snapshot: Snapshot | null): HubChannel[] {
  const sizes = new Map<string, number>();
  for (const known of Object.values(snapshot?.channels ?? {})) {
    const company = known.group?.trim();
    if (company) sizes.set(company, (sizes.get(company) ?? 0) + 1);
  }
  // The companies in their order, 個人勢 after them, and after 個人勢 the VTubers that the snapshot does not list, whose group is empty.
  const order = [...orderGroups(sizes), UNGROUPED, ""];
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
  return channels.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.displayName.localeCompare(b.displayName, "zh-Hant"));
}

/**
 * One company's VTubers in the hub, under the company's name. `heading` is the company, 「個人勢」 for the VTubers with none and 「其他」 for those
 * that the snapshot does not list; it is null for the one section of a hub that has no snapshot to say who is of which company.
 */
export interface HubSection { heading: string | null; channels: HubChannel[] }

/**
 * The hub's list split into its sections, in the order it has: a new section starts where the company changes. A search that leaves a company out
 * leaves its section out, then, and the sections that remain keep their order. With no snapshot nobody's company is known, so the list is one
 * section with no heading; with nobody in the list there is no section at all.
 */
export function hubSections(channels: readonly HubChannel[], hasSnapshot: boolean): HubSection[] {
  const sections: HubSection[] = [];
  for (const channel of channels) {
    const heading = hasSnapshot ? (channel.group || UNLISTED) : null;
    const last = sections.at(-1);
    if (last?.heading === heading) last.channels.push(channel);
    else sections.push({ heading, channels: [channel] });
  }
  return sections;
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

const yearOf = (period: RecapPeriod): number => Number(period.id.slice(0, 4));

/**
 * Whether a year's recap has its window open at `nowMs`, which is when the entry points of the timeline lead with it (UI §9.1, §9.2). The
 * window opens when the recap is published, which the index says, and closes at the end of February after the year (`entryWindowEnd`).
 * A publication date that is no date opens nothing.
 */
function isOpenYear(period: RecapPeriod, nowMs: number): boolean {
  return period.kind === "year" && Date.parse(period.publishedAt) <= nowMs && nowMs < entryWindowEnd(yearOf(period));
}

/** The banner on the home page (UI §9.1): the newest year whose recap has its window open, or null while there is none. */
export function homeBanner(index: RecapIndex, nowMs: number): { year: number } | null {
  const period = index.periods.find((candidate) => isOpenYear(candidate, nowMs));
  return period ? { year: yearOf(period) } : null;
}

/**
 * Where a reader's closing of the banner is kept in `localStorage`: one key for each year, so that the banner of the next year is a new banner
 * and the one that was closed stays closed.
 */
export function bannerDismissKey(year: number): string {
  return `recap-banner-dismissed:${year}`;
}

/** The link on the page of a VTuber (UI §9.2): where it goes, what it says, and, on a year's recap, the small line about the months. */
export interface ChannelRecapLink { href: string; title: string; note: string | null }

/**
 * 「也有 10 到 12 月的月回顧」: the months of `year` among the VTuber's `periods`, from the first to the last, and 「也有 11 月的月回顧」 for
 * one. A month of the next year is not one of them. Null when the year has no month recap of theirs.
 */
function monthsNote(periods: RecapPeriod[], year: RecapPeriod): string | null {
  const months = periods
    .filter((period) => period.kind === "month" && period.id.startsWith(`${year.id}-`))
    .map((period) => Number(period.id.slice(5)));
  if (months.length === 0) return null;
  const first = Math.min(...months);
  const last = Math.max(...months);
  return first === last ? `也有 ${first} 月的月回顧` : `也有 ${first} 到 ${last} 月的月回顧`;
}

/**
 * The link on the page of a VTuber (UI §9.2). While a year's window is open it leads to that year's recap, with the line about the months
 * that the VTuber has besides it. At any other time, and when the open year's recap does not list the VTuber, it leads to the VTuber's newest
 * month recap, or to the newest recap there is when no month lists them, and it has no line. It is null when no period lists the VTuber, which
 * is also where a VTuber who has withdrawn stands. It names the VTuber as the period it leads to does, as the registry does where that is no name.
 */
export function channelRecapLink(index: RecapIndex, channelId: string, slug: string, nowMs: number): ChannelRecapLink | null {
  // Only the periods that list the VTuber have a say, the newest first, as the index has them.
  const periods = channelPeriods(index, channelId);
  const yearRecap = periods.find((period) => isOpenYear(period, nowMs));
  const target = yearRecap ?? periods.find((period) => period.kind === "month") ?? periods[0];
  if (!target) return null;
  const name = target.channels.find((listed) => listed.id === channelId)?.displayName || channelProfiles[channelId]?.name;
  if (!name) return null;
  return {
    href: recapPath(slug, target.id),
    title: `${name}的 ${periodWords(target).title}`,
    note: target === yearRecap ? monthsNote(periods, target) : null,
  };
}

/**
 * The index with the VTubers of its years listed, and those of its months left out. The home page is sent this index: the banner reads which year's recap is out and
 * when, and it draws three of the year's VTubers, so each year keeps its list. A month's list is of no use to the home page, and there is another each month.
 */
export function withYearChannels(index: RecapIndex): RecapIndex {
  return { ...index, periods: index.periods.map((period) => (period.kind === "year" ? period : { ...period, channels: [] })) };
}

/**
 * The VTubers that have a recap in the year `year`, in the order of the index, which the banner draws its faces from. Nobody, for a year with no recap: the recap of a
 * month is not the year's.
 */
export function bannerChannelIds(index: RecapIndex, year: number): string[] {
  const period = index.periods.find((candidate) => candidate.kind === "year" && yearOf(candidate) === year);
  return period ? period.channels.map((listed) => listed.id) : [];
}

/**
 * `count` of `choices`, none of them twice, drawn with `random`; all of them when there are fewer, in no order that can be relied on. The banner draws its three faces
 * so, from the VTubers of the year, and draws them once, when it comes into the page. Each draw takes one of what is left, by `random` (a number from 0 up to, but not,
 * 1), and the list that it is given stays as it was.
 */
export function pickBannerFaces<T>(choices: readonly T[], count: number, random: () => number): T[] {
  const left = [...choices];
  const picked: T[] = [];
  for (let drawn = 0; drawn < count && left.length > 0; drawn++) {
    picked.push(...left.splice(Math.floor(random() * left.length), 1));
  }
  return picked;
}

/**
 * The index with only this VTuber listed, in the periods that list them. The link of a VTuber's page reads the periods that list them and, in
 * those, only them. The periods stay as the index has them, the ones that do not list the VTuber too: what is thinned is the lists.
 */
export function withChannelOnly(index: RecapIndex, channelId: string): RecapIndex {
  return {
    ...index,
    periods: index.periods.map((period) => ({ ...period, channels: period.channels.filter((listed) => listed.id === channelId) })),
  };
}
