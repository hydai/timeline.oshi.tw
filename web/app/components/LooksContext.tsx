"use client";

import { createContext, useContext } from "react";
import { NO_LOOKS, type TimelineLooks } from "@/lib/channel-looks";
import type { Palette } from "@/lib/recap/palette";
import { paletteOf } from "./look";

/**
 * What the build knows of how each VTuber is shown, which the page gives to all that it draws: a card asks for the palette of its VTuber instead of
 * being handed it through every list on the way. A page that was given no looks has `NO_LOOKS`, so that a card drawn alone gets the neutral palette.
 */
export const LooksContext = createContext<TimelineLooks>(NO_LOOKS);

/** The palette of a channel: the one that the build listed for it, or the neutral one. */
export function useChannelPalette(channelId: string): Palette {
  return paletteOf(useContext(LooksContext).palettes, channelId);
}
