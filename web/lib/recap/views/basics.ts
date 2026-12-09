// The view models of the cover, the total hours and the first and last streams (UI §6.1, §6.2 and §6.6). Each holds every
// string and chart value its card shows, so the page, the share images and the share text cannot disagree. Each view
// narrows `id` to its own card, so a union of views narrows on `view.id`, which `CardBase`'s `CardId` alone cannot do.
import { coverageText, daysAndHours, formatCount, monthDay, taipeiDate, wholeHours } from "../format";
import {
  channelPeriods, periodWords, recapPath, streamItem,
  type Box, type CardBase, type RecapContext, type StreamItem,
} from "./context";

export interface CoverView extends CardBase {
  id: "cover"; avatar: string | null; name: string; group: string; coverage: string; note: string;
  linksHeading: string | null; links: { label: string; href: string }[]; hint: string;
}

const yearOf = (periodId: string): string => periodId.slice(0, 4);
const monthOf = (periodId: string): number => Number(periodId.slice(5));

/**
 * The cover's links to this channel's other recaps (UI §6.1, §10). A year lists its months. A month lists the year,
 * when it is published, and then the other months of that year. Months run from the earliest, where the index is latest
 * first, and only this channel's published periods count.
 */
function coverLinks(ctx: RecapContext, isMonth: boolean): { heading: string; links: CoverView["links"] } {
  const { doc, index, slug } = ctx;
  const year = yearOf(doc.period.id);
  const published = channelPeriods(index, doc.channel.id);
  const months = published
    .filter((period) => period.kind === "month" && yearOf(period.id) === year && period.id !== doc.period.id)
    .sort((a, b) => monthOf(a.id) - monthOf(b.id))
    .map((period) => ({ label: `${monthOf(period.id)} 月`, href: recapPath(slug, period.id) }));
  if (!isMonth) return { heading: "月回顧", links: months };
  const yearPublished = published.some((period) => period.kind === "year" && period.id === year);
  return { heading: "其他回顧", links: yearPublished ? [{ label: `${year} 年度`, href: recapPath(slug, year) }, ...months] : months };
}

export function coverView(ctx: RecapContext): CoverView {
  const { doc } = ctx;
  const words = periodWords(doc.period);
  const { heading, links } = coverLinks(ctx, words.isMonth);
  return {
    id: "cover", label: "封面", headline: words.title, shareLine: null,
    avatar: doc.channel.avatar,
    name: doc.channel.displayName,
    group: doc.channel.group?.trim() || "個人勢",
    coverage: coverageText(doc.coverage, doc.period),
    note: "數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播",
    linksHeading: links.length > 0 ? heading : null,
    links,
    hint: "往上滑，一張一張看",
  };
}

export interface TotalsView extends CardBase {
  id: "totals"; lead: string; hours: string; conversion: string | null;
  grid: { cells: number; unit: "day" | "week"; lastFill: number; caption: string; ariaLabel: string } | null;
  boxes: [Box, Box];
}

const DAY_HOURS = 24;
const WEEK_HOURS = 7 * DAY_HOURS;
/** Past this many day cells, which is 8 rows of 7, the grid counts weeks instead (UI §6.2). */
const MAX_DAY_CELLS = 56;

/**
 * The squares that make the hours easier to feel: one a day, or one a week past 56 days. The last square is filled by
 * the share of it the hours cover, and it is full, not empty, when they come out even. It is counted in whole hours,
 * the hours the card shows.
 */
function hoursGrid(hours: number): NonNullable<TotalsView["grid"]> {
  const unit = Math.ceil(hours / DAY_HOURS) > MAX_DAY_CELLS ? "week" : "day";
  const cellHours = unit === "day" ? DAY_HOURS : WEEK_HOURS;
  const cells = Math.ceil(hours / cellHours);
  const caption = unit === "day" ? "一格是一整天" : "一格是一週";
  return {
    cells, unit,
    lastFill: (hours - (cells - 1) * cellHours) / cellHours,
    caption,
    ariaLabel: `等於連續播了 ${daysAndHours(hours)}，${caption}`,
  };
}

/** Under a day there is nothing to convert, so the sentence and the grid are left out (UI §6.2). */
export function totalsView(ctx: RecapContext): TotalsView {
  const { doc } = ctx;
  const hours = wholeHours(doc.totals.minutes);
  const headline = `${formatCount(hours)} 小時`;
  const converts = hours >= DAY_HOURS;
  return {
    id: "totals", label: "直播時數", headline, shareLine: `一共播了 ${headline}`,
    lead: `${periodWords(doc.period).span}，${doc.channel.displayName}一共播了`,
    hours: formatCount(hours),
    conversion: converts ? `等於不吃不睡，連續播了 ${daysAndHours(hours)}` : null,
    grid: converts ? hoursGrid(hours) : null,
    boxes: [
      { value: formatCount(doc.totals.sessions), label: "場直播" },
      { value: formatCount(doc.totals.activeDays), label: "天有開台" },
    ],
  };
}

export interface BookendsView extends CardBase {
  id: "bookends";
  items: StreamItem[];
  between: string | null;
  /**
   * The headline of two streams as the phrases a line may break between, which a space joins: 「從 6/12」 and 「一路播到 12/8」.
   * Null for one stream, whose headline breaks as text, after its comma.
   */
  phrases: readonly string[] | null;
}

/**
 * The headline runs from the Taipei date the first stream began to the one the last began. The same id is one stream
 * (UI §6.6), and then there is one item and nothing in between. 「中間還有 N 場」 is left out when N is 0 (decision 19).
 */
export function bookendsView(ctx: RecapContext): BookendsView {
  const { doc } = ctx;
  const { first, last } = doc;
  if (!first || !last) throw new Error("recap card bookends has no data");
  const single = first.id === last.id;
  const phrases = single ? null : [`從 ${monthDay(taipeiDate(first.start))}`, `一路播到 ${monthDay(taipeiDate(last.start))}`];
  const headline = phrases ? phrases.join(" ") : `${periodWords(doc.period).span}的第一場，也是最後一場`;
  const between = doc.totals.sessions - 2;
  return {
    id: "bookends", label: "第一場和最後一場", headline, shareLine: headline,
    items: (single ? [first] : [first, last]).map((ref) => streamItem(ref, doc.channel.twitchUrl)),
    between: single || between <= 0 ? null : `中間還有 ${formatCount(between)} 場`,
    phrases,
  };
}
