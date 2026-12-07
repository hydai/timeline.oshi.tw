import { taipeiDate } from "../time";
import { RECAP_RULES } from "./config";
import { isKaraokeSession, seriesOf, twitchCategoriesOf } from "./content";
import { archetypeOf, archetypeWindow, badgesOf } from "./labels";
import { calendarOf, coverageOf, platformsOf, recordsOf, rhythmOf, streamRef, totalsOf } from "./metrics";
import { crossesNewYear, lifetimeOf, milestonesOf } from "./milestones";
import type { RecapOverrides } from "./overrides";
import { buildSessions, classifyAll, sessionsBetween, type RecapSession } from "./sessions";
import type { BadgeId, CardId, ChannelRecapInput, Highlight, PeriodTarget, RecapDocument, RecapMetrics, RecapRecord } from "./types";

/*
 * One channel's recap documents (data doc §6.3, §6.8 and Appendix A). The channel's whole history is
 * classified and merged into sessions once; each period then takes the sessions that started in it.
 * The metrics of a period are built whole, and the card conditions then decide which cards the
 * document lists: the blocks of the cards that are left out are `null`. A VTuber's hidden cards are
 * left out the same way, but only when a public copy is rendered, so the stored document stays whole.
 */

/** Every card, in the order the page shows them and `cards` lists them. The order of the `CardId` type. */
export const CARD_ORDER: readonly CardId[] = [
  "cover", "totals", "rhythm", "calendar", "records", "bookends", "series",
  "songs", "platforms", "milestones", "growth", "archetype", "badges", "summary",
];

/** The cards a VTuber can hide: all but the three every recap has. */
export const HIDEABLE_CARDS: readonly CardId[] = CARD_ORDER.filter((id) => id !== "cover" && id !== "totals" && id !== "summary");

/**
 * The blocks that go with a card, and are `null` when the card is not in the document. The cover reads
 * `channel`, `period` and `coverage`, and the totals and summary cards their own blocks: those three
 * cards are never left out, so there is nothing to clear.
 */
const BLOCKS_OF: Record<CardId, Partial<RecapDocument>> = {
  cover: {}, totals: {}, summary: {},
  rhythm: { rhythm: null },
  calendar: { calendar: null },
  records: { records: null },
  bookends: { first: null, last: null },
  series: { content: null },
  songs: { songs: null },
  platforms: { platforms: null },
  milestones: { milestones: null, lifetime: null },
  growth: { growth: null },
  archetype: { archetype: null },
  badges: { badges: null },
};

/**
 * The card whose block a badge copies its values from, or null for a badge that copies the totals,
 * which cannot be hidden, or nothing at all. A badge is as much data of its card as the block is, so
 * the public copy of a document loses it when its card is hidden. Every badge has to be listed here:
 * a new one will not compile until someone has said where its values come from.
 */
const SOURCE_CARD_OF_BADGE: Record<BadgeId, CardId | null> = {
  hours: null,                    // the totals' minutes
  activeDays: null,               // the totals' active days
  streak: "calendar",             // the calendar's streak: its days, from and to
  marathon: "records",            // the longest session's minutes
  karaoke: null,                  // the totals' karaoke sessions
  dualPlatform: null,             // the totals' sessions on each platform
  anniversary: "milestones",      // a milestone entry's years and date
  newYear: null,                  // a session across New Year, with no value of its own
  debut: "milestones",            // a milestone entry's date
  lifetimeSessions: "milestones", // a threshold the lifetime block lists as crossed
  lifetimeHours: "milestones",    // a threshold the lifetime block lists as crossed
};

export interface MetricsContext {
  /** The last date with data, a Taipei date: the day of the run. A period's archetype is judged up to it. */
  cutoffDate: string;
  overrides: RecapOverrides;
}

/** What one channel's whole history gives every period, worked out once. */
interface History {
  input: ChannelRecapInput;
  ctx: MetricsContext;
  /** Every session the channel has had, in start order. Not empty. */
  all: RecapSession[];
  firstSessionDate: string;
  premieres: RecapRecord[];
  anomalies: RecapRecord[];
}

