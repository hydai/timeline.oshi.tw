import { RECAP_RULES } from "./config";
import { minutesOf } from "./metrics";
import { channelNameParts, extractTags, isGenericTag, isHashtagList, isKaraokeTitle, normalizeTag } from "./rules";
import type { RecapSession } from "./sessions";
import type { ChannelRecapInput, Content, RecapRecord } from "./types";

/*
 * What a channel's titles and its Twitch observations say it streams (data doc §4.3 and Appendix D):
 * which sessions are karaoke, which shows recur, and what was played on Twitch. Where two things tie,
 * the one that came first wins, so the same input always gives the same document.
 */

/** A karaoke session is one where any record, on either platform, has a karaoke word in its title. */
export function isKaraokeSession(session: RecapSession): boolean {
  return session.records.some((record) => isKaraokeTitle(record.title));
}

/** What `seriesOf` knows about one tag: the sessions it is in, and how often each spelling was the one counted. */
interface Show { sessions: number; spellings: Map<string, number> }

/** The spelling that was counted most. The one added first wins a tie, because a Map keeps its insertion order. */
function mostCounted(spellings: Map<string, number>): string {
  return [...spellings].reduce((best, spelling) => (spelling[1] > best[1] ? spelling : best))[0];
}

/**
 * The channel's recurring shows (招牌節目): bracketed title tags that are in at least
 * `RECAP_RULES.series.minSessions` sessions, the `top` of them by sessions.
 *
 * A tag counts once per session, however many of the session's titles carry it. Tags that are the
 * same once `normalizeTag` has cleaned them, ignoring case, are one show, shown in the cleaned
 * spelling that was counted most. Hashtag lists, generic words, self-introductions, the channel's
 * own name and the `excluded` tags (cleaned the same way) are not shows.
 *
 * A tie in sessions goes to the tag that came first: by session, then by record, then by place in
 * the title. The reference implementation leaves that order to a Python set; here it is fixed.
 */
export function seriesOf(sessions: RecapSession[], channelTitle: string, excluded: readonly string[]): Content["series"] {
  const { whole, parts } = channelNameParts(channelTitle);
  const skipped = new Set(excluded.map((tag) => normalizeTag(tag).toLowerCase()));
  const shows = new Map<string, Show>(); // key: the tag, normalized and lowercased; in order of first appearance

  for (const session of sessions) {
    const seen = new Set<string>();
    for (const record of session.records) {
      for (const raw of extractTags(record.title)) {
        if (isHashtagList(raw)) continue;
        const tag = normalizeTag(raw);
        const key = tag.toLowerCase();
        if (key === "" || seen.has(key) || isGenericTag(tag) || skipped.has(key)) continue;
        if (whole.includes(key) || parts.some((part) => key.includes(part))) continue;
        seen.add(key);
        const show = shows.get(key) ?? { sessions: 0, spellings: new Map<string, number>() };
        show.sessions += 1;
        show.spellings.set(tag, (show.spellings.get(tag) ?? 0) + 1);
        shows.set(key, show);
      }
    }
  }

  return [...shows.values()]
    .filter((show) => show.sessions >= RECAP_RULES.series.minSessions)
    .sort((a, b) => b.sessions - a.sessions) // the sort is stable: equal counts keep their order of first appearance
    .slice(0, RECAP_RULES.series.top)
    .map((show) => ({ tag: mostCounted(show.spellings), sessions: show.sessions }));
}

/**
 * Where one Twitch record's milliseconds went. Each observed category holds until the next
 * observation, the last one until the stream ends, and the first one also holds the time before
 * it. Only the time inside the record counts. A record nobody observed is all in the category it
 * started with. The pieces come in time order, and a piece can have no time.
 */
function categoryPieces(record: RecapRecord, observed: readonly { atMs: number; category: string }[] = []): { category: string; ms: number }[] {
  if (observed.length === 0) return [{ category: record.category ?? "", ms: record.endMs - record.startMs }];
  const inOrder = [...observed].sort((a, b) => a.atMs - b.atMs);
  const within = (atMs: number) => Math.min(record.endMs, Math.max(record.startMs, atMs));
  return inOrder.map(({ category, atMs }, i) => ({
    category,
    ms: within(inOrder[i + 1]?.atMs ?? record.endMs) - (i === 0 ? record.startMs : within(atMs)),
  }));
}

/** A category whose total prints as fewer minutes than this is not listed: a card cannot say "0 minutes". */
const MIN_LISTED_MINUTES = 1;

/**
 * The Twitch categories that took the most time, with the minutes in everything else.
 *
 * Every Twitch record of every session is split by its observed categories; YouTube records have
 * none. A category's `sessions` are the sessions it has time in. The top `categoriesTop` named
 * categories come first, longest first, and a tie goes to the one that got time first.
 *
 * Only a category whose total prints as at least 1 minute is listed. One seen for a few seconds,
 * such as a switch just before the stream ends, would read "0 minutes", so it never takes a slot.
 * Everything that is not listed is `twitchOtherMinutes`: the categories past the top, those that
 * print as 0 minutes, and all the time with no name (never shown as a category). Time is added up
 * in milliseconds, so it is rounded once.
 */
export function twitchCategoriesOf(
  sessions: RecapSession[],
  changes: ChannelRecapInput["categoryChanges"],
): Pick<Content, "twitchCategories" | "twitchOtherMinutes"> {
  const categories = new Map<string, { ms: number; sessions: number }>(); // in order of first time
  for (const session of sessions) {
    const inSession = new Set<string>();
    for (const record of session.records) {
      if (record.platform !== "twitch") continue;
      for (const { category, ms } of categoryPieces(record, changes.get(record.id))) {
        if (ms <= 0) continue;
        const total = categories.get(category) ?? { ms: 0, sessions: 0 };
        total.ms += ms;
        if (!inSession.has(category)) {
          inSession.add(category);
          total.sessions += 1;
        }
        categories.set(category, total);
      }
    }
  }

  // Longest first by the milliseconds, so the order never disagrees with the minutes it prints.
  const listable = [...categories]
    .filter(([name, total]) => name !== "" && minutesOf(total.ms) >= MIN_LISTED_MINUTES)
    .sort((a, b) => b[1].ms - a[1].ms);
  const top = listable.slice(0, RECAP_RULES.categoriesTop);
  const allMs = [...categories.values()].reduce((sum, total) => sum + total.ms, 0);
  const topMs = top.reduce((sum, [, total]) => sum + total.ms, 0);
  return {
    twitchCategories: top.map(([name, total]) => ({ name, sessions: total.sessions, minutes: minutesOf(total.ms) })),
    twitchOtherMinutes: minutesOf(allMs - topMs),
  };
}
