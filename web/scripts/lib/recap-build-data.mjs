// Downloads what the recap pages read at build time: the published index and the year documents (data §6.9).
// scripts/recap-build-data.mjs runs it before `next build`, and lib/recap/build-data.ts reads the result for
// page titles, the home banner and the link-preview images. The browser fetches the same data again at
// runtime, so this snapshot only feeds build-time metadata.
//
// This file cannot import TypeScript, so it writes what it downloads and build-data.ts checks it when it reads
// it. It looks into the index only as far as it must to know what to download. The palettes of the channels come
// after the snapshot (runBuildData), from lib/recap-palettes.mjs.
import { access, mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PALETTES_FILE, readPalettesFile, runPalettes, writePalettesFile } from "./recap-palettes.mjs";

/** The snapshot URL when none is set: the default of SNAPSHOT_URL in lib/snapshot.ts. */
const DEFAULT_SNAPSHOT_URL = "https://data.oshi.tw/streams/v1/snapshot.json";

/** What the index reads as while nothing is published: EMPTY_RECAP_INDEX in lib/recap/data.ts. */
const EMPTY_INDEX_JSON = JSON.stringify({ version: "1.0.0", generated_at: "", periods: [] });

/**
 * The part of `fetch` that is used, so that a test can pass a fake: the data host's text, and the avatar host's bytes (which also take a `signal`).
 * @typedef {(url: string, init?: { signal: AbortSignal }) => Promise<{ ok: boolean, status: number, text(): Promise<string>, arrayBuffer(): Promise<ArrayBuffer> }>} Fetch
 */

/**
 * The recap directory for the snapshot URL the build is configured with: the `recap/` next to it, the way
 * lib/recap/data.ts finds it in the browser. A relative URL (the bundled sample in development) only means
 * something to a browser, so it has no base: null.
 * @param {Record<string, string | undefined>} env
 * @returns {string | null}
 */
export function resolveRecapBase(env) {
  const snapshotUrl = env.NEXT_PUBLIC_SNAPSHOT_URL ?? DEFAULT_SNAPSHOT_URL;
  let url;
  try {
    url = new URL(snapshotUrl);
  } catch {
    return null;
  }
  url.search = "";
  url.hash = "";
  url.pathname = `${url.pathname.slice(0, url.pathname.lastIndexOf("/") + 1)}recap/`;
  return url.href;
}

/** Removes whatever is in `dir`, then makes sure it exists. */
async function emptyDirectory(dir) {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
}

/**
 * Leaves `dir` holding the empty index and nothing else: what the build reads while nothing is published, or
 * when the snapshot URL gives it nowhere to download from.
 * @param {string} dir
 */
export async function writeEmptyRecapSnapshot(dir) {
  await emptyDirectory(dir);
  await writeFile(join(dir, "index.json"), EMPTY_INDEX_JSON);
}

/**
 * Reads the index as far as the download needs. Anything but a version 1.0.0 index with a list of periods
 * throws, so a failed publication or a changed contract stops the build instead of passing for an empty recap.
 * @param {string} text
 * @param {string} url
 */
function parseIndex(text, url) {
  let index;
  try {
    index = JSON.parse(text);
  } catch {
    throw new Error(`recap index is not JSON (${url})`);
  }
  if (index === null || typeof index !== "object" || index.version !== "1.0.0" || !Array.isArray(index.periods)) {
    throw new Error(`recap index is not a version 1.0.0 index (${url})`);
  }
  return index;
}

/** Only a year has its document downloaded: the pages and previews are for years, and months are read in the browser. */
const isYear = (period) => period !== null && typeof period === "object" && period.kind === "year"
  && typeof period.id === "string" && /^\d{4}$/.test(period.id) && Array.isArray(period.channels);

/**
 * A document's place under the recap base and under the snapshot directory. An id is percent-encoded, so it can
 * change neither the shape of the URL nor leave the directory; for every real channel ID (UC and 22 URL-safe
 * characters) that changes nothing.
 */
const documentName = (periodId, channelId) => `${encodeURIComponent(periodId)}/channels/${encodeURIComponent(channelId)}.json`;

