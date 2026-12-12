// The view models of the archetype, badges and summary cards (UI §6.12, §6.13 and §6.14), the list of cards a page shows
// (UI §6), and the text a share button posts (UI §7.2). Each view holds every string and chart value its card shows, so the page,
// the share images and the share text cannot disagree. Each view narrows `id` to its own card, so `CardView` is a union that
// narrows on `view.id`, and `cardViews` builds it without a cast.
import { recapHashtag } from "../config";
import { coverageText, displayUrl, formatCount, formatHours1, monthDay, oneDecimal, totalHours, wholeHours } from "../format";
import type { Archetype, Badge, BadgeId, CardId, RecapRulesSnapshot } from "../types";
import { bookendsView, coverView, teaseView, totalsView, type BookendsView, type CoverView, type TeaseView, type TotalsView } from "./basics";
import { milestonesView, platformsView, seriesView, type MilestonesView, type PlatformsView, type SeriesView } from "./content";
import { periodWords, recapPath, type Box, type CardBase, type PeriodWords, type RecapContext } from "./context";
import { crossedOn, highlightView, type HighlightView } from "./highlight";
import {
  longestView, nightView, rhythmView, stampBookView, stampsView,
  type LongestView, type NightView, type RhythmView, type StampBookView, type StampsView,
} from "./time";
import { archetypeName, bandPercents, bandsStreamed, CADENCE_NAMES, TIME_AXIS_NAMES, titleOf, type RecapTitle } from "./title";

/** One band of the day on the archetype's member card: its name, 「黃金時段」, its whole percent, 「57%」, and whether it decided the archetype. */
export interface BandCell { name: string; percent: string; own: boolean }

/**
 * One of the three zones of the cadence track: its name, and where it lies on the track, `start` to `end`, as fractions from 0 at the
 * left end to 1 at the right.
 */
export interface CadenceZone { name: string; start: number; end: number }

/**
 * The weekly average on a track: `position` of the marker on the track, from 0 to 1, and the three zones that cut the track (UI §6.12).
 * The card draws what it is given and no more: the member card (spec §8.7) draws the zones with their names and the marker, and has the
 * weekly average in its field over the track and the thresholds on the about page that it links to.
 */
export interface CadencePanel { position: number; zones: CadenceZone[] }

/**
 * The archetype as a member card (spec §8.7): the lead into it and the headline, the archetype by its two axes, 「黃金時段 × 穩定」, and the card, dated
 * as the period is, with the VTuber's name and avatar, its two fields, the four bands of the day and the cadence's track. Under the card the page says
 * which stretch was looked at and links to how the archetype is told; a share image carries the facts alone.
 */
export interface ArchetypeView extends CardBase {
  id: "archetype";
  /** The lead into the headline: 「2026 年，汐月ミナ的直播型態是」. */
  lead: string;
  /** The card's title bar, 「汐月ミナ 型態卡」, and its date, 「2026」. */
  title: string;
  stamp: string;
  /** The VTuber's display name, whose width sets the lead's size and the title's (nameTier), and the avatar, or null for a channel that has none. */
  name: string;
  avatar: string | null;
  /** The card's two fields: the band of the day, 「黃金時段」 or 「全天候」, and the cadence with the weekly average, 「穩定 · 每週 4.1 場」. */
  time: string;
  cadence: string;
  /** The four bands in the order of the day, 晨間, 午後, 黃金時段 and 深夜, with whole percents that add up to 100. */
  bands: BandCell[];
  /**
   * What the card says under the bands of a channel that no band decided, 全天候, which marks none of them: the bands that have streams, and that none
   * stands out (「午後、黃金時段和深夜都有播，沒有特別集中在哪一段」), or only 「只在深夜播」 for one band that has all of the day; null for any other.
   * The clause 「沒有特別集中在哪一段」 claims that no band reached its threshold, which is what 全天候 means by the rule. A note of several bands from an
   * archetype that is not overridden always has it, as the rule judged so on the shares before they were rounded. An overridden archetype has it only when no
   * band's written share reaches its threshold, and names the bands alone otherwise (「黃金時段和深夜都有播」), so that no overridden card says that none
   * stands out beside a band that is at its threshold or over it.
   */
  alldayNote: string | null;
  /** The cadence's track, cut at the document's own thresholds. */
  track: CadencePanel;
  /** The sticker of a channel that sings in most of its streams, or null. */
  flavor: "歌回系" | null;
  /** Which stretch was looked at, and the link to how the archetype is told: the page's alone. */
  window: string;
  footer: string;
  aboutHref: string;
}

