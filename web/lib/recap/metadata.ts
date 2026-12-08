// The metadata of the recap pages (UI §5.1, §8). Server only, like build-data.ts, which it reads the name of the VTuber from.
import type { Metadata } from "next";
import { channelProfiles } from "../channel-aliases";
import { SITE_URL } from "../site";
import { recapName, type RecapBuildData } from "./build-data";
import { recapPath } from "./views/context";

/** What a link to a recap says under its title. It is the line the spec gives the recap pages' previews, so it is not about a VTuber's numbers, which a preview must not carry. */
const DESCRIPTION = "你推這一年播了多久？點進來看看";

/**
 * The title, address and link preview of the page of a channel's recap of a year. A month recap is `?month=` on its year's page,
 * which the static page cannot tell apart, so it has the year's metadata. The address is the channel's main slug's, however the
 * page was reached. Task 16 adds the preview images.
 */
export function recapMetadata(channelId: string, year: number, data: RecapBuildData): Metadata {
  const profile = channelProfiles[channelId];
  if (!profile) throw new Error(`Unknown channel profile: ${channelId}`);
  const title = `${recapName(data, channelId)}的 ${year} 直播回顧｜timeline.oshi.tw`;
  const url = new URL(recapPath(profile.slug, String(year)), SITE_URL).href;
  return {
    title,
    description: DESCRIPTION,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "zh_TW", siteName: "timeline.oshi.tw", title, description: DESCRIPTION, url },
  };
}
