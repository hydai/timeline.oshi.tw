// What a timeline page shows a VTuber by: the name their recap gives them and the palette of their colour. The build knows both (lib/recap/build-data.ts)
// and the two server pages hand them to the timeline as props, so that nothing new is fetched in the browser. This file imports no fs, and what it
// takes from the build data is a type: the browser imports it too.
import type { RecapBuildData } from "./recap/build-data";
import type { Palette } from "./recap/palette";
import type { RecapIndex } from "./recap/types";
import type { SnapshotChannel } from "./types";

/** Each channel's recap name, by channel id. Only channels that have one are in it. */
export type ChannelNames = Readonly<Record<string, string>>;
/** Each channel's palette, by channel id. Only channels that have one are in it. */
export type ChannelPalettes = Readonly<Record<string, Palette>>;

/**
 * What the build hands a timeline page. The names and the palettes are plain objects, which is what a server page can send to a client component: an
 * object with no prototype is refused. `font` is the file of the Huninn subset that the build cut for the timeline's own words, such as
 * "/fonts/timeline-huninn-0123456789.woff2", or null when it made none.
 */
export interface TimelineLooks { names: ChannelNames; palettes: ChannelPalettes; font: string | null }

/** A page that is given no looks: every VTuber keeps the name their channel has, none has a palette, and the text is in the fonts of the system. */
export const NO_LOOKS: TimelineLooks = { names: {}, palettes: {}, font: null };

/**
 * Each channel's displayName in the first period of the index that gives it one: the same name `recapName` gives. The index lists the newest period
 * first, so that is the latest recap that names the channel. A period that lists a channel with no name leaves the next one a say, and a channel that
 * no period names is left out.
 */
export function recapNames(index: RecapIndex): ChannelNames {
  const names = new Map<string, string>();
  for (const period of index.periods) {
    for (const { id, displayName } of period.channels) {
      if (displayName && !names.has(id)) names.set(id, displayName);
    }
  }
  return Object.fromEntries(names);
}

/**
 * The recap name that the build listed for a channel, or undefined when it listed none. Only the channels of the list count: the id of a channel is
 * never taken for something that every object has, such as "constructor".
 */
export function recapNameOf(names: ChannelNames, channelId: string): string | undefined {
  return Object.hasOwn(names, channelId) ? names[channelId] : undefined;
}

/**
 * A copy in which a channel with a recap name has it as `name`. Every channel keeps its own name in `channelTitle`, the one that has no recap name
 * as well, so that whatever shows the title can tell when it says the same as the name. It is for the data as it arrives, not for channels it has
 * renamed already, whose title would then be the recap name. The channels it is handed are not changed: they may be the cache's.
 */
export function showNames(channels: Readonly<Record<string, SnapshotChannel>>, names: ChannelNames): Record<string, SnapshotChannel> {
  return Object.fromEntries(Object.entries(channels).map(([id, channel]) => [
    id,
    { ...channel, name: recapNameOf(names, id) ?? channel.name, channelTitle: channel.name },
  ]));
}

/** What the build hands a timeline page. Called by the server pages only; the type import of RecapBuildData keeps fs out of the browser. */
export function timelineLooks(data: RecapBuildData): TimelineLooks {
  return { names: recapNames(data.index), palettes: data.listedPalettes(), font: data.timelineFont() };
}
