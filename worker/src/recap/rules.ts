import { RECAP_RULES } from "./config";
import type { RecapRecord } from "./types";

/*
 * The word lists are the reference implementation's regexes (data doc Appendix D), which
 * run under Python 3: there `\w` and `\b` count every Unicode letter and digit as a word
 * character, while JavaScript's own are ASCII-only. So "MV練習" has no boundary after the
 * V in Python, and none here. Every `\b` and `\w` is therefore spelled out, and every
 * regex carries the `u` flag:
 *   `\b` after a word character   ->  (?![\p{L}\p{N}_])
 *   `\b` before a word character  ->  (?<![\p{L}\p{N}_])
 *   `\w`                          ->  [\p{L}\p{N}_]
 */

const PREMIERE_WORDS = /cover|mv(?![\p{L}\p{N}_])|music video|首播|翻唱|歌ってみた|original|原創|オリジナル|shorts|精華|pv(?![\p{L}\p{N}_])|teaser|預告/iu;
const KARAOKE_WORDS = /歌回|歌枠|歌雜|唱歌|歌唱|karaoke|カラオケ|點歌|弾き語り|彈唱|清唱|(?<![\p{L}\p{N}_])sing(?:ing)?(?![\p{L}\p{N}_])/iu;
const MILESTONE_WORDS = /週年|周年|紀念|記念|anniversary|出道|初配信|debut/iu;

/** A bracketed series tag: 1 to 24 code points between 【】 or [] (any pair of the four). */
const TAG = /[【\[]([^】\]]{1,24})[】\]]/gu;
/** A self-introduction such as 新人Vtuber or 台V. */
const DESCRIPTOR_TAG = /^(?:新人|學生|台灣|台|個人勢|個人)?\s*v(?:tuber)?$/iu;
/** Where a channel name breaks into parts: whitespace and / | ｜ ⁄ ・ . - _ · */
const NAME_SPLIT = /[\s\/|｜⁄・.\-_·]+/u;
/** Leading and trailing characters that are neither a letter, a digit nor an underscore. */
const EDGE_NON_WORD = /^[^\p{L}\p{N}_]+|[^\p{L}\p{N}_]+$/gu;

const GENERIC_TAGS: ReadonlySet<string> = new Set([
  "歌回", "歌枠", "歌雜", "雜談", "雑談", "閒聊", "聊天", "突發", "遊戲", "ゲーム", "game", "games", "gaming",
  "asmr", "karaoke", "live", "直播", "配信", "生放送", "初見歡迎", "初見歓迎", "會員限定", "會限", "メン限",
  "新人", "首播", "精華", "shorts", "short", "cover", "mv", "預告", "告知", "公告", "重要告知",
]);

export type RecordKind = "anomaly" | "premiere" | "short" | "live";

/**
 * What one record is. The first match wins: anomaly, then premiere (YouTube only), then
 * short, then live. A `forced` kind from the overrides file wins over every rule.
 */
export function classifyRecord(record: RecapRecord, forced?: "premiere" | "live"): RecordKind {
  if (forced) return forced;
  const minutes = (record.endMs - record.startMs) / 60000;
  if (minutes <= 0 || minutes > RECAP_RULES.anomalyMaxMinutes) return "anomaly";
  if (record.platform === "youtube" && minutes <= RECAP_RULES.premiereMaxMinutes && isPremiereTitle(record.title)) return "premiere";
  if (minutes <= RECAP_RULES.shortMaxMinutes) return "short";
  return "live";
}

export function isPremiereTitle(title: string): boolean {
  return PREMIERE_WORDS.test(title);
}

export function isKaraokeTitle(title: string): boolean {
  return KARAOKE_WORDS.test(title);
}

export function isMilestoneTitle(title: string): boolean {
  return MILESTONE_WORDS.test(title);
}

/** The text inside every bracket pair of a title, in order and not yet normalized. */
export function extractTags(title: string): string[] {
  return Array.from(title.matchAll(TAG), (match) => match[1]!);
}

/** A list of hashtags inside brackets, such as 【#歌回 #雑談】, is not a show name. */
export function isHashtagList(raw: string): boolean {
  return raw.trim().replace(/^#+/u, "").includes("#");
}

/** NFKC, trimmed, without the emoji, symbols or leading `#` around the edges. */
export function normalizeTag(raw: string): string {
  return raw.normalize("NFKC").trim().replace(EDGE_NON_WORD, "");
}

/** A tag that names a kind of stream or a kind of person, not a recurring show. */
export function isGenericTag(tag: string): boolean {
  return GENERIC_TAGS.has(tag.toLowerCase()) || DESCRIPTOR_TAG.test(tag);
}

/** The lowercased channel title, and its parts of 2 or more code points. */
export function channelNameParts(title: string): { whole: string; parts: string[] } {
  const whole = title.toLowerCase();
  return { whole, parts: whole.split(NAME_SPLIT).filter((part) => [...part].length >= 2) };
}