/**
 * All four bands of the day, in the order that the member card lays them out, two by two: whole percents that add up to 100, the way the platform
 * bar's do, from the thousandths the Worker wrote (`bandPercents`, which the note under them reads as well), and the band that decided the archetype
 * marked as its own. A channel that no band decided, 全天候, has no such band, so none is marked.
 */
function bandCells(archetype: Archetype): BandCell[] {
  return bandPercents(archetype).map(({ band, percent }) => ({ name: TIME_AXIS_NAMES[band], percent: `${percent}%`, own: band === archetype.time }));
}

/**
 * Whether some band's share, as the Worker wrote it (`evidence.shares`), reaches that band's threshold in the rules the archetype was judged under
 * (`rules.time`): it is at the threshold or over it, which is what the rule counts as reaching it.
 */
function someBandReachesItsThreshold({ evidence, rules }: Archetype): boolean {
  const { shares } = evidence;
  const { morning, afternoon, prime, night } = rules.time;
  return shares.morning >= morning || shares.afternoon >= afternoon || shares.prime >= prime || shares.night >= night;
}

/**
 * The note under the bands of a channel that no band decided, 全天候, or null for any other: the bands that have streams (`bandsStreamed`), and that none
 * stands out, 「午後、黃金時段和深夜都有播，沒有特別集中在哪一段」. One band that has all of the day is said alone, 「只在深夜播」: all of it is there.
 *
 * The clause 「沒有特別集中在哪一段」 claims that no band reached its threshold, which is what 全天候 means by the rule. A note of several bands from an archetype
 * that is not overridden always has it: the rule judged so, on the shares before the Worker rounded them to thousandths, so a written share can be at its
 * threshold where the share judged was a hair under it. An overridden archetype can be 全天候 whatever its shares are, so it has the clause only when no band's
 * written share reaches its threshold (`someBandReachesItsThreshold`), and names the bands alone when one does (「黃金時段和深夜都有播」): no overridden card says
 * that none stands out beside a band that is at its threshold or over it.
 */
function alldayNoteOf(archetype: Archetype): string | null {
  if (archetype.time !== "allday") return null;
  const { clause, several } = bandsStreamed(archetype);
  const standsOut = archetype.overridden && someBandReachesItsThreshold(archetype);
  return several && !standsOut ? `${clause}，沒有特別集中在哪一段` : clause;
}

/** The cadence's track runs from no sessions a week to this many; a channel past it sits at its end. */
const TRACK_SESSIONS_PER_WEEK = 7;

/** Where a weekly average lies on the track, from 0 at the left end to 1 at the right: one past either end is held to it. */
const alongTrack = (sessionsPerWeek: number): number =>
  Math.min(Math.max(sessionsPerWeek, 0), TRACK_SESSIONS_PER_WEEK) / TRACK_SESSIONS_PER_WEEK;

/**
 * Three zones cut at the document's own thresholds: under `steady` is 隨性, from `steady` to `high` is 穩定, and from `high` on is
 * 高頻, which runs to the end of the track. The marker is where the weekly average is. Every place on the track is worked out here,
 * from the one length above, so that the card divides nothing and the zones and the marker cannot disagree.
 */
