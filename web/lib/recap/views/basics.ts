// The view models of the cover, the tease, the total hours and the first and last streams (UI §6.1, §6.2 and §6.6, spec §7.2 to §7.4, §7.8).
// Each holds every string and chart value its card shows, so the page, the share images and the share text cannot disagree. Each view
// narrows `id` to its own card, so a union of views narrows on `view.id`, which `CardBase`'s `DeckCardId` alone cannot do.
import { coverageText, daysAndHours, formatCount, isPartialYear, monthDay, taipeiDate, totalHours, wholeHours } from "../format";
import type { StreamRef } from "../types";
import {
  channelPeriods, periodWords, recapPath, streamItem,
  type Box, type CardBase, type RecapContext, type StreamItem,
} from "./context";

export interface CoverView extends CardBase {
  id: "cover"; avatar: string | null; name: string;
  /** The number of the recap, printed under the photo like a collectible's: 「No.2026-11」. */
  no: string;
  /** The period over what it is, on two lines: 「2026 年 11 月」 and 「直播回顧」. */
  period: readonly [string, string];
  coverage: string; note: string;
  /**
   * The lines that the note takes on the page, where it is 300 px wide at most, 25 em of its 12 px: one for a whole period's, and two for a
   * partial year's, which says where its numbers stop. The page's cover leaves the photo card the height that the rest of it does not take.
   */
  noteLines: 1 | 2;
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
  const partial = isPartialYear(doc.period);
  return {
    id: "cover", label: "封面", headline: words.title, shareLine: null,
    avatar: doc.channel.avatar,
    name: doc.channel.displayName,
    no: words.no,
    period: [words.name, "直播回顧"],
    coverage: coverageText(doc.coverage, doc.period),
    // A year is read as a whole one, so one that stops early says where.
    note: partial
      ? `數字算到 ${monthDay(doc.period.to)}，是 timeline.oshi.tw 自己算的，只算有收錄到的直播`
      : "數字是 timeline.oshi.tw 自己算的，只算有收錄到的直播",
    noteLines: partial ? 2 : 1,
    linksHeading: links.length > 0 ? heading : null,
    links,
    hint: "往上滑，一張一張看",
  };
}

export interface TeaseView extends CardBase {
  id: "tease"; avatar: string | null;
  /** For the sticker, whose picture is the channel's initial where the avatar cannot be had (a share image draws what the panel could fetch). */
  name: string;
  /**
   * The question as two phrases that a line breaks between, and never inside the first one's comma: 「11 月，汐月ミナ」 and 「一共播了多久？」.
   * The headline is the two that a space joins, which is what a reader is read.
   */
  phrases: readonly [string, string];
  hint: string;
}

/**
 * The tease (spec §7.3) asks how long the VTuber streamed before the totals say it. It knows the name and the period and nothing else, since
 * its image is a teaser that a fan may post: no number of the recap is on it.
 */
export function teaseView(ctx: RecapContext): TeaseView {
  const { doc } = ctx;
  const phrases = [`${periodWords(doc.period).when}，${doc.channel.displayName}`, "一共播了多久？"] as const;
  return {
    id: "tease", label: "猜猜看", headline: phrases.join(" "), shareLine: phrases[1],
    avatar: doc.channel.avatar,
    name: doc.channel.displayName,
    phrases,
    hint: "先猜猜看，下一張揭曉",
  };
}

export interface TotalsView extends CardBase {
  id: "totals"; lead: string;
  /** The VTuber's name, which the lead carries: the card holds it whole there, each name that heldName holds. */
  name: string;
  /**
   * The hours as the card writes them, 「1,620」, and as the number that the counter counts up to: whole, or with one decimal, 「5.9」, where
   * whole hours would print 0 or less than the longest stream beside them (`totalHours`), as every card and image that prints the total does.
   */
  hours: string; hoursValue: number;
  /** Whether the hours have one decimal, so that the counter writes every step of its count as they are written: 「0.0」, 「3.0」, 「5.9」. */
  hoursTenths: boolean;
  /** What the hours come to, as the two lines that it is said in, the break at the comma: null under a day. */
  conversion: readonly [string, string] | null;
  boxes: [Box, Box];
}

