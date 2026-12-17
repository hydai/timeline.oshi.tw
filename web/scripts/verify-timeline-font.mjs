import { join } from "node:path";
import { checkTimelineFont } from "./lib/timeline-font.mjs";

// Runs last in the build (see the build script in package.json), after the export is made and checked, and reads the pages as a browser gets them.
// scripts/timeline-font.mjs never stops the build, so a build without the network goes out in the fonts of the system, with one line in a long log
// to say so. This ends the build with lines that cannot be missed. It does not stop the build either, since the timeline may fall back to the fonts
// of the system (site redesign §19): whatever it finds, the exit code is not a failing one. The working directory is web/.
const webDir = process.cwd();

try {
  const result = checkTimelineFont(join(webDir, "out"));
  if ("problem" in result) {
    console.warn(`!!! timeline font: NOT SHIPPED (${result.problem})`);
    console.warn("!!! The timeline falls back to the system fonts; the build still exits 0.");
    console.warn("!!! Build again with network access before you deploy.");
  } else {
    console.log(`timeline font: every page preloads ${result.file} (${result.pages} pages)`);
  }
} catch (error) {
  // checkTimelineFont does not throw for a page or a folder that is not there, so this is for one that cannot be read, which is still not for the
  // build to stop on.
  console.error("timeline font check failed:", error);
}
