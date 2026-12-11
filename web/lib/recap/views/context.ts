// What every card view reads, and the pieces the views share: the document with its period and the published index,
// the words a period goes by, the paths of the recap pages, and how one stream is shown and linked (UI §6 and §12).
import { listsChannel } from "../data";
import { formatHours1, fullDate, monthDay, monthDayWeekday, taipeiClock, taipeiDate } from "../format";
import type { CardId, Period, Platform, RecapDocument, RecapIndex, RecapPeriod, StreamRef } from "../types";

/**
 * What a view is built from: a channel's document, its period as the index lists it, the index, and the channel's main slug. The slug is
 * the main one whatever address the page was reached by, so that every address a view writes (the links, the share addresses) is the same one.
 */
export interface RecapContext { doc: RecapDocument; period: RecapPeriod; index: RecapIndex; slug: string }

/**
 * What a period is called, so a year and a month read the same way on every card, share image and preview (UI §10, §12).
 * A year's recap goes public the following January, so these words name the period (「這一年」, 「2026」) and none of
 * them leans on the current year.
 */
export interface PeriodWords {
  isMonth: boolean;
  /** The period inside a sentence: 「這一年，汐月ミナ一共播了」. */
  span: "這一年" | "這個月";
  /** The page's name: 「2026 直播回顧」, 「2026 年 11 月直播回顧」. */
  title: string;
  /** What the top bar says after the VTuber's name: 「2026 回顧」, 「2026 年 11 月」. */
  tag: string;
  /** The period on its own, as in 「汐月ミナ的 2026」: 「2026」, 「2026 年 11 月」. */
  name: string;
  /** Where the numbers stop, for the 「非官方統計 · 算到 2026/12/31」 note. */
  cutoff: string;
  /** The same by the day alone, for the note of a share image, whose title above it has the year: 「算到 11/30」, a year's 「算到 12/31」. */
  cutoffDay: string;
  /** 「11 月」, or null for a year. */
  monthWord: string | null;
  /** The period at the head of a sentence, which the redrawn cards lead into their numbers with: 「11 月」, a year's 「2026 年」. */
  when: string;
  /** The number of the recap, which the cover prints on its photo card like a collectible's: 「No.2026-11」, a year's 「No.2026」. */
  no: string;
  /** The period written as a card is dated, the month after a point with two digits: 「2026.11」, a year's 「2026」. */
  dotted: string;
}

/** The year and the month come from the period's id, `2026` or `2026-11`; the cutoff is its last day. */
export function periodWords(period: Period): PeriodWords {
  const year = period.id.slice(0, 4);
  const cutoff = `算到 ${fullDate(period.to)}`;
  const cutoffDay = `算到 ${monthDay(period.to)}`;
  const no = `No.${period.id}`;
  if (period.kind === "year") {
    return { isMonth: false, span: "這一年", title: `${year} 直播回顧`, tag: `${year} 回顧`, name: year, cutoff, cutoffDay, monthWord: null, when: `${year} 年`, no, dotted: year };
  }
  const monthWord = `${Number(period.id.slice(5))} 月`;
  const name = `${year} 年 ${monthWord}`;
  const dotted = `${year}.${period.id.slice(5).padStart(2, "0")}`;
  return { isMonth: true, span: "這個月", title: `${name}直播回顧`, tag: name, name, cutoff, cutoffDay, monthWord, when: monthWord, no, dotted };
}

/**
 * Where a window of the period starts, at the head of a sentence: 「10 月起」 for a window from the 1st of a month, 「3/15 起」 from any
 * other day, 1/15 included, and null for one that starts with the period, which is the period itself. The platform card and the year's
 * title start their sentences with it, so the two say a start the same way.
 */
export function windowStart(from: string, period: Period): string | null {
  if (from <= period.from) return null;
  return from.slice(8) === "01" ? `${Number(from.slice(5, 7))} 月起` : `${monthDay(from)} 起`;
}

/**
 * The cards of the deck, by the id that is their address (`#tease`) and their share image's name. These are the document's cards, but
 * for the two of phase 2 that have no card in the deck (`songs`, `growth`), the records card, which the deck draws as two cards of its own
 * (`longest` and `night`), and the four that the redesign adds to a month: `tease`, `longest`, `night` and `highlight` (spec §7.1). An address
 * that names `records`, which a card was shared under before the redesign, is the longest stream's (RecapDeck).
 */
export type DeckCardId = Exclude<CardId, "songs" | "growth" | "records"> | "tease" | "longest" | "night" | "highlight";

/**
 * The page of a recap and, when it is given, the card to open it on (UI §5.1). A month is `?month=` on its year's page,
 * written without a leading zero. The cover is where a page opens, so it takes no hash. The slug is encoded the way the
 * channel page's path encodes it.
 */
export function recapPath(slug: string, periodId: string, card?: DeckCardId): string {
  const month = periodId.slice(5);
  const query = month === "" ? "" : `?month=${Number(month)}`;
  const hash = card === undefined || card === "cover" ? "" : `#${card}`;
  return `/recap/${periodId.slice(0, 4)}/${encodeURIComponent(slug)}${query}${hash}`;
}

/** The published periods that have a recap of this channel, in the order of the index, which is latest first. */
export function channelPeriods(index: RecapIndex, channelId: string): RecapPeriod[] {
  return index.periods.filter((period) => listsChannel(period, channelId));
}

export interface StreamLink { href: string; label: "看這一場" | "前往 Twitch 頻道" }

/**
 * Where a stream's link goes (UI §6). A stream that has a page of its own, as YouTube's do, links to it. Twitch has none
 * once a stream is over, so it links to the channel, as the timeline does, and a channel with no Twitch page gets no link.
 * A YouTube stream is never sent to the Twitch channel, and an empty address counts as none, so there is no dead link.
 */
export function streamLink(ref: StreamRef, twitchUrl: string | null): StreamLink | null {
  if (ref.url) return { href: ref.url, label: "看這一場" };
  if (ref.platform === "twitch" && twitchUrl) return { href: twitchUrl, label: "前往 Twitch 頻道" };
  return null;
}

/** One stream as a card lists it: its title, when it began (Taipei time), how long it ran, its picture, and where to watch it. */
export interface StreamItem { title: string; when: string; length: string; thumbnail: string | null; platform: Platform; link: StreamLink | null }

/** `thumbnail` is null for a stream with no picture, Twitch's among them, and the card draws a placeholder. */
export function streamItem(ref: StreamRef, twitchUrl: string | null): StreamItem {
  return {
    title: ref.title,
    when: `${monthDayWeekday(taipeiDate(ref.start))}${taipeiClock(ref.start)}`,
    length: `${formatHours1(ref.minutes)} 小時`,
    thumbnail: ref.thumbnail || null,
    platform: ref.platform,
    link: streamLink(ref, twitchUrl),
  };
}

/**
 * What every card view has. `label` is the card's small heading and the name of its `<section>`; `headline` is its big line.
 * `shareLine` is what the share text puts after the colon (UI §7.2): the headline, except on the cover, which has none, and
 * on the total hours and the longest stream, whose headlines read badly there (decision 11).
 */
export interface CardBase { id: DeckCardId; label: string; headline: string; shareLine: string | null }

/** A figure with what it counts, for the small boxes: 「182」 「場直播」. */
export interface Box { value: string; label: string }
