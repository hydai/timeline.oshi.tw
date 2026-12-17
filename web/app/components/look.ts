// The colours that a page of the timeline is painted in: the site's own, which every page that has no VTuber of its own colour has, and the palette of
// a VTuber, which the build computed from their avatar (lib/recap/palette.ts). The page's root says which of the two it is in (`data-look`, see
// TimelinePage), and globals.css turns that into the `--tl-*` tokens that what is drawn on the page reads.
import type { CSSProperties } from "react";
import type { ChannelPalettes } from "@/lib/channel-looks";
import type { Palette } from "@/lib/recap/palette";
import { paletteVars } from "./recap/surfaces";

/**
 * The site's own colours (spec §5.2) as the eleven roles of a palette: what a card has for a VTuber that the build has no palette for, and what the
 * page's root carries when it is in the house look, so that whatever is drawn in the base has a colour there as well. It is on the vivid route, white
 * on a grey-violet base, and passes every check that a palette is held to (a test holds it to them). It is not the default pink palette, which a
 * reader would take for the colour of a VTuber who has none.
 */
export const NEUTRAL_PALETTE: Palette = {
  route: "vivid", base: "#6B6375", onBase: "#FFFFFF", light: "#F7F5F2", soft: "#E6E1D9", line: "#E6E1D9",
  strong: "#4A4255", ink: "#2A2233", deep: "#1D1A38", accent: "#FBBF24", bar: "#6B6375", sky: "#1D1A38",
};

/**
 * The palette that the build listed for a channel, or null when it listed none, when there is no channel, and when the id is something that every object
 * has, such as "constructor". Only the channels of the list count.
 */
export function ownPalette(palettes: ChannelPalettes, channelId: string | null): Palette | null {
  if (channelId === null || !Object.hasOwn(palettes, channelId)) return null;
  return palettes[channelId] ?? null;
}

/** The palette that the build listed for a channel, or the neutral one when it listed none. Only the channels of the list count, never what every object has. */
export function paletteOf(palettes: ChannelPalettes, channelId: string): Palette {
  return ownPalette(palettes, channelId) ?? NEUTRAL_PALETTE;
}

/**
 * The custom properties of a VTuber's look: `paletteVars`, and the two colours of the type filter's count sticker, the one that counts who is live
 * (spec §7.3). It is the base with its own text on the vivid route, where that text on the base is held to 4.5:1. On the bright and the pastel routes the
 * base is a light colour that would carry no small text, so the sticker is the strong colour with white text: the strong colour is held to 7:1 on the
 * light, and white is lighter still.
 */
export function lookVars(palette: Palette): CSSProperties {
  const vivid = palette.route === "vivid";
  return {
    ...paletteVars(palette),
    "--tl-count-bg": vivid ? palette.base : palette.strong,
    "--tl-count-fg": vivid ? palette.onBase : "#FFFFFF",
  } as CSSProperties;
}
