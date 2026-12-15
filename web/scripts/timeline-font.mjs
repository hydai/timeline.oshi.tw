import { join } from "node:path";
import { runTimelineFont } from "./lib/timeline-font.mjs";

// Runs after scripts/recap-build-data.mjs and before `next build` (see the build script in package.json): it cuts Huninn down to the timeline's
// own words and writes the file under public/fonts/, with a manifest in .recap-data/ that lib/recap/build-data.ts reads for the page. The working
// directory is web/. Unlike the step before it, this one never stops the build: whatever goes wrong, the timeline keeps the fonts of the system,
// and the log says why, so the exit code is never a failing one.
const webDir = process.cwd();

try {
  await runTimelineFont({ webDir, dataDir: join(webDir, ".recap-data"), env: process.env });
} catch (error) {
  // runTimelineFont does not reject, so this is for a mistake in it, which is still not for the build to stop on.
  console.error("timeline font failed:", error);
}