const DAY_HOURS = 24;

/**
 * Under a day there is nothing to convert, so the sentence is left out (UI §6.2). The conversion counts whole hours, whatever the hours above
 * it print. The longest stream that decides whether the hours have a decimal is the summary's, which the collector's card prints beside them.
 */
export function totalsView(ctx: RecapContext): TotalsView {
  const { doc } = ctx;
  const hours = wholeHours(doc.totals.minutes);
  const total = totalHours(doc.totals.minutes, doc.summary.longest?.minutes ?? null);
  const headline = `${total.text} 小時`;
  return {
    id: "totals", label: "直播時數", headline, shareLine: `一共播了 ${headline}`,
    lead: `${periodWords(doc.period).when}，${doc.channel.displayName}一共播了`,
    name: doc.channel.displayName,
    hours: total.text,
    hoursValue: total.value,
    hoursTenths: total.tenths,
    conversion: hours >= DAY_HOURS ? ["等於不吃不睡，", `連續播了 ${daysAndHours(hours)}`] : null,
    boxes: [
      { value: formatCount(doc.totals.sessions), label: "場直播" },
      { value: formatCount(doc.totals.activeDays), label: "天有開台" },
    ],
  };
}

/** A stream as the bookends list it, with the caption of its polaroid: the day it began and which stream it was, 「11/2 第一場」, or its time alone for a card of one. */
export interface BookendItem extends StreamItem { caption: string }

export interface BookendsView extends CardBase {
  id: "bookends";
  items: BookendItem[];
  between: string | null;
  /**
   * The headline of two streams as the phrases a line may break between, which a space joins: 「從 6/12」 and 「一路播到 12/8」.
   * Null for one stream, whose headline breaks as text, after its comma.
   */
  phrases: readonly string[] | null;
  /**
   * The channel's avatar and name, for the picture of a stream that has no thumbnail: the share panel puts the avatar that it fetched in place of this
   * address, as it does for the cover, and the initial comes from the name.
   */
  avatar: string | null;
  name: string;
}

/**
 * The headline runs from the Taipei date the first stream began to the one the last began. The same id is one stream
 * (UI §6.6), and then there is one item and nothing in between. 「中間還有 N 場」 is left out when N is 0 (decision 19).
 * Each stream is captioned by its day and its place (spec §7.8), 「11/2 第一場」 and 「11/29 最後一場」; nothing is first or last of one,
 * and that one is named by its time alone, as it always was.
 */
export function bookendsView(ctx: RecapContext): BookendsView {
  const { doc } = ctx;
  const { first, last } = doc;
  if (!first || !last) throw new Error("recap card bookends has no data");
  const single = first.id === last.id;
  const phrases = single ? null : [`從 ${monthDay(taipeiDate(first.start))}`, `一路播到 ${monthDay(taipeiDate(last.start))}`];
  const headline = phrases ? phrases.join(" ") : `${periodWords(doc.period).span}的第一場，也是最後一場`;
  const between = doc.totals.sessions - 2;
  const itemOf = (ref: StreamRef, place?: string): BookendItem => {
    const item = streamItem(ref, doc.channel.twitchUrl);
    return { ...item, caption: place === undefined ? item.when : `${monthDay(taipeiDate(ref.start))} ${place}` };
  };
  return {
    id: "bookends", label: "第一場和最後一場", headline, shareLine: headline,
    items: single ? [itemOf(first)] : [itemOf(first, "第一場"), itemOf(last, "最後一場")],
    between: single || between <= 0 ? null : `中間還有 ${formatCount(between)} 場`,
    phrases,
    avatar: doc.channel.avatar, name: doc.channel.displayName,
  };
}
