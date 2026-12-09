import { readRecapBuildData } from "@/lib/recap/build-data";
import { withoutChannels } from "@/lib/recap/entries";
import TimelinePage from "./components/TimelinePage";

export default function Home() {
  // The banner reads which year's recap is out and when, and not who is in it, so the page is sent the lists of VTubers empty.
  return <TimelinePage recapIndex={withoutChannels(readRecapBuildData().index)} />;
}
