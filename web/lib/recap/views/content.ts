// The view models of the series, platforms and milestones cards (UI §6.7, §6.9 and §6.10). Each holds every string and chart
// value its card shows, so the page, the share images and the share text cannot disagree. Each view narrows `id` to its own
// card, so a union of views narrows on `view.id`, which `CardBase`'s `CardId` alone cannot do.
import { BOOK_MIN_HEIGHT, BOTH_SEGMENT_MIN_SHARE, SEGMENT_LABEL_MIN_PERCENT } from "../config";
import { formatCount, fullDate, hoursPhrase, largestRemainder, monthDay, tenthsWords, totalHours, wholeHours } from "../format";
import type { Crossed, MilestoneEntry, Period, PlatformCount, StreamRef } from "../types";
import { periodWords, streamLink, windowStart, type CardBase, type RecapContext, type StreamLink } from "./context";

/**
 * A book on the series card's shelf (spec §8.4): a show and its sessions, or a category and its hours. `height` is how tall it stands against
 * the tallest book, from BOOK_MIN_HEIGHT to 1, and `value` is its own number all the same.
 */
export interface Book { name: string; value: string; height: number }

/** The shelf holds the top three shows, or categories (spec §8.4). */
const SHELF_BOOKS = 3;

/** The categories' pills are the top three and the rest as one. */
const PILLED_CATEGORIES = 3;

/** The top rows, most first, as books: each as tall as its amount against the first's, and never under BOOK_MIN_HEIGHT of it. */
function booksOf(rows: { name: string; value: string; amount: number }[]): Book[] {
  const tallest = rows[0]?.amount ?? 0;
  return rows.slice(0, SHELF_BOOKS).map(({ name, value, amount }) => ({
    name, value, height: tallest > 0 ? Math.max(BOOK_MIN_HEIGHT, amount / tallest) : 1,
  }));
}

export interface SeriesView extends CardBase {
  id: "series";
  /** Who the card is about, which the lead carries (NameLead). */
  name: string;
  /** 「2026 年，汐月ミナ最常開的是」, or 「2026 年，汐月ミナ」 when the big words are the site's headline. */
  lead: string;
  /** What the card sets large: 「〈深夜雜談〉」, or the headline 「在 Twitch 上最常播 Just Chatting」 when there is no show. */
  big: string;
  /** The part of `big` that is the VTuber's own words, the show in its brackets or the category, which ends it and the headline both. */
  headlineUser: string;
  /** Whether `big` opens with a show's bracket, which a card hangs in the margin so that the words line up with the lead; the site's headline has none. */
  hang: boolean;
  /** 「這一年開了 41 場。」, for a show only. */
  sub: string | null;
  /** One to three books: the shows by sessions, or the categories by minutes when there is no show. */
  books: Book[];
  /** What the shelf says to a screen reader: every book whole, with its number, which a spine may cut. */
  shelfLabel: string;
  /** Twitch's top three categories and the rest, beside the shows; none when the books are the categories already. */
  categories: { heading: string; pills: { name: string; hours: string }[] } | null;
}

/**
 * The show that ran the most, set large after a lead that says who, or the Twitch category with the most time when there is no show, which
 * the site's headline names (spec §8.4). Shows and categories run most first, and rows with the same number keep the order of the
 * document, which is how the Worker broke the tie. The shelf has the top three shows as books, or the top three categories when there is no
 * show; beside shows, the categories are pills, the top three and 「其他」, which is the time of the rest and the time with no category.
 *
 * `headlineUser` is the part of the big words that is the VTuber's own, the show in its brackets or the category, and it is what ends the
 * big words and the headline either way. A card sets it apart from the rest, which is fixed copy: a headline is broken for copy of a known
 * length, and these words can be anything up to 24 characters.
 */
