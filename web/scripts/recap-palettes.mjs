import { join } from "node:path";
import { SHEET_FILE, readPalettesFile, runPalettes } from "./lib/recap-palettes.mjs";

// Computes every channel's palette into .recap-data/ and writes the sheet of their colours next to it, for the check before a release (redesign
// §15.3): `npm --prefix web run recap:palettes`, then open the sheet it names. The build does the same as a step of scripts/recap-build-data.mjs.
// Unlike that step, this one empties nothing: it starts from the palettes it finds in .recap-data/, which are what an avatar that cannot be read
// falls back to, and leaves the rest of the directory, which `next dev` reads, as it is. lib/recap/build-data.ts reads the same directory, under
// the working directory, which is web/. A failure sets exit code 1.
const dir = join(process.cwd(), ".recap-data");

try {
  await runPalettes({ dir, previous: await readPalettesFile(dir) });
  console.log(`recap palettes: every channel's colours are on the sheet ${join(dir, SHEET_FILE)}`);
} catch (error) {
  console.error("recap palettes failed:", error);
  process.exitCode = 1;
}
