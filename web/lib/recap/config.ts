// The recap page's own constants: the thresholds and sizes the UI spec leaves to the implementation.
// The Worker's rules (what earns a badge, what counts as a series) are not here: they come in index.json.

/** The first year there is a recap for. Pages are built for every year from here to the build year. */
export const RECAP_FIRST_YEAR = 2026;

/**
 * The host the recap writes its addresses for: a share image shows it (`displayUrl`) and the address of a card starts with it. It is
 * the site's (`SITE_URL` in site.ts), written here again because site.ts imports the channel registry, which every card and the share
 * of every card would then carry into a page that has no use for it. A test holds the two together.
 */
export const SITE_HOST = "timeline.oshi.tw";

/**
 * The rhythm card (UI §6.3) names the typical start time only when it is the start of at least this
 * share of the sessions. Below it the headline uses the busiest hour of `byHour` instead.
 * On the 2026 data, 4 of 43 channels fall back.
 */
export const TYPICAL_START_MIN_SHARE = 0.2;

/**
 * The series card (spec §8.4) stands each book as tall as its number against the tallest's, but never under this share of it, so that
 * its spine has room for a few characters. The number over the book is still its own.
 */
export const BOOK_MIN_HEIGHT = 0.35;

/** The calendar card, the stamp card of a month and the stamp book of a year (spec §7.5, §8.3), names the longest streak on a pill from this many days on. */
export const STREAK_HEADLINE_MIN_DAYS = 3;

/** The platform card (UI §6.9) adds a segment for time live on both platforms when it is at least this share of the minutes. */
export const BOTH_SEGMENT_MIN_SHARE = 0.01;

/**
 * The platform card's bar (spec §8.5) prints a segment's percent inside it from this many percent on. A narrower segment prints nothing,
 * and the bar's name and the table keep its number: 12% of the narrowest bar, a 320 px page's, is 28.8 px, which holds 「12%」 (28 px at 13 px).
 */
export const SEGMENT_LABEL_MIN_PERCENT = 12;

/** The share image sizes in pixels (UI §7.1): a story, a feed post, and the 1200×630 landscape, which is the link preview's size as well. */
export const SHARE_SIZES = {
  story: { width: 1080, height: 1920 },
  post: { width: 1080, height: 1350 },
  landscape: { width: 1200, height: 630 },
} as const;
export type ShareSize = keyof typeof SHARE_SIZES;

/** The hashtag the share text ends with (UI §7.2), such as 「#2026直播回顧」. */
export function recapHashtag(year: number): string {
  return `#${year}直播回顧`;
}

/**
 * What a year's recap covers, as the coverage pill on the hub (UI §9.3) says it. A year has an entry
 * once its wording is decided; the hub shows no pill for one that has none.
 */
export const SITE_COVERAGE: Partial<Record<number, string>> = {
  2026: "YouTube 全年 · Twitch 10/1 起",
};

/**
 * What a year's recap covers while it is published early, counted only to the day its `to` gives (`isPartialYear`), as the coverage pill on the hub
 * says it after where the numbers stop, 「算到 11/30」. Such a year is not whole, so it has no 「全年」 to say: a platform covered from the first day reads
 * that day, 「1/1 起」, as `coverageText` words the cover. A year has an entry once its wording is decided; the pill of one that has none says only where
 * the numbers stop.
 */
export const SITE_COVERAGE_PARTIAL: Partial<Record<number, string>> = {
  2026: "YouTube 1/1 起 · Twitch 10/1 起",
};

/**
 * What a month's recap covers, as the coverage pill on the hub says it (UI §9.3, §10: 「全年」 becomes 「全月」). The monthly recaps
 * begin with 2026-10, which is Twitch's first month, so both platforms cover the whole of every month that has one.
 */
export const SITE_MONTH_COVERAGE = "YouTube 和 Twitch 全月";

/**
 * What a month's title asks for (spec §9.1). The title is picked from these (`monthTitle`) and the about page's list of the titles is
 * written from them (`MONTH_TITLES`), so a threshold is changed here and nowhere else, but for the part of the day that the rules write
 * beside a lateness: 「半夜」 and 「早上」 are literals in title.ts (see its `clockHour`), and a lateness that moved into another part of
 * the day would need its word changed there. A lateness is hours after noon on the day the stream began (`signOffLateness`): 12 is
 * midnight, 14 is 2 at night, 18 is 6 in the morning. `midnightLateness` is also where the night card begins (spec §7.7).
 */
export const TITLE_RULES = {
  streakDays: 14, bothMinutes: 60, ironmanMinutes: 720, weekendShare: 0.6, karaokeShare: 0.4, dawnLateness: 18,
  activeDays: 20, longAverageMinutes: 240, marathonMinutes: 480, nightOwlLateness: 14, dualSessions: 3,
  midnightLateness: 12, karaokeSessions: 3,
} as const;