export function seriesView(ctx: RecapContext): SeriesView {
  const { doc } = ctx;
  const { content } = doc;
  if (!content) throw new Error("recap card series has no data");
  const series = [...content.series].sort((a, b) => b.sessions - a.sessions);
  const categories = [...content.twitchCategories].sort((a, b) => b.minutes - a.minutes);
  const [topShow] = series;
  const [topCategory] = categories;
  const name = doc.channel.displayName;
  const words = periodWords(doc.period);

  let headline: string;
  let headlineUser: string;
  let lead: string;
  let sub: string | null;
  let books: Book[];
  if (topShow) {
    headlineUser = `〈${topShow.tag}〉`;
    headline = `最常開的是${headlineUser}`;
    lead = `${words.when}，${name}最常開的是`;
    sub = `${words.span}開了 ${formatCount(topShow.sessions)} 場。`;
    books = booksOf(series.map((show) => ({ name: show.tag, value: `${formatCount(show.sessions)} 場`, amount: show.sessions })));
  } else if (topCategory) {
    headlineUser = topCategory.name;
    headline = `在 Twitch 上最常播 ${headlineUser}`;
    lead = `${words.when}，${name}`;
    sub = null;
    books = booksOf(categories.map((category) => ({ name: category.name, value: hoursPhrase(category.minutes), amount: category.minutes })));
  } else {
    throw new Error("recap card series has no data");
  }

  // Twitch is in the data only from `coverage.twitch.from`, so a category list that starts later than the period says when.
  const twitchFrom = doc.coverage.twitch?.from;
  const heading = twitchFrom && twitchFrom > doc.period.from ? `Twitch 上的分類 · ${monthDay(twitchFrom)} 起` : "Twitch 上的分類";
  const rest = categories.slice(PILLED_CATEGORIES).reduce((minutes, category) => minutes + category.minutes, 0) + content.twitchOtherMinutes;
  return {
    id: "series", label: "招牌節目", headline, shareLine: headline, name, lead, big: topShow ? headlineUser : headline, headlineUser,
    hang: Boolean(topShow), sub, books,
    shelfLabel: books.map((book) => `${book.name} ${book.value}`).join("、"),
    categories: !topShow || categories.length === 0 ? null : {
      heading,
      pills: [
        ...categories.slice(0, PILLED_CATEGORIES).map((category) => ({ name: category.name, hours: hoursPhrase(category.minutes) })),
        ...(rest > 0 ? [{ name: "其他", hours: hoursPhrase(rest) }] : []),
      ],
    },
  };
}

/**
 * A segment of the platform card's bar: YouTube alone, both at once, or Twitch alone, as a whole percent of the time on either. `label` is the percent
 * that the segment prints inside it, from SEGMENT_LABEL_MIN_PERCENT on, and null in a narrower one.
 */
export interface PlatformSegment { kind: "youtube" | "both" | "twitch"; percent: number; label: string | null }

/** A platform in the legend under the bar (spec §8.5): its name, its hours, which a card sets large and writes 「小時」 after, and its sessions. */
export interface PlatformLegend { kind: "youtube" | "twitch"; name: string; hours: string; sessions: string }

export interface PlatformsView extends CardBase {
  id: "platforms";
  /** Who the card is about, which the lead carries (NameLead). */
  name: string;
  /** Where the window starts and who: 「10 月起，汐月ミナ有」, or 「2026 年，汐月ミナ有」 for a window that is the whole year. */
  lead: string;
  /** What the card sets large, Twitch's share in tenths: 「四成的時間在 Twitch」. The headline is these words after where the window starts. */
  big: string;
  /** The time on either platform in the window: 「10/1 到 12/31 一共播了 151 小時」, or 「這一年一共播了 151 小時」. */
  total: string;
  segments: PlatformSegment[];
  /** The key under the bar that names the time on both, 「同時開 7%」, when the bar has that segment. */
  both: string | null;
  legend: [PlatformLegend, PlatformLegend];
  /** What the bar says to a screen reader, every segment with its percent: 「YouTube 58%，Twitch 42%」. */
  ariaLabel: string;
  /**
   * The notes under the panel: why the window starts where Twitch's data does, and YouTube's whole period beside it. Each is there only when the window
   * is a part of the period; a story keeps the second alone, and a post neither (spec §11).
   */
  notes: { coverage: string | null; year: string | null };
  table: { platform: string; sessions: string; hours: string; share: string }[];
}

type PlatformRow = PlatformsView["table"][number];

/** A platform's row of the hidden table: its sessions, its hours and its share of the time, the time on both included. */
function platformRow(platform: string, count: PlatformCount, share: number): PlatformRow {
  return { platform, sessions: `${formatCount(count.sessions)} 場`, hours: hoursPhrase(count.minutes), share: `${share}%` };
}

/** A platform in the legend: its hours as a total writes them (totalHours), whole and with a comma, and its sessions. */
function platformLegend(kind: PlatformLegend["kind"], name: string, count: PlatformCount): PlatformLegend {
  return { kind, name, hours: totalHours(count.minutes, null).text, sessions: `${formatCount(count.sessions)} 場` };
}