function cadencePanel({ evidence, rules }: Archetype): CadencePanel {
  const { steady, high } = rules.cadence;
  const steadyAt = alongTrack(steady);
  // A rule whose `high` is under its `steady` would give a zone of negative length: it has none instead.
  const highAt = Math.max(alongTrack(high), steadyAt);
  return {
    position: alongTrack(evidence.sessionsPerWeek),
    zones: [
      { name: CADENCE_NAMES.casual, start: 0, end: steadyAt },
      { name: CADENCE_NAMES.steady, start: steadyAt, end: highAt },
      { name: CADENCE_NAMES.high, start: highAt, end: 1 },
    ],
  };
}

/**
 * Which stretch the archetype was judged on (UI §6.12, data §6.4). One that starts with the period is the whole period, even
 * where Twitch's data starts with it too. One that starts where Twitch's data does is the part where both platforms have
 * data. Any other starts for some other reason, such as the channel's first stream, and Twitch is not blamed for it.
 */
function windowSentence({ window: stretch }: Archetype, ctx: RecapContext): string {
  const { doc } = ctx;
  if (stretch.from === doc.period.from) return `看的是${periodWords(doc.period).span}所有的直播。`;
  const range = `${monthDay(stretch.from)} 到 ${monthDay(stretch.to)}`;
  return stretch.from === doc.coverage.twitch?.from ? `看的是 ${range} 的直播，這段期間兩個平台都有資料。` : `看的是 ${range} 的直播。`;
}

export function archetypeView(ctx: RecapContext): ArchetypeView {
  const { archetype, channel, period } = ctx.doc;
  if (!archetype) throw new Error("recap card archetype has no data");
  const headline = archetypeName(archetype);
  const words = periodWords(period);
  const name = channel.displayName;
  return {
    id: "archetype", label: "型態", headline, shareLine: headline,
    lead: `${words.when}，${name}的直播型態是`,
    title: `${name} 型態卡`, stamp: words.dotted, name, avatar: channel.avatar,
    time: TIME_AXIS_NAMES[archetype.time],
    // The name of the cadence is the archetype's own, which the Worker decided (the review of Task 14, I-2): the average only says how often.
    cadence: `${CADENCE_NAMES[archetype.cadence]} · 每週 ${oneDecimal(archetype.evidence.sessionsPerWeek)} 場`,
    bands: bandCells(archetype),
    alldayNote: alldayNoteOf(archetype),
    track: cadencePanel(archetype),
    flavor: archetype.flavor === "karaoke" ? "歌回系" : null,
    window: windowSentence(archetype, ctx),
    footer: "怎麼分的，統計方式裡有寫。",
    aboutHref: "/recap/about#archetype",
  };
}

/**
 * What a badge's face says: the number of its name over its unit, 「500」「小時」, or for the three badges whose name has no number a word alone,
 * 「雙平台」, 「跨年」 or 「出道」. A face has one or the other: the number and the unit, or the word.
 */
export interface BadgeFace { value: string | null; unit: string | null; word: string | null }

/** A badge: its name, the sentence of what the channel did for it, and its face. The about page (RecapRules) reads its name and sentence alone. */
export interface BadgeItem { id: BadgeId; name: string; description: string; face: BadgeFace }

export interface BadgesView extends CardBase {
  id: "badges";
  /** Who the card is about, which the lead carries (NameLead). */
  name: string;
  /** When and who: 「2026 年，汐月ミナ」. The headline says how many: 「拿到 6 個成就」. */
  lead: string;
  /** How many badges a row has: three, or four from FOUR_COLUMNS_FROM badges on (spec §8.8). */
  columns: 3 | 4;
  /** Whether the card says what each badge was for under its name: a row of three does, and a row of four has the names alone, the page listing the rest. */
  described: boolean;
  items: BadgeItem[];
  footer: string;
  aboutHref: string;
}