function metricsOf(target: PeriodTarget, history: History): RecapMetrics | null {
  const { input, ctx, all } = history;
  const p = target.period;
  const ps = sessionsBetween(all, p.from, p.to);
  const first = ps[0];
  const last = ps.at(-1);
  // A period with no session has no document. This check also keeps rhythmOf, calendarOf and
  // recordsOf, which throw on no sessions, from ever seeing an empty period.
  if (!first || !last) return null;

  const startsInPeriod = (record: RecapRecord): boolean => {
    const date = taipeiDate(record.startMs);
    return date >= p.from && date <= p.to;
  };
  const override = ctx.overrides.channels.get(input.channelId);
  const karaoke = ps.filter(isKaraokeSession).length;

  // The window is judged from the clipped Twitch coverage, not the raw consent date: a consent
  // dated after the period ends has no coverage in it, and must not leave a window that ends before it starts.
  const coverage = coverageOf(input, p, history.firstSessionDate);
  const window = archetypeWindow(p, ctx.cutoffDate, history.firstSessionDate, coverage.twitch?.from ?? null);

  const totals = totalsOf(ps, history.premieres.filter(startsInPeriod).length, karaoke);
  const calendar = calendarOf(ps, p);
  const records = recordsOf(ps);
  const milestones = milestonesOf(input, p, ps);
  const lifetime = lifetimeOf(all, p);
  const isYear = p.kind === "year";

  return {
    target,
    coverage,
    totals,
    rhythm: rhythmOf(ps),
    calendar,
    records,
    first: streamRef(first),
    last: streamRef(last),
    content: { series: seriesOf(ps, input.title, override?.excludeSeriesTags ?? []), ...twitchCategoriesOf(ps, input.categoryChanges) },
    platforms: platformsOf(ps, window),
    milestones,
    lifetime,
    // The karaoke flavor is the share of the whole period's sessions, though the labels read the window's.
    archetype: isYear ? archetypeOf(sessionsBetween(ps, window.from, window.to), window, karaoke / ps.length, override) : null,
    badges: isYear
      ? badgesOf({ totals, streak: calendar.streak, longestMinutes: records.longest.minutes, milestones, lifetime, newYear: crossesNewYear(ps, p) })
      : [],
    anomalies: history.anomalies.filter(startsInPeriod).map((record) => record.id),
  };
}

/**
 * Every block of every target's recap, before the card conditions. A target maps to `null` when the
 * channel has no session that started in its period. Records are classified and merged once, over the
 * whole history, so a session that crosses a period boundary belongs to the period it started in.
 */
export function computeChannelMetrics(
  input: ChannelRecapInput,
  targets: PeriodTarget[],
  ctx: MetricsContext,
): Map<string, RecapMetrics | null> {
  const classified = classifyAll(input.records, ctx.overrides);
  const all = buildSessions(classified.live);
  const firstSession = all[0];
  const history: History | null = firstSession
    ? { input, ctx, all, firstSessionDate: taipeiDate(firstSession.startMs), premieres: classified.premieres, anomalies: classified.anomalies }
    : null;
  return new Map(targets.map((target): [string, RecapMetrics | null] => [target.period.id, history && metricsOf(target, history)]));
}

/** The cards a period's recap lists (§6.3, §6.8), as a set. `songs` and `growth` are phase 2 and never listed. */
function cardsShown(metrics: RecapMetrics): Set<CardId> {
  const { sessions } = metrics.totals;
  const { year, month } = RECAP_RULES.cards;
  const shown = new Set<CardId>(["cover", "totals", "bookends", "summary"]);

  if (metrics.target.period.kind === "month") {
    shown.add("calendar");
    if (sessions >= month.records) shown.add("records");
    return shown;
  }

  if (sessions >= year.rhythm) shown.add("rhythm");
  if (sessions >= year.calendar) shown.add("calendar");
  if (sessions >= year.records) shown.add("records");
  if (metrics.content.series.length > 0 || metrics.content.twitchCategories.length > 0) shown.add("series");
  if (metrics.platforms.youtube.sessions >= year.platformsEach && metrics.platforms.twitch.sessions >= year.platformsEach) shown.add("platforms");
  // A debut or anniversary counts even when nobody streamed that day (its stream is null), and so does a crossed threshold.
  if (metrics.milestones.length > 0 || metrics.lifetime.crossed.length > 0) shown.add("milestones");
  if (metrics.archetype !== null) shown.add("archetype");
  if (metrics.badges.length > 0) shown.add("badges");
  return shown;
}

/** A month's highlight: its debut or anniversary, else the last threshold it crossed. A year has none. */
function highlightOf(metrics: RecapMetrics): Highlight | null {
  if (metrics.target.period.kind === "year") return null;
  const entry = metrics.milestones[0];
  if (entry) return entry;
  const crossed = metrics.lifetime.crossed.at(-1);
  return crossed ? { type: "crossed", ...crossed } : null;
}