/** What the bar's name calls each segment. */
const SEGMENT_NAMES: Record<PlatformSegment["kind"], string> = { youtube: "YouTube", both: "同時", twitch: "Twitch" };

/**
 * The card compares the two platforms inside the window where both have data (spec §8.5). The time on either one is `yt + tw − both`, and Twitch's
 * share is `tw / union`, so the time live on both counts for Twitch as well as for YouTube. The bar splits that time into whole percents that add up
 * to 100: YouTube alone, Twitch alone, and, from `BOTH_SEGMENT_MIN_SHARE` of the time on, a segment for both, which a key under the bar names. Below
 * that the few minutes on both stay with Twitch's segment. A segment prints its percent from SEGMENT_LABEL_MIN_PERCENT on, and the bar's name
 * says every percent.
 *
 * The lead says where the window starts (windowStart) and who, and the card sets Twitch's share large after it; the headline, which a share says,
 * is the sentence whole. A window that starts with the period is the period, 「這一年」 in the headline and 「2026 年」 in the lead.
 */
export function platformsView(ctx: RecapContext): PlatformsView {
  const { doc } = ctx;
  const { platforms } = doc;
  if (!platforms) throw new Error("recap card platforms has no data");
  const name = doc.channel.displayName;
  const words = periodWords(doc.period);
  const { youtube, twitch, bothMinutes, window: compared } = platforms;
  const union = youtube.minutes + twitch.minutes - bothMinutes;
  const showsBoth = bothMinutes / union >= BOTH_SEGMENT_MIN_SHARE;

  const parts: { kind: PlatformSegment["kind"]; minutes: number }[] = showsBoth
    ? [
      { kind: "youtube", minutes: youtube.minutes - bothMinutes },
      { kind: "both", minutes: bothMinutes },
      { kind: "twitch", minutes: twitch.minutes - bothMinutes },
    ]
    : [{ kind: "youtube", minutes: youtube.minutes - bothMinutes }, { kind: "twitch", minutes: twitch.minutes }];
  const percents = largestRemainder(parts.map((part) => part.minutes));
  const segments = parts.map(({ kind }, index): PlatformSegment => {
    const percent = percents[index] ?? 0;
    return { kind, percent, label: percent >= SEGMENT_LABEL_MIN_PERCENT ? `${percent}%` : null };
  });
  const percentOf = (kind: PlatformSegment["kind"]) => segments.find((segment) => segment.kind === kind)?.percent ?? 0;

  const start = windowStart(compared.from, doc.period);
  const startsLate = start !== null;
  const big = `${tenthsWords(twitch.minutes / union)}的時間在 Twitch`;
  const headline = `${start ?? words.span}，${big}`;

  const hours = formatCount(wholeHours(union));
  const total = startsLate
    ? `${monthDay(compared.from)} 到 ${monthDay(compared.to)} 一共播了 ${hours} 小時`
    : `${words.span}一共播了 ${hours} 小時`;
  // Twitch's note is for a window that starts late, where Twitch's data does. One that starts later, with the channel's first stream, is not Twitch's doing.
  const coverage = startsLate && doc.coverage.twitch?.from === compared.from
    ? `Twitch 從 ${monthDay(compared.from)} 才開始收錄，所以只比這段。`
    : null;
  // Twitch's numbers are the window's already, since its data starts there, so only YouTube's whole period needs a note.
  const whole = doc.totals.byPlatform.youtube;
  const year = startsLate
    ? `整${words.isMonth ? "個月" : "年"}算的話，YouTube 播了 ${formatCount(whole.sessions)} 場、${hoursPhrase(whole.minutes)}。`
    : null;

  return {
    id: "platforms", label: "YouTube 和 Twitch", headline, shareLine: headline, name,
    lead: `${start ?? words.when}，${name}有`, big, total, segments,
    both: showsBoth ? `同時開 ${percentOf("both")}%` : null,
    legend: [platformLegend("youtube", "YouTube", youtube), platformLegend("twitch", "Twitch", twitch)],
    ariaLabel: segments.map((segment) => `${SEGMENT_NAMES[segment.kind]} ${segment.percent}%`).join("，"),
    notes: { coverage, year },
    // The bar's segments do not overlap, but a platform is live in its own segment and in the one on both.
    table: [
      platformRow("YouTube", youtube, percentOf("youtube") + percentOf("both")),
      platformRow("Twitch", twitch, percentOf("twitch") + percentOf("both")),
    ],
  };
}

