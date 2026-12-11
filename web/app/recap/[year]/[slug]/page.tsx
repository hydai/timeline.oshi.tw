import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RecapViewer from "@/app/components/recap/RecapViewer";
import { channelAliases, channelIdFromSlug, channelProfiles } from "@/lib/channel-aliases";
import { buildYears, readRecapBuildData, recapName } from "@/lib/recap/build-data";
import { recapMetadata } from "@/lib/recap/metadata";

// Only the pages `generateStaticParams` names exist (the others are /recap/404, plan decision 20).
export const dynamicParams = false;

/** Every alias of every channel, in every year from the first to the year of the build (plan decision 5). */
export function generateStaticParams(): { year: string; slug: string }[] {
  const slugs = [...channelAliases.keys()];
  return buildYears(Date.now()).flatMap((year) => slugs.map((slug) => ({ year: String(year), slug })));
}

type Props = { params: Promise<{ year: string; slug: string }> };

/** The channel and the year a path names, which are the ones `generateStaticParams` made the page for. */
function parsePath({ year, slug }: { year: string; slug: string }): { channelId: string; year: number } {
  const channelId = channelIdFromSlug(slug);
  if (!channelId || !/^\d{4}$/.test(year)) notFound();
  return { channelId, year: Number(year) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { channelId, year } = parsePath(await params);
  return recapMetadata(channelId, year, readRecapBuildData());
}

export default async function RecapPage({ params }: Props) {
  const { channelId, year } = parsePath(await params);
  const profile = channelProfiles[channelId]!;
  const data = readRecapBuildData();
  return (
    <RecapViewer
      channelId={channelId}
      slug={profile.slug}
      year={year}
      name={recapName(data, channelId)}
      avatar={profile.avatar}
      palette={data.palette(channelId)}
    />
  );
}
