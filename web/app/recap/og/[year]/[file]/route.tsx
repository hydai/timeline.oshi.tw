import type { ReactElement } from "react";
import { ImageResponse } from "next/og";
import { OgGeneric, OgSummary } from "@/app/recap/og/OgImages";
import { buildYears, readRecapBuildData } from "@/lib/recap/build-data";
import { SHARE_SIZES, SITE_COVERAGE } from "@/lib/recap/config";
import { GENERIC_OG_FILE, avatarDataUrl, ogFonts, personalOgFiles, recapOgFonts, requirePersonalOgFiles, textOf } from "@/lib/recap/og";
import { summaryView } from "@/lib/recap/views/labels";

// The link-preview images of the recap pages (UI §8, plan decision 3): static files, `/recap/og/<year>/<file>.png`, drawn at build time
// from the snapshot of the published recaps. A static export has only the files that `generateStaticParams` names.
export const dynamic = "force-static";
export const dynamicParams = false;

/**
 * Every year of the build has the generic image, and every channel the year lists has one of its own, named by what it shows. A year
 * that lists two or more channels and gives none of them an image of its own stops the build (`requirePersonalOgFiles`).
 */
export function generateStaticParams(): { year: string; file: string }[] {
  const data = readRecapBuildData();
  return buildYears(Date.now()).flatMap((year) => [
    { year: String(year), file: GENERIC_OG_FILE },
    ...requirePersonalOgFiles(data, year).map(({ file }) => ({ year: String(year), file })),
  ]);
}

/**
 * The layout of the image a path names, or null when the build names no such image. A channel's image is its collector's card, in the palette
 * the build computed for the channel. The avatar is fetched here, so that the layout is given a picture, or the initial.
 */
async function layoutFor(year: number, file: string): Promise<ReactElement | null> {
  if (file === GENERIC_OG_FILE) return <OgGeneric year={year} coverage={SITE_COVERAGE[year] ?? null} />;
  const personal = personalOgFiles(readRecapBuildData(), year).find((entry) => entry.file === file);
  if (!personal) return null;
  const view = summaryView(personal.ctx);
  return <OgSummary view={view} avatar={await avatarDataUrl(view.avatar)} palette={personal.palette} />;
}

export async function GET(_request: Request, { params }: { params: Promise<{ year: string; file: string }> }): Promise<Response> {
  const { year, file } = await params;
  const layout = /^\d{4}$/.test(year) ? await layoutFor(Number(year), file) : null;
  if (!layout) return new Response("Not found", { status: 404 });
  // The fonts hold the characters of this image and no others: the generic image keeps DM Sans, and a channel's is set as its card is.
  const fonts = file === GENERIC_OG_FILE ? ogFonts : recapOgFonts;
  return new ImageResponse(layout, { ...SHARE_SIZES.landscape, fonts: await fonts(textOf(layout)) });
}
