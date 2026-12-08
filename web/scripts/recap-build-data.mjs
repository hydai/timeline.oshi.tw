import { join } from "node:path";
import { resolveRecapBase, snapshotRecapData, writeEmptyRecapSnapshot } from "./lib/recap-build-data.mjs";

// Runs before `next build` (see the build script in package.json) and fills .recap-data/ with the published
// recap data. lib/recap/build-data.ts reads the same directory, under the working directory, which is web/.
// A failure sets exit code 1, so that the build stops.
const dir = join(process.cwd(), ".recap-data");

try {
  const base = resolveRecapBase(process.env);
  if (base === null) {
    await writeEmptyRecapSnapshot(dir);
    console.log(
      `recap build data: NEXT_PUBLIC_SNAPSHOT_URL is ${JSON.stringify(process.env.NEXT_PUBLIC_SNAPSHOT_URL)}, which is not an absolute URL, `
      + "so there is no published recap to fetch; wrote an empty snapshot",
    );
  } else {
    await snapshotRecapData({ base, dir });
  }
} catch (error) {
  console.error("recap build data failed:", error);
  process.exitCode = 1;
}
