// The metadata of the recap pages (UI §5.1, §8). Server only, like build-data.ts, which it reads the name of the VTuber from.
import type { Metadata } from "next";
import { channelProfiles } from "../channel-aliases";
import { SITE_URL } from "../site";
import { recapName, taipeiYear, type RecapBuildData } from "./build-data";
import { SHARE_SIZES } from "./config";
import { GENERIC_OG_FILE, GENERIC_PREVIEW_LINE, buildContext, ogFileFor, ogImagePath } from "./og";
import { periodWords, recapPath } from "./views/context";
import { summaryView } from "./views/labels";

/** What a page says about itself to a search engine and to the places a link is pasted: its title and address, and its preview, which is a large image (UI §8). */
function pageMetadata({ title, description, url, image, alt }: { title: string; description: string; url: string; image: string; alt: string }): Metadata {
  const { width, height } = SHARE_SIZES.landscape;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "zh_TW", siteName: "timeline.oshi.tw", title, description, url, images: [{ url: image, width, height, alt }] },
    // Next gives the card the title, description and image of `openGraph`, which are the ones above.
    twitter: { card: "summary_large_image" },
  };
}

/** What a generic image is described as: the year it names. */
const genericAlt = (year: number): string => `${year} 直播回顧`;

/**
 * The title, address and link preview of the page of a channel's recap of a year. A month recap is `?month=` on its year's page,
 * which the static page cannot tell apart, so it has the year's metadata. The address is the channel's main slug's, however the
 * page was reached.
 *
 * The preview is the channel's own image, with its numbers in the description, once the build has the year's recap of the channel
 * (data §6.9: only after it is published, since a platform keeps a preview a long time). Until then it is the year's generic image
 * and the generic line, which say nothing about the channel.
 */
export function recapMetadata(channelId: string, year: number, data: RecapBuildData): Metadata {
  const profile = channelProfiles[channelId];
  if (!profile) throw new Error(`Unknown channel profile: ${channelId}`);
  const title = `${recapName(data, channelId)}的 ${year} 直播回顧｜timeline.oshi.tw`;
  const url = new URL(recapPath(profile.slug, String(year)), SITE_URL).href;
  const ctx = buildContext(data, String(year), channelId);
  if (!ctx) {
    return pageMetadata({ title, description: GENERIC_PREVIEW_LINE, url, image: ogImagePath(year, GENERIC_OG_FILE), alt: genericAlt(year) });
  }
  // The share text's sentence without its address and hashtag (UI §7.2): 「汐月ミナ的 2026 直播回顧：播了 512 小時、開了 182 場」.
  const view = summaryView(ctx);
  const description = `${view.name}的 ${periodWords(ctx.doc.period).title}${view.shareLine ? `：${view.shareLine}` : ""}`;
  return pageMetadata({ title, description, url, image: ogImagePath(year, ogFileFor(ctx, data.palette(ctx.doc.channel.id))), alt: description });
}

/**
 * The metadata of `/recap` and `/recap/about`, which no VTuber's numbers belong on (UI §8): the generic image of the newest year that has a
 * published recap, or of the year of the build while there is none. The build makes the generic image of every year from the first to the
 * year of the build, so a published year always has one.
 */
export function genericRecapMetadata(title: string, path: string, data: RecapBuildData, nowMs: number): Metadata {
  const published = data.index.periods.filter((period) => period.kind === "year").map((period) => Number(period.id));
  const year = published.length > 0 ? Math.max(...published) : taipeiYear(nowMs);
  return pageMetadata({ title, description: GENERIC_PREVIEW_LINE, url: new URL(path, SITE_URL).href, image: ogImagePath(year, GENERIC_OG_FILE), alt: genericAlt(year) });
}