/**
 * A badge's name and the sentence under it (UI §6.13). A badge earned by reaching a count is named by the threshold of its
 * tier: the `tier`th of the period's rules, which count from 1. A tier those rules do not reach is named by the count itself,
 * so a name is never empty. The lifetime badges keep the threshold they crossed in `value`, and the debut, the anniversary
 * and the lifetime badges keep the day in `from`. A marathon's `value` is minutes, the length of the longest stream.
 */
function badgeText(badge: Badge, rules: RecapRulesSnapshot, words: PeriodWords): [name: string, description: string] {
  const value = badge.value ?? 0;
  const day = monthDay(badge.from ?? "");
  const threshold = (thresholds: readonly number[]): string => tierThreshold(badge, thresholds);
  switch (badge.id) {
    case "hours": return [`${threshold(rules.badges.hours)} 小時`, `${words.span}播了 ${formatCount(value)} 小時`];
    case "activeDays": return [`開台 ${threshold(rules.badges.activeDays)} 天`, `${words.span}有 ${formatCount(value)} 天開台`];
    case "streak": return [`連續 ${threshold(rules.badges.streak)} 天`, `${day} 到 ${monthDay(badge.to ?? "")} 天天開台`];
    case "marathon": return [`${formatCount(rules.badges.marathonHours)} 小時耐久`, `最長一場 ${formatHours1(value)} 小時`];
    case "karaoke": return [`歌回 ${threshold(rules.badges.karaoke)} 場`, `${words.span}開了 ${formatCount(value)} 場歌回`];
    case "dualPlatform": return ["雙平台", `YouTube 和 Twitch 都播了 ${formatCount(rules.badges.dualPlatformSessions)} 場以上`];
    case "anniversary": return ["週年台", `${day} 出道 ${value} 週年那天有開台`];
    case "newYear": return ["跨年直播", "跨年那一刻正在播"];
    case "debut": return ["出道的一年", `${day} 出道`];
    case "lifetimeSessions": return [`累計 ${formatCount(value)} 場`, crossedOn("sessions", value, badge.from ?? "")];
    case "lifetimeHours": return [`累計 ${formatCount(value)} 小時`, crossedOn("hours", value, badge.from ?? "")];
  }
}

/** The threshold of a badge's tier in `thresholds`, or what the channel did where the rules list no such tier: a name or a face never lacks its number. */
function tierThreshold(badge: Badge, thresholds: readonly number[]): string {
  return formatCount(thresholds[badge.tier - 1] ?? badge.value ?? 0);
}

const counted = (value: string, unit: string): BadgeFace => ({ value, unit, word: null });
const worded = (word: string): BadgeFace => ({ value: null, unit: null, word });

/**
 * A badge's face: the number its name has, over the unit. A badge earned by reaching a count has its tier's threshold, as its name does, and the
 * marathon the hours of the rules; the anniversary has its years, and the lifetime badges the threshold they crossed (`value`). The dual platform, the
 * new year and the debut have no number, and their faces are a word.
 */
function badgeFace(badge: Badge, rules: RecapRulesSnapshot): BadgeFace {
  const value = badge.value ?? 0;
  switch (badge.id) {
    case "hours": return counted(tierThreshold(badge, rules.badges.hours), "小時");
    case "activeDays": return counted(tierThreshold(badge, rules.badges.activeDays), "天");
    case "streak": return counted(tierThreshold(badge, rules.badges.streak), "天");
    case "marathon": return counted(formatCount(rules.badges.marathonHours), "小時");
    case "karaoke": return counted(tierThreshold(badge, rules.badges.karaoke), "場");
    case "dualPlatform": return worded("雙平台");
    case "anniversary": return counted(String(value), "週年");
    case "newYear": return worded("跨年");
    case "debut": return worded("出道");
    case "lifetimeSessions": return counted(formatCount(value), "場");
    case "lifetimeHours": return counted(formatCount(value), "小時");
  }
}

