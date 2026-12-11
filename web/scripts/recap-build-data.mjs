import { join } from "node:path";
import { runBuildData } from "./lib/recap-build-data.mjs";

// Runs before `next build` (see the build script in package.json) and fills .recap-data/ with the published
// recap data and with every channel's palette. lib/recap/build-data.ts reads the same directory, under the
// working directory, which is web/. A failure sets exit code 1, so that the build stops.
const dir = join(process.cwd(), ".recap-data");

try {
  await runBuildData({ dir, env: process.env });
} catch (error) {
  console.error("recap build data failed:", error);
  process.exitCode = 1;
}
