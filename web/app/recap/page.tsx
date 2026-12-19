import type { Metadata } from "next";
import RecapHub from "@/app/components/RecapHub";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { genericRecapMetadata } from "@/lib/recap/metadata";

// The hub carries nobody's numbers, so its link preview is the generic image of the newest published year (UI §8).
export function generateMetadata(): Metadata {
  return genericRecapMetadata("直播回顧｜timeline.oshi.tw", "/recap", readRecapBuildData(), Date.now());
}

export default function RecapHubPage() {
  const data = readRecapBuildData();
  return <RecapHub palettes={data.listedPalettes()} font={data.timelineFont()} />;
}