export function badgeItem(badge: Badge, rules: RecapRulesSnapshot, words: PeriodWords): BadgeItem {
  const [name, description] = badgeText(badge, rules, words);
  return { id: badge.id, name, description, face: badgeFace(badge, rules) };
}

/** The kinds of badge this page has words for. The compiler holds it to `BadgeId`, so a kind added there must be named in `badgeText` and listed here. */
const KNOWN_BADGES: Record<BadgeId, true> = {
  hours: true, activeDays: true, streak: true, marathon: true, karaoke: true, dualPlatform: true, anniversary: true, newYear: true,
  debut: true, lifetimeSessions: true, lifetimeHours: true,
};

/**
 * The ids of the badges the page can name, in a set of plain strings: a name an object has of its own, such as `constructor`, is no
 * badge. A badge of any other id, from a Worker newer than the page, has no name to give, and is left out as a card of a kind the page
 * does not draw is (`cardViews`), instead of bringing down every card of the recap.
 */
const KNOWN_BADGE_IDS: ReadonlySet<string> = new Set(Object.keys(KNOWN_BADGES));

/**
 * The badges the document holds that the page knows, in its order, named by the rules the period was computed under. A document whose
 * badges are all of kinds it does not know has none, as a document with an empty list has.
 */
function badgeItems({ doc, period }: RecapContext): BadgeItem[] {
  const words = periodWords(doc.period);
  return (doc.badges ?? []).filter((badge) => KNOWN_BADGE_IDS.has(badge.id)).map((badge) => badgeItem(badge, period.rules, words));
}

/** From this many badges on, they are four to a row, with their names alone (spec §8.8). */
const FOUR_COLUMNS_FROM = 7;

export function badgesView(ctx: RecapContext): BadgesView {
  const items = badgeItems(ctx);
  if (items.length === 0) throw new Error("recap card badges has no data");
  const headline = `拿到 ${items.length} 個成就`;
  const name = ctx.doc.channel.displayName;
  const columns = items.length >= FOUR_COLUMNS_FROM ? 4 : 3;
  return {
    id: "badges", label: "成就", headline, shareLine: headline, name, lead: `${periodWords(ctx.doc.period).when}，${name}`,
    columns, described: columns === 3, items,
    footer: "每個成就怎麼拿，統計方式裡有寫。",
    aboutHref: "/recap/about#badges",
  };
}

/**
 * The collector's card (spec §7.10), which closes the deck of a month and of a year, and is the share image of the period in three sizes (spec §11).
 * It has the number of the card and its period, the VTuber's name, the title of the period and what earned it, the three numbers, and the
 * address and the note on them. The photo is the avatar.
 *
 * `hours`, `boxes`, `archetype`, `coverage` and `footnote` are not the card's. They are what the link preview of the year reads (OgImages.tsx,
 * landscapePills, landscapeHeadline), and stay as they were until release 2 draws that image again (plan P11): og.test.ts holds the preview to
 * them, and the name of its file is a hash of this view.
 */
