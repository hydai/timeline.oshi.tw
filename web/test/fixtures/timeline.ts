// Fictional timeline items for the tests: channels c01, c02 and so on, with no real name, avatar, palette or stream title in them. A start or an
// end is written as an ISO string in Taipei time ("2026-12-15T20:08:00+08:00") and a date as YYYY-MM-DD, so that a test reads as the clock in
// Taipei does. Every factory builds its value from scratch, so a test may change what it gets.
import { DEFAULT_PALETTE } from "@/lib/recap/palette";
import type { Palette } from "@/lib/recap/palette";
import type { MilestoneType, SnapshotChannel, SnapshotStream, TimelineItem } from "@/lib/types";

/** The moment of the mockups: Tuesday 2026-12-15, 20:30 in Taipei. */
export const NOW = Date.parse("2026-12-15T20:30:00+08:00");

/** A channel named for its id, with a handle and nothing else: no avatar, group, nationality, subscriber count or channel title. */
export function channel(id: string, overrides: Partial<SnapshotChannel> = {}): SnapshotChannel {
  return {
    name: id, handle: `@${id}`, avatar: null, group: null, nationality: null, youtube_subs: null, twvtuber_id: null,
    ...overrides,
  };
}

/** What `buildTimeline` (lib/timeline.ts) makes of a time: epoch ms, or 0 when there is none. */
function ms(iso: string | undefined): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** A YouTube stream of the channel, titled after it, with the fields a builder gives it. `start` only names it. */
function stream(id: string, start: string | undefined, fields: Partial<SnapshotStream>): SnapshotStream {
  return {
    videoId: `${id}-${start}`, channelId: id, title: `Stream ${id}`, thumbnail: null, url: `https://example.test/${id}`, platform: "youtube",
    ...fields,
  };
}

/** A stream that is on air from `start`. `extra` overrides any field of the stream, and `actualStart: undefined` makes one with no known start. */
export function live(id: string, start: string, extra: Partial<SnapshotStream> = {}): Extract<TimelineItem, { kind: "live" }> {
  const made = stream(id, start, { actualStart: start, ...extra });
  return { kind: "live", sortAt: ms(made.actualStart), stream: made, channel: channel(id) };
}

/** A stream announced for `start`, or one with no start at all when `start` is undefined. */
export function upcoming(id: string, start: string | undefined, extra: Partial<SnapshotStream> = {}): Extract<TimelineItem, { kind: "upcoming" }> {
  const made = stream(id, start, { ...(start === undefined ? {} : { scheduledStart: start }), ...extra });
  return { kind: "upcoming", sortAt: ms(made.scheduledStart), stream: made, channel: channel(id) };
}

/** A stream that ran from `start` to `end`. */
export function recent(id: string, start: string, end: string, extra: Partial<SnapshotStream> = {}): TimelineItem {
  const made = stream(id, start, { actualStart: start, actualEnd: end, ...extra });
  return { kind: "recent", sortAt: ms(made.actualEnd ?? made.estimatedEnd), stream: made, channel: channel(id) };
}

/** A milestone of the channel on `date`, as YYYY-MM-DD. */
export function milestone(id: string, date: string, type: MilestoneType = "anniversary"): TimelineItem {
  return { kind: "milestone", sortAt: ms(date), milestone: { channelId: id, type, date }, channel: channel(id) };
}

/** The palette of the vivid route: white text on the base. It is the default palette itself. */
export const VIVID: Palette = DEFAULT_PALETTE;
/** The bright route: dark text on a bright base. Written out, not derived, so that a test of `paletteOf` has a value that is not its own. */
export const BRIGHT: Palette = { route: "bright", base: "#EAC93E", onBase: "#292100", light: "#F8F3DE", soft: "#DFCA7D", line: "#D5C174",
  strong: "#5F4F00", ink: "#352B00", deep: "#271F00", accent: "#B3D4FF", bar: "#AC9000", sky: "#191746" }; // paletteOf({ L: 0.86, C: 0.16, h: 95 }, null)
/** The pastel route: dark text on a pale base. Written out for the same reason. */
export const PASTEL: Palette = { route: "pastel", base: "#F1B6DC", onBase: "#391A30", light: "#FBEEF6", soft: "#E6BCD7", line: "#DCB2CD",
  strong: "#763A64", ink: "#3F1E35", deep: "#311228", accent: "#AAE39E", bar: "#AC849E", sky: "#1A1B3B" }; // paletteOf({ L: 0.82, C: 0.06, h: 340 }, null)