/**
 * Downloads `index.json` and the document of every channel of every `year` period into `dir`, emptied first, so
 * that nothing of an earlier run is read by this build, whether the run fails or not.
 *
 * - The index answering 404 means nothing is published yet, and gives the empty index. Any other failure to read
 *   the index throws, so the build stops. So does a request that gets no answer at all, for the index or for a
 *   document: a lost connection must not turn into generic previews that nobody notices.
 * - A document that does not answer OK (a channel that was withdrawn after the index was written, say) is logged
 *   and skipped, and its page gets the generic preview.
 *
 * @param {{ base: string, dir: string, fetchImpl?: Fetch, log?: (message: string) => void }} options `base` ends in a slash.
 * @returns {Promise<{ periods: number, documents: number, skipped: string[] }>} The periods in the index, the documents written, and `<period>/<id>` of each one skipped.
 */
export async function snapshotRecapData({ base, dir, fetchImpl = fetch, log = console.log }) {
  await emptyDirectory(dir);

  const indexUrl = `${base}index.json`;
  const indexResponse = await fetchImpl(indexUrl);
  if (indexResponse.status === 404) {
    await writeEmptyRecapSnapshot(dir);
    log("recap build data: no index published yet (404), wrote an empty snapshot");
    return { periods: 0, documents: 0, skipped: [] };
  }
  if (!indexResponse.ok) throw new Error(`recap index unreadable (${indexResponse.status}) at ${indexUrl}`);
  const indexText = await indexResponse.text();
  const index = parseIndex(indexText, indexUrl);
  await writeFile(join(dir, "index.json"), indexText);

  let documents = 0;
  /** @type {string[]} */
  const skipped = [];
  for (const period of index.periods.filter(isYear)) {
    for (const channel of period.channels) {
      if (channel === null || typeof channel !== "object" || typeof channel.id !== "string" || channel.id === "") continue;
      const name = documentName(period.id, channel.id);
      const response = await fetchImpl(`${base}${name}`);
      if (!response.ok) {
        log(`recap build data: ${period.id}/${channel.id} unreadable (${response.status}), using the generic preview`);
        skipped.push(`${period.id}/${channel.id}`);
        continue;
      }
      const file = join(dir, ...name.split("/"));
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, await response.text());
      documents += 1;
    }
  }

  log(`recap build data: periods ${index.periods.length}, year documents ${documents}, skipped ${skipped.length}`);
  return { periods: index.periods.length, documents, skipped };
}

/**
 * The whole step before `next build`: the snapshot of the published recaps (data §6.9), then every channel's palette (redesign §5.5). The
 * palettes the last build wrote are read first, because the snapshot, or the empty one, empties `dir`; they are what a channel whose avatar
 * cannot be read keeps. Whatever fails, here or in the palettes, rises, so that the script that calls this one stops the build; and when it
 * fails after `dir` was emptied and before new palettes were written, those of the last build are written back, so that the next build still
 * has them to keep (a channel without them would get the default pink).
 *
 * @param {{
 *   dir: string,
 *   env: Record<string, string | undefined>,
 *   fetchImpl?: Fetch,
 *   log?: (message: string) => void,
 *   palettes?: Pick<Parameters<typeof runPalettes>[0], "channels" | "overrides" | "decode" | "wait">,
 * }} options `env` holds NEXT_PUBLIC_SNAPSHOT_URL; `palettes` replaces what the palettes read and wait with, and is for a test.
 */
export async function runBuildData({ dir, env, fetchImpl = fetch, log = console.log, palettes = {} }) {
  const previous = await readPalettesFile(dir);
  try {
    const base = resolveRecapBase(env);
    if (base === null) {
      await writeEmptyRecapSnapshot(dir);
      log(
        `recap build data: NEXT_PUBLIC_SNAPSHOT_URL is ${JSON.stringify(env.NEXT_PUBLIC_SNAPSHOT_URL)}, which is not an absolute URL, `
        + "so there is no published recap to fetch; wrote an empty snapshot",
      );
    } else {
      await snapshotRecapData({ base, dir, fetchImpl, log });
    }
    await runPalettes({ dir, previous, fetchImpl, log, ...palettes });
  } catch (error) {
    // The build stops with what failed: a failure to put the palettes back would only hide it.
    await keepPreviousPalettes(dir, previous).catch(() => {});
    throw error;
  }
}

/** Writes the palettes of the last build back to `dir`, if it had some and palettes.json is not there any more. */
async function keepPreviousPalettes(dir, previous) {
  if (Object.keys(previous).length === 0) return;
  const there = await access(join(dir, PALETTES_FILE)).then(() => true, () => false);
  if (!there) await writePalettesFile(dir, previous);
}
