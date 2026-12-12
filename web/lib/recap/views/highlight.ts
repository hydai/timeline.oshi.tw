// How a highlight is said in a sentence, and the card that draws it. The badges, the summary card and a month's title all say the day a
// threshold was crossed, or a debut or an anniversary, so they say it from here and cannot word it differently; the highlight card of a
// month (spec §7.9) says the same day on a medal.
import { formatCount, monthDay, taipeiClock, taipeiDate } from "../format";
import type { Crossed, Highlight } from "../types";
import { periodWords, streamLink, type CardBase, type RecapContext, type StreamLink } from "./context";

/**
 * 「11/24 是 timeline 上的第 500 場」, 「8/3 在 timeline 上累計到 2,000 小時」: the day a threshold was crossed (decision 11).
 *
 * The `short` wording is a post's, whose caption is one line under its medal (MilestonesCard): a threshold of hours drops 「在 timeline 上」, 「8/3 累計到
 * 2,000 小時」, since its whole words do not fit that line and the box under the medals says 「在 timeline 上累計」. A threshold of streams has one wording.
 */
export const crossedOn = (kind: Crossed["kind"], value: number, date: string, { short = false }: { short?: boolean } = {}): string =>
  kind === "sessions"
    ? `${monthDay(date)} 是 timeline 上的第 ${formatCount(value)} 場`
    : `${monthDay(date)} ${short ? "" : "在 timeline 上"}累計到 ${formatCount(value)} 小時`;

/** A month's highlight in a sentence: its debut or anniversary, or the threshold it crossed (decision 11). `short` asks for crossedOn's short wording, a post's. */
export function highlightText(highlight: Highlight, { short = false }: { short?: boolean } = {}): string {
  switch (highlight.type) {
    case "anniversary": return `${monthDay(highlight.date)} 出道 ${highlight.years} 週年`;
    case "debut": return `${monthDay(highlight.date)} 出道`;
    case "crossed": return crossedOn(highlight.kind, highlight.value, highlight.date, { short });
  }
}

/** The words on a medal, in the three lines it has room for. A kind that has no word for a line leaves it null. */
export interface MedalWords { above: string | null; value: string | null; below: string | null }

export interface HighlightView extends CardBase {
  id: "highlight";
  /** The lead as the lines it breaks into: 「11/24 這場直播，」 and 「是汐月ミナ在 timeline 上的」, or one line for a debut and an anniversary. */
  lead: readonly string[];
  medal: MedalWords;
  /**
   * The channel's avatar and name, for the picture of a stream that has no thumbnail: the share panel puts the avatar that it fetched in place of
   * this address, as it does for the cover, and the initial comes from the name. The lead holds the name whole, each name that heldName holds.
   */
  avatar: string | null;
  name: string;
  /**
   * The stream of the highlight's day: the one that crossed a threshold, and for a debut or an anniversary the one the day had, if it had one.
   * Its picture is the thumbnail, or for a stream that has none, Twitch's among them, the channel's avatar; `began` is empty for a start that cannot be read.
   */
  stream: {
    title: string;
    began: string;
    picture: { src: string | null; kind: "thumbnail" | "avatar" };
    link: StreamLink | null;
  } | null;
}

/** What goes on the medal (spec §7.9): the threshold crossed, the years of an anniversary, or the debut alone. */
function medalOf(highlight: Highlight): MedalWords {
  switch (highlight.type) {
    case "anniversary": return { above: "出道", value: String(highlight.years), below: "週年" };
    case "debut": return { above: "出道", value: null, below: null };
    case "crossed":
      return highlight.kind === "sessions"
        ? { above: "第", value: formatCount(highlight.value), below: "場直播" }
        : { above: null, value: formatCount(highlight.value), below: "小時" };
  }
}

/** The lead (spec §7.9): the day, and whose milestone it is. A threshold is crossed in a stream, so its lead says 「這場直播」; a debut and an anniversary are of the day. */
function leadOf(highlight: Highlight, name: string): string[] {
  const day = monthDay(highlight.date);
  if (highlight.type !== "crossed") return [`${day}，${name}`];
  return [`${day} 這場直播，`, highlight.kind === "sessions" ? `是${name}在 timeline 上的` : `讓${name}在 timeline 上累計到`];
}

/**
 * A month's highlight (spec §7.9): the card is there only when the month has one, and a year has none (a year's milestones are a card of their
 * own, in release 2). The headline is what the medal says, its words joined by spaces; the share line is the sentence the summary says it with.
 */
export function highlightView(ctx: RecapContext): HighlightView | null {
  const { doc } = ctx;
  const { highlight } = doc.summary;
  if (!periodWords(doc.period).isMonth || !highlight) return null;
  const medal = medalOf(highlight);
  const { avatar, displayName: name, twitchUrl } = doc.channel;
  const ref = highlight.stream;
  const date = ref ? taipeiDate(ref.start) : "";
  const thumbnail = ref?.thumbnail || null;
  return {
    id: "highlight", label: "紀念章",
    headline: [medal.above, medal.value, medal.below].filter((part) => part !== null).join(" "),
    shareLine: highlightText(highlight),
    lead: leadOf(highlight, name), medal, avatar, name,
    stream: ref
      ? {
          title: ref.title,
          began: date === "" ? "" : `${monthDay(date)} ${taipeiClock(ref.start)} 開播`,
          picture: thumbnail ? { src: thumbnail, kind: "thumbnail" } : { src: avatar, kind: "avatar" },
          link: streamLink(ref, twitchUrl),
        }
      : null,
  };
}
