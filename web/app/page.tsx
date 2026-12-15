import { timelineLooks } from "@/lib/channel-looks";
import { readRecapBuildData } from "@/lib/recap/build-data";
import { withoutChannels } from "@/lib/recap/entries";
import TimelinePage from "./components/TimelinePage";

export default function Home() {
  const data = readRecapBuildData();
  // The banner reads which year's recap is out and when, and not who is in it, so the page is sent the lists of VTubers empty. The names of the VTubers
  // come in the looks.
  return <TimelinePage recapIndex={withoutChannels(data.index)} looks={timelineLooks(data)} />;
}
