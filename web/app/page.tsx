import { timelineLooks } from "@/lib/channel-looks";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { withYearChannels } from "@/lib/recap/entries";
import TimelinePage from "./components/TimelinePage";

export default function Home() {
  const data = readRecapBuildData();
  // The banner reads which year's recap is out and when, and draws three of the VTubers of that year, so the page is sent the lists of VTubers of the years and not
  // those of the months. The names of the VTubers come in the looks.
  return <TimelinePage recapIndex={withYearChannels(data.index)} looks={timelineLooks(data)} />;
}
