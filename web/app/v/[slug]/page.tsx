import { notFound } from "next/navigation";
import { channelAliases, channelIdFromSlug, channelProfiles } from "@/lib/channel-aliases";
import { recapNameOf, timelineLooks } from "@/lib/channel-looks";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { withChannelOnly } from "@/lib/recap/entries";
import { channelMetadata } from "@/lib/site";
import TimelinePage from "@/app/components/TimelinePage";

export const dynamicParams = false;

export function generateStaticParams() {
  return [...channelAliases.keys()].map((slug) => ({ slug }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const channelId = channelIdFromSlug((await params).slug);
  if (!channelId) notFound();
  return channelMetadata(channelId);
}

export default async function ChannelAliasPage({ params }: Props) {
  const channelId = channelIdFromSlug((await params).slug);
  if (!channelId) notFound();
  const data = readRecapBuildData();
  // The names of every VTuber go with the page, not only this one's: the reader can pick another from it.
  const looks = timelineLooks(data);
  // The link reads whether this VTuber is in each period and what it calls them, so the page is sent the index with only them in its lists.
  return (
    <TimelinePage
      name={recapNameOf(looks.names, channelId) ?? channelProfiles[channelId]!.name}
      channelId={channelId}
      recapIndex={withChannelOnly(data.index, channelId)}
      looks={looks}
    />
  );
}