export interface SummaryView extends CardBase {
  id: "summary"; avatar: string | null; name: string;
  /** The number of the card, which its photo carries: 「No.2026-11」, 「No.2026」. */
  no: string;
  /**
   * The period the card is of, with its year written out: 「2026 年 11 月」, a year's 「2026 年」. The landscape names it over its hours, where the
   * address and the note alone said which month it was.
   */
  period: string;
  /** What the title is the title of, and so what leads into it: 「11 月的稱號」, 「2026 年的稱號」. A card with no title does not draw it. */
  titleLabel: string;
  /**
   * The title of the period and what earned it (spec §9.1, §9.2), or null: a month that earns none, and a year with no archetype that is not
   * the year of the debut.
   */
  title: RecapTitle | null;
  /**
   * The numbers of the card, in the order it draws them: the hours, the streams, and the longest stream where there is one. The longest stream is
   * the summary's own block, which the Worker keeps for any month with a stream, with the records card shown or not: it is null only when the VTuber
   * hid the records card (R16).
   */
  stats: Box[];
  /**
   * The streams and the longest stream on one line, as the landscape share image and the year's link preview write them under the hours:
   * 「182 場直播 · 最長 11.6 小時」, and 「18 場直播」 alone where there is no longest stream.
   */
  more: string;
  url: string;
  /**
   * The note at the foot of a share image, in one line (plan P6): the numbers are not the platforms' own, where they stop, and what they
   * cover, as the cover's pill says it: 「非官方統計 · 算到 11/30 · YouTube 和 Twitch 全月」. The title of the image has the year, so the
   * day is the day alone; `footnote` keeps the full date for the link preview.
   */
  note: string;
  hours: string; boxes: Box[]; archetype: string | null; coverage: string; footnote: string;
}

/**
 * The period in one card, which is also the share image (UI §6.14, spec §7.10). The hours come first, then the streams and the longest of them,
 * and the card gives the period its title (`titleOf`: the same rules as the about page, so that the card cannot name a title that they do not give).
 * The hours of the card and of its share line are the totals card's (`totalHours`): whole, or with one decimal where whole hours would print 0 or
 * less than the longest stream beside them. The link preview's fields are written as they were: the whole hours, two boxes under them and a third
 * for a year's longest stream, and the archetype.
 */
export function summaryView(ctx: RecapContext): SummaryView {
  const { doc, slug } = ctx;
  const words = periodWords(doc.period);
  const { longest } = doc.summary;
  const hours = formatCount(wholeHours(doc.totals.minutes));
  const total = totalHours(doc.totals.minutes, longest?.minutes ?? null).text;
  const sessions = formatCount(doc.totals.sessions);
  const stats: Box[] = [{ value: total, label: "小時" }, { value: sessions, label: "場直播" }];
  if (longest) stats.push({ value: formatHours1(longest.minutes), label: "小時的最長一場" });
  const boxes: Box[] = [
    { value: sessions, label: "場直播" },
    { value: formatCount(doc.totals.activeDays), label: "天有開台" },
  ];
  if (!words.isMonth && longest) boxes.push({ value: formatHours1(longest.minutes), label: "小時的最長一場" });
  const coverage = coverageText(doc.coverage, doc.period);
  return {
    id: "summary", label: "收藏卡", headline: `${doc.channel.displayName}的 ${words.name}`,
    shareLine: `播了 ${total} 小時、開了 ${sessions} 場`,
    avatar: doc.channel.avatar,
    name: doc.channel.displayName,
    no: words.no,
    period: words.isMonth ? words.name : words.when,
    titleLabel: `${words.when}的稱號`,
    title: titleOf(ctx),
    stats,
    more: longest ? `${sessions} 場直播 · 最長 ${formatHours1(longest.minutes)} 小時` : `${sessions} 場直播`,
    url: displayUrl(recapPath(slug, doc.period.id)),
    note: `非官方統計 · ${words.cutoffDay} · ${coverage}`,
    hours, boxes,
    archetype: doc.archetype ? archetypeName(doc.archetype) : null,
    coverage,
    footnote: `非官方統計 · ${words.cutoff}`,
  };
}

export type CardView =
  | CoverView | TeaseView | TotalsView | RhythmView | StampBookView | StampsView | LongestView | NightView | BookendsView | HighlightView
  | SeriesView | PlatformsView | MilestonesView | ArchetypeView | BadgesView | SummaryView;

/** A card of the document that the deck draws: all of them but the two of phase 2. */
type BuiltCardId = Exclude<CardId, "songs" | "growth">;

/** The card of one view: the way a card of the document is drawn as itself. */
const single = (build: (ctx: RecapContext) => CardView) => (ctx: RecapContext): CardView[] => [build(ctx)];

