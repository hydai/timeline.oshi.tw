// The words for how long a stream has been live and how long until the next one starts (site redesign §13.1): the time on a live card, the status
// sticker of a VTuber page and the line of its big card. They are worked out from the times and the moment alone, so a page that is left open says
// the new time whenever its clock moves on. A day and a time of day are Taipei's, as everywhere on the timeline.
import { describeChannelStatus, startWords } from "./channel-status";
import type { ChannelStatus } from "./channel-status";
import type { TimelineItem } from "./types";

const MINUTE = 60_000;
const HOUR_MINUTES = 60;
/** How many minutes ahead of its start the words count down to a stream: up to this many they say 「還有 30 分開台」, and after it the day and the time. */
const COUNTDOWN_MINUTES = 60;
/** The words for a stream that has been live for less than a minute. They stand alone: no 「已播」 or 「已經播了」 comes before them. */
const JUST_STARTED = "剛開始";

export type Sticker = { tone: "live" | "upcoming"; text: string };

/** The item of a stream that is on air or to come: the only kinds that have a big card, and the only ones that `bigCardWords` takes. */
export type StreamItem = Extract<TimelineItem, { kind: "live" | "upcoming" }>;

/** Whether `iso` is a time. The start of a stream that is on air may be missing, and a start that is not a time is no more known than none. */
function isTime(iso: string | undefined): iso is string {
  return iso !== undefined && !Number.isNaN(Date.parse(iso));
}

/**
 * How long a stream has been live: 「剛開始」 under a minute, 「22 分」, 「1 小時 33 分」, and 「2 小時」 on the hour. The minutes are whole ones,
 * rounded down. A start that is still ahead of the clock has just begun as well: the clock of a page may run a little behind the data's.
 */
export function elapsedWords(startIso: string, nowMs: number): string {
  const minutes = Math.floor((nowMs - Date.parse(startIso)) / MINUTE);
  // Written so that a start that is no time, which makes no number of minutes, reads as just begun too, and never as 「NaN 分」.
  if (!(minutes >= 1)) return JUST_STARTED;
  const hours = Math.floor(minutes / HOUR_MINUTES);
  const rest = minutes % HOUR_MINUTES;
  if (hours === 0) return `${rest} 分`;
  return rest === 0 ? `${hours} 小時` : `${hours} 小時 ${rest} 分`;
}

/** `elapsedWords` with `lead` before it, 「已播 22 分」. A stream that has just begun reads 「剛開始」 alone: there is nothing to lead to. */
function elapsedAfter(lead: string, startIso: string, nowMs: number): string {
  const words = elapsedWords(startIso, nowMs);
  return words === JUST_STARTED ? words : `${lead}${words}`;
}

/** The minutes until `startIso`, rounded up, when they are 1 to 60. A start that is further off, one that has come and one that is no time give null. */
function minutesToGo(startIso: string, nowMs: number): number | null {
  const minutes = Math.ceil((Date.parse(startIso) - nowMs) / MINUTE);
  return minutes >= 1 && minutes <= COUNTDOWN_MINUTES ? minutes : null;
}

/** The time on the card of a live stream: 「已播 22 分」, 「剛開始」, and 「直播中」 when its start is not known. */
export function liveCardTime(startIso: string | undefined, nowMs: number): string {
  return isTime(startIso) ? elapsedAfter("已播 ", startIso, nowMs) : "直播中";
}

/**
 * The sticker of a VTuber page (site redesign §9.3). `liveStart` is the `actualStart` of the newest live stream: with two on air at once the
 * sticker counts from the one that began last. A next stream that starts within the hour is counted down to, and any other is told as
 * `describeChannelStatus` tells it: by its day and time, or 「即將開始」 when its time has come and it has not begun. A next start that is no time has no
 * sticker.
 */
export function statusSticker(status: ChannelStatus | undefined, liveStart: string | undefined, nowMs: number): Sticker | null {
  if (status?.live) return { tone: "live", text: isTime(liveStart) ? `直播中 · ${elapsedWords(liveStart, nowMs)}` : "直播中" };
  const minutes = status?.nextStart ? minutesToGo(status.nextStart, nowMs) : null;
  if (minutes !== null) return { tone: "upcoming", text: `還有 ${minutes} 分開台` };
  return describeChannelStatus(status, nowMs);
}

/**
 * The line and the button of the big card of a VTuber page (site redesign §9.4), for the item of a stream that is on air or to come. A live stream
 * tells when it began and how long ago, 「20:04 開台，已經播了 26 分」, and its button is the way to it; with no start, or one that is no time, it reads
 * 「直播中」. An upcoming one tells its day and its time, 「明天 22:00 開台」, with 「，還有 30 分」 when it starts within the hour, tomorrow's included;
 * its button is the way to wait for it. Both write the start as `startWords` does, the live one without the day. A stream that should have begun has no
 * count to tell, so it reads by its day and time alone. An upcoming stream with no start, or one that is no time, has no line: the page never draws one
 * as its big card.
 */
export function bigCardWords(item: StreamItem, nowMs: number): { line: string; button: "去看直播" | "先去等" } {
  if (item.kind === "live") {
    const start = item.stream.actualStart;
    const words = startWords(start, nowMs, { day: false });
    // `words` is null for a missing start as well: `start === undefined` is here so that the compiler sees `start` as a string below.
    if (start === undefined || words === null) return { line: "直播中", button: "去看直播" };
    return { line: `${words}，${elapsedAfter("已經播了 ", start, nowMs)}`, button: "去看直播" };
  }
  const start = item.stream.scheduledStart;
  const words = startWords(start, nowMs);
  if (start === undefined || words === null) return { line: "", button: "先去等" };
  const minutes = minutesToGo(start, nowMs);
  return { line: minutes === null ? words : `${words}，還有 ${minutes} 分`, button: "先去等" };
}