/** `https://www.twitch.tv/<login>`, only for a channel that has a login and consented to Twitch history. */
function twitchUrlOf({ login, coveredFrom }: ChannelRecapInput["twitch"]): string | null {
  return login && coveredFrom !== null ? `https://www.twitch.tv/${login}` : null;
}

/**
 * The document without the cards in `removed`: they are no longer in `cards`, and the blocks that go
 * with them are `null`. The summary is not touched: what it repeats from a card is the caller's to clear.
 */
function withoutCards(document: RecapDocument, removed: ReadonlySet<CardId>): RecapDocument {
  let result: RecapDocument = { ...document, cards: document.cards.filter((id) => !removed.has(id)) };
  for (const id of removed) result = { ...result, ...BLOCKS_OF[id] };
  return result;
}

/**
 * One period's recap document. Every card whose condition fails is left out of `cards` and its
 * blocks are `null`. The summary always carries the longest session and, for a month, the highlight,
 * whether or not the cards they come from are shown.
 */
export function assembleDocument(metrics: RecapMetrics, input: ChannelRecapInput, generatedAt: string): RecapDocument {
  const { period, state } = metrics.target;
  const everything: RecapDocument = {
    version: "1.0.0",
    generated_at: generatedAt,
    period: { ...period, tz: "Asia/Taipei", state },
    channel: {
      id: input.channelId,
      name: input.title,
      avatar: input.avatar,
      group: input.group,
      displayName: input.displayName,
      twitchUrl: twitchUrlOf(input.twitch),
    },
    cards: [...CARD_ORDER],
    coverage: metrics.coverage,
    totals: metrics.totals,
    rhythm: metrics.rhythm,
    calendar: metrics.calendar,
    records: metrics.records,
    first: metrics.first,
    last: metrics.last,
    content: metrics.content,
    songs: null,
    platforms: metrics.platforms,
    milestones: metrics.milestones,
    lifetime: metrics.lifetime,
    growth: null,
    archetype: metrics.archetype,
    badges: metrics.badges,
    summary: { longest: metrics.records.longest, highlight: highlightOf(metrics) },
  };
  const shown = cardsShown(metrics);
  return withoutCards(everything, new Set(CARD_ORDER.filter((id) => !shown.has(id))));
}

interface ChannelDocument {
  document: RecapDocument;
  /** The ids of the records the rules could not place, for the operator to check. */
  anomalies: string[];
}

/** `computeChannelMetrics`, each period's metrics turned into its document. */
export function computeChannelDocuments(
  input: ChannelRecapInput,
  targets: PeriodTarget[],
  ctx: MetricsContext & { generatedAt: string },
): Map<string, ChannelDocument | null> {
  const documents = new Map<string, ChannelDocument | null>();
  for (const [periodId, metrics] of computeChannelMetrics(input, targets, ctx)) {
    documents.set(periodId, metrics && { document: assembleDocument(metrics, input, ctx.generatedAt), anomalies: metrics.anomalies });
  }
  return documents;
}

/**
 * The copy of a document that goes public. The cards the VTuber hid are left out of `cards` and their
 * blocks are `null`, and so is every value that the rest of the document copies from them:
 * - the summary: the longest session goes with the records card, the highlight with the milestones card;
 * - the badges: those whose values copy a hidden card's block go with that card, the streak with the
 *   calendar, the marathon with the records, and the anniversary, debut and lifetime badges with the
 *   milestones. The others stay, in their order, because they copy the totals, which cannot be hidden,
 *   or nothing. When none is left the badges card is left out too, as when no badge is earned.
 *   A badge whose id is not in that list is dropped, hidden cards or not: nothing says which card it
 *   copies, so it cannot be shown safely.
 *
 * Ids that are not hideable are ignored. The document itself is not changed; the blocks of the copy
 * are shared with it, not copied.
 */
export function renderPublicDocument(document: RecapDocument, hiddenCards: readonly CardId[]): RecapDocument {
  const hidden = new Set(hiddenCards.filter((id) => HIDEABLE_CARDS.includes(id)));
  const badges = document.badges?.filter(({ id }) => {
    // A stored document is cast from JSON, not checked: a badge id this code does not know looks up as undefined.
    const source: CardId | null | undefined = SOURCE_CARD_OF_BADGE[id];
    return source !== undefined && (source === null || !hidden.has(source));
  }) ?? null;
  const removed = badges?.length === 0 ? new Set<CardId>([...hidden, "badges"]) : hidden;
  return {
    ...withoutCards({ ...document, badges }, removed),
    summary: {
      longest: hidden.has("records") ? null : document.summary.longest,
      highlight: hidden.has("milestones") ? null : document.summary.highlight,
    },
  };
}