/**
 * The views of the records card (spec §7.1): the longest stream, and after it the late night when the latest sign-off was past midnight. A
 * period with no records block has neither. The Worker leaves the card out of the list for a month with fewer than five sessions, and a
 * document that lists it all the same has nothing for it to draw: the deck has no such card, and that is not a document it cannot draw.
 */
function recordsViews(ctx: RecapContext): CardView[] {
  if (ctx.doc.records === null) return [];
  const night = nightView(ctx);
  return night ? [longestView(ctx), night] : [longestView(ctx)];
}

/**
 * The views of the summary card (spec §7.1, §7.9): the highlight of a month, which the document does not list, and right after it the summary.
 * A month with no highlight, and a year, which has its milestones card for it, have the summary alone.
 */
function summaryViews(ctx: RecapContext): CardView[] {
  const highlight = highlightView(ctx);
  return highlight ? [highlight, summaryView(ctx)] : [summaryView(ctx)];
}

/**
 * What each card of the document's list becomes in the deck (spec §7.1): the views that stand where it is, in order. The cover brings the
 * tease right after it, the calendar is the stamp card of a month and the stamp book of a year, the records card is the longest stream and
 * perhaps the late night, the summary is the month's highlight, when it has one, and then the summary, and every other card is its own view.
 * The compiler refuses an id of the document that has no entry.
 */
const EXPAND: { [Id in BuiltCardId]: (ctx: RecapContext) => CardView[] } = {
  cover: (ctx) => [coverView(ctx), teaseView(ctx)],
  totals: single(totalsView), rhythm: single(rhythmView), records: recordsViews,
  calendar: single((ctx) => (periodWords(ctx.doc.period).isMonth ? stampsView(ctx) : stampBookView(ctx))),
  bookends: single(bookendsView), series: single(seriesView), platforms: single(platformsView), milestones: single(milestonesView),
  archetype: single(archetypeView), badges: single(badgesView), summary: summaryViews,
};

/**
 * The expanders by card id, in a map keyed by plain strings: the id of a card this page does not draw (`songs`, `growth`, one
 * from a newer Worker) finds nothing, whatever it is called, which an object's own names such as `constructor` would not.
 */
const EXPAND_OF = new Map<string, (ctx: RecapContext) => CardView[]>(Object.entries(EXPAND));

/**
 * The views of the cards a page shows, in the order of `doc.cards` (UI §6), each card as the views that it expands to (spec §7.1: the
 * cover and then the tease). The cards of phase 2 and any id this page does not know are skipped, so the page counts only the cards it
 * shows. So is the badges card of a document whose badges are all of kinds the page has no words for: it has nothing to show, and one
 * card must not take the others down with it. A card the document lists whose block is null throws: the Worker never lists a card it
 * has no data for, so such a document is not one the page can draw. The records card is the one that does not: it is not drawn when
 * there is no block (`recordsViews`), since the redesign has a month with no records draw the rest of its deck.
 */
export function cardViews(ctx: RecapContext): CardView[] {
  return ctx.doc.cards.flatMap((id) => {
    const expand = EXPAND_OF.get(id);
    if (!expand) return [];
    if (id === "badges" && ctx.doc.badges !== null && badgeItems(ctx).length === 0) return [];
    return expand(ctx);
  });
}

/**
 * What a share button posts (UI §7.2): whose recap it is, the card's share line after a colon when it has one, the address,
 * and the hashtag of the year. The page cannot tell whether the VTuber or a fan is sharing, so the text speaks of the recap.
 */
export function shareText(ctx: RecapContext, view: CardView, url: string): string {
  const { doc } = ctx;
  const line = view.shareLine ? `：${view.shareLine}` : "";
  return `${doc.channel.displayName}的 ${periodWords(doc.period).title}${line} ${url} ${recapHashtag(Number(doc.period.id.slice(0, 4)))}`;
}
