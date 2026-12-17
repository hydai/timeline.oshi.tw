// What the build knows of the published recaps: the snapshot scripts/recap-build-data.mjs downloaded into
// .recap-data/ before `next build` (data §6.9), and the palette it computed there for each channel (redesign §5.5).
// Pages read it for their titles, the home banner, the link-preview images and their colours, and the timeline's pages for the names and the
// palettes it shows VTubers by and for the font it sets its words in (lib/channel-looks.ts); that font is the subset that scripts/timeline-font.mjs
// cut after the snapshot and left a manifest of in the same directory. Server only: it uses node:fs, so only code that runs at build time may import it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { channelProfiles } from "../channel-aliases";
import { recapNames, type ChannelPalettes } from "../channel-looks";
import { taipeiDayKey } from "../time";
import { RECAP_FIRST_YEAR } from "./config";
import { EMPTY_RECAP_INDEX, parseRecapDocument, parseRecapIndex } from "./data";
import { DEFAULT_PALETTE, isPalette, type Palette } from "./palette";
import type { RecapDocument, RecapIndex } from "./types";

export interface RecapBuildData {
  index: RecapIndex;
  /**
   * One channel's document in a period, or null when none was downloaded or what was is not a recap document: its page gets the
   * generic preview. The download step logs a document it did not get, and this logs, once, one that it cannot read.
   */
  document(periodId: string, channelId: string): RecapDocument | null;
  /** The palette of a channel's recap, or the default when the palettes file does not list the channel or there is no such file. */
  palette(channelId: string): Palette;
  /** Every palette the palettes file lists, by channel, without the default: what a timeline page carries. */
  listedPalettes(): ChannelPalettes;
  /**
   * The manifest's file, or null with no manifest, one that is not JSON or not version 1, or a file not of the form /fonts/timeline-huninn-<10 hex>.woff2.
   * Never throws. It names the Huninn subset that scripts/timeline-font.mjs cut for the timeline, which a timeline page preloads and declares.
   */
  timelineFont(): string | null;
}

/** The documents the build has said it cannot read, by file, so that asking for one again (every image and every page does) says so once. */
const warnedOf = new Set<string>();

/** Says in the log, once for each file, that a downloaded document cannot be read: by its channel and its period, never by what it holds. */
function unreadable(file: string, periodId: string, channelId: string, what: string): null {
  if (!warnedOf.has(file)) {
    warnedOf.add(file);
    console.warn(`recap build data: the document of channel ${channelId} in ${periodId} is ${what}, so its page gets the generic link preview`);
  }
  return null;
}

/** The text of a file, or null when there is no such file. Any other failure rises. */
function readText(file: string): string | null {
  try {
    return readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The palettes in `dir`'s palettes.json, by channel: none when there is no such file, which is the state when the palettes were never
 * computed (`next dev`, say). A file that is there but is not a version 1 palettes file, or holds a palette that is not one, throws, as an
 * index that is not an index does: a colour is not something to guess at.
 */
function readPalettes(dir: string): Map<string, Palette> {
  const file = join(dir, "palettes.json");
  const text = readText(file);
  const palettes = new Map<string, Palette>();
  if (text === null) return palettes;
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw.version !== 1 || !isRecord(raw.palettes)) throw new Error("not a version 1 palettes file");
    for (const [channelId, entry] of Object.entries(raw.palettes)) {
      if (!isRecord(entry) || !isPalette(entry.palette)) throw new Error(`the palette of ${channelId} is not a palette`);
      palettes.set(channelId, entry.palette);
    }
  } catch (cause) {
    throw new Error(`recap build data: ${file} is not a recap palettes file`, { cause });
  }
  return palettes;
}

/**
 * The file that is written into the page as a font's address and into its @font-face: /fonts/ and the name that the build gives the subset, which
 * is ten hex digits of a hash of its bytes. Nothing else passes, so that a manifest that is not the build's cannot put anything else there.
 */
const TIMELINE_FONT_FILE = /^\/fonts\/timeline-huninn-[0-9a-f]{10}\.woff2$/;