export interface MilestoneItem { date: string; text: string; detail: string | null; link: StreamLink | null }
export interface MilestonesView extends CardBase {
  id: "milestones"; items: MilestoneItem[]; lifetime: { lead: string; value: string; note: string } | null;
}

/** 「出道 3 週年」, and 「出道」 for the debut itself. */
const milestoneText = (entry: MilestoneEntry): string => (entry.type === "debut" ? "出道" : `出道 ${entry.years} 週年`);

/** 「timeline 上的第 500 場」 and 「timeline 上累計 2,000 小時」: it counts only the streams timeline has on file (decision 11). */
const crossedText = (crossed: Crossed): string =>
  crossed.kind === "sessions" ? `timeline 上的第 ${formatCount(crossed.value)} 場` : `timeline 上累計 ${formatCount(crossed.value)} 小時`;

/** The threshold of this kind with the greatest value, or null when the period crossed none of this kind. */
function largestCrossed(crossed: Crossed[], kind: Crossed["kind"]): Crossed | null {
  return crossed
    .filter((entry) => entry.kind === kind)
    .reduce<Crossed | null>((largest, entry) => (largest === null || entry.value > largest.value ? entry : largest), null);
}

/**
 * The day a channel's history on timeline starts. Like every date on the cards it carries its year only when that is not the
 * period's own (UI §12): 「6/1」 for a channel first recorded in the period, 「2023/8/20」 for one recorded before it. The
 * period's year is the one its id starts with, as in `periodWords`.
 */
function startedOn(since: string, period: Period): string {
  return since.slice(0, 4) === period.id.slice(0, 4) ? monthDay(since) : fullDate(since);
}

/**
 * The headline is the anniversary, else the debut, else the largest number of sessions the period crossed, else the largest
 * number of hours (UI §6.10). The list holds everything the period has, by date: a milestone first when a threshold falls on
 * the same day. Each item links to the stream that marks it, and only an anniversary says what that stream was.
 */
export function milestonesView(ctx: RecapContext): MilestonesView {
  const { doc } = ctx;
  const { milestones, lifetime } = doc;
  if (!milestones) throw new Error("recap card milestones has no data");
  const crossed = lifetime?.crossed ?? [];
  const sessionsCrossed = largestCrossed(crossed, "sessions");
  const hoursCrossed = largestCrossed(crossed, "hours");

  let headline: string;
  const anniversary = milestones.find((entry) => entry.type === "anniversary");
  const debut = milestones.find((entry) => entry.type === "debut");
  if (anniversary) headline = milestoneText(anniversary);
  else if (debut) headline = `${periodWords(doc.period).span}出道`;
  else if (sessionsCrossed) headline = crossedText(sessionsCrossed);
  else if (hoursCrossed) headline = crossedText(hoursCrossed);
  else throw new Error("recap card milestones has no data");

  const linkOf = (stream: StreamRef | null): StreamLink | null => (stream ? streamLink(stream, doc.channel.twitchUrl) : null);
  const dated: { date: string; item: MilestoneItem }[] = [
    ...milestones.map((entry) => ({
      date: entry.date,
      item: {
        date: monthDay(entry.date), text: milestoneText(entry), link: linkOf(entry.stream),
        detail: entry.type === "anniversary" && entry.stream ? `當天開了週年台〈${entry.stream.title}〉` : null,
      },
    })),
    ...crossed.map((entry) => ({
      date: entry.date,
      item: { date: monthDay(entry.date), text: crossedText(entry), detail: null, link: linkOf(entry.stream) },
    })),
  ];
  // The sort is stable, so on one day the milestones, which come first, stay ahead of the thresholds.
  const items = dated.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? -1 : 1)).map(({ item }) => item);

  return {
    id: "milestones", label: "里程碑", headline, shareLine: headline, items,
    lifetime: lifetime
      ? {
        lead: "在 timeline 上累計",
        value: `${formatCount(lifetime.sessions)} 場 · ${hoursPhrase(lifetime.minutes)}`,
        note: `從 ${startedOn(lifetime.since, doc.period)} 開始收錄，只算這之後的直播。`,
      }
      : null,
  };
}
