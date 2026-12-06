import { z } from "zod";
import type { Cadence, TimeAxis } from "./types";

/** One channel's entry in the overrides file. Every field is optional. */
export interface ChannelOverride {
  displayName?: string;
  archetype?: "off" | { time?: TimeAxis; cadence?: Cadence };
  karaokeFlavor?: boolean;
  excludeSeriesTags?: string[];
}

/**
 * The versioned overrides file, `worker/seed/recap-overrides.json` (data doc §6.11), parsed.
 * Unknown keys are errors, so a typo cannot pass as "no override".
 *
 * ```jsonc
 * {
 *   "excludeVideos": ["<timeline video id>"],               // dropped before classification
 *   "forceKind": { "<video id>": "premiere" | "live" },
 *   "channels": { "UC…": {                                  // key: ^UC[\w-]{22}$
 *     "displayName": "…",
 *     "archetype": "off" | { "time"?: TimeAxis, "cadence"?: Cadence },
 *     "karaokeFlavor": true | false,
 *     "excludeSeriesTags": ["…"] } }
 * }
 * ```
 */
export interface RecapOverrides {
  excludeVideos: Set<string>;
  forceKind: Map<string, "premiere" | "live">;
  channels: Map<string, ChannelOverride>;
}

export const EMPTY_OVERRIDES: RecapOverrides = { excludeVideos: new Set(), forceKind: new Map(), channels: new Map() };

const videoId = z.string().min(1);
const channelId = z.string().regex(/^UC[\w-]{22}$/);
const channelOverride: z.ZodType<ChannelOverride> = z.strictObject({
  displayName: z.string().trim().min(1).optional(),
  archetype: z.union([
    z.literal("off"),
    z.strictObject({
      time: z.enum(["morning", "night", "afternoon", "prime", "allday"]).optional(),
      cadence: z.enum(["high", "steady", "casual"]).optional(),
    }),
  ]).optional(),
  karaokeFlavor: z.boolean().optional(),
  excludeSeriesTags: z.array(z.string().min(1)).optional(),
});
const overridesFile = z.strictObject({
  excludeVideos: z.array(videoId),
  forceKind: z.record(videoId, z.enum(["premiere", "live"])),
  channels: z.record(channelId, channelOverride),
});

/**
 * Parses the contents of the overrides file; throws a `ZodError` that names the bad path.
 * This module must not import the seed file itself: the Node acceptance script imports it too.
 */
export function parseRecapOverrides(raw: unknown): RecapOverrides {
  const file = overridesFile.parse(raw);
  return {
    excludeVideos: new Set(file.excludeVideos),
    forceKind: new Map(Object.entries(file.forceKind)),
    channels: new Map(Object.entries(file.channels)),
  };
}