/**
 * The timeline's font in `dir`'s timeline-font.json, or null: when there is no such file, which is the state when the font was never cut (`next dev`,
 * say), and as well when it cannot be read, is not JSON or not version 1, or has no file that is of the form above, which is what the build writes
 * when Google Fonts gave it none. A manifest is no input to stop a build on: the timeline then keeps the fonts of the system.
 */
function readTimelineFont(dir: string): string | null {
  try {
    const text = readText(join(dir, "timeline-font.json"));
    if (text === null) return null;
    const raw: unknown = JSON.parse(text);
    return isRecord(raw) && raw.version === 1 && typeof raw.file === "string" && TIMELINE_FONT_FILE.test(raw.file) ? raw.file : null;
  } catch {
    return null;
  }
}

/**
 * Reads the snapshot, the palettes and the timeline's font in `dir`. With no snapshot, or no index in it, nothing is published as far as the build
 * knows, which is the state when the snapshot was never taken (`next dev`, say). An index that is there but is
 * not a recap index throws: it is not something a later step may guess at. So does one with a period that
 * cannot be read, or a channel in one: the browser's reader leaves such a period out, and the build would ship
 * its pages with generic previews as if it were not published.
 */
export function readRecapBuildData(dir: string = join(process.cwd(), ".recap-data")): RecapBuildData {
  const indexFile = join(dir, "index.json");
  const indexText = readText(indexFile);
  let index = EMPTY_RECAP_INDEX;
  if (indexText !== null) {
    let listed = 0;
    try {
      const raw: unknown = JSON.parse(indexText);
      index = parseRecapIndex(raw);
      listed = (raw as { periods: unknown[] }).periods.length;
    } catch (cause) {
      throw new Error(`recap build data: ${indexFile} is not a recap index`, { cause });
    }
    if (index.periods.length < listed) {
      throw new Error(
        `recap build data: ${listed - index.periods.length} of the ${listed} periods in ${indexFile} cannot be read as recap periods, `
        + "and the build stops instead of leaving them out",
      );
    }
  }
  const palettes = readPalettes(dir);
  const timelineFont = readTimelineFont(dir);
  return {
    index,
    palette: (channelId) => palettes.get(channelId) ?? DEFAULT_PALETTE,
    listedPalettes: () => Object.fromEntries(palettes),
    timelineFont: () => timelineFont,
    document(periodId, channelId) {
      // The script names the file the same way, so that an id cannot leave `dir`.
      const file = join(dir, encodeURIComponent(periodId), "channels", `${encodeURIComponent(channelId)}.json`);
      const text = readText(file);
      if (text === null) return null;
      let raw: unknown;
      try {
        raw = JSON.parse(text);
      } catch {
        // Not the parser's message: it quotes the text.
        return unreadable(file, periodId, channelId, "not JSON");
      }
      try {
        return parseRecapDocument(raw);
      } catch {
        return unreadable(file, periodId, channelId, "not a version 1.0.0 recap document");
      }
    },
  };
}

/** The calendar year in Taipei at `nowMs`: at 1/1 00:00 there it is already the new year, though in UTC it is still 12/31 16:00. */
export function taipeiYear(nowMs: number): number {
  return Number(taipeiDayKey(new Date(nowMs).toISOString()).slice(0, 4));
}

/** The years that get recap pages (plan decision 5): every one from the first year with a recap to the year of the build. */
export function buildYears(nowMs: number): number[] {
  const last = taipeiYear(nowMs);
  return Array.from({ length: Math.max(0, last - RECAP_FIRST_YEAR + 1) }, (_, offset) => RECAP_FIRST_YEAR + offset);
}

/** The name a page gives a channel: the display name in the latest recap that lists it, else the name in the channel registry. */
export function recapName(data: RecapBuildData, channelId: string): string {
  const names = recapNames(data.index);
  // An id that every object has a property of (`constructor`, say) is no channel's name.
  return (Object.hasOwn(names, channelId) ? names[channelId] : undefined) ?? channelProfiles[channelId]?.name ?? channelId;
}
